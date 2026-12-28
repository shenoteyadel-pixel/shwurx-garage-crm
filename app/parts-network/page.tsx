import { requireNetworkActor, scopedData } from "@/lib/parts-network/server"
import { state } from "@/lib/parts-network/demo-store"
import { rankOffers, recommendBest, DEFAULT_WEIGHTS, FACTOR_LABELS, type ScoreFactor } from "@/lib/parts-network/scoring"
import { detectSuspiciousPrices } from "@/lib/parts-network/anomalies"
import { authorize } from "@/lib/parts-network/access"
import { Card } from "@/components/ui"
import { SectionTitle, aed, Denied } from "@/components/parts-network/bits"
import { WeightsForm } from "@/components/parts-network/weights-form"
import { cn } from "@/lib/utils"

export default async function SupplierSelectionPage() {
  const { actor } = await requireNetworkActor()
  const data = scopedData(actor)
  if (!authorize(actor, "quote.view", null).ok) return <Denied what="supplier quotations" />
  const weights = state().weights[actor.orgId] ?? DEFAULT_WEIGHTS
  const canConfigure = authorize(actor, "weights.configure", null)
  const priceAlerts = detectSuspiciousPrices(data.quotes)

  return (
    <div className="flex flex-col gap-5">
      <SectionTitle title="Intelligent Supplier Selection" sub="Offers are ranked by an overall score — not by price alone. Blocked offers come from suppliers without a verified trade licence." />
      <WeightsForm initial={weights} canEdit={canConfigure.ok} reason={canConfigure.ok ? null : canConfigure.reason} />
      {data.requests.length === 0 && <Denied what="any parts requests" />}
      {data.requests.map((r) => {
        const offers = rankOffers(data.quotes.filter((q) => q.requestId === r.id), data.suppliers, weights)
        const best = recommendBest(offers)
        return (
          <Card key={r.id} className="flex flex-col gap-3 p-4">
            <div className="flex flex-col gap-1 md:flex-row md:items-baseline md:justify-between">
              <h2 className="font-semibold">{r.description}</h2>
              <span className="font-mono text-xs text-muted-foreground">{r.id} · {r.jobCardId} · OEM {r.oemNumber ?? "not yet identified"}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Supplier</th>
                    <th className="py-2 pr-3 font-medium">Part / quality</th>
                    <th className="py-2 pr-3 font-medium">Price</th>
                    {(Object.keys(FACTOR_LABELS) as ScoreFactor[]).map((f) => (
                      <th key={f} className="hidden py-2 pr-3 font-medium lg:table-cell">{FACTOR_LABELS[f]}</th>
                    ))}
                    <th className="py-2 pr-3 font-medium">Score</th>
                  </tr>
                </thead>
                <tbody>
                  {offers.map((o) => {
                    const sup = data.suppliers.find((s) => s.id === o.quotation.supplierId)
                    const alert = priceAlerts.find((a) => a.id === `price-${o.quotation.id}`)
                    const isBest = best?.quotation.id === o.quotation.id
                    return (
                      <tr key={o.quotation.id} className={cn("border-t border-border", isBest && "bg-primary/10", o.blocked && "opacity-60")}>
                        <td className="py-2 pr-3">
                          <div className="font-medium">{sup?.name}</div>
                          {isBest && <span className="text-xs font-semibold text-primary">Recommended best overall</span>}
                          {o.blocked && <span className="block text-xs text-destructive">Blocked: {o.blocked}</span>}
                          {alert && <span className="block text-xs text-destructive">Price signal: {alert.detail}</span>}
                        </td>
                        <td className="py-2 pr-3">
                          <div className="font-mono text-xs">{o.quotation.partNumber}</div>
                          <div className="text-xs text-muted-foreground">{o.quotation.brand} · {o.quotation.quality.replace("_", " ")} · {o.quotation.warrantyMonths} mo · {o.quotation.leadTimeDays}d</div>
                        </td>
                        <td className="py-2 pr-3 font-mono">{aed(o.quotation.price)}</td>
                        {(Object.keys(FACTOR_LABELS) as ScoreFactor[]).map((f) => (
                          <td key={f} className="hidden py-2 pr-3 font-mono text-xs lg:table-cell">{Math.round(o.factors[f] * 100)}</td>
                        ))}
                        <td className="py-2 pr-3 font-mono font-semibold">{o.total.toFixed(1)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            {best && <p className="text-pretty text-xs leading-relaxed text-muted-foreground">Why {best.supplier.name}: {best.reasons.join(" · ")}{best.isCheapest ? "" : " — recommended over the cheapest quote on overall value."}</p>}
          </Card>
        )
      })}
    </div>
  )
}
