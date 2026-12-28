"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { requireMarketplaceAction } from "@/lib/parts-network/crm-admin"
import { audit, denyAndLog } from "@/lib/parts-network/server"
import { state, withLock } from "@/lib/parts-network/demo-store"
import { authorize, type NetworkAction } from "@/lib/parts-network/access"
import { RateLimiter } from "@/lib/parts-network/security"
import { transitionClaim } from "@/lib/parts-network/claims"
import { MarketError, applyOrderAction, decideRegistration, verifyBrandAuthorisation } from "@/lib/parts-network/market/engine"
import { applyMarketConfig } from "@/lib/parts-network/market/config"
import { issueRefund, moveDispute, openDispute } from "@/lib/parts-network/market/admin-records"
import { RegionConfigError, validateRegionConfig } from "@/lib/regions/config"
import { regionConfig, saveRegionConfig } from "@/lib/regions/store"
import type { Permission } from "@/lib/rbac/roles"
import type { ClaimStage, NetworkActor } from "@/lib/parts-network/types"

type Result = { ok: true; message: string } | { ok: false; error: string }

const limiter = new RateLimiter(60, 60_000)

async function guard(perm: Permission, networkAction?: NetworkAction) {
  const { actor } = await requireMarketplaceAction(perm)
  const rl = limiter.check(actor.userId)
  if (!rl.allowed) throw new MarketError("forbidden", "Too many requests. Wait a minute and try again.")
  if (networkAction) {
    const a = authorize(actor, networkAction, null)
    if (!a.ok) {
      denyAndLog(actor, networkAction, "-", a.reason)
      throw new MarketError("forbidden", a.reason === "mfa" ? "Turn on two-step sign-in for your CRM account to do this." : "Not allowed.")
    }
  }
  return actor
}

function fail(e: unknown, actor?: NetworkActor, ref = "-"): Result {
  if (e instanceof MarketError) {
    if (actor && e.code === "forbidden") audit(actor, "access.denied", ref, e.message)
    return { ok: false, error: e.message }
  }
  if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message ?? "Invalid input." }
  const msg = (e as Error)?.message ?? ""
  if (/permission|forbidden|staff/i.test(msg)) return { ok: false, error: "You don't have permission for this." }
  if (/claim|version|transition|stage/i.test(msg)) return { ok: false, error: msg }
  console.log("[v0] marketplace admin error:", msg)
  return { ok: false, error: "Something went wrong." }
}

function refresh() {
  revalidatePath("/marketplace", "layout")
  revalidatePath("/parts-network", "layout")
}

const Id = z.string().trim().min(3).max(40).regex(/^[A-Za-z0-9-]+$/)
const Note = z.string().trim().max(1000)

export async function crmDecideRegistration(id: string, decision: "approved" | "rejected", note: string): Promise<Result> {
  let actor: NetworkActor | undefined
  try {
    actor = await guard("marketplace.manage", "supplier.approve")
    const a = actor
    const cleanId = Id.parse(id)
    const cleanNote = Note.parse(note)
    if (!["approved", "rejected"].includes(decision)) throw new MarketError("invalid", "Invalid decision.")
    if (decision === "rejected" && cleanNote.length < 5) throw new MarketError("invalid", "Give a reason when rejecting.")
    const reg = await withLock(`market:reg:${cleanId}`, () => decideRegistration(cleanId, decision, a, cleanNote))
    audit(a, `registration.${decision}`, cleanId, reg.orgId ? `org ${reg.orgId}` : cleanNote)
    refresh()
    return { ok: true, message: decision === "approved" ? `${reg.businessName} approved. Their portal account is active.` : `${reg.businessName} rejected.` }
  } catch (e) {
    return fail(e, actor, id)
  }
}

