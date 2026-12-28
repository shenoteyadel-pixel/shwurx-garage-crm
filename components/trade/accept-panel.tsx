"use client"

import { useMemo, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui"
import { StatusPill } from "@/components/parts-network/market-bits"
import { acceptTradeQuotes } from "@/lib/actions-trade"
import type { LineRow } from "@/lib/trade/live"
import { AVAILABILITY, QUALITY, money } from "./format"

export function AcceptPanel({ requestId, currency, lines }: { requestId: string; currency: string; lines: LineRow[] }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [picked, setPicked] = useState<Record<string, string>>({})

  const chosen = useMemo(() => lines.flatMap((l) => l.quotes.filter((q) => picked[l.id] === q.id)), [lines, picked])
  const subtotal = chosen.reduce((s, q) => s + q.unitPrice * q.quantity, 0)

  function accept() {
    setError(null)
    start(async () => {
      const res = await acceptTradeQuotes(requestId, Object.values(picked))
      if (!res.ok) return setError(res.error)
      const orders = res.data?.orders ?? []
      router.push(orders.length === 1 ? `/trade/orders/${orders[0]}` : "/trade/orders")
    })
  }

  return (
    <div className="flex flex-col gap-3">
      <ol className="flex flex-col gap-3">
        {lines.map((l) => (
          <li key={l.id} className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
            <div className="flex items-start justify-between gap-3">
              <p className="font-medium">
                {l.position}. {l.description} <span className="text-muted-foreground">× {l.quantity}</span>
              </p>
              {l.awardedQuoteId && <StatusPill status="awarded" />}
            </div>
            {l.quotes.length === 0 ? (
              <p className="text-sm text-muted-foreground">No quotes yet.</p>
            ) : (
              <fieldset className="flex flex-col gap-2" disabled={!!l.awardedQuoteId}>
                <legend className="sr-only">Quotes for {l.description}</legend>
                {l.quotes.map((q) => {
                  const on = picked[l.id] === q.id
                  return (
                    <label key={q.id} className={`flex cursor-pointer items-start justify-between gap-3 rounded-lg border p-3 text-sm ${on ? "border-primary bg-primary/10" : "border-border"} ${l.awardedQuoteId ? "cursor-default opacity-70" : ""}`}>
                      <span className="flex items-start gap-3">
                        <input
                          type="radio"
                          name={`line-${l.id}`}
                          checked={on || l.awardedQuoteId === q.id}
                          onChange={() => setPicked((p) => ({ ...p, [l.id]: q.id }))}
                          className="mt-1 accent-primary"
                        />
                        <span>
                          <span className="block font-medium">{q.supplierName}</span>
                          <span className="block text-muted-foreground">
                            {q.brand} · {QUALITY[q.quality] ?? q.quality} · {q.warrantyMonths}m warranty
                          </span>
                          <span className="block text-muted-foreground">
                            {AVAILABILITY[q.availability]} · {q.leadTimeDays === 0 ? "same day" : `${q.leadTimeDays}d`} · delivery {money(q.deliveryFee, q.currency)}
                          </span>
                        </span>
                      </span>
                      <span className="flex flex-col items-end gap-1">
                        <span className="font-semibold tabular-nums">{money(q.unitPrice * q.quantity, q.currency)}</span>
                        {q.status !== "active" && <StatusPill status={q.status} />}
                      </span>
                    </label>
                  )
                })}
                {picked[l.id] && (
                  <button type="button" onClick={() => setPicked(({ [l.id]: _, ...rest }) => rest)} className="self-start text-xs text-muted-foreground hover:text-foreground">
                    Clear choice
                  </button>
                )}
              </fieldset>
            )}
          </li>
        ))}
      </ol>

      <div className="flex flex-col md:sticky md:bottom-3 gap-2 rounded-xl border border-border bg-card p-4 shadow-lg">
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">
            {chosen.length} part{chosen.length === 1 ? "" : "s"} selected
          </span>
          <span className="font-semibold tabular-nums">{money(subtotal, currency)} + delivery & VAT</span>
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <Button type="button" disabled={pending || chosen.length === 0} onClick={accept}>
          {pending ? "Creating order…" : "Accept and create purchase order"}
        </Button>
      </div>
    </div>
  )
}
