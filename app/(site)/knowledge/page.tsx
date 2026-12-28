import type { Metadata } from "next"
import Link from "next/link"
import { buildMetadata, pick, siteContext } from "@/lib/website/render"
import { listLiveArticles } from "@/lib/blog"
import {
  TAG_FIELDS,
  TAG_LABEL,
  TAG_PARAM,
  facetCounts,
  knowledgeHref,
  matchesKnowledge,
  readKnowledgeFilters,
  type KnowledgeFilters,
  type TagField,
} from "@/lib/knowledge"
import { ArticleCard } from "@/components/site/article-card"

export const dynamic = "force-dynamic"

const UI = {
  en: {
    title: "Knowledge centre",
    intro: "Find workshop guides and real case studies by model, engine, gearbox, symptom or fault code. Every article is checked by a SWURX technician.",
    type: "Type",
    all: "All",
    guide: "Guides",
    caseStudy: "Case studies",
    brand: "Brand",
    clear: "Clear filters",
    results: (n: number) => (n === 1 ? "1 article" : `${n} articles`),
    empty: "Nothing matches these filters yet. Clear a filter or ask our team.",
    none: "No knowledge articles are published yet.",
    ask: "Ask about your car",
    filters: "Filters",
  },
  ar: {
    title: "مركز المعرفة",
    intro: "ابحث عن أدلة الورشة ودراسات الحالة الحقيقية حسب الموديل أو المحرك أو ناقل الحركة أو العَرَض أو رمز العطل. يراجع فني من SWURX كل مقالة.",
    type: "النوع",
    all: "الكل",
    guide: "أدلة",
    caseStudy: "دراسات حالة",
    brand: "العلامة",
    clear: "مسح عوامل التصفية",
    results: (n: number) => `${n} مقالة`,
    empty: "لا توجد نتائج لهذه التصفية بعد. امسح أحد الخيارات أو اسأل فريقنا.",
    none: "لم تُنشر مقالات معرفة بعد.",
    ask: "اسأل عن سيارتك",
    filters: "التصفية",
  },
}

type Search = Promise<Record<string, string | string[] | undefined>>

function params(f: KnowledgeFilters): Record<string, string | undefined> {
  const p: Record<string, string | undefined> = { brand: f.brand, type: f.kind }
  for (const field of TAG_FIELDS) p[TAG_PARAM[field]] = f.tags[field]
  return p
}

export async function generateMetadata({ searchParams }: { searchParams: Search }): Promise<Metadata> {
  const [{ doc, lang, preview }, sp] = await Promise.all([siteContext(), searchParams])
  const meta = buildMetadata(
    doc,
    lang,
    "/knowledge",
    { title: { en: UI.en.title, ar: UI.ar.title }, description: { en: UI.en.intro, ar: UI.ar.intro }, ogImageId: null, noindex: false },
    preview,
  )
  const f = readKnowledgeFilters(sp)
  if (!meta.robots && (f.brand || f.kind || Object.keys(f.tags).length > 0)) meta.robots = { index: false, follow: true }
  return { ...meta, title: { absolute: `${UI[lang].title}${pick(doc.seo.titleSuffix, lang)}` } }
}

function Chip({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      className={
        active
          ? "inline-flex min-h-9 items-center rounded-full bg-primary px-3.5 text-sm font-semibold text-primary-foreground"
          : "inline-flex min-h-9 items-center rounded-full border border-border px-3.5 text-sm hover:border-primary/60"
      }
    >
      {children}
    </Link>
  )
}

