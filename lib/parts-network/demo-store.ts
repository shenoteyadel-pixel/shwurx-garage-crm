import type {
  MarketplaceTransaction,
  NetworkActor,
  Organization,
  PartPassport,
  PartsRequest,
  Provenance,
  Quotation,
  Supplier,
  WarrantyClaim,
  WarrantyPolicy,
} from "./types"
import { AuditChain, passportToken, signer } from "./security"
import { generateCertificates } from "./warranty"
import { DEFAULT_WEIGHTS, type ScoringWeights } from "./scoring"

/**
 * Isolated demonstration dataset. Lives only in server memory: nothing here
 * reads or writes the live CRM database. All names, VINs, serials and prices
 * are fictitious.
 */

const demo = (label: string, kind: Provenance["kind"] = "demo", confidence: Provenance["confidence"] = "medium"): Provenance => ({ kind, label, confidence, checkedAt: "2026-11-02T08:00:00.000Z" })

export const ORGS: Organization[] = [
  { id: "org-swurx", name: "SWURX Network Operations", type: "swurx", verified: true },
  { id: "org-ws-alquoz", name: "SWURX Al Quoz Workshop", type: "workshop", verified: true },
  { id: "org-ws-sharjah", name: "Partner Garage Sharjah (demo)", type: "workshop", verified: true },
  { id: "org-sup-gulf", name: "Gulf Genuine Parts LLC", type: "supplier", verified: true },
  { id: "org-sup-desert", name: "Desert OE Supply", type: "supplier", verified: true },
  { id: "org-sup-falcon", name: "Falcon Aftermarket Trading", type: "supplier", verified: true },
  { id: "org-sup-oasis", name: "Oasis Auto Spares", type: "supplier", verified: false },
  { id: "org-sup-reclaim", name: "ReClaim Used Parts", type: "supplier", verified: true },
  { id: "org-cust-ahmed", name: "Customer A. (demo)", type: "customer", verified: true },
  { id: "org-cust-sara", name: "Customer S. (demo)", type: "customer", verified: true },
]

export const PERSONAS: NetworkActor[] = [
  { userId: "u-admin", name: "Network Admin", orgId: "org-swurx", role: "swurx_admin", mfaVerified: true },
  { userId: "u-owner", name: "Workshop Owner", orgId: "org-ws-alquoz", role: "workshop_owner", mfaVerified: true },
  { userId: "u-advisor", name: "Service Advisor", orgId: "org-ws-alquoz", role: "service_advisor", mfaVerified: true },
  { userId: "u-parts", name: "Parts Manager", orgId: "org-ws-alquoz", role: "parts_manager", mfaVerified: true },
  { userId: "u-finance", name: "Finance Officer", orgId: "org-ws-alquoz", role: "finance", mfaVerified: true },
  { userId: "u-sharjah", name: "Sharjah Garage Owner", orgId: "org-ws-sharjah", role: "workshop_owner", mfaVerified: true },
  { userId: "u-sup-gulf", name: "Gulf Genuine — Admin", orgId: "org-sup-gulf", role: "supplier_admin", mfaVerified: true },
  { userId: "u-sup-falcon", name: "Falcon — Staff (no MFA)", orgId: "org-sup-falcon", role: "supplier_staff", mfaVerified: false },
  { userId: "u-cust", name: "Customer A.", orgId: "org-cust-ahmed", role: "customer", mfaVerified: false },
]

const stats = (o: Partial<Supplier["stats"]>): Supplier["stats"] => ({
  ordersDelivered: 0, ordersOnTime: 0, partsSupplied: 0, incorrectParts: 0, warrantyClaims: 0, warrantyClaimsHonoured: 0,
  qualityInspections: 0, qualityInspectionsPassed: 0, authenticityFlags: 0, ratingsCount: 0, ratingAvg: 0, avgResponseMinutes: 60, ...o,
})

