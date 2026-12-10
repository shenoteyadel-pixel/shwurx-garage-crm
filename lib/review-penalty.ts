import "server-only"
import { createServiceClient } from "@/lib/supabase/server"
import { BAD_REVIEW_PENALTY, GOOD_REVIEW_BONUS, isBadReview, isGoodReview } from "@/lib/review-rules"

export interface ReviewPenalty {
  /** Verified bad reviews (1–2 stars) and the total cut. */
  count: number
  amount: number
  /** Verified 5-star reviews that name the advisor and the total bonus. */
  goodCount: number
  bonus: number
}

/** Bad-review cuts and good-review bonuses per advisor for requests sent in [from, toExclusive). */
export async function loadReviewPenalties(opts: {
  from: string
  toExclusive: string
  advisorId?: string
}): Promise<Map<string, ReviewPenalty>> {
  const svc = createServiceClient()
  let q = svc
    .from("review_requests")
    .select("advisor_id, rating, verified_at, mentions_advisor")
    .gte("sent_at", opts.from)
    .lt("sent_at", opts.toExclusive)
    .not("verified_at", "is", null)
    .not("advisor_id", "is", null)
    .not("rating", "is", null)
  if (opts.advisorId) q = q.eq("advisor_id", opts.advisorId)
  const { data } = await q

  const out = new Map<string, ReviewPenalty>()
  for (const r of data ?? []) {
    const bad = isBadReview(r)
    const good = isGoodReview(r)
    if (!bad && !good) continue
    const id = r.advisor_id as string
    const cur = out.get(id) ?? { count: 0, amount: 0, goodCount: 0, bonus: 0 }
    if (bad) {
      cur.count += 1
      cur.amount += BAD_REVIEW_PENALTY
    } else {
      cur.goodCount += 1
      cur.bonus += GOOD_REVIEW_BONUS
    }
    out.set(id, cur)
  }
  return out
}
