import { createHash } from "node:crypto"
import { POLICIES, QUOTES, state } from "../demo-store"
import { lookupPart } from "../catalog"
import { rankOffers, type ScoringWeights, DEFAULT_WEIGHTS } from "../scoring"
import { detectSuspiciousPrices, invoiceFingerprint } from "../anomalies"
import { generateCertificates } from "../warranty"
import { passportToken, signer } from "../security"
import type { MarketplaceTransaction, NetworkActor, PartPassport, PartQuality, Provenance, Quotation, Supplier, WarrantyPolicy } from "../types"
import { market, nextId, supplierForOrg, supplierRecord, orgName } from "./store"
import { queueCrmSync } from "./notify"
import type {
  AccountKind,
  Availability,
  MarketQuote,
  MarketRequest,
  OrderStatus,
  PurchaseOrder,
  Registration,
  RequestLine,
  SupplierMatch,
  Vehicle,
} from "./types"

export class MarketError extends Error {
  constructor(public code: "invalid" | "forbidden" | "not_found" | "conflict" | "duplicate", message: string) {
    super(message)
  }
}

const VAT_RATE = 0.05
const MAX_PASSPORTS_PER_LINE = 10

export const normalisePart = (s: string) => s.trim().toUpperCase().replace(/\s+/g, "")
const sha = (s: string) => createHash("sha256").update(s).digest("hex")
const isBuyerOrg = (orgId: string) => ["workshop", "customer"].includes(market().orgs.find((o) => o.id === orgId)?.type ?? "")

/* ───────────────────────────── Registration ───────────────────────────── */

export interface RegistrationInput {
  kind: AccountKind
  businessName: string
  contactName: string
  email: string
  phone: string
  city: string
  tradeLicence: string | null
  licenceExpiry: string | null
  brands: string[]
  licenceDocument: Registration["licenceDocument"]
}

export function submitRegistration(input: RegistrationInput, submittedBy: string, now = new Date().toISOString()): Registration {
  const s = market()
  const business = input.kind !== "customer"
  if (business && !input.tradeLicence) throw new MarketError("invalid", "A trade licence number is required for business accounts.")
  if (business && input.licenceExpiry && input.licenceExpiry < now.slice(0, 10)) throw new MarketError("invalid", "The trade licence has expired.")
  const email = input.email.trim().toLowerCase()
  const licence = input.tradeLicence?.trim().toUpperCase() ?? null
  const live = s.registrations.filter((r) => r.status !== "rejected")
  if (live.some((r) => r.email === email)) throw new MarketError("duplicate", "An account with this email is already registered or awaiting approval.")
  if (licence && live.some((r) => r.tradeLicence === licence)) throw new MarketError("duplicate", "This trade licence is already registered.")
  if (business && s.orgs.some((o) => o.name.toLowerCase() === input.businessName.trim().toLowerCase())) throw new MarketError("duplicate", "A business with this name already exists on the network.")

  const reg: Registration = {
    id: nextId("REG", 1001), kind: input.kind, businessName: input.businessName.trim(), contactName: input.contactName.trim(), email, phone: input.phone.trim(), city: input.city.trim(),
    tradeLicence: licence, licenceExpiry: input.licenceExpiry, brands: [...new Set(input.brands.map((b) => b.trim()).filter(Boolean))].slice(0, 20), licenceDocument: input.licenceDocument,
    status: "pending", submittedAt: now, submittedBy, decidedAt: null, decidedBy: null, decisionNote: null, orgId: null, personaId: null,
  }
  s.registrations.unshift(reg)
  // Private customers need no business verification.
  if (!business) activateRegistration(reg, "Automatic (private customer)", "No business verification required", now)
  return reg
}

function activateRegistration(reg: Registration, decidedBy: string, note: string, now: string) {
  const s = market()
  const orgType = reg.kind === "garage" ? "workshop" : reg.kind === "customer" ? "customer" : "supplier"
  let orgId = reg.orgId
  const existing = orgId ? s.orgs.find((o) => o.id === orgId) : undefined
  if (existing) existing.verified = true
  else {
    orgId = nextId("org-new", 100)
    s.orgs.push({ id: orgId, name: reg.businessName, type: orgType, verified: true })
  }
  if (orgType === "supplier") {
    const sup = supplierForOrg(orgId!)
    if (sup) sup.tradeLicence.status = "verified"
    else {
      s.suppliers.push({
        id: `sup-${orgId!.slice(8)}`, orgId: orgId!, name: reg.businessName,
        tradeLicence: { number: reg.tradeLicence ?? "", status: "verified", expiresAt: reg.licenceExpiry ?? "" },
        // Brand authorisations stay "declared" until an administrator reviews the distributor letter.
        authorizedBrands: reg.brands.map((brand) => ({ brand, documentVerified: false })),
        stats: { ordersDelivered: 0, ordersOnTime: 0, partsSupplied: 0, incorrectParts: 0, warrantyClaims: 0, warrantyClaimsHonoured: 0, qualityInspections: 0, qualityInspectionsPassed: 0, authenticityFlags: 0, ratingsCount: 0, ratingAvg: 0, avgResponseMinutes: 60 },
      })
    }
  }
  const role = reg.kind === "garage" ? "workshop_owner" : reg.kind === "customer" ? "customer" : "supplier_admin"
  const personaId = `u-${reg.id.toLowerCase()}`
  if (!s.personas.some((p) => p.userId === personaId)) s.personas.push({ userId: personaId, name: reg.contactName, orgId: orgId!, role, mfaVerified: role !== "customer" })
  Object.assign(reg, { status: "approved", decidedAt: now, decidedBy, decisionNote: note, orgId, personaId })
}

