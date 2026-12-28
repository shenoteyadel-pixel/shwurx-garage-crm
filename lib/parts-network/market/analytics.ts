import { createHash } from "node:crypto"
import { state } from "../demo-store"
import { smoothedRate, supplierFactorScores } from "../scoring"
import { market, orgName } from "./store"
import { adminRecords, refundedFor } from "./admin-records"

const round = (n: number) => Math.round(n * 100) / 100
const LIVE_ORDER = (s: string) => !["declined", "cancelled", "pending_customer_approval"].includes(s)

export function marketOverview() {
  const m = market()
  const n = state()
  const rec = adminRecords()
  return {
    pendingApprovals: m.registrations.filter((r) => r.status === "pending").length,
    unverifiedBrands: m.suppliers.reduce((a, s) => a + s.authorizedBrands.filter((b) => !b.documentVerified).length, 0),
    openRequests: m.requests.filter((r) => r.status === "open").length,
    liveQuotes: m.quotes.filter((q) => q.status === "active").length,
    activeOrders: m.orders.filter((o) => ["placed", "confirmed", "shipped"].includes(o.status)).length,
    awaitingCustomer: m.orders.filter((o) => o.status === "pending_customer_approval").length,
    openClaims: n.claims.filter((c) => !["closed", "rejected"].includes(c.stage)).length,
    flaggedPassports: n.passports.filter((p) => p.authenticity === "flagged_for_investigation").length,
    openDisputes: rec.disputes.filter((d) => d.status === "open" || d.status === "investigating").length,
    suppliers: m.suppliers.length,
    garages: m.orgs.filter((o) => o.type === "workshop").length,
  }
}

export function financeSummary() {
  const m = market()
  const n = state()
  const rec = adminRecords()
  const orders = m.orders.filter((o) => LIVE_ORDER(o.status))
  const gmv = orders.reduce((a, o) => a + o.total, 0)
  const commission = orders.reduce((a, o) => a + o.commission, 0)
  const refunds = rec.refunds.reduce((a, r) => a + r.amount, 0)
  const membershipMonthly = m.config.membershipsEnabled
    ? Object.values(m.config.supplierPlans).reduce((a, pid) => a + (m.config.plans.find((p) => p.id === pid)?.monthlyFee ?? 0), 0)
    : 0
  const tx = n.transactions
  const legacyRevenue = tx.filter((t) => t.status !== "refunded").reduce((a, t) => a + t.amount, 0)
  const legacyCost = tx.filter((t) => t.status !== "refunded").reduce((a, t) => a + t.cost, 0)
  return {
    gmv: round(gmv),
    commission: round(commission),
    refunds: round(refunds),
    membershipMonthly: round(membershipMonthly),
    platformRevenue: round(commission + membershipMonthly),
    workshopPartsRevenue: round(legacyRevenue),
    workshopPartsCost: round(legacyCost),
    workshopPartsMargin: legacyRevenue ? round(((legacyRevenue - legacyCost) / legacyRevenue) * 100) : 0,
    orders: m.orders.map((o) => ({ ...o, refunded: refundedFor(o.id) })),
    transactions: tx,
    refundList: rec.refunds,
  }
}

export interface SupplierPerformanceRow {
  id: string
  name: string
  licence: string
  onTime: number
  accuracy: number
  warrantyHonoured: number
  quality: number
  rating: number
  responseMinutes: number
  marketOrders: number
  marketSpend: number
  incorrectDeliveries: number
  overall: number
  recommendation: { action: "prefer" | "monitor" | "review" | "suspend_review"; reasons: string[] }
}

