import type { MetadataRoute } from "next"
import { getPublishedAt, getPublishedDocument } from "@/lib/website/store"
import { isTeamPagePublic } from "@/lib/website/normalize"
import { SITE_URL, localePath } from "@/lib/website/render"
import { listPublishedArticles } from "@/lib/blog"
import { liveLocales } from "@/lib/article-model"
import { LAB_BASE_PATH, labModulePath, liveModules } from "@/lib/automotive-lab/registry"
import { TOOLS } from "@/lib/tools/catalog"
import { publishedGuidePaths } from "@/lib/website/guides"
import { getGuideApprovals } from "@/lib/website/guides/approvals"

export const revalidate = 3600

/** Published content only — drafts and noindex pages are never listed. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [doc, publishedAt] = await Promise.all([getPublishedDocument(), getPublishedAt()])
  // The real last publish date lets Google see which pages changed; omit it when unknown rather than claiming "now".
  const now = publishedAt ?? undefined
  const staticPages = [
    ["/", doc.pages.home.seo], ["/brands", doc.pages.brandsIndex.seo],
    ["/services", doc.pages.servicesIndex.seo], ["/about", doc.pages.about.seo],
    ["/contact", doc.pages.contact.seo], ["/privacy", doc.pages.privacy.seo],
  ] as const
  const paths: string[] = staticPages.filter(([, seo]) => !seo.noindex).map(([path]) => path)
  paths.push("/blog", LAB_BASE_PATH, ...liveModules().map((m) => labModulePath(m.id)))
  paths.push("/knowledge", "/coverage", "/partners", "/tools", ...TOOLS.filter((t) => t.status === "live").map((t) => `/tools/${t.slug}`))
  if (doc.pages.appointment.visible && !doc.pages.appointment.seo.noindex) paths.push("/appointment")

  for (const [path, page] of [["/packages", doc.catalog.packagesPage], ["/projects", doc.catalog.projectsPage], ["/estimate", doc.catalog.estimatorPage], ["/spare-parts", doc.catalog.partsPage]] as const) {
    if (page.visible && !page.seo.noindex) paths.push(path)
  }
  if (isTeamPagePublic(doc) && !doc.pages.team.seo.noindex) paths.push("/team")
  for (const b of doc.brands) if (b.visible && !b.seo.noindex) paths.push(`/brands/${b.slug}`)
  for (const s of doc.services) if (s.visible && !s.seo.noindex) paths.push(`/services/${s.slug}`)
  for (const p of doc.pages.custom) if (p.visible && !p.seo.noindex) paths.push(`/pages/${p.slug}`)
  // Model and fault guides join only after a technician review; drafts stay out.
  const guidePaths = publishedGuidePaths(
    new Set(doc.brands.filter((b) => b.visible).map((b) => b.slug)),
    new Date(),
    await getGuideApprovals(),
  )
  if (guidePaths.some((p) => p.startsWith("/faults/"))) paths.push("/faults")
  paths.push(...guidePaths)

  // Articles list only the locales that are live; a one-language article has no false alternate.
  const articles: MetadataRoute.Sitemap = (await listPublishedArticles()).flatMap((a) => {
    const live = liveLocales(a)
    const url = (l: "en" | "ar") => `${SITE_URL}${localePath(l, `/blog/${a.slug}`)}`
    const languages = Object.fromEntries(live.map((l) => [l, url(l)]))
    return live.map((l) => ({
      url: url(l),
      lastModified: a.updatedAt ? new Date(a.updatedAt) : now,
      changeFrequency: "monthly" as const,
      priority: 0.6,
      alternates: live.length > 1 ? { languages } : undefined,
    }))
  })

  // Each language URL needs its own <loc>; hreflang children alone are not sitemap entries.
  return [...paths.flatMap((p) => (["en", "ar"] as const).map((lang) => ({
    url: `${SITE_URL}${localePath(lang, p)}`,
    lastModified: now,
    changeFrequency: "weekly" as const,
    priority: p === "/" ? 1 : p.split("/").length > 2 ? 0.7 : 0.8,
    alternates: {
      languages: { en: `${SITE_URL}${localePath("en", p)}`, ar: `${SITE_URL}${localePath("ar", p)}` },
    },
  }))), ...articles]
}
