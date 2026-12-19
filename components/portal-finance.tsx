"use client"

import { useMemo, useState } from "react"
import { CreditCard, FileText, Receipt, Search } from "lucide-react"
import type { PortalInvoice, PortalInvoiceState, PortalPayment, PortalSummary } from "@/lib/portal-data"
import { formatCurrency } from "@/lib/utils"
import { PortalPoField } from "@/components/portal-po-field"

function fmtDate(iso: string | null): string {
  if (!iso) return "—"
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso)
  if (Number.isNaN(d.getTime())) return "—"
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })
}

const STATE_STYLE: Record<PortalInvoiceState, { label: string; className: string }> = {
  paid: { label: "Paid", className: "border-emerald-500/30 bg-emerald-500/15 text-emerald-300" },
  partial: { label: "Part paid", className: "border-sky-500/30 bg-sky-500/15 text-sky-300" },
  unpaid: { label: "Unpaid", className: "border-amber-500/30 bg-amber-500/15 text-amber-300" },
  overdue: { label: "Overdue", className: "border-red-500/30 bg-red-500/15 text-red-300" },
}

const METHOD_LABEL: Record<string, string> = { cash: "Cash", card: "Card", bank: "Bank transfer", cheque: "Cheque" }

type Filter = "all" | "open" | "overdue" | "paid"
const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "open", label: "To pay" },
  { id: "overdue", label: "Overdue" },
  { id: "paid", label: "Paid" },
]

function SummaryCard({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-border bg-card p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`text-xl font-bold tabular-nums sm:text-2xl ${tone ?? ""}`}>{value}</p>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}

export function PortalSummaryCards({ summary, activeJobs }: { summary: PortalSummary; activeJobs: number }) {
  return (
    <section aria-label="Account summary" className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
      <SummaryCard
        label="Outstanding"
        value={formatCurrency(summary.outstanding)}
        hint={summary.unpaid_count ? `${summary.unpaid_count} invoice${summary.unpaid_count === 1 ? "" : "s"} to pay` : "Nothing to pay"}
        tone={summary.outstanding > 0.01 ? "text-amber-400" : "text-emerald-400"}
      />
      <SummaryCard
        label="Overdue"
        value={formatCurrency(summary.overdue_amount)}
        hint={summary.overdue_count ? `${summary.overdue_count} past due date` : "None overdue"}
        tone={summary.overdue_amount > 0.01 ? "text-red-400" : undefined}
      />
      <SummaryCard
        label="Paid to date"
        value={formatCurrency(summary.total_paid)}
        hint={`of ${formatCurrency(summary.total_invoiced)} invoiced`}
      />
      <SummaryCard
        label="Active jobs"
        value={String(activeJobs)}
        hint={summary.last_payment ? `Last payment ${fmtDate(summary.last_payment.paid_at)}` : undefined}
      />
    </section>
  )
}

