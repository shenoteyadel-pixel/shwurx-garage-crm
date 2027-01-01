import type React from "react"
import type { Metadata } from "next"
import { SiteHeader } from "@/components/site/site-header"
import { SiteFooter } from "@/components/site/site-footer"
import { TrackingGate } from "@/components/site/tracking-gate"
import { consentNeeded } from "@/lib/website/consent-needed"
import { PreviewBar } from "@/components/site/preview-bar"
import { SiteTracking } from "@/components/site-tracking"
import { localePath, pick, publicMedia, SITE_URL, siteContext, visibleNav } from "@/lib/website/render"
import { buildSiteGraph, jsonLdString } from "@/lib/website/structured-data"
import { effectiveAnalytics, siteAnalytics } from "@/lib/website/analytics-server"
import { normalizeRuntime } from "@/lib/website/analytics"
import { ConsentBanner } from "@/components/site/consent-banner"
import { AiAdvisor } from "@/components/site/ai-advisor"

export async function generateMetadata(): Promise<Metadata> {
  try {
    const { doc } = await siteContext()
    const token = (await effectiveAnalytics(doc)).searchConsoleToken
    const bing = process.env.BING_SITE_VERIFICATION?.trim()
    if (!token && !bing) return {}
    return {
      verification: {
        ...(token ? { google: token } : {}),
        ...(bing ? { other: { "msvalidate.01": bing } } : {}),
      },
    }
  } catch {
    return {}
  }
}

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const { doc, lang, preview, previewLabel } = await siteContext()
  // Master switch, preview, non-production deployments and the host allowlist
  // are all applied in one place.
  const tags = normalizeRuntime(await siteAnalytics(doc, preview).catch((e) => {
      console.error("site analytics unavailable; tags disabled for this render", e)
      return null
    }),
  )
  const ar = lang === "ar"
  const siteLogo = publicMedia(doc, doc.business.logoId)

  return (
    <div className="flex min-h-svh flex-col bg-background text-foreground" lang={lang} dir={ar ? "rtl" : "ltr"}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLdString(
            buildSiteGraph({
              doc,
              lang,
              origin: SITE_URL,
              pick,
              logoUrl: siteLogo ? (siteLogo.url.startsWith("/") ? `${SITE_URL}${siteLogo.url}` : siteLogo.url) : null,
            }),
          ),
        }}
      />
      <SiteTracking tags={tags} />
      <TrackingGate tags={tags} />
      {consentNeeded(tags) && <ConsentBanner lang={lang} privacyHref={localePath(lang, "/privacy")} />}
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground"
      >
        {ar ? "انتقل إلى المحتوى" : "Skip to content"}
      </a>
      {preview && <PreviewBar label={previewLabel ?? "Draft"} />}
      <SiteHeader
        logo={siteLogo ? { url: siteLogo.url, alt: pick(siteLogo.alt, lang) || "SHWURX" } : null}
        nav={[
          ...visibleNav(doc, doc.nav.header).map((l) => ({ href: localePath(lang, l.href), label: pick(l.label, lang) })),
          ...(doc.catalog.partsPage.visible
            ? [{ href: localePath(lang, "/spare-parts"), label: ar ? "سوق قطع الغيار" : "Parts Marketplace" }]
            : []),
          { href: localePath(lang, "/automotive-lab"), label: ar ? "مختبر السيارات" : "Automotive Lab" },
        ]}
        more={[
          { on: doc.catalog.estimatorPage.visible, href: "/estimate", en: "Get an estimate", ar: "احصل على تقدير" },
          { on: doc.catalog.packagesPage.visible, href: "/packages", en: "Service packages", ar: "باقات الخدمة" },
          { on: doc.catalog.projectsPage.visible, href: "/projects", en: "Our projects", ar: "أعمالنا" },
        ]
          .filter((l) => l.on)
          .map((l) => ({ href: localePath(lang, l.href), label: ar ? l.ar : l.en }))}
        moreLabel={ar ? "المزيد" : "More"}
        homeHref={localePath(lang, "/")}
        enquireHref={localePath(lang, doc.pages.appointment.visible ? "/appointment" : "/contact#enquire")}
        enquireLabel={ar ? "احجز موعداً" : "Book an appointment"}
        trackHref="/track"
        trackLabel={ar ? "تتبع سيارتك" : "Track your car"}
        menuLabel={ar ? "القائمة" : "Menu"}
        loginHref="/portal/login"
        loginLabel={ar ? "دخول العملاء" : "Customer login"}
      />
      <main id="main" className="flex-1">
        {children}
      </main>
      <SiteFooter doc={doc} lang={lang} showPrivacyChoices={consentNeeded(tags)} />
      <AiAdvisor
        lang={lang}
        bookHref={localePath(lang, doc.pages.appointment.visible ? "/appointment" : "/contact#enquire")}
        whatsapp={doc.business.whatsapp.trim() || null}
      />
    </div>
  )
}
