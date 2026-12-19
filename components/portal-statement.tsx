"use client"

import { useMemo, useState } from "react"
import { Download, FileSpreadsheet, ScrollText } from "lucide-react"
import type { PortalInvoice, PortalPayment } from "@/lib/portal-data"
import type { StatementCompany } from "@/components/statement-pdf"
import { formatCurrency } from "@/lib/utils"

type Period = "3m" | "6m" | "12m" | "ytd" | "all"
const PERIODS: { id: Period; label: string }[] = [
  { id: "3m", label: "3 months" },
  { id: "6m", label: "6 months" },
  { id: "12m", label: "12 months" },
  { id: "ytd", label: "This year" },
  { id: "all", label: "All time" },
]

type EntryKind = "invoice" | "payment" | "adjustment"
interface Entry {
  date: string
  kind: EntryKind
  ref: string
  details: string
  debit: number
  credit: number
}
interface Row extends Entry {
  balance: number
}

const METHOD_LABEL: Record<string, string> = { cash: "Cash", card: "Card", bank: "Bank transfer", cheque: "Cheque" }
const KIND_LABEL: Record<EntryKind, string> = { invoice: "Invoice", payment: "Payment", adjustment: "Adjustment" }
const KIND_ORDER: Record<EntryKind, number> = { invoice: 0, adjustment: 1, payment: 2 }

const round2 = (n: number) => Math.round(n * 100) / 100
const dubaiDate = (iso: string) =>
  iso.length === 10 ? iso : new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai" }).format(new Date(iso))
const num = (n: number) => n.toLocaleString("en-AE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })

function fmtDate(ymd: string): string {
  const d = new Date(`${ymd}T00:00:00`)
  if (Number.isNaN(d.getTime())) return "—"
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })
}

function daysBetween(fromYmd: string, toYmd: string) {
  return Math.round((Date.parse(`${toYmd}T00:00:00Z`) - Date.parse(`${fromYmd}T00:00:00Z`)) / 86_400_000)
}

function periodStart(period: Period, today: string): string | null {
  if (period === "all") return null
  if (period === "ytd") return `${today.slice(0, 4)}-01-01`
  const months = period === "3m" ? 3 : period === "6m" ? 6 : 12
  const d = new Date(`${today}T00:00:00Z`)
  d.setUTCMonth(d.getUTCMonth() - months)
  return d.toISOString().slice(0, 10)
}

function buildEntries(invoices: PortalInvoice[], payments: PortalPayment[]): Entry[] {
  const entries: Entry[] = []
  const paidByInvoice = new Map<string, number>()
  for (const p of payments) {
    paidByInvoice.set(p.invoice_id, (paidByInvoice.get(p.invoice_id) ?? 0) + p.amount)
    entries.push({
      date: dubaiDate(p.paid_at),
      kind: "payment",
      ref: p.invoice_number ?? "—",
      details: `${METHOD_LABEL[p.method] ?? p.method}${p.is_deposit ? " (deposit)" : ""}`,
      debit: 0,
      credit: p.amount,
    })
  }
  for (const inv of invoices) {
    const date = dubaiDate(inv.issue_date ?? inv.created_at)
    const ref = inv.invoice_number ?? inv.id.slice(0, 8)
    entries.push({ date, kind: "invoice", ref, details: inv.vehicle_label ?? "", debit: Number(inv.total) || 0, credit: 0 })
    // Keep the ledger consistent with the invoice's recorded paid amount when
    // part of it was settled outside the payments table (e.g. credits).
    const gap = round2((Number(inv.amount_paid) || 0) - (paidByInvoice.get(inv.id) ?? 0))
    if (Math.abs(gap) > 0.01) {
      entries.push({
        date,
        kind: "adjustment",
        ref,
        details: gap > 0 ? "Credit applied" : "Payment reversal",
        debit: gap < 0 ? -gap : 0,
        credit: gap > 0 ? gap : 0,
      })
    }
  }
  return entries.sort((a, b) => a.date.localeCompare(b.date) || KIND_ORDER[a.kind] - KIND_ORDER[b.kind])
}

const AGING_BUCKETS = ["Not yet due", "1–30 days", "31–60 days", "61–90 days", "90+ days"] as const

function buildAging(invoices: PortalInvoice[], today: string): number[] {
  const buckets = [0, 0, 0, 0, 0]
  for (const inv of invoices) {
    if (inv.balance <= 0.01) continue
    const ref = inv.due_date ?? dubaiDate(inv.issue_date ?? inv.created_at)
    const late = daysBetween(ref, today)
    const idx = late <= 0 ? 0 : late <= 30 ? 1 : late <= 60 ? 2 : late <= 90 ? 3 : 4
    buckets[idx] += inv.balance
  }
  return buckets.map(round2)
}

