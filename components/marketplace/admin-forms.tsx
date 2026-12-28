"use client"

import { useRef, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import useSWR from "swr"
import {
  crmCancelOrder, crmDecideRegistration, crmFlagPassport, crmIssueRefund, crmMoveClaim, crmMoveDispute, crmOpenDispute, crmVerifyBrand,
} from "@/lib/actions-marketplace-admin"
import { Feedback, btnCls, ghostCls, inputCls } from "@/components/parts-network/market-forms"

type Msg = { ok: boolean; text: string } | null

function useRun() {
  const [msg, setMsg] = useState<Msg>(null)
  const [pending, start] = useTransition()
  const router = useRouter()
  const run = (fn: () => Promise<{ ok: boolean; message?: string; error?: string }>, after?: () => void) =>
    start(async () => {
      const r = await fn()
      setMsg(r.ok ? { ok: true, text: r.message ?? "Done." } : { ok: false, text: r.error ?? "Failed." })
      if (r.ok) {
        after?.()
        router.refresh()
      }
    })
  return { msg, pending, run }
}

export function LiveSync() {
  const router = useRouter()
  const last = useRef<string | null>(null)
  const { data, error } = useSWR<{ revision: string; at: string }>(
    "/api/marketplace/live",
    (u: string) => fetch(u, { cache: "no-store" }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))),
    {
      refreshInterval: 8000,
      onSuccess: (d) => {
        if (last.current && last.current !== d.revision) router.refresh()
        last.current = d.revision
      },
    },
  )
  return (
    <p className="flex items-center gap-2 text-xs text-muted-foreground" aria-live="polite">
      <span className={error ? "size-2 rounded-full bg-destructive" : "size-2 rounded-full bg-emerald-500"} aria-hidden />
      {error ? "Live sync paused" : data ? `Live · synced ${new Date(data.at).toLocaleTimeString()}` : "Connecting…"}
    </p>
  )
}

export function CrmRegistrationDecision({ id }: { id: string }) {
  const [note, setNote] = useState("")
  const { msg, pending, run } = useRun()
  return (
    <div className="flex flex-col gap-2">
      <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (required to reject)" aria-label="Decision note" className={inputCls} />
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={pending} className={btnCls} onClick={() => run(() => crmDecideRegistration(id, "approved", note))}>Approve</button>
        <button type="button" disabled={pending} className={ghostCls} onClick={() => run(() => crmDecideRegistration(id, "rejected", note))}>Reject</button>
      </div>
      <Feedback msg={msg} />
    </div>
  )
}

export function CrmVerifyBrand({ supplierId, brand }: { supplierId: string; brand: string }) {
  const { msg, pending, run } = useRun()
  return (
    <div className="flex flex-col gap-1">
      <button type="button" disabled={pending} className={ghostCls} onClick={() => run(() => crmVerifyBrand(supplierId, brand))}>Mark document verified</button>
      <Feedback msg={msg} />
    </div>
  )
}

export function CrmCancelOrder({ orderId, version }: { orderId: string; version: number }) {
  const [reason, setReason] = useState("")
  const { msg, pending, run } = useRun()
  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason for cancelling" aria-label="Cancel reason" className={inputCls} />
        <button type="button" disabled={pending} className={ghostCls} onClick={() => run(() => crmCancelOrder(orderId, reason, version))}>Cancel</button>
      </div>
      <Feedback msg={msg} />
    </div>
  )
}

export function CrmClaimMove({ claimId, version, options }: { claimId: string; version: number; options: { value: string; label: string }[] }) {
  const [to, setTo] = useState(options[0]?.value ?? "")
  const [note, setNote] = useState("")
  const [resolution, setResolution] = useState("replacement")
  const { msg, pending, run } = useRun()
  if (!options.length) return <p className="text-xs text-muted-foreground">No further steps.</p>
  return (
    <div className="flex flex-col gap-2">
      <div className="grid gap-2 md:grid-cols-2">
        <select value={to} onChange={(e) => setTo(e.target.value)} aria-label="Next step" className={inputCls}>
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        {to === "resolution" && (
          <select value={resolution} onChange={(e) => setResolution(e.target.value)} aria-label="Resolution" className={inputCls}>
            <option value="replacement">Replacement</option>
            <option value="repair">Repair</option>
            <option value="refund">Refund</option>
          </select>
        )}
      </div>
      <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note for the record" aria-label="Claim note" className={inputCls} />
      <button type="button" disabled={pending || !to} className={btnCls} onClick={() => run(() => crmMoveClaim({ claimId, to, note, expectedVersion: version, resolution: to === "resolution" ? resolution : undefined }))}>Update claim</button>
      <Feedback msg={msg} />
    </div>
  )
}

