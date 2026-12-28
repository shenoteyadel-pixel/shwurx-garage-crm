"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useI18n } from "@/lib/i18n/provider"
import { cn } from "@/lib/utils"

type L = { href: string; en: string; ar: string; badge?: number }

const MARKET: L[] = [
  { href: "/parts-network/dashboard", en: "Dashboard", ar: "لوحة التحكم" },
  { href: "/parts-network/inbox", en: "Inbox", ar: "صندوق الطلبات" },
  { href: "/parts-network/requests", en: "Parts Requests", ar: "طلبات القطع" },
  { href: "/parts-network/orders", en: "Orders", ar: "الطلبيات" },
  { href: "/parts-network/inventory", en: "Inventory", ar: "المخزون" },
  { href: "/parts-network/notifications", en: "Notifications", ar: "الإشعارات" },
  { href: "/parts-network/join", en: "Register", ar: "التسجيل" },
  { href: "/parts-network/admin", en: "Admin", ar: "الإدارة" },
]

const INTEL: L[] = [
  { href: "/parts-network", en: "Supplier Selection", ar: "اختيار المورد" },
  { href: "/parts-network/assistant", en: "AI Parts Assistant", ar: "مساعد القطع الذكي" },
  { href: "/parts-network/passports", en: "Parts Passports", ar: "جوازات القطع" },
  { href: "/parts-network/warranty", en: "Warranty Terms", ar: "شروط الضمان" },
  { href: "/parts-network/claims", en: "Warranty Claims", ar: "مطالبات الضمان" },
  { href: "/parts-network/security", en: "Security & Payments", ar: "الأمان والمدفوعات" },
  { href: "/parts-network/control", en: "AI Control Centre", ar: "مركز التحكم الذكي" },
]

export function NetworkNav({ unread = 0, inboxNew = 0, hide = [] }: { unread?: number; inboxNew?: number; hide?: string[] }) {
  const path = usePathname()
  const { lang } = useI18n()
  const row = (label: string, links: L[]) => (
    <nav aria-label={label} className="flex gap-1 overflow-x-auto rounded-xl border border-border bg-card p-1">
      {links.filter((l) => !hide.includes(l.href)).map((l) => {
        const active = l.href === "/parts-network" ? path === l.href : path.startsWith(l.href)
        const count = l.href === "/parts-network/notifications" ? unread : l.href === "/parts-network/inbox" ? inboxNew : 0
        const countLabel = l.href === "/parts-network/inbox" ? " new" : " unread"
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? "page" : undefined}
            className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition", active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent hover:text-foreground")}
          >
            {lang === "ar" ? l.ar : l.en}
            {count > 0 && <span className="rounded-full bg-destructive px-1.5 text-xs text-destructive-foreground">{count}<span className="sr-only">{countLabel}</span></span>}
          </Link>
        )
      })}
    </nav>
  )
  return (
    <div className="flex flex-col gap-2">
      {row(lang === "ar" ? "السوق" : "Marketplace", MARKET)}
      {row(lang === "ar" ? "الذكاء والضمان" : "Intelligence & warranty", INTEL)}
    </div>
  )
}
