"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import { Search, Menu, X, ArrowRight, UserRound, CalendarCheck, ChevronDown } from "lucide-react"
import { cn } from "@/lib/utils"
import { track } from "@/lib/site-track"
import { stripLocale } from "@/lib/website/paths"
import { CompactSiteControls, SiteControlsStacked } from "@/components/site/site-controls"
import { BrandLogo } from "@/components/brand-logo"

export interface HeaderLink {
  href: string
  label: string
}

function MoreMenu({
  label,
  links,
  overflowLinks = [],
  isActive,
}: {
  label: string
  links: HeaderLink[]
  /** Main links that move into this menu until the 2xl breakpoint gives them room inline. */
  overflowLinks?: HeaderLink[]
  isActive: (href: string) => boolean
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const pathname = usePathname()
  const anyActive = links.some((l) => isActive(l.href))
  const overflowActive = overflowLinks.some((l) => isActive(l.href))
  const items = [
    ...overflowLinks.map((l) => ({ ...l, overflow: true })),
    ...links.map((l) => ({ ...l, overflow: false })),
  ]

  useEffect(() => setOpen(false), [pathname])

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    document.addEventListener("mousedown", onDown)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("mousedown", onDown)
      document.removeEventListener("keydown", onKey)
    }
  }, [open])

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="site-more-menu"
        className={cn(
          "relative flex h-20 items-center gap-1 whitespace-nowrap px-2 text-sm font-semibold transition 2xl:px-3",
          anyActive
            ? "text-primary"
            : overflowActive
              ? "text-primary 2xl:text-foreground/80 2xl:hover:text-foreground"
              : "text-foreground/80 hover:text-foreground",
        )}
      >
        {label}
        <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} strokeWidth={2.5} aria-hidden="true" />
        {anyActive && <span className="absolute inset-x-2 bottom-0 h-1 rounded-t-full bg-primary 2xl:inset-x-3" />}
        {!anyActive && overflowActive && (
          <span className="absolute inset-x-2 bottom-0 h-1 rounded-t-full bg-primary 2xl:hidden" />
        )}
      </button>
      {open && (
        <ul
          id="site-more-menu"
          className="absolute end-0 top-full z-50 mt-1 flex w-56 flex-col gap-1 rounded-xl border border-border bg-popover p-2 text-popover-foreground shadow-lg"
        >
          {items.map((l) => {
            const active = isActive(l.href)
            return (
              <li key={l.href} className={cn(l.overflow && "2xl:hidden")}>
                <Link
                  href={l.href}
                  onClick={() => setOpen(false)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex min-h-10 items-center justify-between rounded-lg px-3 text-sm font-semibold transition",
                    active ? "bg-primary/10 text-primary" : "hover:bg-accent",
                  )}
                >
                  {l.label}
                  <ArrowRight className="h-4 w-4 opacity-50 rtl:rotate-180" aria-hidden="true" />
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

const OVERFLOW_COUNT = 2

export function SiteHeader({
  nav,
  more = [],
  moreLabel = "More",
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
  moreLabel?: string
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
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:h-20 lg:px-6 2xl:max-w-screen-2xl">
        <Link href={homeHref} className="shrink-0" aria-label="SHWURX Auto Service Center">
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo.url} alt={logo.alt} className="h-10 w-auto max-w-40 object-contain sm:h-12 sm:max-w-44" />
          ) : (
            <BrandLogo variant="mark" className="h-10 sm:h-12 xl:h-11" />
          )}
        </Link>

        <nav aria-label="Main" className="ms-auto hidden items-center xl:flex">
          {nav.map((l, i) => {
            const active = isActive(l.href)
            return (
              <Link
                key={l.href}
                href={l.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex h-20 items-center whitespace-nowrap px-2 text-sm font-semibold transition 2xl:px-3",
                  i >= nav.length - OVERFLOW_COUNT && "hidden 2xl:flex",
                  active ? "text-primary" : "text-foreground/80 hover:text-foreground",
                )}
              >
                {l.label}
                {active && <span className="absolute inset-x-2 bottom-0 h-1 rounded-t-full bg-primary 2xl:inset-x-3" />}
              </Link>
            )
          })}
          {(more.length > 0 || nav.length > OVERFLOW_COUNT) && (
            <MoreMenu
              label={moreLabel}
              links={more}
              overflowLinks={nav.slice(-OVERFLOW_COUNT)}
              isActive={isActive}
            />
          )}
        </nav>

        <div className="ms-auto flex items-center gap-2 xl:ms-3">
          <div className="hidden items-center gap-2 xl:flex">
            <Link
              href={trackHref}
              aria-label={trackLabel}
              title={trackLabel}
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-border text-foreground/80 transition hover:bg-accent hover:text-foreground"
            >
              <Search className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
            </Link>
            <Link
              href={loginHref}
              aria-label={loginLabel}
              title={loginLabel}
              onClick={() => track("cta_click", { label: "customer_login_header" })}
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-border text-foreground/80 transition hover:bg-accent hover:text-foreground"
            >
              <UserRound className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
            </Link>
            <CompactSiteControls />
          </div>
          <Link
            href={enquireHref}
            onClick={() => track("cta_click", { label: "enquire_header" })}
            className="hidden h-11 items-center gap-2 whitespace-nowrap rounded-lg bg-primary px-5 text-sm font-bold text-primary-foreground shadow-sm transition hover:opacity-90 sm:inline-flex xl:h-10 xl:px-4"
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
