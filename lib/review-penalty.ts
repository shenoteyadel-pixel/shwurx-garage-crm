import "server-only"
import { createServiceClient } from "@/lib/supabase/server"
import { BAD_REVIEW_MAX_STARS, BAD_REVIEW_PENALTY } from "@/lib/review-rules"

export interface ReviewPenalty {
  count: number
  amount: number
}

/** Verified 1–2 star reviews per advisor for requests sent in [from, toExclusive). */
export async function loadReviewPenalties(opts: {
  from: string
  toExclusive: string
  advisorId?: string
}): Promise<Map<string, ReviewPenalty>> {
  const svc = createServiceClient()
  let q = svc
    .from("review_requests")
    .select("advisor_id")
    .gte("sent_at", opts.from)
    .lt("sent_at", opts.toExclusive)
    .not("verified_at", "is", null)
    .not("advisor_id", "is", null)
    .lte("rating", BAD_REVIEW_MAX_STARS)
  if (opts.advisorId) q = q.eq("advisor_id", opts.advisorId)
  const { data } = await q

  const out = new Map<string, ReviewPenalty>()
  for (const r of data ?? []) {
    const id = r.advisor_id as string
    const cur = out.get(id) ?? { count: 0, amount: 0 }
    cur.count += 1
    cur.amount += BAD_REVIEW_PENALTY
    out.set(id, cur)
  }
  return out
}
