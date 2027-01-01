import { FAULTS } from "./faults"
import { MODELS } from "./models"
import type { FaultGuide, GuideReview, ModelGuide } from "./types"
import type { SeoFields } from "../types"

export type { FaultGuide, ModelGuide, GuideReview }

const REVIEW_DATE = /^\d{4}-\d{2}-\d{2}$/

/** A guide is published only with a named reviewer and a valid, non-future date. */
export function isReviewed(review: GuideReview | null, today = new Date()): boolean {
  if (!review || !review.by.trim() || !REVIEW_DATE.test(review.date)) return false
  const d = new Date(`${review.date}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.getTime() <= today.getTime()
}

/** Drafts render for reviewers but are always noindex. */
export function guideSeo(seo: SeoFields, review: GuideReview | null): SeoFields {
  return isReviewed(review) ? seo : { ...seo, noindex: true }
}

export const faultPath = (slug: string) => `/faults/${slug}`
export const modelPath = (brandSlug: string, slug: string) => `/brands/${brandSlug}/models/${slug}`

export function getFault(slug: string): FaultGuide | undefined {
  return FAULTS.find((f) => f.slug === slug)
}

export function getModel(brandSlug: string, slug: string): ModelGuide | undefined {
  return MODELS.find((m) => m.brandSlug === brandSlug && m.slug === slug)
}

export const allFaults = (): FaultGuide[] => FAULTS
export const modelsForBrand = (brandSlug: string): ModelGuide[] => MODELS.filter((m) => m.brandSlug === brandSlug)
export const faultsForBrand = (brandSlug: string): FaultGuide[] => FAULTS.filter((f) => f.brandSlugs.includes(brandSlug))

/** Sitemap paths: reviewed guides whose brand page is live. */
export function publishedGuidePaths(liveBrandSlugs: Set<string>, today = new Date()): string[] {
  return [
    ...FAULTS.filter((f) => isReviewed(f.review, today)).map((f) => faultPath(f.slug)),
    ...MODELS.filter((m) => liveBrandSlugs.has(m.brandSlug) && isReviewed(m.review, today)).map((m) => modelPath(m.brandSlug, m.slug)),
  ]
}

/** Catches duplicate URLs and broken internal links at test time. */
export function guideIntegrityProblems(brandSlugs: Set<string>, serviceSlugs: Set<string>): string[] {
  const problems: string[] = []
  const seen = new Set<string>()
  const titles = new Set<string>()
  const faultSlugs = new Set(FAULTS.map((f) => f.slug))
  for (const f of FAULTS) {
    const p = faultPath(f.slug)
    if (seen.has(p)) problems.push(`duplicate ${p}`)
    seen.add(p)
    for (const s of f.serviceSlugs) if (!serviceSlugs.has(s)) problems.push(`${p}: unknown service ${s}`)
    for (const b of f.brandSlugs) if (!brandSlugs.has(b)) problems.push(`${p}: unknown brand ${b}`)
  }
  for (const m of MODELS) {
    const p = modelPath(m.brandSlug, m.slug)
    if (seen.has(p)) problems.push(`duplicate ${p}`)
    seen.add(p)
    if (!brandSlugs.has(m.brandSlug)) problems.push(`${p}: unknown brand`)
    for (const s of m.serviceSlugs) if (!serviceSlugs.has(s)) problems.push(`${p}: unknown service ${s}`)
    for (const s of m.faultSlugs) if (!faultSlugs.has(s)) problems.push(`${p}: unknown fault ${s}`)
  }
  for (const g of [...FAULTS, ...MODELS]) {
    for (const lang of ["en", "ar"] as const) {
      const title = `${lang}:${g.seo.title[lang]}`
      if (titles.has(title)) problems.push(`duplicate title ${title}`)
      titles.add(title)
      if (!g.seo.title[lang].trim() || !g.seo.description[lang].trim() || !g.summary[lang].trim()) problems.push(`${g.slug}: missing ${lang} text`)
    }
  }
  return problems
}
