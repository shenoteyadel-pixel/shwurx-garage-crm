import { Card } from "@/components/ui"
import type { BreakdownRow } from "@/lib/business-center/analysis"
import { cn } from "@/lib/utils"

export const aed = (v: number) => `AED ${new Intl.NumberFormat("en-AE", { maximumFractionDigits: 0 }).format(v)}`

function Change({ v }: { v: number | null }) {
  if (v === null) return <span className="text-muted-foreground">—</span>
  return (
    <span className={cn(v < 0 ? "text-destructive" : "text-primary")}>
      {v > 0 ? "+" : ""}
      {v.toFixed(0)}%
    </span>
  )
}

export function BreakdownTable({
  title,
  description,
  rows,
  showCost = true,
  empty = "No invoiced work in this period.",
}: {
  title: string
  description?: string
  rows: BreakdownRow[]
  showCost?: boolean
  empty?: string
}) {
  const max = Math.max(1, ...rows.map((r) => r.revenue))
  return (
    <Card className="flex flex-col gap-3 p-5">
      <div className="flex flex-col gap-1">
        <h2 className="text-sm font-semibold">{title}</h2>
        {description && <p className="text-xs leading-relaxed text-muted-foreground">{description}</p>}
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th scope="col" className="py-2 pr-3 font-medium">Name</th>
                <th scope="col" className="py-2 pr-3 text-right font-medium">Jobs</th>
                <th scope="col" className="py-2 pr-3 text-right font-medium">Revenue</th>
                {showCost && <th scope="col" className="py-2 pr-3 text-right font-medium">Parts cost</th>}
                {showCost && <th scope="col" className="py-2 pr-3 text-right font-medium">Gross profit</th>}
                {showCost && <th scope="col" className="py-2 pr-3 text-right font-medium">Margin</th>}
                <th scope="col" className="py-2 text-right font-medium">vs prev.</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const idle = r.revenue === 0
                return (
                  <tr key={r.key} className={cn("border-b border-border/60 last:border-0", idle && "text-muted-foreground")}>
                    <th scope="row" className="py-2 pr-3 text-left font-medium">
                      <div className="flex flex-col gap-1">
                        <span>{r.label}</span>
                        {!idle && (
                          <span className="h-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                            <span className="block h-full rounded-full bg-primary/70" style={{ width: `${(r.revenue / max) * 100}%` }} />
                          </span>
                        )}
                        {r.costMissingJobs > 0 && showCost && (
                          <span className="text-[11px] font-normal text-warning">
                            {r.costMissingJobs} job{r.costMissingJobs > 1 ? "s" : ""} missing parts cost
                          </span>
                        )}
                      </div>
                    </th>
                    <td className="py-2 pr-3 text-right font-mono">{r.jobs || "—"}</td>
                    <td className="py-2 pr-3 text-right font-mono">{idle ? "—" : aed(r.revenue)}</td>
                    {showCost && <td className="py-2 pr-3 text-right font-mono">{idle ? "—" : aed(r.partsCost)}</td>}
                    {showCost && (
                      <td className={cn("py-2 pr-3 text-right font-mono", r.gross < 0 && "text-destructive")}>
                        {idle ? "—" : aed(r.gross)}
                      </td>
                    )}
                    {showCost && (
                      <td className="py-2 pr-3 text-right font-mono">{r.marginPct === null ? "—" : `${r.marginPct.toFixed(0)}%`}</td>
                    )}
                    <td className="py-2 text-right font-mono">
                      <Change v={r.changePct} />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}
