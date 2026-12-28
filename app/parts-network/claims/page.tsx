import { requireNetworkActor, scopedData } from "@/lib/parts-network/server"
import { state } from "@/lib/parts-network/demo-store"
import { authorize } from "@/lib/parts-network/access"
import { allowedNextStages, CLAIM_FLOW, CLAIM_STAGE_LABELS, triageClaim } from "@/lib/parts-network/claims"
import { SectionTitle, aed, fmtDate } from "@/components/parts-network/bits"
import { ClaimActions } from "@/components/parts-network/claim-actions"
import { NewClaimForm } from "@/components/parts-network/new-claim-form"
import { cn } from "@/lib/utils"

export default async function ClaimsPage() {
  const { actor } = await requireNetworkActor()
  const data = scopedData(actor)
  const s = state()
  const passportsById = new Map(s.passports.map((p) => [p.id, p]))
  const canCreate = authorize(actor, "claim.create", null).ok
  const claimable = data.passports.filter((p) => p.certificates.length > 0).map((p) => ({ id: p.id, label: `${p.id} — ${p.description}` }))

  return (
    <div className="flex flex-col gap-5">
      <SectionTitle
        title="Warranty Claims"
        sub="Submitted → Technical Inspection → Supplier Review → Approved / Rejected → Replacement, Repair or Refund → Closed. AI organises evidence and suggests next steps; every decision is made by an authorised person."
      />
      {canCreate && claimable.length > 0 && <NewClaimForm passports={claimable} />}

      {data.claims.length === 0 && <p className="text-sm text-muted-foreground">No claims visible to this organisation.</p>}
      {data.claims.map((c) => {
        const passport = passportsById.get(c.passportId)
        if (!passport) return null
        const triage = triageClaim(c, passport, s.claims, passportsById)
        const next = allowedNextStages(c.stage, actor.role)
        const stepIdx = CLAIM_FLOW.indexOf(c.stage === "rejected" || c.stage === "appealed" ? "approved" : c.stage)
        return (
          <article key={c.id} className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
            <header className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-mono font-semibold">{c.id}</h2>
                <p className="text-sm text-muted-foreground">{passport.description} · {c.passportId} · {data.canSeePrice ? aed(c.claimedAmount) : "amount restricted"}</p>
              </div>
              <span className="rounded-full bg-accent px-3 py-1 text-xs font-medium text-accent-foreground">{CLAIM_STAGE_LABELS[c.stage]}{c.resolution ? ` · ${c.resolution}` : ""}</span>
            </header>

            <ol className="flex flex-wrap gap-1" aria-label="Workflow progress">
              {CLAIM_FLOW.map((st, i) => (
                <li key={st} className={cn("rounded px-2 py-0.5 text-xs", i <= stepIdx ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>
                  {st === "approved" ? "Approved / Rejected" : CLAIM_STAGE_LABELS[st]}
                </li>
              ))}
            </ol>

            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-lg bg-muted p-3 text-sm">
                <p className="mb-1 font-medium">AI triage (advisory only)</p>
                {triage.missing.length > 0 ? <p className="text-destructive">Missing: {triage.missing.join(", ")}</p> : <p>All required evidence present.</p>}
                {triage.duplicates.map((d) => <p key={d.claimId} className="text-destructive">Possible duplicate {d.claimId}: {d.reason}</p>)}
                {triage.observations.map((o, i) => <p key={i}>{o}</p>)}
                <p className="mt-1 font-medium">Suggested next steps</p>
                <ul className="list-disc pl-5">{triage.nextSteps.map((n, i) => <li key={i}>{n}</li>)}</ul>
              </div>
              <div className="text-sm">
                <p className="mb-1 font-medium">Evidence ({c.evidence.length})</p>
                <ul className="flex flex-col gap-0.5">
                  {c.evidence.map((e, i) => <li key={i}><span className="text-muted-foreground">{e.kind.replace(/_/g, " ")}:</span> {e.kind === "vin" && !data.canSeeVin ? "restricted" : e.value}</li>)}
                </ul>
              </div>
            </div>

            <details className="text-sm">
              <summary className="cursor-pointer font-medium">Timeline ({c.events.length} events, v{c.version}{c.appealCount ? `, ${c.appealCount} appeal` : ""})</summary>
              <ol className="mt-2 flex flex-col gap-1 border-l border-border pl-4">
                {c.events.map((e, i) => (
                  <li key={i}><span className="font-mono text-xs text-muted-foreground">{fmtDate(e.at)} {new Date(e.at).toISOString().slice(11, 16)}Z</span> · {e.actor} ({e.actorRole}) — {e.action.replace("stage:", "→ ")} {e.note && `· ${e.note}`}</li>
                ))}
              </ol>
            </details>

            {next.length > 0 && authorize(actor, "claim.update", null).ok && (
              <ClaimActions claimId={c.id} version={c.version} options={next.map((n) => ({ value: n, label: CLAIM_STAGE_LABELS[n] }))} />
            )}
          </article>
        )
      })}
    </div>
  )
}
