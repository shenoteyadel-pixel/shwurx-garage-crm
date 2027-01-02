import type { Metadata } from "next"
import { buildMetadata, localePath, pick, siteContext } from "@/lib/website/render"
import { allFaults, faultKey, faultPath, isReviewed, resolveReview } from "@/lib/website/guides"
import { getGuideApprovals } from "@/lib/website/guides/approvals"
import { LinkList } from "@/components/site/guide-sections"
import type { SeoFields } from "@/lib/website/types"

export const dynamic = "force-dynamic"

function indexSeo(anyReviewed: boolean): SeoFields {
  return {
    title: { en: "Common Luxury Car Faults Explained", ar: "شرح الأعطال الشائعة في السيارات الفاخرة" },
    description: {
      en: "Plain-language guides to common luxury car warnings and faults, what they can mean and how SHWURX in Al Quoz diagnoses them.",
      ar: "أدلة مبسطة لأشهر تحذيرات وأعطال السيارات الفاخرة، وما قد تعنيه، وكيف تشخّصها شوركس في القوز.",
    },
    ogImageId: null,
    // An index of drafts only would be a thin page; keep it out of search until one guide is approved.
    noindex: !anyReviewed,
  }
}

export async function generateMetadata(): Promise<Metadata> {
  const { doc, lang, preview } = await siteContext()
  const approvals = await getGuideApprovals()
  const anyReviewed = allFaults().some((f) => isReviewed(resolveReview(f.review, approvals, faultKey(f.slug))))
  return buildMetadata(doc, lang, "/faults", indexSeo(anyReviewed), preview)
}

export default async function FaultsIndex() {
  const { lang } = await siteContext()
  const ar = lang === "ar"
  const seo = indexSeo(false)
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-8 px-4 py-12 md:py-16 lg:px-8">
      <header className="flex flex-col gap-4">
        <h1 className="text-balance text-3xl font-bold tracking-tight md:text-5xl">{pick(seo.title, lang)}</h1>
        <p className="text-pretty text-base leading-relaxed text-muted-foreground">{pick(seo.description, lang)}</p>
      </header>
      <LinkList
        id="faults"
        title={ar ? "الأعطال" : "Faults"}
        links={allFaults().map((f) => ({ href: localePath(lang, faultPath(f.slug)), label: pick(f.title, lang) }))}
      />
    </div>
  )
}
