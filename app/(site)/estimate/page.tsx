import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { buildMetadata, localePath, pick, siteContext } from "@/lib/website/render"
import { isPublishablePrice } from "@/lib/website/pricing"
import { Estimator, type EstimatorTarget } from "@/components/site/estimator"
import { ContactActions } from "@/components/site/contact-actions"

export async function generateMetadata(): Promise<Metadata> {
  const { doc, lang, preview } = await siteContext()
  return buildMetadata(doc, lang, "/estimate", doc.catalog.estimatorPage.seo, preview)
}

export default async function EstimatePage({ searchParams }: { searchParams: Promise<{ target?: string }> }) {
  const { doc, lang, preview } = await siteContext()
  const page = doc.catalog.estimatorPage
  if (!page.visible) notFound()
  const { target } = await searchParams
  const ar = lang === "ar"
  const f = doc.forms.enquiry

  const targets: EstimatorTarget[] = [
    ...doc.catalog.packages.filter((p) => p.visible).map((p) => ({ key: `package:${p.slug}`, kind: "package" as const, slug: p.slug, name: pick(p.name, lang) })),
    ...doc.services.filter((s) => s.visible).map((s) => ({ key: `service:${s.slug}`, kind: "service" as const, slug: s.slug, name: pick(s.name, lang) })),
  ]
  // Only approved, sane prices ever leave the server.
  const rules = doc.catalog.priceRules.filter(isPublishablePrice).map(({ note: _note, ...r }) => r)
  const brands = doc.brands
    .filter((b) => b.visible)
    .map((b) => ({ slug: b.slug, name: pick(b.name, lang), models: b.models.map((m) => m.name), serviceSlugs: b.serviceSlugs }))

  return (
    <div className="mx-auto max-w-5xl px-4 py-12 md:py-16 lg:px-8">
      <header className="max-w-2xl">
        <h1 className="text-balance text-3xl font-bold tracking-tight md:text-5xl">{pick(page.title, lang)}</h1>
        <p className="mt-4 text-pretty text-base leading-relaxed text-muted-foreground">{pick(page.intro, lang)}</p>
      </header>

      <div className="mt-10">
        <Estimator
          lang={lang}
          preview={preview}
          targets={targets}
          rules={rules}
          brands={brands}
          initialTarget={targets.some((t) => t.key === target) ? target! : ""}
          disclaimer={pick(page.disclaimer, lang)}
          bookHref={localePath(lang, doc.pages.appointment.visible ? "/appointment" : "/contact")}
          form={
            f.enabled
              ? {
                  lang,
                  heading: ar ? "اطلب عرض سعر" : "Request a quotation",
                  intro: "",
                  labels: {
                    name: pick(f.labels.name, lang),
                    phone: pick(f.labels.phone, lang),
                    brand: pick(f.labels.brand, lang),
                    model: pick(f.labels.model, lang),
                    year: pick(f.labels.year, lang),
                    service: pick(f.labels.service, lang),
                    details: pick(f.labels.details, lang),
                    submit: pick(f.labels.submit, lang),
                  },
                  privacyNote: pick(f.privacyNote, lang),
                  privacyHref: localePath(lang, "/privacy"),
                  successTitle: pick(f.successTitle, lang),
                  successBody: pick(f.successBody, lang),
                  nextSteps: pick(f.nextSteps, lang),
                  brands,
                  services: doc.services.filter((s) => s.visible).map((s) => ({ slug: s.slug, name: pick(s.name, lang) })),
                }
              : null
          }
        />
      </div>

      <div className="mt-10 max-w-md">
        <ContactActions
          phone={doc.business.phone}
          whatsapp={doc.business.whatsapp}
          callLabel={ar ? "اتصل" : "Call"}
          whatsappLabel={ar ? "واتساب" : "WhatsApp"}
          whatsappText={ar ? "مرحباً، أريد عرض سعر لسيارتي." : "Hello, I would like a price for my car."}
          context="estimate"
        />
      </div>
    </div>
  )
}
