import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { buildMetadata, localePath, pick, siteContext, SITE_URL } from "@/lib/website/render"
import { buildBreadcrumbs, businessId, jsonLdString, websiteId } from "@/lib/website/structured-data"
import { Breadcrumbs } from "@/components/site/breadcrumbs"
import { faultKey, faultPath, getFault, guideSeo, isReviewed, modelPath, modelsForBrand, resolveReview } from "@/lib/website/guides"
import { getGuideApprovals } from "@/lib/website/guides/approvals"
import { FaqList } from "@/components/site/faq-list"
import { BulletSection, CardSection, DraftNotice, GuideActions, LinkList, SafetyNote } from "@/components/site/guide-sections"

export const dynamic = "force-dynamic"

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const fault = getFault(slug)
  if (!fault) return {}
  const { doc, lang, preview } = await siteContext()
  const review = resolveReview(fault.review, await getGuideApprovals(), faultKey(fault.slug))
  return buildMetadata(doc, lang, faultPath(fault.slug), guideSeo(fault.seo, review), preview)
}

export default async function FaultPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const fault = getFault(slug)
  if (!fault) notFound()
  const { doc, lang } = await siteContext()
  const review = resolveReview(fault.review, await getGuideApprovals(), faultKey(fault.slug))
  const ar = lang === "ar"
  const L = (p: string) => localePath(lang, p)

  const services = fault.serviceSlugs
    .map((s) => doc.services.find((x) => x.slug === s && x.visible))
    .filter((s): s is NonNullable<typeof s> => !!s)
  const brands = fault.brandSlugs
    .map((s) => doc.brands.find((b) => b.slug === s && b.visible))
    .filter((b): b is NonNullable<typeof b> => !!b)
  const models = brands.flatMap((b) => modelsForBrand(b.slug).filter((m) => m.faultSlugs.includes(fault.slug)))
  const faqs = fault.faqs.map((f) => ({ id: f.id, q: pick(f.q, lang), a: pick(f.a, lang) }))
  const appointmentHref = doc.pages.appointment.visible ? L("/appointment") : L("/contact")
  const partsHref = doc.catalog.partsPage.visible ? L("/spare-parts") : null

  const pageUrl = `${SITE_URL}${L(faultPath(fault.slug))}`
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": `${pageUrl}#webpage`,
        url: pageUrl,
        name: pick(fault.title, lang),
        inLanguage: ar ? "ar-AE" : "en-AE",
        isPartOf: { "@id": websiteId(SITE_URL) },
        provider: { "@id": businessId(SITE_URL) },
      },
      ...(faqs.length
        ? [{
            "@type": "FAQPage",
            "@id": `${pageUrl}#faq`,
            mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
          }]
        : []),
      buildBreadcrumbs([
        { name: ar ? "الرئيسية" : "Home", url: `${SITE_URL}${L("/")}` },
        { name: ar ? "الأعطال الشائعة" : "Common faults", url: `${SITE_URL}${L("/faults")}` },
        { name: pick(fault.title, lang), url: pageUrl },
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
            { label: ar ? "الأعطال الشائعة" : "Common faults", href: L("/faults") },
            { label: pick(fault.title, lang) },
          ]}
        />
        {!isReviewed(review) && <DraftNotice ar={ar} />}
        <h1 className="text-balance text-3xl font-bold tracking-tight md:text-5xl">{pick(fault.title, lang)}</h1>
        <p className="text-pretty text-base leading-relaxed text-muted-foreground">{pick(fault.summary, lang)}</p>
        <GuideActions ar={ar} appointmentHref={appointmentHref} partsHref={partsHref} />
      </header>

      <SafetyNote title={ar ? "متى تتوقف عن القيادة" : "When to stop driving"} body={pick(fault.safety, lang)} />
      <BulletSection id="symptoms" title={ar ? "الأعراض" : "Symptoms"} items={fault.symptoms.map((s) => pick(s, lang))} />
      <CardSection
        id="causes"
        title={ar ? "الأسباب المحتملة" : "Possible causes"}
        items={fault.causes.map((c) => ({ id: c.id, title: pick(c.title, lang), body: pick(c.body, lang) }))}
      />
      <BulletSection id="process" title={ar ? "كيف نشخّص العطل" : "How we diagnose it"} items={fault.process.map((s) => pick(s, lang))} />
      <LinkList id="services" title={ar ? "الخدمات المرتبطة" : "Related services"} links={services.map((s) => ({ href: L(`/services/${s.slug}`), label: pick(s.name, lang) }))} />
      <LinkList
        id="models"
        title={ar ? "أدلة الموديلات" : "Model guides"}
        links={models.map((m) => ({ href: L(modelPath(m.brandSlug, m.slug)), label: pick(m.name, lang) }))}
      />
      <LinkList id="brands" title={ar ? "العلامات" : "Brands"} links={brands.map((b) => ({ href: L(`/brands/${b.slug}`), label: pick(b.name, lang) }))} />
      {faqs.length > 0 && (
        <section aria-labelledby="faq">
          <h2 id="faq" className="text-xl font-semibold">{ar ? "الأسئلة" : "Questions"}</h2>
          <FaqList items={faqs} />
        </section>
      )}
    </article>
  )
}
