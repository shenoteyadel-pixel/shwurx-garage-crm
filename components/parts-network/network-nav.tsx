"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { cn } from "@/lib/utils"

const LINKS = [
  { href: "/parts-network", label: "Supplier Selection" },
  { href: "/parts-network/assistant", label: "AI Parts Assistant" },
  { href: "/parts-network/passports", label: "Parts Passports" },
  { href: "/parts-network/warranty", label: "Warranty Terms" },
  { href: "/parts-network/claims", label: "Warranty Claims" },
  { href: "/parts-network/security", label: "Security & Payments" },
  { href: "/parts-network/control", label: "AI Control Centre" },
]

export function NetworkNav() {
  const path = usePathname()
  return (
    <nav aria-label="Parts Network" className="flex gap-1 overflow-x-auto rounded-xl border border-border bg-card p-1">
      {LINKS.map((l) => {
        const active = l.href === "/parts-network" ? path === l.href : path.startsWith(l.href)
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? "page" : undefined}
            className={cn("whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition", active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent hover:text-foreground")}
          >
            {l.label}
          </Link>
        )
      })}
    </nav>
  )
}