export function PortalInvoices({
  invoices,
  canEditPo = false,
  poRequired = false,
}: {
  invoices: PortalInvoice[]
  canEditPo?: boolean
  poRequired?: boolean
}) {
  const [filter, setFilter] = useState<Filter>("all")
  const [query, setQuery] = useState("")

  const counts = useMemo(
    () => ({
      all: invoices.length,
      open: invoices.filter((i) => i.balance > 0.01).length,
      overdue: invoices.filter((i) => i.state === "overdue").length,
      paid: invoices.filter((i) => i.state === "paid").length,
    }),
    [invoices],
  )

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return invoices.filter((i) => {
      if (filter === "open" && i.balance <= 0.01) return false
      if (filter === "overdue" && i.state !== "overdue") return false
      if (filter === "paid" && i.state !== "paid") return false
      if (!q) return true
      return [i.invoice_number, i.vehicle_label].some((v) => v?.toLowerCase().includes(q))
    })
  }, [invoices, filter, query])

  return (
    <section aria-labelledby="portal-invoices" className="mt-8">
      <h2 id="portal-invoices" className="mb-3 flex items-center gap-2 text-sm font-semibold">
        <FileText className="h-4 w-4 text-primary" /> Invoices
      </h2>

      {invoices.length === 0 ? (
        <p className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
          No invoices issued yet.
        </p>
      ) : (
        <>
          <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div role="group" aria-label="Filter invoices" className="flex flex-wrap gap-1.5">
              {FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={filter === f.id}
                  onClick={() => setFilter(f.id)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                    filter === f.id
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border text-muted-foreground hover:bg-accent hover:text-foreground"
                  }`}
                >
                  {f.label} <span className="tabular-nums opacity-70">{counts[f.id]}</span>
                </button>
              ))}
            </div>
            <label className="relative flex items-center">
              <span className="sr-only">Search invoices</span>
              <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-muted-foreground" aria-hidden />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Invoice no. or vehicle"
                className="h-8 w-full rounded-lg border border-border bg-background pl-8 pr-3 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary sm:w-56"
              />
            </label>
          </div>

          {visible.length === 0 ? (
            <p className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
              No invoices match this filter.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {visible.map((inv) => {
                const st = STATE_STYLE[inv.state]
                return (
                  <li key={inv.id} className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-center">
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">{inv.invoice_number ?? inv.id.slice(0, 8)}</span>
                        <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${st.className}`}>{st.label}</span>
                      </div>
                      {inv.vehicle_label && <p className="truncate text-xs text-muted-foreground">{inv.vehicle_label}</p>}
                      <p className="text-xs text-muted-foreground">
                        Issued {fmtDate(inv.issue_date ?? inv.created_at)}
                        {inv.due_date && inv.balance > 0.01 ? ` · Due ${fmtDate(inv.due_date)}` : ""}
                      </p>
                      <PortalPoField
                        invoiceId={inv.id}
                        value={inv.po_number}
                        editable={canEditPo && inv.balance > 0.01}
                        required={poRequired && inv.balance > 0.01}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-4 sm:justify-end">
                      <div className="flex flex-col text-right">
                        <span className="text-xs text-muted-foreground">Total {formatCurrency(inv.total)}</span>
                        <span
                          className={`font-semibold tabular-nums ${
                            inv.balance > 0.01 ? (inv.state === "overdue" ? "text-red-400" : "text-amber-400") : "text-emerald-400"
                          }`}
                        >
                          {inv.balance > 0.01 ? `${formatCurrency(inv.balance)} due` : "Paid in full"}
                        </span>
                      </div>
                      {inv.pay_link_url && (
                        <a
                          href={inv.pay_link_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-bold text-primary-foreground transition hover:opacity-90"
                        >
                          <CreditCard className="h-3.5 w-3.5" aria-hidden /> {inv.pay_link_label || "Pay now"}
                        </a>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </>
      )}
    </section>
  )
}

export function PortalPayments({ payments }: { payments: PortalPayment[] }) {
  return (
    <section aria-labelledby="portal-payments" className="mt-8">
      <h2 id="portal-payments" className="mb-3 flex items-center gap-2 text-sm font-semibold">
        <Receipt className="h-4 w-4 text-primary" /> Payment history
      </h2>
      {payments.length === 0 ? (
        <p className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
          No payments recorded yet.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full text-sm">
            <thead className="border-b border-border text-left text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">Date</th>
                <th scope="col" className="px-4 py-3 font-medium">Invoice</th>
                <th scope="col" className="px-4 py-3 font-medium">Method</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">Amount</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((p) => (
                <tr key={p.id} className="border-b border-border last:border-0">
                  <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">{fmtDate(p.paid_at)}</td>
                  <td className="whitespace-nowrap px-4 py-3 font-medium">{p.invoice_number ?? "—"}</td>
                  <td className="whitespace-nowrap px-4 py-3">
                    {METHOD_LABEL[p.method] ?? p.method}
                    {p.is_deposit && <span className="ml-1.5 text-xs text-muted-foreground">(deposit)</span>}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums text-emerald-400">
                    {formatCurrency(p.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
