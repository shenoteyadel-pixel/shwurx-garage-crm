import { requireMarketplacePage } from "@/lib/parts-network/crm-admin"
import { market, orgName } from "@/lib/parts-network/market/store"
import { SectionTitle, aed, fmtDate } from "@/components/parts-network/bits"
import { Empty, StatusPill, QUALITY_LABEL } from "@/components/parts-network/market-bits"

export default async function RequestsPage() {
  await requireMarketplacePage()
  const m = market()
  const requests = [...m.requests].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  return (
    <div className="flex flex-col gap-6">
      <SectionTitle title="Requests & quotations" sub="Every spare-parts request from garages and the quotes suppliers sent back. Read-only here; garages and suppliers act in their own portals." />
      {requests.length === 0 ? <Empty>No requests yet.</Empty> : requests.map((r) => {
        const quotes = m.quotes.filter((q) => q.requestId === r.id)
        return (
          <article key={r.id} className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold">{r.vehicle.make} {r.vehicle.model}{r.vehicle.year ? ` ${r.vehicle.year}` : ""} <span className="font-normal text-muted-foreground">· {orgName(r.buyerOrgId)} · {fmtDate(r.createdAt)}{r.jobCardId ? ` · job ${r.jobCardId}` : ""}</span></p>
              <StatusPill status={r.status} />
            </div>
            <ul className="flex flex-col gap-2">
              {r.lines.map((l) => {
                const lq = quotes.filter((q) => q.lineId === l.id)
                return (
                  <li key={l.id} className="flex flex-col gap-1 rounded-lg bg-muted/50 p-2">
                    <p>{l.quantity} × {l.description}{l.oemNumber ? ` (${l.oemNumber})` : ""}</p>
                    {lq.length === 0 ? <p className="text-xs text-muted-foreground">No quotes yet</p> : (
                      <ul className="flex flex-col gap-1 text-xs">
                        {lq.map((q) => (
                          <li key={q.id} className="flex flex-wrap justify-between gap-2">
                            <span>{m.suppliers.find((s) => s.id === q.supplierId)?.name ?? q.supplierId} · {QUALITY_LABEL[q.quality] ?? q.quality}</span>
                            <span className="flex items-center gap-2"><span className="tabular-nums">{aed(q.unitPrice)}</span><StatusPill status={q.status} /></span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                )
              })}
            </ul>
          </article>
        )
      })}
    </div>
  )
}
