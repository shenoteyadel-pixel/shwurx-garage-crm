"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useEffect, useState } from "react"
import { Search, Menu, X, ArrowRight, UserRound, CalendarCheck } from "lucide-react"
import { cn } from "@/lib/utils"
import { track } from "@/lib/site-track"
import { stripLocale } from "@/lib/website/paths"
import { CompactSiteControls, SiteControlsStacked } from "@/components/site/site-controls"
import { BrandLogo } from "@/components/brand-logo"

export interface HeaderLink {
  href: string
  label: string
}

export function SiteHeader({
  nav,
  more = [],
  homeHref,
  enquireHref,
  enquireLabel,
  trackHref,
  trackLabel,
  menuLabel,
  loginHref,
  loginLabel,
  logo = null,
}: {
  logo?: { url: string; alt: string } | null
  loginHref: string
  loginLabel: string
  nav: HeaderLink[]
  more?: HeaderLink[]
  homeHref: string
  enquireHref: string
  enquireLabel: string
  trackHref: string
  trackLabel: string
  menuLabel: string
}) {
  const pathname = usePathname()
  const current = stripLocale(pathname).path
  const [open, setOpen] = useState(false)
  const isActive = (href: string) => {
    const p = stripLocale(href).path
    return p === "/" ? current === "/" : current === p || current.startsWith(p + "/")
  }

  useEffect(() => setOpen(false), [pathname])

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:h-[72px] lg:px-6 xl:max-w-none xl:gap-3 xl:px-5 2xl:max-w-[1760px] 2xl:gap-8 2xl:px-10">
        <Link href={homeHref} className="shrink-0" aria-label="SHWURX Auto Service Center">
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo.url} alt={logo.alt} className="h-10 w-auto max-w-40 object-contain sm:h-11 sm:max-w-44" />
          ) : (
            <BrandLogo variant="mark" className="h-9 sm:h-10 xl:h-9 2xl:h-11" />
          )}
        </Link>

        <nav aria-label="Main" className="hidden min-w-0 flex-1 items-center justify-center gap-x-2 xl:flex 2xl:gap-x-4 min-[1760px]:gap-x-6">
          {[...nav, ...more].map((l) => {
            const active = isActive(l.href)
            return (
              <Link
                key={l.href}
                href={l.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex h-[72px] items-center whitespace-nowrap text-[13px] font-medium transition-colors min-[1760px]:text-sm",
                  active ? "text-primary" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {l.label}
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-primary transition-opacity",
                    active ? "opacity-100" : "opacity-0",
                  )}
                />
              </Link>
            )
          })}
        </nav>

        <div className="ms-auto flex shrink-0 items-center gap-2 xl:ms-0 2xl:gap-3">
          <div className="hidden items-center gap-0.5 border-e border-border pe-2 xl:flex 2xl:gap-1 2xl:pe-3">
            <Link
              href={trackHref}
              aria-label={trackLabel}
              title={trackLabel}
              className="flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <Search className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            </Link>
            <Link
              href={loginHref}
              aria-label={loginLabel}
              title={loginLabel}
              onClick={() => track("cta_click", { label: "customer_login_header" })}
              className="flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <UserRound className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            </Link>
            <CompactSiteControls />
          </div>
          <Link
            href={enquireHref}
            onClick={() => track("cta_click", { label: "enquire_header" })}
            className="hidden h-11 items-center gap-2 whitespace-nowrap rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground transition hover:opacity-90 sm:inline-flex xl:h-10 xl:px-3.5 xl:text-[13px] 2xl:px-5 2xl:text-sm"
          >
            <CalendarCheck className="h-4 w-4" strokeWidth={2.5} aria-hidden="true" />
            {enquireLabel}
          </Link>
          <Link
            href={trackHref}
            aria-label={trackLabel}
            className="flex h-11 w-11 items-center justify-center rounded-lg border border-border text-foreground transition hover:bg-accent xl:hidden"
          >
            <Search className="h-5 w-5" strokeWidth={2.25} />
          </Link>
          <button
            type="button"
            className="flex h-11 w-11 items-center justify-center rounded-lg border border-border text-foreground transition hover:bg-accent xl:hidden"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-controls="site-mobile-menu"
            aria-label={menuLabel}
          >
            {open ? <X className="h-5 w-5" strokeWidth={2.25} /> : <Menu className="h-5 w-5" strokeWidth={2.25} />}
          </button>
        </div>
      </div>

      {open && (
        <div id="site-mobile-menu" className="max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-border bg-background xl:hidden">
          <nav aria-label="Main" className="mx-auto flex max-w-7xl flex-col gap-1 px-4 py-4">
            {[...nav, ...more].map((l) => {
              const active = isActive(l.href)
              return (
                <Link
                  key={l.href}
                  href={l.href}
                  onClick={() => setOpen(false)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex min-h-12 items-center justify-between rounded-lg px-4 text-base font-semibold transition",
                    active ? "bg-primary/10 text-primary" : "text-foreground hover:bg-accent",
                  )}
                >
                  {l.label}
                  <ArrowRight className="h-4 w-4 opacity-50 rtl:rotate-180" aria-hidden="true" />
                </Link>
              )
            })}
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Link
                href={enquireHref}
                onClick={() => {
                  setOpen(false)
                  track("cta_click", { label: "enquire_mobile" })
                }}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-base font-bold text-primary-foreground"
              >
                <CalendarCheck className="h-5 w-5" strokeWidth={2.5} aria-hidden="true" />
                {enquireLabel}
              </Link>
              <Link
                href={loginHref}
                onClick={() => {
                  setOpen(false)
                  track("cta_click", { label: "customer_login_mobile" })
                }}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-lg border border-border px-4 text-base font-semibold text-foreground hover:bg-accent"
              >
                <UserRound className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
                {loginLabel}
              </Link>
            </div>
            <div className="mt-4 border-t border-border pt-4">
              <SiteControlsStacked />
            </div>
          </nav>
        </div>
      )}
    </header>
  )
}
