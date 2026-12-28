import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { state } from "@/lib/parts-network/demo-store"
import { verifyPassportToken, RateLimiter } from "@/lib/parts-network/security"
import { toPublicPassport } from "@/lib/parts-network/passport"
import { AUTHENTICITY_LABELS } from "@/lib/parts-network/authenticity"
import { headers } from "next/headers"
import type { AuthenticityStatus } from "@/lib/parts-network/types"

export const metadata: Metadata = { title: "SWURX Parts Passport", robots: { index: false, follow: false } }

const limiter = new RateLimiter(60, 60_000)

function fmt(iso: string | null) {
  return iso ? new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "—"
}

function Row({ label, value, source, verified }: { label: string; value: string; source?: string; verified?: boolean }) {
  return (
    <div className="flex flex-col gap-0.5 border-b border-border py-2 last:border-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-mono">{value}</span>
        {source && (
          <span className={verified ? "rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary" : "rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground"}>
            {verified ? "Verified" : "Declared"} · {source}
          </span>
        )}
      </dd>
    </div>
  )
}

export default async function PublicPassportPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "anon"
  if (!limiter.check(ip).allowed) notFound()
  const id = verifyPassportToken(decodeURIComponent(token))
  const passport = id ? state().passports.find((p) => p.id === id && p.publicToken === decodeURIComponent(token)) : null
  if (!passport) notFound()
  const pub = toPublicPassport(passport)

  return (
    <main className="min-h-dvh bg-background px-4 py-8 text-foreground">
      <div className="mx-auto flex max-w-lg flex-col gap-5">
        <header className="flex flex-col gap-1">
          <p className="text-xs font-semibold uppercase tracking-widest text-primary">SWURX Parts Passport</p>
          <h1 className="text-balance text-2xl font-semibold">{pub.description}</h1>
          <p className="font-mono text-sm text-muted-foreground">{pub.swurxPartId} · vehicle {pub.vehicle}</p>
        </header>

        {pub.recall && (
          <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            Recall notice {pub.recall.id}: {pub.recall.summary} — contact your workshop.
          </p>
        )}

        <section className="rounded-xl border border-border bg-card px-4" aria-label="Part details">
          <dl>
            <Row label="OEM number" {...pub.oemNumber} />
            <Row label="Manufacturer" {...pub.manufacturer} />
            {pub.serialOrBatch && <Row label="Serial / batch" {...pub.serialOrBatch} />}
            {pub.countryOfOrigin && <Row label="Country of origin" value={pub.countryOfOrigin.value} source={pub.countryOfOrigin.source} verified />}
            <Row label="Condition" value={pub.condition} />
            <Row label="Authenticity" value={AUTHENTICITY_LABELS[pub.authenticity as AuthenticityStatus] ?? pub.authenticity} />
            <Row label="Installed" value={fmt(pub.installedAt)} />
          </dl>
        </section>

        <section className="flex flex-col gap-3" aria-label="Warranty">
          <h2 className="font-semibold">Warranty</h2>
          {pub.warranties.length === 0 && <p className="text-sm text-muted-foreground">No warranty is registered for this part.</p>}
          {pub.warranties.map((w, i) => (
            <article key={i} className="flex flex-col gap-1 rounded-xl border border-border bg-card p-4 text-sm">
              <p className="font-medium">{w.type} — {w.issuer}</p>
              <p>{fmt(w.start)} to {fmt(w.expiry)}{w.maxKm ? ` · max ${w.maxKm.toLocaleString()} km` : ""}</p>
              <p className="text-muted-foreground">{w.message}</p>
              {w.exclusions.length > 0 && <p className="text-xs">Not covered: {w.exclusions.join("; ")}</p>}
              {w.conditions.length > 0 && <p className="text-xs">Conditions: {w.conditions.join("; ")}</p>}
            </article>
          ))}
        </section>

        <footer className="text-xs leading-relaxed text-muted-foreground">
          &quot;Verified&quot; facts come from the manufacturer, a licensed catalog or SWURX inspection. &quot;Declared&quot; facts are supplier statements. Prices, supplier and personal information are not shown. Demonstration data.
        </footer>
      </div>
    </main>
  )
}
