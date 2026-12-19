"use client"

import { useCallback, useMemo, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { loadStripe } from "@stripe/stripe-js"
import { EmbeddedCheckout, EmbeddedCheckoutProvider } from "@stripe/react-stripe-js"
import { Banknote, CreditCard, FileUp, Wallet, X } from "lucide-react"
import type { PortalInvoice } from "@/lib/portal-data"
import type { PortalPayOptions, PortalProof } from "@/lib/portal-payments"
import { createPortalCheckout, submitPaymentProof } from "@/lib/actions-portal-pay"
import { formatCurrency } from "@/lib/utils"

const stripePromise = loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY!)

type Mode = "select" | "card" | "bank"

const PROOF_STYLE: Record<PortalProof["status"], { label: string; className: string }> = {
  pending: { label: "Under review", className: "border-amber-500/30 bg-amber-500/15 text-amber-300" },
  approved: { label: "Approved", className: "border-emerald-500/30 bg-emerald-500/15 text-emerald-300" },
  rejected: { label: "Rejected", className: "border-red-500/30 bg-red-500/15 text-red-300" },
}

function fmtDate(iso: string | null): string {
  if (!iso) return "—"
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso)
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })
}

export function PortalPayPanel({
  invoices,
  options,
  proofs,
}: {
  invoices: PortalInvoice[]
  options: PortalPayOptions
  proofs: PortalProof[]
}) {
  const open = useMemo(() => invoices.filter((i) => i.balance > 0.01), [invoices])
  const [amounts, setAmounts] = useState<Record<string, string>>({})
  const [mode, setMode] = useState<Mode>("select")
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const router = useRouter()

  const selected = open.filter((i) => amounts[i.id] !== undefined)
  const allocations = selected.map((i) => ({ invoice_id: i.id, amount: Math.round(Number(amounts[i.id]) * 100) / 100 }))
  const total = allocations.reduce((s, a) => s + (Number.isFinite(a.amount) ? a.amount : 0), 0)
  const invalid = selected.find((i) => {
    const n = Number(amounts[i.id])
    return !Number.isFinite(n) || n < 1 || n > i.balance + 0.001
  })

  const toggle = (inv: PortalInvoice) =>
    setAmounts((prev) => {
      const next = { ...prev }
      if (next[inv.id] !== undefined) delete next[inv.id]
      else next[inv.id] = inv.balance.toFixed(2)
      return next
    })

  const selectAll = () => setAmounts(Object.fromEntries(open.map((i) => [i.id, i.balance.toFixed(2)])))

  const fetchClientSecret = useCallback(async () => {
    const { clientSecret, error: err } = await createPortalCheckout(allocations)
    if (!clientSecret) throw new Error(err || "Unable to start checkout")
    return clientSecret
    // Checkout is created once per opening of the card step.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode])

  const submitProof = (form: HTMLFormElement) => {
    const fd = new FormData(form)
    fd.set("allocations", JSON.stringify(allocations))
    setError(null)
    startTransition(async () => {
      const res = await submitPaymentProof(fd)
      if (!res.ok) {
        setError(res.error ?? "Could not send your receipt.")
        return
      }
      setAmounts({})
      setMode("select")
      setDone("Receipt sent. Our finance team will check it and update your invoices.")
      router.refresh()
    })
  }

  if (open.length === 0 && proofs.length === 0) return null
  const canPay = options.cardEnabled || !!options.bank

  return (
    <section aria-labelledby="portal-pay" className="mt-8">
      <h2 id="portal-pay" className="mb-3 flex items-center gap-2 text-sm font-semibold">
        <Wallet className="h-4 w-4 text-primary" /> Make a payment
      </h2>

      {done && (
        <p role="status" className="mb-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-300">
          {done}
        </p>
      )}

      {open.length > 0 && canPay && (
        <div className="rounded-xl border border-border bg-card">
          {mode === "select" && (
            <>
              <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
                <p className="text-xs text-muted-foreground">Tick the invoices to pay. You can lower an amount to pay part.</p>
                <button
                  type="button"
                  onClick={selectAll}
                  className="shrink-0 rounded-lg border border-border px-2.5 py-1 text-xs font-medium hover:bg-accent"
                >
                  Pay all due
                </button>
              </div>
              <ul className="flex flex-col">
                {open.map((inv) => {
                  const checked = amounts[inv.id] !== undefined
                  return (
                    <li key={inv.id} className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3 last:border-0">
                      <input
                        id={`pay-${inv.id}`}
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggle(inv)}
                        className="h-4 w-4 accent-[var(--primary)]"
                      />
                      <label htmlFor={`pay-${inv.id}`} className="flex min-w-0 flex-1 flex-col">
                        <span className="text-sm font-medium">{inv.invoice_number ?? inv.id.slice(0, 8)}</span>
                        <span className="text-xs text-muted-foreground">
                          Balance {formatCurrency(inv.balance)}
                          {inv.state === "overdue" ? " · Overdue" : ""}
                        </span>
                      </label>
                      {checked && (
                        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                          AED
                          <span className="sr-only">Amount to pay for {inv.invoice_number}</span>
                          <input
                            type="number"
                            inputMode="decimal"
                            min={1}
                            max={inv.balance}
                            step="0.01"
                            value={amounts[inv.id]}
                            onChange={(e) => setAmounts((p) => ({ ...p, [inv.id]: e.target.value }))}
                            className="h-8 w-28 rounded-lg border border-border bg-background px-2 text-right text-sm tabular-nums text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                          />
                        </label>
                      )}
                    </li>
                  )
                })}
              </ul>
              <div className="flex flex-col gap-3 border-t border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm">
                  Total <span className="font-bold tabular-nums">{formatCurrency(total)}</span>
                  {invalid && (
                    <span className="ml-2 text-xs text-red-400">
                      Check the amount for {invalid.invoice_number} (AED 1 to {formatCurrency(invalid.balance)})
                    </span>
                  )}
                </p>
                <div className="flex flex-wrap gap-2">
                  {options.cardEnabled && (
                    <button
                      type="button"
                      disabled={!selected.length || !!invalid}
                      onClick={() => {
                        setError(null)
                        setDone(null)
                        setMode("card")
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-bold text-primary-foreground hover:opacity-90 disabled:opacity-40"
                    >
                      <CreditCard className="h-3.5 w-3.5" aria-hidden /> Pay by card
                    </button>
                  )}
                  {options.bank && (
                    <button
                      type="button"
                      disabled={!selected.length || !!invalid}
                      onClick={() => {
                        setError(null)
                        setDone(null)
                        setMode("bank")
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-semibold hover:bg-accent disabled:opacity-40"
                    >
                      <Banknote className="h-3.5 w-3.5" aria-hidden /> I paid by bank transfer
                    </button>
                  )}
                </div>
              </div>
            </>
          )}

          {mode !== "select" && (
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <p className="text-sm font-semibold">
                {mode === "card" ? "Card payment" : "Send transfer receipt"} · {formatCurrency(total)}
              </p>
              <button
                type="button"
                onClick={() => setMode("select")}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" aria-hidden /> Back
              </button>
            </div>
          )}

          {mode === "card" && (
            <div className="overflow-hidden">
              <EmbeddedCheckoutProvider key={mode} stripe={stripePromise} options={{ fetchClientSecret }}>
                <EmbeddedCheckout />
              </EmbeddedCheckoutProvider>
            </div>
          )}

          {mode === "bank" && options.bank && (
            <form
              className="flex flex-col gap-4 p-4"
              onSubmit={(e) => {
                e.preventDefault()
                submitProof(e.currentTarget)
              }}
            >
              <dl className="grid grid-cols-1 gap-2 rounded-lg border border-border bg-background/40 p-3 text-sm sm:grid-cols-2">
                {[
                  ["Account name", options.bank.accountName],
                  ["Bank", options.bank.bankName],
                  ["IBAN", options.bank.iban],
                  ["Account no.", options.bank.accountNumber],
                  ["SWIFT", options.bank.swift],
                ]
                  .filter(([, v]) => v)
                  .map(([k, v]) => (
                    <div key={k} className="flex flex-col">
                      <dt className="text-xs text-muted-foreground">{k}</dt>
                      <dd className="break-all font-mono text-sm">{v}</dd>
                    </div>
                  ))}
                {options.bank.note && <p className="text-xs text-muted-foreground sm:col-span-2">{options.bank.note}</p>}
              </dl>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                  Bank reference (optional)
                  <input
                    name="reference"
                    maxLength={100}
                    className="h-9 rounded-lg border border-border bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                  Transfer date
                  <input
                    name="transfer_date"
                    type="date"
                    required
                    className="h-9 rounded-lg border border-border bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                </label>
              </div>
              <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                Receipt (PDF, JPG, PNG or WEBP, max 10 MB)
                <input
                  name="file"
                  type="file"
                  required
                  accept="application/pdf,image/jpeg,image/png,image/webp"
                  className="text-sm text-foreground file:mr-3 file:rounded-lg file:border-0 file:bg-accent file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-foreground"
                />
              </label>
              {error && (
                <p role="alert" className="text-sm text-red-400">
                  {error}
                </p>
              )}
              <button
                type="submit"
                disabled={pending}
                className="inline-flex items-center justify-center gap-1.5 self-start rounded-lg bg-primary px-4 py-2 text-sm font-bold text-primary-foreground hover:opacity-90 disabled:opacity-50"
              >
                <FileUp className="h-4 w-4" aria-hidden /> {pending ? "Sending..." : "Send receipt"}
              </button>
            </form>
          )}
        </div>
      )}

      {proofs.length > 0 && (
        <div className="mt-4 flex flex-col gap-2">
          <h3 className="text-xs font-semibold text-muted-foreground">Bank transfer receipts</h3>
          <ul className="flex flex-col gap-2">
            {proofs.map((p) => {
              const st = PROOF_STYLE[p.status]
              return (
                <li key={p.id} className="flex flex-col gap-1 rounded-xl border border-border bg-card p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold tabular-nums">{formatCurrency(p.amount)}</span>
                    <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${st.className}`}>{st.label}</span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {p.invoice_numbers.join(", ")} · Sent {fmtDate(p.created_at)}
                    {p.bank_reference ? ` · Ref ${p.bank_reference}` : ""}
                  </p>
                  {p.status === "rejected" && p.review_note && <p className="text-xs text-red-300">{p.review_note}</p>}
                  <a
                    href={`/api/payment-proof?id=${p.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="self-start text-xs text-primary underline-offset-2 hover:underline"
                  >
                    View receipt
                  </a>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </section>
  )
}
