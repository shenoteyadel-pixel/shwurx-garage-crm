import Link from "next/link"
import { Card } from "@/components/ui"
import { AiExplain } from "@/components/business-center/ai-explain"
import { BreakdownTable, aed } from "@/components/business-center/breakdown-table"
import { loadBusinessAnalysis } from "@/lib/business-center/analysis"
import { cn } from "@/lib/utils"

export const metadata = { title: "AI CFO & Business Analysis · SHWURX" }

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: React.ReactNode; tone?: "bad" | "warn" }) {
  return (
    <Card className="flex flex-col gap-1 p-4">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className={cn("font-mono text-xl font-semibold", tone === "bad" && "text-destructive", tone === "warn" && "text-warning")}>
        {value}
      </p>
      {sub && <p className="text-xs leading-relaxed text-muted-foreground">{sub}</p>}
    </Card>
  )
}

export default async function BusinessAnalysisPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string; month?: string }>
}) {
  const sp = await searchParams
  const a = await loadBusinessAnalysis(sp.year, sp.month)
  const thisYear = new Date().getFullYear()
  const years = Array.from({ length: thisYear - 2017 }, (_, i) => thisYear - i)
  const t = a.totals
  const changeText = t.changePct === null ? "No previous data" : `${t.changePct > 0 ? "+" : ""}${t.changePct.toFixed(1)}% vs previous period`

  return (
    <div className="flex flex-col gap-6">
      <form method="get" className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Month
          <select
            name="month"
            defaultValue={a.period.month ? String(a.period.month) : "all"}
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
            defaultValue={String(a.period.year)}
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
          {a.period.label} · compared with {a.period.prevFrom} to {a.period.prevTo}
        </p>
      </form>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Revenue (before VAT)" value={aed(t.revenue)} sub={changeText} tone={t.changePct !== null && t.changePct < 0 ? "bad" : undefined} />
        <Stat
          label="Gross profit after parts"
          value={aed(t.gross)}
          sub={t.marginPct === null ? "—" : `${t.marginPct.toFixed(1)}% margin · salaries and overheads not included`}
          tone={t.gross < 0 ? "bad" : undefined}
        />
        <Stat label="Invoices · average ticket" value={`${t.invoices} · ${t.avgTicket === null ? "—" : aed(t.avgTicket)}`} />
        <Stat
          label="Jobs missing parts cost"
          value={String(t.costMissingJobs)}
          sub={t.costMissingJobs > 0 ? "Profit is overstated for these jobs." : "All billed parts have a cost recorded."}
          tone={t.costMissingJobs > 0 ? "warn" : undefined}
        />
      </div>

      <AiExplain year={a.period.year} month={a.period.month} />

      <section aria-labelledby="highlights" className="flex flex-col gap-3">
        <h2 id="highlights" className="text-sm font-semibold">
          Winners this period
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {a.highlights.map((h) => (
            <Card key={h.label} className="flex flex-col gap-1 p-4">
              <p className="text-xs font-medium text-muted-foreground">{h.label}</p>
              <p className="text-base font-semibold">{h.winner ?? "—"}</p>
              <p className="text-xs leading-relaxed text-muted-foreground">{h.detail}</p>
            </Card>
          ))}
        </div>
      </section>

      <BreakdownTable
        title="Profit by vehicle brand"
        description="Luxury brands you track are always listed, even with no work this period. Brand names typed differently on jobs (e.g. 'Mercedes', 'Benz') are grouped together."
        rows={a.brands}
      />
      {a.otherMakes.length > 0 && (
        <Card className="flex flex-col gap-2 p-5">
          <h2 className="text-sm font-semibold">Inside &quot;Other brands&quot;</h2>
          <ul className="flex flex-wrap gap-2">
            {a.otherMakes.map((m) => (
              <li key={m.label} className="rounded-md border border-border px-2 py-1 text-xs">
                <span className="font-medium">{m.label}</span>{" "}
                <span className="font-mono text-muted-foreground">
                  {aed(m.revenue)} · {m.jobs} job{m.jobs > 1 ? "s" : ""}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <BreakdownTable
          title="Profit by service"
          description="Invoice discounts are spread across labour and parts. Labour has no direct cost here because salaries are shown on the Executive Dashboard."
          rows={a.services}
        />
        <BreakdownTable title="Profit by customer type" rows={a.customerTypes} />
      </div>

      <BreakdownTable title="Profit by job type" rows={a.jobTypes} />
      <BreakdownTable title="Top 10 customers" rows={a.topCustomers} />

      <div className="grid gap-4 lg:grid-cols-2">
        <BreakdownTable title="Service advisor performance" rows={a.advisors} showCost={false} empty="No jobs have an advisor assigned." />
        <BreakdownTable title="Technician output" rows={a.technicians} showCost={false} empty="No jobs have a technician assigned." />
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat
          label="Quotation conversion"
          value={a.quotes.ratePct === null ? "—" : `${a.quotes.ratePct.toFixed(0)}%`}
          sub={`${a.quotes.converted} of ${a.quotes.count} quotes created this period became invoices (${aed(a.quotes.convertedValue)} of ${aed(a.quotes.quotedValue)} quoted).`}
        />
        <Stat
          label="Still unpaid from this period"
          value={aed(a.outstanding.amount)}
          sub={`${a.outstanding.count} invoices open · ${a.outstanding.overdueCount} overdue (${aed(a.outstanding.overdueAmount)}).`}
          tone={a.outstanding.overdueCount > 0 ? "warn" : undefined}
        />
        <Stat
          label="Customer retention"
          value={a.retention.returningPct === null ? "—" : `${a.retention.returningPct.toFixed(0)}%`}
          sub={`${a.retention.returning} of ${a.retention.customers} customers this period had been invoiced before.`}
        />
      </div>

      <Card className="flex flex-col gap-3 p-5">
        <div className="flex flex-col gap-1">
          <h2 className="text-sm font-semibold">Revenue leakage &amp; unusual transactions</h2>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Parts sold below cost, parts used but not billed, discounts over 15%, and billed parts with no cost recorded.
          </p>
        </div>
        {a.findings.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing unusual found in this period.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {a.findings.slice(0, 25).map((f, i) => (
              <li key={`${f.kind}-${i}`} className="flex flex-wrap items-start justify-between gap-2 py-2">
                <div className="flex min-w-0 flex-col gap-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        "rounded-full border px-2 py-0.5 text-[11px] font-medium",
                        f.severity === "high" ? "border-destructive/50 text-destructive" : "border-warning/50 text-warning",
                      )}
                    >
                      {f.severity === "high" ? "High" : "Check"}
                    </span>
                    <Link href={f.href} className="text-sm font-medium hover:underline">
                      {f.title}
                    </Link>
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground">{f.detail}</p>
                </div>
                <span className="font-mono text-sm">{aed(f.amount)}</span>
              </li>
            ))}
          </ul>
        )}
        {a.findings.length > 25 && (
          <p className="text-xs text-muted-foreground">Showing the 25 most important of {a.findings.length} items.</p>
        )}
      </Card>

      <Card className="flex flex-col gap-3 border-dashed p-5">
        <h2 className="text-sm font-semibold">Not analysed yet: missing data</h2>
        <ul className="grid gap-2 sm:grid-cols-2">
          {a.notAvailable.map((m) => (
            <li key={m.label} className="rounded-md border border-border p-3">
              <p className="text-sm font-medium">{m.label}</p>
              <p className="text-xs leading-relaxed text-muted-foreground">{m.reason}</p>
              {m.href && (
                <Link href={m.href} className="mt-1 inline-block text-xs font-medium text-primary hover:underline">
                  Open
                </Link>
              )}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  )
}
