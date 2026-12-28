import { requireMarketplacePage, can } from "@/lib/parts-network/crm-admin"
import { market, orgName } from "@/lib/parts-network/market/store"
import { SectionTitle, aed, fmtDate } from "@/components/parts-network/bits"
import { Empty, StatusPill } from "@/components/parts-network/market-bits"
import { CrmCancelOrder } from "@/components/marketplace/admin-forms"

const CANCELLABLE = ["pending_customer_approval", "placed", "confirmed"]

export default async function OrdersPage() {
  const { ctx } = await requireMarketplacePage()
  const manage = can(ctx, "marketplace.manage")
  const m = market()
  const orders = [...m.orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  return (
    <div className="flex flex-col gap-6">
      <SectionTitle title="Purchase orders & deliveries" sub="One record per order, shared with the garage and supplier portals. Linked job cards point back to the CRM job card, never a copy." />
      {orders.length === 0 ? <Empty>No orders yet.</Empty> : (
        <div className="flex flex-col gap-3">
          {orders.map((o) => (
            <article key={o.id} className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold">{o.poNumber} <span className="font-normal text-muted-foreground">· {orgName(o.buyerOrgId)} → {m.suppliers.find((s) => s.id === o.supplierId)?.name ?? o.supplierId}</span></p>
                <StatusPill status={o.status} />
              </div>
              <p className="text-muted-foreground">{fmtDate(o.createdAt)}{o.jobCardId ? ` · job card ${o.jobCardId}` : ""} · {o.lines.length} line(s) · <span className="tabular-nums text-foreground">{aed(o.total)}</span></p>
              {o.receipt && <p>Delivery check: {o.receipt.result}</p>}
              {manage && CANCELLABLE.includes(o.status) && <CrmCancelOrder orderId={o.id} version={o.version} />}
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
