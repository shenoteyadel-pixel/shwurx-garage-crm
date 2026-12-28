/**
 * Fitment evidence levels, strongest first. CarsXE decodes a VIN into make,
 * model, year and engine; it does not confirm that a part number fits. Only a
 * licensed parts catalogue (none connected yet) or a SWURX physical inspection
 * can mark a part as "verified".
 */
export type FitmentLevel = "verified_catalog" | "verified_inspection" | "vin_decoded_supplier_declared" | "supplier_declared" | "unverified" | "mismatch"

export interface VinDecode {
  provider: "carsxe"
  vin: string
  make: string | null
  model: string | null
  year: number | null
  engine: string | null
  fetchedAt: string
}

export interface FitmentEvidence {
  vinDecode: VinDecode | null
  /** Result from a licensed catalogue lookup of the OEM number against the VIN. null = no catalogue connected. */
  catalog: { provider: string; fits: boolean; checkedAt: string } | null
  inspection: { by: string; fits: boolean; at: string } | null
  supplierDeclaresFit: boolean
  /** Vehicle the buyer typed in, for comparing with the VIN decode. */
  declaredVehicle: { make: string; model: string; year: number | null } | null
}

const VIN_RE = /^[A-HJ-NPR-Z0-9]{17}$/
const OEM_RE = /^[A-Z0-9][A-Z0-9 .\-/]{2,39}$/

export function normaliseVin(v: string): string | null {
  const s = v.trim().toUpperCase()
  return VIN_RE.test(s) ? s : null
}

export function normaliseOem(v: string): string | null {
  const s = v.trim().toUpperCase().replace(/\s+/g, " ")
  return OEM_RE.test(s) ? s : null
}

const same = (a: string | null | undefined, b: string | null | undefined) =>
  !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase()

export interface FitmentResult {
  level: FitmentLevel
  verified: boolean
  reasons: string[]
}

export function assessFitment(e: FitmentEvidence): FitmentResult {
  const reasons: string[] = []
  if (e.catalog && !e.catalog.fits) return { level: "mismatch", verified: false, reasons: [`${e.catalog.provider} says this part does not fit.`] }
  if (e.inspection && !e.inspection.fits) return { level: "mismatch", verified: false, reasons: ["SWURX inspection found the part does not fit."] }
  if (e.vinDecode && e.declaredVehicle) {
    if (e.vinDecode.make && !same(e.vinDecode.make, e.declaredVehicle.make)) {
      return { level: "mismatch", verified: false, reasons: [`VIN decodes to ${e.vinDecode.make}, but the request says ${e.declaredVehicle.make}.`] }
    }
    if (e.vinDecode.year && e.declaredVehicle.year && e.vinDecode.year !== e.declaredVehicle.year) {
      reasons.push(`VIN decodes to ${e.vinDecode.year}, the request says ${e.declaredVehicle.year}.`)
    }
  }
  if (e.catalog?.fits) return { level: "verified_catalog", verified: true, reasons: [...reasons, `Confirmed by ${e.catalog.provider}.`] }
  if (e.inspection?.fits) return { level: "verified_inspection", verified: true, reasons: [...reasons, "Confirmed by SWURX inspection."] }
  if (e.vinDecode && e.supplierDeclaresFit) return { level: "vin_decoded_supplier_declared", verified: false, reasons: [...reasons, "VIN decoded by CarsXE; fit is the supplier's statement."] }
  if (e.supplierDeclaresFit) return { level: "supplier_declared", verified: false, reasons: [...reasons, "Fit is the supplier's statement only."] }
  return { level: "unverified", verified: false, reasons: [...reasons, "No fitment evidence yet."] }
}
