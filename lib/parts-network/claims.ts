import type { ClaimEvidence, ClaimStage, EvidenceKind, NetworkActor, NetworkRole, PartPassport, WarrantyClaim } from "./types"

export const CLAIM_STAGE_LABELS: Record<ClaimStage, string> = {
  submitted: "Submitted",
  technical_inspection: "Technical inspection",
  supplier_review: "Supplier review",
  approved: "Approved",
  rejected: "Rejected",
  resolution: "Replacement / repair / refund",
  closed: "Closed",
  appealed: "Under appeal",
}

export const CLAIM_FLOW: ClaimStage[] = ["submitted", "technical_inspection", "supplier_review", "approved", "resolution", "closed"]

export const REQUIRED_EVIDENCE: { kind: EvidenceKind; label: string; required: boolean }[] = [
  { kind: "original_invoice", label: "Original invoice", required: true },
  { kind: "serial_number", label: "Part serial number", required: true },
  { kind: "vin", label: "Vehicle VIN", required: true },
  { kind: "installation_mileage", label: "Installation mileage", required: true },
  { kind: "current_mileage", label: "Current mileage", required: true },
  { kind: "fault_description", label: "Fault description", required: true },
  { kind: "dtc_codes", label: "Diagnostic trouble codes", required: false },
  { kind: "technician_report", label: "Technician report", required: true },
  { kind: "photos", label: "Photos", required: true },
  { kind: "videos", label: "Videos", required: false },
]

/**
 * Allowed transitions and which roles may perform them. Decisions
 * (approve/reject) are human-only: "ai" and "system" never appear here.
 */
const TRANSITIONS: { from: ClaimStage; to: ClaimStage; roles: NetworkRole[] }[] = [
  { from: "submitted", to: "technical_inspection", roles: ["swurx_admin", "workshop_owner", "service_advisor", "parts_manager"] },
  { from: "technical_inspection", to: "supplier_review", roles: ["swurx_admin", "workshop_owner", "parts_manager", "technician"] },
  { from: "supplier_review", to: "approved", roles: ["supplier_admin", "swurx_admin"] },
  { from: "supplier_review", to: "rejected", roles: ["supplier_admin", "swurx_admin"] },
  { from: "approved", to: "resolution", roles: ["swurx_admin", "workshop_owner", "parts_manager", "supplier_admin"] },
  { from: "resolution", to: "closed", roles: ["swurx_admin", "workshop_owner", "finance"] },
  { from: "rejected", to: "closed", roles: ["swurx_admin", "workshop_owner"] },
  { from: "rejected", to: "appealed", roles: ["workshop_owner", "service_advisor", "customer"] },
  { from: "appealed", to: "approved", roles: ["swurx_admin"] },
  { from: "appealed", to: "rejected", roles: ["swurx_admin"] },
]

export const MAX_APPEALS = 1

export class ClaimError extends Error {
  constructor(public code: "forbidden" | "invalid_transition" | "missing_evidence" | "conflict" | "reason_required" | "appeal_limit" | "mfa_required", message: string) {
    super(message)
  }
}

export function allowedNextStages(stage: ClaimStage, role: NetworkRole): ClaimStage[] {
  return TRANSITIONS.filter((t) => t.from === stage && t.roles.includes(role)).map((t) => t.to)
}

export function missingEvidence(evidence: ClaimEvidence[]): { kind: EvidenceKind; label: string; required: boolean }[] {
  const have = new Set(evidence.filter((e) => e.value.trim()).map((e) => e.kind))
  return REQUIRED_EVIDENCE.filter((r) => !have.has(r.kind))
}

/**
 * Apply a stage transition. Enforces role, required reason, evidence
 * completeness before inspection hand-off, MFA for decisions, appeal limit,
 * and optimistic concurrency (expectedVersion must match).
 */
