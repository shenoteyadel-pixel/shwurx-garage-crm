import Link from "next/link"
import { listRequests, requireTradeActor, supplierInbox } from "@/lib/trade/live"
import { Empty, StatusPill } from "@/components/parts-network/market-bits"
import { when } from "@/components/trade/format"

export default async function TradeHome() {
  const actor = await requireTradeActor()

  if (actor.side === "supplier") {
    const inbox = await supplierInbox(actor)
    return (
      <section className="flex flex-col gap-4">
        <Heading title="Request inbox" sub={`Open requests matched to ${actor.supplier?.name ?? "your business"}. Buyers see only their own quotes; you never see competitors' prices.`} />
        {inbox.length === 0 ? (
          <Empty>No open requests right now. New requests that match your delivery areas and stock appear here.</Empty>
        ) : (
          <ul className="flex flex-col gap-2">
            {inbox.map((r) => (
              <li key={r.id}>
                <Link href={`/trade/requests/${r.id}`} className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4 hover:border-primary">
                  <div className="flex items-start justify-between gap-3">
                    <p className="font-medium">
                      {r.make} {r.model} {r.modelYear ?? ""}
                    </p>
                    <span className={r.quotedLines > 0 ? "rounded-md bg-muted px-2 py-0.5 text-xs" : "rounded-md bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground"}>
                      {r.quotedLines > 0 ? `Quoted ${r.quotedLines}/${r.lineCount}` : "New"}
                    </span>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {r.lineCount} part{r.lineCount === 1 ? "" : "s"} · {r.city ? `${r.city}, ` : ""}
                    {r.country} · closes {when(r.closesAt)}
                  </p>
                  {r.reasons.length > 0 && <p className="text-xs text-muted-foreground">Why you: {r.reasons.join(" · ")}</p>}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    )
  }

  const requests = await listRequests(actor)
  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-end justify-between gap-3">
        <Heading title="Parts requests" sub="Requests go to verified suppliers that deliver to your country." />
        {(actor.side === "buyer" || actor.side === "customer") && (
          <Link href="/trade/requests/new" className="shrink-0 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:opacity-90">
            New request
          </Link>
        )}
      </div>
      {requests.length === 0 ? (
        <Empty>No requests yet. Raise one to get quotes from matching suppliers.</Empty>
      ) : (
        <ul className="flex flex-col gap-2">
          {requests.map((r) => (
            <li key={r.id}>
              <Link href={`/trade/requests/${r.id}`} className="flex flex-col gap-1 rounded-xl border border-border bg-card p-4 hover:border-primary">
                <div className="flex items-start justify-between gap-3">
                  <p className="font-medium">
                    {r.make} {r.model} {r.modelYear ?? ""}
                  </p>
                  <StatusPill status={r.status} />
                </div>
                <p className="text-sm text-muted-foreground">
                  {r.lineCount} part{r.lineCount === 1 ? "" : "s"} · {r.quoteCount} quote{r.quoteCount === 1 ? "" : "s"} · {when(r.createdAt)}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Heading({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="flex flex-col gap-1">
      <h1 className="text-balance text-xl font-semibold">{title}</h1>
      <p className="text-pretty text-sm leading-relaxed text-muted-foreground">{sub}</p>
    </div>
  )
}
