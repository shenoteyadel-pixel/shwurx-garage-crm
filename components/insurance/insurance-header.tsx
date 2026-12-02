"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { cn } from "@/lib/utils"

const TABS = [
  { href: "/insurance", label: "Dashboard" },
  { href: "/insurance/claims", label: "Claims" },
  { href: "/insurance/approvals", label: "Pending approvals" },
  { href: "/insurance/companies", label: "Companies" },
]

export function InsuranceHeader({
  title,
  description,
  actions,
}: {
  title: string
  description?: string
  actions?: React.ReactNode
}) {
  const pathname = usePathname()
  return (
    <header className="flex flex-col gap-4">
      <nav aria-label="Insurance sections" className="flex flex-wrap gap-1 border-b border-border">
        {TABS.map((t) => {
          const active = t.href === "/insurance" ? pathname === t.href : pathname.startsWith(t.href)
          return (
            <Link
              key={t.href}
              href={t.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "-mb-px border-b-2 px-3 py-2 text-sm",
                active ? "border-primary font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {t.label}
            </Link>
          )
        })}
      </nav>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-balance text-2xl font-semibold">{title}</h1>
          {description && <p className="text-pretty text-sm text-muted-foreground">{description}</p>}
        </div>
        {actions}
      </div>
    </header>
  )
}

export function StatusBadge({ label, className }: { label: string; className: string }) {
  return <span className={cn("inline-flex whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium", className)}>{label}</span>
}
