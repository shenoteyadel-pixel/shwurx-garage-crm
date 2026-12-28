import { requireMarketplacePage, can } from "@/lib/parts-network/crm-admin"
import { market, orgName } from "@/lib/parts-network/market/store"
import { adminRecords, nextDisputeStatuses } from "@/lib/parts-network/market/admin-records"
import { SectionTitle, fmtDate } from "@/components/parts-network/bits"
import { Empty, StatusPill } from "@/components/parts-network/market-bits"
import { DisputeMove, OpenDisputeForm } from "@/components/marketplace/admin-forms"

export default async function DisputesPage() {
  const { ctx } = await requireMarketplacePage()
  const manage = can(ctx, "marketplace.manage")
  const m = market()
  const disputes = [...adminRecords().disputes].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  const orgs = m.orgs.filter((o) => o.type !== "swurx").map((o) => ({ id: o.id, name: o.name }))
  const orders = m.orders.map((o) => ({ id: o.id, label: `${o.poNumber} · ${orgName(o.buyerOrgId)}` }))
  return (
    <div className="flex flex-col gap-6">
      <SectionTitle title="Complaints & disputes" sub="Log complaints from garages, customers or suppliers, investigate, and record the outcome. Both sides are notified at each step." />
      {manage && (
        <section className="rounded-xl border border-border bg-card p-4">
          <h2 className="mb-3 text-base font-semibold">Log a complaint</h2>
          <OpenDisputeForm orgs={orgs} orders={orders} />
        </section>
      )}
      {disputes.length === 0 ? <Empty>No complaints or disputes.</Empty> : disputes.map((d) => (
        <article key={d.id} className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold">{d.id} · {d.subject}</p>
            <StatusPill status={d.status} />
          </div>
          <p className="text-muted-foreground">{d.category.replaceAll("_", " ")} · from {orgName(d.complainantOrgId)}{d.againstOrgId ? ` against ${orgName(d.againstOrgId)}` : ""} · {fmtDate(d.openedAt)}</p>
          <p className="leading-relaxed">{d.detail}</p>
          {d.resolution && <p>Outcome: {d.resolution}</p>}
          {manage && <DisputeMove id={d.id} version={d.version} options={nextDisputeStatuses(d.status)} />}
        </article>
      ))}
    </div>
  )
}
