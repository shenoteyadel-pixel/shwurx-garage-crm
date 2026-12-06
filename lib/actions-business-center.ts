"use server"

import { revalidatePath } from "next/cache"
import { createClient } from "@/lib/supabase/server"
import { getSessionContext, logAction } from "@/lib/rbac/context"
import { PROFILE_FIELDS } from "@/lib/business-center/profile"

type Result = { ok: true } | { ok: false; error: string }

function parseValue(type: string, raw: string): { value: string | number | null } | { error: string } {
  const v = raw.trim()
  if (v === "") return { value: null }
  if (type === "text") return { value: v.slice(0, 500) }
  if (type === "date") {
    return /^\d{4}-\d{2}-\d{2}$/.test(v) ? { value: v } : { error: "invalid date" }
  }
  const n = Number(v.replace(/,/g, ""))
  if (!Number.isFinite(n) || n < 0) return { error: "must be a positive number" }
  if (type === "year" && (!Number.isInteger(n) || n < 1900 || n > 2100)) return { error: "must be a year" }
  if (type === "month" && (!Number.isInteger(n) || n < 1 || n > 12)) return { error: "must be a month" }
  if (type === "int" && !Number.isInteger(n)) return { error: "must be a whole number" }
  return { value: n }
}

export async function saveCorporateProfile(formData: FormData): Promise<Result> {
  const ctx = await getSessionContext()
  if (!ctx || !ctx.isActive || ctx.role !== "owner") return { ok: false, error: "Only the owner can edit the corporate profile." }

  const update: Record<string, unknown> = {}
  for (const f of PROFILE_FIELDS) {
    const parsed = parseValue(f.type, String(formData.get(f.key) ?? ""))
    if ("error" in parsed) return { ok: false, error: `${f.label}: ${parsed.error}` }
    update[f.key] = parsed.value
  }
  const allowed = new Set(PROFILE_FIELDS.map((f) => f.key))
  update.verified_fields = formData
    .getAll("verified")
    .map(String)
    .filter((k) => allowed.has(k) && update[k] !== null)
  update.updated_by = ctx.userId
  update.updated_at = new Date().toISOString()

  const supabase = await createClient()
  const { data: before } = await supabase.from("corporate_profile").select("*").eq("id", 1).maybeSingle()
  const { error } = await supabase.from("corporate_profile").upsert({ id: 1, ...update })
  if (error) return { ok: false, error: error.message }

  const changed = PROFILE_FIELDS.filter((f) => (before?.[f.key] ?? null) != (update[f.key] ?? null)).map((f) => f.key)
  await logAction(ctx, "corporate_profile.update", "corporate_profile", "1", { changed })

  revalidatePath("/business-center")
  return { ok: true }
}
