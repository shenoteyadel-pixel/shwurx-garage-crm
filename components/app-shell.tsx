"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useState } from "react"
import { UnsavedChangesGuard } from "@/components/unsaved-changes-guard"
import { cn } from "@/lib/utils"
import { signOut } from "@/lib/actions"
import { NotificationBell } from "@/components/notification-bell"
import { ThemeToggle } from "@/components/theme-toggle"
import { LanguageToggle } from "@/components/site/site-controls"
import { CrmAssist } from "@/components/crm/crm-assist"
import { CrmSearch } from "@/components/crm/crm-search"
import { PerformanceBanner } from "@/components/performance/performance-banner"
import { useI18n } from "@/lib/i18n/provider"
import { getCrmDict, roleLabel } from "@/lib/i18n/crm"
import {
  LayoutDashboard,
  Package,
  Plus,
  LogOut,
  Menu,
  X,
  Car,
  Workflow,
  Truck,
  Warehouse,
  PackageCheck,
  ShoppingBag,
  ShoppingCart,
  FileText,
  BarChart3,
  Settings,
  Users,
  ShieldCheck,
  CalendarClock,
  Fingerprint,
  KeySquare,
  Inbox,
  Trash2,
  History,
  RotateCcw,
  Bot,
  ScanLine,
  NotebookPen,
  Sparkles,
  Clock,
  Wrench,
  Landmark,
  Megaphone,
  Wallet,
  Receipt,
  Trophy,
  Gauge,
  CreditCard,
  Target,
  ListChecks,
  DatabaseBackup,
  Tag,
  Activity,
  Umbrella,
  FlaskConical,
  Store,
  BadgeCheck,
  MessageSquareWarning,
} from "lucide-react"

