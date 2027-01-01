import type { Faq, L10n, SeoFields, TextItem } from "../types"

/**
 * A technician sign-off. Until a page carries one it is a draft: it renders
 * (so reviewers can read it) but is noindex and never listed in the sitemap.
 */
export interface GuideReview {
  by: string
  /** ISO date, YYYY-MM-DD */
  date: string
}

export interface FaultGuide {
  slug: string
  title: L10n
  summary: L10n
  symptoms: L10n[]
  causes: TextItem[]
  process: L10n[]
  /** Owner-safe advice: when to stop driving, what not to ignore */
  safety: L10n
  serviceSlugs: string[]
  brandSlugs: string[]
  faqs: Faq[]
  seo: SeoFields
  review: GuideReview | null
}

export interface ModelGuide {
  brandSlug: string
  slug: string
  name: L10n
  /** Model years SHWURX covers on this page, e.g. "2018+" */
  years: string
  summary: L10n
  systems: TextItem[]
  checks: L10n[]
  serviceSlugs: string[]
  faultSlugs: string[]
  faqs: Faq[]
  seo: SeoFields
  review: GuideReview | null
}
