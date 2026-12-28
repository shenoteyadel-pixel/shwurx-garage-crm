import type { NetworkActor, NetworkRole, Organization, PartPassport, Quotation, WarrantyClaim, MarketplaceTransaction, Supplier } from "./types"

export type NetworkAction =
  | "quote.view"
  | "quote.create"
  | "passport.view"
  | "passport.view_vin"
  | "passport.view_price"
  | "claim.view"
  | "claim.create"
  | "claim.update"
  | "transaction.view"
  | "weights.configure"
  | "supplier.approve"
  | "payout.approve"
  | "control_centre.view"
  | "audit.view"
  | "request.create"
  | "quote.accept"
  | "order.view"
  | "order.update"
  | "inventory.manage"
  | "install.record"
  | "market.configure"

const ROLE_ACTIONS: Record<NetworkRole, NetworkAction[]> = {
  swurx_admin: ["quote.view", "passport.view", "passport.view_vin", "passport.view_price", "claim.view", "claim.update", "transaction.view", "weights.configure", "supplier.approve", "payout.approve", "control_centre.view", "audit.view", "order.view", "order.update", "market.configure"],
  workshop_owner: ["quote.view", "passport.view", "passport.view_vin", "passport.view_price", "claim.view", "claim.create", "claim.update", "transaction.view", "weights.configure", "control_centre.view", "request.create", "quote.accept", "order.view", "order.update", "install.record"],
  service_advisor: ["quote.view", "passport.view", "passport.view_vin", "claim.view", "claim.create", "claim.update", "request.create", "order.view", "install.record"],
  parts_manager: ["quote.view", "passport.view", "passport.view_vin", "passport.view_price", "claim.view", "claim.create", "claim.update", "transaction.view", "request.create", "quote.accept", "order.view", "order.update", "install.record"],
  finance: ["passport.view", "passport.view_price", "claim.view", "transaction.view", "order.view"],
  technician: ["passport.view", "passport.view_vin", "claim.view", "claim.update", "order.view", "install.record"],
  supplier_admin: ["quote.view", "quote.create", "claim.view", "claim.update", "transaction.view", "order.view", "order.update", "inventory.manage"],
  supplier_staff: ["quote.view", "quote.create", "claim.view", "order.view", "order.update", "inventory.manage"],
  customer: ["passport.view", "claim.view", "claim.create", "claim.update", "request.create", "quote.accept", "order.view", "order.update"],
}

/** Actions that must be backed by a fresh MFA check. */
export const MFA_REQUIRED: NetworkAction[] = ["weights.configure", "supplier.approve", "payout.approve", "passport.view_vin", "market.configure"]

export function roleCan(role: NetworkRole, action: NetworkAction): boolean {
  return ROLE_ACTIONS[role].includes(action)
}

export interface Resource {
  /** Orgs that legitimately have access to this record. */
  orgIds: string[]
  /** For customer-facing records, the customer org that owns it. */
  customerOrgId?: string | null
}

/**
 * Single authorisation decision: role permits the action AND the actor's org
 * is party to the resource (SWURX admins are cross-org by design). MFA is
 * required for sensitive actions.
 */
export function authorize(actor: NetworkActor, action: NetworkAction, resource: Resource | null): { ok: true } | { ok: false; reason: "role" | "org" | "mfa" } {
  if (!roleCan(actor.role, action)) return { ok: false, reason: "role" }
  if (MFA_REQUIRED.includes(action) && !actor.mfaVerified) return { ok: false, reason: "mfa" }
  if (actor.role === "swurx_admin") return { ok: true }
  if (!resource) return { ok: true }
  if (actor.role === "customer") return resource.customerOrgId === actor.orgId ? { ok: true } : { ok: false, reason: "org" }
  return resource.orgIds.includes(actor.orgId) ? { ok: true } : { ok: false, reason: "org" }
}

export function quoteResource(q: Quotation, requestOrgId: string, suppliers: Supplier[]): Resource {
  const s = suppliers.find((x) => x.id === q.supplierId)
  // A supplier only sees its own quotes, never a competitor's.
  return { orgIds: [requestOrgId, ...(s ? [s.orgId] : [])] }
}

export function passportResource(p: PartPassport): Resource {
  return { orgIds: [p.ownerOrgId], customerOrgId: p.customerId }
}

export function claimResource(c: WarrantyClaim, p: PartPassport | undefined, suppliers: Supplier[]): Resource {
  const s = p ? suppliers.find((x) => x.id === p.supplierId) : undefined
  return { orgIds: [c.orgId, ...(s ? [s.orgId] : [])], customerOrgId: p?.customerId ?? null }
}

export function transactionResource(t: MarketplaceTransaction, suppliers: Supplier[]): Resource {
  const s = suppliers.find((x) => x.id === t.supplierId)
  return { orgIds: [t.orgId, ...(s ? [s.orgId] : [])] }
}

export function visibleTo<T>(actor: NetworkActor, action: NetworkAction, items: T[], toResource: (t: T) => Resource): T[] {
  return items.filter((i) => authorize(actor, action, toResource(i)).ok)
}

export function orgLabel(orgs: Organization[], id: string) {
  return orgs.find((o) => o.id === id)?.name ?? id
}
