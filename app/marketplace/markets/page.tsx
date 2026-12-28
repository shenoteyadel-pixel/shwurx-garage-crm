import { requireMarketplacePage } from "@/lib/parts-network/crm-admin"
import { loadOwnerMarkets } from "@/lib/global-commerce/owner-markets"
import { ownerSetMarket } from "@/lib/actions-owner-markets"
import { Denied, SectionTitle } from "@/components/parts-network/bits"
import { OwnerMarketCard } from "@/components/marketplace/owner-market-card"

export const metadata = { title: "Markets | SWURX CRM" }

export default async function OwnerMarketsPage() {
  const { ctx } = await requireMarketplacePage(["marketplace.settings"])
  if (ctx.role !== "owner") return <Denied what="Market settings (owner only)" />

  const { markets, error } = await loadOwnerMarkets()
  const live = markets.filter((m) => m.phase === "live").length
  const pilot = markets.filter((m) => m.phase === "pilot").length

  return (
    <div className="flex flex-col gap-6">
      <SectionTitle
        title="Markets"
        sub="Choose which countries the parts marketplace is open in. Opening a market records your approval. Turning one off takes effect straight away."
      />
      <p className="rounded-xl border border-border bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground">
        Staging database only. {live} live · {pilot} pilot · {markets.length - live - pilot} off.
      </p>
      {error ? (
        <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm leading-relaxed text-foreground">
          {error}
        </p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {markets.map((m) => (
            <OwnerMarketCard key={`${m.code}-${m.updatedAt}`} market={m} save={ownerSetMarket} />
          ))}
        </div>
      )}
    </div>
  )
}