export function decideRegistration(id: string, decision: "approved" | "rejected", admin: NetworkActor, note: string, now = new Date().toISOString()): Registration {
  if (admin.role !== "swurx_admin") throw new MarketError("forbidden", "Only SWURX administrators can verify businesses.")
  if (!admin.mfaVerified) throw new MarketError("forbidden", "Multi-factor verification required.")
  const reg = market().registrations.find((r) => r.id === id)
  if (!reg) throw new MarketError("not_found", "Registration not found.")
  if (reg.status !== "pending") throw new MarketError("conflict", `Already ${reg.status}.`)
  if (decision === "rejected") {
    if (!note.trim()) throw new MarketError("invalid", "Give a reason so the applicant knows what to fix.")
    Object.assign(reg, { status: "rejected", decidedAt: now, decidedBy: admin.name, decisionNote: note })
  } else activateRegistration(reg, admin.name, note || "Documents reviewed", now)
  return reg
}

export function verifyBrandAuthorisation(supplierId: string, brand: string, admin: NetworkActor) {
  if (admin.role !== "swurx_admin" || !admin.mfaVerified) throw new MarketError("forbidden", "Only SWURX administrators with MFA can verify brand authorisation.")
  const sup = supplierRecord(supplierId)
  const b = sup?.authorizedBrands.find((x) => x.brand === brand)
  if (!b) throw new MarketError("not_found", "Brand claim not found.")
  b.documentVerified = true
}

/* ───────────────────────────── VIN + catalog ───────────────────────────── */

const VIN_VALUES: Record<string, number> = Object.fromEntries([..."ABCDEFGH"].map((c, i) => [c, i + 1]).concat([..."JKLMN"].map((c, i) => [c, i + 1]), [["P", 7], ["R", 9]], [..."STUVWXYZ"].map((c, i) => [c, i + 2])))
const VIN_WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2]

/**
 * Structural VIN check only. The check digit is mandatory for North-American
 * VINs; many GCC-market vehicles do not use it, so a mismatch is a warning,
 * not a rejection. No vehicle data is invented here.
 */
export function checkVin(raw: string): { valid: boolean; vin: string; note: string; source: Provenance } {
  const vin = raw.trim().toUpperCase()
  const source: Provenance = { kind: "demo", label: "Format check only — no licensed VIN provider connected in preview", confidence: "low", checkedAt: new Date().toISOString() }
  if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) return { valid: false, vin, note: "A VIN has 17 characters and never contains I, O or Q.", source }
  const sum = [...vin].reduce((acc, ch, i) => acc + (/\d/.test(ch) ? Number(ch) : VIN_VALUES[ch] ?? 0) * VIN_WEIGHTS[i], 0)
  const check = sum % 11 === 10 ? "X" : String(sum % 11)
  const note = check === vin[8] ? "Format and check digit valid." : "Format valid. Check digit does not match — normal for many non-North-American VINs; confirm against the registration card."
  return { valid: true, vin, note, source }
}

/* ───────────────────────────── Requests ───────────────────────────── */

export interface RequestInput {
  idempotencyKey: string
  jobCardId: string | null
  customerOrgId: string | null
  vehicle: Vehicle
  lines: { description: string; oemNumber: string | null; quantity: number; qualities: PartQuality[]; notes: string }[]
  photos: MarketRequest["photos"]
}

export function createRequest(input: RequestInput, actor: NetworkActor, now = new Date().toISOString()): { request: MarketRequest; reused: boolean } {
  const s = market()
  if (!isBuyerOrg(actor.orgId)) throw new MarketError("forbidden", "Only garages and customers can raise parts requests.")
  if (input.lines.length === 0) throw new MarketError("invalid", "Add at least one part.")
  if (!input.vehicle.vin && !input.vehicle.make) throw new MarketError("invalid", "Give a VIN or at least the vehicle make and model.")
  const hasIdentity = input.lines.every((l) => l.oemNumber || l.description.trim().length >= 3)
  if (!hasIdentity) throw new MarketError("invalid", "Each part needs an OEM number or a description.")
  if (input.customerOrgId && actor.role === "customer") throw new MarketError("invalid", "Customers approve their own orders directly.")
  if (input.customerOrgId && market().orgs.find((o) => o.id === input.customerOrgId)?.type !== "customer") throw new MarketError("invalid", "Unknown customer account.")

  const replay = s.requests.find((r) => r.buyerOrgId === actor.orgId && r.idempotencyKey === input.idempotencyKey)
  if (replay) return { request: replay, reused: true }

  const vinCheck = input.vehicle.vin ? checkVin(input.vehicle.vin) : null
  if (vinCheck && !vinCheck.valid) throw new MarketError("invalid", vinCheck.note)
  const vin = vinCheck?.vin ?? null

  const oems = input.lines.map((l) => (l.oemNumber ? normalisePart(l.oemNumber) : `D:${l.description.trim().toLowerCase()}`)).sort().join(",")
  const dup = s.requests.find((r) => r.buyerOrgId === actor.orgId && ["open", "partially_awarded"].includes(r.status) && r.vehicle.vin === vin &&
    r.lines.map((l) => (l.oemNumber ? normalisePart(l.oemNumber) : `D:${l.description.trim().toLowerCase()}`)).sort().join(",") === oems && Date.parse(now) - Date.parse(r.createdAt) < 86_400_000)
  if (dup) throw new MarketError("duplicate", `An identical open request already exists (${dup.id}). Add parts to it instead of raising a new one.`)

  const lines: RequestLine[] = input.lines.map((l) => {
    const oem = l.oemNumber ? normalisePart(l.oemNumber) : null
    const hit = oem ? lookupPart(oem) : null
    return {
      id: nextId("RL", 1), description: l.description.trim(), oemNumber: oem, quantity: l.quantity, qualities: [...new Set(l.qualities)], notes: l.notes.trim(),
      catalogMatch: hit && hit.found ? { description: hit.part.description, source: hit.source } : null, awardedQuoteId: null,
    }
  })
  const request: MarketRequest = {
    id: nextId("MR", 24100), buyerOrgId: actor.orgId, createdBy: actor.name, jobCardId: input.jobCardId, customerOrgId: input.customerOrgId,
    vehicle: { ...input.vehicle, vin }, vinCheck, lines, photos: input.photos, status: "open", matches: [], createdAt: now,
    closesAt: new Date(Date.parse(now) + s.config.quoteWindowHours * 3_600_000).toISOString(), idempotencyKey: input.idempotencyKey,
  }
  request.matches = matchSuppliers(request, now)
  s.requests.unshift(request)
  return { request, reused: false }
}

