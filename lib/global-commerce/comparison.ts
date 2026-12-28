import { createHash } from "node:crypto"
import type { FitmentLevel } from "./fitment"
import type { PricedQuote } from "./pricing"

export interface ComparableQuote {
  quoteId: string
  lineId: string
  supplierId: string
  supplierVerified: boolean
  quality: "genuine" | "oem_supplier" | "aftermarket" | "used"
  warrantyMonths: number
  leadTimeDays: number
  fitment: FitmentLevel
  priced: PricedQuote
  /** Bumped every time the supplier edits the quote. */
  version: number
}

const FITMENT_RANK: Record<FitmentLevel, number> = {
  verified_catalog: 5, verified_inspection: 5, vin_decoded_supplier_declared: 3, supplier_declared: 2, unverified: 1, mismatch: 0,
}

export interface ComparisonRow extends ComparableQuote {
  eligible: boolean
  blockers: string[]
  cheapest: boolean
  fastest: boolean
}

/**
 * Lists every quote for one part line side by side. A quote is ineligible when
 * the supplier isn't verified, fitment is a mismatch, or its price is only an
 * estimate (unconfirmed tax). Ordering: eligible first, best fitment, then total.
 */
export function compareLine(quotes: ComparableQuote[]): ComparisonRow[] {
  const rows = quotes.map((q) => {
    const blockers: string[] = []
    if (!q.supplierVerified) blockers.push("Supplier isn't verified.")
    if (q.fitment === "mismatch") blockers.push("Part doesn't fit this vehicle.")
    if (!q.priced.final) blockers.push("Tax for this market isn't confirmed yet, so the price is an estimate.")
    return { ...q, eligible: blockers.length === 0, blockers, cheapest: false, fastest: false }
  })
  const eligible = rows.filter((r) => r.eligible)
  if (eligible.length) {
    const minTotal = Math.min(...eligible.map((r) => r.priced.totalMinor))
    const minLead = Math.min(...eligible.map((r) => r.leadTimeDays))
    for (const r of eligible) { r.cheapest = r.priced.totalMinor === minTotal; r.fastest = r.leadTimeDays === minLead }
  }
  return rows.sort((a, b) =>
    Number(b.eligible) - Number(a.eligible) ||
    FITMENT_RANK[b.fitment] - FITMENT_RANK[a.fitment] ||
    a.priced.totalMinor - b.priced.totalMinor ||
    a.leadTimeDays - b.leadTimeDays)
}

/** Fingerprint of exactly what the customer saw. Any later change to the quote breaks the approval. */
export function approvalFingerprint(q: ComparableQuote): string {
  const p = q.priced
  return createHash("sha256").update(JSON.stringify([
    q.quoteId, q.lineId, q.version, q.supplierId, q.quality, q.warrantyMonths, q.leadTimeDays, q.fitment,
    p.currency, p.goodsMinor, p.shippingMinor, p.totalMinor, p.shippingMethodId, p.taxes.map((t) => [t.ruleId, t.amountMinor]),
  ])).digest("hex")
}

export interface LineApproval {
  lineId: string
  quoteId: string
  fingerprint: string
  approvedBy: string
  approvedAt: string
}

export class ApprovalError extends Error {}

/** Customer approves one quote for one part line. */
export function approveLine(row: ComparisonRow, customerId: string, now = new Date()): LineApproval {
  if (!row.eligible) throw new ApprovalError(row.blockers[0] ?? "This quote can't be approved.")
  return { lineId: row.lineId, quoteId: row.quoteId, fingerprint: approvalFingerprint(row), approvedBy: customerId, approvedAt: now.toISOString() }
}

/**
 * An order may only be placed when every part line has a customer approval that
 * still matches the current quote exactly.
 */
export function orderReadiness(lineIds: string[], approvals: LineApproval[], current: ComparableQuote[]): { ready: boolean; missing: string[]; stale: string[] } {
  const missing: string[] = []
  const stale: string[] = []
  for (const lineId of lineIds) {
    const a = approvals.find((x) => x.lineId === lineId)
    if (!a) { missing.push(lineId); continue }
    const q = current.find((x) => x.quoteId === a.quoteId && x.lineId === lineId)
    if (!q || approvalFingerprint(q) !== a.fingerprint) stale.push(lineId)
  }
  return { ready: lineIds.length > 0 && !missing.length && !stale.length, missing, stale }
}
