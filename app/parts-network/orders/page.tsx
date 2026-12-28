import Link from "next/link"
import { requireNetworkActor } from "@/lib/parts-network/server"
import { orgName, supplierRecord } from "@/lib/parts-network/market/store"
import { sideOf, visibleOrders } from "@/lib/parts-network/market/views"
import { SectionTitle, aed, fmtDate } from "@/components/parts-network/bits"
import { Empty, StatusPill } from "@/components/parts-network/market-bits"

export default async function OrdersPage() {
  const { actor } = await requireNetworkActor()
  const side = sideOf(actor)
  const orders = [...visibleOrders(actor)].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  return (
    <div className="flex flex-col gap-5">
      <SectionTitle title="Purchase orders" sub="Every accepted quotation becomes a purchase order with an invoice, delivery tracking, parts passports and warranty records." />
      {orders.length === 0 ? (
        <Empty>No orders yet. Accept a quotation on a parts request to create one.</Empty>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr className="border-b border-border">
                <th className="p-3 text-start">PO</th>
                <th className="p-3 text-start">{side === "supplier" ? "Buyer" : "Supplier"}</th>
                <th className="p-3 text-start">Parts</th>
                <th className="p-3 text-end">Total</th>
                <th className="p-3 text-start">Date</th>
                <th className="p-3 text-start">Status</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id} className="border-b border-border last:border-0">
                  <td className="p-3"><Link href={`/parts-network/orders/${o.id}`} className="font-mono text-primary underline-offset-2 hover:underline">{o.poNumber}</Link></td>
                  <td className="p-3">{side === "supplier" ? orgName(o.buyerOrgId) : supplierRecord(o.supplierId)?.name}</td>
                  <td className="p-3 text-xs">{o.lines.map((l) => `${l.quantity}× ${l.description}`).join(", ")}</td>
                  <td className="p-3 text-end font-mono">{aed(o.total)}</td>
                  <td className="p-3">{fmtDate(o.createdAt)}</td>
                  <td className="p-3"><StatusPill status={o.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
