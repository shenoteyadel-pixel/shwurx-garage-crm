"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Star } from "lucide-react"
import { Button } from "@/components/ui"
import { cn } from "@/lib/utils"
import { submitReviewProof } from "@/lib/actions-advisor-performance"

export function StarRow({ rating }: { rating: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${rating} out of 5 stars`} role="img">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          aria-hidden="true"
          className={cn("size-3.5", n <= rating ? "fill-primary text-primary" : "text-muted-foreground")}
        />
      ))}
    </span>
  )
}

/** Advisor picks the customer's Google star rating and uploads a screenshot of the review. */
export function ReviewProofForm({ jobId, onDone }: { jobId: string; onDone?: () => void }) {
  const router = useRouter()
  const [rating, setRating] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  return (
    <form
      className="flex flex-col gap-2 rounded-md border border-border p-3"
      onSubmit={(e) => {
        e.preventDefault()
        const fd = new FormData(e.currentTarget)
        fd.set("jobId", jobId)
        fd.set("rating", String(rating))
        start(async () => {
          setError(null)
          const res = await submitReviewProof(fd)
          if (!res.ok) return setError(res.error)
          onDone?.()
          router.refresh()
        })
      }}
    >
      <fieldset className="flex flex-col gap-1">
        <legend className="text-xs text-muted-foreground">Stars the customer gave on Google</legend>
        <div className="flex items-center gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              aria-label={`${n} star${n > 1 ? "s" : ""}`}
              aria-pressed={rating === n}
              onClick={() => setRating(n)}
              className="rounded p-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Star
                aria-hidden="true"
                className={cn("size-6", n <= rating ? "fill-primary text-primary" : "text-muted-foreground")}
              />
            </button>
          ))}
        </div>
      </fieldset>
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        Screenshot of the Google review
        <input
          name="screenshot"
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
          required
          className="text-sm text-foreground file:mr-2 file:rounded file:border-0 file:bg-secondary file:px-2 file:py-1 file:text-secondary-foreground"
        />
      </label>
      <p className="text-xs text-muted-foreground">
        Commission is paid only if the review mentions your name.
      </p>
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button size="sm" type="submit" disabled={pending || rating === 0}>
          {pending ? "Uploading..." : "Save review"}
        </Button>
        {onDone && (
          <Button size="sm" type="button" variant="outline" onClick={onDone} disabled={pending}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  )
}
