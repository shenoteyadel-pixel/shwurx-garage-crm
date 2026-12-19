"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Check, ExternalLink, X } from "lucide-react"
import { reviewPaymentProof } from "@/lib/actions-portal-pay"
import { formatCurrency } from "@/lib/utils"

export type StaffProof = {
  id: string
  customer: string
  mobile: string | null
  amount: number
  reference: string | null
  transfer_date: string | null
  file_name: string | null
  status: "pending" | "approved" | "rejected"
  review_note: string | null
  created_at: string
  lines: { invoice_id: string; invoice_number: string; amount: number; balance: number }[]
}

const STATUS_STYLE: Record<StaffProof["status"], string> = {
  pending: "border-amber-500/30 bg-amber-500/15 text-amber-300",
  approved: "border-emerald-500/30 bg-emerald-500/15 text-emerald-300",
  rejected: "border-red-500/30 bg-red-500/15 text-red-300",
}

function fmtDate(iso: string | null) {
  if (!iso) return "—"
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso)
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })
}

function ProofCard({ proof }: { proof: StaffProof }) {
  const [note, setNote] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const router = useRouter()

  const review = (approve: boolean) => {
    setError(null)
    startTransition(async () => {
      const res = await reviewPaymentProof(proof.id, approve, note)
      if (!res.ok) setError(res.error ?? "Could not save.")
      else router.refresh()
    })
  }

  return (
    <li className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col">
          <span className="font-semibold">{proof.customer}</span>
          <span className="text-xs text-muted-foreground">
            {proof.mobile ? `${proof.mobile} · ` : ""}Sent {fmtDate(proof.created_at)}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-lg font-bold tabular-nums">{formatCurrency(proof.amount)}</span>
          <span className={`rounded-full border px-2 py-0.5 text-xs font-medium capitalize ${STATUS_STYLE[proof.status]}`}>
            {proof.status}
          </span>
        </div>
      </div>

      <ul className="flex flex-col gap-1 rounded-lg border border-border bg-background/40 p-3 text-sm">
        {proof.lines.map((l) => (
          <li key={l.invoice_id} className="flex items-center justify-between gap-2">
            <a href={`/invoices/${l.invoice_id}`} className="font-medium text-primary underline-offset-2 hover:underline">
              {l.invoice_number}
            </a>
            <span className="tabular-nums">
              {formatCurrency(l.amount)}
              {proof.status === "pending" && (
                <span className={`ml-2 text-xs ${l.amount > l.balance + 0.01 ? "text-red-400" : "text-muted-foreground"}`}>
                  (balance now {formatCurrency(l.balance)})
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span>Transfer date: {fmtDate(proof.transfer_date)}</span>
        <span>Reference: {proof.reference || "—"}</span>
        <a
          href={`/api/payment-proof?id=${proof.id}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-primary hover:underline"
        >
          <ExternalLink className="h-3 w-3" aria-hidden /> {proof.file_name || "View receipt"}
        </a>
      </div>

      {proof.status === "pending" ? (
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Note (required to reject, shown to the customer)
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={500}
              className="h-9 rounded-lg border border-border bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </label>
          {error && (
            <p role="alert" className="text-sm text-red-400">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() => review(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-bold text-primary-foreground hover:opacity-90 disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" aria-hidden /> Approve and record payment
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => review(false)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-semibold hover:bg-accent disabled:opacity-50"
            >
              <X className="h-3.5 w-3.5" aria-hidden /> Reject
            </button>
          </div>
        </div>
      ) : (
        proof.review_note && <p className="text-xs text-muted-foreground">Note: {proof.review_note}</p>
      )}
    </li>
  )
}

export function PaymentProofReview({ proofs }: { proofs: StaffProof[] }) {
  const [tab, setTab] = useState<"pending" | "done">("pending")
  const pendingList = proofs.filter((p) => p.status === "pending")
  const doneList = proofs.filter((p) => p.status !== "pending")
  const list = tab === "pending" ? pendingList : doneList

  return (
    <div className="flex flex-col gap-3">
      <div role="group" aria-label="Filter proofs" className="flex gap-1.5">
        {(
          [
            ["pending", `To review (${pendingList.length})`],
            ["done", `Reviewed (${doneList.length})`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={tab === id}
            onClick={() => setTab(id)}
            className={`rounded-full border px-3 py-1 text-xs font-medium ${
              tab === id ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:bg-accent"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {list.length === 0 ? (
        <p className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
          {tab === "pending" ? "No receipts waiting for review." : "No reviewed receipts yet."}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {list.map((p) => (
            <ProofCard key={p.id} proof={p} />
          ))}
        </ul>
      )}
    </div>
  )
}
