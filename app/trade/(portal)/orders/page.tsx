import Link from "next/link"
import { listOrders, requireTradeActor } from "@/lib/trade/live"
import { Empty, StatusPill } from "@/components/parts-network/market-bits"
import { money, when } from "@/components/trade/format"

export default async function TradeOrders() {
  const actor = await requireTradeActor()
  const orders = await listOrders(actor)
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="text-balance text-xl font-semibold">Purchase orders</h1>
        <p className="text-pretty text-sm leading-relaxed text-muted-foreground">Every step is recorded in the order history.</p>
      </div>
      {orders.length === 0 ? (
        <Empty>No orders yet. Orders appear here once a quote is accepted.</Empty>
      ) : (
        <ul className="flex flex-col gap-2">
          {orders.map((o) => (
            <li key={o.id}>
              <Link href={`/trade/orders/${o.id}`} className="flex flex-col gap-1 rounded-xl border border-border bg-card p-4 hover:border-primary">
                <div className="flex items-start justify-between gap-3">
                  <p className="font-mono text-sm font-semibold">{o.poNumber}</p>
                  <StatusPill status={o.status} />
                </div>
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="text-muted-foreground">
                    {actor.side === "supplier" ? "Placed" : o.supplierName} · {when(o.createdAt)}
                  </span>
                  <span className="font-semibold tabular-nums">{money(o.total, o.currency)}</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
