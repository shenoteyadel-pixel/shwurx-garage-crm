import Link from "next/link"
import { requireTradeActor } from "@/lib/trade/live"
import { TradeNav } from "@/components/trade/trade-nav"
import { OrgSwitcher } from "@/components/trade/org-switcher"

export const dynamic = "force-dynamic"

export const metadata = {
  title: "SWURX Trade · Live parts marketplace",
  description: "Request, quote and order spare parts between workshops and verified suppliers.",
  robots: { index: false, follow: false },
}

export default async function TradeLayout({ children }: { children: React.ReactNode }) {
  const actor = await requireTradeActor()
  return (
    <div className="min-h-svh bg-background text-foreground">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-5xl flex-col gap-3 px-4 py-3 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center justify-between gap-3">
            <Link href="/trade" className="font-semibold tracking-tight">
              SWURX <span className="text-primary">Trade</span>
            </Link>
            <span className="rounded-md bg-emerald-600/15 px-2 py-0.5 text-xs font-medium text-emerald-500">Live data</span>
          </div>
          <OrgSwitcher
            current={actor.active.orgId}
            options={actor.memberships.map((m) => ({ id: m.orgId, label: `${m.orgName} · ${m.role.replace(/_/g, " ")}` }))}
            email={actor.email}
          />
        </div>
        <TradeNav side={actor.side} />
      </header>
      <main className="mx-auto flex max-w-5xl flex-col gap-5 px-4 py-5">
        {actor.side === "supplier" && actor.supplier && !actor.supplier.verified && (
          <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm leading-relaxed">
            Your trade licence is not verified yet. You will start receiving requests once SWURX approves it.
          </p>
        )}
        {children}
      </main>
    </div>
  )
}
