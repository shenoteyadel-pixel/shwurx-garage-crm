import Link from "next/link"
import { notFound } from "next/navigation"
import { requireNetworkActor } from "@/lib/parts-network/server"
import { state } from "@/lib/parts-network/demo-store"
import { orgName, supplierRecord } from "@/lib/parts-network/market/store"
import { orderParty } from "@/lib/parts-network/market/engine"
import { allowedOrderActions, visibleOrders } from "@/lib/parts-network/market/views"
import { AuthenticityBadge, SectionTitle, aed, fmtDate } from "@/components/parts-network/bits"
import { OrderActions, PassportFitment } from "@/components/parts-network/market-forms"
import { QUALITY_LABEL, StatusPill } from "@/components/parts-network/market-bits"

const FLOW = ["placed", "confirmed", "shipped", "delivered", "completed"] as const

export default async function OrderDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { actor } = await requireNetworkActor()
  const o = visibleOrders(actor).find((x) => x.id === id)
  if (!o) notFound()
  const party = orderParty(o, actor)
  const supplier = supplierRecord(o.supplierId)
  const passports = state().passports.filter((p) => o.passportIds.includes(p.id))
  const canFit = party === "buyer" && ["workshop_owner", "parts_manager", "technician", "service_advisor"].includes(actor.role)
  const stepIdx = FLOW.indexOf(o.status as (typeof FLOW)[number])

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
        <SectionTitle title={`Purchase order ${o.poNumber}`} sub={`${orgName(o.buyerOrgId)} → ${supplier?.name ?? o.supplierId} · request ${o.requestId}${o.jobCardId && party !== "supplier" ? ` · job card ${o.jobCardId}` : ""}`} />
        <StatusPill status={o.status} />
      </div>

      {stepIdx >= 0 && (
        <ol className="grid grid-cols-5 gap-1 text-center text-xs" aria-label="Order progress">
          {FLOW.map((f, i) => (
            <li key={f} aria-current={i === stepIdx ? "step" : undefined} className={i <= stepIdx ? "rounded-md bg-primary py-1.5 font-medium capitalize text-primary-foreground" : "rounded-md bg-muted py-1.5 capitalize text-muted-foreground"}>{f}</li>
          ))}
        </ol>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 lg:col-span-2">
          <h2 className="font-semibold">Lines</h2>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead className="text-xs text-muted-foreground"><tr className="border-b border-border"><th className="p-2 text-start">Part</th><th className="p-2 text-start">Condition</th><th className="p-2 text-end">Qty</th><th className="p-2 text-end">Unit</th><th className="p-2 text-start">Warranty</th></tr></thead>
              <tbody>
                {o.lines.map((l) => (
                  <tr key={l.quoteId} className="border-b border-border last:border-0">
                    <td className="p-2"><div>{l.description}</div><div className="font-mono text-xs text-muted-foreground">{l.partNumber} · {l.brand}</div></td>
                    <td className="p-2">{QUALITY_LABEL[l.quality]}</td>
                    <td className="p-2 text-end">{l.quantity}</td>
                    <td className="p-2 text-end font-mono">{aed(l.unitPrice)}</td>
                    <td className="p-2">{l.warrantyMonths ? `${l.warrantyMonths} months (supplier)` : "None"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <dl className="grid grid-cols-2 gap-1 self-end text-sm md:w-72">
            <dt className="text-muted-foreground">Subtotal</dt><dd className="text-end font-mono">{aed(o.subtotal)}</dd>
            <dt className="text-muted-foreground">Delivery</dt><dd className="text-end font-mono">{aed(o.deliveryFee)}</dd>
            <dt className="text-muted-foreground">VAT 5%</dt><dd className="text-end font-mono">{aed(o.vat)}</dd>
            <dt className="font-semibold">Total</dt><dd className="text-end font-mono font-semibold">{aed(o.total)}</dd>
            {(party === "admin" || party === "supplier") && <><dt className="text-muted-foreground">Commission</dt><dd className="text-end font-mono">{o.commissionPct ? `${aed(o.commission)} (${o.commissionPct}%)` : "Off"}</dd></>}
          </dl>
        </section>

        <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 text-sm">
          <h2 className="font-semibold">Documents & delivery</h2>
          <div><div className="text-xs text-muted-foreground">Invoice</div>{o.invoice ? <div className="font-mono">{o.invoice.number} · {aed(o.invoice.amount)} · {fmtDate(o.invoice.issuedAt)}</div> : <div>Not issued yet</div>}</div>
          <div><div className="text-xs text-muted-foreground">Shipment</div>{o.shipment ? <div>{o.shipment.carrier} · <span className="font-mono">{o.shipment.trackingRef}</span>{o.shipment.eta && ` · ETA ${fmtDate(o.shipment.eta)}`}</div> : <div>Not shipped</div>}</div>
          <div><div className="text-xs text-muted-foreground">Receipt</div>{o.receipt ? <div>{o.receipt.result === "correct" ? "Correct parts received" : "Wrong or damaged parts reported"}{o.receipt.note && ` — ${o.receipt.note}`}</div> : <div>Awaiting delivery</div>}</div>
          {o.transactionId && party !== "customer" && <div><div className="text-xs text-muted-foreground">Payment record</div><Link href="/parts-network/security" className="font-mono text-primary underline-offset-2 hover:underline">{o.transactionId}</Link></div>}
        </section>
      </div>

      <OrderActions orderId={o.id} version={o.version} allowed={allowedOrderActions(o, actor)} lines={o.lines.map((l) => ({ lineId: l.lineId, description: l.description, quantity: l.quantity }))} />

      {passports.length > 0 && (
        <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
          <h2 className="font-semibold">Parts passports</h2>
          <p className="text-xs text-muted-foreground">One passport per unit. Inspect each part, then record installation to activate the warranty.</p>
          <ul className="flex flex-col gap-3">
            {passports.map((p) => (
              <li key={p.id} className="flex flex-col gap-2 rounded-lg border border-border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link href={`/parts-network/passports/${p.id}`} className="font-mono text-sm text-primary underline-offset-2 hover:underline">{p.id}</Link>
                  <span className="flex flex-wrap items-center gap-2 text-xs">
                    {p.serialOrBatch?.value && <span className="font-mono">S/N {p.serialOrBatch.value}</span>}
                    <AuthenticityBadge status={p.authenticity} />
                    {p.certificates.length > 0 && <span>{p.certificates.length} warranty certificate(s)</span>}
                  </span>
                </div>
                {canFit && <PassportFitment passportId={p.id} inspected={p.history.some((h) => h.type === "inspected")} installed={Boolean(p.installedAt)} defaultVin={o.vin ?? ""} />}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4">
        <h2 className="font-semibold">Timeline</h2>
        <ol className="flex flex-col gap-2 border-s border-border ps-4 text-sm">
          {[...o.events].reverse().map((e, i) => (
            <li key={i} className="flex flex-col">
              <span className="text-xs text-muted-foreground">{new Date(e.at).toLocaleString("en-GB")} · {e.actor}</span>
              <span><span className="font-medium capitalize">{e.status.replace(/_/g, " ")}</span>{e.note && ` — ${e.note}`}</span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  )
}
