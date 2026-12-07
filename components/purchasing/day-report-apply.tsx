"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { Button } from "@/components/ui"
import { applyDayReport } from "@/lib/actions-day-report"
import { cn } from "@/lib/utils"

export type SuggestionRow = {
  partId: string
  jobId: string | null
  jobNumber: string | null
  partName: string
  from: string
  to: "ordered" | "received" | "backordered"
  supplier: string | null
  cost: number | null
  etaDays: number | null
  reason: string
  confidence: number
  applicable: boolean
}

const TO_CHIP: Record<SuggestionRow["to"], string> = {
  ordered: "border-amber-500/30 bg-amber-500/15 text-amber-300",
  received: "border-emerald-500/30 bg-emerald-500/15 text-emerald-300",
  backordered: "border-red-500/30 bg-red-500/15 text-red-300",
}

export function DayReportApply({
  reportId,
  rows,
  canApply,
  applied,
}: {
  reportId: string
  rows: SuggestionRow[]
  canApply: boolean
  applied: boolean
}) {
  const [picked, setPicked] = useState<Set<string>>(
    () => new Set(rows.filter((r) => r.applicable).map((r) => r.partId)),
  )
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, start] = useTransition()
  const editable = canApply && !applied

  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
        {rows.map((r) => {
          const id = `pick-${reportId}-${r.partId}`
          return (
            <li key={r.partId} className={cn("flex items-start gap-3 p-3", !r.applicable && "opacity-60")}>
              {editable && (
                <input
                  id={id}
                  type="checkbox"
                  className="mt-1 h-4 w-4 accent-primary"
                  checked={picked.has(r.partId)}
                  disabled={!r.applicable}
                  onChange={() => toggle(r.partId)}
                />
              )}
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <label htmlFor={editable ? id : undefined} className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-medium">{r.partName}</span>
                  {r.jobId && (
                    <Link href={`/jobs/${r.jobId}`} className="font-mono text-xs text-muted-foreground hover:underline">
                      {r.jobNumber ?? "Job"}
                    </Link>
                  )}
                  <span className="text-xs text-muted-foreground">{r.from}</span>
                  <span aria-hidden className="text-xs text-muted-foreground">{"->"}</span>
                  <span className={cn("rounded-full border px-2 py-0.5 text-xs font-medium", TO_CHIP[r.to])}>{r.to}</span>
                  <span className="text-xs text-muted-foreground">{Math.round(r.confidence * 100)}% sure</span>
                </label>
                <p className="text-sm leading-relaxed text-muted-foreground text-pretty">{r.reason}</p>
                {(r.supplier || r.cost != null || r.etaDays != null) && (
                  <p className="text-xs text-muted-foreground">
                    {[r.supplier && `Supplier: ${r.supplier}`, r.cost != null && `Cost: ${r.cost} AED`, r.etaDays != null && `ETA: ${r.etaDays} day(s)`]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                )}
              </div>
            </li>
          )
        })}
      </ul>

      {editable && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p role="status" className={cn("text-sm", msg?.ok === false ? "text-destructive" : "text-muted-foreground")}>
            {msg?.text ?? "Check the suggestions, then apply them to the job cards."}
          </p>
          <Button
            type="button"
            disabled={pending || picked.size === 0}
            onClick={() =>
              start(async () => {
                const res = await applyDayReport(reportId, [...picked])
                setMsg({ ok: res.ok, text: res.error ?? res.message ?? "" })
              })
            }
          >
            {pending ? "Applying..." : `Apply ${picked.size} update(s)`}
          </Button>
        </div>
      )}
      {!canApply && !applied && (
        <p className="text-sm text-muted-foreground">A purchasing manager will review and apply these.</p>
      )}
    </div>
  )
}
