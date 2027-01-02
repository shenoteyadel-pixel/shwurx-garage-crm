import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { buildMetadata, localePath, pick, siteContext, SITE_URL } from "@/lib/website/render"
import { buildBreadcrumbs, businessId, jsonLdString, websiteId } from "@/lib/website/structured-data"
import { faultPath, getFault, getModel, guideSeo, isReviewed, linkableModels, modelKey, modelPath, resolveReview } from "@/lib/website/guides"
import { Breadcrumbs } from "@/components/site/breadcrumbs"
import { getGuideApprovals } from "@/lib/website/guides/approvals"
import { FaqList } from "@/components/site/faq-list"
import { BulletSection, CardSection, DraftNotice, GuideActions, LinkList } from "@/components/site/guide-sections"

export const dynamic = "force-dynamic"

type Params = Promise<{ slug: string; model: string }>

async function load(params: Params) {
  const { slug, model } = await params
  const guide = getModel(slug, model)
  const ctx = await siteContext()
  // A model page never outlives its brand page.
  const brand = ctx.doc.brands.find((b) => b.slug === slug && b.visible)
  const review = guide ? resolveReview(guide.review, await getGuideApprovals(), modelKey(guide.brandSlug, guide.slug)) : null
  return { ...ctx, guide: brand ? guide : undefined, brand, review }
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { doc, lang, preview, guide, review } = await load(params)
  if (!guide) return {}
  return buildMetadata(doc, lang, modelPath(guide.brandSlug, guide.slug), guideSeo(guide.seo, review), preview)
}

export default async function ModelPage({ params }: { params: Params }) {
  const { doc, lang, preview, guide, brand, review } = await load(params)
  if (!guide || !brand) notFound()
  const siblings = linkableModels(brand.slug, await getGuideApprovals(), preview).filter((m) => m.slug !== guide.slug)
  const ar = lang === "ar"
  const L = (p: string) => localePath(lang, p)

  const services = guide.serviceSlugs
    .map((s) => doc.services.find((x) => x.slug === s && x.visible))
    .filter((s): s is NonNullable<typeof s> => !!s)
  const faults = guide.faultSlugs.map(getFault).filter((f): f is NonNullable<typeof f> => !!f)
  const faqs = guide.faqs.map((f) => ({ id: f.id, q: pick(f.q, lang), a: pick(f.a, lang) }))
  const appointmentHref = doc.pages.appointment.visible ? L("/appointment") : L("/contact")
  const partsHref = doc.catalog.partsPage.visible ? L("/spare-parts") : null

  const pageUrl = `${SITE_URL}${L(modelPath(guide.brandSlug, guide.slug))}`
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": `${pageUrl}#webpage`,
        url: pageUrl,
        name: pick(guide.name, lang),
        inLanguage: ar ? "ar-AE" : "en-AE",
        isPartOf: { "@id": websiteId(SITE_URL) },
        about: { "@type": "Brand", name: brand.name.en },
        provider: { "@id": businessId(SITE_URL) },
      },
      buildBreadcrumbs([
        { name: ar ? "الرئيسية" : "Home", url: `${SITE_URL}${L("/")}` },
        { name: ar ? "العلامات" : "Brands", url: `${SITE_URL}${L("/brands")}` },
        { name: pick(brand.name, lang), url: `${SITE_URL}${L(`/brands/${brand.slug}`)}` },
        { name: pick(guide.name, lang), url: pageUrl },
      ]),
    ],
  }

  return (
    <article className="mx-auto flex max-w-3xl flex-col gap-10 px-4 py-12 md:py-16 lg:px-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(jsonLd) }} />
      <header className="flex flex-col gap-5">
        <Breadcrumbs
          ar={ar}
          items={[
            { label: ar ? "الرئيسية" : "Home", href: L("/") },
            { label: ar ? "العلامات" : "Brands", href: L("/brands") },
            { label: pick(brand.name, lang), href: L(`/brands/${brand.slug}`) },
            { label: pick(guide.name, lang) },
          ]}
        />
        {!isReviewed(review) && <DraftNotice ar={ar} />}
        <p className="text-sm font-medium text-muted-foreground">
          {pick(brand.name, lang)} · {guide.years}
        </p>
        <h1 className="text-balance text-3xl font-bold tracking-tight md:text-5xl">{pick(guide.seo.title, lang)}</h1>
        <p className="text-pretty text-base leading-relaxed text-muted-foreground">{pick(guide.summary, lang)}</p>
        <GuideActions ar={ar} appointmentHref={appointmentHref} partsHref={partsHref} />
      </header>

      <CardSection
        id="systems"
        title={ar ? "أنظمة نوليها اهتماماً خاصاً" : "Systems we pay attention to"}
        items={guide.systems.map((s) => ({ id: s.id, title: pick(s.title, lang), body: pick(s.body, lang) }))}
      />
      <BulletSection id="checks" title={ar ? "ما الذي نفحصه" : "What we check"} items={guide.checks.map((c) => pick(c, lang))} />
      <LinkList id="faults" title={ar ? "أعطال مرتبطة" : "Related faults"} links={faults.map((f) => ({ href: L(faultPath(f.slug)), label: pick(f.title, lang) }))} />
      <LinkList
        id="services"
        title={ar ? "الخدمات" : "Services"}
        links={[
          ...services.map((s) => ({ href: L(`/services/${s.slug}`), label: pick(s.name, lang) })),
          { href: L(`/brands/${brand.slug}`), label: ar ? `كل خدمات ${pick(brand.name, lang)}` : `All ${pick(brand.name, lang)} services` },
        ]}
      />
      {siblings.length > 0 && (
        <LinkList
          id="other-models"
          title={ar ? `طرازات ${pick(brand.name, lang)} الأخرى` : `Other ${pick(brand.name, lang)} models`}
          links={siblings.map((m) => ({ href: L(modelPath(m.brandSlug, m.slug)), label: pick(m.name, lang) }))}
        />
      )}
      {faqs.length > 0 && (
        <section aria-labelledby="faq">
          <h2 id="faq" className="text-xl font-semibold">{ar ? "الأسئلة" : "Questions"}</h2>
          <FaqList items={faqs} />
        </section>
      )}
    </article>
  )
}
