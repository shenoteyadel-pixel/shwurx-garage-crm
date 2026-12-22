import type { Metadata } from "next"
import Link from "next/link"
import Image from "next/image"
import { notFound } from "next/navigation"
import { ArrowRight } from "lucide-react"
import { buildMetadata, localePath, pick, publicMedia, siteContext } from "@/lib/website/render"
import { BeforeAfter } from "@/components/site/before-after"
import type { MediaAsset } from "@/lib/website/types"

export async function generateMetadata(): Promise<Metadata> {
  const { doc, lang, preview } = await siteContext()
  return buildMetadata(doc, lang, "/projects", doc.catalog.projectsPage.seo, preview)
}

function embedUrl(url: string): { kind: "iframe" | "video"; src: string } | null {
  try {
    const u = new URL(url)
    if (u.protocol !== "https:") return null
    const yt = u.hostname.includes("youtu.be") ? u.pathname.slice(1) : u.searchParams.get("v")
    if (/youtube\.com|youtu\.be/.test(u.hostname) && yt && /^[\w-]{6,20}$/.test(yt)) {
      return { kind: "iframe", src: `https://www.youtube-nocookie.com/embed/${yt}` }
    }
    const vimeo = u.hostname.endsWith("vimeo.com") ? u.pathname.split("/").filter(Boolean).pop() : null
    if (vimeo && /^\d+$/.test(vimeo)) return { kind: "iframe", src: `https://player.vimeo.com/video/${vimeo}` }
    if (/\.(mp4|webm)$/i.test(u.pathname)) return { kind: "video", src: u.toString() }
  } catch {}
  return null
}

