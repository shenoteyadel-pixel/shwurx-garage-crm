import type { Metadata } from "next"
import Link from "next/link"
import { getServerLocale } from "@/lib/i18n/server"
import { buildMetadata, localePath, siteContext } from "@/lib/website/render"
import { TOOLS, type ToolEntry } from "@/lib/tools/catalog"

const T = {
  en: {
    title: "Free automotive tools",
    intro: "Quick tools from the SWURX workshop. Results come from standard codes and formulas. We don't guess specifications or fitment; our team confirms those for your car.",
    ready: "Use now",
    elsewhere: "On our site",
    soon: "Coming soon",
    soonNote: "These need licensed technical data. We'll add them when it's in place rather than publish guesses.",
    open: "Open",
    advisorHint: "Use the AI advisor button at the bottom of the page.",
  },
  ar: {
    title: "أدوات سيارات مجانية",
    intro: "أدوات سريعة من ورشة SWURX. النتائج مبنية على رموز ومعادلات قياسية. لا نخمّن المواصفات أو التوافق، بل يؤكدها فريقنا لسيارتك.",
    ready: "متاحة الآن",
    elsewhere: "في موقعنا",
    soon: "قريباً",
    soonNote: "تحتاج هذه الأدوات إلى بيانات فنية مرخصة. سنضيفها عند توفرها بدلاً من نشر تخمينات.",
    open: "فتح",
    advisorHint: "استخدم زر المستشار الذكي أسفل الصفحة.",
  },
} as const

export async function generateMetadata(): Promise<Metadata> {
  const { doc, lang, preview } = await siteContext()
  const meta = buildMetadata(doc, lang, "/tools", { title: { en: T.en.title, ar: T.ar.title }, description: { en: T.en.intro, ar: T.ar.intro }, ogImageId: null, noindex: false }, preview)
  return { ...meta, title: { absolute: `${T[lang].title} · SWURX` } }
}

function Card({ tool, lang, href, cta }: { tool: ToolEntry; lang: "en" | "ar"; href?: string; cta?: string }) {
  const body = (
    <>
      <span className="font-semibold">{tool.title[lang]}</span>
      <span className="text-sm leading-relaxed text-muted-foreground">{tool.summary[lang]}</span>
      {cta && <span className="mt-auto text-sm font-medium text-primary">{cta}</span>}
    </>
  )
  return href ? (
    <Link href={href} className="flex h-full flex-col gap-2 rounded-xl border border-border p-4 transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      {body}
    </Link>
  ) : (
    <div className="flex h-full flex-col gap-2 rounded-xl border border-border p-4">{body}</div>
  )
}

export default async function ToolsPage() {
  const lang = await getServerLocale()
  const t = T[lang]
  const live = TOOLS.filter((x) => x.status === "live")
  const existing = TOOLS.filter((x) => x.status === "existing")
  const planned = TOOLS.filter((x) => x.status === "planned")

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-12 px-4 py-16 lg:px-8">
      <header className="flex max-w-2xl flex-col gap-3">
        <h1 className="text-balance text-4xl font-bold tracking-tight">{t.title}</h1>
        <p className="text-pretty leading-relaxed text-muted-foreground">{t.intro}</p>
      </header>

      <section aria-labelledby="ready" className="flex flex-col gap-4">
        <h2 id="ready" className="text-xl font-semibold">{t.ready}</h2>
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {live.map((tool) => (
            <li key={tool.slug}><Card tool={tool} lang={lang} href={localePath(lang, `/tools/${tool.slug}`)} cta={t.open} /></li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="elsewhere" className="flex flex-col gap-4">
        <h2 id="elsewhere" className="text-xl font-semibold">{t.elsewhere}</h2>
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {existing.map((tool) => (
            <li key={tool.slug}>
              {tool.href
                ? <Card tool={tool} lang={lang} href={localePath(lang, tool.href)} cta={t.open} />
                : <Card tool={tool} lang={lang} cta={t.advisorHint} />}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="soon" className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 id="soon" className="text-xl font-semibold">{t.soon}</h2>
          <p className="text-sm text-muted-foreground">{t.soonNote}</p>
        </div>
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {planned.map((tool) => <li key={tool.slug}><Card tool={tool} lang={lang} /></li>)}
        </ul>
      </section>
    </div>
  )
}
