import { DocBrandStrip, DocHeader } from "@/components/doc-header"
import type { Settings } from "@/lib/settings"
import { KIND_LABEL, maxMileage, type ContractKind } from "@/lib/contracts"
import { formatCurrency, formatDate } from "@/lib/utils"

export type ContractDoc = {
  contract_number: string
  kind: string
  plan_name: string
  customer_name: string
  customer_mobile: string | null
  vehicle_desc: string | null
  plate: string | null
  vin: string | null
  start_date: string
  end_date: string
  start_mileage: number | null
  mileage_limit_km: number | null
  price: number | string
  max_per_claim: number | string | null
  max_total: number | string | null
  excess_amount: number | string
  service_visits: number | null
  covered_items: string[] | null
  exclusions: string | null
  terms: string | null
  status: string
  signed_at: string | null
  signed_name: string | null
  signature_data: string | null
  created_at: string
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b border-neutral-200 py-1.5 text-sm">
      <span className="text-neutral-500">{label}</span>
      <span className="text-right font-medium text-neutral-900">{value}</span>
    </div>
  )
}

export function ContractDocument({ c, settings }: { c: ContractDoc; settings: Settings }) {
  const limitKm = maxMileage(c)
  const items = c.covered_items ?? []
  return (
    <article className="flex flex-col gap-6 bg-white p-8 text-neutral-900 [print-color-adjust:exact]">
      <DocHeader settings={settings} title={KIND_LABEL[c.kind as ContractKind] ?? "Contract"} number={c.contract_number} date={formatDate(c.created_at)} />

      <section className="grid gap-6 sm:grid-cols-2">
        <div>
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-500">Customer</h2>
          <Row label="Name" value={c.customer_name} />
          <Row label="Mobile" value={c.customer_mobile || "—"} />
        </div>
        <div>
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-500">Vehicle</h2>
          <Row label="Vehicle" value={c.vehicle_desc || "—"} />
          <Row label="Plate" value={c.plate || "—"} />
          <Row label="VIN" value={<span className="font-mono text-xs">{c.vin || "—"}</span>} />
        </div>
      </section>

      <section>
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-500">Plan &amp; cover</h2>
        <div className="grid gap-x-6 sm:grid-cols-2">
          <Row label="Plan" value={c.plan_name} />
          <Row label="Contract price" value={formatCurrency(Number(c.price))} />
          <Row label="Valid from" value={formatDate(c.start_date)} />
          <Row label="Valid until" value={formatDate(c.end_date)} />
          <Row label="Mileage at start" value={c.start_mileage != null ? `${c.start_mileage.toLocaleString()} km` : "—"} />
          <Row
            label="Mileage limit"
            value={limitKm ? `${c.mileage_limit_km!.toLocaleString()} km (until ${limitKm.toLocaleString()} km)` : "No limit"}
          />
          <Row label="Max per claim" value={c.max_per_claim != null ? formatCurrency(Number(c.max_per_claim)) : "No limit"} />
          <Row label="Max total cover" value={c.max_total != null ? formatCurrency(Number(c.max_total)) : "No limit"} />
          <Row label="Customer excess per claim" value={formatCurrency(Number(c.excess_amount))} />
          {c.kind === "service" && <Row label="Included visits" value={c.service_visits ?? "Unlimited"} />}
        </div>
      </section>

      {items.length > 0 && (
        <section>
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-500">
            {c.kind === "service" ? "Included services" : "Covered parts & systems"}
          </h2>
          <ul className="grid list-disc gap-x-8 gap-y-1 pl-5 text-sm sm:grid-cols-2">
            {items.map((it) => (
              <li key={it}>{it}</li>
            ))}
          </ul>
        </section>
      )}

      {c.exclusions && (
        <section>
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-500">Not covered</h2>
          <p className="whitespace-pre-line text-sm leading-relaxed">{c.exclusions}</p>
        </section>
      )}

      {c.terms && (
        <section>
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-500">Terms &amp; conditions</h2>
          <p className="whitespace-pre-line text-xs leading-relaxed text-neutral-700">{c.terms}</p>
        </section>
      )}

      <section className="grid gap-6 border-t border-neutral-300 pt-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <span className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Customer signature</span>
          {c.signature_data ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={c.signature_data} alt={`Signature of ${c.signed_name ?? c.customer_name}`} className="h-20 w-auto self-start object-contain" />
          ) : (
            <div className="h-20 border-b border-neutral-400" aria-hidden />
          )}
          <span className="text-sm">{c.signed_name || c.customer_name}</span>
          <span className="text-xs text-neutral-500">{c.signed_at ? `Signed ${formatDate(c.signed_at)}` : "Not signed yet"}</span>
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-xs font-semibold uppercase tracking-wide text-neutral-500">For {settings.company_name}</span>
          <div className="h-20 border-b border-neutral-400" aria-hidden />
          <span className="text-sm">Authorised signatory &amp; stamp</span>
        </div>
      </section>

      <DocBrandStrip />
    </article>
  )
}