export async function crmVerifyBrand(supplierId: string, brand: string): Promise<Result> {
  let actor: NetworkActor | undefined
  try {
    actor = await guard("marketplace.manage", "supplier.approve")
    const a = actor
    const sid = Id.parse(supplierId)
    const b = z.string().trim().min(1).max(60).parse(brand)
    await withLock(`market:supplier:${sid}`, () => verifyBrandAuthorisation(sid, b, a))
    audit(a, "supplier.brand_verified", sid, b)
    refresh()
    return { ok: true, message: `${b} authorisation verified.` }
  } catch (e) {
    return fail(e, actor, supplierId)
  }
}

export async function crmCancelOrder(orderId: string, reason: string, expectedVersion: number): Promise<Result> {
  let actor: NetworkActor | undefined
  try {
    actor = await guard("marketplace.manage")
    const a = actor
    const oid = Id.parse(orderId)
    const r = z.string().trim().min(5, "Give a reason (at least 5 characters).").max(300).parse(reason)
    const v = z.number().int().nonnegative().parse(expectedVersion)
    const o = await withLock(`market:order:${oid}`, () => applyOrderAction(oid, { type: "cancel", reason: r }, a, v))
    audit(a, "order.cancelled", oid, r)
    refresh()
    return { ok: true, message: `${o.poNumber} cancelled.` }
  } catch (e) {
    return fail(e, actor, orderId)
  }
}

const ClaimSchema = z.object({
  claimId: Id,
  to: z.enum(["technical_inspection", "supplier_review", "approved", "rejected", "resolution", "closed", "appealed"]),
  note: z.string().max(2000),
  expectedVersion: z.number().int().nonnegative(),
  resolution: z.enum(["replacement", "repair", "refund"]).optional(),
})

export async function crmMoveClaim(raw: unknown): Promise<Result> {
  let actor: NetworkActor | undefined
  try {
    actor = await guard("marketplace.manage")
    const a = actor
    const { claimId, to, note, expectedVersion, resolution } = ClaimSchema.parse(raw)
    await withLock(`claim:${claimId}`, () => {
      const s = state()
      const idx = s.claims.findIndex((c) => c.id === claimId)
      if (idx < 0) throw new MarketError("not_found", "Claim not found.")
      s.claims[idx] = transitionClaim(s.claims[idx], to as ClaimStage, a, { note, expectedVersion, resolution })
    })
    audit(a, `claim.${to}`, claimId, note.slice(0, 200))
    refresh()
    return { ok: true, message: `Claim moved to ${to.replace(/_/g, " ")}.` }
  } catch (e) {
    return fail(e, actor, "claim")
  }
}

export async function crmFlagPassport(passportId: string, note: string): Promise<Result> {
  let actor: NetworkActor | undefined
  try {
    actor = await guard("marketplace.manage")
    const a = actor
    const pid = z.string().regex(/^SWX-P-\d{6}$/).parse(passportId)
    const n = z.string().trim().min(5, "Say why (at least 5 characters).").max(300).parse(note)
    await withLock(`passport:${pid}`, () => {
      const p = state().passports.find((x) => x.id === pid)
      if (!p) throw new MarketError("not_found", "Passport not found.")
      if (p.authenticity === "flagged_for_investigation") throw new MarketError("conflict", "Already flagged.")
      p.authenticity = "flagged_for_investigation"
    })
    audit(a, "passport.flagged", pid, n)
    refresh()
    return { ok: true, message: `${pid} flagged for investigation.` }
  } catch (e) {
    return fail(e, actor, passportId)
  }
}

const DisputeSchema = z.object({
  orderId: z.string().trim().max(40).optional().transform((v) => v || null),
  complainantOrgId: Id,
  category: z.enum(["wrong_part", "damaged", "late_delivery", "counterfeit_suspected", "billing", "service", "other"]),
  subject: z.string().trim().min(4, "Add a short subject.").max(120),
  detail: z.string().trim().min(10, "Describe the complaint (at least 10 characters).").max(2000),
})