export const SUPPLIERS: Supplier[] = [
  { id: "sup-gulf", orgId: "org-sup-gulf", name: "Gulf Genuine Parts LLC", tradeLicence: { number: "DED-TL-104455", status: "verified", expiresAt: "2027-08-31" },
    authorizedBrands: [{ brand: "Toyota", documentVerified: true }, { brand: "Lexus", documentVerified: true }],
    stats: stats({ ordersDelivered: 412, ordersOnTime: 389, partsSupplied: 1210, incorrectParts: 9, warrantyClaims: 38, warrantyClaimsHonoured: 35, qualityInspections: 220, qualityInspectionsPassed: 216, ratingsCount: 160, ratingAvg: 4.7, avgResponseMinutes: 22 }) },
  { id: "sup-desert", orgId: "org-sup-desert", name: "Desert OE Supply", tradeLicence: { number: "DED-TL-208812", status: "verified", expiresAt: "2027-03-15" },
    authorizedBrands: [{ brand: "Denso", documentVerified: true }, { brand: "Aisin", documentVerified: true }, { brand: "Bosch", documentVerified: false }],
    stats: stats({ ordersDelivered: 290, ordersOnTime: 251, partsSupplied: 870, incorrectParts: 21, warrantyClaims: 30, warrantyClaimsHonoured: 25, qualityInspections: 140, qualityInspectionsPassed: 131, ratingsCount: 98, ratingAvg: 4.4, avgResponseMinutes: 35 }) },
  { id: "sup-falcon", orgId: "org-sup-falcon", name: "Falcon Aftermarket Trading", tradeLicence: { number: "SHJ-TL-55120", status: "verified", expiresAt: "2027-01-20" },
    authorizedBrands: [],
    stats: stats({ ordersDelivered: 520, ordersOnTime: 410, partsSupplied: 1690, incorrectParts: 118, warrantyClaims: 64, warrantyClaimsHonoured: 31, qualityInspections: 160, qualityInspectionsPassed: 129, authenticityFlags: 2, ratingsCount: 210, ratingAvg: 3.8, avgResponseMinutes: 12 }) },
  { id: "sup-oasis", orgId: "org-sup-oasis", name: "Oasis Auto Spares", tradeLicence: { number: "AJM-TL-90021", status: "pending", expiresAt: "2026-12-31" },
    authorizedBrands: [{ brand: "Toyota", documentVerified: false }],
    stats: stats({ ordersDelivered: 14, ordersOnTime: 12, partsSupplied: 30, incorrectParts: 1, ratingsCount: 4, ratingAvg: 4.5, avgResponseMinutes: 9 }) },
  { id: "sup-reclaim", orgId: "org-sup-reclaim", name: "ReClaim Used Parts", tradeLicence: { number: "DED-TL-331090", status: "verified", expiresAt: "2027-06-30" },
    authorizedBrands: [],
    stats: stats({ ordersDelivered: 95, ordersOnTime: 84, partsSupplied: 120, incorrectParts: 6, warrantyClaims: 11, warrantyClaimsHonoured: 8, qualityInspections: 95, qualityInspectionsPassed: 88, ratingsCount: 40, ratingAvg: 4.1, avgResponseMinutes: 48 }) },
]

export const REQUESTS: PartsRequest[] = [
  { id: "PR-24031", orgId: "org-ws-alquoz", jobCardId: "JC-DEMO-1182", vin: "JTMHV05J604123456", description: "Front brake pads — Land Cruiser 200 (1VD-FTV)", oemNumber: "04465-60320", createdAt: "2026-12-27T07:40:00.000Z" },
  { id: "PR-24032", orgId: "org-ws-alquoz", jobCardId: "JC-DEMO-1185", vin: "JTDKN3DU5A0123457", description: "Water pump — Prius ZVW30 (2ZR-FXE)", oemNumber: "161A0-39015", createdAt: "2026-12-27T09:10:00.000Z" },
  { id: "PR-24033", orgId: "org-ws-sharjah", jobCardId: "JC-SHJ-0441", vin: "1N4AL3AP8JC123458", description: "Alternator — Altima L33", oemNumber: "23100-3TA0A", createdAt: "2026-12-27T10:00:00.000Z" },
]

