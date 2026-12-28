import { requireNetworkActor } from "@/lib/parts-network/server"
import { market } from "@/lib/parts-network/market/store"
import { channelAdapters, catalogProviders } from "@/lib/parts-network/market/notify"
import { Denied, SectionTitle, Stat, aed, fmtDate } from "@/components/parts-network/bits"
import { MarketConfigForm, RegistrationDecision, VerifyBrandButton } from "@/components/parts-network/market-forms"
import { Empty, StatusPill } from "@/components/parts-network/market-bits"

export default async function AdminPage() {
  const { actor } = await requireNetworkActor()
  if (actor.role !== "swurx_admin") return <Denied what="the SWURX administration dashboard" />
  const s = market()
  const pending = s.registrations.filter((r) => r.status === "pending")
  const decided = s.registrations.filter((r) => r.status !== "pending").slice(-8).reverse()
  const gmv = s.orders.filter((o) => !["cancelled", "declined"].includes(o.status)).reduce((a, o) => a + o.total, 0)
  const commission = s.orders.reduce((a, o) => a + o.commission, 0)
  const unverifiedBrands = s.suppliers.flatMap((x) => x.authorizedBrands.filter((b) => !b.documentVerified).map((b) => ({ supplier: x, brand: b.brand })))

  return (
    <div className="flex flex-col gap-6">
      <SectionTitle title="SWURX administration" sub="Approve businesses, verify brand authorisations, configure commissions and memberships, and monitor marketplace activity and integrations." />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Pending approvals" value={String(pending.length)} />
        <Stat label="Open requests" value={String(s.requests.filter((r) => ["open", "partially_awarded"].includes(r.status)).length)} />
        <Stat label="Order value (GMV)" value={aed(gmv)} hint={`${s.orders.length} purchase orders`} />
        <Stat label="Commission earned" value={aed(commission)} hint={s.config.commissionsEnabled ? `${s.config.defaultCommissionPct}% default` : "Commissions off"} />
      </div>

      <section className="flex flex-col gap-3">
        <h2 className="font-semibold">Registrations awaiting approval</h2>
        {pending.length === 0 ? <Empty>No pending registrations.</Empty> : (
          <ul className="grid gap-3 md:grid-cols-2">
            {pending.map((r) => (
              <li key={r.id} className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 text-sm">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-medium">{r.businessName}</div>
                    <div className="text-xs capitalize text-muted-foreground">{r.kind} · {r.city} · {fmtDate(r.submittedAt)}</div>
                  </div>
                  <StatusPill status={r.status} />
                </div>
                <dl className="grid grid-cols-2 gap-1 text-xs">
                  <dt className="text-muted-foreground">Contact</dt><dd>{r.contactName}</dd>
                  <dt className="text-muted-foreground">Email</dt><dd className="break-all">{r.email}</dd>
                  <dt className="text-muted-foreground">Phone</dt><dd>{r.phone}</dd>
                  {r.tradeLicence && <><dt className="text-muted-foreground">Trade licence</dt><dd className="font-mono">{r.tradeLicence} · exp {r.licenceExpiry ?? "—"}</dd></>}
                  <dt className="text-muted-foreground">Document</dt><dd>{r.licenceDocument ? `${r.licenceDocument.mime} · ${Math.round(r.licenceDocument.bytes / 1024)} KB · sha ${r.licenceDocument.sha256.slice(0, 10)}…` : "Not uploaded"}</dd>
                  {r.brands.length > 0 && <><dt className="text-muted-foreground">Claimed brands</dt><dd>{r.brands.join(", ")}</dd></>}
                </dl>
                <RegistrationDecision id={r.id} />
              </li>
            ))}
          </ul>
        )}
        {decided.length > 0 && (
          <details className="rounded-xl border border-border bg-card p-3 text-sm">
            <summary className="cursor-pointer font-medium">Recent decisions</summary>
            <ul className="mt-2 flex flex-col gap-1">
              {decided.map((r) => <li key={r.id} className="flex flex-wrap justify-between gap-2"><span>{r.businessName} · {r.kind}</span><span className="flex items-center gap-2 text-xs text-muted-foreground">{r.decidedBy} · {fmtDate(r.decidedAt)} <StatusPill status={r.status} /></span></li>)}
            </ul>
          </details>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="font-semibold">Brand authorisations to verify</h2>
        <p className="text-xs text-muted-foreground">A supplier can only be shown as an authorised dealer after you have checked the manufacturer or distributor letter.</p>
        {unverifiedBrands.length === 0 ? <Empty>All claimed brands are verified.</Empty> : (
          <ul className="flex flex-wrap gap-2">
            {unverifiedBrands.map(({ supplier, brand }) => (
              <li key={`${supplier.id}-${brand}`} className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm">
                {supplier.name} <VerifyBrandButton supplierId={supplier.id} brand={brand} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
        <h2 className="font-semibold">Commissions & memberships</h2>
        <p className="text-xs text-muted-foreground">Both are off by default. Changes apply only to orders created after you save. Last updated {fmtDate(s.config.updatedAt)} by {s.config.updatedBy}.</p>
        <MarketConfigForm
          config={{ commissionsEnabled: s.config.commissionsEnabled, defaultCommissionPct: s.config.defaultCommissionPct, membershipsEnabled: s.config.membershipsEnabled, quoteWindowHours: s.config.quoteWindowHours, plans: s.config.plans, supplierPlans: s.config.supplierPlans }}
          suppliers={s.suppliers.map((x) => ({ id: x.id, name: x.name }))}
        />
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4">
          <h2 className="font-semibold">Integrations</h2>
          <ul className="flex flex-col gap-2 text-sm">
            {[
              ...channelAdapters().map((c) => ({
                id: c.channel,
                label: `${c.channel === "whatsapp" ? "WhatsApp" : "Email"} · ${c.provider}`,
                mode: c.live ? "live" : c.configured ? "simulated" : "not configured",
                note: c.live ? "Messages are sent." : c.configured ? "Credentials found. Preview records messages but does not send them." : "Add provider credentials to enable sending.",
              })),
              ...catalogProviders().map((p) => ({ id: p.id, label: p.name, mode: p.status, note: p.usedFor })),
            ].map((a) => (
              <li key={a.id} className="flex flex-col gap-0.5 border-b border-border pb-2 last:border-0">
                <span className="flex flex-wrap items-center justify-between gap-2"><span className="font-medium">{a.label}</span><StatusPill status={a.mode} /></span>
                <span className="text-xs leading-relaxed text-muted-foreground">{a.note}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4">
          <h2 className="font-semibold">CRM sync queue</h2>
          <p className="text-xs text-muted-foreground">Marketplace events prepared for the CRM (job cards, purchasing, finance, approvals). Preview only — queued, not written to CRM tables.</p>
          {s.crmOutbox.length === 0 ? <p className="text-sm text-muted-foreground">Nothing queued.</p> : (
            <ul className="flex max-h-80 flex-col gap-1 overflow-y-auto text-xs">
              {[...s.crmOutbox].reverse().slice(0, 40).map((c) => (
                <li key={c.id} className="flex flex-wrap justify-between gap-2 border-b border-border py-1 last:border-0">
                  <span><span className="font-medium">{c.kind.replace(/_/g, " ")}</span> · <span className="font-mono">{c.ref}</span></span>
                  <span className="text-muted-foreground">{new Date(c.at).toLocaleString("en-GB")}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  )
}
