"use client"

import { useState, useTransition } from "react"
import { declineRequestAction } from "@/lib/actions-market"

type DeclineResult = { ok: true } | { ok: false; error: string }

export function DeclineRequestButton({
  requestId,
  action,
}: {
  requestId: string
  action?: () => Promise<DeclineResult>
}) {
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="rounded-lg border border-border px-3 py-2 text-sm font-medium text-muted-foreground transition hover:bg-accent hover:text-foreground"
      >
        Decline
      </button>
    )
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              setError(null)
              const res = action ? await action() : await declineRequestAction(requestId)
              if (!res.ok) setError(res.error)
            })
          }
          className="rounded-lg bg-destructive px-3 py-2 text-sm font-semibold text-destructive-foreground transition disabled:opacity-60"
        >
          {pending ? "Declining…" : "Yes, decline"}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => setConfirming(false)}
          className="rounded-lg px-3 py-2 text-sm text-muted-foreground hover:text-foreground"
        >
          Keep
        </button>
      </div>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </div>
  )
}
