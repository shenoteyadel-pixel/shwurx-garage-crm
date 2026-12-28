import { z } from "zod"
import type { CurrencyCode } from "@/lib/regions/catalog"

/**
 * live     – open to verified accounts in this country.
 * pilot    – open only to accounts on the pilot allowlist, with an order cap.
 * disabled – no requests, quotes or orders. Switching on needs a recorded owner approval.
 */
export type MarketPhase = "live" | "pilot" | "disabled"
export const MARKET_CODES = ["AE", "GB", "SA", "QA", "KW", "OM", "BH"] as const
export type MarketCode = (typeof MARKET_CODES)[number]
export type AccountType = "supplier" | "distributor" | "garage" | "wholesale_buyer"
export const ACCOUNT_TYPES: AccountType[] = ["supplier", "distributor", "garage", "wholesale_buyer"]

export interface TaxRule {
  id: string
  label: string
  ratePct: number
  appliesTo: "goods" | "shipping" | "all"
  /** True only after a tax adviser has confirmed this rule. Unconfirmed rules block final quotes. */
  confirmed: boolean
}

export interface ShippingMethod {
  id: string
  label: string
  carrier: string
  feeMinor: number
  currency: CurrencyCode
  etaDaysMin: number
  etaDaysMax: number
  /** Live carrier tracking integration id. null = tracking is entered by staff only. */
  trackingProvider: string | null
  crossBorder: boolean
}

export interface MarketApproval {
  approvedBy: string
  approvedAt: string
  note: string
}

export interface MarketConfig {
  code: MarketCode
  phase: MarketPhase
  currency: CurrencyCode
  accountTypes: AccountType[]
  taxRules: TaxRule[]
  shipping: ShippingMethod[]
  pilot: { allowlistOrgIds: string[]; maxOpenOrdersPerAccount: number } | null
  /** Required for any market that is not "disabled". */
  approval: MarketApproval | null
}

const taxRuleSchema = z.object({
  id: z.string().regex(/^[a-z0-9_-]{2,40}$/),
  label: z.string().trim().min(2).max(80),
  ratePct: z.number().min(0).max(50),
  appliesTo: z.enum(["goods", "shipping", "all"]),
  confirmed: z.boolean(),
})

const shippingSchema = z.object({
  id: z.string().regex(/^[a-z0-9_-]{2,40}$/),
  label: z.string().trim().min(2).max(80),
  carrier: z.string().trim().min(2).max(60),
  feeMinor: z.number().int().min(0).max(100_000_000),
  currency: z.enum(["AED", "SAR", "QAR", "KWD", "OMR", "BHD", "GBP", "EUR", "USD"]),
  etaDaysMin: z.number().int().min(0).max(90),
  etaDaysMax: z.number().int().min(0).max(120),
  trackingProvider: z.string().regex(/^[a-z0-9_-]{2,40}$/).nullable(),
  crossBorder: z.boolean(),
})

export const MarketConfigSchema = z.object({
  code: z.enum(MARKET_CODES),
  phase: z.enum(["live", "pilot", "disabled"]),
  currency: z.enum(["AED", "SAR", "QAR", "KWD", "OMR", "BHD", "GBP", "EUR", "USD"]),
  accountTypes: z.array(z.enum(["supplier", "distributor", "garage", "wholesale_buyer"])).max(4),
  taxRules: z.array(taxRuleSchema).max(10),
  shipping: z.array(shippingSchema).max(20),
  pilot: z.object({
    allowlistOrgIds: z.array(z.string().uuid()).max(500),
    maxOpenOrdersPerAccount: z.number().int().min(1).max(1000),
  }).nullable(),
  approval: z.object({
    approvedBy: z.string().trim().min(2).max(120),
    approvedAt: z.string().datetime(),
    note: z.string().trim().max(500),
  }).nullable(),
})

export class MarketConfigError extends Error {}

/** Starting point for staging: UAE live, UK as a controlled pilot, other GCC markets off. */
export function defaultMarkets(): MarketConfig[] {
  const off = (code: MarketCode, currency: CurrencyCode): MarketConfig => ({
    code, phase: "disabled", currency, accountTypes: [], taxRules: [], shipping: [], pilot: null, approval: null,
  })
  return [
    {
      code: "AE",
      phase: "live",
      currency: "AED",
      accountTypes: [...ACCOUNT_TYPES],
      taxRules: [{ id: "ae-vat", label: "UAE VAT", ratePct: 5, appliesTo: "all", confirmed: false }],
      shipping: [],
      pilot: null,
      approval: { approvedBy: "system (existing UAE operation)", approvedAt: "2026-12-01T00:00:00.000Z", note: "UAE was already operational before Phase 5." },
    },
    {
      code: "GB",
      phase: "pilot",
      currency: "GBP",
      accountTypes: ["supplier", "distributor", "wholesale_buyer"],
      taxRules: [{ id: "gb-vat", label: "UK VAT", ratePct: 20, appliesTo: "all", confirmed: false }],
      shipping: [],
      pilot: { allowlistOrgIds: [], maxOpenOrdersPerAccount: 5 },
      approval: null,
    },
    off("SA", "SAR"), off("QA", "QAR"), off("KW", "KWD"), off("OM", "OMR"), off("BH", "BHD"),
  ]
}

/** Validates one market. Any market that is switched on must carry a recorded owner approval. */
export function validateMarket(raw: unknown): MarketConfig {
  const m = MarketConfigSchema.parse(raw) as MarketConfig
  if (m.phase !== "disabled" && !m.approval) {
    throw new MarketConfigError(`${m.code} can't be switched on without a recorded owner approval.`)
  }
  if (m.phase === "pilot" && !m.pilot) throw new MarketConfigError(`${m.code} pilot needs an allowlist and an order cap.`)
  if (m.phase === "disabled") return { ...m, pilot: null }
  for (const s of m.shipping) {
    if (s.etaDaysMax < s.etaDaysMin) throw new MarketConfigError(`${s.label}: latest delivery day is before the earliest.`)
  }
  if (new Set(m.taxRules.map((t) => t.id)).size !== m.taxRules.length) throw new MarketConfigError("Tax rule IDs must be unique.")
  if (new Set(m.shipping.map((s) => s.id)).size !== m.shipping.length) throw new MarketConfigError("Shipping option IDs must be unique.")
  return m
}

export interface MarketAccess {
  allowed: boolean
  reason: "ok" | "market_disabled" | "not_on_pilot" | "pilot_cap_reached" | "account_type_not_allowed" | "account_unverified"
}

/** Server-side gate used before any request, quote or order is accepted for a market. */
export function checkMarketAccess(
  market: MarketConfig | undefined,
  account: { orgId: string; type: AccountType; verified: boolean; openOrders: number },
): MarketAccess {
  if (!market || market.phase === "disabled") return { allowed: false, reason: "market_disabled" }
  if (!account.verified) return { allowed: false, reason: "account_unverified" }
  if (!market.accountTypes.includes(account.type)) return { allowed: false, reason: "account_type_not_allowed" }
  if (market.phase === "pilot") {
    if (!market.pilot?.allowlistOrgIds.includes(account.orgId)) return { allowed: false, reason: "not_on_pilot" }
    if (account.openOrders >= market.pilot.maxOpenOrdersPerAccount) return { allowed: false, reason: "pilot_cap_reached" }
  }
  return { allowed: true, reason: "ok" }
}