/** Route a request only to verified suppliers with a concrete reason to quote. */
export function matchSuppliers(r: Pick<MarketRequest, "lines" | "vehicle">, now = new Date().toISOString()): SupplierMatch[] {
  const s = market()
  const make = r.vehicle.make.trim().toLowerCase()
  const out: SupplierMatch[] = []
  for (const sup of s.suppliers) {
    const org = s.orgs.find((o) => o.id === sup.orgId)
    if (!org?.verified || sup.tradeLicence.status !== "verified") continue
    const reasons: string[] = []
    const stock = s.inventory.filter((i) => i.supplierId === sup.id)
    for (const l of r.lines) {
      const hit = l.oemNumber ? stock.find((i) => normalisePart(i.partNumber) === l.oemNumber && (l.qualities.length === 0 || l.qualities.includes(i.quality))) : null
      if (hit) reasons.push(`Stocks ${hit.partNumber} (${hit.quantity - hit.reserved} available)`)
    }
    if (make) {
      const brand = sup.authorizedBrands.find((b) => b.brand.toLowerCase() === make)
      if (brand) reasons.push(`${brand.documentVerified ? "Verified" : "Declared"} ${brand.brand} distributor`)
      else if (stock.some((i) => i.makes.some((m) => m.toLowerCase() === make))) reasons.push(`Carries ${r.vehicle.make} parts`)
    }
    if (reasons.length) out.push({ supplierId: sup.id, reasons: [...new Set(reasons)], notifiedAt: now })
  }
  return out
}

export function cancelRequest(id: string, actor: NetworkActor) {
  const r = market().requests.find((x) => x.id === id && x.buyerOrgId === actor.orgId)
  if (!r) throw new MarketError("not_found", "Request not found.")
  if (r.status !== "open") throw new MarketError("conflict", "Only requests with no accepted quotes can be cancelled.")
  r.status = "cancelled"
  for (const q of market().quotes) if (q.requestId === id && q.status === "active") q.status = "expired"
}

/** A matched supplier passes on a request. Only allowed before they have quoted. */
export function declineMatch(requestId: string, actor: NetworkActor, now = new Date().toISOString()) {
  const sup = supplierForOrg(actor.orgId)
  if (!sup || !["supplier_admin", "supplier_staff"].includes(actor.role)) throw new MarketError("forbidden", "Only supplier accounts can decline requests.")
  const req = market().requests.find((r) => r.id === requestId)
  const match = req?.matches.find((m) => m.supplierId === sup.id)
  if (!req || !match || match.declinedAt) throw new MarketError("not_found", "Request not found.")
  if (market().quotes.some((q) => q.requestId === req.id && q.supplierId === sup.id && q.status !== "withdrawn")) {
    throw new MarketError("conflict", "You already quoted on this request. Withdraw your quotations instead.")
  }
  match.declinedAt = now
}

/* ───────────────────────────── Quotations ───────────────────────────── */

export interface QuoteInput {
  requestId: string
  lineId: string
  partNumber: string
  brand: string
  quality: PartQuality
  unitPrice: number
  deliveryFee: number
  warrantyMonths: number
  availability: Availability
  leadTimeDays: number
  inventoryItemId: string | null
  notes: string
}

