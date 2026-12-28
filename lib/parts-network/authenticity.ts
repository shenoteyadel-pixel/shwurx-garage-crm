import type { AuthenticityStatus, PartPassport, Supplier } from "./types"

export const AUTHENTICITY_LABELS: Record<AuthenticityStatus, string> = {
  independently_verified: "Independently verified",
  supplier_declared: "Supplier-declared",
  unverified: "Unverified",
  flagged_for_investigation: "Flagged for investigation",
}

export type CheckResult = "pass" | "fail" | "not_available" | "warning"

export interface AuthenticityCheck {
  id: "manufacturer" | "serial_format" | "duplicate_serial" | "duplicate_qr" | "packaging" | "invoice" | "supplier_authorization" | "pricing" | "recall"
  label: string
  result: CheckResult
  detail: string
  /** AI-only signals can raise a flag for review but never prove anything. */
  aiOnly: boolean
}

export interface AuthenticityInput {
  passport: PartPassport
  supplier: Supplier
  allPassports: PartPassport[]
  manufacturerCheck: { available: boolean; match: boolean | null; source: string }
  packagingAi: { score: number | null; notes: string } | null
  invoiceCheck: { matchesPO: boolean; hashSeenBefore: boolean } | null
  marketMedianPrice: number | null
}

/**
 * Classification rules:
 * - independently_verified: a manufacturer/authorised source confirmed the serial.
 * - flagged_for_investigation: any hard (non-AI) failure, or an AI warning combined with another signal.
 * - supplier_declared: supplier documents exist but nothing was independently confirmed.
 * - unverified: nothing to go on.
 * A part is NEVER labelled counterfeit by this system — that is a human/legal finding.
 */
export function assessAuthenticity(input: AuthenticityInput): { status: AuthenticityStatus; checks: AuthenticityCheck[] } {
  const { passport, supplier } = input
  const checks: AuthenticityCheck[] = []
  const serial = passport.serialOrBatch?.value.toUpperCase().replace(/\s/g, "") ?? null

  checks.push({
    id: "manufacturer",
    label: "Manufacturer verification",
    result: !input.manufacturerCheck.available ? "not_available" : input.manufacturerCheck.match ? "pass" : "fail",
    detail: !input.manufacturerCheck.available ? "No manufacturer verification integration for this brand yet." : `${input.manufacturerCheck.source}: ${input.manufacturerCheck.match ? "serial confirmed" : "serial NOT recognised"}`,
    aiOnly: false,
  })

  checks.push({
    id: "serial_format",
    label: "Serial / batch number present",
    result: serial ? (serial.length >= 6 ? "pass" : "warning") : "fail",
    detail: serial ? `Recorded ${passport.serialOrBatch!.source.kind === "manufacturer_verified" ? "and verified" : "as declared"}.` : "No serial or batch number recorded.",
    aiOnly: false,
  })

  const dupSerial = serial ? input.allPassports.filter((p) => p.id !== passport.id && p.serialOrBatch?.value.toUpperCase().replace(/\s/g, "") === serial) : []
  checks.push({
    id: "duplicate_serial",
    label: "Duplicate serial detection",
    result: dupSerial.length ? "fail" : serial ? "pass" : "not_available",
    detail: dupSerial.length ? `Same serial appears on ${dupSerial.map((p) => p.id).join(", ")}.` : "Serial is unique in the network.",
    aiOnly: false,
  })

  const dupQr = input.allPassports.filter((p) => p.id !== passport.id && p.publicToken === passport.publicToken)
  checks.push({ id: "duplicate_qr", label: "Duplicate QR detection", result: dupQr.length ? "fail" : "pass", detail: dupQr.length ? "QR token reused on another passport." : "QR token is unique.", aiOnly: false })

  const brandAuth = supplier.authorizedBrands.find((b) => b.brand.toLowerCase() === passport.manufacturer.value.toLowerCase())
  checks.push({
    id: "supplier_authorization",
    label: "Supplier authorisation document",
    result: passport.quality !== "genuine" ? "not_available" : brandAuth?.documentVerified ? "pass" : brandAuth ? "warning" : "fail",
    detail: passport.quality !== "genuine" ? "Not required for non-genuine parts." : brandAuth?.documentVerified ? `Authorised ${brandAuth.brand} distributor (document verified).` : brandAuth ? "Authorisation claimed but document not yet verified." : `Supplier has no ${passport.manufacturer.value} authorisation on file.`,
    aiOnly: false,
  })

  if (input.invoiceCheck) {
    const bad = !input.invoiceCheck.matchesPO || input.invoiceCheck.hashSeenBefore
    checks.push({ id: "invoice", label: "Invoice authenticity", result: bad ? "fail" : "pass", detail: input.invoiceCheck.hashSeenBefore ? "Identical invoice file was used on another transaction." : input.invoiceCheck.matchesPO ? "Invoice matches purchase order." : "Invoice does not match the purchase order.", aiOnly: false })
  } else checks.push({ id: "invoice", label: "Invoice authenticity", result: "not_available", detail: "No invoice uploaded.", aiOnly: false })

  if (input.marketMedianPrice && passport.quality === "genuine") {
    const ratio = passport.purchasePrice / input.marketMedianPrice
    checks.push({ id: "pricing", label: "Pricing check", result: ratio < 0.55 ? "warning" : "pass", detail: ratio < 0.55 ? `Paid ${Math.round(ratio * 100)}% of market median — unusually low for genuine.` : "Price within normal range.", aiOnly: false })
  }

  if (input.packagingAi && input.packagingAi.score != null) {
    checks.push({ id: "packaging", label: "Packaging photo analysis (AI)", result: input.packagingAi.score < 0.5 ? "warning" : "pass", detail: `${input.packagingAi.notes} (AI similarity ${Math.round(input.packagingAi.score * 100)}%, not proof)`, aiOnly: true })
  }

  checks.push({ id: "recall", label: "Recall check", result: passport.recall ? "warning" : "pass", detail: passport.recall ? `${passport.recall.id} (${passport.recall.source})` : "No recall found in connected sources.", aiOnly: false })

  const hardFail = checks.some((c) => c.result === "fail" && !c.aiOnly && c.id !== "serial_format")
  const warnings = checks.filter((c) => c.result === "warning" && c.id !== "recall")
  const aiWarning = warnings.some((c) => c.aiOnly)
  const nonAiWarning = warnings.some((c) => !c.aiOnly)

  let status: AuthenticityStatus
  if (hardFail || (aiWarning && nonAiWarning)) status = "flagged_for_investigation"
  else if (checks.find((c) => c.id === "manufacturer")?.result === "pass") status = "independently_verified"
  else if (passport.serialOrBatch || passport.quality !== "genuine") status = "supplier_declared"
  else status = "unverified"

  return { status, checks }
}
