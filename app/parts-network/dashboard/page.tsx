import Link from "next/link"
import { requireNetworkActor } from "@/lib/parts-network/server"
import { market, orgName, supplierForOrg, supplierRecord } from "@/lib/parts-network/market/store"
import { myPassports, sideOf, unreadCount, visibleOrders, visibleRequests } from "@/lib/parts-network/market/views"
import { SectionTitle, Stat, aed, fmtDate } from "@/components/parts-network/bits"
import { Empty, StatusPill } from "@/components/parts-network/market-bits"

export default async function DashboardPage() {
  const { actor } = await requireNetworkActor()
  const side = sideOf(actor)
  const s = market()
  const requests = visibleRequests(actor)
  const orders = visibleOrders(actor).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const passports = myPassports(actor)
  const now = Date.now()
  const activeCerts = passports.flatMap((p) => p.certificates.map((c) => ({ p, c }))).filter(({ c }) => (!c.expiryDate || Date.parse(c.expiryDate) > now))
  const sup = supplierForOrg(actor.orgId)
  const spent = orders.filter((o) => !["cancelled", "declined"].includes(o.status)).reduce((a, o) => a + o.total, 0)

  return (
    <div className="flex flex-col gap-5">
      <SectionTitle title={`${orgName(actor.orgId)} · dashboard`} sub={`Signed in as ${actor.name} (${actor.role.replace(/_/g, " ")}). ${unreadCount(actor)} unread notification(s).`} />

      {side === "supplier" && sup ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Requests to quote" value={String(requests.filter((r) => r.status === "open" && r.lines.some((l) => !l.awardedQuoteId) && !s.quotes.some((q) => q.requestId === r.id && q.supplierId === sup.id)).length)} />
          <Stat label="Active quotes" value={String(s.quotes.filter((q) => q.supplierId === sup.id && q.status === "active").length)} />
          <Stat label="Orders to fulfil" value={String(orders.filter((o) => ["placed", "confirmed"].includes(o.status)).length)} />
          <Stat label="Win rate" value={(() => { const mine = s.quotes.filter((q) => q.supplierId === sup.id && q.status !== "active"); return mine.length ? `${Math.round((mine.filter((q) => q.status === "accepted").length / mine.length) * 100)}%` : "—" })()} />
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Open requests" value={String(requests.filter((r) => ["open", "partially_awarded"].includes(r.status)).length)} />
          <Stat label={side === "customer" ? "Awaiting your approval" : "Orders in progress"} value={String(orders.filter((o) => (side === "customer" ? o.status === "pending_customer_approval" : ["placed", "confirmed", "shipped"].includes(o.status))).length)} />
          <Stat label="Total purchased" value={aed(spent)} />
          <Stat label="Active warranties" value={String(activeCerts.length)} />
        </div>
      )}

      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between"><h2 className="font-semibold">Recent orders</h2><Link href="/parts-network/orders" className="text-sm text-primary underline-offset-2 hover:underline">All orders</Link></div>
        {orders.length === 0 ? <Empty>No orders yet.</Empty> : (
          <ul className="flex flex-col gap-2">
            {orders.slice(0, 6).map((o) => (
              <li key={o.id}>
                <Link href={`/parts-network/orders/${o.id}`} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card p-3 text-sm hover:border-primary">
                  <span><span className="font-mono">{o.poNumber}</span> · {side === "supplier" ? orgName(o.buyerOrgId) : supplierRecord(o.supplierId)?.name} · {o.lines.length} line(s)</span>
                  <span className="flex items-center gap-3"><span className="font-mono">{aed(o.total)}</span><StatusPill status={o.status} /></span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {side !== "supplier" && (
        <section className="flex flex-col gap-2">
          <h2 className="font-semibold">{side === "customer" ? "Your parts & warranty history" : "Warranty history"}</h2>
          {passports.length === 0 ? <Empty>No parts recorded yet.</Empty> : (
            <div className="overflow-x-auto rounded-xl border border-border bg-card">
              <table className="w-full min-w-[600px] text-sm">
                <thead className="text-xs text-muted-foreground"><tr className="border-b border-border"><th className="p-2 text-start">Part</th><th className="p-2 text-start">Vehicle</th><th className="p-2 text-start">Installed</th><th className="p-2 text-start">Warranty</th></tr></thead>
                <tbody>
                  {passports.slice(0, 30).map((p) => {
                    const active = p.certificates.filter((c) => (!c.expiryDate || Date.parse(c.expiryDate) > now))
                    return (
                      <tr key={p.id} className="border-b border-border last:border-0">
                        <td className="p-2"><Link href={`/parts-network/passports/${p.id}`} className="text-primary underline-offset-2 hover:underline">{p.description}</Link><div className="font-mono text-xs text-muted-foreground">{p.id}</div></td>
                        <td className="p-2 font-mono text-xs">{p.vin || "—"}</td>
                        <td className="p-2">{fmtDate(p.installedAt)}</td>
                        <td className="p-2 text-xs">{p.installedAt ? (active.length ? `${active.length} active · until ${fmtDate(active[0].expiryDate)}` : "Expired") : "Starts at installation"}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
