import { ORGS, PERSONAS, SUPPLIERS } from "../demo-store"
import type { Organization, Supplier, WarrantyPolicy } from "../types"
import type {
  CrmSyncRecord,
  InventoryItem,
  MarketConfig,
  MarketNotification,
  MarketQuote,
  MarketRequest,
  Persona,
  PurchaseOrder,
  Registration,
} from "./types"

/**
 * Isolated preview store for the marketplace. Lives in server memory only and
 * never touches the CRM database. Organisations, personas and suppliers added
 * through registration live here, layered over the seeded demo directory.
 */
export interface MarketState {
  orgs: Organization[]
  personas: Persona[]
  suppliers: Supplier[]
  registrations: Registration[]
  requests: MarketRequest[]
  quotes: MarketQuote[]
  orders: PurchaseOrder[]
  inventory: InventoryItem[]
  notifications: MarketNotification[]
  crmOutbox: CrmSyncRecord[]
  /** Supplier warranty terms created from accepted quotations (quote-backed, not manufacturer-verified). */
  policies: WarrantyPolicy[]
  config: MarketConfig
  seq: Record<string, number>
}

const g = globalThis as unknown as { __swurxMarket?: MarketState }

const inv = (id: string, supplierId: string, partNumber: string, brand: string, description: string, quality: InventoryItem["quality"], unitPrice: number, quantity: number, warrantyMonths: number, leadTimeDays: number, makes: string[]): InventoryItem => ({
  id, supplierId, partNumber, brand, description, quality, unitPrice, quantity, reserved: 0, warrantyMonths, leadTimeDays, makes, updatedAt: "2026-12-20T08:00:00.000Z",
})

function seedInventory(): InventoryItem[] {
  return [
    inv("INV-1", "sup-gulf", "04465-60320", "Toyota", "Front brake pad set", "genuine", 640, 14, 12, 0, ["Toyota", "Lexus"]),
    inv("INV-2", "sup-gulf", "161A0-39015", "Toyota", "Water pump assembly", "genuine", 1180, 3, 12, 1, ["Toyota"]),
    inv("INV-3", "sup-gulf", "90919-02258", "Toyota", "Ignition coil", "genuine", 240, 22, 12, 0, ["Toyota", "Lexus"]),
    inv("INV-4", "sup-desert", "04465-60320", "Aisin", "Front brake pad set", "oem_supplier", 455, 30, 12, 1, ["Toyota"]),
    inv("INV-5", "sup-desert", "23100-3TA0A", "Denso", "Alternator", "oem_supplier", 1350, 4, 12, 2, ["Nissan"]),
    inv("INV-6", "sup-falcon", "04465-60320", "Generic", "Front brake pad set", "aftermarket", 210, 80, 3, 0, ["Toyota", "Nissan", "Lexus"]),
    inv("INV-7", "sup-falcon", "90919-02258", "Generic", "Ignition coil", "aftermarket", 85, 60, 3, 0, ["Toyota"]),
    inv("INV-8", "sup-reclaim", "161A0-39015", "Toyota", "Water pump (used, bench tested)", "used", 340, 2, 3, 1, ["Toyota"]),
  ]
}

export const DEFAULT_CONFIG: MarketConfig = {
  commissionsEnabled: false,
  defaultCommissionPct: 0,
  membershipsEnabled: false,
  plans: [
    { id: "plan-basic", name: "Basic", monthlyFee: 0, commissionPct: 0, maxActiveQuotes: 50 },
    { id: "plan-pro", name: "Professional", monthlyFee: 0, commissionPct: 0, maxActiveQuotes: null },
  ],
  supplierPlans: {},
  quoteWindowHours: 48,
  updatedAt: "2026-12-01T00:00:00.000Z",
  updatedBy: "system",
}

export function market(): MarketState {
  if (!g.__swurxMarket) {
    g.__swurxMarket = {
      orgs: ORGS.map((o) => ({ ...o })),
      personas: PERSONAS.map((p) => ({ ...p })),
      suppliers: SUPPLIERS.map((s) => ({ ...s, stats: { ...s.stats }, authorizedBrands: [...s.authorizedBrands], tradeLicence: { ...s.tradeLicence } })),
      registrations: [
        { id: "REG-1001", kind: "supplier", businessName: "Oasis Auto Spares", contactName: "Store manager (demo)", email: "oasis@example.invalid", phone: "+971500000101", city: "Ajman", tradeLicence: "AJM-TL-90021", licenceExpiry: "2026-12-31", brands: ["Toyota"], licenceDocument: null, status: "pending", submittedAt: "2026-12-26T11:00:00.000Z", submittedBy: "Self-registration", decidedAt: null, decidedBy: null, decisionNote: null, orgId: "org-sup-oasis", personaId: null },
      ],
      requests: [],
      quotes: [],
      orders: [],
      inventory: seedInventory(),
      notifications: [],
      crmOutbox: [],
      policies: [],
      config: { ...DEFAULT_CONFIG, plans: DEFAULT_CONFIG.plans.map((p) => ({ ...p })), supplierPlans: {} },
      seq: {},
    }
  }
  return g.__swurxMarket
}

export function resetMarketState() {
  g.__swurxMarket = undefined
}

export function nextId(prefix: string, start = 1000): string {
  const s = market()
  s.seq[prefix] = (s.seq[prefix] ?? start) + 1
  return `${prefix}-${s.seq[prefix]}`
}

export const allOrgs = () => market().orgs
export const allPersonas = () => market().personas
export const allSuppliers = () => market().suppliers
export const supplierForOrg = (orgId: string) => market().suppliers.find((s) => s.orgId === orgId) ?? null
export const supplierRecord = (id: string) => market().suppliers.find((s) => s.id === id) ?? null
export const orgName = (id: string) => market().orgs.find((o) => o.id === id)?.name ?? id
