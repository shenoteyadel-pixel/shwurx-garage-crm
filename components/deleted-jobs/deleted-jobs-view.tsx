import Link from "next/link"
import { CLOSE_REASONS } from "@/lib/job-close"
import { listDeletedJobs, type DeletedJobFilters } from "@/lib/job-recovery"
import { DeletedJobsList } from "@/components/deleted-jobs/deleted-jobs-list"

const fieldClass =
  "h-10 rounded-lg border border-input bg-background/60 px-3 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"

export async function DeletedJobsView({ filters, isOwner }: { filters: DeletedJobFilters; isOwner: boolean }) {
  const { rows, deleters } = await listDeletedJobs(filters)
  const hasFilters = Boolean(filters.q || filters.reason || filters.by || filters.from || filters.to)

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-balance text-2xl font-bold tracking-tight">Deleted Job Cards & Recovery</h1>
        <p className="text-pretty text-sm text-muted-foreground">
          {`${rows.length} deleted job card${rows.length === 1 ? "" : "s"}${hasFilters ? " match your filters" : ""}. `}
          {isOwner ? "Restore one card or select several to restore together." : "Only the Owner can restore a card."}
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <Link
          href="/jobs"
          className="inline-flex items-center gap-2 rounded-full border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground transition hover:border-primary/40 hover:text-foreground"
        >
          Active job cards
        </Link>
        <span className="inline-flex items-center gap-2 rounded-full border border-primary bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground">
          <span className="h-1.5 w-1.5 rounded-full bg-destructive" />
          Deleted
        </span>
      </div>

      <form action="/jobs" className="grid grid-cols-1 gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-6">
        <input type="hidden" name="view" value="deleted" />
        <label className="flex flex-col gap-1 text-xs text-muted-foreground lg:col-span-2">
          Search
          <input name="q" defaultValue={filters.q} placeholder="Customer, mobile, plate, VIN, job #" className={fieldClass} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Reason
          <select name="reason" defaultValue={filters.reason ?? ""} className={fieldClass}>
            <option value="">Any reason</option>
            {CLOSE_REASONS.map((r) => (
              <option key={r.key} value={r.key}>
                {r.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Deleted by
          <select name="by" defaultValue={filters.by ?? ""} className={fieldClass}>
            <option value="">Anyone</option>
            {deleters.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          From
          <input type="date" name="from" defaultValue={filters.from} className={fieldClass} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          To
          <input type="date" name="to" defaultValue={filters.to} className={fieldClass} />
        </label>
        <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-6">
          <button
            type="submit"
            className="inline-flex h-9 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            Apply filters
          </button>
          {hasFilters && (
            <Link href="/jobs?view=deleted" className="text-sm text-muted-foreground underline-offset-4 hover:underline">
              Clear
            </Link>
          )}
        </div>
      </form>

      <DeletedJobsList rows={rows} isOwner={isOwner} />
    </div>
  )
}
