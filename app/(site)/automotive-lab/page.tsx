import type { Metadata } from "next"
import { buildMetadata, localePath, siteContext } from "@/lib/website/render"
import { LAB_BASE_PATH } from "@/lib/automotive-lab/registry"
import { LabHome } from "@/components/automotive-lab/lab-home"

const SEO = {
  title: { en: "SWURX Automotive Lab: interactive 3D car systems", ar: "مختبر SWURX للسيارات: أنظمة السيارة ثلاثية الأبعاد" },
  description: {
    en: "Explore how engines, turbochargers and cooling systems work in interactive 3D, and see what common faults look like.",
    ar: "استكشف كيف تعمل المحركات والشواحن التوربينية وأنظمة التبريد بتقنية ثلاثية الأبعاد التفاعلية، وتعرّف على الأعطال الشائعة.",
  },
}

export async function generateMetadata(): Promise<Metadata> {
  const { doc, lang, preview } = await siteContext()
  return buildMetadata(doc, lang, LAB_BASE_PATH, SEO as Parameters<typeof buildMetadata>[3], preview)
}

export default async function AutomotiveLabPage() {
  const { lang } = await siteContext()
  return <LabHome lang={lang} prefix={localePath(lang, "/") === "/" ? "" : "/ar"} />
}
