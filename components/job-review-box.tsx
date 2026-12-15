"use client"

import { useState } from "react"
import Link from "next/link"
import { Star } from "lucide-react"
import { Button } from "@/components/ui"
import { ReviewProofForm, StarRow } from "@/components/review-proof-form"
import { BAD_REVIEW_MAX_STARS, BAD_REVIEW_PENALTY, GOOD_REVIEW_BONUS, GOOD_REVIEW_STARS } from "@/lib/review-rules"

export type JobReview = {
  rating: number | null
  hasScreenshot: boolean
  verifiedAt: string | null
  mentionsAdvisor: boolean | null
  status: string
} | null

export function JobReviewBox({
  jobId,
  review,
  isPaid,
  canUpload,
}: {
  jobId: string
  review: JobReview
  isPaid: boolean
  canUpload: boolean
}) {
  const [open, setOpen] = useState(false)
  const verified = Boolean(review?.verifiedAt)
  const uploaded = Boolean(review?.hasScreenshot)

  let state: string
  let money: string | null = null
  if (verified) {
    state = "Verified by admin"
    if (review?.rating === GOOD_REVIEW_STARS && review.mentionsAdvisor) money = `+${GOOD_REVIEW_BONUS} AED bonus to the advisor`
    else if (review?.rating != null && review.rating <= BAD_REVIEW_MAX_STARS) money = `-${BAD_REVIEW_PENALTY} AED from the advisor`
    else money = "No bonus (needs 5 stars and the advisor's name)"
  } else if (uploaded) state = "Screenshot uploaded, waiting for admin to verify"
  else if (review) state = "Review link sent, no screenshot yet"
  else state = isPaid ? "No Google review added yet" : "Available after the invoice is paid"

  return (
    <section aria-labelledby="job-review-title" className="mb-4 rounded-lg border border-border bg-card p-3 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <Star className="size-4 text-primary" aria-hidden="true" />
        <h2 id="job-review-title" className="font-medium">
          Google review
        </h2>
        {review?.rating != null && <StarRow rating={review.rating} />}
        <span className="text-muted-foreground">{state}</span>
        {money && <span className="font-medium">{money}</span>}
        <div className="ml-auto flex items-center gap-2">
          <Link href="/my-performance" className="text-xs text-muted-foreground underline underline-offset-2">
            How is this paid?
          </Link>
          {canUpload && isPaid && !verified && (
            <Button size="sm" variant={open ? "ghost" : "primary"} onClick={() => setOpen((v) => !v)}>
              {open ? "Cancel" : uploaded ? "Replace screenshot" : "Upload review screenshot"}
            </Button>
          )}
        </div>
      </div>
      {open && (
        <div className="mt-3">
          <ReviewProofForm jobId={jobId} onDone={() => setOpen(false)} />
        </div>
      )}
    </section>
  )
}