function csvCell(v: string | number) {
  const s = String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function PortalStatement({
  invoices,
  payments,
  customer,
  company,
}: {
  invoices: PortalInvoice[]
  payments: PortalPayment[]
  customer: { full_name: string; phone: string | null }
  company: StatementCompany
}) {
  const [period, setPeriod] = useState<Period>("12m")
  const [busy, setBusy] = useState(false)
  const today = useMemo(() => dubaiDate(new Date().toISOString()), [])

  const entries = useMemo(() => buildEntries(invoices, payments), [invoices, payments])
  const aging = useMemo(() => buildAging(invoices, today), [invoices, today])

  const statement = useMemo(() => {
    const start = periodStart(period, today)
    let opening = 0
    const rows: Row[] = []
    for (const e of entries) {
      if (start && e.date < start) opening += e.debit - e.credit
    }
    opening = round2(opening)
    let running = opening
    let invoiced = 0
    let paid = 0
    for (const e of entries) {
      if (start && e.date < start) continue
      running = round2(running + e.debit - e.credit)
      invoiced += e.debit
      paid += e.credit
      rows.push({ ...e, balance: running })
    }
    return { start, opening, rows, invoiced: round2(invoiced), paid: round2(paid), closing: running }
  }, [entries, period, today])

  const periodLabel = statement.start ? `${fmtDate(statement.start)} – ${fmtDate(today)}` : `Up to ${fmtDate(today)}`
  const fileBase = `Statement-${customer.full_name.replace(/[^a-z0-9]+/gi, "-")}-${today}`

  async function downloadPdf() {
    setBusy(true)
    try {
      const { buildStatementPdf, money } = await import("@/components/statement-pdf")
      await buildStatementPdf({
        company,
        title: "Statement of Account",
        subtitle: periodLabel,
        party: { name: customer.full_name, lines: [customer.phone ?? ""] },
        summary: [
          { label: "Opening balance", value: money(statement.opening) },
          { label: "Invoiced", value: money(statement.invoiced) },
          { label: "Paid & credits", value: money(statement.paid) },
          { label: "Closing balance", value: money(statement.closing) },
        ],
        sections: [
          {
            title: "Transactions",
            cols: [
              { label: "Date", w: 24 },
              { label: "Type", w: 22 },
              { label: "Reference", w: 30 },
              { label: "Details", w: 44 },
              { label: "Debit", w: 22, right: true },
              { label: "Credit", w: 22, right: true },
              { label: "Balance", w: 22, right: true },
            ],
            rows: [
              ["", "", "", "Opening balance", "", "", num(statement.opening)],
              ...statement.rows.map((r) => [
                fmtDate(r.date),
                KIND_LABEL[r.kind],
                r.ref,
                r.details,
                r.debit ? num(r.debit) : "",
                r.credit ? num(r.credit) : "",
                num(r.balance),
              ]),
            ],
          },
          {
            title: "Aging of outstanding balance",
            cols: [...AGING_BUCKETS.map((label) => ({ label, w: 31, right: true })), { label: "Total", w: 31, right: true }],
            rows: [[...aging.map(num), num(round2(aging.reduce((s, n) => s + n, 0)))]],
          },
        ],
        footerNote: "Amounts in AED. Please contact us if anything on this statement looks incorrect.",
        fileName: `${fileBase}.pdf`,
      })
    } finally {
      setBusy(false)
    }
  }

  function downloadExcel() {
    const lines: (string | number)[][] = [
      [company.name],
      ["Statement of Account"],
      ["Customer", customer.full_name],
      ["Period", periodLabel],
      [],
      ["Date", "Type", "Reference", "Details", "Debit (AED)", "Credit (AED)", "Balance (AED)"],
      ["", "", "", "Opening balance", "", "", statement.opening.toFixed(2)],
      ...statement.rows.map((r) => [
        r.date,
        KIND_LABEL[r.kind],
        r.ref,
        r.details,
        r.debit ? r.debit.toFixed(2) : "",
        r.credit ? r.credit.toFixed(2) : "",
        r.balance.toFixed(2),
      ]),
      ["", "", "", "Closing balance", statement.invoiced.toFixed(2), statement.paid.toFixed(2), statement.closing.toFixed(2)],
      [],
      ["Aging", ...AGING_BUCKETS, "Total"],
      ["Outstanding (AED)", ...aging.map((n) => n.toFixed(2)), round2(aging.reduce((s, n) => s + n, 0)).toFixed(2)],
    ]
    const csv = "\uFEFF" + lines.map((l) => l.map(csvCell).join(",")).join("\r\n")
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }))
    const a = document.createElement("a")
    a.href = url
    a.download = `${fileBase}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const agingTotal = round2(aging.reduce((s, n) => s + n, 0))

  return (
    <section aria-labelledby="portal-statement" className="mt-8">
      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <h2 id="portal-statement" className="flex items-center gap-2 text-sm font-semibold">
          <ScrollText className="h-4 w-4 text-primary" /> Statement of account
        </h2>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={downloadPdf}
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-semibold transition hover:bg-accent disabled:opacity-60"
          >
            <Download className="h-3.5 w-3.5" aria-hidden /> {busy ? "Preparing…" : "PDF"}
          </button>
          <button
            type="button"
            onClick={downloadExcel}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-semibold transition hover:bg-accent"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden /> Excel
          </button>
        </div>
      </div>

      <div role="group" aria-label="Statement period" className="mb-3 flex flex-wrap gap-1.5">
        {PERIODS.map((p) => (
          <button
            key={p.id}
            type="button"
            aria-pressed={period === p.id}
            onClick={() => setPeriod(p.id)}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
              period === p.id
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border text-muted-foreground hover:bg-accent hover:text-foreground"
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      <div className="rounded-xl border border-border bg-card">
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-t-xl bg-border sm:grid-cols-4">
          {[
            { label: "Opening balance", value: statement.opening },
            { label: "Invoiced", value: statement.invoiced },
            { label: "Paid & credits", value: statement.paid },
            { label: "Closing balance", value: statement.closing, strong: true },
          ].map((s) => (
            <div key={s.label} className="flex flex-col gap-0.5 bg-card px-4 py-3">
              <dt className="text-xs text-muted-foreground">{s.label}</dt>
              <dd className={`tabular-nums ${s.strong ? "font-bold" : "font-semibold"}`}>{formatCurrency(s.value)}</dd>
            </div>
          ))}
        </dl>

        <div className="max-h-96 overflow-auto border-t border-border">
          <table className="w-full text-sm">
            <caption className="sr-only">Transactions for {periodLabel}</caption>
            <thead className="sticky top-0 border-b border-border bg-card text-left text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-medium">Date</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Details</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">Debit</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">Credit</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">Balance</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-border text-muted-foreground">
                <td className="whitespace-nowrap px-4 py-2.5">{statement.start ? fmtDate(statement.start) : "—"}</td>
                <td className="px-4 py-2.5">Opening balance</td>
                <td />
                <td />
                <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums">{num(statement.opening)}</td>
              </tr>
              {statement.rows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-muted-foreground">
                    No transactions in this period.
                  </td>
                </tr>
              ) : (
                statement.rows.map((r, i) => (
                  <tr key={`${r.kind}-${r.ref}-${i}`} className="border-b border-border last:border-0">
                    <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground">{fmtDate(r.date)}</td>
                    <td className="px-4 py-2.5">
                      <span className="font-medium">{KIND_LABEL[r.kind]}</span>{" "}
                      <span className="text-muted-foreground">
                        {r.ref}
                        {r.details ? ` · ${r.details}` : ""}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums">{r.debit ? num(r.debit) : ""}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums text-emerald-400">
                      {r.credit ? num(r.credit) : ""}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right font-semibold tabular-nums">{num(r.balance)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="border-t border-border px-4 py-3">
          <p className="mb-2 text-xs font-medium text-muted-foreground">Outstanding by age</p>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {AGING_BUCKETS.map((label, i) => (
              <li
                key={label}
                className={`flex flex-col gap-0.5 rounded-lg border px-3 py-2 ${
                  i >= 3 && aging[i] > 0.01 ? "border-red-500/30 bg-red-500/10" : "border-border"
                }`}
              >
                <span className="text-xs text-muted-foreground">{label}</span>
                <span className={`text-sm font-semibold tabular-nums ${i >= 1 && aging[i] > 0.01 ? "text-red-400" : ""}`}>
                  {formatCurrency(aging[i])}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">
            Total outstanding today: <span className="font-semibold text-foreground">{formatCurrency(agingTotal)}</span>
          </p>
        </div>
      </div>
    </section>
  )
}
