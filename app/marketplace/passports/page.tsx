import { requireMarketplacePage, can } from "@/lib/parts-network/crm-admin"
import { state } from "@/lib/parts-network/demo-store"
import { market } from "@/lib/parts-network/market/store"
import { AuthenticityBadge, SectionTitle, fmtDate } from "@/components/parts-network/bits"
import { Empty } from "@/components/parts-network/market-bits"
import { CrmFlagPassport } from "@/components/marketplace/admin-forms"

export default async function PassportsPage() {
  const { ctx } = await requireMarketplacePage()
  const manage = can(ctx, "marketplace.manage")
  const passports = state().passports
  const suppliers = market().suppliers
  const flagged = passports.filter((p) => p.authenticity === "flagged_for_investigation").length
  return (
    <div className="flex flex-col gap-6">
      <SectionTitle title="Parts passports & authenticity" sub={`${passports.length} digital parts passports · ${flagged} flagged for investigation. Flagging notifies the supplier and the owner garage.`} />
      {passports.length === 0 ? <Empty>No passports yet.</Empty> : (
        <div className="grid gap-3 md:grid-cols-2">
          {passports.map((p) => (
            <article key={p.id} className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4 text-sm">
              <div className="flex items-start justify-between gap-2">
                <p className="font-semibold text-pretty">{p.description}</p>
                <AuthenticityBadge status={p.authenticity} />
              </div>
              <p className="text-muted-foreground">OEM {p.oemNumber.value} · {p.manufacturer.value} · {suppliers.find((s) => s.id === p.supplierId)?.name ?? p.supplierId}</p>
              <p className="text-muted-foreground">VIN {p.vin || "—"} · installed {fmtDate(p.installedAt)} · {p.certificates.length} warranty certificate(s)</p>
              {manage && p.authenticity !== "flagged_for_investigation" && <CrmFlagPassport passportId={p.id} />}
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
