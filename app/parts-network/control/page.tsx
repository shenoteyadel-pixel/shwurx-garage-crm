import { requireNetworkActor, scopedData } from "@/lib/parts-network/server"
import { state, QUOTES, REQUESTS } from "@/lib/parts-network/demo-store"
import { authorize } from "@/lib/parts-network/access"
import { controlCentreMetrics, DEFAULT_ALERT_RULES } from "@/lib/parts-network/metrics"
import { DEFAULT_WEIGHTS } from "@/lib/parts-network/scoring"
import { SectionTitle, Stat, aed, Denied } from "@/components/parts-network/bits"

export default async function ControlCentrePage() {
  const { actor } = await requireNetworkActor()
  if (!authorize(actor, "control_centre.view", null).ok) return <Denied what="the AI Control Centre" />
  const data = scopedData(actor)
  const s = state()
  const m = controlCentreMetrics({
    now: new Date().toISOString(),
    quotes: QUOTES,
    suppliers: data.suppliers,
    txns: data.transactions,
    claims: data.claims,
    passports: data.passports,
    weights: s.weights[actor.orgId] ?? DEFAULT_WEIGHTS,
    requestIds: REQUESTS.map((r) => r.id),
    rules: DEFAULT_ALERT_RULES,
  })
  const maxForecast = Math.max(1, ...m.forecast.map((f) => f.count))

  return (
    <div className="flex flex-col gap-6">
      <SectionTitle title="SWURX AI Control Centre" sub="Owner view of marketplace volume, warranty exposure, supplier quality and risk. Demonstration data." />

      {m.triggered.length > 0 && (
        <section role="alert" className="flex flex-col gap-1 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {m.triggered.map((t) => <p key={t.rule.id}>Alert: {t.rule.label} — current {t.value.toLocaleString(undefined, { maximumFractionDigits: 1 })} (threshold {t.rule.threshold})</p>)}
        </section>
      )}

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4" aria-label="Key metrics">
        <Stat label="Marketplace transactions" value={String(m.totals.transactions)} hint={aed(m.totals.revenue)} />
        <Stat label="Active warranties" value={String(m.activeWarranties)} />
        <Stat label="Open claims / exposure" value={`${m.claims.open} · ${aed(m.claims.exposure)}`} hint={`${m.claims.total} total`} />
        <Stat label="Suspicious activity" value={String(m.suspected)} hint="needs human review" />
        <Stat label="Incorrect part rate" value={`${m.incorrectRate.toFixed(1)}%`} />
        <Stat label="Avg supplier response" value={`${Math.round(m.avgResponseMinutes)} min`} />
        <Stat label="Procurement savings" value={aed(m.savings)} hint="vs. median quote" />
        <Stat label="Parts gross profit" value={aed(m.totals.grossProfit)} hint={`${m.totals.marginPct.toFixed(1)}% margin`} />
        <Stat label="Approved commission" value={aed(m.totals.commission)} />
        <Stat label="Outstanding reimbursements" value={aed(m.reimbursements)} hint="owed by suppliers" />
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4" aria-label="Supplier ranking">
          <h2 className="font-semibold">Supplier quality ranking</h2>
          <ol className="flex flex-col gap-2">
            {m.ranking.map((r, i) => (
              <li key={r.id} className="flex flex-col gap-1 text-sm">
                <div className="flex justify-between"><span>{i + 1}. {r.name}</span><span className="font-mono">{r.score.toFixed(1)}</span></div>
                <div className="h-2 rounded-full bg-muted"><div className="h-2 rounded-full bg-primary" style={{ width: `${Math.min(100, r.score)}%` }} /></div>
                <p className="text-xs text-muted-foreground">Licence {r.licence} · {r.responseMin} min response · {r.incorrectRate.toFixed(0)}% incorrect</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4" aria-label="Warranty expiry forecast">
          <h2 className="font-semibold">Warranty expiry forecast</h2>
          <ul className="flex flex-col gap-2">
            {m.forecast.map((f) => (
              <li key={f.days} className="flex items-center gap-3 text-sm">
                <span className="w-20 text-muted-foreground">{f.days} days</span>
                <div className="h-3 flex-1 rounded-full bg-muted"><div className="h-3 rounded-full bg-accent" style={{ width: `${(f.count / maxForecast) * 100}%` }} /></div>
                <span className="w-6 text-right font-mono">{f.count}</span>
              </li>
            ))}
          </ul>
          <h3 className="mt-2 font-semibold">Frequently requested parts</h3>
          <ul className="flex flex-col gap-1 text-sm">
            {m.frequentParts.map((f) => <li key={f.partNumber} className="flex justify-between"><span className="font-mono">{f.partNumber}</span><span className="font-mono">{f.count}</span></li>)}
          </ul>
        </section>
      </div>

      <section className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4" aria-label="Risk alerts">
        <h2 className="font-semibold">Fraud and risk signals</h2>
        <p className="text-xs text-muted-foreground">Signals for human review — not verdicts.</p>
        <ul className="flex flex-col gap-2">
          {m.riskAlerts.map((a) => (
            <li key={a.id} className="rounded-lg border border-border p-3 text-sm">
              <span className={a.severity === "high" ? "mr-2 rounded bg-destructive/10 px-1.5 py-0.5 text-xs text-destructive" : "mr-2 rounded bg-muted px-1.5 py-0.5 text-xs"}>{a.severity}</span>
              <span className="font-medium">{a.subject}</span> — {a.detail}
            </li>
          ))}
          {m.riskAlerts.length === 0 && <li className="text-sm text-muted-foreground">No signals.</li>}
        </ul>
      </section>

      <section className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4" aria-label="Recommendations">
        <h2 className="font-semibold">Recommendations</h2>
        <ul className="list-disc pl-5 text-sm">{m.recommendations.map((r, i) => <li key={i}>{r}</li>)}</ul>
        <h3 className="mt-2 text-sm font-semibold">Configured alert rules</h3>
        <ul className="text-xs text-muted-foreground">{DEFAULT_ALERT_RULES.map((r) => <li key={r.id}>{r.enabled ? "On" : "Off"} · {r.label} &gt; {r.threshold}</li>)}</ul>
      </section>
    </div>
  )
}
