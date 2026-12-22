import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { ShieldCheck } from "lucide-react"
import { buildMetadata, localePath, pick, siteContext } from "@/lib/website/render"
import { EnquiryForm } from "@/components/site/enquiry-form"
import { ContactActions } from "@/components/site/contact-actions"

const QUALITY = {
  en: [
    ["Genuine", "Made by the car maker, in its branded box."],
    ["OE / OES", "Made by the original supplier, same spec."],
    ["Aftermarket", "Quality third-party part, lower price."],
    ["Used", "Tested second-hand part, when available."],
  ],
  ar: [
    ["أصلي", "من الشركة المصنعة للسيارة وبعلبتها."],
    ["OE / OES", "من المورد الأصلي وبنفس المواصفات."],
    ["بديل", "قطعة بجودة جيدة من طرف ثالث وبسعر أقل."],
    ["مستعمل", "قطعة مستعملة مفحوصة عند توفرها."],
  ],
} as const

export async function generateMetadata(): Promise<Metadata> {
  const { doc, lang, preview } = await siteContext()
  return buildMetadata(doc, lang, "/spare-parts", doc.catalog.partsPage.seo, preview)
}

export default async function PartsPage() {
  const { doc, lang, preview } = await siteContext()
  const page = doc.catalog.partsPage
  if (!page.visible) notFound()
  const ar = lang === "ar"
  const f = doc.forms.enquiry
  const template = ar
    ? "رقم الشاصي (VIN):\nرقم القطعة (إن وجد):\nالجودة المطلوبة (أصلي / OE / بديل / مستعمل):\nالقطعة المطلوبة:"
    : "VIN:\nOEM part number (if known):\nQuality wanted (Genuine / OE / Aftermarket / Used):\nPart needed:"

  return (
    <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 md:py-16 lg:grid-cols-5 lg:px-8">
      <div className="flex flex-col gap-8 lg:col-span-2">
        <header>
          <h1 className="text-balance text-3xl font-bold tracking-tight md:text-5xl">{pick(page.title, lang)}</h1>
          <p className="mt-4 text-pretty text-base leading-relaxed text-muted-foreground">{pick(page.intro, lang)}</p>
        </header>

        <section aria-labelledby="quality-h" className="flex flex-col gap-3">
          <h2 id="quality-h" className="text-lg font-semibold">{ar ? "خيارات الجودة" : "Quality options"}</h2>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
            {QUALITY[lang].map(([name, body]) => (
              <li key={name} className="rounded-xl border border-border bg-card p-4">
                <p className="font-medium">{name}</p>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{body}</p>
              </li>
            ))}
          </ul>
        </section>

        {pick(page.privacyNote, lang) && (
          <p className="flex gap-2 text-sm leading-relaxed text-muted-foreground">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden />
            {pick(page.privacyNote, lang)}
          </p>
        )}

        <ContactActions
          phone={doc.business.phone}
          whatsapp={doc.business.whatsapp}
          callLabel={ar ? "اتصل" : "Call"}
          whatsappLabel={ar ? "واتساب" : "WhatsApp"}
          whatsappText={template}
          context="parts"
        />
      </div>

      <div className="lg:col-span-3">
        {f.enabled ? (
          <EnquiryForm
            lang={lang}
            formId="enquiry"
            heading={ar ? "اطلب قطعة غيار" : "Request a part"}
            intro={ar ? "أرسل رقم الشاصي أو رقم القطعة وسنرد بالسعر والتوفر." : "Send your VIN or part number and we'll reply with price and availability."}
            labels={{
              name: pick(f.labels.name, lang),
              phone: pick(f.labels.phone, lang),
              brand: pick(f.labels.brand, lang),
              model: pick(f.labels.model, lang),
              year: pick(f.labels.year, lang),
              service: pick(f.labels.service, lang),
              details: ar ? "تفاصيل القطعة" : "Part details",
              submit: ar ? "أرسل الطلب" : "Send request",
            }}
            privacyNote={pick(f.privacyNote, lang)}
            privacyHref={localePath(lang, "/privacy")}
            successTitle={pick(f.successTitle, lang)}
            successBody={pick(f.successBody, lang)}
            nextSteps={pick(f.nextSteps, lang)}
            brands={doc.brands
              .filter((b) => b.visible)
              .map((b) => ({ slug: b.slug, name: pick(b.name, lang), models: b.models.map((m) => m.name), serviceSlugs: b.serviceSlugs }))}
            services={[]}
            defaultDetails={template}
            preview={preview}
          />
        ) : (
          <p className="rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground">
            {ar ? "يرجى الاتصال بنا أو مراسلتنا عبر واتساب." : "Please call or WhatsApp us."}
          </p>
        )}
      </div>
    </div>
  )
}
