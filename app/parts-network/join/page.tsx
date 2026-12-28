import { requireNetworkActor } from "@/lib/parts-network/server"
import { market } from "@/lib/parts-network/market/store"
import { SectionTitle, fmtDate } from "@/components/parts-network/bits"
import { RegisterForm } from "@/components/parts-network/market-forms"
import { StatusPill } from "@/components/parts-network/market-bits"

export default async function JoinPage() {
  const { actor } = await requireNetworkActor()
  const mine = market().registrations.filter((r) => r.submittedBy === actor.userId)
  return (
    <div className="flex flex-col gap-5">
      <SectionTitle
        title="Join the network"
        sub="Customers, garages, suppliers and distributors register here. Business accounts need a valid trade licence and are activated only after a SWURX administrator approves them."
      />
      <p className="text-sm text-muted-foreground">
        Public sign-up links for businesses (no login needed):{" "}
        <a href="/partners?type=garage" className="font-medium text-primary underline-offset-4 hover:underline">garages</a>
        {" · "}
        <a href="/partners?type=supplier" className="font-medium text-primary underline-offset-4 hover:underline">suppliers</a>
        {" · "}
        <a href="/partners?type=distributor" className="font-medium text-primary underline-offset-4 hover:underline">distributors</a>
      </p>
      <RegisterForm />
      {mine.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="font-semibold">Your submissions</h2>
          <ul className="flex flex-col gap-2">
            {mine.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card p-3 text-sm">
                <span><span className="font-medium">{r.businessName}</span> · {r.kind} · {fmtDate(r.submittedAt)}</span>
                <span className="flex items-center gap-2">
                  {r.decisionNote && <span className="text-xs text-muted-foreground">{r.decisionNote}</span>}
                  <StatusPill status={r.status} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
