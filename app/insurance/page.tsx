import Link from "next/link"
import { getShellUser } from "@/lib/shell-user"
import { AppShell } from "@/components/app-shell"
import { createClient } from "@/lib/supabase/server"
import { Card } from "@/components/ui"
import { Stat } from "@/components/addon-ledger-sections"
import { InsuranceHeader, StatusBadge } from "@/components/insurance/insurance-header"
import {
  CLAIM_FLOW,
  CLAIM_EXCEPTIONS,
  CLAIM_STATUS_LABEL,
  TONE_CLASS,
  aed,
  flowIndex,
  isTerminal,
  statusTone,
  type ClaimStatus,
} from "@/lib/insurance/constants"

export const metadata = { title: "Insurance · SHWURX Auto Service Center" }

type ClaimRow = {
  id: string
  claim_ref: string
  status: ClaimStatus
  status_changed_at: string
  created_at: string
  company: { short_name: string | null; legal_name: string } | null
  job: { job_number: string | null; customer_name: string | null; plate_number: string | null } | null
}

const daysSince = (iso: string) => Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000))

export default async function InsuranceDashboardPage() {
  const user = await getShellUser()
  const sb = await createClient()
  const [{ data: claimData }, { data: companies }, { data: pending }] = await Promise.all([
    sb
      .from("insurance_claims")
      .select(
        "id, claim_ref, status, status_changed_at, created_at, company:insurance_companies(short_name, legal_name), job:jobs(job_number, customer_name, plate_number)",
      )
      .order("created_at", { ascending: false })
      .limit(1000),
    sb.from("insurance_companies").select("id, status"),
    sb.from("insurance_estimates").select("id, submitted_at, items:insurance_estimate_items(requested_amount)").eq("status", "submitted"),
  ])

  const claims = (claimData ?? []) as unknown as ClaimRow[]
  const open = claims.filter((c) => !isTerminal(c.status))
  const waiting = open.filter((c) => c.status === "awaiting_approval" || c.status === "supplementary_approval")
  const inRepair = open.filter((c) => flowIndex(c.status) >= flowIndex("approved") && flowIndex(c.status) <= flowIndex("quality_control"))
  const ready = open.filter((c) => c.status === "ready_for_delivery" || c.status === "delivered")
  const pendingValue = (pending ?? []).reduce(
    (s, e) => s + ((e.items as { requested_amount: number }[] | null) ?? []).reduce((a, i) => a + Number(i.requested_amount), 0),
    0,
  )
  const oldestWait = (pending ?? []).reduce((m, e) => (e.submitted_at ? Math.max(m, daysSince(e.submitted_at)) : m), 0)
  const activeCompanies = (companies ?? []).filter((c) => c.status === "active").length

  const counts = new Map<string, number>()
  for (const c of claims) counts.set(c.status, (counts.get(c.status) ?? 0) + 1)
  const statuses = [...CLAIM_FLOW, ...CLAIM_EXCEPTIONS].filter((s) => counts.get(s))

  return (
    <AppShell user={user}>
      <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-4 md:p-6">
        <InsuranceHeader
          title="Insurance"
          description="Insurance claims, estimates and insurer approvals across the workshop."
          actions={
            <Link href="/insurance/claims/new" className="rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90">
              New claim
            </Link>
          }
        />

        <section aria-label="Summary" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Open claims" value={String(open.length)} sub={`${activeCompanies} active insurers`} />
          <Stat
            label="Waiting for insurer"
            value={String(waiting.length)}
            sub={pending?.length ? `${aed(pendingValue)} requested, oldest ${oldestWait} days` : "Nothing pending"}
            tone={oldestWait > 3 ? "bad" : undefined}
          />
          <Stat label="In repair" value={String(inRepair.length)} sub="Approved to quality control" />
          <Stat label="Ready / delivered" value={String(ready.length)} sub="Next step: invoice" tone={ready.length ? "good" : undefined} />
        </section>

        <div className="grid gap-6 lg:grid-cols-3">
          <section aria-label="Claims by status" className="flex flex-col gap-2">
            <h2 className="text-sm font-semibold">Claims by status</h2>
            <Card className="flex flex-col divide-y divide-border">
              {statuses.length === 0 && <p className="px-4 py-6 text-center text-sm text-muted-foreground">No claims yet.</p>}
              {statuses.map((s) => (
                <Link key={s} href={`/insurance/claims?status=${s}`} className="flex items-center justify-between gap-3 px-4 py-2 text-sm hover:bg-muted">
                  <StatusBadge label={CLAIM_STATUS_LABEL[s]} className={TONE_CLASS[statusTone(s)]} />
                  <span className="tabular-nums">{counts.get(s)}</span>
                </Link>
              ))}
            </Card>
          </section>

          <section aria-label="Recent claims" className="flex flex-col gap-2 lg:col-span-2">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Recent claims</h2>
              <Link href="/insurance/claims" className="text-xs text-muted-foreground hover:text-foreground">
                View all
              </Link>
            </div>
            <Card className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead className="border-b border-border text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2 font-medium">Claim</th>
                    <th className="px-4 py-2 font-medium">Insurer</th>
                    <th className="px-4 py-2 font-medium">Vehicle / customer</th>
                    <th className="px-4 py-2 font-medium">Status</th>
                    <th className="px-4 py-2 text-right font-medium">In status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {claims.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                        No claims yet. Add an insurance company first, then open a claim on a job card.
                      </td>
                    </tr>
                  )}
                  {claims.slice(0, 10).map((c) => (
                    <tr key={c.id}>
                      <td className="px-4 py-2">
                        <Link href={`/insurance/claims/${c.id}`} className="font-medium hover:underline">
                          {c.claim_ref}
                        </Link>
                      </td>
                      <td className="px-4 py-2">{c.company?.short_name || c.company?.legal_name || "–"}</td>
                      <td className="px-4 py-2">
                        {c.job?.plate_number ?? "–"}
                        {c.job?.customer_name && <span className="block text-xs text-muted-foreground">{c.job.customer_name}</span>}
                      </td>
                      <td className="px-4 py-2">
                        <StatusBadge label={CLAIM_STATUS_LABEL[c.status]} className={TONE_CLASS[statusTone(c.status)]} />
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">{daysSince(c.status_changed_at)}d</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          </section>
        </div>
      </main>
    </AppShell>
  )
}