export default async function KnowledgePage({ searchParams }: { searchParams: Search }) {
  const [{ doc, lang }, sp] = await Promise.all([siteContext(), searchParams])
  const u = UI[lang]
  const live = await listLiveArticles(lang)
  const f = readKnowledgeFilters(sp)
  const base = params(f)
  const items = live.filter((a) => matchesKnowledge(a, f))
  const filtered = !!(f.brand || f.kind || Object.keys(f.tags).length)
  const brandName = (slug: string | null) => (slug ? pick(doc.brands.find((b) => b.slug === slug)?.name, lang) : "")

  const toggle = (key: string, value: string | undefined, current: string | undefined) =>
    knowledgeHref(lang, { ...base, [key]: current?.toLowerCase() === value?.toLowerCase() ? undefined : value })

  const brandSlugs = [...new Set(live.map((a) => a.brandSlug).filter((s): s is string => !!s))]
    .filter((s) => doc.brands.some((b) => b.slug === s && b.visible))
    .sort((x, y) => brandName(x).localeCompare(brandName(y), lang))

  const facets = TAG_FIELDS.map((field) => ({ field, values: facetCounts(items, field) })).filter(
    (g) => g.values.length > 0 || f.tags[g.field],
  )

  return (
    <div className="mx-auto max-w-6xl px-4 py-16 lg:px-8 lg:py-24">
      <header className="max-w-2xl">
        <h1 className="text-balance text-4xl font-bold tracking-tight lg:text-5xl">{u.title}</h1>
        <p className="mt-4 text-pretty text-lg leading-relaxed text-muted-foreground">{u.intro}</p>
      </header>

      {live.length === 0 ? (
        <p className="mt-10 rounded-xl border border-dashed border-border bg-card/40 p-12 text-center text-muted-foreground">{u.none}</p>
      ) : (
        <>
          <section aria-label={u.filters} className="mt-10 flex flex-col gap-6 rounded-2xl border border-border bg-card p-5 lg:p-6">
            <FilterGroup label={u.type}>
              <Chip href={knowledgeHref(lang, { ...base, type: undefined })} active={!f.kind}>{u.all}</Chip>
              <Chip href={toggle("type", "guide", f.kind)} active={f.kind === "guide"}>{u.guide}</Chip>
              <Chip href={toggle("type", "case_study", f.kind)} active={f.kind === "case_study"}>{u.caseStudy}</Chip>
            </FilterGroup>

            {brandSlugs.length > 1 && (
              <FilterGroup label={u.brand}>
                {brandSlugs.map((s) => (
                  <Chip key={s} href={toggle("brand", s, f.brand)} active={f.brand === s}>{brandName(s)}</Chip>
                ))}
              </FilterGroup>
            )}

            {facets.map(({ field, values }) => (
              <FacetGroup key={field} field={field} values={values} lang={lang} selected={f.tags[field]} toggle={toggle} />
            ))}

            {filtered && (
              <Link href={knowledgeHref(lang, {})} className="self-start text-sm font-semibold text-primary hover:underline">
                {u.clear}
              </Link>
            )}
          </section>

          <p className="mt-6 text-sm text-muted-foreground" aria-live="polite">{u.results(items.length)}</p>

          {items.length === 0 ? (
            <p className="mt-6 rounded-xl border border-dashed border-border bg-card/40 p-12 text-center text-muted-foreground">{u.empty}</p>
          ) : (
            <ul className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((a) => (
                <li key={a.id} className="relative">
                  {a.knowledge.kind === "case_study" && (
                    <span className="pointer-events-none absolute start-3 top-3 z-10 rounded-full bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground">
                      {u.caseStudy}
                    </span>
                  )}
                  <ArticleCard article={a} lang={lang} brandName={brandName(a.brandSlug)} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  )
}

function FilterGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{label}</h2>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  )
}

function FacetGroup({
  field,
  values,
  lang,
  selected,
  toggle,
}: {
  field: TagField
  values: { value: string; count: number }[]
  lang: "en" | "ar"
  selected?: string
  toggle: (key: string, value: string | undefined, current: string | undefined) => string
}) {
  const shown = selected && !values.some((v) => v.value.toLowerCase() === selected.toLowerCase()) ? [{ value: selected, count: 0 }, ...values] : values
  return (
    <FilterGroup label={TAG_LABEL[lang][field]}>
      {shown.map((v) => {
        const active = selected?.toLowerCase() === v.value.toLowerCase()
        return (
          <Chip key={v.value} href={toggle(TAG_PARAM[field], v.value, selected)} active={active}>
            <span dir={field === "faultCodes" || field === "engines" ? "ltr" : undefined}>{v.value}</span>
            {v.count > 0 && <span className={active ? "ms-1.5 opacity-80" : "ms-1.5 text-muted-foreground"}>{v.count}</span>}
          </Chip>
        )
      })}
    </FilterGroup>
  )
}
