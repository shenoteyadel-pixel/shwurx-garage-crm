"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"

const TABS = [
  { href: "/contracts", label: "Contracts" },
  { href: "/contracts/plans", label: "Plans" },
  { href: "/contracts/new", label: "New contract" },
]

export function ContractsHeader({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  const pathname = usePathname()
  return (
    <header className="flex flex-col gap-4">
      <nav aria-label="Contract sections" className="flex flex-wrap gap-1 border-b border-border">
        {TABS.map((t) => {
          const active = t.href === "/contracts" ? pathname === "/contracts" || /^\/contracts\/[0-9a-f-]{36}/.test(pathname) : pathname.startsWith(t.href)
          return (
            <Link
              key={t.href}
              href={t.href}
              aria-current={active ? "page" : undefined}
              className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
                active ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              {t.label}
            </Link>
          )
        })}
      </nav>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold text-balance">{title}</h1>
          {description && <p className="text-sm leading-relaxed text-muted-foreground text-pretty">{description}</p>}
        </div>
        {actions}
      </div>
    </header>
  )
}
