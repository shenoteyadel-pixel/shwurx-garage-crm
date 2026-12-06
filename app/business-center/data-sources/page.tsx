import { Card } from "@/components/ui"
import { loadDataSources, type SourceStatus } from "@/lib/business-center/data-sources"
import { cn } from "@/lib/utils"

const STATUS: Record<SourceStatus, { label: string; className: string }> = {
  good: { label: "Connected", className: "border-primary/40 bg-primary/10 text-primary" },
  partial: { label: "Partial history", className: "border-warning/50 bg-warning/15 text-foreground" },
  empty: { label: "No records", className: "border-border text-muted-foreground" },
  missing: { label: "Missing", className: "border-dashed border-border text-muted-foreground" },
  error: { label: "Error", className: "border-destructive/50 bg-destructive/10 text-destructive" },
}

const fmtDate = (d: string | null) => (d ? d.slice(0, 10) : "—")

export default async function DataSourcesPage() {
  const { sources, issues, checkedAt } = await loadDataSources()
  const counts = sources.reduce<Record<SourceStatus, number>>(
    (acc, s) => ({ ...acc, [s.status]: acc[s.status] + 1 }),
    { good: 0, partial: 0, empty: 0, missing: 0, error: 0 },
  )
  const openIssues = issues.filter((i) => i.count > 0)

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {(Object.keys(STATUS) as SourceStatus[]).map((k) => (
          <Card key={k} className="flex flex-col gap-1 p-3">
            <span className="text-xs text-muted-foreground">{STATUS[k].label}</span>
            <span className="font-mono text-xl font-semibold">{counts[k]}</span>
          </Card>
        ))}
      </div>

      <Card className="overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
          <h2 className="text-sm font-semibold">Modules</h2>
          <span className="text-xs text-muted-foreground">
            Checked live {new Date(checkedAt).toLocaleString("en-GB")} · target history from 2018
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr className="border-b border-border">
                <th scope="col" className="px-4 py-2 font-medium">Module</th>
                <th scope="col" className="px-4 py-2 font-medium">Status</th>
                <th scope="col" className="px-4 py-2 text-right font-medium">Records</th>
                <th scope="col" className="px-4 py-2 font-medium">From</th>
                <th scope="col" className="px-4 py-2 font-medium">Latest</th>
                <th scope="col" className="px-4 py-2 font-medium">Notes</th>
              </tr>
            </thead>
            <tbody>
              {sources.map((s) => (
                <tr key={s.name} className="border-b border-border last:border-0">
                  <td className="whitespace-nowrap px-4 py-2.5 font-medium">{s.name}</td>
                  <td className="px-4 py-2.5">
                    <span
                      className={cn(
                        "inline-flex whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium",
                        STATUS[s.status].className,
                      )}
                    >
                      {STATUS[s.status].label}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono">{s.rows ?? "—"}</td>
                  <td className="whitespace-nowrap px-4 py-2.5 font-mono text-xs">{fmtDate(s.earliest)}</td>
                  <td className="whitespace-nowrap px-4 py-2.5 font-mono text-xs">{fmtDate(s.latest)}</td>
                  <td className="min-w-64 px-4 py-2.5 text-xs leading-relaxed text-muted-foreground">{s.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="p-4">
        <h2 className="mb-1 text-sm font-semibold">Data quality &amp; reconciliation</h2>
        <p className="mb-4 text-xs text-muted-foreground">
          {openIssues.length === 0 ? "No issues found." : `${openIssues.length} issue type(s) need attention.`}
        </p>
        <ul className="flex flex-col divide-y divide-border">
          {issues.map((i) => (
            <li key={i.title} className="flex items-start justify-between gap-4 py-3">
              <div className="flex flex-col gap-0.5">
                <span className="text-sm font-medium">{i.title}</span>
                <span className="text-xs leading-relaxed text-muted-foreground">{i.detail}</span>
              </div>
              <span
                className={cn(
                  "font-mono text-lg font-semibold",
                  i.count > 0 ? "text-destructive" : "text-muted-foreground",
                )}
              >
                {i.count}
              </span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  )
}
