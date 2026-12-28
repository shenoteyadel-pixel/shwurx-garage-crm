import type { CurrencyCode } from "@/lib/regions/catalog"
import type { MarketConfig, ShippingMethod, TaxRule } from "./markets"

export const MINOR_DIGITS: Record<CurrencyCode, number> = {
  AED: 2, SAR: 2, QAR: 2, GBP: 2, EUR: 2, USD: 2, KWD: 3, OMR: 3, BHD: 3,
}

export class PricingError extends Error {}

/**
 * AED value of one unit of each currency, entered by the owner (region settings).
 * Rates are never fetched or guessed: a missing rate stops the conversion.
 */
export type FxTable = Partial<Record<CurrencyCode, number>>

export interface FxSnapshot {
  from: CurrencyCode
  to: CurrencyCode
  rate: number
  capturedAt: string
}

/** Converts integer minor units between currencies through AED, rounding half away from zero. */
export function convertMinor(amountMinor: number, from: CurrencyCode, to: CurrencyCode, fx: FxTable, now = new Date()): { amountMinor: number; snapshot: FxSnapshot } {
  if (!Number.isInteger(amountMinor) || amountMinor < 0) throw new PricingError("Amount must be a whole, non-negative number of minor units.")
  const aedPer = (c: CurrencyCode) => (c === "AED" ? 1 : fx[c])
  const fromRate = aedPer(from)
  const toRate = aedPer(to)
  if (!fromRate || !toRate || fromRate <= 0 || toRate <= 0) {
    throw new PricingError(`No owner-entered exchange rate for ${!fromRate ? from : to}. Add it in Countries settings first.`)
  }
  const major = amountMinor / 10 ** MINOR_DIGITS[from]
  const converted = (major * fromRate) / toRate
  const out = Math.round(converted * 10 ** MINOR_DIGITS[to])
  return { amountMinor: out, snapshot: { from, to, rate: fromRate / toRate, capturedAt: now.toISOString() } }
}

export interface QuoteLineInput {
  unitPriceMinor: number
  quantity: number
  currency: CurrencyCode
}

export interface TaxLine {
  ruleId: string
  label: string
  ratePct: number
  amountMinor: number
}

export interface PricedQuote {
  currency: CurrencyCode
  goodsMinor: number
  shippingMinor: number
  taxes: TaxLine[]
  totalMinor: number
  fx: FxSnapshot | null
  shippingMethodId: string | null
  /** False while any applied tax rule is unconfirmed. Such a quote is shown as an estimate and can't be ordered. */
  final: boolean
}

function taxOn(rule: TaxRule, goods: number, shipping: number): number {
  const base = rule.appliesTo === "goods" ? goods : rule.appliesTo === "shipping" ? shipping : goods + shipping
  return Math.round((base * rule.ratePct) / 100)
}

/**
 * Prices one supplier quote line for a buyer in a market: converts to the market
 * currency with the owner's rate, adds the chosen shipping option and applies the
 * market's tax rules. All maths is in integer minor units.
 */
export function priceQuote(
  line: QuoteLineInput,
  market: MarketConfig,
  fx: FxTable,
  shipping: ShippingMethod | null,
  now = new Date(),
): PricedQuote {
  if (!Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > 1000) throw new PricingError("Quantity must be a whole number from 1 to 1000.")
  if (!Number.isInteger(line.unitPriceMinor) || line.unitPriceMinor <= 0) throw new PricingError("Unit price must be above zero.")
  if (shipping && !market.shipping.some((s) => s.id === shipping.id)) throw new PricingError("That shipping option isn't offered in this market.")

  const goodsSrc = line.unitPriceMinor * line.quantity
  let fxSnap: FxSnapshot | null = null
  let goods = goodsSrc
  if (line.currency !== market.currency) {
    const c = convertMinor(goodsSrc, line.currency, market.currency, fx, now)
    goods = c.amountMinor
    fxSnap = c.snapshot
  }
  let ship = 0
  if (shipping) {
    ship = shipping.currency === market.currency ? shipping.feeMinor : convertMinor(shipping.feeMinor, shipping.currency, market.currency, fx, now).amountMinor
  }
  const taxes = market.taxRules.map((r) => ({ ruleId: r.id, label: r.label, ratePct: r.ratePct, amountMinor: taxOn(r, goods, ship) }))
  const taxTotal = taxes.reduce((s, t) => s + t.amountMinor, 0)
  return {
    currency: market.currency,
    goodsMinor: goods,
    shippingMinor: ship,
    taxes,
    totalMinor: goods + ship + taxTotal,
    fx: fxSnap,
    shippingMethodId: shipping?.id ?? null,
    final: market.taxRules.every((r) => r.confirmed),
  }
}

export function formatMinor(amountMinor: number, currency: CurrencyCode, locale = "en"): string {
  const d = MINOR_DIGITS[currency]
  return new Intl.NumberFormat(locale === "ar" ? "ar-AE" : "en-GB", {
    style: "currency", currency, minimumFractionDigits: d, maximumFractionDigits: d,
  }).format(amountMinor / 10 ** d)
}

/** Platform economics for one order line, in the market currency. */
export function margin(saleMinor: number, supplierCostMinor: number, commissionPct: number) {
  if (commissionPct < 0 || commissionPct > 25) throw new PricingError("Commission must be between 0% and 25%.")
  const commissionMinor = Math.round((supplierCostMinor * commissionPct) / 100)
  const grossMinor = saleMinor - supplierCostMinor
  return { commissionMinor, grossMinor, marginPct: saleMinor > 0 ? Math.round((grossMinor / saleMinor) * 10000) / 100 : 0 }
}