export function CrmFlagPassport({ passportId }: { passportId: string }) {
  const [note, setNote] = useState("")
  const { msg, pending, run } = useRun()
  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why flag this part?" aria-label="Flag reason" className={inputCls} />
        <button type="button" disabled={pending} className={ghostCls} onClick={() => run(() => crmFlagPassport(passportId, note))}>Flag</button>
      </div>
      <Feedback msg={msg} />
    </div>
  )
}

export function OpenDisputeForm({ orgs, orders }: { orgs: { id: string; name: string }[]; orders: { id: string; label: string }[] }) {
  const [f, setF] = useState({ complainantOrgId: orgs[0]?.id ?? "", orderId: "", category: "wrong_part", subject: "", detail: "" })
  const { msg, pending, run } = useRun()
  return (
    <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); run(() => crmOpenDispute(f), () => setF({ ...f, subject: "", detail: "" })) }}>
      <div className="grid gap-3 md:grid-cols-3">
        <label className="flex flex-col gap-1 text-sm">Raised by
          <select value={f.complainantOrgId} onChange={(e) => setF({ ...f, complainantOrgId: e.target.value })} className={inputCls}>
            {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">Order (optional)
          <select value={f.orderId} onChange={(e) => setF({ ...f, orderId: e.target.value })} className={inputCls}>
            <option value="">No order</option>
            {orders.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">Type
          <select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} className={inputCls}>
            <option value="wrong_part">Wrong part</option>
            <option value="damaged">Damaged</option>
            <option value="late_delivery">Late delivery</option>
            <option value="counterfeit_suspected">Suspected counterfeit</option>
            <option value="billing">Billing</option>
            <option value="service">Service</option>
            <option value="other">Other</option>
          </select>
        </label>
      </div>
      <input value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} placeholder="Subject" aria-label="Subject" className={inputCls} />
      <textarea value={f.detail} onChange={(e) => setF({ ...f, detail: e.target.value })} placeholder="What happened?" aria-label="Details" rows={3} className="w-full rounded-md border border-border bg-background p-2 text-sm leading-relaxed" />
      <button type="submit" disabled={pending} className={btnCls}>Log complaint</button>
      <Feedback msg={msg} />
    </form>
  )
}

export function DisputeMove({ id, version, options }: { id: string; version: number; options: string[] }) {
  const [to, setTo] = useState(options[0] ?? "")
  const [note, setNote] = useState("")
  const { msg, pending, run } = useRun()
  if (!options.length) return null
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <select value={to} onChange={(e) => setTo(e.target.value)} aria-label="Next status" className={`${inputCls} md:w-40`}>
          {options.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Outcome or note" aria-label="Dispute note" className={`${inputCls} flex-1`} />
        <button type="button" disabled={pending} className={btnCls} onClick={() => run(() => crmMoveDispute(id, to, note, version))}>Save</button>
      </div>
      <Feedback msg={msg} />
    </div>
  )
}

export function RefundForm({ orderId, remaining, disputes }: { orderId: string; remaining: number; disputes: { id: string; subject: string }[] }) {
  const [amount, setAmount] = useState("")
  const [reason, setReason] = useState("")
  const [disputeId, setDisputeId] = useState("")
  const [key, setKey] = useState(() => crypto.randomUUID())
  const { msg, pending, run } = useRun()
  return (
    <div className="flex flex-col gap-2">
      <div className="grid gap-2 md:grid-cols-3">
        <input type="number" min={0.01} max={remaining} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={`Up to ${remaining.toFixed(2)}`} aria-label="Refund amount AED" className={inputCls} />
        <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason" aria-label="Refund reason" className={inputCls} />
        <select value={disputeId} onChange={(e) => setDisputeId(e.target.value)} aria-label="Linked complaint" className={inputCls}>
          <option value="">No complaint</option>
          {disputes.map((d) => <option key={d.id} value={d.id}>{d.id} · {d.subject}</option>)}
        </select>
      </div>
      <button type="button" disabled={pending || remaining <= 0} className={ghostCls} onClick={() => run(() => crmIssueRefund({ orderId, amount: Number(amount), reason, disputeId, idempotencyKey: key }), () => { setAmount(""); setReason(""); setKey(crypto.randomUUID()) })}>
        Record refund
      </button>
      <Feedback msg={msg} />
    </div>
  )
}
