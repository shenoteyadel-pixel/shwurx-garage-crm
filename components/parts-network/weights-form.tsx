"use client"

import { useState, useTransition } from "react"
import { saveWeights } from "@/lib/actions-parts-network"
import { FACTOR_LABELS, type ScoreFactor, type ScoringWeights } from "@/lib/parts-network/scoring"

export function WeightsForm({ initial, canEdit, reason }: { initial: ScoringWeights; canEdit: boolean; reason: string | null }) {
  const [w, setW] = useState(() => Object.fromEntries(Object.entries(initial).map(([k, v]) => [k, Math.round(v)])) as ScoringWeights)
  const [msg, setMsg] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const total = Object.values(w).reduce((a, b) => a + b, 0)

  return (
    <form
      className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4"
      onSubmit={(e) => {
        e.preventDefault()
        start(async () => {
          const r = await saveWeights(w)
          setMsg(r.ok ? (r.message ?? "Saved") : r.error)
        })
      }}
    >
      <div className="flex flex-col gap-1 md:flex-row md:items-center md:justify-between">
        <h2 className="font-semibold">Scoring weights</h2>
        <span className="text-xs text-muted-foreground">Total {total}% — saved weights are normalised to 100%</span>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
        {(Object.keys(FACTOR_LABELS) as ScoreFactor[]).map((k) => (
          <label key={k} className="flex flex-col gap-1 text-xs">
            <span className="text-muted-foreground">{FACTOR_LABELS[k]}</span>
            <input
              type="number"
              min={0}
              max={100}
              disabled={!canEdit}
              value={w[k]}
              onChange={(e) => setW({ ...w, [k]: Number(e.target.value) })}
              className="h-9 rounded-lg border border-border bg-background px-2 font-mono text-sm disabled:opacity-60"
            />
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={!canEdit || pending} className="h-9 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50">
          {pending ? "Saving…" : "Save weights"}
        </button>
        {!canEdit && <span className="text-xs text-muted-foreground">{reason === "mfa" ? "Requires multi-factor verification." : "Only owners and SWURX admins can change weights."}</span>}
        {msg && <span role="status" className="text-xs">{msg}</span>}
      </div>
    </form>
  )
}
