import "server-only"
import { cookies } from "next/headers"
import { requirePageAccess } from "@/lib/rbac/context"
import { QUOTES, REQUESTS, POLICIES, state } from "./demo-store"
import { allOrgs, allPersonas, allSuppliers } from "./market/store"
import { authorize, claimResource, passportResource, quoteResource, transactionResource, visibleTo, type NetworkAction } from "./access"
import type { NetworkActor } from "./types"

export const PERSONA_COOKIE = "pn_persona"

/**
 * The Parts Network preview runs on demonstration data only. Access to the
 * module itself still requires a real, authenticated CRM staff session with
 * parts access. Inside the module, staff can switch between demo personas to
 * exercise organisation isolation; personas grant nothing outside the demo set.
 */
export async function requireNetworkActor(): Promise<{ actor: NetworkActor; staffName: string; staffRole: string }> {
  const ctx = await requirePageAccess(["parts.view"], "Parts Network")
  const jar = await cookies()
  const pid = jar.get(PERSONA_COOKIE)?.value
  const personas = allPersonas()
  const actor = personas.find((p) => p.userId === pid) ?? personas[1]
  return { actor, staffName: ctx.name, staffRole: ctx.role }
}

export function audit(actor: NetworkActor, action: string, target: string, detail = "") {
  state().audit.append({ at: new Date().toISOString(), actor: `${actor.name} (${actor.userId})`, orgId: actor.orgId, action, target, detail })
}

/** Log every denied attempt so cross-org probing is visible in the audit trail. */
export function denyAndLog(actor: NetworkActor, action: NetworkAction, target: string, reason: string) {
  audit(actor, "access.denied", target, `${action}: ${reason}`)
}

export function scopedData(actor: NetworkActor) {
  const s = state()
  const ORGS = allOrgs()
  const SUPPLIERS = allSuppliers()
  const requestOrg = new Map(REQUESTS.map((r) => [r.id, r.orgId]))
  const passportsById = new Map(s.passports.map((p) => [p.id, p]))
  const requests = REQUESTS.filter((r) => authorize(actor, "quote.view", { orgIds: [r.orgId, ...QUOTES.filter((q) => q.requestId === r.id).map((q) => SUPPLIERS.find((x) => x.id === q.supplierId)?.orgId ?? "")] }).ok)
  return {
    orgs: ORGS,
    suppliers: SUPPLIERS,
    policies: POLICIES,
    requests,
    quotes: visibleTo(actor, "quote.view", QUOTES.filter((q) => requestOrg.has(q.requestId)), (q) => quoteResource(q, requestOrg.get(q.requestId)!, SUPPLIERS)),
    passports: visibleTo(actor, "passport.view", s.passports, passportResource),
    claims: visibleTo(actor, "claim.view", s.claims, (c) => claimResource(c, passportsById.get(c.passportId), SUPPLIERS)),
    transactions: visibleTo(actor, "transaction.view", s.transactions, (t) => transactionResource(t, SUPPLIERS)),
    canSeeVin: authorize(actor, "passport.view_vin", null).ok,
    canSeePrice: authorize(actor, "passport.view_price", null).ok,
  }
}