// Nav is grouped into labeled sections so every area — especially admin tools
// like Users & Roles and Settings — is easy to find instead of being lost at
// the bottom of one long flat list. Each item declares the permissions that
// reveal it: `anyOf` = show when the user has at least one; `ownerOnly` = owner
// only; items with neither are shown to all staff. A group renders only when at
// least one of its items is visible to the current user.
const NAV_GROUPS = [
  {
    label: null,
    items: [
      { href: "/crm", label: "Dashboard", icon: LayoutDashboard },
      { href: "/attendance", label: "Check In / Out", icon: Fingerprint, exceptRoles: ["marketing"] },
      { href: "/me", label: "My Pay & Target", icon: Wallet },
      { href: "/gate-pass", label: "Gate Pass & Keys", icon: KeySquare, anyOf: ["gate_pass.release"] },
      { href: "/control-center", label: "AI Control Center", icon: Sparkles, ownerOnly: true },
      { href: "/ai-marketing", label: "AI Marketing Manager", icon: Megaphone, ownerOnly: true },
      { href: "/business-center", label: "Business Center", icon: Landmark, ownerOnly: true },
    ],
  },
  {
    label: "Finance",
    items: [
      { href: "/finance", label: "Finance & Audit", icon: Wallet, anyOf: ["reports.financial", "payments.view"] },
      { href: "/finance/expenses", label: "Expenses & Salaries", icon: Receipt, anyOf: ["expenses.manage", "payroll.manage", "reports.financial"] },
      { href: "/finance/parts-sales", label: "Parts Sales Report", icon: ShoppingBag, anyOf: ["reports.financial"] },
      { href: "/finance/unassigned-parts", label: "Parts Not on a Car", icon: Package, anyOf: ["reports.financial"] },
      { href: "/reports/vat", label: "VAT Return", icon: Landmark, anyOf: ["reports.view"] },
      { href: "/finance/subscriptions", label: "Subscriptions & Renewals", icon: CalendarClock, anyOf: ["subscriptions.manage", "subscriptions.approve", "subscriptions.view_assigned"] },
      { href: "/finance/continuity", label: "Critical Services", icon: Activity, anyOf: ["continuity.view"] },
    ],
  },
  {
    label: "Workshop",
    items: [
      { href: "/advisor", label: "Advisor AI", icon: Bot, anyOf: ["jobs.view_all"] },
      { href: "/flow", label: "Car Flow", icon: Workflow, anyOf: ["jobs.view_all", "flow.view"] },
      { href: "/jobs", label: "Job Cards", icon: Car, anyOf: ["jobs.view_all", "jobs.view_assigned"] },
      { href: "/technician", label: "My Tasks", icon: Wrench, anyOf: ["jobs.view_all", "jobs.view_assigned"] },
      { href: "/master", label: "Master Tech", icon: Wrench, anyOf: ["tasks.assign"] },
      { href: "/appointments", label: "Appointments", icon: CalendarClock, anyOf: ["appointments.view"] },
      { href: "/history", label: "History", icon: History, anyOf: ["jobs.view_all"] },
      { href: "/comebacks", label: "Comebacks", icon: RotateCcw, anyOf: ["jobs.view_all"] },
    ],
  },
  {
    label: "Sales & Customers",
    items: [
      { href: "/leads", label: "Leads", icon: Inbox, anyOf: ["leads.view"] },
      { href: "/customers", label: "Customers", icon: Users, anyOf: ["customers.view"] },
      { href: "/loyalty/cards", label: "Loyalty Cards", icon: CreditCard, roles: ["owner", "service_advisor"] },
      { href: "/invoices", label: "Invoices", icon: FileText, anyOf: ["invoices.view"] },
      { href: "/parts-sales", label: "Spare Parts Sales", icon: ShoppingBag, anyOf: ["parts_sales.view"] },
      { href: "/marketing", label: "Website Control Center", icon: Megaphone, anyOf: ["marketing.view", "marketing.manage", "website.manage"] },
      { href: "/growth", label: "Growth Intelligence", icon: Activity, roles: ["owner", "general_manager"] },
      { href: "/guide-reviews", label: "Guide Approvals", icon: FileText, roles: ["owner", "general_manager"] },
      { href: "/automotive-lab", label: "Automotive Lab", icon: FlaskConical },
    ],
  },
  {
    label: "Parts & Purchasing",
    items: [
      { href: "/parts", label: "Parts", icon: Package, anyOf: ["parts.view"] },
      { href: "/pricing", label: "Price Catalog", icon: Tag, anyOf: ["quotations.edit", "settings.manage"] },
      { href: "/labour", label: "Labour & Hours", icon: Clock, anyOf: ["quotations.edit", "settings.manage"] },
      { href: "/settings/addon-catalog", label: "Add-on Catalog", icon: Tag, anyOf: ["settings.manage"] },
      { href: "/purchasing", label: "Purchasing", icon: ShoppingCart, anyOf: ["purchase_orders.manage", "parts.view"] },
      { href: "/purchasing/invoices", label: "Scan Invoice", icon: ScanLine, anyOf: ["purchase_orders.manage", "parts.view"] },
      { href: "/purchasing/day-report", label: "Day Report", icon: NotebookPen, anyOf: ["purchase_orders.manage", "parts.manage"] },
      { href: "/store", label: "Store Requests", icon: PackageCheck, anyOf: ["parts.view"] },
      { href: "/inventory", label: "Store / Inventory", icon: Warehouse, anyOf: ["parts.view"] },
      { href: "/suppliers", label: "Suppliers", icon: Truck, anyOf: ["parts.view"] },
    ],
  },
  {
    label: "Parts Marketplace",
    items: [
      { href: "/marketplace", label: "Marketplace Overview", icon: Store, anyOf: ["marketplace.view"] },
      { href: "/marketplace/businesses", label: "Suppliers & Garages", icon: BadgeCheck, anyOf: ["marketplace.view"] },
      { href: "/marketplace/requests", label: "Requests & Quotes", icon: Inbox, anyOf: ["marketplace.view"] },
      { href: "/marketplace/orders", label: "Orders & Deliveries", icon: Truck, anyOf: ["marketplace.view"] },
      { href: "/marketplace/passports", label: "Parts Passports", icon: ScanLine, anyOf: ["marketplace.view"] },
      { href: "/marketplace/warranty", label: "Warranty & Claims", icon: ShieldCheck, anyOf: ["marketplace.view"] },
      { href: "/marketplace/disputes", label: "Complaints & Disputes", icon: MessageSquareWarning, anyOf: ["marketplace.view"] },
      { href: "/marketplace/finance", label: "Payments & Commissions", icon: Wallet, anyOf: ["marketplace.finance"] },
      { href: "/marketplace/performance", label: "Supplier Performance", icon: Gauge, anyOf: ["marketplace.view"] },
      { href: "/marketplace/reports", label: "Marketplace Reports", icon: BarChart3, anyOf: ["marketplace.finance", "reports.financial"] },
      { href: "/marketplace/settings", label: "Marketplace Settings", icon: Settings, anyOf: ["marketplace.settings"] },
      { href: "/marketplace/regions", label: "Countries & Currencies", icon: Settings, anyOf: ["marketplace.settings"] },
      { href: "/marketplace/markets", label: "Markets (Owner)", icon: Settings, anyOf: ["marketplace.settings"] },
    ],
  },
  {
  label: "Insurance",
  items: [
  { href: "/insurance", label: "Insurance Dashboard", icon: Umbrella, anyOf: ["insurance.view"] },
  { href: "/insurance/claims", label: "Insurance Claims", icon: FileText, anyOf: ["insurance.view"] },
  { href: "/insurance/approvals", label: "Pending Approvals", icon: ListChecks, anyOf: ["insurance.view"] },
  { href: "/insurance/companies", label: "Insurance Companies", icon: Landmark, anyOf: ["insurance.view"] },
  ],
  },
  {
  label: "Warranty & Service",
  items: [
  { href: "/contracts", label: "Contracts", icon: FileText, anyOf: ["contracts.view"] },
  { href: "/contracts/plans", label: "Contract Plans", icon: ListChecks, anyOf: ["contracts.view"] },
  ],
  },
  {
  label: "Insights",
    items: [
      { href: "/reports", label: "Reports", icon: BarChart3, anyOf: ["reports.view"] },
      { href: "/reports/labour", label: "Labour Report", icon: Clock, anyOf: ["reports.view"] },
      { href: "/reports/top-customers", label: "Top Customers", icon: Trophy, anyOf: ["reports.view"] },
      { href: "/performance/team", label: "Team Performance", icon: Gauge, roles: ["owner", "general_manager"] },
      { href: "/performance", label: "Performance Meter", icon: Gauge, exceptRoles: ["owner", "general_manager"] },
      { href: "/reports/staff-targets", label: "Staff Targets", icon: Target, ownerOnly: true },
      { href: "/reports/advisor-performance", label: "Advisor Performance", icon: Trophy, anyOf: ["payroll.manage"] },
      { href: "/my-performance", label: "My Performance", icon: Target, anyOf: ["quotations.edit"] },
      { href: "/reports/addon-sales", label: "Add-on Commission", icon: Trophy, anyOf: ["reports.financial", "payroll.manage"] },
      { href: "/reports/upsell-profit", label: "Upsell Profit", icon: BarChart3, anyOf: ["reports.financial"] },
      { href: "/my-addon-sales", label: "My Add-on Sales", icon: Target, anyOf: ["quotations.edit"] },
      { href: "/reports/workflow-review", label: "Workflow Review", icon: ListChecks, anyOf: ["reports.view"] },
    ],
  },
  {
    label: "Admin",
    items: [
      { href: "/users", label: "Users & Roles", icon: ShieldCheck, anyOf: ["users.manage", "permissions.manage"] },
      { href: "/settings", label: "Settings", icon: Settings, anyOf: ["settings.manage"] },
      { href: "/data-export", label: "Download Data", icon: DatabaseBackup, ownerOnly: true },
      { href: "/recycle-bin", label: "Recycle Bin", icon: Trash2, ownerOnly: true },
    ],
  },
] as const

