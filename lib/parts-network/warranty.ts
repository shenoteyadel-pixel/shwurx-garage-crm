import type { PartPassport, WarrantyCertificate, WarrantyPolicy, WarrantyType } from "./types"

export const WARRANTY_TYPE_LABELS: Record<WarrantyType, string> = {
  manufacturer: "Manufacturer warranty",
  supplier: "Supplier warranty",
  swurx_installation: "SWURX installation warranty",
  extended: "Extended warranty",
  used_parts: "Used parts warranty",
}

export function addMonths(iso: string, months: number): string {
  const d = new Date(iso)
  const day = d.getUTCDate()
  d.setUTCDate(1)
  d.setUTCMonth(d.getUTCMonth() + months)
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()
  d.setUTCDate(Math.min(day, last))
  return d.toISOString()
}

/** Whether a policy may be shown/advertised at all. */
export function isAdvertisable(p: WarrantyPolicy): { ok: boolean; reason: string | null } {
  if (!p.active) return { ok: false, reason: "Policy inactive" }
  if (p.type === "manufacturer" && !p.documentation?.verified) {
    return { ok: false, reason: "Manufacturer warranty requires verified documentation before it may be offered" }
  }
  if (p.months == null && p.mileageKm == null) return { ok: false, reason: "Policy has neither a time nor a mileage limit" }
  return { ok: true, reason: null }
}

export function policyApplies(p: WarrantyPolicy, part: Pick<PartPassport, "supplierId" | "oemNumber" | "manufacturer" | "quality" | "condition">): boolean {
  if (p.supplierId && p.supplierId !== part.supplierId) return false
  if (p.appliesTo.partNumber && p.appliesTo.partNumber !== part.oemNumber.value) return false
  if (p.appliesTo.brand && p.appliesTo.brand.toLowerCase() !== part.manufacturer.value.toLowerCase()) return false
  if (p.appliesTo.quality && p.appliesTo.quality !== part.quality) return false
  if (p.type === "used_parts" && part.condition === "new") return false
  if (p.type !== "used_parts" && p.type !== "swurx_installation" && part.condition === "used") return false
  return true
}

export interface Signer {
  sign(payload: string): string
}

/**
 * Generate certificates for every applicable, advertisable policy at the
 * moment the part is installed (or delivered, per policy). Idempotent: a
 * policy already certified on the passport is skipped.
 */
export function generateCertificates(
  passport: PartPassport,
  policies: WarrantyPolicy[],
  event: { type: "installation" | "delivery"; at: string; mileageKm: number | null },
  signer: Signer,
): WarrantyCertificate[] {
  const existing = new Set(passport.certificates.map((c) => c.policyId))
  const out: WarrantyCertificate[] = []
  for (const p of policies) {
    if (existing.has(p.id)) continue
    if (p.startsOn !== event.type) continue
    if (!policyApplies(p, passport)) continue
    if (!isAdvertisable(p).ok) continue
    if (p.mileageKm != null && event.mileageKm == null) continue
    const expiryDate = p.months != null ? addMonths(event.at, p.months) : null
    const maxMileageKm = p.mileageKm != null && event.mileageKm != null ? event.mileageKm + p.mileageKm : null
    const id = `WC-${passport.id.slice(-6)}-${p.id}`
    const body = [id, passport.id, p.id, event.at, expiryDate ?? "", event.mileageKm ?? "", maxMileageKm ?? ""].join("|")
    out.push({
      id,
      passportId: passport.id,
      policyId: p.id,
      type: p.type,
      issuer: p.issuer,
      startDate: event.at,
      expiryDate,
      startMileageKm: event.mileageKm,
      maxMileageKm,
      exclusions: p.exclusions,
      conditions: p.conditions,
      issuedAt: event.at,
      signature: signer.sign(body),
    })
  }
  return out
}

export type EligibilityStatus = "eligible" | "expired_time" | "expired_mileage" | "not_started" | "needs_mileage"

export interface Eligibility {
  status: EligibilityStatus
  daysRemaining: number | null
  kmRemaining: number | null
  message: string
}

/** Time AND mileage limits both apply — whichever comes first ends cover. */
export function checkEligibility(cert: WarrantyCertificate, at: string, currentMileageKm: number | null): Eligibility {
  const now = Date.parse(at)
  if (now < Date.parse(cert.startDate)) return { status: "not_started", daysRemaining: null, kmRemaining: null, message: "Warranty has not started yet." }
  const daysRemaining = cert.expiryDate ? Math.floor((Date.parse(cert.expiryDate) - now) / 86_400_000) : null
  if (daysRemaining != null && daysRemaining < 0) {
    return { status: "expired_time", daysRemaining, kmRemaining: null, message: `Expired on ${cert.expiryDate!.slice(0, 10)}.` }
  }
  let kmRemaining: number | null = null
  if (cert.maxMileageKm != null) {
    if (currentMileageKm == null) return { status: "needs_mileage", daysRemaining, kmRemaining: null, message: "Current mileage is required to check this mileage-limited warranty." }
    if (cert.startMileageKm != null && currentMileageKm < cert.startMileageKm) {
      return { status: "needs_mileage", daysRemaining, kmRemaining: null, message: "Current mileage is lower than the installation mileage — odometer needs verification." }
    }
    kmRemaining = cert.maxMileageKm - currentMileageKm
    if (kmRemaining < 0) return { status: "expired_mileage", daysRemaining, kmRemaining, message: `Mileage limit of ${cert.maxMileageKm.toLocaleString()} km exceeded.` }
  }
  return {
    status: "eligible",
    daysRemaining,
    kmRemaining,
    message: [daysRemaining != null ? `${daysRemaining} days left` : null, kmRemaining != null ? `${kmRemaining.toLocaleString()} km left` : null].filter(Boolean).join(" · ") || "Covered.",
  }
}
