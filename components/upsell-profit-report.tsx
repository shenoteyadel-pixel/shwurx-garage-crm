import Link from "next/link"
import { Button, Card, Input } from "@/components/ui"
import { cn } from "@/lib/utils"
import { Stat } from "@/components/addon-ledger-sections"

const aed = (n: number) => `AED ${n.toLocaleString("en-AE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

export type ProfitGroup = { key: string; label: string; count: number; revenue: number; cost: number; profit: number; commission: number }
export type ExtraGroup = { key: string; label: string; count: number; revenue: number }
type Line = {
  id: string
  date: string
  job: string | null
  jobId: string
  customer: string | null
  item: string
  advisor: string | null
  revenue: number
  cost: number
  profit: number
  commission: number
}

const pct = (part: number, whole: number) => (whole > 0 ? `${((part / whole) * 100).toFixed(1)}%` : "–")

function GroupTable({ title, groups, firstCol }: { title: string; groups: ProfitGroup[]; firstCol: string }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold">{title}</h2>
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="border-b border-border text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-2 font-medium">{firstCol}</th>
              <th className="px-4 py-2 text-right font-medium">Qty</th>
              <th className="px-4 py-2 text-right font-medium">Revenue</th>
              <th className="px-4 py-2 text-right font-medium">Profit</th>
              <th className="px-4 py-2 text-right font-medium">Margin</th>
              <th className="px-4 py-2 text-right font-medium">Net after commission</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {groups.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-muted-foreground">
                  No upsells sold in this period.
                </td>
              </tr>
            )}
            {groups.map((g) => (
              <tr key={g.key}>
                <td className="px-4 py-2">{g.label}</td>
                <td className="px-4 py-2 text-right tabular-nums">{g.count}</td>
                <td className="px-4 py-2 text-right tabular-nums">{aed(g.revenue)}</td>
                <td className={cn("px-4 py-2 text-right tabular-nums", g.profit < 0 && "text-destructive")}>{aed(g.profit)}</td>
                <td className="px-4 py-2 text-right tabular-nums">{pct(g.profit, g.revenue)}</td>
                <td className="px-4 py-2 text-right font-medium tabular-nums">{aed(g.profit - g.commission)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </section>
  )
}

export function UpsellProfitReport(props: {
  range: { from: string; to: string }
  presets: { label: string; from: string; to: string }[]
  advisor: string
  advisors: { id: string; name: string }[]
  total: ProfitGroup
  pipeline: { count: number; revenue: number; profit: number }
  items: ProfitGroup[]
  advisorGroups: ProfitGroup[]
  lines: Line[]
  extras: ExtraGroup[]
}) {
  const { range, presets, advisor, advisors, total, pipeline, items, advisorGroups, lines, extras } = props
  const net = total.profit - total.commission
  const extrasTotal = extras.reduce((s, e) => s + e.revenue, 0)
  const advisorQs = advisor ? `&advisor=${advisor}` : ""

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-4 md:p-6">
      <header className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-balance text-2xl font-semibold">Upsell profit</h1>
          <p className="text-pretty text-sm text-muted-foreground">
            Approved and completed upsells, before VAT. Profit is the selling price minus the cost, and net is what the company keeps after advisor commission.
          </p>
        </div>
        <form method="get" className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            From
            <Input type="date" name="from" defaultValue={range.from} className="h-9" />
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            To
            <Input type="date" name="to" defaultValue={range.to} className="h-9" />
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Advisor
            <select
              name="advisor"
              defaultValue={advisor}
              className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground"
            >
              <option value="">All advisors</option>
              {advisors.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
          <Button type="submit" size="sm">
            Apply
          </Button>
          <nav aria-label="Quick ranges" className="flex flex-wrap gap-1">
            {presets.map((p) => {
              const active = p.from === range.from && p.to === range.to
              return (
                <Link
                  key={p.label}
                  href={`?from=${p.from}&to=${p.to}${advisorQs}`}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "rounded-md px-2.5 py-1.5 text-xs",
                    active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  {p.label}
                </Link>
              )
            })}
          </nav>
        </form>
      </header>

      <section aria-label="Summary" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Upsell revenue" value={aed(total.revenue)} sub={`${total.count} items sold`} />
        <Stat label="Cost" value={aed(total.cost)} />
        <Stat label="Gross profit" value={aed(total.profit)} sub={`Margin ${pct(total.profit, total.revenue)}`} tone={total.profit < 0 ? "bad" : undefined} />
        <Stat label="Net after commission" value={aed(net)} sub={`${aed(total.commission)} commission`} tone={net < 0 ? "bad" : "good"} />
      </section>

      {pipeline.count > 0 && (
        <p className="rounded-lg border border-border px-3 py-2 text-sm text-muted-foreground">
          {pipeline.count} more upsell{pipeline.count === 1 ? " is" : "s are"} still waiting for customer approval, worth {aed(pipeline.revenue)} with{" "}
          {aed(pipeline.profit)} profit. They are not counted above.
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <GroupTable title="By item" groups={items} firstCol="Item" />
        <GroupTable title="By advisor" groups={advisorGroups} firstCol="Advisor" />
      </div>

      <section aria-label="Upsell lines" className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold">All sold upsells</h2>
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm">
            <thead className="border-b border-border text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium">Date</th>
                <th className="px-4 py-2 font-medium">Job / customer</th>
                <th className="px-4 py-2 font-medium">Item</th>
                <th className="px-4 py-2 font-medium">Advisor</th>
                <th className="px-4 py-2 text-right font-medium">Revenue</th>
                <th className="px-4 py-2 text-right font-medium">Cost</th>
                <th className="px-4 py-2 text-right font-medium">Profit</th>
                <th className="px-4 py-2 text-right font-medium">Commission</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {lines.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-6 text-center text-muted-foreground">
                    No upsells sold in this period. Advisors add them from the upsell list on each job.
                  </td>
                </tr>
              )}
              {lines.map((l) => (
                <tr key={l.id}>
                  <td className="whitespace-nowrap px-4 py-2 text-xs text-muted-foreground">{l.date}</td>
                  <td className="px-4 py-2">
                    <Link href={`/jobs/${l.jobId}`} className="font-medium hover:underline">
                      {l.job ?? "Job"}
                    </Link>
                    {l.customer && <span className="block text-xs text-muted-foreground">{l.customer}</span>}
                  </td>
                  <td className="px-4 py-2">{l.item}</td>
                  <td className="px-4 py-2">{l.advisor ?? "–"}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{aed(l.revenue)}</td>
                  <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">{aed(l.cost)}</td>
                  <td className={cn("px-4 py-2 text-right tabular-nums", l.profit < 0 && "text-destructive")}>{aed(l.profit)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{aed(l.commission)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </section>

      <section aria-label="Job extras" className="flex flex-col gap-2">
        <div className="flex flex-col gap-1">
          <h2 className="text-sm font-semibold">Job extras (revenue only)</h2>
          <p className="text-pretty text-xs text-muted-foreground">
            Pickup, delivery and washing have no cost saved, so their profit is unknown. These are for all advisors and are not part of the totals above.
          </p>
        </div>
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[400px] text-sm">
            <thead className="border-b border-border text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium">Extra</th>
                <th className="px-4 py-2 text-right font-medium">Jobs</th>
                <th className="px-4 py-2 text-right font-medium">Revenue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {extras.length === 0 && (
                <tr>
                  <td colSpan={3} className="px-4 py-6 text-center text-muted-foreground">
                    No extras in this period.
                  </td>
                </tr>
              )}
              {extras.map((e) => (
                <tr key={e.key}>
                  <td className="px-4 py-2">{e.label}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{e.count}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{aed(e.revenue)}</td>
                </tr>
              ))}
              {extras.length > 0 && (
                <tr className="font-medium">
                  <td className="px-4 py-2">Total</td>
                  <td className="px-4 py-2 text-right tabular-nums">{extras.reduce((s, e) => s + e.count, 0)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{aed(extrasTotal)}</td>
                </tr>
              )}
            </tbody>
          </table>
        </Card>
      </section>
    </main>
  )
}
