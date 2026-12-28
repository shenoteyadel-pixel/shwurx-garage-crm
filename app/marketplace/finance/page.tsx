import { requireMarketplacePage } from "@/lib/parts-network/crm-admin"
import { financeSummary } from "@/lib/parts-network/market/analytics"
import { adminRecords } from "@/lib/parts-network/market/admin-records"
import { market, orgName } from "@/lib/parts-network/market/store"
import { SectionTitle, Stat, aed, fmtDate } from "@/components/parts-network/bits"
import { Empty, StatusPill } from "@/components/parts-network/market-bits"
import { RefundForm } from "@/components/marketplace/admin-forms"

const PAID = ["confirmed", "shipped", "delivered", "completed"]

export default async function FinancePage() {
  await requireMarketplacePage(["marketplace.finance"])
  const f = financeSummary()
  const m = market()
  const disputes = adminRecords().disputes
  return (
    <div className="flex flex-col gap-6">
      <SectionTitle title="Payments, refunds, memberships & commissions" sub="No payment provider is connected in preview. Refunds are recorded for manual payout and can never exceed what was paid." />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Order value (GMV)" value={aed(f.gmv)} />
        <Stat label="Commission" value={aed(f.commission)} hint={m.config.commissionsEnabled ? `${m.config.defaultCommissionPct}% default` : "off"} />
        <Stat label="Memberships / month" value={aed(f.membershipMonthly)} hint={m.config.membershipsEnabled ? "on" : "off"} />
        <Stat label="Refunds recorded" value={aed(f.refunds)} />
      </div>
      <section className="flex flex-col gap-3">
        <h2 className="text-base font-semibold">Orders</h2>
        {f.orders.length === 0 ? <Empty>No orders.</Empty> : f.orders.map((o) => {
          const remaining = Math.max(0, Math.round((o.total - o.refunded) * 100) / 100)
          return (
            <article key={o.id} className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold">{o.poNumber} <span className="font-normal text-muted-foreground">· {orgName(o.buyerOrgId)}</span></p>
                <span className="flex items-center gap-2 tabular-nums">{aed(o.total)} · fee {aed(o.commission)}<StatusPill status={o.status} /></span>
              </div>
              {o.refunded > 0 && <p>Refunded {aed(o.refunded)}</p>}
              {PAID.includes(o.status) && remaining > 0 && (
                <RefundForm orderId={o.id} remaining={remaining} disputes={disputes.filter((d) => d.orderId === o.id).map((d) => ({ id: d.id, subject: d.subject }))} />
              )}
            </article>
          )
        })}
      </section>
      {f.refundList.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-base font-semibold">Refund log</h2>
          <ul className="flex flex-col gap-1 text-sm">
            {f.refundList.map((r) => <li key={r.id} className="flex justify-between gap-2"><span>{r.id} · {r.reason} · {fmtDate(r.createdAt)}</span><span className="tabular-nums">{aed(r.amount)}</span></li>)}
          </ul>
        </section>
      )}
      <section className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4 text-sm">
        <h2 className="text-base font-semibold">Workshop parts profitability</h2>
        <p>Revenue {aed(f.workshopPartsRevenue)} · cost {aed(f.workshopPartsCost)} · margin {f.workshopPartsMargin}%</p>
      </section>
    </div>
  )
}
