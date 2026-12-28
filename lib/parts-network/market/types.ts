import type { NetworkRole, PartQuality, Provenance } from "../types"

export type AccountKind = "customer" | "garage" | "supplier" | "distributor"

export type RegistrationStatus = "pending" | "approved" | "rejected"

export interface Registration {
  id: string
  kind: AccountKind
  businessName: string
  contactName: string
  email: string
  phone: string
  city: string
  tradeLicence: string | null
  licenceExpiry: string | null
  /** Brands the business claims to be authorised for. Claims only, until a document is verified. */
  brands: string[]
  /** Hash + size of the uploaded licence document after content screening. The file itself is not kept in preview. */
  licenceDocument: { sha256: string; mime: string; bytes: number } | null
  status: RegistrationStatus
  submittedAt: string
  submittedBy: string
  decidedAt: string | null
  decidedBy: string | null
  decisionNote: string | null
  /** Set once approved: the organisation and login persona created for it. */
  orgId: string | null
  personaId: string | null
}

export interface Vehicle {
  vin: string | null
  make: string
  model: string
  year: number | null
  engine: string | null
}

export interface RequestLine {
  id: string
  description: string
  oemNumber: string | null
  quantity: number
  /** Empty means any quality is acceptable. */
  qualities: PartQuality[]
  notes: string
  /** Catalog lookup result. `null` means no catalog match — never guessed. */
  catalogMatch: { description: string; source: Provenance } | null
  awardedQuoteId: string | null
}

export type RequestStatus = "open" | "partially_awarded" | "awarded" | "cancelled"

export interface MarketRequest {
  id: string
  buyerOrgId: string
  createdBy: string
  /** Optional CRM job card reference this request is raised for. */
  jobCardId: string | null
  /** When set, orders need this customer's approval before suppliers see them. */
  customerOrgId: string | null
  vehicle: Vehicle
  vinCheck: { valid: boolean; source: Provenance; note: string } | null
  lines: RequestLine[]
  photos: { sha256: string; mime: string; bytes: number; dataUrl: string }[]
  status: RequestStatus
  matches: SupplierMatch[]
  createdAt: string
  closesAt: string
  idempotencyKey: string
}

export interface SupplierMatch {
  supplierId: string
  reasons: string[]
  notifiedAt: string
  /** Set when the supplier declines; they can no longer quote on this request. */
  declinedAt?: string | null
}

export type Availability = "in_stock" | "to_order" | "backorder"
export type QuoteStatus = "active" | "withdrawn" | "accepted" | "not_selected" | "expired"

export interface MarketQuote {
  id: string
  requestId: string
  lineId: string
  supplierId: string
  partNumber: string
  brand: string
  quality: PartQuality
  unitPrice: number
  quantity: number
  deliveryFee: number
  warrantyMonths: number
  availability: Availability
  leadTimeDays: number
  inventoryItemId: string | null
  notes: string
  status: QuoteStatus
  validUntil: string
  createdAt: string
  updatedAt: string
  version: number
}

export type OrderStatus =
  | "pending_customer_approval"
  | "placed"
  | "confirmed"
  | "shipped"
  | "delivered"
  | "completed"
  | "declined"
  | "cancelled"

export interface OrderLine {
  quoteId: string
  lineId: string
  description: string
  partNumber: string
  brand: string
  quality: PartQuality
  quantity: number
  unitPrice: number
  warrantyMonths: number
  inventoryItemId: string | null
}

export interface OrderEvent {
  at: string
  actor: string
  status: OrderStatus | "note" | "invoice" | "inspection" | "installation"
  note: string
}

export interface PurchaseOrder {
  id: string
  poNumber: string
  requestId: string
  buyerOrgId: string
  customerOrgId: string | null
  supplierId: string
  jobCardId: string | null
  vin: string | null
  lines: OrderLine[]
  subtotal: number
  deliveryFee: number
  vat: number
  total: number
  /** Platform commission. 0 unless commissions are switched on by an administrator. */
  commission: number
  commissionPct: number
  status: OrderStatus
  shipment: { carrier: string; trackingRef: string; eta: string | null } | null
  invoice: { number: string; issuedAt: string; amount: number; fingerprint: string } | null
  receipt: { result: "correct" | "incorrect"; note: string; at: string } | null
  passportIds: string[]
  transactionId: string | null
  events: OrderEvent[]
  createdAt: string
  version: number
}

export interface InventoryItem {
  id: string
  supplierId: string
  partNumber: string
  brand: string
  description: string
  quality: PartQuality
  unitPrice: number
  quantity: number
  reserved: number
  warrantyMonths: number
  leadTimeDays: number
  makes: string[]
  updatedAt: string
}

export type Channel = "in_app" | "email" | "whatsapp"

export interface MarketNotification {
  id: string
  orgId: string
  channel: Channel
  subject: string
  body: string
  link: string | null
  /** `simulated` = recorded by the preview adapter, nothing was sent. */
  delivery: "delivered" | "simulated" | "sent" | "failed"
  createdAt: string
  readAt: string | null
}

export interface MembershipPlan {
  id: string
  name: string
  monthlyFee: number
  commissionPct: number
  maxActiveQuotes: number | null
}

export interface MarketConfig {
  commissionsEnabled: boolean
  defaultCommissionPct: number
  membershipsEnabled: boolean
  plans: MembershipPlan[]
  supplierPlans: Record<string, string>
  quoteWindowHours: number
  updatedAt: string
  updatedBy: string
}

export interface CrmSyncRecord {
  id: string
  at: string
  kind: "job_card_link" | "purchase_order" | "supplier_invoice" | "customer_approval" | "inventory_receipt" | "warranty_certificate"
  orgId: string
  ref: string
  payload: string
  status: "queued_preview"
}

export interface Persona {
  userId: string
  name: string
  orgId: string
  role: NetworkRole
  mfaVerified: boolean
}
