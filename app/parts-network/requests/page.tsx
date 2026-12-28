import Link from "next/link"
import { requireNetworkActor } from "@/lib/parts-network/server"
import { authorize } from "@/lib/parts-network/access"
import { market, supplierForOrg } from "@/lib/parts-network/market/store"
import { sideOf, visibleRequests } from "@/lib/parts-network/market/views"
import { SectionTitle, fmtDate } from "@/components/parts-network/bits"
import { NewRequestForm } from "@/components/parts-network/market-forms"
import { Empty, StatusPill } from "@/components/parts-network/market-bits"

export default async function RequestsPage() {
  const { actor } = await requireNetworkActor()
  const side = sideOf(actor)
  const requests = [...visibleRequests(actor)].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const canCreate = authorize(actor, "request.create", null).ok && (side === "buyer" || side === "customer")
  const s = market()
  const sup = supplierForOrg(actor.orgId)
  const customers = side === "buyer" ? s.orgs.filter((o) => o.type === "customer").map((o) => ({ id: o.id, name: o.name })) : []
  const jobCards = [...new Set(s.requests.filter((r) => r.buyerOrgId === actor.orgId && r.jobCardId).map((r) => r.jobCardId as string))]

  return (
    <div className="flex flex-col gap-5">
      <SectionTitle
        title={side === "supplier" ? "Quote requests" : "Parts requests"}
        sub={side === "supplier"
          ? "Requests you were matched to by brand, part number, stock and vehicle make. You only see your own quotations, never competitors' prices."
          : "Request one or many parts by VIN, OEM number, vehicle details or photos. SWURX matches relevant verified suppliers and collects competing quotations."}
      />
      {canCreate && (
        <details className="group" open={requests.length === 0}>
          <summary className="cursor-pointer rounded-xl border border-border bg-card p-3 font-semibold">New parts request</summary>
          <div className="mt-3"><NewRequestForm customers={customers} jobCards={jobCards} /></div>
        </details>
      )}
      {requests.length === 0 ? (
        <Empty>No requests yet.</Empty>
      ) : (
        <ul className="flex flex-col gap-2">
          {requests.map((r) => {
            const quotes = s.quotes.filter((q) => q.requestId === r.id && (side !== "supplier" || q.supplierId === sup?.id))
            return (
              <li key={r.id}>
                <Link href={`/parts-network/requests/${r.id}`} className="flex flex-col gap-1 rounded-xl border border-border bg-card p-4 transition hover:border-primary md:flex-row md:items-center md:justify-between">
                  <div className="flex flex-col gap-0.5">
                    <span className="font-medium">{r.id} · {[r.vehicle.make, r.vehicle.model, r.vehicle.year].filter(Boolean).join(" ") || "Vehicle"}</span>
                    <span className="text-xs text-muted-foreground">{r.lines.map((l) => `${l.quantity}× ${l.description || l.oemNumber}`).join(" · ")}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                    <span>{fmtDate(r.createdAt)}</span>
                    <span>{side === "supplier" ? `${quotes.length} of your quotes` : `${quotes.filter((q) => q.status === "active").length} live quotes · ${r.matches.length} suppliers`}</span>
                    <StatusPill status={r.status} />
                  </div>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