export async function crmOpenDispute(raw: unknown): Promise<Result> {
  let actor: NetworkActor | undefined
  try {
    actor = await guard("marketplace.manage")
    const a = actor
    const input = DisputeSchema.parse(raw)
    const d = await withLock("market:disputes", () => openDispute(input, a))
    audit(a, "dispute.opened", d.id, input.subject)
    refresh()
    return { ok: true, message: `${d.id} logged.` }
  } catch (e) {
    return fail(e, actor, "dispute")
  }
}

export async function crmMoveDispute(id: string, to: string, note: string, expectedVersion: number): Promise<Result> {
  let actor: NetworkActor | undefined
  try {
    actor = await guard("marketplace.manage")
    const a = actor
    const did = Id.parse(id)
    const status = z.enum(["investigating", "resolved", "rejected"]).parse(to)
    const d = await withLock(`market:dispute:${did}`, () => moveDispute(did, status, Note.parse(note), z.number().int().parse(expectedVersion), a))
    audit(a, `dispute.${status}`, did, note.slice(0, 200))
    refresh()
    return { ok: true, message: `${d.id} is now ${status}.` }
  } catch (e) {
    return fail(e, actor, id)
  }
}

const RefundSchema = z.object({
  orderId: Id,
  amount: z.number().positive().max(1_000_000),
  reason: z.string().trim().min(5, "Give a reason (at least 5 characters).").max(300),
  disputeId: z.string().trim().max(40).optional().transform((v) => v || null),
  idempotencyKey: z.string().uuid(),
})

export async function crmIssueRefund(raw: unknown): Promise<Result> {
  let actor: NetworkActor | undefined
  try {
    actor = await guard("marketplace.finance", "supplier.approve")
    const a = actor
    const input = RefundSchema.parse(raw)
    const { refund, reused } = await withLock(`market:order:${input.orderId}`, () => issueRefund(input, a))
    if (!reused) audit(a, "refund.recorded", refund.id, `${input.orderId} AED ${refund.amount}`)
    refresh()
    return { ok: true, message: reused ? `${refund.id} was already recorded.` : `${refund.id} recorded for payout (AED ${refund.amount.toFixed(2)}).` }
  } catch (e) {
    return fail(e, actor, "refund")
  }
}

export async function crmUpdateRegionConfig(raw: unknown): Promise<Result> {
  let actor: NetworkActor | undefined
  try {
    actor = await guard("marketplace.settings", "market.configure")
    const a = actor
    const { version: rawVersion, ...input } = (raw && typeof raw === "object" ? raw : {}) as { version?: unknown }
    const expectedVersion = z.number().int().min(0).parse(rawVersion)
    await withLock("market:regions", async () => {
      const before = await regionConfig()
      const next = validateRegionConfig(input, a.name)
      const changed = Object.keys(next.countries).filter((code) => before.countries[code]?.status !== next.countries[code].status)
      await saveRegionConfig(next, expectedVersion, a)
      audit(a, "market.regions_updated", "regions", `${changed.map((c) => `${c}:${next.countries[c].status}`).join(", ") || "no status change"} · currencies ${next.currencies.join("/")} · languages ${next.languages.join("/")}`)
    })
    revalidatePath("/marketplace/regions")
    revalidatePath("/coverage")
    return { ok: true, message: "Countries saved." }
  } catch (e) {
    if (e instanceof RegionConfigError) return { ok: false, error: e.message }
    return fail(e, actor, "regions")
  }
}

export async function crmUpdateMarketConfig(raw: unknown): Promise<Result> {
  let actor: NetworkActor | undefined
  try {
    actor = await guard("marketplace.settings", "market.configure")
    const a = actor
    await withLock("market:config", () => applyMarketConfig(raw, a))
    refresh()
    return { ok: true, message: "Settings saved. They apply to new orders only." }
  } catch (e) {
    return fail(e, actor, "config")
  }
}
