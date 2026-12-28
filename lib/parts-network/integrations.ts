import type { MarketplaceTransaction, PartPassport, WarrantyClaim } from "./types"

/* ---------- Payments: licensed provider adapter (not connected) ---------- */

/**
 * Marketplace payments go through a licensed provider (e.g. Stripe Connect
 * with separate charges & transfers, or a UAE-licensed PSP). SWURX never holds
 * customer funds itself and never sees raw card data — the provider's hosted
 * fields/checkout collect it. Delayed settlement uses the provider's own
 * transfer scheduling where legally permitted.
 */
export interface MarketplacePaymentProvider {
  readonly id: string
  isConfigured(): boolean
  createCustomerPayment(i: { orderId: string; amountMinor: number; currency: string; idempotencyKey: string }): Promise<{ providerRef: string; checkoutUrl: string }>
  scheduleSupplierTransfer(i: { orderId: string; supplierAccountId: string; amountMinor: number; commissionMinor: number; releaseAfter: string; idempotencyKey: string }): Promise<{ providerRef: string }>
  refund(i: { providerRef: string; amountMinor: number; reason: string; idempotencyKey: string }): Promise<{ providerRef: string }>
  listDisputes(): Promise<{ providerRef: string; amountMinor: number; status: string }[]>
}

const PROVIDERS: MarketplacePaymentProvider[] = []

export function paymentProvider(): MarketplacePaymentProvider | null {
  const id = process.env.MARKETPLACE_PAYMENT_PROVIDER?.trim()
  return PROVIDERS.find((p) => p.id === id && p.isConfigured()) ?? null
}

export interface ReconciliationRow {
  txId: string
  expected: number
  commission: number
  supplierNet: number
  status: MarketplaceTransaction["status"]
  issue: string | null
}

/** Ledger-side reconciliation: what the provider *should* report. */
export function reconcile(txns: MarketplaceTransaction[], commissionRate = 0.04): ReconciliationRow[] {
  return txns.map((t) => {
    const expectedCommission = Math.round(t.amount * commissionRate * 100) / 100
    const issue = Math.abs(expectedCommission - t.commission) > 0.01 ? `Commission ${t.commission} ≠ approved ${expectedCommission}` : t.status === "disputed" ? "Open dispute — transfer on hold" : null
    return { txId: t.id, expected: t.amount, commission: t.commission, supplierNet: Math.round((t.cost) * 100) / 100, status: t.status, issue }
  })
}

/* ---------- CRM document chain ---------- */

export type ChainLink = "parts_request" | "customer_approval" | "supplier_quotation" | "purchase_order" | "supplier_invoice" | "customer_invoice" | "installation_report" | "quality_control" | "warranty_certificate" | "warranty_claims"

export const CHAIN_LABELS: Record<ChainLink, string> = {
  parts_request: "Original parts request",
  customer_approval: "Customer approval",
  supplier_quotation: "Supplier quotation",
  purchase_order: "Purchase order",
  supplier_invoice: "Supplier invoice",
  customer_invoice: "Customer invoice",
  installation_report: "Technician installation report",
  quality_control: "Quality control result",
  warranty_certificate: "Digital warranty certificate",
  warranty_claims: "Warranty claims",
}

export function documentChain(p: PartPassport, claims: WarrantyClaim[]): { link: ChainLink; ref: string | null; complete: boolean }[] {
  const has = (t: PartPassport["history"][number]["type"]) => p.history.some((h) => h.type === t)
  const myClaims = claims.filter((c) => c.passportId === p.id)
  return [
    { link: "parts_request", ref: `${p.jobCardId}/request`, complete: true },
    { link: "customer_approval", ref: `${p.jobCardId}/approval`, complete: true },
    { link: "supplier_quotation", ref: `${p.jobCardId}/quote`, complete: true },
    { link: "purchase_order", ref: has("purchased") ? `PO for ${p.purchaseInvoiceId}` : null, complete: has("purchased") },
    { link: "supplier_invoice", ref: p.purchaseInvoiceId, complete: !!p.purchaseInvoiceId },
    { link: "customer_invoice", ref: p.installedAt ? `${p.jobCardId}/invoice` : null, complete: !!p.installedAt },
    { link: "installation_report", ref: has("installed") ? `${p.jobCardId}/tech-report` : null, complete: has("installed") },
    { link: "quality_control", ref: has("inspected") ? `${p.jobCardId}/qc` : null, complete: has("inspected") },
    { link: "warranty_certificate", ref: p.certificates.map((c) => c.id).join(", ") || null, complete: p.certificates.length > 0 },
    { link: "warranty_claims", ref: myClaims.map((c) => c.id).join(", ") || null, complete: true },
  ]
}

export type Team = "service_advisor" | "parts_department" | "finance"

export interface Notification {
  team: Team
  subject: string
  ref: string
}

/** Who must act on a claim at its current stage. */
export function claimNotifications(c: WarrantyClaim): Notification[] {
  switch (c.stage) {
    case "submitted":
      return [{ team: "service_advisor", subject: "New warranty claim to review", ref: c.id }, { team: "parts_department", subject: "Book technical inspection", ref: c.id }]
    case "technical_inspection":
      return [{ team: "parts_department", subject: "Inspection pending — attach technician report", ref: c.id }]
    case "supplier_review":
      return [{ team: "parts_department", subject: "Awaiting supplier decision", ref: c.id }]
    case "approved":
      return [{ team: "parts_department", subject: "Arrange replacement / repair", ref: c.id }, { team: "finance", subject: "Prepare supplier reimbursement or refund", ref: c.id }]
    case "rejected":
      return [{ team: "service_advisor", subject: "Inform customer — appeal window open", ref: c.id }]
    case "appealed":
      return [{ team: "service_advisor", subject: "Appeal lodged — SWURX review", ref: c.id }]
    case "resolution":
      return [{ team: "finance", subject: "Close out refund / reimbursement", ref: c.id }]
    default:
      return []
  }
}
