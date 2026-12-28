import type { Quotation, Supplier } from "./types"

export type ScoreFactor = "price" | "accuracy" | "warranty" | "delivery" | "quality" | "satisfaction"

export type ScoringWeights = Record<ScoreFactor, number>

export const DEFAULT_WEIGHTS: ScoringWeights = {
  price: 20,
  accuracy: 25,
  warranty: 20,
  delivery: 15,
  quality: 15,
  satisfaction: 5,
}

export const FACTOR_LABELS: Record<ScoreFactor, string> = {
  price: "Competitive pricing",
  accuracy: "Part accuracy",
  warranty: "Warranty performance",
  delivery: "Delivery reliability",
  quality: "Quality & authenticity",
  satisfaction: "Customer satisfaction",
}

/** Reject negative/NaN weights and require a non-zero total; then normalise to 100. */
export function normaliseWeights(input: Partial<Record<ScoreFactor, unknown>>): ScoringWeights {
  const out = { ...DEFAULT_WEIGHTS }
  for (const key of Object.keys(DEFAULT_WEIGHTS) as ScoreFactor[]) {
    if (!(key in input)) continue
    const n = Number(input[key])
    if (!Number.isFinite(n) || n < 0 || n > 100) throw new Error(`Invalid weight for ${key}`)
    out[key] = n
  }
  const total = Object.values(out).reduce((a, b) => a + b, 0)
  if (total <= 0) throw new Error("At least one weight must be above zero")
  for (const key of Object.keys(out) as ScoreFactor[]) out[key] = (out[key] / total) * 100
  return out
}

/**
 * Bayesian-smoothed rate so a supplier with 1/1 on-time deliveries does not
 * outrank one with 480/500. Prior = 80% across `priorWeight` virtual orders.
 */
export function smoothedRate(successes: number, total: number, prior = 0.8, priorWeight = 10): number {
  if (total < 0 || successes < 0) return prior
  return (successes + prior * priorWeight) / (total + priorWeight)
}

export interface FactorScores extends Record<ScoreFactor, number> {}

export function supplierFactorScores(s: Supplier): Omit<FactorScores, "price"> {
  const st = s.stats
  const accuracy = 1 - (st.incorrectParts + 2 * 0.03) / (st.partsSupplied + 2)
  const warranty = smoothedRate(st.warrantyClaimsHonoured, st.warrantyClaims, 0.75)
  const delivery = smoothedRate(st.ordersOnTime, st.ordersDelivered)
  const inspections = smoothedRate(st.qualityInspectionsPassed, st.qualityInspections, 0.85)
  const authenticityPenalty = Math.min(0.5, st.authenticityFlags * 0.1)
  const quality = Math.max(0, inspections - authenticityPenalty)
  const satisfaction = st.ratingsCount === 0 ? 0.7 : smoothedRate((st.ratingAvg / 5) * st.ratingsCount, st.ratingsCount, 0.7, 5)
  return {
    accuracy: clamp01(accuracy),
    warranty: clamp01(warranty),
    delivery: clamp01(delivery),
    quality: clamp01(quality),
    satisfaction: clamp01(satisfaction),
  }
}

export interface ScoredOffer {
  quotation: Quotation
  supplier: Supplier
  factors: FactorScores
  total: number
  isCheapest: boolean
  rank: number
  reasons: string[]
  blocked: string | null
}

/**
 * Rank quotes for one request. Price score is relative to the cheapest
 * comparable quote. Suppliers without a verified trade licence are listed but
 * blocked from recommendation.
 */
export function rankOffers(quotes: Quotation[], suppliers: Supplier[], weights: ScoringWeights = DEFAULT_WEIGHTS): ScoredOffer[] {
  const w = normaliseWeights(weights)
  const byId = new Map(suppliers.map((s) => [s.id, s]))
  const valid = quotes.filter((q) => byId.has(q.supplierId) && q.price > 0)
  if (valid.length === 0) return []
  const minPrice = Math.min(...valid.map((q) => q.price))

  const scored = valid.map((q) => {
    const supplier = byId.get(q.supplierId)!
    const base = supplierFactorScores(supplier)
    const price = minPrice / q.price
    const factors: FactorScores = { price, ...base }
    const total = (Object.keys(w) as ScoreFactor[]).reduce((sum, k) => sum + factors[k] * w[k], 0)
    const blocked = supplier.tradeLicence.status !== "verified" ? `Trade licence ${supplier.tradeLicence.status}` : null
    return { quotation: q, supplier, factors, total: Math.round(total * 10) / 10, isCheapest: q.price === minPrice, rank: 0, reasons: [] as string[], blocked }
  })

  scored.sort((a, b) => {
    if (!!a.blocked !== !!b.blocked) return a.blocked ? 1 : -1
    return b.total - a.total || a.quotation.price - b.quotation.price
  })
  scored.forEach((s, i) => {
    s.rank = i + 1
    s.reasons = explain(s, w)
  })
  return scored
}

function explain(s: ScoredOffer, w: ScoringWeights): string[] {
  const reasons: string[] = []
  const entries = (Object.keys(w) as ScoreFactor[]).map((k) => ({ k, contribution: s.factors[k] * w[k], score: s.factors[k] }))
  entries.sort((a, b) => b.contribution - a.contribution)
  for (const e of entries.slice(0, 2)) reasons.push(`Strong ${FACTOR_LABELS[e.k].toLowerCase()} (${Math.round(e.score * 100)}%)`)
  const weakest = [...entries].sort((a, b) => a.score - b.score)[0]
  if (weakest.score < 0.75) reasons.push(`Weaker ${FACTOR_LABELS[weakest.k].toLowerCase()} (${Math.round(weakest.score * 100)}%)`)
  if (s.isCheapest) reasons.push("Lowest price for this request")
  if (s.blocked) reasons.push(`Not recommendable: ${s.blocked}`)
  return reasons
}

export function recommendBest(offers: ScoredOffer[]): ScoredOffer | null {
  return offers.find((o) => !o.blocked) ?? null
}

function clamp01(n: number) {
  return Math.max(0, Math.min(1, n))
}
