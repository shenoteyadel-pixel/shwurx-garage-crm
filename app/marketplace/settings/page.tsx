import { requireMarketplacePage } from "@/lib/parts-network/crm-admin"
import { market, orgName } from "@/lib/parts-network/market/store"
import { channelAdapters } from "@/lib/parts-network/market/notify"
import { crmUpdateMarketConfig } from "@/lib/actions-marketplace-admin"
import { SectionTitle, fmtDate } from "@/components/parts-network/bits"
import { StatusPill } from "@/components/parts-network/market-bits"
import { MarketConfigForm } from "@/components/parts-network/market-forms"

export default async function SettingsPage() {
  await requireMarketplacePage(["marketplace.settings"])
  const m = market()
  const recent = [...m.notifications].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 15)
  return (
    <div className="flex flex-col gap-6">
      <SectionTitle title="Marketplace settings & notifications" sub="Commissions, memberships, quotation window and supplier plans. Changes apply to every portal at once." />
      <section className="rounded-xl border border-border bg-card p-4">
        <MarketConfigForm config={m.config} suppliers={m.suppliers.map((s) => ({ id: s.id, name: s.name }))} save={crmUpdateMarketConfig} />
      </section>
      <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 text-sm">
        <h2 className="text-base font-semibold">Notification channels</h2>
        <ul className="flex flex-col gap-1">
          {channelAdapters().map((c) => <li key={c.channel} className="flex justify-between gap-2"><span>{c.channel}</span><StatusPill status={c.live ? "live" : "simulated"} /></li>)}
        </ul>
      </section>
      <section className="flex flex-col gap-2 text-sm">
        <h2 className="text-base font-semibold">Recent notifications</h2>
        <ul className="flex flex-col divide-y divide-border">
          {recent.map((n) => (
            <li key={n.id} className="flex flex-wrap justify-between gap-2 py-2">
              <span>{n.subject} <span className="text-muted-foreground">→ {orgName(n.orgId)} · {n.channel}</span></span>
              <span className="text-xs text-muted-foreground">{n.delivery} · {fmtDate(n.createdAt)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