/** Rule-based recommendations with visible reasons; each one is a suggestion for a human, never applied automatically. */
export function supplierPerformance(): SupplierPerformanceRow[] {
  const m = market()
  return m.suppliers.map((s) => {
    const f = supplierFactorScores(s)
    const mine = m.orders.filter((o) => o.supplierId === s.id && LIVE_ORDER(o.status))
    const incorrect = mine.filter((o) => o.receipt?.result === "incorrect").length
    const onTime = smoothedRate(s.stats.ordersOnTime, s.stats.ordersDelivered)
    const overall = (f.accuracy + f.warranty + f.delivery + f.quality + f.satisfaction) / 5
    const reasons: string[] = []
    if (s.tradeLicence.status !== "verified") reasons.push(`Trade licence is ${s.tradeLicence.status}.`)
    if (s.stats.authenticityFlags > 0) reasons.push(`${s.stats.authenticityFlags} authenticity flag(s) on record.`)
    if (onTime < 0.85) reasons.push(`On-time delivery ${(onTime * 100).toFixed(0)}% (target 85%).`)
    if (f.accuracy < 0.97) reasons.push(`Part accuracy ${(f.accuracy * 100).toFixed(1)}% (target 97%).`)
    if (incorrect > 0) reasons.push(`${incorrect} incorrect marketplace deliveries.`)
    if (f.warranty < 0.7) reasons.push(`Warranty claims honoured ${(f.warranty * 100).toFixed(0)}%.`)
    let action: SupplierPerformanceRow["recommendation"]["action"] = "monitor"
    if (s.tradeLicence.status === "expired" || s.tradeLicence.status === "rejected" || s.stats.authenticityFlags >= 3) action = "suspend_review"
    else if (reasons.length >= 2) action = "review"
    else if (reasons.length === 0 && overall >= 0.88) action = "prefer"
    if (action === "prefer") reasons.push(`Strong record across ${s.stats.ordersDelivered} orders; good candidate for first-quote routing.`)
    if (action === "monitor" && reasons.length === 0) reasons.push("No issues, but not enough history to prefer yet.")
    return {
      id: s.id, name: s.name, licence: s.tradeLicence.status,
      onTime, accuracy: f.accuracy, warrantyHonoured: f.warranty, quality: f.quality, rating: s.stats.ratingAvg, responseMinutes: s.stats.avgResponseMinutes,
      marketOrders: mine.length, marketSpend: round(mine.reduce((a, o) => a + o.total, 0)), incorrectDeliveries: incorrect,
      overall, recommendation: { action, reasons },
    }
  }).sort((a, b) => b.overall - a.overall)
}

export function purchasingAnalytics() {
  const m = market()
  const orders = m.orders.filter((o) => LIVE_ORDER(o.status))
  const group = <K extends string>(key: (o: (typeof orders)[number]) => K) => {
    const out = new Map<K, { count: number; total: number }>()
    for (const o of orders) {
      const k = key(o)
      const cur = out.get(k) ?? { count: 0, total: 0 }
      out.set(k, { count: cur.count + 1, total: round(cur.total + o.total) })
    }
    return [...out.entries()].map(([k, v]) => ({ key: k, ...v })).sort((a, b) => b.total - a.total)
  }
  const statusCounts = new Map<string, number>()
  for (const o of m.orders) statusCounts.set(o.status, (statusCounts.get(o.status) ?? 0) + 1)
  const quoted = m.requests.filter((r) => m.quotes.some((q) => q.requestId === r.id)).length
  return {
    bySupplier: group((o) => m.suppliers.find((s) => s.id === o.supplierId)?.name ?? o.supplierId),
    byBuyer: group((o) => orgName(o.buyerOrgId)),
    byQuality: (() => {
      const out = new Map<string, number>()
      for (const o of orders) for (const l of o.lines) out.set(l.quality, round((out.get(l.quality) ?? 0) + l.unitPrice * l.quantity))
      return [...out.entries()].map(([key, total]) => ({ key, total }))
    })(),
    byMonth: group((o) => o.createdAt.slice(0, 7)).sort((a, b) => a.key.localeCompare(b.key)),
    statusCounts: [...statusCounts.entries()].map(([key, count]) => ({ key, count })),
    requests: m.requests.length,
    quoteCoverage: m.requests.length ? quoted / m.requests.length : 0,
    conversion: m.requests.length ? new Set(m.orders.map((o) => o.requestId)).size / m.requests.length : 0,
  }
}

/** Cheap change fingerprint so the CRM can refresh live when portal users act. */
export function marketRevision(): string {
  const m = market()
  const n = state()
  const rec = adminRecords()
  const parts = [
    m.registrations.map((r) => `${r.id}:${r.status}`).join(","),
    m.requests.map((r) => `${r.id}:${r.status}`).join(","),
    m.quotes.map((q) => `${q.id}:${q.version}`).join(","),
    m.orders.map((o) => `${o.id}:${o.version}`).join(","),
    m.suppliers.map((s) => s.authorizedBrands.map((b) => +b.documentVerified).join("")).join(","),
    n.claims.map((c) => `${c.id}:${c.version}`).join(","),
    n.passports.map((p) => `${p.id}:${p.authenticity}`).join(","),
    rec.disputes.map((d) => `${d.id}:${d.version}`).join(","),
    rec.refunds.length, m.notifications.length, m.config.updatedAt,
  ]
  return createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 16)
}
