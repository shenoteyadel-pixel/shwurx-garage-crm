import type { Metadata } from "next"
import { getServerLocale } from "@/lib/i18n/server"
import { buildMetadata, siteContext } from "@/lib/website/render"
import { COUNTRIES } from "@/lib/regions/catalog"
import { countryAvailability } from "@/lib/regions/config"
import { regionConfig } from "@/lib/regions/store"

export const dynamic = "force-dynamic"

const T = {
  en: {
    title: "Where we operate",
    intro: "SWURX confirms delivery and service only in the countries listed as operational. Other countries can send an enquiry, and we reply with what is possible. We never promise delivery before confirming it.",
    operational: "Operational",
    operationalSub: "Confirmed delivery and service coverage.",
    enquiry: "International enquiries",
    enquirySub: "You can ask about parts. Delivery, price and timing are confirmed case by case.",
    none: "None at the moment.",
    days: (d: number) => `Typical delivery: ${d} day${d === 1 ? "" : "s"}`,
    services: { parts: "Parts", service: "Workshop service", warranty: "Warranty" },
  },
  ar: {
    title: "أين نعمل",
    intro: "تؤكد SWURX التوصيل والخدمة فقط في الدول المدرجة كدول تشغيلية. يمكن للدول الأخرى إرسال استفسار، وسنرد بما هو ممكن. لا نعد بالتوصيل قبل تأكيده.",
    operational: "دول تشغيلية",
    operationalSub: "تغطية مؤكدة للتوصيل والخدمة.",
    enquiry: "استفسارات دولية",
    enquirySub: "يمكنك السؤال عن القطع. يتم تأكيد التوصيل والسعر والمدة لكل طلب على حدة.",
    none: "لا يوجد حالياً.",
    days: (d: number) => `مدة التوصيل المعتادة: ${d} يوم`,
    services: { parts: "قطع الغيار", service: "خدمة الورشة", warranty: "الضمان" },
  },
} as const

export async function generateMetadata(): Promise<Metadata> {
  const { doc, lang, preview } = await siteContext()
  const meta = buildMetadata(doc, lang, "/coverage", { title: { en: T.en.title, ar: T.ar.title }, description: { en: T.en.intro, ar: T.ar.intro }, ogImageId: null, noindex: false }, preview)
  return { ...meta, title: { absolute: `${T[lang].title} · SWURX` } }
}

export default async function CoveragePage() {
  const lang = await getServerLocale()
  const t = T[lang]
  const config = await regionConfig()
  const rows = COUNTRIES.map((info) => ({ info, a: countryAvailability(config, info.code) })).filter((r) => r.a?.acceptsEnquiries)
  const operational = rows.filter((r) => r.a?.confirmedDelivery)
  const enquiry = rows.filter((r) => !r.a?.confirmedDelivery)

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-10 px-4 py-16 lg:px-8">
      <header className="flex flex-col gap-3">
        <h1 className="text-balance text-4xl font-bold tracking-tight">{t.title}</h1>
        <p className="text-pretty leading-relaxed text-muted-foreground">{t.intro}</p>
      </header>

      <section aria-labelledby="op" className="flex flex-col gap-3">
        <h2 id="op" className="text-xl font-semibold">{t.operational}</h2>
        <p className="text-sm text-muted-foreground">{t.operationalSub}</p>
        {operational.length === 0 ? <p className="text-sm">{t.none}</p> : (
          <ul className="flex flex-col divide-y divide-border rounded-xl border border-border">
            {operational.map(({ info, a }) => (
              <li key={info.code} className="flex flex-col gap-1 p-4">
                <span className="font-medium">{info.name[lang]}</span>
                <span className="text-sm text-muted-foreground">
                  {(Object.keys(t.services) as (keyof typeof t.services)[]).filter((s) => a?.services[s]).map((s) => t.services[s]).join(" · ")}
                </span>
                {a?.deliveryDays != null && <span className="text-sm text-muted-foreground">{t.days(a.deliveryDays)}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="enq" className="flex flex-col gap-3">
        <h2 id="enq" className="text-xl font-semibold">{t.enquiry}</h2>
        <p className="text-sm text-muted-foreground">{t.enquirySub}</p>
        {enquiry.length === 0 ? <p className="text-sm">{t.none}</p> : (
          <ul className="flex flex-wrap gap-2">
            {enquiry.map(({ info }) => <li key={info.code} className="rounded-full border border-border px-3 py-1 text-sm">{info.name[lang]}</li>)}
          </ul>
        )}
      </section>
    </div>
  )
}
