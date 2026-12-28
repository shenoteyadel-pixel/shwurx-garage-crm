export interface OrderRiskInput {
  orderTotalAed: number
  accountAgeDays: number
  accountVerified: boolean
  buyerCountry: string
  shipToCountry: string
  ordersLast24h: number
  priorChargebacks: number
  /** Supplier's unit price compared with the median of other quotes for the same line (1 = equal). null = no peers. */
  priceVsMedian: number | null
  duplicateInvoiceHash: boolean
}

export interface RiskResult {
  score: number
  action: "allow" | "review" | "block"
  signals: string[]
}

/**
 * Rule-based checks. "review" holds the order for staff before payment is
 * captured; "block" refuses it. Thresholds are deliberately conservative.
 */
export function assessOrderRisk(i: OrderRiskInput): RiskResult {
  const signals: string[] = []
  let score = 0
  if (!i.accountVerified) { score += 100; signals.push("Account isn't verified.") }
  if (i.duplicateInvoiceHash) { score += 100; signals.push("Supplier invoice was already used on another order.") }
  if (i.priorChargebacks >= 2) { score += 60; signals.push(`${i.priorChargebacks} earlier chargebacks.`) }
  if (i.accountAgeDays < 7 && i.orderTotalAed >= 5_000) { score += 40; signals.push("New account with a large order.") }
  if (i.ordersLast24h >= 10) { score += 30; signals.push(`${i.ordersLast24h} orders in the last 24 hours.`) }
  if (i.buyerCountry !== i.shipToCountry) { score += 15; signals.push("Delivery country differs from the account's country.") }
  if (i.priceVsMedian != null && i.priceVsMedian < 0.5) { score += 40; signals.push("Price is less than half of other quotes; possible counterfeit.") }
  if (i.orderTotalAed >= 50_000) { score += 20; signals.push("Very large order.") }
  const action = score >= 100 ? "block" : score >= 40 ? "review" : "allow"
  return { score, action, signals }
}