export function submitQuote(input: QuoteInput, actor: NetworkActor, now = new Date().toISOString()): { quote: MarketQuote; revised: boolean } {
  const s = market()
  const sup = supplierForOrg(actor.orgId)
  if (!sup || !["supplier_admin", "supplier_staff"].includes(actor.role)) throw new MarketError("forbidden", "Only supplier accounts can quote.")
  const req = s.requests.find((r) => r.id === input.requestId)
  // Suppliers that were not matched cannot see the request, so treat it as missing.
  const match = req?.matches.find((m) => m.supplierId === sup.id)
  if (!req || !match) throw new MarketError("not_found", "Request not found.")
  if (match.declinedAt) throw new MarketError("conflict", "You declined this request.")
  if (!["open", "partially_awarded"].includes(req.status) || Date.parse(req.closesAt) < Date.parse(now)) throw new MarketError("conflict", "This request is no longer accepting quotations.")
  const line = req.lines.find((l) => l.id === input.lineId)
  if (!line) throw new MarketError("not_found", "Part line not found.")
  if (line.awardedQuoteId) throw new MarketError("conflict", "This part has already been awarded.")
  if (line.qualities.length && !line.qualities.includes(input.quality)) throw new MarketError("invalid", "The buyer did not accept this part quality.")
  if (input.quality === "used" && input.availability !== "in_stock") throw new MarketError("invalid", "Used parts must be physically in stock.")

  let inventoryItemId: string | null = null
  if (input.inventoryItemId) {
    const item = s.inventory.find((i) => i.id === input.inventoryItemId && i.supplierId === sup.id)
    if (!item) throw new MarketError("not_found", "Inventory item not found.")
    if (input.availability === "in_stock" && item.quantity - item.reserved < line.quantity) throw new MarketError("invalid", `Only ${item.quantity - item.reserved} in stock.`)
    inventoryItemId = item.id
  } else if (input.availability === "in_stock") throw new MarketError("invalid", "Link an inventory item to quote as in stock.")

  const partNumber = normalisePart(input.partNumber)
  const existing = s.quotes.find((q) => q.lineId === line.id && q.supplierId === sup.id && q.status === "active" && q.partNumber === partNumber && q.quality === input.quality)
  if (s.config.membershipsEnabled && !existing) {
    const plan = s.config.plans.find((p) => p.id === (s.config.supplierPlans[sup.id] ?? "plan-basic"))
    const active = s.quotes.filter((q) => q.supplierId === sup.id && q.status === "active").length
    if (plan?.maxActiveQuotes != null && active >= plan.maxActiveQuotes) throw new MarketError("forbidden", `Your ${plan.name} membership allows ${plan.maxActiveQuotes} active quotations.`)
  }
  const fields = {
    partNumber, brand: input.brand.trim(), quality: input.quality, unitPrice: round2(input.unitPrice), quantity: line.quantity, deliveryFee: round2(input.deliveryFee),
    warrantyMonths: input.warrantyMonths, availability: input.availability, leadTimeDays: input.availability === "in_stock" ? Math.min(input.leadTimeDays, 2) : input.leadTimeDays,
    inventoryItemId, notes: input.notes.trim(), updatedAt: now,
  }
  if (existing) {
    Object.assign(existing, fields, { version: existing.version + 1 })
    return { quote: existing, revised: true }
  }
  const quote: MarketQuote = { id: nextId("MQ", 5000), requestId: req.id, lineId: line.id, supplierId: sup.id, ...fields, status: "active", validUntil: req.closesAt, createdAt: now, version: 1 }
  s.quotes.push(quote)
  return { quote, revised: false }
}

export function withdrawQuote(id: string, actor: NetworkActor) {
  const sup = supplierForOrg(actor.orgId)
  const q = market().quotes.find((x) => x.id === id && x.supplierId === sup?.id)
  if (!q) throw new MarketError("not_found", "Quotation not found.")
  if (q.status !== "active") throw new MarketError("conflict", "Only active quotations can be withdrawn.")
  q.status = "withdrawn"
}

const round2 = (n: number) => Math.round(n * 100) / 100

export interface ComparedQuote {
  quote: MarketQuote
  supplier: Supplier
  landedTotal: number
  eta: string
  score: number
  recommended: boolean
  reasons: string[]
  flags: string[]
}

/**
 * Compare every active quote for a line with the existing scoring engine so
 * marketplace awards use the same AI intelligence as Supplier Selection.
 */
export function compareLine(req: MarketRequest, lineId: string, weights: ScoringWeights = DEFAULT_WEIGHTS, now = new Date().toISOString()): ComparedQuote[] {
  const s = market()
  const quotes = s.quotes.filter((q) => q.lineId === lineId && ["active", "accepted"].includes(q.status))
  if (!quotes.length) return []
  const asQuotation = (q: MarketQuote): Quotation => ({ id: q.id, requestId: q.requestId, supplierId: q.supplierId, partNumber: q.partNumber, brand: q.brand, quality: q.quality, price: q.unitPrice, currency: "AED", leadTimeDays: q.leadTimeDays, warrantyMonths: q.warrantyMonths, createdAt: q.createdAt, confidential: true })
  const ranked = rankOffers(quotes.map(asQuotation), s.suppliers, weights)
  const priceAlerts = detectSuspiciousPrices([...QUOTES, ...quotes.map(asQuotation)])
  const best = ranked.find((o) => !o.blocked)?.quotation.id
  return ranked.map((o) => {
    const q = quotes.find((x) => x.id === o.quotation.id)!
    const flags = priceAlerts.filter((a) => a.id === `price-${q.id}`).map((a) => a.detail)
    if (o.blocked) flags.push(o.blocked)
    return {
      quote: q, supplier: o.supplier, landedTotal: round2(q.unitPrice * q.quantity + q.deliveryFee),
      eta: new Date(Date.parse(now) + q.leadTimeDays * 86_400_000).toISOString(), score: Math.round(o.total * 100) / 100,
      recommended: o.quotation.id === best && flags.length === 0, reasons: o.reasons, flags,
    }
  })
}

