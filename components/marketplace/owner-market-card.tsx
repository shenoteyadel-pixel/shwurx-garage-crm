"use client"

import { useId, useState, useTransition } from "react"
import { cn } from "@/lib/utils"
import type { MarketPhase } from "@/lib/global-commerce/markets"
import type { OwnerMarket } from "@/lib/global-commerce/owner-markets"

type Save = (raw: unknown) => Promise<{ ok: true; message: string } | { ok: false; error: string }>

const PHASES: { value: MarketPhase; label: string; hint: string }[] = [
  { value: "disabled", label: "Off", hint: "No requests, quotes or orders." },
  { value: "pilot", label: "Pilot", hint: "Only allowlisted accounts, with an order cap." },
  { value: "live", label: "Live", hint: "Open to every verified account." },
]

const PILL: Record<MarketPhase, string> = {
  live: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  pilot: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  disabled: "border-border bg-muted text-muted-foreground",
}

export function PhasePill({ phase }: { phase: MarketPhase }) {
  return (
    <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium", PILL[phase])}>
      {PHASES.find((p) => p.value === phase)?.label}
    </span>
  )
}

const fmt = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })

export function OwnerMarketCard({ market, save }: { market: OwnerMarket; save: Save }) {
  const id = useId()
  const [phase, setPhase] = useState<MarketPhase>(market.phase)
  const [cap, setCap] = useState(market.pilotCap?.toString() ?? "5")
  const [note, setNote] = useState("")
  const [confirmed, setConfirmed] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, start] = useTransition()

  const capChanged = phase === "pilot" && Number(cap) !== market.pilotCap
  const changed = phase !== market.phase || capChanged
  const turningOn = phase !== market.phase && phase !== "disabled"
  const unconfirmedTax = market.taxRules.filter((t) => !t.confirmed)

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    setMsg(null)
    start(async () => {
      const r = await save({
        code: market.code,
        phase,
        pilotCap: phase === "pilot" ? Number(cap) : null,
        note,
        expected: market.updatedAt,
      })
      if (r.ok) {
        setNote("")
        setConfirmed(false)
        setMsg({ ok: true, text: r.message })
      } else {
        setMsg({ ok: false, text: r.error })
      }
    })
  }

  return (
    <article aria-labelledby={`${id}-t`} className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <h2 id={`${id}-t`} className="text-base font-semibold">
            <span className="font-mono text-muted-foreground">{market.code}</span> {market.name}
          </h2>
          <p className="text-xs text-muted-foreground">
            {market.currency}
            {market.phase === "pilot" && market.pilotCap ? ` · cap ${market.pilotCap} open orders per account` : ""}
            {market.updatedByName ? ` · changed ${fmt(market.updatedAt)} by ${market.updatedByName}` : ""}
          </p>
        </div>
        <PhasePill phase={market.phase} />
      </header>

      <form onSubmit={submit} className="flex flex-col gap-4">
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">Status</legend>
          <div className="grid grid-cols-3 gap-2">
            {PHASES.map((p) => (
              <label
                key={p.value}
                className={cn(
                  "flex cursor-pointer flex-col items-center justify-center rounded-md border px-2 py-2 text-sm font-medium has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                  phase === p.value ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background text-foreground hover:bg-muted",
                )}
              >
                <input
                  type="radio"
                  name={`${id}-phase`}
                  value={p.value}
                  checked={phase === p.value}
                  onChange={() => setPhase(p.value)}
                  className="sr-only"
                />
                {p.label}
              </label>
            ))}
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">{PHASES.find((p) => p.value === phase)?.hint}</p>
        </fieldset>

        {phase === "pilot" && (
          <div className="flex flex-col gap-1">
            <label htmlFor={`${id}-cap`} className="text-sm font-medium">
              Max open orders per account
            </label>
            <input
              id={`${id}-cap`}
              type="number"
              inputMode="numeric"
              min={1}
              max={1000}
              required
              value={cap}
              onChange={(e) => setCap(e.target.value)}
              className="h-9 w-32 rounded-md border border-border bg-background px-2 text-sm"
            />
          </div>
        )}

        {turningOn && unconfirmedTax.length > 0 && (
          <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-xs leading-relaxed text-foreground">
            Tax not confirmed yet: {unconfirmedTax.map((t) => `${t.label} ${t.ratePct}%`).join(", ")}. Final quotes stay blocked until a tax adviser confirms it.
          </p>
        )}

        {changed && (
          <>
            <div className="flex flex-col gap-1">
              <label htmlFor={`${id}-note`} className="text-sm font-medium">
                Reason for this change
              </label>
              <textarea
                id={`${id}-note`}
                required
                minLength={5}
                maxLength={1000}
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. Tax adviser signed off, first 3 garages onboarded"
                className="w-full rounded-md border border-border bg-background p-2 text-sm leading-relaxed"
              />
            </div>
            {turningOn && (
              <label className="flex items-start gap-2 text-sm leading-relaxed">
                <input
                  type="checkbox"
                  required
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                  className="mt-1 size-4"
                />
                <span>I approve opening {market.name} as {phase === "live" ? "a live market" : "a pilot"}. This is recorded under my name.</span>
              </label>
            )}
            <button
              type="submit"
              disabled={pending || note.trim().length < 5 || (turningOn && !confirmed)}
              className="h-9 self-start rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50"
            >
              {pending ? "Saving..." : "Save change"}
            </button>
          </>
        )}

        <p role="status" aria-live="polite" className={cn("text-sm", msg ? "" : "sr-only", msg?.ok ? "text-emerald-700 dark:text-emerald-300" : "text-destructive")}>
          {msg?.text ?? ""}
        </p>
      </form>

      {market.approvals.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">Approval history ({market.approvals.length})</summary>
          <ul className="mt-2 flex flex-col divide-y divide-border">
            {market.approvals.map((a) => (
              <li key={a.at} className="flex flex-col gap-0.5 py-2">
                <span>
                  {a.toPhase === "live" ? "Live" : "Pilot"} · {a.by}
                </span>
                <span className="text-pretty text-xs leading-relaxed text-muted-foreground">{a.note}</span>
                <span className="text-xs text-muted-foreground">{fmt(a.at)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </article>
  )
}
