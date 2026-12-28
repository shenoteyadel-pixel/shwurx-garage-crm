import { AppShell } from "@/components/app-shell"
import { getShellUser } from "@/lib/shell-user"
import { requireNetworkActor } from "@/lib/parts-network/server"
import { allOrgs, allPersonas, supplierForOrg } from "@/lib/parts-network/market/store"
import { supplierInbox, unreadCount } from "@/lib/parts-network/market/views"
import { NetworkNav } from "@/components/parts-network/network-nav"
import { PersonaSwitcher } from "@/components/parts-network/persona-switcher"

export const dynamic = "force-dynamic"

export const metadata = {
  title: "Parts Network · SWURX",
  description: "AI parts intelligence, supplier scoring, digital parts passports and warranty management.",
}

export default async function PartsNetworkLayout({ children }: { children: React.ReactNode }) {
  const { actor } = await requireNetworkActor()
  const shellUser = await getShellUser()
  const orgs = allOrgs()
  const personas = allPersonas().map((p) => ({ id: p.userId, label: `${p.name} — ${orgs.find((o) => o.id === p.orgId)?.name ?? p.orgId}`, mfa: p.mfaVerified }))
  return (
    <AppShell user={shellUser}>
      <div className="mx-auto flex max-w-6xl flex-col gap-5">
        <div className="flex flex-col gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm md:flex-row md:items-center md:justify-between">
          <p className="text-pretty leading-relaxed">
            <span className="font-semibold">Preview environment — demonstration data only.</span> No live payment, VIN, catalog or manufacturer services are connected. Nothing here changes CRM records.
          </p>
          <PersonaSwitcher personas={personas} current={actor.userId} />
        </div>
        <NetworkNav
          unread={unreadCount(actor)}
          inboxNew={supplierInbox(actor).filter((i) => i.state === "new").length}
          hide={[
            ...(actor.role === "swurx_admin" ? [] : ["/parts-network/admin"]),
            ...(supplierForOrg(actor.orgId) ? [] : ["/parts-network/inventory", "/parts-network/inbox"]),
          ]}
        />
        {children}
      </div>
    </AppShell>
  )
}
