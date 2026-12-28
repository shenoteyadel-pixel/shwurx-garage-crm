"use server"

import { cookies } from "next/headers"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { requireNetworkActor, audit, denyAndLog, PERSONA_COOKIE } from "@/lib/parts-network/server"
import { state, withLock } from "@/lib/parts-network/demo-store"
import { allPersonas, allSuppliers } from "@/lib/parts-network/market/store"
import { authorize, claimResource, passportResource } from "@/lib/parts-network/access"
import { ClaimError, findDuplicateClaims, transitionClaim } from "@/lib/parts-network/claims"
import { normaliseWeights } from "@/lib/parts-network/scoring"
import { checkEligibility } from "@/lib/parts-network/warranty"
import { RateLimiter } from "@/lib/parts-network/security"
import type { ClaimStage, EvidenceKind, WarrantyClaim } from "@/lib/parts-network/types"

type Result = { ok: true; message?: string } | { ok: false; error: string }

const mutationLimiter = new RateLimiter(30, 60_000)

async function guard() {
  const { actor } = await requireNetworkActor()
  const rl = mutationLimiter.check(actor.userId)
  if (!rl.allowed) throw new ClaimError("forbidden", `Too many requests. Try again in ${Math.ceil(rl.retryAfterMs / 1000)}s.`)
  return actor
}

function fail(e: unknown): Result {
  if (e instanceof ClaimError) return { ok: false, error: e.message }
  console.log("[v0] parts-network action error:", (e as Error)?.message)
  return { ok: false, error: "Something went wrong." }
}

export async function switchPersona(userId: string): Promise<Result> {
  const { actor } = await requireNetworkActor()
  const target = allPersonas().find((p) => p.userId === userId)
  if (!target) return { ok: false, error: "Unknown persona" }
  const jar = await cookies()
  jar.set(PERSONA_COOKIE, target.userId, { httpOnly: true, sameSite: "lax", secure: true, path: "/parts-network", maxAge: 60 * 60 * 8 })
  audit(actor, "demo.persona_switch", target.userId, `${actor.name} → ${target.name}`)
  revalidatePath("/parts-network", "layout")
  return { ok: true }
}

const weightsSchema = z.object({ price: z.number(), accuracy: z.number(), warranty: z.number(), delivery: z.number(), quality: z.number(), satisfaction: z.number() }).strict()

export async function saveWeights(input: unknown): Promise<Result> {
  try {
    const actor = await guard()
    const decision = authorize(actor, "weights.configure", null)
    if (!decision.ok) {
      denyAndLog(actor, "weights.configure", actor.orgId, decision.reason)
      return { ok: false, error: decision.reason === "mfa" ? "Multi-factor verification required." : "Your role cannot change scoring weights." }
    }
    const parsed = weightsSchema.safeParse(input)
    if (!parsed.success) return { ok: false, error: "Invalid weights" }
    const w = normaliseWeights(parsed.data)
    state().weights[actor.orgId] = w
    audit(actor, "weights.updated", actor.orgId, JSON.stringify(parsed.data))
    revalidatePath("/parts-network")
    return { ok: true, message: "Weights saved and normalised to 100%." }
  } catch (e) {
    if (e instanceof Error && e.message.startsWith("Invalid weight")) return { ok: false, error: e.message }
    if (e instanceof Error && e.message.startsWith("At least one")) return { ok: false, error: e.message }
    return fail(e)
  }
}

const transitionSchema = z.object({
  claimId: z.string().regex(/^WCL-\d{3,6}$/),
  to: z.enum(["technical_inspection", "supplier_review", "approved", "rejected", "resolution", "closed", "appealed"]),
  note: z.string().max(2000),
  expectedVersion: z.number().int().nonnegative(),
  resolution: z.enum(["replacement", "repair", "refund"]).optional(),
})

export async function moveClaim(input: unknown): Promise<Result> {
  try {
    const actor = await guard()
    const parsed = transitionSchema.safeParse(input)
    if (!parsed.success) return { ok: false, error: "Invalid request" }
    const { claimId, to, note, expectedVersion, resolution } = parsed.data
    return await withLock(`claim:${claimId}`, () => {
      const s = state()
      const idx = s.claims.findIndex((c) => c.id === claimId)
      if (idx < 0) return { ok: false, error: "Claim not found" } as Result
      const claim = s.claims[idx]
      const passport = s.passports.find((p) => p.id === claim.passportId)
      const access = authorize(actor, "claim.update", claimResource(claim, passport, allSuppliers()))
      if (!access.ok) {
        denyAndLog(actor, "claim.update", claimId, access.reason)
        return { ok: false, error: "Claim not found" } as Result
      }
      const next = transitionClaim(claim, to as ClaimStage, actor, { note, expectedVersion, resolution })
      s.claims[idx] = next
      audit(actor, `claim.${to}`, claimId, note.slice(0, 200))
      revalidatePath("/parts-network/claims")
      return { ok: true, message: `Moved to ${to.replace(/_/g, " ")}.` } as Result
    })
  } catch (e) {
    return fail(e)
  }
}