/* ───────────────────────────── Orders ───────────────────────────── */

export function acceptQuotes(requestId: string, quoteIds: string[], actor: NetworkActor, now = new Date().toISOString()): PurchaseOrder[] {
  const s = market()
  if (!["workshop_owner", "parts_manager", "customer"].includes(actor.role)) throw new MarketError("forbidden", "Your role cannot accept quotations.")
  const req = s.requests.find((r) => r.id === requestId && r.buyerOrgId === actor.orgId)
  if (!req) throw new MarketError("not_found", "Request not found.")
  if (!["open", "partially_awarded"].includes(req.status)) throw new MarketError("conflict", "This request is closed.")
  const ids = [...new Set(quoteIds)]
  if (!ids.length) throw new MarketError("invalid", "Choose at least one quotation.")
  const chosen = ids.map((id) => s.quotes.find((q) => q.id === id && q.requestId === req.id))
  if (chosen.some((q) => !q)) throw new MarketError("not_found", "Quotation not found.")
  const quotes = chosen as MarketQuote[]
  const lineIds = new Set<string>()
  for (const q of quotes) {
    if (q.status !== "active") throw new MarketError("conflict", `Quotation ${q.id} is no longer available (${q.status}).`)
    if (Date.parse(q.validUntil) < Date.parse(now)) throw new MarketError("conflict", `Quotation ${q.id} has expired.`)
    if (lineIds.has(q.lineId)) throw new MarketError("invalid", "Choose one quotation per part.")
    lineIds.add(q.lineId)
    if (req.lines.find((l) => l.id === q.lineId)?.awardedQuoteId) throw new MarketError("conflict", "A part in your selection was already awarded.")
    if (q.inventoryItemId) {
      const item = s.inventory.find((i) => i.id === q.inventoryItemId)!
      if (item.quantity - item.reserved < q.quantity) throw new MarketError("conflict", `${q.partNumber} is no longer in stock at that supplier.`)
    }
  }
  // All checks passed — apply the award atomically.
  for (const q of quotes) {
    if (q.inventoryItemId) s.inventory.find((i) => i.id === q.inventoryItemId)!.reserved += q.quantity
    q.status = "accepted"
    req.lines.find((l) => l.id === q.lineId)!.awardedQuoteId = q.id
    for (const other of s.quotes) if (other.lineId === q.lineId && other.id !== q.id && other.status === "active") other.status = "not_selected"
  }
  req.status = req.lines.every((l) => l.awardedQuoteId) ? "awarded" : "partially_awarded"

  const bySupplier = new Map<string, MarketQuote[]>()
  for (const q of quotes) bySupplier.set(q.supplierId, [...(bySupplier.get(q.supplierId) ?? []), q])
  const orders: PurchaseOrder[] = []
  for (const [supplierId, qs] of bySupplier) {
    const subtotal = round2(qs.reduce((a, q) => a + q.unitPrice * q.quantity, 0))
    const deliveryFee = round2(qs.reduce((a, q) => a + q.deliveryFee, 0))
    const vat = round2((subtotal + deliveryFee) * VAT_RATE)
    const pct = commissionPct(supplierId)
    const needsCustomer = !!req.customerOrgId
    const id = nextId("PO", 7000)
    const order: PurchaseOrder = {
      id, poNumber: `SWX-${id}`, requestId: req.id, buyerOrgId: req.buyerOrgId, customerOrgId: req.customerOrgId ?? (actor.role === "customer" ? actor.orgId : null), supplierId,
      jobCardId: req.jobCardId, vin: req.vehicle.vin,
      lines: qs.map((q) => ({ quoteId: q.id, lineId: q.lineId, description: req.lines.find((l) => l.id === q.lineId)!.description || q.partNumber, partNumber: q.partNumber, brand: q.brand, quality: q.quality, quantity: q.quantity, unitPrice: q.unitPrice, warrantyMonths: q.warrantyMonths, inventoryItemId: q.inventoryItemId })),
      subtotal, deliveryFee, vat, total: round2(subtotal + deliveryFee + vat), commissionPct: pct, commission: round2(subtotal * pct / 100),
      status: needsCustomer ? "pending_customer_approval" : "placed", shipment: null, invoice: null, receipt: null, passportIds: [], transactionId: null,
      events: [{ at: now, actor: actor.name, status: needsCustomer ? "pending_customer_approval" : "placed", note: `Accepted ${qs.map((q) => q.id).join(", ")}` }], createdAt: now, version: 1,
    }
    s.orders.unshift(order)
    orders.push(order)
    queueCrmSync("purchase_order", order.buyerOrgId, order.id, { poNumber: order.poNumber, supplierId: order.supplierId, total: order.total, status: order.status }, now)
    if (order.jobCardId) queueCrmSync("job_card_link", order.buyerOrgId, `${order.jobCardId}:${order.id}`, { jobCardId: order.jobCardId, orderId: order.id }, now)
  }
  return orders
}

export function commissionPct(supplierId: string): number {
  const c = market().config
  if (!c.commissionsEnabled) return 0
  if (c.membershipsEnabled) {
    const plan = c.plans.find((p) => p.id === c.supplierPlans[supplierId])
    if (plan) return plan.commissionPct
  }
  return c.defaultCommissionPct
}

