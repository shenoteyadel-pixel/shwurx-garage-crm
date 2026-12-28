import Link from "next/link"
import { Building2, Car, Search, Store, Wrench } from "lucide-react"

const COPY = {
  en: {
    eyebrow: "SWURX Parts Marketplace",
    title: "The right part, checked against your car, from suppliers we verify.",
    intro:
      "Send one request with your VIN or part number. Verified suppliers quote, our team checks compatibility, and SWURX can fit the part with a digital warranty.",
    search: "Start a parts request",
    steps: [
      ["Request", "Share your VIN, OEM number or a photo of the old part."],
      ["Compare", "Verified suppliers quote price, delivery and warranty."],
      ["Fit & protect", "Book fitting at SWURX and get a digital parts passport."],
    ],
    portalsTitle: "Choose your portal",
    portals: [
      { icon: "car", title: "Vehicle owners", body: "Request parts, follow your quotes and see your invoices.", cta: "Customer login", href: "/portal/login", alt: "Check a request", altHref: "/request-status" },
      { icon: "wrench", title: "Garages", body: "Order parts for many vehicles from one account.", cta: "Register your garage", href: "/partners?type=garage" },
      { icon: "store", title: "Suppliers & distributors", body: "Receive live requests and send quotations.", cta: "Register as supplier", href: "/partners?type=supplier" },
    ],
    partnerNote: "Garage and supplier accounts are checked by SWURX before they go live. You get your sign-in link by email after approval.",
    staff: "SWURX staff sign in",
  },
  ar: {
    eyebrow: "سوق قطع الغيار SWURX",
    title: "القطعة الصحيحة، مطابقة لسيارتك، من موردين نتحقق منهم.",
    intro:
      "أرسل طلباً واحداً برقم الشاصي أو رقم القطعة. يقدم الموردون المعتمدون عروضهم، ويتحقق فريقنا من التوافق، ويمكن لـ SWURX تركيب القطعة مع ضمان رقمي.",
    search: "ابدأ طلب قطعة",
    steps: [
      ["اطلب", "أرسل رقم الشاصي أو رقم القطعة الأصلي أو صورة القطعة القديمة."],
      ["قارن", "يقدم الموردون المعتمدون السعر ومدة التوصيل والضمان."],
      ["ركّب واحمِ", "احجز التركيب لدى SWURX واحصل على جواز رقمي للقطعة."],
    ],
    portalsTitle: "اختر البوابة المناسبة",
    portals: [
      { icon: "car", title: "أصحاب السيارات", body: "اطلب القطع وتابع العروض وفواتيرك.", cta: "دخول العملاء", href: "/portal/login", alt: "تتبع طلب", altHref: "/request-status" },
      { icon: "wrench", title: "الكراجات", body: "اطلب قطعاً لعدة سيارات من حساب واحد.", cta: "سجّل كراجك", href: "/partners?type=garage" },
      { icon: "store", title: "الموردون والموزعون", body: "استقبل الطلبات مباشرة وأرسل عروض الأسعار.", cta: "سجّل كمورد", href: "/partners?type=supplier" },
    ],
    partnerNote: "تتحقق SWURX من حسابات الكراجات والموردين قبل تفعيلها. يصلك رابط الدخول بالبريد بعد الموافقة.",
    staff: "دخول موظفي SWURX",
  },
} as const

const ICONS = { car: Car, wrench: Wrench, store: Store } as const

export function MarketplacePortals({ lang, localize }: { lang: "en" | "ar"; localize: (href: string) => string }) {
  const t = COPY[lang]
  const local = (href: string) => (href.startsWith("/portal") ? href : localize(href))
  return (
    <section aria-labelledby="mp-title" className="border-b border-border bg-card/40">
      <div className="mx-auto flex max-w-6xl flex-col gap-10 px-4 py-12 md:py-16 lg:px-8">
        <div className="flex max-w-3xl flex-col gap-4">
          <p className="flex items-center gap-2 text-sm font-medium text-accent">
            <Building2 className="h-4 w-4" aria-hidden />
            {t.eyebrow}
          </p>
          <h1 id="mp-title" className="text-balance text-3xl font-bold tracking-tight md:text-5xl">
            {t.title}
          </h1>
          <p className="text-pretty text-base leading-relaxed text-muted-foreground md:text-lg">{t.intro}</p>
          <div>
            <a
              href="#request"
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Search className="h-4 w-4" aria-hidden />
              {t.search}
            </a>
          </div>
        </div>

        <ol className="grid gap-3 md:grid-cols-3">
          {t.steps.map(([name, body]) => (
            <li key={name} className="flex flex-col gap-1 rounded-xl border border-border bg-background p-4">
              <p className="font-semibold">{name}</p>
              <p className="text-sm leading-relaxed text-muted-foreground">{body}</p>
            </li>
          ))}
        </ol>

        <div id="portals" className="flex flex-col gap-4">
          <h2 className="text-xl font-semibold">{t.portalsTitle}</h2>
          <ul className="grid gap-4 md:grid-cols-3">
            {t.portals.map((p) => {
              const Icon = ICONS[p.icon]
              return (
                <li key={p.title} className="flex flex-col gap-3 rounded-2xl border border-border bg-background p-5">
                  <Icon className="h-6 w-6 text-accent" aria-hidden />
                  <div className="flex flex-col gap-1">
                    <h3 className="font-semibold">{p.title}</h3>
                    <p className="text-sm leading-relaxed text-muted-foreground">{p.body}</p>
                  </div>
                  <div className="mt-auto flex flex-wrap items-center gap-3">
                    <Link
                      href={local(p.href)}
                      className="rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {p.cta}
                    </Link>
                    {"altHref" in p && (
                      <Link href={local(p.altHref)} className="text-sm text-muted-foreground underline-offset-4 hover:underline">
                        {p.alt}
                      </Link>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {t.partnerNote}{" "}
            <Link href="/auth/login" className="underline underline-offset-4">
              {t.staff}
            </Link>
          </p>
        </div>
      </div>
    </section>
  )
}