const evidenceKinds = ["original_invoice", "serial_number", "vin", "installation_mileage", "current_mileage", "fault_description", "dtc_codes", "technician_report", "photos", "videos"] as const

const submitSchema = z.object({
  passportId: z.string().regex(/^SWX-P-\d{6}$/),
  claimedAmount: z.number().positive().max(100_000),
  evidence: z.array(z.object({ kind: z.enum(evidenceKinds), value: z.string().trim().min(1).max(1000) })).max(20),
})

export async function submitClaim(input: unknown): Promise<Result & { claimId?: string; duplicates?: string[] }> {
  try {
    const actor = await guard()
    const parsed = submitSchema.safeParse(input)
    if (!parsed.success) return { ok: false, error: "Please check the form fields." }
    const { passportId, claimedAmount, evidence } = parsed.data
    return await withLock(`passport:${passportId}`, () => {
      const s = state()
      const passport = s.passports.find((p) => p.id === passportId)
      if (!passport || !authorize(actor, "claim.create", passportResource(passport)).ok) {
        if (passport) denyAndLog(actor, "claim.create", passportId, "org")
        return { ok: false, error: "Part not found" }
      }
      const cert = passport.certificates[0]
      if (!cert) return { ok: false, error: "This part has no warranty certificate." }
      const curKm = Number(evidence.find((e) => e.kind === "current_mileage")?.value) || null
      const elig = checkEligibility(cert, new Date().toISOString(), curKm)
      const serial = evidence.find((e) => e.kind === "serial_number")?.value ?? passport.serialOrBatch?.value ?? null
      const dups = findDuplicateClaims({ passportId, serial, faultDescription: "" }, s.claims, new Map(s.passports.map((p) => [p.id, p])))
      if (dups.some((d) => d.reason.startsWith("An open claim"))) {
        return { ok: false, error: `An open claim already exists for this part (${dups[0].claimId}).` }
      }
      const id = `WCL-${3100 + s.claims.length}`
      const at = new Date().toISOString()
      const claim: WarrantyClaim = {
        id, orgId: passport.ownerOrgId, passportId, certificateId: cert.id, stage: "submitted", resolution: null, claimedAmount, version: 1, appealCount: 0, createdAt: at,
        evidence: evidence.map((e) => ({ kind: e.kind as EvidenceKind, value: e.value, addedAt: at, addedBy: actor.name })),
        events: [{ at, actor: actor.name, actorRole: actor.role, action: "stage:submitted", note: elig.status === "eligible" ? "Submitted" : `Submitted — eligibility note: ${elig.message}`, fromStage: null, toStage: "submitted" }],
      }
      s.claims.unshift(claim)
      audit(actor, "claim.submitted", id, passportId)
      revalidatePath("/parts-network/claims")
      return { ok: true, claimId: id, duplicates: dups.map((d) => `${d.claimId}: ${d.reason}`), message: elig.status === "eligible" ? "Claim submitted." : `Claim submitted for human review. Note: ${elig.message}` }
    })
  } catch (e) {
    return fail(e)
  }
}

export async function decideApproval(id: string, decision: "approved" | "rejected"): Promise<Result> {
  try {
    const actor = await guard()
    return await withLock(`approval:${id}`, () => {
      const s = state()
      const a = s.pendingApprovals.find((x) => x.id === id)
      if (!a || a.status !== "pending") return { ok: false, error: "Approval not found or already decided" } as Result
      const check = authorize(actor, a.action as "supplier.approve" | "payout.approve", null)
      if (!check.ok) {
        denyAndLog(actor, a.action as "supplier.approve", id, check.reason)
        return { ok: false, error: check.reason === "mfa" ? "Multi-factor verification required." : "Only SWURX administrators can approve this." } as Result
      }
      if (a.requestedBy === actor.name) return { ok: false, error: "You cannot approve your own request." } as Result
      a.status = decision
      a.decidedBy = actor.name
      audit(actor, `approval.${decision}`, id, a.detail)
      revalidatePath("/parts-network/security")
      return { ok: true } as Result
    })
  } catch (e) {
    return fail(e)
  }
}
