import Link from "next/link"
import { notFound } from "next/navigation"
import { requireNetworkActor } from "@/lib/parts-network/server"
import { authorize } from "@/lib/parts-network/access"
import { market, orgName, supplierForOrg, supplierRecord } from "@/lib/parts-network/market/store"
import { compareLine } from "@/lib/parts-network/market/engine"
import { sideOf, visibleQuotes, visibleRequests } from "@/lib/parts-network/market/views"
import { SectionTitle, SourceTag, fmtDate } from "@/components/parts-network/bits"
import { CancelRequestButton, ComparePanel, QuoteForm, type CompareRow } from "@/components/parts-network/market-forms"
import { QUALITY_LABEL, StatusPill } from "@/components/parts-network/market-bits"

export default async function RequestDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { actor } = await requireNetworkActor()
  const req = visibleRequests(actor).find((r) => r.id === id)
  if (!req) notFound()
  const side = sideOf(actor)
  const s = market()
  const sup = supplierForOrg(actor.orgId)
  const quotes = visibleQuotes(actor, id)
  const orders = s.orders.filter((o) => o.requestId === id && (side !== "supplier" || o.supplierId === sup?.id))
  const isOwner = req.buyerOrgId === actor.orgId
  const v = req.vehicle

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <SectionTitle title={`${req.id} · ${[v.make, v.model, v.year].filter(Boolean).join(" ") || "Vehicle"}`} sub={`Raised ${fmtDate(req.createdAt)} by ${side === "supplier" ? "a verified buyer" : orgName(req.buyerOrgId)} · quoting closes ${fmtDate(req.closesAt)}`} />
        <div className="flex items-center gap-2">
          <StatusPill status={req.status} />
          {isOwner && ["open", "partially_awarded"].includes(req.status) && <CancelRequestButton id={req.id} />}
        </div>
      </div>

      <section className="grid gap-3 rounded-xl border border-border bg-card p-4 text-sm md:grid-cols-4">
        <div><div className="text-xs text-muted-foreground">VIN</div><div className="font-mono">{v.vin ?? "Not given"}</div></div>
        <div className="md:col-span-2">
          <div className="text-xs text-muted-foreground">VIN check</div>
          {req.vinCheck ? <div className="flex flex-wrap items-center gap-2">{req.vinCheck.note} <SourceTag source={req.vinCheck.source} /></div> : <div>—</div>}
        </div>
        {req.jobCardId && <div><div className="text-xs text-muted-foreground">CRM job card</div><div className="font-mono">{req.jobCardId}</div></div>}
        {req.photos.length > 0 && (
          <div className="flex flex-wrap gap-2 md:col-span-4">
            {req.photos.map((p) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={p.sha256} src={p.dataUrl} alt="Photo of the requested part supplied by the buyer" className="h-24 w-24 rounded-lg border border-border object-cover" />
            ))}
          </div>
        )}
        {side !== "supplier" && (
          <div className="text-xs text-muted-foreground md:col-span-4">
            Matched suppliers: {req.matches.map((m) => `${supplierRecord(m.supplierId)?.name ?? m.supplierId} (${m.reasons.join(", ")})`).join(" · ") || "none — no supplier carries this brand or part yet"}
          </div>
        )}
      </section>

      {orders.length > 0 && (
        <section className="flex flex-wrap gap-2">
          {orders.map((o) => (
            <Link key={o.id} href={`/parts-network/orders/${o.id}`} className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm hover:border-primary">
              <span className="font-mono">{o.poNumber}</span> <StatusPill status={o.status} />
            </Link>
          ))}
        </section>
      )}

      {side === "supplier" && sup ? (
        <div className="flex flex-col gap-4">
          {req.lines.map((l) => {
            const mine = quotes.find((q) => q.lineId === l.id && q.status === "active") ?? null
            const closed = quotes.find((q) => q.lineId === l.id && q.status !== "active")
            const stock = s.inventory.filter((i) => i.supplierId === sup.id && i.quantity - i.reserved > 0)
            return (
              <section key={l.id} className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4">
                <h2 className="font-semibold">{l.quantity}× {l.description || "Part"} {l.oemNumber && <span className="font-mono text-sm text-muted-foreground">· {l.oemNumber}</span>}</h2>
                <p className="text-xs text-muted-foreground">
                  Accepts: {l.qualities.length ? l.qualities.map((q) => QUALITY_LABEL[q]).join(", ") : "any condition"}{l.notes && ` · ${l.notes}`}
                  {l.catalogMatch && ` · Catalog: ${l.catalogMatch.description}`}
                </p>
                {l.awardedQuoteId ? (
                  <p className="text-sm">{l.awardedQuoteId === mine?.id || quotes.some((q) => q.id === l.awardedQuoteId) ? "Your quotation was accepted." : "Awarded to another supplier."}</p>
                ) : req.status === "cancelled" ? (
                  <p className="text-sm text-muted-foreground">Request cancelled.</p>
                ) : authorize(actor, "quote.create", null).ok ? (
                  <QuoteForm
                    requestId={req.id}
                    lineId={l.id}
                    existingId={mine?.id ?? null}
                    stock={stock.map((i) => ({ id: i.id, label: `${i.partNumber} · ${i.brand} · ${QUALITY_LABEL[i.quality]} · ${i.quantity - i.reserved} free · AED ${i.unitPrice}`, partNumber: i.partNumber, brand: i.brand, quality: i.quality, unitPrice: i.unitPrice, warrantyMonths: i.warrantyMonths, leadTimeDays: i.leadTimeDays }))}
                    defaults={{
                      partNumber: mine?.partNumber ?? l.oemNumber ?? "", brand: mine?.brand ?? "", quality: mine?.quality ?? l.qualities[0] ?? "genuine",
                      unitPrice: mine ? String(mine.unitPrice) : "", warrantyMonths: mine ? String(mine.warrantyMonths) : "12", leadTimeDays: mine ? String(mine.leadTimeDays) : "0",
                      deliveryFee: mine ? String(mine.deliveryFee) : "0", availability: mine?.availability ?? "in_stock", notes: mine?.notes ?? "",
                    }}
                  />
                ) : (
                  <p className="text-sm text-muted-foreground">Your role can view but not quote.</p>
                )}
                {closed && !mine && <p className="text-xs text-muted-foreground">Your last quote: {closed.status.replace(/_/g, " ")}</p>}
              </section>
            )
          })}
        </div>
      ) : (
        <ComparePanel
          requestId={req.id}
          canAccept={isOwner && authorize(actor, "quote.accept", null).ok && ["open", "partially_awarded"].includes(req.status)}
          lines={req.lines.map((l) => ({
            id: l.id,
            awarded: Boolean(l.awardedQuoteId),
            title: `${l.quantity}× ${l.description || l.oemNumber}${l.oemNumber ? ` · ${l.oemNumber}` : ""}${l.catalogMatch ? "" : " · no catalog match"}`,
            rows: compareLine(req, l.id).map((c): CompareRow => ({
              id: c.quote.id, supplier: c.supplier.name, verified: c.supplier.tradeLicence.status === "verified", partNumber: c.quote.partNumber, brand: c.quote.brand,
              quality: c.quote.quality, unitPrice: c.quote.unitPrice, qty: c.quote.quantity, landedTotal: c.landedTotal, warrantyMonths: c.quote.warrantyMonths,
              availability: c.quote.availability, eta: fmtDate(c.eta), score: c.score, recommended: c.recommended, reasons: c.reasons, flags: c.flags,
            })),
          }))}
        />
      )}
    </div>
  )
}
