import Link from "next/link"

export const REVENUE_PRESETS = [
  { key: "month", label: "This month" },
  { key: "30d", label: "Last 30 days" },
  { key: "quarter", label: "This quarter" },
  { key: "year", label: "This year" },
  { key: "all", label: "All time" },
] as const

export type RevenuePreset = (typeof REVENUE_PRESETS)[number]["key"] | "custom"

export function RevenueRangeFilter({
  active,
  from,
  to,
}: {
  active: RevenuePreset
  from?: string
  to?: string
}) {
  return (
    <div
      role="group"
      aria-label="Revenue period"
      className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-3"
    >
      <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Revenue period</span>
      <nav aria-label="Revenue presets" className="flex flex-wrap gap-1">
        {REVENUE_PRESETS.map((p) => {
          const isActive = active === p.key
          return (
            <Link
              key={p.key}
              href={p.key === "all" ? "?" : `?rev=${p.key}`}
              aria-current={isActive ? "true" : undefined}
              scroll={false}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-primary ${
                isActive ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground"
              }`}
            >
              {p.label}
            </Link>
          )
        })}
      </nav>
      <form method="get" className="flex flex-wrap items-center gap-2 sm:ml-auto">
        <input type="hidden" name="rev" value="custom" />
        <label className="flex items-center gap-1 text-xs text-muted-foreground">
          From
          <input
            type="date"
            name="from"
            defaultValue={active === "custom" ? from : undefined}
            required
            className="rounded-md border border-border bg-background px-2 py-1 text-xs text-foreground"
          />
        </label>
        <label className="flex items-center gap-1 text-xs text-muted-foreground">
          To
          <input
            type="date"
            name="to"
            defaultValue={active === "custom" ? to : undefined}
            required
            className="rounded-md border border-border bg-background px-2 py-1 text-xs text-foreground"
          />
        </label>
        <button
          type="submit"
          className={`rounded-md px-2.5 py-1 text-xs font-medium focus-visible:outline-2 focus-visible:outline-primary ${
            active === "custom" ? "bg-primary text-primary-foreground" : "bg-muted text-foreground hover:bg-muted/80"
          }`}
        >
          Apply
        </button>
      </form>
    </div>
  )
}
