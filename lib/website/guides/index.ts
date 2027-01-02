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

/** Stored approvals keyed by `fault:<slug>` or `model:<brand>/<slug>`. */
export type GuideApprovals = ReadonlyMap<string, GuideReview>

export const faultKey = (slug: string) => `fault:${slug}`
export const modelKey = (brandSlug: string, slug: string) => `model:${brandSlug}/${slug}`

export const GUIDE_APPROVER_ROLES = ["owner", "general_manager"] as const

export function canApproveGuides(role: string | null | undefined, isActive = true): boolean {
  return isActive && !!role && (GUIDE_APPROVER_ROLES as readonly string[]).includes(role)
}

/** A sign-off written in code wins; otherwise the stored Owner / GM approval. */
export function resolveReview(codeReview: GuideReview | null, approvals: GuideApprovals, key: string): GuideReview | null {
  return codeReview ?? approvals.get(key) ?? null
}

export interface GuideEntry {
  key: string
  kind: "fault" | "model"
  path: string
  titleEn: string
  brandSlug: string | null
  codeReview: GuideReview | null
}

/** Every guide a reviewer can approve, faults first. */
export function guideCatalog(): GuideEntry[] {
  return [
    ...FAULTS.map((f) => ({ key: faultKey(f.slug), kind: "fault" as const, path: faultPath(f.slug), titleEn: f.title.en, brandSlug: null, codeReview: f.review })),
    ...MODELS.map((m) => ({
      key: modelKey(m.brandSlug, m.slug),
      kind: "model" as const,
      path: modelPath(m.brandSlug, m.slug),
      titleEn: m.name.en,
      brandSlug: m.brandSlug,
      codeReview: m.review,
    })),
  ]
}

export function findGuideEntry(key: unknown): GuideEntry | undefined {
  return typeof key === "string" ? guideCatalog().find((g) => g.key === key) : undefined
}

/** Reviewer name and date for a new approval; the date may not be in the future. */
export function validateApproval(nameRaw: unknown, dateRaw: unknown, today = new Date()): { ok: true; review: GuideReview } | { ok: false; error: "name" | "date" } {
  const by = typeof nameRaw === "string" ? nameRaw.replace(/\s+/g, " ").trim() : ""
  if (by.length < 2 || by.length > 80 || /[<>]/.test(by)) return { ok: false, error: "name" }
  const date = typeof dateRaw === "string" ? dateRaw.trim() : ""
  const review = { by, date }
  const d = new Date(`${date}T00:00:00Z`)
  if (!isReviewed(review, today) || d.toISOString().slice(0, 10) !== date) return { ok: false, error: "date" }
  return { ok: true, review }
}

/** Sitemap paths: reviewed guides whose brand page is live. */
export function publishedGuidePaths(liveBrandSlugs: Set<string>, today = new Date(), approvals: GuideApprovals = new Map()): string[] {
  return [
    ...FAULTS.filter((f) => isReviewed(resolveReview(f.review, approvals, faultKey(f.slug)), today)).map((f) => faultPath(f.slug)),
    ...MODELS.filter(
      (m) => liveBrandSlugs.has(m.brandSlug) && isReviewed(resolveReview(m.review, approvals, modelKey(m.brandSlug, m.slug)), today),
    ).map((m) => modelPath(m.brandSlug, m.slug)),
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

/** Model guides a brand page may link to: published ones, or every guide in preview. */
export function linkableModels(brandSlug: string, approvals: GuideApprovals, preview = false, today = new Date()): ModelGuide[] {
  return modelsForBrand(brandSlug).filter(
    (m) => preview || isReviewed(resolveReview(m.review, approvals, modelKey(m.brandSlug, m.slug)), today),
  )
}
