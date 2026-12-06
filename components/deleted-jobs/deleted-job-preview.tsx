import type { ReactNode } from "react"
import type { RecoveryEvent } from "@/lib/job-recovery"

const aed = new Intl.NumberFormat("en-AE", { style: "currency", currency: "AED", maximumFractionDigits: 2 })

export function money(v: unknown) {
  const n = Number(v)
  return Number.isFinite(n) ? aed.format(n) : "—"
}

export function when(iso: string | null | undefined) {
  if (!iso) return "—"
  return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
}

export function Section({ title, children, count }: { title: string; children: ReactNode; count?: number }) {
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5">
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        {title}
        {count !== undefined && (
          <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-normal text-muted-foreground">{count}</span>
        )}
      </h2>
      {children}
    </section>
  )
}

export function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
      {items.map(([k, v]) => (
        <div key={k} className="flex flex-col">
          <dt className="text-xs text-muted-foreground">{k}</dt>
          <dd className="break-words">{v || "—"}</dd>
        </div>
      ))}
    </dl>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>
}

export function RecoveryTimeline({ events }: { events: RecoveryEvent[] }) {
  if (!events.length) return <Empty>No deletion or restore history recorded.</Empty>
  return (
    <ol className="flex flex-col gap-3">
      {events.map((e) => (
        <li key={e.id} className="flex gap-3">
          <span
            aria-hidden
            className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${e.action === "deleted" ? "bg-destructive" : "bg-primary"}`}
          />
          <div className="flex flex-col gap-0.5 text-sm">
            <span>
              <span className="font-medium">{e.action === "deleted" ? "Deleted" : "Restored"}</span>
              {` by ${e.actorName}`}
              {e.bulk ? <span className="text-muted-foreground"> (bulk restore)</span> : null}
            </span>
            <span className="text-xs text-muted-foreground">{when(e.at)}</span>
            {e.reason && <span className="text-xs">Reason: {e.reason}</span>}
            {e.note && <span className="text-xs text-muted-foreground">{e.note}</span>}
          </div>
        </li>
      ))}
    </ol>
  )
}
