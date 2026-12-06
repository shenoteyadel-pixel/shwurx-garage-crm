"use server"

import { revalidatePath } from "next/cache"
import { requireSession } from "@/lib/rbac/context"
import { isUuid, restoreJobsCore } from "@/lib/job-recovery"

const MAX_BULK = 100

export type RestoreResult = { ok: true; restored: number; skipped: number } | { ok: false; error: string }

export async function restoreJobCards(ids: string[], note?: string): Promise<RestoreResult> {
  const ctx = await requireSession()
  if (ctx.role !== "owner") return { ok: false, error: "Only the Owner can restore job cards." }

  const clean = [...new Set(Array.isArray(ids) ? ids : [])].filter(isUuid)
  if (!clean.length) return { ok: false, error: "Pick at least one job card." }
  if (clean.length > MAX_BULK) return { ok: false, error: `You can restore up to ${MAX_BULK} cards at once.` }

  const restoreNote = (typeof note === "string" ? note : "").trim().slice(0, 500) || null
  const result = await restoreJobsCore(ctx, clean, restoreNote)

  for (const p of ["/jobs", "/flow", "/crm", "/history", "/recycle-bin", "/reports"]) revalidatePath(p)
  return { ok: true, ...result }
}
