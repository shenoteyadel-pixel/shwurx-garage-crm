"use client"

import { useActionState } from "react"
import { approveGuide, revokeGuide, type ReviewActionState } from "@/app/guide-reviews/actions"

export interface GuideRow {
  key: string
  kind: "fault" | "model"
  path: string
  title: string
  brandSlug: string | null
  source: "content" | "approval" | null
  reviewer: string | null
  date: string | null
  live: boolean
}

const idle: ReviewActionState = { ok: false, message: "" }

function todayIso() {
  return new Date().toISOString().slice(0, 10)
}

function Row({ row, canWrite }: { row: GuideRow; canWrite: boolean }) {
  const [approveState, approve, approving] = useActionState(approveGuide, idle)
  const [revokeState, revoke, revoking] = useActionState(revokeGuide, idle)
  const state = revokeState.message ? revokeState : approveState
  const label = row.kind === "fault" ? "Fault guide" : `Model guide · ${row.brandSlug}`
  const id = row.key.replace(/[^a-z0-9]/g, "-")

  return (
    <li className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 text-card-foreground">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-xs text-muted-foreground">{label}</p>
          <a href={row.path} target="_blank" rel="noreferrer" className="text-pretty font-medium underline-offset-4 hover:underline">
            {row.title}
          </a>
        </div>
        <span
          className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${row.live ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}
        >
          {row.live ? "Approved" : "Draft"}
        </span>
      </div>

      {row.reviewer && (
        <p className="text-sm leading-relaxed text-muted-foreground">
          Reviewed by {row.reviewer} on {row.date}
          {row.source === "content" ? " (set in site content)" : ""}
        </p>
      )}

      {canWrite && row.source === null && (
        <form action={approve} className="flex flex-col gap-3">
          <input type="hidden" name="key" value={row.key} />
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-reviewer`} className="text-sm font-medium">Technician who checked it</label>
            <input
              id={`${id}-reviewer`}
              name="reviewer"
              required
              minLength={2}
              maxLength={80}
              autoComplete="off"
              className="h-11 rounded-md border border-input bg-background px-3 text-base"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-date`} className="text-sm font-medium">Review date</label>
            <input
              id={`${id}-date`}
              name="date"
              type="date"
              required
              max={todayIso()}
              defaultValue={todayIso()}
              className="h-11 rounded-md border border-input bg-background px-3 text-base"
            />
          </div>
          <button
            type="submit"
            disabled={approving}
            className="h-11 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-60"
          >
            {approving ? "Saving..." : "Approve guide"}
          </button>
        </form>
      )}

      {canWrite && row.source === "approval" && (
        <form
          action={revoke}
          onSubmit={(e) => {
            if (!confirm("Withdraw this approval? The guide goes back to draft and leaves the sitemap.")) e.preventDefault()
          }}
        >
          <input type="hidden" name="key" value={row.key} />
          <button
            type="submit"
            disabled={revoking}
            className="h-11 w-full rounded-md border border-border px-4 text-sm font-medium disabled:opacity-60"
          >
            {revoking ? "Withdrawing..." : "Withdraw approval"}
          </button>
        </form>
      )}

      {state.message && (
        <p role={state.ok ? "status" : "alert"} className={`text-sm ${state.ok ? "text-foreground" : "text-destructive"}`}>
          {state.message}
        </p>
      )}
    </li>
  )
}

export function GuideReviewList({ rows, canWrite }: { rows: GuideRow[]; canWrite: boolean }) {
  return (
    <ul className="flex flex-col gap-3">
      {rows.map((r) => (
        <Row key={r.key} row={r} canWrite={canWrite} />
      ))}
    </ul>
  )
}
