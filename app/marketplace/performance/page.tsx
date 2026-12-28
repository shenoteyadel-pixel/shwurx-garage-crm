import { requireMarketplacePage } from "@/lib/parts-network/crm-admin"
import { supplierPerformance } from "@/lib/parts-network/market/analytics"
import { SectionTitle, aed } from "@/components/parts-network/bits"
import { StatusPill } from "@/components/parts-network/market-bits"

const pct = (n: number) => `${(n * 100).toFixed(0)}%`
const ACTION_LABEL = { prefer: "Prefer", monitor: "Monitor", review: "Review", suspend_review: "Consider suspending" } as const

export default async function PerformancePage() {
  await requireMarketplacePage()
  const rows = supplierPerformance()
  return (
    <div className="flex flex-col gap-6">
      <SectionTitle title="Supplier performance & recommendations" sub="Scores come from delivery, accuracy, warranty and quality history. Recommendations show their reasons and are never applied automatically." />
      <div className="flex flex-col gap-3">
        {rows.map((r) => (
          <article key={r.id} className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold">{r.name} <span className="font-normal text-muted-foreground">· overall {pct(r.overall)}</span></p>
              <StatusPill status={ACTION_LABEL[r.recommendation.action]} />
            </div>
            <dl className="grid grid-cols-2 gap-2 md:grid-cols-6">
              {[["On time", pct(r.onTime)], ["Accuracy", pct(r.accuracy)], ["Warranty honoured", pct(r.warrantyHonoured)], ["Rating", r.rating.toFixed(1)], ["Response", `${r.responseMinutes} min`], ["Marketplace spend", aed(r.marketSpend)]].map(([k, v]) => (
                <div key={k} className="flex flex-col"><dt className="text-xs text-muted-foreground">{k}</dt><dd className="font-medium tabular-nums">{v}</dd></div>
              ))}
            </dl>
            <ul className="flex flex-col gap-1 text-muted-foreground">
              {r.recommendation.reasons.map((x) => <li key={x}>{x}</li>)}
            </ul>
          </article>
        ))}
      </div>
    </div>
  )
}
