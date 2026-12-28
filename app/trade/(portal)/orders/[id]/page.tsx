import Link from "next/link"
import { notFound } from "next/navigation"
import { allowedOrderActions, getOrder, requireTradeActor } from "@/lib/trade/live"
import { StatusPill } from "@/components/parts-network/market-bits"
import { OrderActions } from "@/components/trade/order-actions"
import { ACTION_LABEL, QUALITY, money, when } from "@/components/trade/format"

export default async function TradeOrder({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const actor = await requireTradeActor()
  const o = await getOrder(id)
  if (!o) notFound()
  const actions = allowedOrderActions(o, actor)

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4">
        <div className="flex items-start justify-between gap-3">
          <h1 className="font-mono text-lg font-semibold">{o.poNumber}</h1>
          <StatusPill status={o.status} />
        </div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
          <dt className="text-muted-foreground">Supplier</dt>
          <dd>{o.supplierName}</dd>
          <dt className="text-muted-foreground">Created</dt>
          <dd>{when(o.createdAt)}</dd>
          <dt className="text-muted-foreground">Expected</dt>
          <dd>{when(o.estimatedDeliveryAt)}</dd>
          {o.vin && actor.side !== "supplier" && (
            <>
              <dt className="text-muted-foreground">VIN</dt>
              <dd className="font-mono">{o.vin}</dd>
            </>
          )}
          {o.shipment?.carrier && (
            <>
              <dt className="text-muted-foreground">Shipment</dt>
              <dd>
                {o.shipment.carrier}
                {o.shipment.trackingRef ? ` · ${o.shipment.trackingRef}` : ""}
              </dd>
            </>
          )}
        </dl>
        {actor.side !== "supplier" && (
          <Link href={`/trade/requests/${o.requestId}`} className="self-start text-sm text-primary underline-offset-4 hover:underline">
            View request
          </Link>
        )}
      </div>

      <div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4">
        <h2 className="text-sm font-semibold">Parts</h2>
        <ul className="flex flex-col divide-y divide-border">
          {o.lines.map((l) => (
            <li key={l.id} className="flex items-start justify-between gap-3 py-2 text-sm">
              <div>
                <p className="font-medium">
                  {l.description} <span className="text-muted-foreground">× {l.quantity}</span>
                </p>
                <p className="text-muted-foreground">
                  <span className="font-mono">{l.partNumber}</span> · {l.brand} · {QUALITY[l.quality] ?? l.quality} · {l.warrantyMonths}m warranty
                </p>
              </div>
              <span className="tabular-nums">{money(l.unitPrice * l.quantity, o.currency)}</span>
            </li>
          ))}
        </ul>
        <dl className="flex flex-col gap-1 border-t border-border pt-2 text-sm">
          <Row label="Subtotal" value={money(o.subtotal, o.currency)} />
          <Row label="Delivery" value={money(o.deliveryFee, o.currency)} />
          <Row label="VAT" value={money(o.vat, o.currency)} />
          <Row label="Total" value={money(o.total, o.currency)} strong />
        </dl>
      </div>

      {actions.length > 0 && <OrderActions orderId={o.id} version={o.version} actions={actions} />}

      <div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4">
        <h2 className="text-sm font-semibold">History</h2>
        <ol className="flex flex-col gap-2">
          {o.events.map((e) => (
            <li key={e.id} className="flex items-start justify-between gap-3 text-sm">
              <span>
                {ACTION_LABEL[e.kind] ?? e.kind}
                {e.note ? <span className="text-muted-foreground"> · {e.note}</span> : null}
              </span>
              <time dateTime={e.at} className="shrink-0 text-muted-foreground">
                {when(e.at)}
              </time>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between ${strong ? "font-semibold" : "text-muted-foreground"}`}>
      <dt>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  )
}
