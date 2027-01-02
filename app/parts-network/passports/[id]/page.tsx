import Link from "next/link"
import QRCode from "qrcode"
import { headers } from "next/headers"
import { requireNetworkActor, scopedData, audit, denyAndLog } from "@/lib/parts-network/server"
import { state } from "@/lib/parts-network/demo-store"
import { allSuppliers } from "@/lib/parts-network/market/store"
import { authorize, passportResource } from "@/lib/parts-network/access"
import { maskVin, signDocumentUrl } from "@/lib/parts-network/security"
import { assessAuthenticity, AUTHENTICITY_LABELS } from "@/lib/parts-network/authenticity"
import { checkEligibility, WARRANTY_TYPE_LABELS } from "@/lib/parts-network/warranty"
import { AuthenticityBadge, SectionTitle, SourceTag, aed, fmtDate, Denied } from "@/components/parts-network/bits"
import type { Sourced } from "@/lib/parts-network/types"

function Field({ label, item }: { label: string; item: Sourced<string> | null }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="flex flex-wrap items-center gap-2 text-sm">
        {item ? <><span className="font-mono">{item.value}</span><SourceTag source={item.source} /></> : <span className="text-muted-foreground">Not verified / not recorded</span>}
      </dd>
    </div>
  )
}

export default async function PassportDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { actor } = await requireNetworkActor()
  const s = state()
  const p = s.passports.find((x) => x.id === id)
  if (!p) {
    return (
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-6 text-sm">
        <p className="font-medium text-foreground">{`Passport ${id} was not found.`}</p>
        <p className="text-muted-foreground">
          The Parts Network preview runs on demo data. Parts created from a marketplace order are kept only until the demo data resets, so this passport may no longer exist.
        </p>
        <Link href="/parts-network/passports" className="text-primary underline-offset-2 hover:underline">
          Back to all passports
        </Link>
      </div>
    )
  }
  if (!authorize(actor, "passport.view", passportResource(p)).ok) {
    denyAndLog(actor, "passport.view", id, "org")
    return <Denied what="this passport" />
  }
  const { canSeeVin, canSeePrice } = scopedData(actor)
  if (canSeeVin) audit(actor, "passport.vin_viewed", p.id)

  const h = await headers()
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`
  const publicUrl = `${origin}/passport/${p.publicToken}`
  const qr = await QRCode.toDataURL(publicUrl, { margin: 1, width: 180 })
  const supplier = allSuppliers().find((x) => x.id === p.supplierId)
  if (!supplier) return <Denied what="this passport" />
  const serialVerified = p.serialOrBatch?.source.kind === "manufacturer_verified"
  const tx = s.transactions.find((t) => t.jobCardId === p.jobCardId && t.supplierId === p.supplierId)
  const auth = assessAuthenticity({
    passport: p,
    supplier,
    allPassports: s.passports,
    manufacturerCheck: serialVerified
      ? { available: true, match: true, source: p.serialOrBatch!.source.label }
      : { available: false, match: null, source: "No manufacturer verification integration for this brand (demo)" },
    packagingAi: null,
    invoiceCheck: tx ? { matchesPO: true, hashSeenBefore: s.transactions.some((o) => o.id !== tx.id && o.invoiceHash === tx.invoiceHash) } : null,
    marketMedianPrice: null,
  })
  const invoiceUrl = signDocumentUrl(`/docs/invoices/${p.purchaseInvoiceId}.pdf`, actor.orgId)
  const now = new Date().toISOString()

  return (
    <div className="flex flex-col gap-6">
      <Link href="/parts-network/passports" className="text-sm text-muted-foreground hover:underline">← All passports</Link>
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <SectionTitle title={p.description} sub={`SWURX part ID ${p.id} · Job card ${p.jobCardId}`} />
        <figure className="flex flex-col items-center gap-1 rounded-xl border border-border bg-card p-3">
          <img src={qr} alt={`QR code linking to the public warranty page for ${p.id}`} className="size-40" />
          <figcaption className="text-xs text-muted-foreground">Customer scan — warranty info only</figcaption>
          <a href={`/passport/${p.publicToken}`} className="text-xs text-primary underline" target="_blank" rel="noreferrer">Open public view</a>
        </figure>
      </div>

      <section className="grid gap-4 rounded-xl border border-border bg-card p-4 md:grid-cols-2" aria-label="Part identity">
        <dl className="contents">
          <Field label="OEM number" item={p.oemNumber} />
          <Field label="Manufacturer" item={p.manufacturer} />
          <Field label="Serial / batch" item={p.serialOrBatch} />
          <Field label="Country of origin" item={p.countryOfOrigin} />
          <div className="flex flex-col gap-1"><dt className="text-xs text-muted-foreground">Condition / grade</dt><dd className="text-sm capitalize">{p.condition} · {p.quality.replace("_", " ")}</dd></div>
          <div className="flex flex-col gap-1"><dt className="text-xs text-muted-foreground">Supplier</dt><dd className="text-sm">{supplier?.name ?? "—"} (licence {supplier?.tradeLicence.status})</dd></div>
          <div className="flex flex-col gap-1"><dt className="text-xs text-muted-foreground">Vehicle VIN</dt><dd className="font-mono text-sm">{canSeeVin ? p.vin : `${maskVin(p.vin)} (restricted)`}</dd></div>
          <div className="flex flex-col gap-1"><dt className="text-xs text-muted-foreground">Installed</dt><dd className="text-sm">{fmtDate(p.installedAt)} at {p.installMileageKm?.toLocaleString() ?? "—"} km · {p.workshop}</dd></div>
          <div className="flex flex-col gap-1"><dt className="text-xs text-muted-foreground">Purchase invoice</dt><dd className="text-sm">{p.purchaseInvoiceId} {canSeePrice ? `· ${aed(p.purchasePrice)}` : "· price restricted"} · <a className="text-primary underline" href={invoiceUrl}>signed link (5 min)</a></dd></div>
        </dl>
      </section>

      <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4" aria-label="Authenticity">
        <div className="flex items-center gap-2"><h2 className="font-semibold">Authenticity</h2><AuthenticityBadge status={auth.status} /></div>
        <p className="text-xs text-muted-foreground">Status: {AUTHENTICITY_LABELS[auth.status]}. A part is never labelled counterfeit from AI signals alone — flags trigger a human investigation.</p>
        <ul className="grid gap-2 md:grid-cols-2">
          {auth.checks.map((c) => (
            <li key={c.id} className="rounded-lg border border-border px-3 py-2 text-sm">
              <span className="font-medium">{c.label}</span> — <span className={c.result === "fail" ? "text-destructive" : c.result === "pass" ? "text-primary" : "text-muted-foreground"}>{c.result.replace("_", " ")}</span>
              {c.aiOnly && <span className="ml-1 text-xs text-muted-foreground">(AI signal)</span>}
              <p className="text-xs text-muted-foreground">{c.detail}</p>
            </li>
          ))}
        </ul>
        {p.recall && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">Recall {p.recall.id}: {p.recall.summary} (source: {p.recall.source})</p>}
      </section>

      <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4" aria-label="Warranty certificates">
        <h2 className="font-semibold">Warranty certificates</h2>
        {p.certificates.length === 0 && <p className="text-sm text-muted-foreground">No eligible warranty for this part.</p>}
        {p.certificates.map((c) => {
          const e = checkEligibility(c, now, null)
          return (
            <article key={c.id} className="rounded-lg border border-border p-3 text-sm">
              <p className="font-medium">{WARRANTY_TYPE_LABELS[c.type]} — {c.issuer}</p>
              <p>{fmtDate(c.startDate)} → {fmtDate(c.expiryDate)}{c.maxMileageKm ? ` · up to ${c.maxMileageKm.toLocaleString()} km from ${c.startMileageKm?.toLocaleString()} km` : ""}</p>
              <p className="text-xs text-muted-foreground">{e.message}</p>
              {c.exclusions.length > 0 && <p className="text-xs">Exclusions: {c.exclusions.join("; ")}</p>}
              {c.conditions.length > 0 && <p className="text-xs">Conditions: {c.conditions.join("; ")}</p>}
              <p className="mt-1 font-mono text-xs text-muted-foreground">Cert {c.id} · signature {c.signature.slice(0, 16)}…</p>
            </article>
          )
        })}
      </section>

      <section className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4" aria-label="History">
        <h2 className="font-semibold">Ownership and transaction history</h2>
        <ol className="flex flex-col gap-2 border-l border-border pl-4">
          {p.history.map((h, i) => (
            <li key={i} className="text-sm"><span className="font-mono text-xs text-muted-foreground">{fmtDate(h.at)}</span> · <span className="capitalize">{h.type.replace("_", " ")}</span> — {h.note}</li>
          ))}
        </ol>
      </section>
    </div>
  )
}