function releaseReservation(order: PurchaseOrder, consume: boolean) {
  const s = market()
  for (const l of order.lines) {
    const item = l.inventoryItemId ? s.inventory.find((i) => i.id === l.inventoryItemId) : null
    if (!item) continue
    item.reserved = Math.max(0, item.reserved - l.quantity)
    if (consume) item.quantity = Math.max(0, item.quantity - l.quantity)
  }
}

function reopenLines(order: PurchaseOrder) {
  const s = market()
  const req = s.requests.find((r) => r.id === order.requestId)
  if (!req) return
  for (const l of order.lines) {
    const line = req.lines.find((x) => x.id === l.lineId)
    if (line) line.awardedQuoteId = null
    const q = s.quotes.find((x) => x.id === l.quoteId)
    if (q) q.status = "withdrawn"
    for (const other of s.quotes) if (other.lineId === l.lineId && other.status === "not_selected" && Date.parse(other.validUntil) > Date.now()) other.status = "active"
  }
  req.status = req.lines.some((l) => l.awardedQuoteId) ? "partially_awarded" : "open"
}

function guardVersion(o: PurchaseOrder, expected: number) {
  if (o.version !== expected) throw new MarketError("conflict", "This order was updated by someone else. Reload and try again.")
}

function step(o: PurchaseOrder, to: PurchaseOrder["status"], actor: NetworkActor, note: string, now: string) {
  o.status = to
  o.version += 1
  o.events.push({ at: now, actor: actor.name, status: to, note })
}

export type OrderAction =
  | { type: "customer_approve" }
  | { type: "customer_decline"; reason: string }
  | { type: "confirm" }
  | { type: "invoice" }
  | { type: "ship"; carrier: string; trackingRef: string; eta: string | null }
  | { type: "receive"; result: "correct" | "incorrect"; note: string; serials: Record<string, string[]> }
  | { type: "cancel"; reason: string }

const ROLE_SIDE = { buyer: ["workshop_owner", "parts_manager", "customer"], supplier: ["supplier_admin", "supplier_staff"] }

export function orderParty(o: PurchaseOrder, actor: NetworkActor): "buyer" | "supplier" | "customer" | "admin" | null {
  if (actor.role === "swurx_admin") return "admin"
  if (actor.orgId === o.buyerOrgId) return "buyer"
  if (actor.orgId === o.customerOrgId) return "customer"
  if (supplierRecord(o.supplierId)?.orgId === actor.orgId) return "supplier"
  return null
}

/** Suppliers never see an order until the customer has approved it. */
export function canSeeOrder(o: PurchaseOrder, actor: NetworkActor) {
  const party = orderParty(o, actor)
  if (party === "supplier") return !["pending_customer_approval", "declined"].includes(o.status)
  return party !== null
}

export function applyOrderAction(orderId: string, action: OrderAction, actor: NetworkActor, expectedVersion: number, now = new Date().toISOString()): PurchaseOrder {
  const s = market()
  const o = s.orders.find((x) => x.id === orderId)
  if (!o || !canSeeOrder(o, actor)) throw new MarketError("not_found", "Order not found.")
  const party = orderParty(o, actor)
  guardVersion(o, expectedVersion)
  const need = (p: string[], statuses: OrderStatus[], roles?: string[]) => {
    if (!p.includes(party ?? "")) throw new MarketError("forbidden", "You cannot perform this action on this order.")
    if (roles && !roles.includes(actor.role)) throw new MarketError("forbidden", "Your role cannot perform this action.")
    if (!statuses.includes(o.status)) throw new MarketError("conflict", `Not possible while the order is ${o.status.replace(/_/g, " ")}.`)
  }
  switch (action.type) {
    case "customer_approve":
      need(["customer", "buyer"], ["pending_customer_approval"], ["customer"])
      step(o, "placed", actor, "Customer approved the parts and price", now)
      queueCrmSync("customer_approval", o.buyerOrgId, o.id, { jobCardId: o.jobCardId, total: o.total, approvedBy: actor.userId }, now)
      break
    case "customer_decline":
      need(["customer", "buyer"], ["pending_customer_approval"], ["customer"])
      releaseReservation(o, false)
      reopenLines(o)
      step(o, "declined", actor, action.reason || "Customer declined", now)
      break
    case "confirm":
      need(["supplier"], ["placed"], ROLE_SIDE.supplier)
      step(o, "confirmed", actor, "Supplier confirmed availability", now)
      break
    case "invoice": {
      need(["supplier"], ["confirmed"], ["supplier_admin"])
      if (o.invoice) throw new MarketError("duplicate", "An invoice was already issued for this order.")
      const number = `${o.supplierId.slice(4, 7).toUpperCase()}-INV-${o.id.slice(3)}`
      const fingerprint = invoiceFingerprint(o.supplierId, number, o.total)
      if (s.orders.some((x) => x.invoice?.fingerprint === fingerprint) || state().transactions.some((t) => invoiceFingerprint(t.supplierId, t.invoiceNumber, t.amount) === fingerprint)) throw new MarketError("duplicate", "An identical invoice already exists.")
      o.invoice = { number, issuedAt: now, amount: o.total, fingerprint }
      queueCrmSync("supplier_invoice", o.buyerOrgId, number, { orderId: o.id, supplierId: o.supplierId, amount: o.total, vat: o.vat }, now)
      o.version += 1
      o.events.push({ at: now, actor: actor.name, status: "invoice", note: `Invoice ${number} issued for AED ${o.total.toFixed(2)}` })
      break
    }
    case "ship":
      need(["supplier"], ["confirmed"], ROLE_SIDE.supplier)
      if (!o.invoice) throw new MarketError("invalid", "Issue the invoice before dispatch so the buyer can check the delivery against it.")
      o.shipment = { carrier: action.carrier, trackingRef: action.trackingRef, eta: action.eta }
      step(o, "shipped", actor, `Dispatched via ${action.carrier} (${action.trackingRef})`, now)
      break
    case "receive":
      need(["buyer"], ["shipped"], ["workshop_owner", "parts_manager", "customer"])
      o.receipt = { result: action.result, note: action.note, at: now }
      releaseReservation(o, true)
      recordTransaction(o, action.result, now)
      if (action.result === "correct") {
        o.passportIds = createPassports(o, action.serials, actor, now)
        queueCrmSync("inventory_receipt", o.buyerOrgId, o.id, { lines: o.lines.map((l) => ({ partNumber: l.partNumber, quantity: l.quantity })), passportIds: o.passportIds }, now)
      }
      step(o, "delivered", actor, action.result === "correct" ? `Received and checked. ${o.passportIds.length} parts passport(s) issued.` : `Wrong part received: ${action.note}`, now)
      break
    case "cancel":
      need(["buyer", "supplier", "admin"], ["pending_customer_approval", "placed", "confirmed"])
      releaseReservation(o, false)
      reopenLines(o)
      step(o, "cancelled", actor, action.reason || "Cancelled", now)
      break
  }
  return o
}

