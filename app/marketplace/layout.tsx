import { AppShell } from "@/components/app-shell"
import { getShellUser } from "@/lib/shell-user"
import { requireMarketplacePage } from "@/lib/parts-network/crm-admin"
import { LiveSync } from "@/components/marketplace/admin-forms"

export const dynamic = "force-dynamic"

export const metadata = {
  title: "Parts Marketplace · SWURX CRM",
  description: "Central control centre for the SWURX Parts Network: partners, orders, passports, warranty, disputes, finance and reports.",
}

export default async function MarketplaceLayout({ children }: { children: React.ReactNode }) {
  await requireMarketplacePage(["marketplace.view", "marketplace.finance", "marketplace.settings"])
  const shellUser = await getShellUser()
  return (
    <AppShell user={shellUser}>
      <div className="mx-auto flex max-w-6xl flex-col gap-5">
        <div className="flex flex-col gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm md:flex-row md:items-center md:justify-between">
          <p className="text-pretty leading-relaxed">
            <span className="font-semibold">Parts Marketplace control centre · preview data.</span> Same records the supplier and garage portals use. No payments are sent and the production database is not touched.
          </p>
          <LiveSync />
        </div>
        {children}
      </div>
    </AppShell>
  )
}
