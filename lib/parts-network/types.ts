/**
 * SWURX Parts Network domain model. Every piece of part data carries its
 * provenance so the UI can always separate manufacturer-verified facts from
 * supplier declarations and AI estimates.
 */

export type Confidence = "high" | "medium" | "low" | "none"

/** Where a fact came from. `ai_estimate` is never treated as proof. */
export type SourceKind =
  | "manufacturer_verified"
  | "licensed_catalog"
  | "supplier_declared"
  | "swurx_inspection"
  | "crm_record"
  | "ai_estimate"
  | "demo"

export interface Provenance {
  kind: SourceKind
  /** Human-readable source, e.g. "Bosch authenticity API" or "Supplier invoice INV-881". */
  label: string
  confidence: Confidence
  checkedAt: string | null
}

export interface Sourced<T> {
  value: T
  source: Provenance
}

export type OrgType = "workshop" | "supplier" | "customer" | "swurx"

export interface Organization {
  id: string
  name: string
  type: OrgType
  verified: boolean
}

/** Organization-scoped roles. Permissions are always evaluated against an org. */
export type NetworkRole =
  | "swurx_admin"
  | "workshop_owner"
  | "service_advisor"
  | "parts_manager"
  | "finance"
  | "technician"
  | "supplier_admin"
  | "supplier_staff"
  | "customer"

export interface NetworkActor {
  userId: string
  name: string
  orgId: string
  role: NetworkRole
  mfaVerified: boolean
}

export type PartQuality = "genuine" | "oem_supplier" | "aftermarket" | "used"

export type AuthenticityStatus = "independently_verified" | "supplier_declared" | "unverified" | "flagged_for_investigation"

export interface Supplier {
  id: string
  orgId: string
  name: string
  tradeLicence: { number: string; status: "verified" | "pending" | "rejected" | "expired"; expiresAt: string }
  authorizedBrands: { brand: string; documentVerified: boolean }[]
  /** Historical performance counters used by the scoring engine. */
  stats: SupplierStats
}

export interface SupplierStats {
  ordersDelivered: number
  ordersOnTime: number
  partsSupplied: number
  incorrectParts: number
  warrantyClaims: number
  warrantyClaimsHonoured: number
  qualityInspections: number
  qualityInspectionsPassed: number
  authenticityFlags: number
  ratingsCount: number
  ratingAvg: number
  avgResponseMinutes: number
}

export interface Quotation {
  id: string
  requestId: string
  supplierId: string
  partNumber: string
  brand: string
  quality: PartQuality
  price: number
  currency: "AED"
  leadTimeDays: number
  warrantyMonths: number
  createdAt: string
  /** Confidential: never leaves the buying org or SWURX staff. */
  confidential: true
}

export interface PartsRequest {
  id: string
  orgId: string
  jobCardId: string
  vin: string
  description: string
  oemNumber: string | null
  createdAt: string
}

export type WarrantyType =
  | "manufacturer"
  | "supplier"
  | "swurx_installation"
  | "extended"
  | "used_parts"

export interface WarrantyPolicy {
  id: string
  type: WarrantyType
  issuer: string
  supplierId: string | null
  /** Apply to a specific part number, a brand, or all parts from the supplier. */
  appliesTo: { partNumber?: string; brand?: string; quality?: PartQuality }
  months: number | null
  mileageKm: number | null
  /** Starts at installation or at delivery. */
  startsOn: "installation" | "delivery"
  exclusions: string[]
  conditions: string[]
  /** Manufacturer warranties need documentary evidence before they may be shown. */
  documentation: { reference: string; verified: boolean } | null
  active: boolean
}

export interface WarrantyCertificate {
  id: string
  passportId: string
  policyId: string
  type: WarrantyType
  issuer: string
  startDate: string
  expiryDate: string | null
  startMileageKm: number | null
  maxMileageKm: number | null
  exclusions: string[]
  conditions: string[]
  issuedAt: string
  signature: string
}

export interface OwnershipEvent {
  at: string
  type: "purchased" | "delivered" | "inspected" | "installed" | "warranty_issued" | "claim_opened" | "claim_closed" | "transferred" | "removed"
  actorOrgId: string
  note: string
}

export interface PartPassport {
  id: string
  /** Opaque public token embedded in the QR code. Not guessable from the ID. */
  publicToken: string
  ownerOrgId: string
  customerId: string
  jobCardId: string
  description: string
  oemNumber: Sourced<string>
  manufacturer: Sourced<string>
  serialOrBatch: Sourced<string> | null
  countryOfOrigin: Sourced<string> | null
  supplierId: string
  condition: "new" | "used" | "reconditioned"
  quality: PartQuality
  purchaseInvoiceId: string
  purchasePrice: number
  installedAt: string | null
  vin: string
  installMileageKm: number | null
  workshop: string
  photos: string[]
  authenticity: AuthenticityStatus
  certificates: WarrantyCertificate[]
  history: OwnershipEvent[]
  recall: { id: string; source: string; summary: string } | null
}

export type ClaimStage =
  | "submitted"
  | "technical_inspection"
  | "supplier_review"
  | "approved"
  | "rejected"
  | "resolution"
  | "closed"
  | "appealed"

export type ClaimResolution = "replacement" | "repair" | "refund"

export type EvidenceKind =
  | "original_invoice"
  | "serial_number"
  | "vin"
  | "installation_mileage"
  | "current_mileage"
  | "fault_description"
  | "dtc_codes"
  | "technician_report"
  | "photos"
  | "videos"

export interface ClaimEvidence {
  kind: EvidenceKind
  value: string
  addedAt: string
  addedBy: string
}

export interface ClaimEvent {
  at: string
  actor: string
  actorRole: NetworkRole | "system" | "ai"
  action: string
  note: string
  fromStage: ClaimStage | null
  toStage: ClaimStage | null
}

export interface WarrantyClaim {
  id: string
  orgId: string
  passportId: string
  certificateId: string
  stage: ClaimStage
  resolution: ClaimResolution | null
  claimedAmount: number
  evidence: ClaimEvidence[]
  events: ClaimEvent[]
  appealCount: number
  version: number
  createdAt: string
}

export interface MarketplaceTransaction {
  id: string
  orgId: string
  supplierId: string
  jobCardId: string
  partNumber: string
  amount: number
  cost: number
  commission: number
  invoiceNumber: string
  invoiceHash: string
  status: "pending" | "paid" | "settled" | "refunded" | "disputed"
  delivered: "correct" | "incorrect" | "pending"
  createdAt: string
}