export function transitionClaim(
  claim: WarrantyClaim,
  to: ClaimStage,
  actor: NetworkActor,
  opts: { note: string; expectedVersion: number; resolution?: "replacement" | "repair" | "refund"; at?: string },
): WarrantyClaim {
  if (opts.expectedVersion !== claim.version) throw new ClaimError("conflict", "This claim was updated by someone else. Reload and try again.")
  const rule = TRANSITIONS.find((t) => t.from === claim.stage && t.to === to)
  if (!rule) throw new ClaimError("invalid_transition", `Cannot move from ${claim.stage} to ${to}.`)
  if (!rule.roles.includes(actor.role)) throw new ClaimError("forbidden", "Your role cannot perform this step.")
  const isDecision = to === "approved" || to === "rejected"
  if (isDecision && !actor.mfaVerified) throw new ClaimError("mfa_required", "Multi-factor verification is required for claim decisions.")
  if ((isDecision || to === "appealed") && opts.note.trim().length < 10) throw new ClaimError("reason_required", "A written reason (10+ characters) is required.")
  if (to === "supplier_review") {
    const missing = missingEvidence(claim.evidence).filter((m) => m.required)
    if (missing.length) throw new ClaimError("missing_evidence", `Missing: ${missing.map((m) => m.label).join(", ")}`)
  }
  if (to === "appealed" && claim.appealCount >= MAX_APPEALS) throw new ClaimError("appeal_limit", "The appeal limit for this claim has been reached.")
  if (to === "resolution" && !opts.resolution) throw new ClaimError("reason_required", "Choose replacement, repair or refund.")

  const at = opts.at ?? new Date().toISOString()
  return {
    ...claim,
    stage: to,
    resolution: to === "resolution" ? opts.resolution! : claim.resolution,
    appealCount: to === "appealed" ? claim.appealCount + 1 : claim.appealCount,
    version: claim.version + 1,
    events: [...claim.events, { at, actor: actor.name, actorRole: actor.role, action: `stage:${to}`, note: opts.note.trim(), fromStage: claim.stage, toStage: to }],
  }
}

export interface DuplicateMatch {
  claimId: string
  reason: string
}

/** Same passport with an open claim, or same serial number claimed via another passport. */
export function findDuplicateClaims(
  candidate: { passportId: string; serial: string | null; faultDescription: string },
  claims: WarrantyClaim[],
  passports: Map<string, PartPassport>,
): DuplicateMatch[] {
  const out: DuplicateMatch[] = []
  const serial = candidate.serial?.replace(/\s/g, "").toUpperCase() || null
  for (const c of claims) {
    const open = c.stage !== "closed"
    if (c.passportId === candidate.passportId && open) {
      out.push({ claimId: c.id, reason: "An open claim already exists for this part." })
      continue
    }
    const p = passports.get(c.passportId)
    const cSerial = p?.serialOrBatch?.value.replace(/\s/g, "").toUpperCase()
    if (serial && cSerial === serial && c.passportId !== candidate.passportId) {
      out.push({ claimId: c.id, reason: `Serial ${serial} was already claimed on a different passport — possible cloned serial.` })
    }
  }
  return out
}

export interface ClaimTriage {
  missing: string[]
  duplicates: DuplicateMatch[]
  observations: string[]
  nextSteps: string[]
  /** Triage is advisory. It never sets a stage or a decision. */
  advisoryOnly: true
}

export function triageClaim(claim: WarrantyClaim, passport: PartPassport, allClaims: WarrantyClaim[], passports: Map<string, PartPassport>): ClaimTriage {
  const val = (k: EvidenceKind) => claim.evidence.find((e) => e.kind === k)?.value.trim() ?? ""
  const missing = missingEvidence(claim.evidence).filter((m) => m.required).map((m) => m.label)
  const observations: string[] = []
  const nextSteps: string[] = []

  const vin = val("vin")
  if (vin && vin.toUpperCase() !== passport.vin.toUpperCase()) observations.push("VIN on the claim does not match the VIN recorded at installation.")
  const serial = val("serial_number")
  if (serial && passport.serialOrBatch && serial.toUpperCase() !== passport.serialOrBatch.value.toUpperCase()) observations.push("Serial number on the claim does not match the passport.")
  const instKm = Number(val("installation_mileage"))
  const curKm = Number(val("current_mileage"))
  if (instKm && passport.installMileageKm && Math.abs(instKm - passport.installMileageKm) > 500) observations.push("Stated installation mileage differs from the job card by more than 500 km.")
  if (instKm && curKm && curKm < instKm) observations.push("Current mileage is lower than installation mileage — odometer needs verification.")
  const dtc = val("dtc_codes")
  if (dtc) nextSteps.push(`Re-read and record live data for DTC ${dtc.split(/[\s,]+/).slice(0, 3).join(", ")} before teardown.`)
  if (passport.authenticity === "flagged_for_investigation" || passport.authenticity === "unverified") nextSteps.push("Run authenticity verification on the removed part before supplier review.")
  if (passport.recall) nextSteps.push(`Check recall ${passport.recall.id} — the fault may be covered by the manufacturer campaign.`)
  if (missing.length) nextSteps.push(`Request missing evidence: ${missing.join(", ")}.`)
  nextSteps.push("Photograph the part label, packaging and failure point before removal.")
  nextSteps.push("Keep the removed part quarantined until the supplier review is complete.")

  return { missing, duplicates: findDuplicateClaims({ passportId: passport.id, serial: serial || passport.serialOrBatch?.value || null, faultDescription: val("fault_description") }, allClaims.filter((c) => c.id !== claim.id), passports), observations, nextSteps, advisoryOnly: true }
}
