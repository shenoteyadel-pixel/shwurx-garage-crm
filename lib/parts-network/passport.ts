import type { PartPassport, Provenance, SourceKind } from "./types"
import { checkEligibility } from "./warranty"
import { WARRANTY_TYPE_LABELS } from "./warranty"
import { maskVin } from "./security"

export const SOURCE_LABELS: Record<SourceKind, string> = {
  manufacturer_verified: "Verified by manufacturer",
  licensed_catalog: "Licensed catalog",
  supplier_declared: "Supplier declaration",
  swurx_inspection: "SWURX inspection",
  crm_record: "SWURX job record",
  ai_estimate: "AI estimate — not verified",
  demo: "Demonstration data",
}

export function isVerifiedSource(s: Provenance) {
  return s.kind === "manufacturer_verified" || s.kind === "licensed_catalog" || s.kind === "swurx_inspection"
}

export interface PublicPassport {
  swurxPartId: string
  description: string
  oemNumber: { value: string; source: string; verified: boolean }
  manufacturer: { value: string; source: string; verified: boolean }
  serialOrBatch: { value: string; source: string; verified: boolean } | null
  countryOfOrigin: { value: string; source: string } | null
  condition: string
  authenticity: string
  installedAt: string | null
  vehicle: string
  warranties: { type: string; issuer: string; start: string; expiry: string | null; maxKm: number | null; status: string; message: string; exclusions: string[]; conditions: string[] }[]
  recall: { id: string; summary: string; source: string } | null
}

/**
 * Public QR view. Deliberately excludes: purchase price, supplier identity and
 * pricing, invoice IDs, customer identity, job card, workshop internals and
 * full VIN. Country of origin is shown only when verified.
 */
export function toPublicPassport(p: PartPassport, now = new Date().toISOString()): PublicPassport {
  const sv = (s: { value: string; source: Provenance }) => ({ value: s.value, source: SOURCE_LABELS[s.source.kind], verified: isVerifiedSource(s.source) })
  return {
    swurxPartId: p.id,
    description: p.description,
    oemNumber: sv(p.oemNumber),
    manufacturer: sv(p.manufacturer),
    serialOrBatch: p.serialOrBatch ? sv(p.serialOrBatch) : null,
    countryOfOrigin: p.countryOfOrigin && isVerifiedSource(p.countryOfOrigin.source) ? { value: p.countryOfOrigin.value, source: SOURCE_LABELS[p.countryOfOrigin.source.kind] } : null,
    condition: p.condition,
    authenticity: p.authenticity,
    installedAt: p.installedAt,
    vehicle: maskVin(p.vin),
    warranties: p.certificates.map((c) => {
      const e = checkEligibility(c, now, null)
      return {
        type: WARRANTY_TYPE_LABELS[c.type],
        issuer: c.issuer,
        start: c.startDate,
        expiry: c.expiryDate,
        maxKm: c.maxMileageKm,
        status: e.status === "needs_mileage" ? "active_mileage_limited" : e.status,
        message: e.status === "needs_mileage" ? "Active by date. Mileage limit is checked at claim time." : e.message,
        exclusions: c.exclusions,
        conditions: c.conditions,
      }
    }),
    recall: p.recall ? { id: p.recall.id, summary: p.recall.summary, source: p.recall.source } : null,
  }
}