// Front-line roles get a short, fixed menu with only their own daily pages, so
// they are not confused by tools they never use. Their permissions still guard
// every page on the server; this only keeps the menu simple.
const PURCHASER_MENU = [
  "/parts",
  "/purchasing",
  "/purchasing/invoices",
  "/purchasing/day-report",
  "/store",
  "/inventory",
  "/suppliers",
  "/jobs",
  "/attendance",
  "/me",
]
const ROLE_MENUS: Record<string, readonly string[]> = {
  technician: ["/technician", "/jobs", "/attendance", "/me"],
  service_advisor: [
    "/jobs",
    "/flow",
    "/appointments",
    "/customers",
    "/leads",
    "/automotive-lab",
    "/invoices",
    "/loyalty/cards",
    "/insurance/claims",
    "/contracts",
    "/gate-pass",
    "/attendance",
    "/me",
    "/my-performance",
    "/my-addon-sales",
  ],
  parts: PURCHASER_MENU,
  parts_manager: PURCHASER_MENU,
  parts_staff: ["/parts", "/store", "/inventory", "/jobs", "/attendance", "/me"],
  parts_sales: ["/parts-sales", "/customers", "/invoices", "/attendance", "/me"],
}

export function AppShell({
  children,
  user,
}: {
  children: React.ReactNode
  user: { name: string; role: string; permissions?: string[] }
}) {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const { lang } = useI18n()
  const t = getCrmDict(lang)
  const perms = new Set(user.permissions ?? [])
  const has = (anyOf?: readonly string[]) => !anyOf || anyOf.some((p) => perms.has(p))
  const isOwner = user.role === "owner"
  const canCreateJob = perms.has("jobs.create")
  type NavRule = { anyOf?: readonly string[]; ownerOnly?: boolean; roles?: readonly string[]; exceptRoles?: readonly string[] }
  const canSee = (item: NavRule) =>
    item.exceptRoles?.includes(user.role)
      ? false
      : item.roles
        ? item.roles.includes(user.role)
        : item.ownerOnly
          ? isOwner
          : has(item.anyOf)

  // Keep only groups (and items) the current user may see; drop empty groups so
  // no heading renders without links beneath it.
  const roleMenu = ROLE_MENUS[user.role]
  const visibleGroups = NAV_GROUPS.map((group) => ({
    label: group.label,
    items: group.items.filter((item) => (roleMenu ? roleMenu.includes(item.href) : canSee(item as NavRule))),
  })).filter((group) => group.items.length > 0)

  // The active item is the one whose href is the longest prefix of the current
  // path, so nested routes (e.g. /purchasing/invoices) don't also light up their parent.
  const activeHref = visibleGroups
    .flatMap((g) => g.items.map((i) => i.href))
    .filter((href) => (href === "/crm" ? pathname === "/crm" : pathname === href || pathname.startsWith(`${href}/`)))
    .sort((a, b) => b.length - a.length)[0]

  const nav = (
    <nav className="flex flex-col gap-4">
      {visibleGroups.map((group, gi) => (
        <div key={group.label ?? `group-${gi}`} className="flex flex-col gap-1">
          {group.label && (
            <p className="px-3 pb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground/70">
              {t.groups[group.label] ?? group.label}
            </p>
          )}
          {group.items.map((item) => {
            const active = item.href === activeHref
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition",
                  active
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground",
                )}
              >
                <item.icon className="h-4.5 w-4.5" />
                {t.nav[item.href] ?? item.label}
              </Link>
            )
          })}
        </div>
      ))}
    </nav>
  )

  return (
    <div className="flex min-h-svh bg-background">
      {/* Sidebar desktop */}
      <aside className="sticky top-0 hidden h-svh w-64 shrink-0 flex-col border-e border-border bg-card/40 p-4 lg:flex">
        <Brand />
        <div className="mt-6 min-h-0 flex-1 overflow-y-auto">{nav}</div>
        <UserFooter user={user} />
      </aside>

      {/* Mobile drawer */}
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/60" onClick={() => setOpen(false)} />
          <aside className="absolute start-0 top-0 flex h-full w-72 flex-col border-e border-border bg-card p-4">
            <div className="flex items-center justify-between">
              <Brand />
              <button onClick={() => setOpen(false)} aria-label={t.header.closeMenu} className="text-muted-foreground">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-6 min-h-0 flex-1 overflow-y-auto">{nav}</div>
            <UserFooter user={user} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Topbar */}
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border bg-background/80 px-4 backdrop-blur lg:px-8">
          <button
            onClick={() => setOpen(true)}
            aria-label={t.header.openMenu}
            className="text-muted-foreground lg:hidden"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="lg:hidden">
            <Brand compact />
          </div>
          <div className="ms-auto flex items-center gap-2 sm:gap-3">
            <CrmSearch
              pages={visibleGroups.flatMap((g) =>
                g.items.map((i) => ({
                  href: i.href,
                  label: t.nav[i.href] ?? i.label,
                  group: g.label ? (t.groups[g.label] ?? g.label) : undefined,
                })),
              )}
              permissions={user.permissions ?? []}
              isOwner={isOwner}
            />
            {isOwner && (
              <Link
                href="/control-center"
                aria-label={t.header.controlCenter}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-primary/40 bg-primary/10 px-3 text-sm font-medium text-primary hover:bg-primary/20"
              >
                <Sparkles className="h-4 w-4" />
                <span className="hidden xl:inline">{t.header.controlCenter}</span>
              </Link>
            )}
            <LanguageToggle />
            <ThemeToggle />
            <CrmAssist />
            <NotificationBell />
            {canCreateJob && (
              <Link
                href="/jobs/new"
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90"
              >
                <Plus className="h-4 w-4" /> <span className="hidden sm:inline">{t.header.newJob}</span>
              </Link>
            )}
          </div>
        </header>

        <main className="relative isolate flex-1 p-4 lg:p-8">
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 -z-10 flex items-center justify-center overflow-hidden lg:start-64"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/shwurx-logo.png" alt="" className="hidden w-3/5 max-w-2xl -rotate-12 opacity-[0.03] dark:block" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/shwurx-logo-ink.png" alt="" className="block w-3/5 max-w-2xl -rotate-12 opacity-[0.04] dark:hidden" />
          </div>
          <PerformanceBanner />
          {children}
          <UnsavedChangesGuard />
        </main>
      </div>
    </div>
  )
}

