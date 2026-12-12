"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { cn } from "@/lib/utils"

const LINKS = [
  { href: "/business-center/dashboard", label: "Executive Dashboard" },
  { href: "/business-center/analysis", label: "AI CFO & Analysis" },
  { href: "/business-center/setup", label: "Financial Setup" },
  { href: "/business-center/transfers", label: "Bank Transfers" },
  { href: "/business-center/profile", label: "Corporate Profile" },
  { href: "/business-center/data-sources", label: "Data Sources" },
]

export function BusinessCenterNav() {
  const pathname = usePathname()
  return (
    <nav aria-label="Business Center sections" className="flex gap-1 overflow-x-auto border-b border-border">
      {LINKS.map((l) => {
        const active = pathname === l.href
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors",
              active
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {l.label}
          </Link>
        )
      })}
    </nav>
  )
}