const q = (id: string, requestId: string, supplierId: string, partNumber: string, brand: string, quality: Quotation["quality"], price: number, leadTimeDays: number, warrantyMonths: number, createdAt: string): Quotation =>
  ({ id, requestId, supplierId, partNumber, brand, quality, price, currency: "AED", leadTimeDays, warrantyMonths, createdAt, confidential: true })

export const QUOTES: Quotation[] = [
  q("Q-1", "PR-24031", "sup-gulf", "04465-60320", "Toyota", "genuine", 640, 1, 12, "2026-12-27T08:05:00.000Z"),
  q("Q-2", "PR-24031", "sup-desert", "04465-60320", "Aisin", "oem_supplier", 455, 1, 12, "2026-12-27T08:12:00.000Z"),
  q("Q-3", "PR-24031", "sup-falcon", "04465-60320", "Generic", "aftermarket", 210, 0, 3, "2026-12-27T07:55:00.000Z"),
  q("Q-4", "PR-24031", "sup-oasis", "04465-60320", "Toyota", "genuine", 290, 0, 12, "2026-12-27T07:50:00.000Z"),
  q("Q-5", "PR-24032", "sup-gulf", "161A0-39015", "Toyota", "genuine", 1180, 2, 12, "2026-12-27T09:30:00.000Z"),
  q("Q-6", "PR-24032", "sup-desert", "161A0-39015", "Aisin", "oem_supplier", 860, 1, 12, "2026-12-27T09:40:00.000Z"),
  q("Q-7", "PR-24032", "sup-reclaim", "161A0-39015", "Toyota", "used", 340, 1, 3, "2026-12-27T09:55:00.000Z"),
  q("Q-8", "PR-24033", "sup-desert", "23100-3TA0A", "Denso", "oem_supplier", 1350, 2, 12, "2026-12-27T10:30:00.000Z"),
  q("Q-9", "PR-24033", "sup-falcon", "23100-3TA0A", "Generic", "aftermarket", 690, 1, 6, "2026-12-27T10:20:00.000Z"),
  // Historical genuine pad quotes — market reference for price-anomaly checks.
  q("Q-H1", "PR-H", "sup-gulf", "04465-60320", "Toyota", "genuine", 625, 1, 12, "2026-10-02T08:00:00.000Z"),
  q("Q-H2", "PR-H", "sup-gulf", "04465-60320", "Toyota", "genuine", 650, 1, 12, "2026-11-04T08:00:00.000Z"),
  q("Q-H3", "PR-H", "sup-desert", "04465-60320", "Toyota", "genuine", 610, 1, 12, "2026-11-20T08:00:00.000Z"),
  // Falcon bid flood (12 quotes in ~6 minutes).
  ...Array.from({ length: 12 }, (_, i) => q(`Q-F${i}`, `PR-X${i}`, "sup-falcon", `90915-YZZD${i % 3}`, "Generic", "aftermarket", 28 + i, 1, 3, new Date(Date.parse("2026-12-26T21:00:00.000Z") + i * 30_000).toISOString())),
]

