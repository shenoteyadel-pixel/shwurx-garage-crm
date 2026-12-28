import { MarketError } from "./engine"
import { market, nextId, supplierRecord } from "./store"
import { notifyOrg } from "./notify"
import type { NetworkActor } from "../types"

const notify = (orgId: string, subject: string, body: string, link: string, now: string) => notifyOrg(orgId, { subject, body, link }, now)

export type DisputeCategory = "wrong_part" | "damaged" | "late_delivery" | "counterfeit_suspected" | "billing" | "service" | "other"
export type DisputeStatus = "open" | "investigating" | "resolved" | "rejected"

export interface DisputeEvent { at: string; actor: string; status: DisputeStatus | "note"; note: string }

export interface Dispute {
  id: string
  orderId: string | null
  complainantOrgId: string
  againstOrgId: string | null
  category: DisputeCategory
  subject: string
  detail: string
  status: DisputeStatus
  resolution: string | null
  refundId: string | null
  openedBy: string
  openedAt: string
  updatedAt: string
  events: DisputeEvent[]
  version: number
}

export interface Refund {
  id: string
  orderId: string
  disputeId: string | null
  amount: number
  reason: string
  /** No payment provider is connected in preview, so refunds are recorded for manual payout. */
  status: "recorded_for_payout"
  approvedBy: string
  createdAt: string
  idempotencyKey: string
}

interface AdminRecords { disputes: Dispute[]; refunds: Refund[] }

const g = globalThis as unknown as { __swurxMarketAdmin?: AdminRecords }

export function adminRecords(): AdminRecords {
  if (!g.__swurxMarketAdmin) {
    g.__swurxMarketAdmin = {
      disputes: [
        {
          id: "DSP-1001", orderId: null, complainantOrgId: "org-ws-sharjah", againstOrgId: "org-sup-falcon", category: "late_delivery",
          subject: "Brake pads delivered two days late", detail: "Supplier confirmed same-day delivery but parts arrived after 48 hours. Customer car held in bay.",
          status: "open", resolution: null, refundId: null, openedBy: "Sharjah Garage Owner", openedAt: "2026-12-24T09:30:00.000Z", updatedAt: "2026-12-24T09:30:00.000Z",
          events: [{ at: "2026-12-24T09:30:00.000Z", actor: "Sharjah Garage Owner", status: "open", note: "Complaint raised (demo record)." }], version: 1,
        },
      ],
      refunds: [],
    }
  }
  return g.__swurxMarketAdmin
}

const NEXT: Record<DisputeStatus, DisputeStatus[]> = {
  open: ["investigating", "rejected"],
  investigating: ["resolved", "rejected"],
  resolved: [],
  rejected: ["investigating"],
}
export const nextDisputeStatuses = (s: DisputeStatus) => NEXT[s]

export function openDispute(input: { orderId: string | null; complainantOrgId: string; category: DisputeCategory; subject: string; detail: string }, actor: NetworkActor, now = new Date().toISOString()): Dispute {
  const s = market()
  let againstOrgId: string | null = null
  if (input.orderId) {
    const o = s.orders.find((x) => x.id === input.orderId)
    if (!o) throw new MarketError("not_found", "Order not found.")
    if (![o.buyerOrgId, o.customerOrgId].includes(input.complainantOrgId)) throw new MarketError("invalid", "The complainant must be the buyer or customer on that order.")
    againstOrgId = supplierRecord(o.supplierId)?.orgId ?? null
  }
  if (!s.orgs.some((o) => o.id === input.complainantOrgId)) throw new MarketError("invalid", "Unknown business.")
  const d: Dispute = {
    id: nextId("DSP", 1001), ...input, againstOrgId, status: "open", resolution: null, refundId: null,
    openedBy: actor.name, openedAt: now, updatedAt: now, events: [{ at: now, actor: actor.name, status: "open", note: "Logged by SWURX." }], version: 1,
  }
  adminRecords().disputes.unshift(d)
  notify(input.complainantOrgId, `Complaint ${d.id} logged`, `We are reviewing: ${d.subject}`, "/parts-network/orders", now)
  if (againstOrgId) notify(againstOrgId, `Complaint ${d.id} opened about your order`, d.subject, "/parts-network/orders", now)
  return d
}

