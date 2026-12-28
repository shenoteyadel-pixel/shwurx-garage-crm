import type { MarketplaceTransaction, PartPassport, Quotation, Supplier, WarrantyClaim } from "./types"
import { rankOffers, type ScoringWeights } from "./scoring"
import { checkEligibility } from "./warranty"
import {
  detectDuplicateInvoices,
  detectRepeatedIncorrectParts,
  detectSuspiciousPrices,
  detectUnusualQuotationActivity,
  detectWarrantyRejectionPatterns,
  type RiskAlert,
} from "./anomalies"

export interface AlertRule {
  id: string
  label: string
  metric: "claims_exposure" | "incorrect_rate" | "expiring_30d" | "outstanding_reimbursements" | "high_risk_alerts"
  threshold: number
  enabled: boolean
}

export const DEFAULT_ALERT_RULES: AlertRule[] = [
  { id: "AR-1", label: "Open warranty exposure above AED", metric: "claims_exposure", threshold: 1000, enabled: true },
  { id: "AR-2", label: "Incorrect part delivery rate above %", metric: "incorrect_rate", threshold: 8, enabled: true },
  { id: "AR-3", label: "Warranties expiring in 30 days above", metric: "expiring_30d", threshold: 2, enabled: true },
  { id: "AR-4", label: "Outstanding supplier reimbursements above AED", metric: "outstanding_reimbursements", threshold: 1000, enabled: true },
  { id: "AR-5", label: "High-severity risk alerts above", metric: "high_risk_alerts", threshold: 0, enabled: true },
]

export function computeRiskAlerts(quotes: Quotation[], suppliers: Supplier[], txns: MarketplaceTransaction[], claims: WarrantyClaim[], passports: PartPassport[]): RiskAlert[] {
  const ps = new Map(passports.map((p) => [p.id, p.supplierId]))
  return [
    ...detectSuspiciousPrices(quotes),
    ...detectRepeatedIncorrectParts(txns, suppliers),
    ...detectUnusualQuotationActivity(quotes, suppliers),
    ...detectDuplicateInvoices(txns),
    ...detectWarrantyRejectionPatterns(claims, ps, suppliers),
  ].sort((a, b) => (a.severity === b.severity ? 0 : a.severity === "high" ? -1 : b.severity === "high" ? 1 : 0))
}

export function controlCentreMetrics(input: {
  now: string
  quotes: Quotation[]
  suppliers: Supplier[]
  txns: MarketplaceTransaction[]
  claims: WarrantyClaim[]
  passports: PartPassport[]
  weights: ScoringWeights
  requestIds: string[]
  rules: AlertRule[]
}) {
  const { now, txns, claims, passports, suppliers, quotes } = input
  const certs = passports.flatMap((p) => p.certificates.map((c) => ({ c, p })))
  const active = certs.filter(({ c }) => ["eligible", "needs_mileage"].includes(checkEligibility(c, now, null).status))
  const expiring = (days: number) => active.filter(({ c }) => c.expiryDate && Date.parse(c.expiryDate) - Date.parse(now) <= days * 86_400_000).length
  const openClaims = claims.filter((c) => !["closed", "rejected"].includes(c.stage))
  const exposure = openClaims.reduce((s, c) => s + c.claimedAmount, 0)
  const delivered = txns.filter((t) => t.delivered !== "pending")
  const incorrect = delivered.filter((t) => t.delivered === "incorrect").length
  const incorrectRate = delivered.length ? (incorrect / delivered.length) * 100 : 0
  const revenue = txns.reduce((s, t) => s + t.amount, 0)
  const cost = txns.reduce((s, t) => s + t.cost, 0)
  const commission = txns.reduce((s, t) => s + t.commission, 0)

  // Savings = list price of the most expensive comparable quote minus the recommended offer.
  let savings = 0
  for (const rid of input.requestIds) {
    const offers = rankOffers(quotes.filter((q) => q.requestId === rid), suppliers, input.weights)
    const best = offers.find((o) => !o.blocked)
    const genuine = offers.filter((o) => o.quotation.quality === "genuine").map((o) => o.quotation.price)
    if (best && genuine.length) savings += Math.max(0, Math.max(...genuine) - best.quotation.price)
  }

  const reimbursements = claims.filter((c) => c.stage === "approved" || c.stage === "resolution").reduce((s, c) => s + c.claimedAmount, 0)

  const ranking = suppliers
    .map((s) => {
      const ranked = rankOffers([{ id: "x", requestId: "x", supplierId: s.id, partNumber: "x", brand: "x", quality: "genuine", price: 1, currency: "AED", leadTimeDays: 1, warrantyMonths: 12, createdAt: now, confidential: true }], [s], input.weights)[0]
      const sTx = delivered.filter((t) => t.supplierId === s.id)
      return { id: s.id, name: s.name, score: ranked?.total ?? 0, licence: s.tradeLicence.status, responseMin: s.stats.avgResponseMinutes, incorrectRate: sTx.length ? (sTx.filter((t) => t.delivered === "incorrect").length / sTx.length) * 100 : 0 }
    })
    .sort((a, b) => b.score - a.score)

  const partCounts = new Map<string, number>()
  for (const t of txns) partCounts.set(t.partNumber, (partCounts.get(t.partNumber) ?? 0) + 1)
  const frequentParts = [...partCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([partNumber, count]) => ({ partNumber, count }))

  const forecast = [30, 60, 90, 180].map((d) => ({ days: d, count: expiring(d) }))

  const riskAlerts = computeRiskAlerts(quotes, suppliers, txns, claims, passports)
  const metricValues: Record<AlertRule["metric"], number> = {
    claims_exposure: exposure,
    incorrect_rate: incorrectRate,
    expiring_30d: expiring(30),
    outstanding_reimbursements: reimbursements,
    high_risk_alerts: riskAlerts.filter((a) => a.severity === "high").length,
  }
  const triggered = input.rules.filter((r) => r.enabled && metricValues[r.metric] > r.threshold).map((r) => ({ rule: r, value: metricValues[r.metric] }))

  const recommendations: string[] = []
  const worst = ranking.filter((r) => r.incorrectRate > 10)
  for (const w of worst) recommendations.push(`Require photo confirmation of part labels before dispatch from ${w.name} (incorrect rate ${w.incorrectRate.toFixed(0)}%).`)
  const pending = suppliers.filter((s) => s.tradeLicence.status !== "verified")
  for (const p of pending) recommendations.push(`Complete trade licence verification for ${p.name} before accepting their quotes.`)
  const recalls = passports.filter((p) => p.recall)
  if (recalls.length) recommendations.push(`Contact ${recalls.length} customer(s) with recalled parts installed — the campaign may cover them.`)
  if (expiring(30)) recommendations.push(`Offer inspection to ${expiring(30)} customer(s) whose warranties expire within 30 days.`)

  return {
    totals: { transactions: txns.length, revenue, cost, commission, grossProfit: revenue - cost, marginPct: revenue ? ((revenue - cost) / revenue) * 100 : 0 },
    activeWarranties: active.length,
    claims: { open: openClaims.length, exposure, total: claims.length },
    suspected: riskAlerts.length,
    incorrectRate,
    avgResponseMinutes: suppliers.reduce((s, x) => s + x.stats.avgResponseMinutes, 0) / suppliers.length,
    savings,
    reimbursements,
    ranking,
    frequentParts,
    forecast,
    riskAlerts,
    triggered,
    recommendations,
  }
}