export const POLICIES: WarrantyPolicy[] = [
  { id: "WP-TOY-MFR", type: "manufacturer", issuer: "Toyota (via authorised distributor)", supplierId: "sup-gulf", appliesTo: { brand: "Toyota", quality: "genuine" }, months: 12, mileageKm: 20000, startsOn: "installation", exclusions: ["Wear items used beyond service limits", "Damage from accidents or misuse"], conditions: ["Installed by an approved workshop", "Original invoice retained"], documentation: { reference: "Distributor warranty letter GGP-2026-07", verified: true }, active: true },
  { id: "WP-BOSCH-MFR", type: "manufacturer", issuer: "Bosch", supplierId: "sup-desert", appliesTo: { brand: "Bosch" }, months: 24, mileageKm: null, startsOn: "installation", exclusions: [], conditions: [], documentation: { reference: "Pending upload", verified: false }, active: true },
  { id: "WP-DES-SUP", type: "supplier", issuer: "Desert OE Supply", supplierId: "sup-desert", appliesTo: {}, months: 12, mileageKm: null, startsOn: "delivery", exclusions: ["Incorrect installation", "Commercial / fleet use above 50,000 km per year"], conditions: ["Claim within 7 days of fault"], documentation: null, active: true },
  { id: "WP-FAL-SUP", type: "supplier", issuer: "Falcon Aftermarket Trading", supplierId: "sup-falcon", appliesTo: {}, months: 3, mileageKm: 5000, startsOn: "delivery", exclusions: ["Racing or off-road use"], conditions: [], documentation: null, active: true },
  { id: "WP-SWURX-INST", type: "swurx_installation", issuer: "SWURX", supplierId: null, appliesTo: {}, months: 6, mileageKm: 10000, startsOn: "installation", exclusions: ["Faults in the part itself (covered by part warranty)", "Third-party work after installation"], conditions: ["Vehicle returned to a SWURX workshop for inspection"], documentation: null, active: true },
  { id: "WP-EXT-24", type: "extended", issuer: "SWURX Care+", supplierId: "sup-gulf", appliesTo: { quality: "genuine" }, months: 24, mileageKm: 40000, startsOn: "installation", exclusions: ["Consumables"], conditions: ["Extended plan purchased at installation", "Annual inspection at SWURX"], documentation: null, active: false },
  { id: "WP-USED-90", type: "used_parts", issuer: "ReClaim Used Parts", supplierId: "sup-reclaim", appliesTo: {}, months: 3, mileageKm: 3000, startsOn: "installation", exclusions: ["Cosmetic condition", "Seals and gaskets"], conditions: ["Part must be returned with ReClaim tag intact"], documentation: null, active: true },
]

const src = {
  mfr: (l: string) => demo(l, "manufacturer_verified", "high"),
  sup: (l: string) => demo(l, "supplier_declared", "medium"),
  crm: (l: string) => demo(l, "crm_record", "high"),
  insp: (l: string) => demo(l, "swurx_inspection", "high"),
}

function passport(p: Omit<PartPassport, "publicToken" | "certificates" | "history"> & { history?: PartPassport["history"] }): PartPassport {
  const base: PartPassport = { ...p, publicToken: passportToken(p.id), certificates: [], history: p.history ?? [] }
  const delivery = generateCertificates(base, POLICIES, { type: "delivery", at: p.installedAt ?? "2026-12-01T00:00:00.000Z", mileageKm: p.installMileageKm }, signer)
  const install = p.installedAt ? generateCertificates({ ...base, certificates: delivery }, POLICIES, { type: "installation", at: p.installedAt, mileageKm: p.installMileageKm }, signer) : []
  return { ...base, certificates: [...delivery, ...install] }
}

