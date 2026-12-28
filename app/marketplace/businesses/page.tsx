import { requireMarketplacePage, can } from "@/lib/parts-network/crm-admin"
import { market } from "@/lib/parts-network/market/store"
import { SectionTitle, fmtDate } from "@/components/parts-network/bits"
import { Empty, StatusPill } from "@/components/parts-network/market-bits"
import { CrmRegistrationDecision, CrmVerifyBrand } from "@/components/marketplace/admin-forms"

export default async function BusinessesPage() {
  const { ctx } = await requireMarketplacePage()
  const manage = can(ctx, "marketplace.manage")
  const m = market()
  const pending = m.registrations.filter((r) => r.status === "pending")
  const decided = m.registrations.filter((r) => r.status !== "pending").slice(-10).reverse()
  const garages = m.orgs.filter((o) => o.type === "workshop")

  return (
    <div className="flex flex-col gap-6">
      <SectionTitle title="Suppliers & garages" sub="Approve new businesses, verify trade licences and brand authorisations. Approved partners only see their own portal." />

      <section className="flex flex-col gap-3">
        <h2 className="text-base font-semibold">Waiting for approval ({pending.length})</h2>
        {pending.length === 0 ? <Empty>No accounts waiting.</Empty> : pending.map((r) => (
          <article key={r.id} className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 md:flex-row md:justify-between">
            <div className="flex flex-col gap-1 text-sm">
              <p className="font-semibold">{r.businessName} <span className="font-normal text-muted-foreground">· {r.kind} · {r.city}</span></p>
              <p className="text-muted-foreground">{r.contactName} · {r.email} · {r.phone}</p>
              <p>Licence: {r.tradeLicence ?? "none given"}{r.licenceExpiry ? ` (expires ${fmtDate(r.licenceExpiry)})` : ""} · document {r.licenceDocument ? "uploaded" : "missing"}</p>
              {r.brands.length > 0 && <p>Claims brands: {r.brands.join(", ")}</p>}
              <p className="text-xs text-muted-foreground">Submitted {fmtDate(r.submittedAt)}</p>
            </div>
            {manage ? <div className="md:w-72"><CrmRegistrationDecision id={r.id} /></div> : <p className="text-xs text-muted-foreground">View only</p>}
          </article>
        ))}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-base font-semibold">Suppliers ({m.suppliers.length})</h2>
        <div className="grid gap-3 md:grid-cols-2">
          {m.suppliers.map((s) => (
            <article key={s.id} className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4 text-sm">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold">{s.name}</p>
                <StatusPill status={s.tradeLicence.status} />
              </div>
              <p className="text-muted-foreground">Licence {s.tradeLicence.number} · expires {fmtDate(s.tradeLicence.expiresAt)}</p>
              <ul className="flex flex-col gap-2">
                {s.authorizedBrands.map((b) => (
                  <li key={b.brand} className="flex items-center justify-between gap-2">
                    <span>{b.brand} — {b.documentVerified ? "verified" : "claim only"}</span>
                    {!b.documentVerified && manage && <CrmVerifyBrand supplierId={s.id} brand={b.brand} />}
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-base font-semibold">Garages ({garages.length})</h2>
        <ul className="grid gap-2 md:grid-cols-3">
          {garages.map((g) => (
            <li key={g.id} className="flex items-center justify-between rounded-lg border border-border bg-card p-3 text-sm">
              <span>{g.name}</span><StatusPill status={g.verified ? "verified" : "pending"} />
            </li>
          ))}
        </ul>
      </section>

      {decided.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-base font-semibold">Recent decisions</h2>
          <ul className="flex flex-col gap-1 text-sm">
            {decided.map((r) => <li key={r.id} className="flex justify-between gap-2"><span>{r.businessName}</span><StatusPill status={r.status} /></li>)}
          </ul>
        </section>
      )}
    </div>
  )
}
