import { notFound } from "next/navigation"
import { getRequest, requireTradeActor } from "@/lib/trade/live"
import { StatusPill } from "@/components/parts-network/market-bits"
import { AcceptPanel } from "@/components/trade/accept-panel"
import { QuoteForm, RequestButton, WithdrawButton } from "@/components/trade/quote-form"
import { AVAILABILITY, QUALITY, money, when } from "@/components/trade/format"

export default async function TradeRequestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const actor = await requireTradeActor()
  const r = await getRequest(actor, id)
  if (!r) notFound()

  const isSupplier = actor.side === "supplier"
  const isOwner = r.buyerOrgId === actor.active.orgId
  const canAccept = isOwner && ["workshop_owner", "parts_manager", "customer"].includes(actor.active.role) && ["open", "partially_awarded"].includes(r.status)
  const quotingOpen = ["open", "partially_awarded"].includes(r.status) && Date.parse(r.closesAt) > Date.now()
  const canQuote = isSupplier && !!r.myMatch && !r.myMatch.declinedAt && quotingOpen

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4">
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-balance text-xl font-semibold">
            {r.make} {r.model} {r.modelYear ?? ""}
          </h1>
          <StatusPill status={r.status} />
        </div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
          <dt className="text-muted-foreground">VIN</dt>
          <dd className="font-mono">{r.vin ?? "—"}</dd>
          <dt className="text-muted-foreground">Engine</dt>
          <dd>{r.engine ?? "—"}</dd>
          <dt className="text-muted-foreground">Deliver to</dt>
          <dd>
            {r.city ? `${r.city}, ` : ""}
            {r.country}
          </dd>
          <dt className="text-muted-foreground">Quotes close</dt>
          <dd>{when(r.closesAt)}</dd>
          {!isSupplier && (
            <>
              <dt className="text-muted-foreground">Suppliers matched</dt>
              <dd>{r.matchCount}</dd>
            </>
          )}
        </dl>
        {isSupplier && r.myMatch && r.myMatch.reasons.length > 0 && <p className="text-xs text-muted-foreground">Why you: {r.myMatch.reasons.join(" · ")}</p>}
        <div className="flex flex-wrap gap-2 pt-1">
          {isOwner && r.status === "open" && <RequestButton kind="cancel" requestId={r.id} />}
          {canQuote && <RequestButton kind="decline" requestId={r.id} />}
        </div>
      </div>

      {canAccept ? (
        <AcceptPanel
          requestId={r.id}
          currency={r.currency}
          lines={r.lines.map((l) => ({ ...l, quotes: l.quotes.filter((q) => q.status === "active" || q.status === "accepted") }))}
        />
      ) : (
        <ol className="flex flex-col gap-3">
          {r.lines.map((l) => {
            const mine = isSupplier ? l.quotes[0] : undefined
            return (
              <li key={l.id} className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
                <LineHeader line={l} />
                {!isSupplier &&
                  (l.quotes.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No quotes yet.</p>
                  ) : (
                    <ul className="flex flex-col gap-2">
                      {l.quotes.map((q) => (
                        <li key={q.id} className="flex items-start justify-between gap-3 rounded-lg border border-border p-3 text-sm">
                          <div>
                            <p className="font-medium">{q.supplierName}</p>
                            <p className="text-muted-foreground">
                              {q.brand} · {QUALITY[q.quality] ?? q.quality} · {q.warrantyMonths}m warranty
                            </p>
                          </div>
                          <div className="flex flex-col items-end gap-1">
                            <span className="font-semibold tabular-nums">{money(q.unitPrice * q.quantity, q.currency)}</span>
                            <StatusPill status={q.status} />
                          </div>
                        </li>
                      ))}
                    </ul>
                  ))}
                {isSupplier && mine && (
                  <div className="flex items-center justify-between gap-3 rounded-lg bg-muted p-3 text-sm">
                    <div>
                      <p className="font-medium">
                        Your quote · {money(mine.unitPrice * mine.quantity, mine.currency)}
                      </p>
                      <p className="text-muted-foreground">
                        {mine.brand} · {QUALITY[mine.quality]} · {AVAILABILITY[mine.availability]} · v{mine.version}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <StatusPill status={mine.status} />
                      {mine.status === "active" && <WithdrawButton quoteId={mine.id} />}
                    </div>
                  </div>
                )}
                {canQuote && !l.awardedQuoteId && mine?.status !== "accepted" && <QuoteForm line={l} existing={mine} />}
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}

function LineHeader({ line }: { line: { position: number; description: string; oemNumber: string | null; quantity: number; qualities: string[]; awardedQuoteId: string | null } }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-start justify-between gap-3">
        <p className="font-medium">
          {line.position}. {line.description} <span className="text-muted-foreground">× {line.quantity}</span>
        </p>
        {line.awardedQuoteId && <StatusPill status="awarded" />}
      </div>
      <p className="text-xs text-muted-foreground">
        {line.oemNumber ? <span className="font-mono">{line.oemNumber}</span> : "No OEM number"} ·{" "}
        {line.qualities.length ? line.qualities.map((q) => QUALITY[q] ?? q).join(", ") : "Any quality"}
      </p>
    </div>
  )
}
