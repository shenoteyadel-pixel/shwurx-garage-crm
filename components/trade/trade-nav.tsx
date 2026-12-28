"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { cn } from "@/lib/utils"
import type { TradeSide } from "@/lib/trade/live"

export function TradeNav({ side }: { side: TradeSide }) {
  const path = usePathname()
  const items = [
    { href: "/trade", label: side === "supplier" ? "Inbox" : "Requests" },
    ...(side === "buyer" || side === "customer" ? [{ href: "/trade/requests/new", label: "New request" }] : []),
    { href: "/trade/orders", label: "Orders" },
    { href: "/trade/settings/alerts", label: "Email alerts" },
  ]
  return (
    <nav aria-label="Trade" className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-4">
      {items.map((i) => {
        const active = i.href === "/trade" ? path === "/trade" || path.startsWith("/trade/requests/") && !path.endsWith("/new") : path.startsWith(i.href)
        return (
          <Link
            key={i.href}
            href={i.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium",
              active ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {i.label}
          </Link>
        )
      })}
    </nav>
  )
}
