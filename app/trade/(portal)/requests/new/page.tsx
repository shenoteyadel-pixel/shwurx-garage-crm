import { redirect } from "next/navigation"
import { customerOrgs, requireTradeActor } from "@/lib/trade/live"
import { TradeRequestForm } from "@/components/trade/request-form"

export default async function NewTradeRequest() {
  const actor = await requireTradeActor()
  if (actor.side !== "buyer" && actor.side !== "customer") redirect("/trade")
  const customers = actor.side === "buyer" ? await customerOrgs() : []
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="text-balance text-xl font-semibold">New parts request</h1>
        <p className="text-pretty text-sm leading-relaxed text-muted-foreground">Suppliers have 48 hours to quote. You pick the best quote for each part.</p>
      </div>
      <TradeRequestForm customers={customers} />
    </section>
  )
}