function buildPassports(): PartPassport[] {
  const hist = (supplierOrg: string, installedAt: string | null): PartPassport["history"] => [
    { at: "2026-05-01T08:00:00.000Z", type: "purchased", actorOrgId: "org-ws-alquoz", note: "Purchase order raised from approved quotation" },
    { at: "2026-05-02T10:00:00.000Z", type: "delivered", actorOrgId: supplierOrg, note: "Delivered and checked into stores" },
    { at: "2026-05-02T12:00:00.000Z", type: "inspected", actorOrgId: "org-ws-alquoz", note: "Incoming quality control passed" },
    ...(installedAt ? [{ at: installedAt, type: "installed" as const, actorOrgId: "org-ws-alquoz", note: "Installed — technician report attached" }] : []),
  ]
  return [
    passport({ id: "SWX-P-000101", ownerOrgId: "org-ws-alquoz", customerId: "org-cust-ahmed", jobCardId: "JC-DEMO-0912", description: "Front brake pad set", oemNumber: { value: "04465-60320", source: src.mfr("Toyota EPC (demo)") }, manufacturer: { value: "Toyota", source: src.mfr("Toyota authenticity check (demo)") }, serialOrBatch: { value: "TB24-118833", source: src.mfr("Toyota authenticity check (demo)") }, countryOfOrigin: { value: "Japan", source: src.mfr("Toyota authenticity check (demo)") }, supplierId: "sup-gulf", condition: "new", quality: "genuine", purchaseInvoiceId: "GGP-INV-77120", purchasePrice: 630, installedAt: "2026-06-10T09:00:00.000Z", vin: "JTMHV05J604123456", installMileageKm: 84210, workshop: "SWURX Al Quoz", photos: ["/images/parts-network/brake-pads.jpg"], authenticity: "independently_verified", history: hist("org-sup-gulf", "2026-06-10T09:00:00.000Z"), recall: null }),
    passport({ id: "SWX-P-000102", ownerOrgId: "org-ws-alquoz", customerId: "org-cust-ahmed", jobCardId: "JC-DEMO-0912", description: "Alternator assembly", oemNumber: { value: "27060-0L090", source: src.sup("Supplier invoice DOS-4410") }, manufacturer: { value: "Denso", source: src.sup("Supplier invoice DOS-4410") }, serialOrBatch: { value: "DN-AL-559102", source: src.sup("Supplier declaration") }, countryOfOrigin: { value: "Thailand", source: src.sup("Supplier declaration") }, supplierId: "sup-desert", condition: "new", quality: "oem_supplier", purchaseInvoiceId: "DOS-INV-4410", purchasePrice: 1420, installedAt: "2026-09-18T11:00:00.000Z", vin: "JTMHV05J604123456", installMileageKm: 91050, workshop: "SWURX Al Quoz", photos: ["/images/parts-network/alternator.jpg"], authenticity: "supplier_declared", history: hist("org-sup-desert", "2026-09-18T11:00:00.000Z"), recall: null }),
    passport({ id: "SWX-P-000103", ownerOrgId: "org-ws-alquoz", customerId: "org-cust-sara", jobCardId: "JC-DEMO-1001", description: "Ignition coil", oemNumber: { value: "90919-02258", source: src.sup("Supplier invoice FAT-9912") }, manufacturer: { value: "Generic", source: src.sup("Supplier declaration") }, serialOrBatch: { value: "FC-IC-0045", source: src.sup("Supplier declaration") }, countryOfOrigin: null, supplierId: "sup-falcon", condition: "new", quality: "aftermarket", purchaseInvoiceId: "FAT-INV-9912", purchasePrice: 95, installedAt: "2026-11-25T14:00:00.000Z", vin: "JTDKN3DU5A0123457", installMileageKm: 152300, workshop: "SWURX Al Quoz", photos: ["/images/parts-network/ignition-coil.jpg"], authenticity: "supplier_declared", history: hist("org-sup-falcon", "2026-11-25T14:00:00.000Z"), recall: null }),
    passport({ id: "SWX-P-000104", ownerOrgId: "org-ws-alquoz", customerId: "org-cust-sara", jobCardId: "JC-DEMO-1001", description: "Ignition coil (second unit)", oemNumber: { value: "90919-02258", source: src.sup("Supplier invoice FAT-9930") }, manufacturer: { value: "Toyota", source: src.sup("Supplier declaration — claimed genuine") }, serialOrBatch: { value: "FC-IC-0045", source: src.sup("Supplier declaration") }, countryOfOrigin: null, supplierId: "sup-falcon", condition: "new", quality: "genuine", purchaseInvoiceId: "FAT-INV-9930", purchasePrice: 110, installedAt: "2026-12-02T10:00:00.000Z", vin: "JTDKN3DU5A0123457", installMileageKm: 153010, workshop: "SWURX Al Quoz", photos: ["/images/parts-network/ignition-coil.jpg"], authenticity: "flagged_for_investigation", history: hist("org-sup-falcon", "2026-12-02T10:00:00.000Z"), recall: null }),
    passport({ id: "SWX-P-000105", ownerOrgId: "org-ws-alquoz", customerId: "org-cust-ahmed", jobCardId: "JC-DEMO-1120", description: "Water pump (used, tested)", oemNumber: { value: "161A0-39015", source: src.insp("SWURX bench test") }, manufacturer: { value: "Toyota", source: src.insp("SWURX inspection of casting marks") }, serialOrBatch: { value: "RC-WP-22018", source: src.sup("ReClaim tag") }, countryOfOrigin: null, supplierId: "sup-reclaim", condition: "used", quality: "used", purchaseInvoiceId: "RCU-INV-118", purchasePrice: 340, installedAt: "2026-12-12T08:30:00.000Z", vin: "JTDKN3DU5A0123457", installMileageKm: 153900, workshop: "SWURX Al Quoz", photos: ["/images/parts-network/water-pump.jpg"], authenticity: "supplier_declared", history: hist("org-sup-reclaim", "2026-12-12T08:30:00.000Z"), recall: null }),
    passport({ id: "SWX-P-000106", ownerOrgId: "org-ws-alquoz", customerId: "org-cust-ahmed", jobCardId: "JC-DEMO-0790", description: "Fuel pump module", oemNumber: { value: "23220-31490", source: src.mfr("Toyota EPC (demo)") }, manufacturer: { value: "Toyota", source: src.mfr("Toyota authenticity check (demo)") }, serialOrBatch: { value: "TFP-20991A", source: src.mfr("Toyota authenticity check (demo)") }, countryOfOrigin: { value: "Japan", source: src.mfr("Toyota authenticity check (demo)") }, supplierId: "sup-gulf", condition: "new", quality: "genuine", purchaseInvoiceId: "GGP-INV-75002", purchasePrice: 1890, installedAt: "2026-01-20T09:00:00.000Z", vin: "JTMHV05J604123456", installMileageKm: 70100, workshop: "SWURX Al Quoz", photos: ["/images/parts-network/fuel-pump.jpg"], authenticity: "independently_verified", history: hist("org-sup-gulf", "2026-01-20T09:00:00.000Z"), recall: { id: "RC-DEMO-20A", source: "Manufacturer recall feed (demo)", summary: "Fuel pump impeller may deform; inspect and replace under campaign." } }),
    passport({ id: "SWX-P-000201", ownerOrgId: "org-ws-sharjah", customerId: "org-cust-sara", jobCardId: "JC-SHJ-0300", description: "Radiator", oemNumber: { value: "21460-3TA0A", source: src.sup("Supplier invoice") }, manufacturer: { value: "Denso", source: src.sup("Supplier declaration") }, serialOrBatch: { value: "DN-RD-88120", source: src.sup("Supplier declaration") }, countryOfOrigin: null, supplierId: "sup-desert", condition: "new", quality: "oem_supplier", purchaseInvoiceId: "DOS-INV-5102", purchasePrice: 980, installedAt: "2026-10-04T10:00:00.000Z", vin: "1N4AL3AP8JC123458", installMileageKm: 61200, workshop: "Partner Garage Sharjah", photos: [], authenticity: "supplier_declared", history: hist("org-sup-desert", "2026-10-04T10:00:00.000Z"), recall: null }),
  ]
}

