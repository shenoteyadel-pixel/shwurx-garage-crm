import type { Metadata } from "next"
import { buildMetadata, localePath, siteContext } from "@/lib/website/render"
import { RequestStatusLookup } from "@/components/site/request-status-lookup"
import { normalizeTrackingCode } from "@/lib/website/parts-request"

export const dynamic = "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const { doc, lang, preview } = await siteContext()
  const meta = buildMetadata(
    doc,
    lang,
    "/request-status",
    {
      title: { en: "Check request status", ar: "تحقق من حالة الطلب" },
      description: {
        en: "Check the status of your spare parts or quotation request with your tracking code.",
        ar: "تحقق من حالة طلب قطع الغيار أو عرض السعر باستخدام رقم المتابعة.",
      },
      ogImageId: null,
      noindex: true,
    },
    preview,
  )
  return { ...meta, robots: { index: false, follow: false } }
}

export default async function RequestStatusPage({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const [{ lang }, sp] = await Promise.all([siteContext(), searchParams])
  const ar = lang === "ar"
  return (
    <div className="mx-auto flex max-w-xl flex-col gap-6 px-4 py-12 md:py-16">
      <header>
        <h1 className="text-balance text-3xl font-bold tracking-tight md:text-4xl">{ar ? "حالة الطلب" : "Request status"}</h1>
        <p className="mt-3 text-pretty text-base leading-relaxed text-muted-foreground">
          {ar
            ? "أدخل رقم المتابعة ورقم الجوال الذي استخدمته في الطلب."
            : "Enter your tracking code and the mobile number you used on the request."}
        </p>
      </header>
      <RequestStatusLookup
        lang={lang}
        defaultCode={normalizeTrackingCode(sp.code) ?? ""}
        partsHref={localePath(lang, "/spare-parts")}
      />
    </div>
  )
}
