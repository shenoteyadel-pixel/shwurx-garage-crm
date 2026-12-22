import type { Metadata } from "next"
import Link from "next/link"
import Image from "next/image"
import { notFound } from "next/navigation"
import { ArrowRight, Check, Clock } from "lucide-react"
import { buildMetadata, localePath, pick, publicMedia, siteContext } from "@/lib/website/render"
import { formatAed, fromPrice } from "@/lib/website/pricing"

export async function generateMetadata(): Promise<Metadata> {
  const { doc, lang, preview } = await siteContext()
  return buildMetadata(doc, lang, "/packages", doc.catalog.packagesPage.seo, preview)
}

export default async function PackagesPage() {
  const { doc, lang } = await siteContext()
  const page = doc.catalog.packagesPage
  if (!page.visible) notFound()
  const packages = doc.catalog.packages.filter((p) => p.visible)
  const bookHref = localePath(lang, doc.pages.appointment.visible ? "/appointment" : "/contact")
  const ar = lang === "ar"

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 md:py-16 lg:px-8">
      <header className="max-w-2xl">
        <h1 className="text-balance text-3xl font-bold tracking-tight md:text-5xl">{pick(page.title, lang)}</h1>
        <p className="mt-4 text-pretty text-base leading-relaxed text-muted-foreground">{pick(page.intro, lang)}</p>
      </header>

      <ul className="mt-10 grid gap-4 md:grid-cols-2">
        {packages.map((p) => {
          const from = fromPrice(doc.catalog.priceRules, "package", p.slug)
          const img = publicMedia(doc, p.imageId)
          return (
            <li key={p.id} id={p.slug} className="flex scroll-mt-24 flex-col overflow-hidden rounded-2xl border border-border bg-card">
              {img && (
                <div className="relative aspect-[16/9] w-full">
                  <Image
                    src={img.url}
                    alt={pick(img.alt, lang)}
                    fill
                    sizes="(min-width: 768px) 50vw, 100vw"
                    className="object-cover"
                    style={{ objectPosition: `${img.focalX}% ${img.focalY}%` }}
                  />
                </div>
              )}
              <div className="flex flex-1 flex-col gap-5 p-6">
                <div className="flex flex-col gap-2">
                  <h2 className="text-xl font-semibold">{pick(p.name, lang)}</h2>
                  <p className="text-pretty text-sm leading-relaxed text-muted-foreground">{pick(p.summary, lang)}</p>
                </div>

                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  {from !== null ? (
                    <p className="text-2xl font-bold text-primary">
                      <span className="me-1 text-sm font-medium text-muted-foreground">{ar ? "يبدأ من" : "From"}</span>
                      {formatAed(from, lang)}
                    </p>
                  ) : (
                    <p className="text-base font-semibold text-foreground">{ar ? "السعر حسب السيارة — اطلب عرض سعر" : "Price depends on your car — request a quote"}</p>
                  )}
                  {pick(p.duration, lang) && (
                    <span className="inline-flex items-center gap-1 text-sm text-muted-foreground">
                      <Clock className="h-4 w-4" aria-hidden /> {pick(p.duration, lang)}
                    </span>
                  )}
                </div>

                {p.includes.length > 0 && (
                  <ul className="flex flex-col gap-2 text-sm">
                    {p.includes.map((i) => (
                      <li key={i.id} className="flex gap-2">
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden />
                        <span className="leading-relaxed">
                          <span className="font-medium">{pick(i.title, lang)}</span>
                          {pick(i.body, lang) && <span className="text-muted-foreground"> — {pick(i.body, lang)}</span>}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="mt-auto flex flex-col gap-2 sm:flex-row">
                  <Link
                    href={`${bookHref}?package=${encodeURIComponent(p.slug)}`}
                    className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-lg bg-primary px-5 font-semibold text-primary-foreground hover:opacity-90"
                  >
                    {ar ? "احجز هذه الباقة" : "Book this package"} <ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden />
                  </Link>
                  {doc.catalog.estimatorPage.visible && (
                    <Link
                      href={localePath(lang, `/estimate?target=package:${encodeURIComponent(p.slug)}`)}
                      className="inline-flex h-12 flex-1 items-center justify-center rounded-lg border border-border px-5 font-semibold hover:border-primary/50"
                    >
                      {ar ? "احسب لسيارتي" : "Price for my car"}
                    </Link>
                  )}
                </div>
              </div>
            </li>
          )
        })}
      </ul>

      {packages.length === 0 && (
        <p className="mt-10 rounded-2xl border border-border bg-card p-6 text-muted-foreground">
          {ar ? "الباقات قيد الإعداد. تواصل معنا للحصول على عرض سعر." : "Packages are being prepared. Contact us for a quote."}
        </p>
      )}
    </div>
  )
}
