"use server"

import { revalidatePath } from "next/cache"
import { getSessionContext } from "@/lib/rbac/context"
import { createServiceClient } from "@/lib/supabase/server"
import { canApproveGuides, findGuideEntry, validateApproval } from "@/lib/website/guides"

export interface ReviewActionState {
  ok: boolean
  message: string
}

async function approver() {
  const ctx = await getSessionContext()
  if (!ctx || !canApproveGuides(ctx.role, ctx.isActive)) return null
  return ctx
}

function refresh(path: string) {
  revalidatePath("/guide-reviews")
  revalidatePath(path)
  revalidatePath(`/ar${path}`)
  revalidatePath("/faults")
  revalidatePath("/sitemap.xml")
}

export async function approveGuide(_prev: ReviewActionState, form: FormData): Promise<ReviewActionState> {
  const ctx = await approver()
  if (!ctx) return { ok: false, message: "Only the Owner or General Manager can approve guides." }
  const entry = findGuideEntry(form.get("key"))
  if (!entry) return { ok: false, message: "Unknown guide." }
  if (entry.codeReview) return { ok: false, message: "This guide is already signed off in the site content." }

  const checked = validateApproval(form.get("reviewer"), form.get("date"))
  if (!checked.ok) {
    return {
      ok: false,
      message: checked.error === "name" ? "Enter the technician's name (2 to 80 letters)." : "Enter a valid review date that is not in the future.",
    }
  }

  const { error } = await createServiceClient().from("guide_reviews").insert({
    guide_key: entry.key,
    reviewer_name: checked.review.by,
    reviewed_on: checked.review.date,
    approved_by: ctx.userId,
    approved_role: ctx.role,
  })
  if (error) {
    if (error.code === "23505") return { ok: false, message: "This guide is already approved." }
    if (error.code === "42P01" || error.code === "PGRST205") return { ok: false, message: "Approvals are not set up yet. The guide_reviews table is missing." }
    return { ok: false, message: "Could not save the approval. Try again." }
  }
  refresh(entry.path)
  return { ok: true, message: "Approved. The guide can now appear in search." }
}

export async function revokeGuide(_prev: ReviewActionState, form: FormData): Promise<ReviewActionState> {
  const ctx = await approver()
  if (!ctx) return { ok: false, message: "Only the Owner or General Manager can change approvals." }
  const entry = findGuideEntry(form.get("key"))
  if (!entry) return { ok: false, message: "Unknown guide." }

  const { data, error } = await createServiceClient()
    .from("guide_reviews")
    .update({ revoked_at: new Date().toISOString(), revoked_by: ctx.userId })
    .eq("guide_key", entry.key)
    .is("revoked_at", null)
    .select("id")
  if (error) return { ok: false, message: "Could not withdraw the approval. Try again." }
  if (!data?.length) return { ok: false, message: "This guide has no live approval." }
  refresh(entry.path)
  return { ok: true, message: "Approval withdrawn. The guide is a draft again." }
}
