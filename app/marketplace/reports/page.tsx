import { requireMarketplacePage } from "@/lib/parts-network/crm-admin"
import { financeSummary, purchasingAnalytics } from "@/lib/parts-network/market/analytics"
import { SectionTitle, Stat, aed } from "@/components/parts-network/bits"
import { QUALITY_LABEL } from "@/components/parts-network/market-bits"

function Bars({ title, rows }: { title: string; rows: { key: string; total: number; count?: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.total))
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
      <h2 className="text-base font-semibold">{title}</h2>
      {rows.length === 0 ? <p className="text-sm text-muted-foreground">No data yet.</p> : (
        <ul className="flex flex-col gap-2">
          {rows.map((r) => (
            <li key={r.key} className="flex flex-col gap-1 text-sm">
              <div className="flex justify-between gap-2"><span className="truncate">{r.key}</span><span className="tabular-nums">{aed(r.total)}{r.count != null ? ` · ${r.count}` : ""}</span></div>
              <div className="h-2 rounded-full bg-muted"><div className="h-2 rounded-full bg-primary" style={{ width: `${(r.total / max) * 100}%` }} /></div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export default async function ReportsPage() {
  await requireMarketplacePage(["marketplace.finance", "reports.financial"])
  const a = purchasingAnalytics()
  const f = financeSummary()
  return (
    <div className="flex flex-col gap-6">
      <SectionTitle title="Marketplace reports" sub="Revenue, profitability and purchasing analytics across the Parts Network." />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Platform revenue" value={aed(f.platformRevenue)} />
        <Stat label="Net after refunds" value={aed(f.platformRevenue - f.refunds)} />
        <Stat label="Requests quoted" value={`${(a.quoteCoverage * 100).toFixed(0)}%`} hint={`${a.requests} requests`} />
        <Stat label="Request → order" value={`${(a.conversion * 100).toFixed(0)}%`} />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Bars title="Spend by month" rows={a.byMonth} />
        <Bars title="Spend by supplier" rows={a.bySupplier} />
        <Bars title="Spend by garage" rows={a.byBuyer} />
        <Bars title="Spend by part quality" rows={a.byQuality.map((q) => ({ key: QUALITY_LABEL[q.key] ?? q.key, total: q.total }))} />
      </div>
    </div>
  )
}
