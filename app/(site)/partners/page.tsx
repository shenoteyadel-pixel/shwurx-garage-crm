import type { Metadata } from "next"
import { BadgeCheck, FileCheck2, ShieldCheck } from "lucide-react"
import { buildMetadata, siteContext } from "@/lib/website/render"
import { PartnerJoinForm } from "@/components/site/partner-join-form"

const COPY = {
  en: {
    title: "Join the SWURX Parts Network",
    intro: "Garages, parts suppliers and distributors can register here. Every business is checked by our team before the account goes live.",
    steps: [
      ["Register", "Tell us about your business and your trade licence."],
      ["Verification", "A SWURX administrator checks your licence and brand authorisations."],
      ["Go live", "Once approved, you can request or quote parts on the network."],
    ],
    note: "Vehicle owners do not need to register here. Use the spare parts request page instead.",
  },
  ar: {
    title: "انضم إلى شبكة قطع الغيار SWURX",
    intro: "يمكن للكراجات وموردي قطع الغيار والموزعين التسجيل هنا. يتحقق فريقنا من كل منشأة قبل تفعيل الحساب.",
    steps: [
      ["التسجيل", "أخبرنا عن منشأتك ورخصتك التجارية."],
      ["التحقق", "يتحقق أحد مسؤولي SWURX من الرخصة واعتمادات العلامات التجارية."],
      ["التفعيل", "بعد الموافقة، يمكنك طلب قطع الغيار أو تقديم عروض الأسعار على الشبكة."],
    ],
    note: "لا يحتاج أصحاب السيارات إلى التسجيل هنا. استخدم صفحة طلب قطع الغيار بدلاً من ذلك.",
  },
} as const

const ICONS = [FileCheck2, ShieldCheck, BadgeCheck]

export async function generateMetadata(): Promise<Metadata> {
  const { doc, lang, preview } = await siteContext()
  const c = COPY[lang === "ar" ? "ar" : "en"]
  const meta = buildMetadata(doc, lang, "/partners", { title: { en: COPY.en.title, ar: COPY.ar.title }, description: { en: COPY.en.intro, ar: COPY.ar.intro }, ogImageId: null, noindex: false }, preview)
  return { ...meta, title: { absolute: `${c.title} · SWURX` } }
}

const PARTNER_KINDS = ["garage", "supplier", "distributor"] as const
type PartnerKind = (typeof PARTNER_KINDS)[number]

export default async function PartnersPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string | string[] }>
}) {
  const [{ lang }, sp] = await Promise.all([siteContext(), searchParams])
  const l = lang === "ar" ? "ar" : "en"
  const c = COPY[l]
  const requested = Array.isArray(sp.type) ? sp.type[0] : sp.type
  const initialKind: PartnerKind | undefined = PARTNER_KINDS.includes(requested as PartnerKind) ? (requested as PartnerKind) : undefined
  return (
    <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 md:py-16 lg:grid-cols-5 lg:px-8">
      <div className="flex flex-col gap-6 lg:col-span-2">
        <h1 className="text-balance text-3xl font-bold tracking-tight md:text-4xl">{c.title}</h1>
        <p className="text-pretty leading-relaxed text-muted-foreground">{c.intro}</p>
        <ol className="flex flex-col gap-4">
          {c.steps.map(([title, body], i) => {
            const Icon = ICONS[i]
            return (
              <li key={title} className="flex gap-3">
                <Icon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
                <div className="flex flex-col gap-0.5">
                  <span className="font-semibold">{title}</span>
                  <span className="text-sm leading-relaxed text-muted-foreground">{body}</span>
                </div>
              </li>
            )
          })}
        </ol>
        <p className="text-sm leading-relaxed text-muted-foreground">{c.note}</p>
      </div>
      <div className="lg:col-span-3">
        <PartnerJoinForm key={initialKind} lang={l} initialKind={initialKind} />
      </div>
    </div>
  )
}
