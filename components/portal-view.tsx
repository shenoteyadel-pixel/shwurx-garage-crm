import { Car, Clock, CheckCircle2, AlertCircle, MessageSquare } from "lucide-react"
import { portalStageProgress, type PortalData } from "@/lib/portal-data"
import { PortalInvoices, PortalPayments, PortalSummaryCards } from "@/components/portal-finance"
import { PortalStatement } from "@/components/portal-statement"
import type { StatementCompany } from "@/components/statement-pdf"
import { PortalAccountCard } from "@/components/portal-account-card"
import type { PortalRole } from "@/lib/portal-payments"

function fmtDate(iso: string | null): string {
  if (!iso) return "—"
  return new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })
}

/** Read-only customer-facing view of jobs + invoices. Shared by the token portal and the logged-in portal. */
export function PortalView({
  data,
  headerRight,
  banner,
  company,
  payPanel,
  role,
}: {
  data: PortalData
  headerRight?: React.ReactNode
  banner?: React.ReactNode
  company?: StatementCompany
  payPanel?: React.ReactNode
  role?: PortalRole
}) {
  const { customer, jobs, invoices } = data

  return (
    <main className="min-h-dvh bg-background">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
            <Car className="h-5 w-5 text-primary" />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-lg font-bold leading-tight tracking-tight">SHWURX Auto Service Center</h1>
            <p className="truncate text-xs text-muted-foreground">Service status for {customer.full_name}</p>
          </div>
          {headerRight}
        </div>
      </header>

      <div className="mx-auto max-w-3xl px-4 py-6">
        {banner}
        <PortalAccountCard account={data.account} role={role} />
        <PortalSummaryCards summary={data.summary} activeJobs={jobs.filter((j) => j.stage !== "delivered").length} />

        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
          <Clock className="h-4 w-4 text-primary" /> Service Progress
        </h2>
        {jobs.length === 0 ? (
          <p className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
            No service jobs on record yet.
          </p>
        ) : (
          <div className="space-y-3">
            {jobs.map((j) => {
              const progress = portalStageProgress(j.stage)
              const done = j.stage === "delivered"
              return (
                <div key={j.id} className="rounded-xl border border-border bg-card p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold">{j.vehicle_label}</p>
                      <p className="text-xs text-muted-foreground">
                        {j.plate ? `${j.plate} · ` : ""}Job {j.job_number ?? j.id.slice(0, 8)}
                      </p>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium ${
                        done
                          ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-300"
                          : "border-sky-500/30 bg-sky-500/15 text-sky-300"
                      }`}
                    >
                      {done ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Clock className="h-3.5 w-3.5" />}
                      {j.stage_label}
                    </span>
                  </div>
                  <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className={`h-full rounded-full ${done ? "bg-emerald-500" : "bg-primary"}`}
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                  <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
                    <span>Started {fmtDate(j.created_at)}</span>
                    <span>{progress}% complete</span>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        <PortalInvoices
          invoices={invoices}
          canEditPo={role === "owner" || role === "finance"}
          poRequired={data.account.po_required}
        />
        {payPanel}
        <PortalPayments payments={data.payments} />
        {company && (
          <PortalStatement
            invoices={invoices}
            payments={data.payments}
            customer={{ full_name: customer.full_name, phone: customer.phone }}
            company={company}
          />
        )}

        {invoices.some((inv) => inv.comments.length > 0) && (
          <div className="mt-4 flex flex-col gap-3">
            {invoices
              .filter((inv) => inv.comments.length > 0)
              .map((inv) => (
                <section key={inv.id} className="rounded-xl border border-border bg-card p-4">
                  <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
                    <MessageSquare className="h-4 w-4 text-primary" />
                    Comments on {inv.invoice_number ?? inv.id.slice(0, 8)}
                  </h3>
                  <ul className="flex flex-col gap-2">
                    {inv.comments.map((c) => (
                      <li key={c.id} className="rounded-lg border border-border bg-background/40 p-3">
                        <p className="whitespace-pre-wrap text-sm leading-relaxed">{c.body}</p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {c.author_name || "SHWURX team"} · {fmtDate(c.created_at)}
                        </p>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
          </div>
        )}

        <p className="mt-8 flex items-center justify-center gap-2 text-center text-xs text-muted-foreground">
          <AlertCircle className="h-3.5 w-3.5" />
          This is a secure, read-only view. Please contact us for any changes.
        </p>
      </div>
    </main>
  )
}
