import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { getServerLocale } from "@/lib/i18n/server"
import { buildMetadata, localePath, siteContext } from "@/lib/website/render"
import { TOOLS, liveTool } from "@/lib/tools/catalog"
import { VinTool } from "@/components/site/tools/vin-tool"
import { UnitConverter } from "@/components/site/tools/unit-converter"
import { TyreReader } from "@/components/site/tools/tyre-reader"

export function generateStaticParams() {
  return TOOLS.filter((t) => t.status === "live").map((t) => ({ tool: t.slug }))
}

export async function generateMetadata({ params }: { params: Promise<{ tool: string }> }): Promise<Metadata> {
  const { tool } = await params
  const entry = liveTool(tool)
  if (!entry) return {}
  const { doc, lang, preview } = await siteContext()
  const meta = buildMetadata(doc, lang, `/tools/${entry.slug}`, { title: entry.title, description: entry.summary, ogImageId: null, noindex: false }, preview)
  return { ...meta, title: { absolute: `${entry.title[lang]} · SWURX` } }
}

export default async function ToolPage({ params }: { params: Promise<{ tool: string }> }) {
  const { tool } = await params
  const entry = liveTool(tool)
  if (!entry) notFound()
  const lang = await getServerLocale()

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-8 px-4 py-16 lg:px-8">
      <nav aria-label={lang === "ar" ? "مسار التنقل" : "Breadcrumb"}>
        <Link href={localePath(lang, "/tools")} className="text-sm text-muted-foreground hover:text-foreground">
          {lang === "ar" ? "الأدوات" : "Tools"}
        </Link>
      </nav>
      <header className="flex flex-col gap-3">
        <h1 className="text-balance text-3xl font-bold tracking-tight md:text-4xl">{entry.title[lang]}</h1>
        <p className="text-pretty leading-relaxed text-muted-foreground">{entry.summary[lang]}</p>
      </header>
      {entry.slug === "vin-decoder" && (
        <VinTool lang={lang} partsHref={localePath(lang, "/spare-parts")} bookHref={localePath(lang, "/appointment")} />
      )}
      {entry.slug === "unit-converter" && <UnitConverter lang={lang} />}
      {entry.slug === "tyre-size" && <TyreReader lang={lang} contactHref={localePath(lang, "/contact")} />}
    </div>
  )
}