function Brand({ compact }: { compact?: boolean }) {
  const { lang } = useI18n()
  return (
    <Link href="/crm" className="flex flex-col items-start gap-1" aria-label="SHWURX Auto Service Center — CRM home">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/brand/shwurx-logo.png"
        alt="SHWURX Auto Service Center"
        className={cn("hidden w-auto max-w-full object-contain dark:block", compact ? "h-9" : "h-16")}
      />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/brand/shwurx-logo-ink.png"
        alt="SHWURX Auto Service Center"
        className={cn("block w-auto max-w-full object-contain dark:hidden", compact ? "h-9" : "h-16")}
      />
      {!compact && (
        <div className="text-[10px] uppercase tracking-widest text-muted-foreground">{getCrmDict(lang).header.workshopCrm}</div>
      )}
    </Link>
  )
}

function UserFooter({ user }: { user: { name: string; role: string } }) {
  const { lang } = useI18n()
  const t = getCrmDict(lang)
  return (
    <div className="mt-4 flex items-center gap-3 rounded-lg border border-border p-3">
      <div className="flex h-9 w-9 items-center justify-center rounded-full bg-secondary text-sm font-semibold">
        {user.name.slice(0, 1).toUpperCase()}
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium">{user.name}</div>
        <div className="truncate text-xs text-muted-foreground">{roleLabel(lang, user.role)}</div>
      </div>
      <form action={signOut}>
        <button aria-label={t.header.signOut} className="text-muted-foreground hover:text-foreground" title={t.header.signOut}>
          <LogOut className="h-4 w-4" />
        </button>
      </form>
    </div>
  )
}
