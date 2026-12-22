import type { PriceRule, PriceTargetKind } from "./types"

export const CURRENCY = "AED"

export type PriceQuery = {
  targetKind: PriceTargetKind
  targetSlug: string
  brandSlug: string | null
  model: string
  year: number | null
  engine: string
}

export type PriceResult = { min: number; max: number; ruleId: string }

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9.]/g, "")

/** Usable prices only: approved, positive and a sane range. Everything else is ignored, never guessed. */
export function isPublishablePrice(r: PriceRule): boolean {
  return (
    r.approved &&
    Number.isFinite(r.priceMin) &&
    r.priceMin > 0 &&
    Number.isFinite(r.priceMax) &&
    (r.priceMax === 0 || r.priceMax >= r.priceMin)
  )
}

function matches(r: PriceRule, q: PriceQuery): boolean {
  if (r.targetKind !== q.targetKind || r.targetSlug !== q.targetSlug) return false
  if (r.brandSlug && r.brandSlug !== q.brandSlug) return false
  if (r.model && norm(r.model) !== norm(q.model)) return false
  if (r.engine && norm(r.engine) !== norm(q.engine)) return false
  if (r.yearMin || r.yearMax) {
    // A year-bound price needs a stated year; an unknown year is never assumed to fit.
    if (!q.year) return false
    if (r.yearMin && q.year < r.yearMin) return false
    if (r.yearMax && q.year > r.yearMax) return false
  }
  return true
}

const specificity = (r: PriceRule) =>
  (r.brandSlug ? 8 : 0) + (r.model ? 4 : 0) + (r.engine ? 2 : 0) + (r.yearMin || r.yearMax ? 1 : 0)

/**
 * The most specific approved price for this vehicle, or null ("Request a Quotation").
 * Equally specific matches that disagree are widened into one range, so the
 * customer never sees a narrower figure than the admin actually approved.
 */
export function resolvePrice(rules: PriceRule[], q: PriceQuery): PriceResult | null {
  const hits = rules.filter((r) => isPublishablePrice(r) && matches(r, q))
  if (!hits.length) return null
  const top = Math.max(...hits.map(specificity))
  const best = hits.filter((r) => specificity(r) === top)
  const min = Math.min(...best.map((r) => r.priceMin))
  const max = Math.max(...best.map((r) => r.priceMax || r.priceMin))
  return { min, max, ruleId: best[0].id }
}

/** Lowest approved starting price for a package/service, for "From AED …" labels. */
export function fromPrice(rules: PriceRule[], targetKind: PriceTargetKind, targetSlug: string): number | null {
  const hits = rules.filter((r) => isPublishablePrice(r) && r.targetKind === targetKind && r.targetSlug === targetSlug)
  return hits.length ? Math.min(...hits.map((r) => r.priceMin)) : null
}

/** Engine options the admin actually priced for this brand/model (for the estimator picker). */
export function pricedEngines(rules: PriceRule[], brandSlug: string | null, model: string): string[] {
  const out = new Set<string>()
  for (const r of rules) {
    if (!isPublishablePrice(r) || !r.engine) continue
    if (r.brandSlug && r.brandSlug !== brandSlug) continue
    if (r.model && norm(r.model) !== norm(model)) continue
    out.add(r.engine)
  }
  return [...out].sort()
}

export function formatAed(n: number, lang: "en" | "ar"): string {
  const v = new Intl.NumberFormat(lang === "ar" ? "ar-AE" : "en-AE", { maximumFractionDigits: 0 }).format(n)
  return lang === "ar" ? `${v} درهم` : `AED ${v}`
}

export function formatRange(p: { min: number; max: number }, lang: "en" | "ar"): string {
  return p.max > p.min ? `${formatAed(p.min, lang)} – ${formatAed(p.max, lang)}` : formatAed(p.min, lang)
}
