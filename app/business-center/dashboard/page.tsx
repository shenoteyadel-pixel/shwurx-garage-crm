import Link from "next/link"
import { Card } from "@/components/ui"
import { TrendChart } from "@/components/business-center/trend-chart"
import { loadExecutiveDashboard, type Metric, type MetricStatus } from "@/lib/business-center/executive"
import { cn } from "@/lib/utils"

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

const STATUS: Record<MetricStatus, { label: string; className: string }> = {
  ok: { label: "Live data", className: "border-primary/40 bg-primary/10 text-primary" },
  partial: { label: "Partial", className: "border-warning/50 bg-warning/15 text-foreground" },
  missing: { label: "Missing data", className: "border-dashed border-border text-muted-foreground" },
}

function formatValue(m: Metric) {
  if (m.value === null) return "—"
  if (m.unit === "pct") return `${m.value > 0 ? "+" : ""}${m.value.toFixed(1)}%`
  return `AED ${new Intl.NumberFormat("en-AE", { maximumFractionDigits: 0 }).format(m.value)}`
}

function MetricCard({ m }: { m: Metric }) {
  const negative = m.value !== null && m.value < 0
  return (
    <Card className="flex flex-col gap-2 p-4">
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-xs font-medium text-muted-foreground">{m.label}</h3>
        <span className={cn("shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium", STATUS[m.status].className)}>
          {STATUS[m.status].label}
        </span>
      </div>
      <p className={cn("font-mono text-xl font-semibold", negative && "text-destructive")}>{formatValue(m)}</p>
      {m.note && <p className="text-xs leading-relaxed text-warning">{m.note}</p>}
      <details className="text-xs text-muted-foreground">
        <summary className="cursor-pointer select-none hover:text-foreground">How it&apos;s calculated</summary>
        <p className="mt-1 leading-relaxed">{m.formula}</p>
        {m.href && (
          <Link href={m.href} className="mt-1 inline-block font-medium text-primary hover:underline">
            View supporting data
          </Link>
        )}
      </details>
    </Card>
  )
}

export default async function ExecutiveDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string; month?: string }>
}) {
  const sp = await searchParams
  const d = await loadExecutiveDashboard(sp.year, sp.month)
  const thisYear = new Date().getFullYear()
  const years = Array.from({ length: thisYear - 2017 }, (_, i) => thisYear - i)
  const healthTone = d.health.score >= 70 ? "text-primary" : d.health.score >= 45 ? "text-warning" : "text-destructive"

  return (
    <div className="flex flex-col gap-6">
      <form method="get" className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Month
          <select
            name="month"
            defaultValue={d.period.month ? String(d.period.month) : "all"}
            className="h-9 rounded-md border border-border bg-background px-2 text-sm text-foreground"
          >
            <option value="all">Full year</option>
            {MONTHS.map((m, i) => (
              <option key={m} value={i + 1}>
                {m}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Year
          <select
            name="year"
            defaultValue={String(d.period.year)}
            className="h-9 rounded-md border border-border bg-background px-2 text-sm text-foreground"
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="h-9 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90">
          Apply
        </button>
        <p className="ml-auto text-xs text-muted-foreground">
          {d.period.label} · {d.period.from} to {d.period.to} · live from CRM
        </p>
      </form>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="flex flex-col gap-3 p-5">
          <h2 className="text-sm font-semibold">Business Health Score</h2>
          <p className={cn("font-mono text-5xl font-semibold", healthTone)}>
            {d.health.score}
            <span className="text-lg text-muted-foreground">/100</span>
          </p>
          <ul className="flex flex-col gap-2">
            {d.health.factors.map((f) => (
              <li key={f.label} className="flex flex-col gap-1">
                <div className="flex justify-between text-xs">
                  <span className="font-medium">{f.label}</span>
                  <span className="font-mono text-muted-foreground">
                    {f.points}/{f.max}
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                  <div className="h-full rounded-full bg-primary" style={{ width: `${(f.points / f.max) * 100}%` }} />
                </div>
                <p className="text-[11px] leading-relaxed text-muted-foreground">{f.detail}</p>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="flex flex-col gap-3 p-5 lg:col-span-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Last 12 months</h2>
            <span className="text-xs text-muted-foreground">Invoiced vs collected vs costs (AED)</span>
          </div>
          <TrendChart data={d.trend} />
        </Card>
      </div>

      {d.groups.map((g) => (
        <section key={g.title} className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold">{g.title}</h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {g.metrics.map((m) => (
              <MetricCard key={m.key} m={m} />
            ))}
          </div>
        </section>
      ))}

      <Card className="flex flex-col gap-3 border-dashed p-5">
        <h2 className="text-sm font-semibold">Not shown yet: missing data</h2>
        <p className="text-xs text-muted-foreground">
          These metrics are left blank on purpose instead of guessing. Here&apos;s what each one needs.
        </p>
        <ul className="grid gap-2 sm:grid-cols-2">
          {d.missing.map((m) => (
            <li key={m.key} className="rounded-md border border-border p-3">
              <p className="text-sm font-medium">{m.label}</p>
              <p className="text-xs leading-relaxed text-muted-foreground">{m.formula}</p>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  )
}