function recordTransaction(o: PurchaseOrder, delivered: "correct" | "incorrect", now: string) {
  const net = state()
  const sup = supplierRecord(o.supplierId)!
  const id = `TX-M${o.id.slice(3)}`
  if (net.transactions.some((t) => t.id === id)) return
  const tx: MarketplaceTransaction = {
    id, orgId: o.buyerOrgId, supplierId: o.supplierId, jobCardId: o.jobCardId ?? o.poNumber, partNumber: o.lines.map((l) => l.partNumber).join(","),
    amount: o.total, cost: o.subtotal, commission: o.commission, invoiceNumber: o.invoice?.number ?? o.poNumber, invoiceHash: o.invoice?.fingerprint ?? sha(o.id),
    status: delivered === "correct" ? "pending" : "disputed", delivered, createdAt: now,
  }
  net.transactions.push(tx)
  o.transactionId = id
  const qty = o.lines.reduce((a, l) => a + l.quantity, 0)
  sup.stats.ordersDelivered += 1
  sup.stats.partsSupplied += qty
  const promised = Math.max(...o.lines.map((l) => s_leadTime(l.quoteId)))
  if (Date.parse(now) - Date.parse(o.createdAt) <= (promised + 1) * 86_400_000) sup.stats.ordersOnTime += 1
  if (delivered === "incorrect") sup.stats.incorrectParts += qty
}

const s_leadTime = (quoteId: string) => market().quotes.find((q) => q.id === quoteId)?.leadTimeDays ?? 0

const supplierDeclared = (label: string): Provenance => ({ kind: "supplier_declared", label, confidence: "medium", checkedAt: new Date().toISOString() })

/** Warranty terms the supplier offered on the accepted quote, unless an existing documented policy already covers the part. */
function quoteBackedPolicy(o: PurchaseOrder, line: PurchaseOrder["lines"][number], passport: PartPassport): WarrantyPolicy | null {
  if (line.warrantyMonths <= 0) return null
  const covered = [...POLICIES, ...market().policies].some((p) => p.active && p.supplierId === o.supplierId && ["supplier", "manufacturer", "used_parts"].includes(p.type) &&
    (!p.appliesTo.partNumber || normalisePart(p.appliesTo.partNumber) === line.partNumber) && (!p.appliesTo.brand || p.appliesTo.brand === passport.manufacturer.value) && (!p.appliesTo.quality || p.appliesTo.quality === passport.quality))
  if (covered) return null
  const id = `WP-Q-${line.quoteId}`
  const existing = market().policies.find((p) => p.id === id)
  if (existing) return existing
  const policy: WarrantyPolicy = {
    id, type: line.quality === "used" ? "used_parts" : "supplier", issuer: supplierRecord(o.supplierId)!.name, supplierId: o.supplierId, appliesTo: { partNumber: line.partNumber },
    months: line.warrantyMonths, mileageKm: null, startsOn: "delivery", exclusions: ["Incorrect installation", "Accident damage or misuse"], conditions: [`As quoted on ${line.quoteId}`, "Original invoice retained"], documentation: null, active: true,
  }
  market().policies.push(policy)
  return policy
}

