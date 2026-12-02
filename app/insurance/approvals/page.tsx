import Link from "next/link"
import { getShellUser } from "@/lib/shell-user"
import { AppShell } from "@/components/app-shell"
import { createClient } from "@/lib/supabase/server"
import { Card } from "@/components/ui"
import { InsuranceHeader, StatusBadge } from "@/components/insurance/insurance-header"
import { aed } from "@/lib/insurance/constants"

export const metadata = { title: "Pending Insurance Approvals · SHWURX Auto Service Center" }

type Row = {
  id: string
  version: number
  kind: string
  submitted_at: string | null
  items: { requested_amount: number; decision: string }[]
  claim: {
    id: string
    claim_ref: string
    claim_number: string | null
    company: { short_name: string | null; legal_name: string } | null
    job: { plate_number: string | null; customer_name: string | null } | null
  } | null
}

const waitDays = (iso: string | null) => (iso ? Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000)) : 0)

export default async function PendingApprovalsPage() {
  const [user, sb] = await Promise.all([getShellUser(), createClient()])
  const { data } = await sb
    .from("insurance_estimates")
    .select(
      "id, version, kind, submitted_at, items:insurance_estimate_items(requested_amount, decision), claim:insurance_claims(id, claim_ref, claim_number, company:insurance_companies(short_name, legal_name), job:jobs(plate_number, customer_name))",
    )
    .eq("status", "submitted")
    .order("submitted_at", { ascending: true })
  const rows = (data ?? []) as unknown as Row[]

  return (
    <AppShell user={user}>
      <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-4 md:p-6">
        <InsuranceHeader
          title="Pending approvals"
          description="Estimates sent to insurers that are still waiting for a decision, oldest first. Supplementaries are included."
        />
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="border-b border-border text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium">Claim</th>
                <th className="px-4 py-2 font-medium">Insurer</th>
                <th className="px-4 py-2 font-medium">Estimate</th>
                <th className="px-4 py-2 text-right font-medium">Lines decided</th>
                <th className="px-4 py-2 text-right font-medium">Requested</th>
                <th className="px-4 py-2 text-right font-medium">Waiting</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                    Nothing is waiting for an insurer.
                  </td>
                </tr>
              )}
              {rows.map((r) => {
                const decided = r.items.filter((i) => i.decision !== "pending").length
                const requested = r.items.reduce((s, i) => s + Number(i.requested_amount), 0)
                const days = waitDays(r.submitted_at)
                return (
                  <tr key={r.id}>
                    <td className="px-4 py-2">
                      {r.claim && (
                        <Link href={`/insurance/claims/${r.claim.id}`} className="font-medium hover:underline">
                          {r.claim.claim_ref}
                        </Link>
                      )}
                      <span className="block text-xs text-muted-foreground">
                        {[r.claim?.job?.plate_number, r.claim?.job?.customer_name].filter(Boolean).join(" · ")}
                      </span>
                    </td>
                    <td className="px-4 py-2">{r.claim?.company?.short_name || r.claim?.company?.legal_name || "–"}</td>
                    <td className="px-4 py-2">
                      Version {r.version}
                      {r.kind === "supplementary" && <StatusBadge label="Supplementary" className="ml-2 bg-primary/15 text-primary" />}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      {decided} / {r.items.length}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">{aed(requested)}</td>
                    <td className={`px-4 py-2 text-right tabular-nums ${days > 3 ? "font-medium text-destructive" : ""}`}>{days}d</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </Card>
      </main>
    </AppShell>
  )
}
