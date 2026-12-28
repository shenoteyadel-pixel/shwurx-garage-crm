import "server-only"
import { state } from "../demo-store"
import type { NetworkActor } from "../types"
import { market, supplierForOrg } from "./store"
import { canSeeOrder, orderParty } from "./engine"
import type { MarketQuote, MarketRequest, PurchaseOrder } from "./types"

export type Side = "admin" | "buyer" | "supplier" | "customer" | "other"

export function sideOf(actor: NetworkActor): Side {
  if (actor.role === "swurx_admin") return "admin"
  if (actor.role === "customer") return "customer"
  if (supplierForOrg(actor.orgId)) return "supplier"
  const type = market().orgs.find((o) => o.id === actor.orgId)?.type
  return type === "workshop" ? "buyer" : "other"
}

/**
 * Requests visible to the actor:
 *  - admin: all
 *  - buyer / customer: their own (raised by them, or raised for them)
 *  - supplier: only requests they were matched to, and never the customer link
 */
export function visibleRequests(actor: NetworkActor): MarketRequest[] {
  const s = market()
  const side = sideOf(actor)
  if (side === "admin") return s.requests
  if (side === "supplier") {
    const sup = supplierForOrg(actor.orgId)!
    return s.requests.filter((r) => r.matches.some((m) => m.supplierId === sup.id)).map((r) => ({ ...r, customerOrgId: null, jobCardId: null, idempotencyKey: "" }))
  }
  return s.requests.filter((r) => r.buyerOrgId === actor.orgId || r.customerOrgId === actor.orgId)
}

export interface InboxItem {
  request: MarketRequest
  reasons: string[]
  notifiedAt: string
  state: "new" | "quoted"
  quotedLines: number
}

/**
 * Open requests this supplier was matched to and has not declined.
 * Closed, cancelled or expired requests drop out, mirroring `pn_supplier_inbox` in the database.
 */
export function supplierInbox(actor: NetworkActor, now = Date.now()): InboxItem[] {
  const sup = supplierForOrg(actor.orgId)
  if (!sup || !["supplier_admin", "supplier_staff"].includes(actor.role)) return []
  const s = market()
  const out: InboxItem[] = []
  for (const r of s.requests) {
    const m = r.matches.find((x) => x.supplierId === sup.id)
    if (!m || m.declinedAt) continue
    if (!["open", "partially_awarded"].includes(r.status) || Date.parse(r.closesAt) <= now) continue
    const mine = s.quotes.filter((q) => q.requestId === r.id && q.supplierId === sup.id && q.status !== "withdrawn")
    const quotedLines = new Set(mine.map((q) => q.lineId)).size
    out.push({
      request: { ...r, customerOrgId: null, jobCardId: null, idempotencyKey: "", matches: [] },
      reasons: m.reasons,
      notifiedAt: m.notifiedAt,
      state: quotedLines > 0 ? "quoted" : "new",
      quotedLines,
    })
  }
  return out.sort((a, b) => (a.state === b.state ? b.notifiedAt.localeCompare(a.notifiedAt) : a.state === "new" ? -1 : 1))
}

/** Suppliers see only their own quotes — never competitors' prices. */
export function visibleQuotes(actor: NetworkActor, requestId: string): MarketQuote[] {
  const s = market()
  const side = sideOf(actor)
  const qs = s.quotes.filter((q) => q.requestId === requestId)
  if (side === "supplier") {
    const sup = supplierForOrg(actor.orgId)!
    return qs.filter((q) => q.supplierId === sup.id)
  }
  return qs
}

export function visibleOrders(actor: NetworkActor) {
  return market().orders.filter((o) => canSeeOrder(o, actor))
}

/** Mirrors the guards in `applyOrderAction` so the UI only offers steps the server will accept. */
export function allowedOrderActions(o: PurchaseOrder, actor: NetworkActor): string[] {
  const party = orderParty(o, actor)
  const out: string[] = []
  const supplierRole = ["supplier_admin", "supplier_staff"].includes(actor.role)
  if (o.status === "pending_customer_approval" && actor.role === "customer" && party === "customer") out.push("customer_approve", "customer_decline")
  if (party === "supplier" && supplierRole && o.status === "placed") out.push("confirm")
  if (party === "supplier" && actor.role === "supplier_admin" && o.status === "confirmed" && !o.invoice) out.push("invoice")
  if (party === "supplier" && supplierRole && o.status === "confirmed" && o.invoice) out.push("ship")
  if (party === "buyer" && ["workshop_owner", "parts_manager", "customer"].includes(actor.role) && o.status === "shipped") out.push("receive")
  if (party && party !== "customer" && ["pending_customer_approval", "placed", "confirmed"].includes(o.status)) out.push("cancel")
  return out
}

export function myNotifications(actor: NetworkActor) {
  return market().notifications.filter((n) => n.orgId === actor.orgId)
}

export function unreadCount(actor: NetworkActor) {
  return market().notifications.filter((n) => n.orgId === actor.orgId && n.channel === "in_app" && !n.readAt).length
}

/** Passports the actor's org owns, or that were installed on the customer's vehicle. */
export function myPassports(actor: NetworkActor) {
  const net = state()
  if (actor.role === "swurx_admin") return net.passports
  if (actor.role === "customer") return net.passports.filter((p) => p.customerId === actor.orgId)
  return net.passports.filter((p) => p.ownerOrgId === actor.orgId)
}