const ev = (kind: WarrantyClaim["evidence"][number]["kind"], value: string) => ({ kind, value, addedAt: "2026-12-20T10:00:00.000Z", addedBy: "Service Advisor" })

function buildClaims(passports: PartPassport[]): WarrantyClaim[] {
  const cert = (pid: string) => passports.find((p) => p.id === pid)?.certificates[0]?.id ?? "none"
  const evt = (at: string, actor: string, actorRole: WarrantyClaim["events"][number]["actorRole"], from: WarrantyClaim["stage"] | null, to: WarrantyClaim["stage"], note: string) => ({ at, actor, actorRole, action: `stage:${to}`, note, fromStage: from, toStage: to })
  return [
    { id: "WCL-3001", orgId: "org-ws-alquoz", passportId: "SWX-P-000102", certificateId: cert("SWX-P-000102"), stage: "technical_inspection", resolution: null, claimedAmount: 1420, version: 2, appealCount: 0, createdAt: "2026-12-20T10:00:00.000Z",
      evidence: [ev("original_invoice", "DOS-INV-4410"), ev("serial_number", "DN-AL-559102"), ev("vin", "JTMHV05J604123456"), ev("installation_mileage", "91050"), ev("current_mileage", "98400"), ev("fault_description", "Battery warning light, charging voltage 12.1V at idle"), ev("dtc_codes", "P0562"), ev("photos", "3 photos")],
      events: [evt("2026-12-20T10:00:00.000Z", "Service Advisor", "service_advisor", null, "submitted", "Customer reports charging fault"), evt("2026-12-21T08:00:00.000Z", "Workshop Owner", "workshop_owner", "submitted", "technical_inspection", "Booked for bench test")] },
    { id: "WCL-3002", orgId: "org-ws-alquoz", passportId: "SWX-P-000103", certificateId: cert("SWX-P-000103"), stage: "supplier_review", resolution: null, claimedAmount: 95, version: 3, appealCount: 0, createdAt: "2026-12-10T10:00:00.000Z",
      evidence: [ev("original_invoice", "FAT-INV-9912"), ev("serial_number", "FC-IC-0045"), ev("vin", "JTDKN3DU5A0123457"), ev("installation_mileage", "152300"), ev("current_mileage", "154100"), ev("fault_description", "Misfire cylinder 3"), ev("dtc_codes", "P0303"), ev("technician_report", "Coil swap test confirms coil failure"), ev("photos", "4 photos")],
      events: [evt("2026-12-10T10:00:00.000Z", "Service Advisor", "service_advisor", null, "submitted", "Misfire after 1,800 km"), evt("2026-12-11T09:00:00.000Z", "Parts Manager", "parts_manager", "submitted", "technical_inspection", "Inspection booked"), evt("2026-12-12T15:00:00.000Z", "Parts Manager", "parts_manager", "technical_inspection", "supplier_review", "Coil swap test confirms failure")] },
    { id: "WCL-3003", orgId: "org-ws-alquoz", passportId: "SWX-P-000104", certificateId: cert("SWX-P-000104"), stage: "submitted", resolution: null, claimedAmount: 110, version: 1, appealCount: 0, createdAt: "2026-12-26T10:00:00.000Z",
      evidence: [ev("original_invoice", "FAT-INV-9930"), ev("serial_number", "FC-IC-0045"), ev("vin", "JTDKN3DU5A0123457"), ev("fault_description", "Misfire cylinder 1")],
      events: [evt("2026-12-26T10:00:00.000Z", "Customer S.", "customer", null, "submitted", "Submitted via customer portal")] },
    { id: "WCL-2950", orgId: "org-ws-alquoz", passportId: "SWX-P-000101", certificateId: cert("SWX-P-000101"), stage: "closed", resolution: "replacement", claimedAmount: 630, version: 6, appealCount: 0, createdAt: "2026-09-01T10:00:00.000Z",
      evidence: [], events: [evt("2026-09-01T10:00:00.000Z", "Service Advisor", "service_advisor", null, "submitted", "Pad noise"), evt("2026-09-05T10:00:00.000Z", "Gulf Genuine — Admin", "supplier_admin", "supplier_review", "approved", "Manufacturing defect confirmed on backing plate"), evt("2026-09-08T10:00:00.000Z", "Workshop Owner", "workshop_owner", "resolution", "closed", "Replacement fitted")] },
    ...["WCL-2801", "WCL-2802", "WCL-2803", "WCL-2804"].map((id, i): WarrantyClaim => ({ id, orgId: "org-ws-alquoz", passportId: "SWX-P-000103", certificateId: cert("SWX-P-000103"), stage: "closed", resolution: null, claimedAmount: 90 + i * 5, version: 5, appealCount: 0, createdAt: `2026-0${6 + i}-01T10:00:00.000Z`,
      evidence: [], events: [evt(`2026-0${6 + i}-04T10:00:00.000Z`, "Falcon Admin", "supplier_admin", "supplier_review", i < 3 ? "rejected" : "approved", i < 3 ? "Rejected: claimed improper installation" : "Approved")] })),
  ]
}