export function moveDispute(id: string, to: DisputeStatus, note: string, expectedVersion: number, actor: NetworkActor, now = new Date().toISOString()): Dispute {
  const d = adminRecords().disputes.find((x) => x.id === id)
  if (!d) throw new MarketError("not_found", "Dispute not found.")
  if (d.version !== expectedVersion) throw new MarketError("conflict", "Someone else updated this dispute. Reload and try again.")
  if (!NEXT[d.status].includes(to)) throw new MarketError("conflict", `Cannot move from ${d.status} to ${to}.`)
  if ((to === "resolved" || to === "rejected") && note.trim().length < 5) throw new MarketError("invalid", "Write the outcome (at least 5 characters).")
  d.status = to
  if (to === "resolved" || to === "rejected") d.resolution = note
  d.events.push({ at: now, actor: actor.name, status: to, note })
  d.updatedAt = now
  d.version++
  notify(d.complainantOrgId, `Complaint ${d.id}: ${to}`, note || `Status changed to ${to}.`, "/parts-network/orders", now)
  if (d.againstOrgId) notify(d.againstOrgId, `Complaint ${d.id}: ${to}`, note || `Status changed to ${to}.`, "/parts-network/orders", now)
  return d
}

export function refundedFor(orderId: string) {
  return adminRecords().refunds.filter((r) => r.orderId === orderId).reduce((a, r) => a + r.amount, 0)
}

/** Amount is checked against the server-side order total; the same key never refunds twice. */
export function issueRefund(input: { orderId: string; amount: number; reason: string; disputeId: string | null; idempotencyKey: string }, actor: NetworkActor, now = new Date().toISOString()): { refund: Refund; reused: boolean } {
  const rec = adminRecords()
  const existing = rec.refunds.find((r) => r.idempotencyKey === input.idempotencyKey)
  if (existing) return { refund: existing, reused: true }
  const o = market().orders.find((x) => x.id === input.orderId)
  if (!o) throw new MarketError("not_found", "Order not found.")
  if (!["delivered", "completed", "cancelled", "shipped"].includes(o.status)) throw new MarketError("conflict", "Only shipped, delivered, completed or cancelled orders can be refunded.")
  const amount = Math.round(input.amount * 100) / 100
  const remaining = Math.round((o.total - refundedFor(o.id)) * 100) / 100
  if (!(amount > 0)) throw new MarketError("invalid", "Refund must be more than zero.")
  if (amount > remaining) throw new MarketError("invalid", `Refund cannot exceed the remaining AED ${remaining.toFixed(2)}.`)
  if (input.disputeId && !rec.disputes.some((d) => d.id === input.disputeId && d.orderId === o.id)) throw new MarketError("invalid", "That dispute is not linked to this order.")
  const refund: Refund = { id: nextId("RFD", 1000), orderId: o.id, disputeId: input.disputeId, amount, reason: input.reason, status: "recorded_for_payout", approvedBy: actor.name, createdAt: now, idempotencyKey: input.idempotencyKey }
  rec.refunds.unshift(refund)
  if (input.disputeId) {
    const d = rec.disputes.find((x) => x.id === input.disputeId)
    if (d) { d.refundId = refund.id; d.events.push({ at: now, actor: actor.name, status: "note", note: `Refund ${refund.id} of AED ${amount.toFixed(2)} recorded.` }); d.version++ }
  }
  o.events.push({ at: now, actor: actor.name, status: "note", note: `Refund ${refund.id} AED ${amount.toFixed(2)} recorded for payout: ${input.reason}` })
  o.version++
  notify(o.buyerOrgId, `Refund recorded on ${o.poNumber}`, `AED ${amount.toFixed(2)} — ${input.reason}`, `/parts-network/orders/${o.id}`, now)
  return { refund, reused: false }
}
