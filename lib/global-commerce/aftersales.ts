export type CaseKind = "return" | "replacement" | "dispute"
export type CaseStatus = "open" | "awaiting_evidence" | "under_review" | "approved" | "rejected" | "resolved" | "escalated" | "closed"
export type CaseReason = "wrong_part" | "not_fitting" | "damaged" | "defective" | "not_delivered" | "not_as_described" | "warranty_failure" | "billing"

const FLOW: Record<CaseStatus, CaseStatus[]> = {
  open: ["awaiting_evidence", "under_review", "rejected"],
  awaiting_evidence: ["under_review", "closed"],
  under_review: ["approved", "rejected", "escalated", "awaiting_evidence"],
  escalated: ["approved", "rejected"],
  approved: ["resolved"],
  rejected: ["escalated", "closed"],
  resolved: ["closed"],
  closed: [],
}

/** Only these roles may decide a case. Buyers and suppliers can add evidence but never approve their own case. */
const DECIDES: CaseStatus[] = ["approved", "rejected", "resolved"]

export class CaseError extends Error {}

export interface CaseOpenInput {
  kind: CaseKind
  reason: CaseReason
  deliveredAt: string | null
  /** Active warranty certificate expiry for the part, if any. */
  warrantyExpiresAt: string | null
  returnWindowDays: number
  alreadyOpen: boolean
}

/** Checks a new return, replacement or dispute against the windows and duplicate rule. */
export function canOpenCase(i: CaseOpenInput, now = new Date()): { ok: true } | { ok: false; reason: string } {
  if (i.alreadyOpen) return { ok: false, reason: "There is already an open case for this part." }
  if (i.kind === "dispute" || i.reason === "not_delivered" || i.reason === "billing") return { ok: true }
  if (!i.deliveredAt) return { ok: false, reason: "The part hasn't been delivered yet." }
  if (i.reason === "warranty_failure") {
    if (!i.warrantyExpiresAt || new Date(i.warrantyExpiresAt) < now) return { ok: false, reason: "This part has no active warranty." }
    return { ok: true }
  }
  const windowEnd = new Date(new Date(i.deliveredAt).getTime() + i.returnWindowDays * 86_400_000)
  if (now > windowEnd) {
    if (i.warrantyExpiresAt && new Date(i.warrantyExpiresAt) >= now && (i.reason === "defective" || i.reason === "not_fitting")) return { ok: true }
    return { ok: false, reason: `The ${i.returnWindowDays}-day return window has closed.` }
  }
  return { ok: true }
}

export function moveCase(from: CaseStatus, to: CaseStatus, actor: { isStaff: boolean; isParty: boolean }): void {
  if (!FLOW[from].includes(to)) throw new CaseError(`A case can't go from ${from} to ${to}.`)
  if (DECIDES.includes(to) && !actor.isStaff) throw new CaseError("Only SWURX staff can decide a case.")
  if (!actor.isStaff && !actor.isParty) throw new CaseError("You're not part of this case.")
  if (!actor.isStaff && to === "escalated" && from !== "rejected") throw new CaseError("You can escalate only after a decision.")
}

/** Refunds can't exceed what was paid for the line, minus anything already refunded. */
export function maxRefundMinor(paidMinor: number, refundedMinor: number): number {
  return Math.max(0, paidMinor - refundedMinor)
}
