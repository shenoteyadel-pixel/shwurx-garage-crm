import { requireMarketplacePage, can } from "@/lib/parts-network/crm-admin"
import { state } from "@/lib/parts-network/demo-store"
import { orgName } from "@/lib/parts-network/market/store"
import { CLAIM_STAGE_LABELS, allowedNextStages } from "@/lib/parts-network/claims"
import { SectionTitle, Stat, aed, fmtDate } from "@/components/parts-network/bits"
import { Empty, StatusPill } from "@/components/parts-network/market-bits"
import { CrmClaimMove } from "@/components/marketplace/admin-forms"

export default async function WarrantyPage() {
  const { ctx } = await requireMarketplacePage()
  const manage = can(ctx, "marketplace.manage")
  const n = state()
  const certs = n.passports.flatMap((p) => p.certificates)
  const claims = [...n.claims].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const open = claims.filter((c) => !["closed", "rejected"].includes(c.stage))
  return (
    <div className="flex flex-col gap-6">
      <SectionTitle title="Warranty certificates & claims" sub="Claims move through the same workflow garages and suppliers use. Every step is written to the claim history." />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Certificates" value={String(certs.length)} />
        <Stat label="Claims all-time" value={String(claims.length)} />
        <Stat label="Open claims" value={String(open.length)} />
        <Stat label="Claimed value" value={aed(open.reduce((a, c) => a + c.claimedAmount, 0))} />
      </div>
      {claims.length === 0 ? <Empty>No claims yet.</Empty> : claims.map((c) => {
        const passport = n.passports.find((p) => p.id === c.passportId)
        const options = allowedNextStages(c.stage, "swurx_admin").map((s) => ({ value: s, label: CLAIM_STAGE_LABELS[s] }))
        return (
          <article key={c.id} className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 text-sm md:flex-row md:justify-between">
            <div className="flex flex-col gap-1">
              <p className="font-semibold">{c.id} · {passport?.description ?? c.passportId}</p>
              <p className="text-muted-foreground">{orgName(c.orgId)} · {fmtDate(c.createdAt)} · claimed {aed(c.claimedAmount)} · {c.evidence.length} evidence item(s)</p>
              <div className="flex items-center gap-2"><StatusPill status={CLAIM_STAGE_LABELS[c.stage]} />{c.resolution && <span>Resolution: {c.resolution}</span>}</div>
              {c.events.at(-1) && <p className="text-xs text-muted-foreground">Last: {c.events.at(-1)?.note}</p>}
            </div>
            {manage && <div className="md:w-80"><CrmClaimMove claimId={c.id} version={c.version} options={options} /></div>}
          </article>
        )
      })}
    </div>
  )
}