function createPassports(o: PurchaseOrder, serials: Record<string, string[]>, actor: NetworkActor, now: string): string[] {
  const net = state()
  const sup = supplierRecord(o.supplierId)!
  const ids: string[] = []
  for (const line of o.lines) {
    const n = Math.min(line.quantity, MAX_PASSPORTS_PER_LINE)
    const lineSerials = (serials[line.lineId] ?? []).map((x) => x.trim()).filter(Boolean)
    for (let i = 0; i < n; i++) {
      const seq = 300 + net.passports.length
      const id = `SWX-P-${String(seq).padStart(6, "0")}`
      const serial = lineSerials[i] ?? null
      const p: PartPassport = {
        id, publicToken: passportToken(id), ownerOrgId: o.buyerOrgId, customerId: o.customerOrgId ?? o.buyerOrgId, jobCardId: o.jobCardId ?? o.poNumber,
        description: line.description, oemNumber: { value: line.partNumber, source: supplierDeclared(`Supplier quotation ${line.quoteId}`) },
        manufacturer: { value: line.brand, source: supplierDeclared(`Supplier invoice ${o.invoice?.number ?? o.poNumber}`) },
        serialOrBatch: serial ? { value: serial, source: { kind: "crm_record", label: `Recorded at goods receipt by ${actor.name}`, confidence: "medium", checkedAt: now } } : null,
        countryOfOrigin: null, supplierId: o.supplierId, condition: line.quality === "used" ? "used" : "new", quality: line.quality,
        purchaseInvoiceId: o.invoice?.number ?? o.poNumber, purchasePrice: line.unitPrice, installedAt: null, vin: o.vin ?? "", installMileageKm: null,
        workshop: orgName(o.buyerOrgId), photos: [],
        // Never "independently verified" from a marketplace purchase alone: that needs a manufacturer check or SWURX inspection.
        authenticity: serial ? "supplier_declared" : "unverified",
        certificates: [], recall: null,
        history: [
          { at: o.createdAt, type: "purchased", actorOrgId: o.buyerOrgId, note: `${o.poNumber} from ${sup.name}` },
          { at: now, type: "delivered", actorOrgId: sup.orgId, note: `Received against ${o.invoice?.number ?? o.poNumber}` },
        ],
      }
      const quotePolicy = quoteBackedPolicy(o, line, p)
      p.certificates = generateCertificates(p, [...POLICIES, ...(quotePolicy ? [quotePolicy] : [])], { type: "delivery", at: now, mileageKm: null }, signer)
      if (p.certificates.length) p.history.push({ at: now, type: "warranty_issued", actorOrgId: "org-swurx", note: `${p.certificates.length} delivery-start warranty certificate(s)` })
      net.passports.unshift(p)
      ids.push(id)
    }
  }
  return ids
}

export function recordInspection(passportId: string, passed: boolean, note: string, actor: NetworkActor, now = new Date().toISOString()) {
  const p = state().passports.find((x) => x.id === passportId && x.ownerOrgId === actor.orgId)
  if (!p) throw new MarketError("not_found", "Part not found.")
  if (!["workshop_owner", "parts_manager", "technician"].includes(actor.role)) throw new MarketError("forbidden", "Your role cannot record inspections.")
  if (p.history.some((h) => h.type === "inspected")) throw new MarketError("duplicate", "Incoming inspection already recorded.")
  p.history.push({ at: now, type: "inspected", actorOrgId: actor.orgId, note: `${passed ? "Passed" : "Failed"} incoming quality control${note ? `: ${note}` : ""}` })
  const sup = supplierRecord(p.supplierId)
  if (sup) {
    sup.stats.qualityInspections += 1
    if (passed) sup.stats.qualityInspectionsPassed += 1
  }
  if (!passed) p.authenticity = "flagged_for_investigation"
}

export function recordInstallation(passportId: string, input: { vin: string; mileageKm: number; technician: string; at: string }, actor: NetworkActor): PartPassport {
  const net = state()
  const p = net.passports.find((x) => x.id === passportId)
  if (!p || p.ownerOrgId !== actor.orgId) throw new MarketError("not_found", "Part not found.")
  if (!["workshop_owner", "parts_manager", "technician", "service_advisor"].includes(actor.role)) throw new MarketError("forbidden", "Only workshop staff record installations.")
  if (p.installedAt) throw new MarketError("duplicate", "Installation already recorded — warranty is already active.")
  const vin = checkVin(input.vin)
  if (!vin.valid) throw new MarketError("invalid", vin.note)
  if (p.vin && p.vin !== vin.vin) throw new MarketError("invalid", "VIN does not match the vehicle this part was ordered for.")
  if (Date.parse(input.at) > Date.now() + 3_600_000) throw new MarketError("invalid", "Installation date cannot be in the future.")
  p.vin = vin.vin
  p.installedAt = input.at
  queueCrmSync("warranty_certificate", p.ownerOrgId, p.id, { jobCardId: p.jobCardId, installedAt: input.at, mileageKm: input.mileageKm })
  p.installMileageKm = input.mileageKm
  p.history.push({ at: input.at, type: "installed", actorOrgId: actor.orgId, note: `Installed by ${input.technician} at ${input.mileageKm.toLocaleString("en-GB")} km` })
  const quotePolicies = market().policies.filter((x) => x.supplierId === p.supplierId)
  const certs = generateCertificates(p, [...POLICIES, ...quotePolicies], { type: "installation", at: input.at, mileageKm: input.mileageKm }, signer)
  p.certificates = [...p.certificates, ...certs]
  if (certs.length) p.history.push({ at: input.at, type: "warranty_issued", actorOrgId: "org-swurx", note: `${certs.length} installation-start warranty certificate(s) activated` })
  const order = market().orders.find((o) => o.passportIds.includes(p.id))
  if (order && order.status === "delivered" && order.passportIds.every((id) => net.passports.find((x) => x.id === id)?.installedAt)) {
    order.status = "completed"
    order.version += 1
    order.events.push({ at: input.at, actor: actor.name, status: "completed", note: "All parts installed — warranties active" })
  }
  return p
}
