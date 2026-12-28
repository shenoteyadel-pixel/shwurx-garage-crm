import { requireNetworkActor, scopedData } from "@/lib/parts-network/server"
import { isAdvertisable, WARRANTY_TYPE_LABELS } from "@/lib/parts-network/warranty"
import { SectionTitle } from "@/components/parts-network/bits"

export default async function WarrantyPage() {
  const { actor } = await requireNetworkActor()
  const { policies, suppliers } = scopedData(actor)

  return (
    <div className="flex flex-col gap-5">
      <SectionTitle
        title="Warranty Terms"
        sub="Terms are configured per supplier and per product. Certificates are generated automatically at installation or delivery. A manufacturer warranty is only advertised when verified documentation is on file."
      />
      <div className="grid gap-3 md:grid-cols-2">
        {policies.map((p) => {
          const adv = isAdvertisable(p)
          const supplier = suppliers.find((s) => s.id === p.supplierId)
          const scope = [p.appliesTo.partNumber && `part ${p.appliesTo.partNumber}`, p.appliesTo.brand && `brand ${p.appliesTo.brand}`, p.appliesTo.quality && `${p.appliesTo.quality.replace("_", " ")} parts`].filter(Boolean).join(", ") || "all parts"
          return (
            <article key={p.id} className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4 text-sm">
              <div className="flex items-start justify-between gap-2">
                <h2 className="font-semibold">{WARRANTY_TYPE_LABELS[p.type]}</h2>
                <span className={adv.ok ? "rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary" : "rounded-full bg-destructive/10 px-2 py-0.5 text-xs text-destructive"}>
                  {adv.ok ? "Advertisable" : "Hidden"}
                </span>
              </div>
              <p className="text-muted-foreground">{p.issuer}{supplier ? ` · ${supplier.name}` : ""} · applies to {scope}</p>
              <p>
                {p.months ? `${p.months} months` : "No time limit"}
                {p.mileageKm ? ` / ${p.mileageKm.toLocaleString()} km` : ""} · starts on {p.startsOn}
              </p>
              {!adv.ok && <p className="text-xs text-destructive">{adv.reason}</p>}
              {p.documentation && <p className="text-xs">Documentation: {p.documentation.reference} ({p.documentation.verified ? "verified" : "not verified"})</p>}
              {p.exclusions.length > 0 && <p className="text-xs">Exclusions: {p.exclusions.join("; ")}</p>}
              {p.conditions.length > 0 && <p className="text-xs">Conditions: {p.conditions.join("; ")}</p>}
            </article>
          )
        })}
      </div>
    </div>
  )
}