function buildTransactions(): MarketplaceTransaction[] {
  const sups = ["sup-gulf", "sup-desert", "sup-falcon", "sup-reclaim"]
  const parts = ["04465-60320", "161A0-39015", "90919-02258", "17801-0L040", "04152-YZZA1", "23100-3TA0A"]
  const out: MarketplaceTransaction[] = []
  for (let i = 0; i < 64; i++) {
    const supplierId = sups[i % sups.length]
    const cost = 120 + ((i * 137) % 1400)
    const amount = Math.round(cost * (supplierId === "sup-falcon" ? 1.45 : 1.28))
    const month = 1 + (i % 12)
    out.push({
      id: `TX-${5000 + i}`, orgId: i % 9 === 0 ? "org-ws-sharjah" : "org-ws-alquoz", supplierId, jobCardId: `JC-DEMO-${800 + i}`, partNumber: parts[i % parts.length],
      amount, cost, commission: Math.round(amount * 0.04 * 100) / 100, invoiceNumber: `${supplierId.slice(4, 7).toUpperCase()}-INV-${6000 + i}`, invoiceHash: `h${i}`,
      status: i % 11 === 0 ? "disputed" : i % 5 === 0 ? "pending" : "settled",
      delivered: supplierId === "sup-falcon" && i % 3 === 0 ? "incorrect" : i % 17 === 0 ? "incorrect" : "correct",
      createdAt: `2026-${String(month).padStart(2, "0")}-${String(1 + (i % 27)).padStart(2, "0")}T09:00:00.000Z`,
    })
  }
  // A re-submitted invoice (same number + amount) and a reused invoice file.
  out.push({ ...out[2], id: "TX-5900", jobCardId: "JC-DEMO-1190", createdAt: "2026-12-22T09:00:00.000Z", status: "pending" })
  out.push({ ...out[7], id: "TX-5901", invoiceNumber: "DES-INV-7999", jobCardId: "JC-DEMO-1191", createdAt: "2026-12-23T09:00:00.000Z", status: "pending" })
  return out
}

