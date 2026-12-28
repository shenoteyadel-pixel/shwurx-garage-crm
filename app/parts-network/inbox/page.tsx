import Link from "next/link"
import { redirect } from "next/navigation"
import { requireNetworkActor } from "@/lib/parts-network/server"
import { supplierForOrg } from "@/lib/parts-network/market/store"
import { supplierInbox, type InboxItem } from "@/lib/parts-network/market/views"
import { SectionTitle, fmtDate } from "@/components/parts-network/bits"
import { Empty, QUALITY_LABEL } from "@/components/parts-network/market-bits"
import { DeclineRequestButton } from "@/components/parts-network/decline-request-button"
import { cn } from "@/lib/utils"

export const metadata = { title: "Supplier inbox · Parts Network · SWURX" }

function timeLeft(closesAt: string, now: number) {
  const ms = Date.parse(closesAt) - now
  const h = Math.floor(ms / 3_600_000)
  if (h < 1) return { label: "Closes within the hour", urgent: true }
  if (h < 24) return { label: `Closes in ${h}h`, urgent: true }
  return { label: `Closes in ${Math.floor(h / 24)}d`, urgent: false }
}

export default async function SupplierInboxPage() {
  const { actor } = await requireNetworkActor()
  const sup = supplierForOrg(actor.orgId)
  if (!sup) redirect("/parts-network/requests")

  const now = Date.now()
  const items = supplierInbox(actor, now)
  const fresh = items.filter((i) => i.state === "new")
  const quoted = items.filter((i) => i.state === "quoted")

  return (
    <div className="flex flex-col gap-5">
      <SectionTitle
        title="Supplier inbox"
        sub="Open requests SWURX sent to you. Quote before they close, or decline so the buyer knows you can't help. Buyers never see competitors' prices, and you never see theirs."
      />

      <dl className="grid grid-cols-3 gap-2 text-center">
        <Stat label="Waiting for you" value={fresh.length} highlight={fresh.length > 0} />
        <Stat label="Quoted" value={quoted.length} />
        <Stat label="Licence" value={sup.tradeLicence.status === "verified" ? "Verified" : "Pending"} />
      </dl>

      <Section title="Waiting for your quote" items={fresh} now={now} empty="Nothing new. You'll be notified when a buyer needs your parts." />
      {quoted.length > 0 && <Section title="Already quoted" items={quoted} now={now} empty="" />}
    </div>
  )
}

function Stat({ label, value, highlight }: { label: string; value: number | string; highlight?: boolean }) {
  return (
    <div className={cn("flex flex-col gap-0.5 rounded-xl border bg-card p-3", highlight ? "border-primary" : "border-border")}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-lg font-semibold tabular-nums">{value}</dd>
    </div>
  )
}

function Section({ title, items, now, empty }: { title: string; items: InboxItem[]; now: number; empty: string }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold text-muted-foreground">
        {title} <span className="tabular-nums">({items.length})</span>
      </h2>
      {items.length === 0 ? <Empty>{empty}</Empty> : (
        <ul className="flex flex-col gap-2">
          {items.map((i) => <InboxCard key={i.request.id} item={i} now={now} />)}
        </ul>
      )}
    </section>
  )
}

function InboxCard({ item, now }: { item: InboxItem; now: number }) {
  const r = item.request
  const vehicle = [r.vehicle.make, r.vehicle.model, r.vehicle.year].filter(Boolean).join(" ") || "Vehicle"
  const closes = timeLeft(r.closesAt, now)
  const openLines = r.lines.filter((l) => !l.awardedQuoteId)

  return (
    <li className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <span className="font-semibold">{vehicle}</span>
          <span className="text-xs text-muted-foreground">
            {r.id} · received {fmtDate(item.notifiedAt)}
            {r.vehicle.vin ? ` · VIN ${r.vehicle.vin}` : ""}
          </span>
        </div>
        <span className={cn("rounded-md px-2 py-0.5 text-xs font-semibold", closes.urgent ? "bg-amber-500 text-foreground" : "bg-muted text-muted-foreground")}>
          {closes.label}
        </span>
      </div>

      <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
        {openLines.map((l) => (
          <li key={l.id} className="flex flex-col gap-0.5 px-3 py-2 text-sm">
            <span className="font-medium">
              {l.quantity}× {l.description || l.oemNumber}
            </span>
            <span className="text-xs text-muted-foreground">
              {[l.oemNumber && `OEM ${l.oemNumber}`, l.qualities.length ? l.qualities.map((q) => QUALITY_LABEL[q] ?? q).join(" / ") : "Any quality"].filter(Boolean).join(" · ")}
            </span>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap gap-1.5">
        {item.reasons.map((reason) => (
          <span key={reason} className="rounded-md bg-accent px-2 py-0.5 text-xs text-accent-foreground">{reason}</span>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">
          {item.state === "quoted" ? `You quoted ${item.quotedLines} of ${r.lines.length} parts` : `${openLines.length} part${openLines.length === 1 ? "" : "s"} to quote`}
        </span>
        <div className="flex items-center gap-2">
          {item.state === "new" && <DeclineRequestButton requestId={r.id} />}
          <Link href={`/parts-network/requests/${r.id}`} className="rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground transition hover:opacity-90">
            {item.state === "quoted" ? "View or revise" : "Quote now"}
          </Link>
        </div>
      </div>
    </li>
  )
}
