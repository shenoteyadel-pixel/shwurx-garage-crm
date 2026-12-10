/** A verified Google review with this many stars or fewer counts as a bad review. */
export const BAD_REVIEW_MAX_STARS = 2
/** Deducted from the job's service advisor for each verified bad review. */
export const BAD_REVIEW_PENALTY = 200

export function isBadReview(r: { verified_at: string | null; rating: number | null }) {
  return Boolean(r.verified_at) && r.rating != null && r.rating <= BAD_REVIEW_MAX_STARS
}