export interface NetworkState {
  passports: PartPassport[]
  claims: WarrantyClaim[]
  transactions: MarketplaceTransaction[]
  weights: Record<string, ScoringWeights>
  audit: AuditChain
  pendingApprovals: { id: string; action: string; requestedBy: string; orgId: string; detail: string; at: string; status: "pending" | "approved" | "rejected"; decidedBy?: string }[]
  locks: Map<string, Promise<unknown>>
}

const g = globalThis as unknown as { __swurxPartsNetwork?: NetworkState }

export function state(): NetworkState {
  if (!g.__swurxPartsNetwork) {
    const passports = buildPassports()
    const audit = new AuditChain()
    audit.append({ at: "2026-12-01T00:00:00.000Z", actor: "system", orgId: "org-swurx", action: "demo.seeded", target: "parts-network", detail: "Demonstration dataset loaded" })
    g.__swurxPartsNetwork = {
      passports,
      claims: buildClaims(passports),
      transactions: buildTransactions(),
      weights: { "org-ws-alquoz": { ...DEFAULT_WEIGHTS }, "org-ws-sharjah": { ...DEFAULT_WEIGHTS } },
      audit,
      pendingApprovals: [
        { id: "APR-1", action: "supplier.approve", requestedBy: "Parts Manager", orgId: "org-ws-alquoz", detail: "Onboard Oasis Auto Spares (trade licence pending verification)", at: "2026-12-26T12:00:00.000Z", status: "pending" },
        { id: "APR-2", action: "payout.approve", requestedBy: "Finance Officer", orgId: "org-ws-alquoz", detail: "Release AED 1,420 supplier reimbursement for WCL-2950 replacement", at: "2026-12-27T08:00:00.000Z", status: "pending" },
      ],
      locks: new Map(),
    }
  }
  return g.__swurxPartsNetwork
}

/** Serialise mutations per key so concurrent requests cannot interleave on one record. */
export async function withLock<T>(key: string, fn: () => Promise<T> | T): Promise<T> {
  const s = state()
  const prev = s.locks.get(key) ?? Promise.resolve()
  let release!: () => void
  const next = new Promise<void>((r) => (release = r))
  s.locks.set(key, prev.then(() => next))
  await prev
  try {
    return await fn()
  } finally {
    release()
    if (s.locks.get(key) === next) s.locks.delete(key)
  }
}

export function resetDemoState() {
  g.__swurxPartsNetwork = undefined
}

export function supplierById(id: string) {
  return SUPPLIERS.find((s) => s.id === id) ?? null
}
