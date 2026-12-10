/** A verified Google review with this many stars or fewer counts as a bad review. */
export const BAD_REVIEW_MAX_STARS = 2
/** Deducted from the job's service advisor for each verified bad review. */
export const BAD_REVIEW_PENALTY = 200

/** A verified review with this many stars that names the advisor earns a bonus. */
export const GOOD_REVIEW_STARS = 5
/** Paid to the job's service advisor for each verified 5-star review that mentions their name. */
export const GOOD_REVIEW_BONUS = 20

export function isBadReview(r: { verified_at: string | null; rating: number | null }) {
  return Boolean(r.verified_at) && r.rating != null && r.rating <= BAD_REVIEW_MAX_STARS
}

export function isGoodReview(r: { verified_at: string | null; rating: number | null; mentions_advisor: boolean | null }) {
  return Boolean(r.verified_at) && r.rating === GOOD_REVIEW_STARS && r.mentions_advisor === true
}