const img = (m: MediaAsset, lang: "en" | "ar") => ({ url: m.url, alt: pick(m.alt, lang), x: m.focalX, y: m.focalY })

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<{ brand?: string }> }) {
  const [{ doc, lang }, { brand }] = await Promise.all([siteContext(), searchParams])
  const page = doc.catalog.projectsPage
  if (!page.visible) notFound()
  const ar = lang === "ar"
  const all = doc.catalog.projects.filter((p) => p.visible && p.documented)
  const brands = doc.brands.filter((b) => all.some((p) => p.brandSlug === b.slug))
  const projects = brand ? all.filter((p) => p.brandSlug === brand) : all
  const bookHref = localePath(lang, doc.pages.appointment.visible ? "/appointment" : "/contact")
  const chip = "inline-flex h-11 shrink-0 items-center rounded-full border px-4 text-sm font-medium"

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 md:py-16 lg:px-8">
      <header className="max-w-2xl">
        <h1 className="text-balance text-3xl font-bold tracking-tight md:text-5xl">{pick(page.title, lang)}</h1>
        <p className="mt-4 text-pretty text-base leading-relaxed text-muted-foreground">{pick(page.intro, lang)}</p>
      </header>

      {brands.length > 1 && (
        <nav aria-label={ar ? "تصفية حسب الماركة" : "Filter by brand"} className="-mx-4 mt-8 flex gap-2 overflow-x-auto px-4 pb-2">
          <Link href={localePath(lang, "/projects")} aria-current={!brand ? "page" : undefined}
            className={`${chip} ${!brand ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>
            {ar ? "الكل" : "All"}
          </Link>
          {brands.map((b) => (
            <Link key={b.id} href={localePath(lang, `/projects?brand=${b.slug}`)} aria-current={brand === b.slug ? "page" : undefined}
              className={`${chip} ${brand === b.slug ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>
              {pick(b.name, lang)}
            </Link>
          ))}
        </nav>
      )}

      {projects.length === 0 ? (
        <div className="mt-10 flex flex-col items-start gap-4 rounded-2xl border border-border bg-card p-6">
          <p className="text-pretty leading-relaxed text-muted-foreground">
            {ar ? "نعمل على توثيق مشاريعنا الحقيقية. احجز موعدك أو تواصل معنا لمعرفة المزيد." : "We are documenting our real repairs. Book a visit or contact us to see recent work."}
          </p>
          <Link href={bookHref} className="inline-flex h-12 items-center gap-2 rounded-lg bg-primary px-6 font-semibold text-primary-foreground">
            {ar ? "احجز موعداً" : "Book a visit"} <ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden />
          </Link>
        </div>
      ) : (
        <ul className="mt-8 grid gap-6 md:grid-cols-2">
          {projects.map((p) => {
            const before = publicMedia(doc, p.beforeId)
            const after = publicMedia(doc, p.afterId)
            const gallery = p.mediaIds.map((id) => publicMedia(doc, id)).filter((m): m is MediaAsset => !!m)
            const video = p.videoUrl ? embedUrl(p.videoUrl) : null
            const b = doc.brands.find((x) => x.slug === p.brandSlug)
            const svc = doc.services.find((s) => s.slug === p.serviceSlug && s.visible)
            const vehicle = [b ? pick(b.name, lang) : "", p.model, p.year ? String(p.year) : ""].filter(Boolean).join(" ")
            return (
              <li key={p.id} id={p.slug} className="flex scroll-mt-24 flex-col gap-4 rounded-2xl border border-border bg-card p-4 md:p-5">
                {before && after ? (
                  <BeforeAfter before={img(before, lang)} after={img(after, lang)}
                    labels={{ before: ar ? "قبل" : "Before", after: ar ? "بعد" : "After", slider: ar ? "اسحب للمقارنة بين قبل وبعد" : "Drag to compare before and after" }} />
                ) : (after ?? gallery[0]) ? (
                  <div className="relative aspect-[4/3] overflow-hidden rounded-xl">
                    <Image src={(after ?? gallery[0])!.url} alt={pick((after ?? gallery[0])!.alt, lang)} fill sizes="(min-width: 768px) 50vw, 100vw" className="object-cover" />
                  </div>
                ) : null}
                <div className="flex flex-col gap-2 px-1">
                  {vehicle && <p className="text-sm font-medium text-accent">{vehicle}</p>}
                  <h2 className="text-balance text-xl font-semibold">{pick(p.title, lang)}</h2>
                  <p className="text-pretty text-sm leading-relaxed text-muted-foreground">{pick(p.summary, lang)}</p>
                  {pick(p.story, lang) && <p className="whitespace-pre-line text-pretty text-sm leading-relaxed">{pick(p.story, lang)}</p>}
                </div>
                {video && (
                  <div className="relative aspect-video overflow-hidden rounded-xl bg-muted">
                    {video.kind === "iframe" ? (
                      <iframe src={video.src} title={pick(p.title, lang)} loading="lazy" allow="encrypted-media; picture-in-picture" allowFullScreen className="absolute inset-0 h-full w-full" />
                    ) : (
                      <video src={video.src} controls preload="metadata" playsInline className="absolute inset-0 h-full w-full" />
                    )}
                  </div>
                )}
                {gallery.length > 0 && (
                  <ul className="-mx-1 flex gap-2 overflow-x-auto px-1">
                    {gallery.map((m) => (
                      <li key={m.id} className="relative h-20 w-28 shrink-0 overflow-hidden rounded-lg">
                        <Image src={m.url} alt={pick(m.alt, lang)} fill sizes="112px" className="object-cover" />
                      </li>
                    ))}
                  </ul>
                )}
                <div className="mt-auto flex flex-col gap-2 sm:flex-row">
                  <Link href={bookHref} className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-lg bg-primary px-5 font-semibold text-primary-foreground">
                    {ar ? "احجز إصلاحاً مماثلاً" : "Book a similar repair"}
                  </Link>
                  {svc && (
                    <Link href={localePath(lang, `/services/${svc.slug}`)} className="inline-flex h-12 flex-1 items-center justify-center rounded-lg border border-border px-5 font-semibold">
                      {pick(svc.name, lang)}
                    </Link>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
