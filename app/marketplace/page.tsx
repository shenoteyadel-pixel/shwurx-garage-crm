import Link from "next/link"
import { requireMarketplacePage, can } from "@/lib/parts-network/crm-admin"
import { financeSummary, marketOverview, supplierPerformance } from "@/lib/parts-network/market/analytics"
import { market } from "@/lib/parts-network/market/store"
import { SectionTitle, Stat, aed, fmtDate } from "@/components/parts-network/bits"
import { StatusPill } from "@/components/parts-network/market-bits"

export default async function MarketplaceOverview() {
  const { ctx } = await requireMarketplacePage()
  const o = marketOverview()
  const f = can(ctx, "marketplace.finance") ? financeSummary() : null
  const attention = supplierPerformance().filter((r) => r.recommendation.action === "review" || r.recommendation.action === "suspend_review")
  const recent = [...market().orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 6)
  const todo = [
    { n: o.pendingApprovals, label: "accounts waiting for approval", href: "/marketplace/businesses" },
    { n: o.unverifiedBrands, label: "brand authorisations to verify", href: "/marketplace/businesses" },
    { n: o.awaitingCustomer, label: "orders waiting for customer approval", href: "/marketplace/orders" },
    { n: o.openClaims, label: "open warranty claims", href: "/marketplace/warranty" },
    { n: o.flaggedPassports, label: "parts flagged for authenticity", href: "/marketplace/passports" },
    { n: o.openDisputes, label: "open complaints or disputes", href: "/marketplace/disputes" },
  ].filter((t) => t.n > 0)

  return (
    <div className="flex flex-col gap-6">
      <SectionTitle title="Parts Marketplace" sub="One place to run the SWURX Parts Network. Every number here comes from the same records the partner portals use." />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Suppliers" value={String(o.suppliers)} hint={`${o.garages} garages`} />
        <Stat label="Open requests" value={String(o.openRequests)} hint={`${o.liveQuotes} live quotes`} />
        <Stat label="Active orders" value={String(o.activeOrders)} />
        {f ? <Stat label="Platform revenue" value={aed(f.platformRevenue)} hint={`GMV ${aed(f.gmv)}`} /> : <Stat label="Open claims" value={String(o.openClaims)} />}
      </div>

      <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
        <h2 className="text-base font-semibold">Needs attention</h2>
        {todo.length === 0 ? <p className="text-sm text-muted-foreground">Nothing waiting right now.</p> : (
          <ul className="flex flex-col divide-y divide-border">
            {todo.map((t) => (
              <li key={t.label}>
                <Link href={t.href} className="flex items-center justify-between gap-3 py-2 text-sm hover:underline">
                  <span><span className="font-semibold">{t.n}</span> {t.label}</span>
                  <span aria-hidden className="text-muted-foreground">→</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
          <h2 className="text-base font-semibold">Latest purchase orders</h2>
          <ul className="flex flex-col gap-2">
            {recent.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2 text-sm">
                <span className="truncate">{r.poNumber} · {fmtDate(r.createdAt)}</span>
                <span className="flex items-center gap-2"><span className="tabular-nums">{aed(r.total)}</span><StatusPill status={r.status} /></span>
              </li>
            ))}
          </ul>
        </section>
        <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
          <h2 className="text-base font-semibold">Suppliers to review</h2>
          {attention.length === 0 ? <p className="text-sm text-muted-foreground">All suppliers are within targets.</p> : (
            <ul className="flex flex-col gap-2">
              {attention.map((s) => (
                <li key={s.id} className="text-sm">
                  <span className="font-medium">{s.name}</span> <span className="text-muted-foreground">— {s.recommendation.reasons[0]}</span>
                </li>
              ))}
            </ul>
          )}
          <Link href="/marketplace/performance" className="text-sm font-medium text-primary hover:underline">See all supplier performance</Link>
        </section>
      </div>
    </div>
  )
}
