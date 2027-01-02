import "server-only"
import { cache } from "react"
import { createServiceClient } from "@/lib/supabase/server"
import type { GuideApprovals, GuideReview } from "./index"

export interface ApprovalRecord {
  key: string
  review: GuideReview
  approvedAt: string
  approvedRole: string
}

/**
 * Live approvals. Fails closed: if the table is missing or unreachable,
 * no guide counts as approved, so drafts stay noindex.
 */
export const loadGuideApprovals = cache(async (): Promise<{ available: boolean; records: ApprovalRecord[] }> => {
  try {
    const { data, error } = await createServiceClient()
      .from("guide_reviews")
      .select("guide_key, reviewer_name, reviewed_on, approved_at, approved_role")
      .is("revoked_at", null)
      .limit(2000)
    if (error) return { available: false, records: [] }
    return {
      available: true,
      records: (data ?? []).map((r) => ({
        key: r.guide_key as string,
        review: { by: r.reviewer_name as string, date: String(r.reviewed_on).slice(0, 10) },
        approvedAt: r.approved_at as string,
        approvedRole: r.approved_role as string,
      })),
    }
  } catch {
    return { available: false, records: [] }
  }
})

export async function getGuideApprovals(): Promise<GuideApprovals> {
  const { records } = await loadGuideApprovals()
  return new Map(records.map((r) => [r.key, r.review]))
}
