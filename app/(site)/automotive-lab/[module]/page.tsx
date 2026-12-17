import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { buildMetadata, localePath, siteContext } from "@/lib/website/render"
import { LAB_BASE_PATH, getLabModule, labModulePath } from "@/lib/automotive-lab/registry"
import { LabExperience } from "@/components/automotive-lab/lab-experience"

type Props = { params: Promise<{ module: string }> }

function liveModule(id: string) {
  const m = getLabModule(id)
  return m && m.status === "live" && m.sim ? m : null
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const m = liveModule((await params).module)
  if (!m) return {}
  const { doc, lang, preview } = await siteContext()
  return buildMetadata(doc, lang, labModulePath(m.id), m.seo as Parameters<typeof buildMetadata>[3], preview)
}

export default async function LabModulePage({ params }: Props) {
  const m = liveModule((await params).module)
  if (!m) notFound()
  const { doc, lang } = await siteContext()
  return (
    <LabExperience
      module={m}
      lang={lang}
      homeHref={localePath(lang, LAB_BASE_PATH)}
      bookingHref={localePath(lang, doc.pages.appointment.visible ? "/appointment" : "/contact#enquire")}
      whatsapp={doc.business.whatsapp.trim() || null}
    />
  )
}
