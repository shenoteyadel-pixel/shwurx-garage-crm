import Link from "next/link"
import { getShellUser } from "@/lib/shell-user"
import { AppShell } from "@/components/app-shell"
import { createClient } from "@/lib/supabase/server"
import { Button, Card, Input, Select } from "@/components/ui"
import { InsuranceHeader, StatusBadge } from "@/components/insurance/insurance-header"
import { CLAIM_EXCEPTIONS, CLAIM_FLOW, CLAIM_STATUS_LABEL, TONE_CLASS, statusTone, type ClaimStatus } from "@/lib/insurance/constants"

export const metadata = { title: "Insurance Claims · SHWURX Auto Service Center" }

type Row = {
  id: string
  claim_ref: string
  claim_number: string | null
  claim_type: string
  status: ClaimStatus
  accident_date: string | null
  created_at: string
  company: { short_name: string | null; legal_name: string } | null
  job: { id: string; job_number: string | null; customer_name: string | null; plate_number: string | null; vehicle_make: string | null; vehicle_model: string | null } | null
}

export default async function InsuranceClaimsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; company?: string; q?: string }>
}) {
  const sp = await searchParams
  const [user, sb] = await Promise.all([getShellUser(), createClient()])
  const status = sp.status && sp.status in CLAIM_STATUS_LABEL ? sp.status : ""
  const company = sp.company ?? ""
  const q = (sp.q ?? "").replace(/[^\p{L}\p{N}\s\-/]/gu, "").trim()

  let query = sb
    .from("insurance_claims")
    .select(
      "id, claim_ref, claim_number, claim_type, status, accident_date, created_at, company:insurance_companies(short_name, legal_name), job:jobs(id, job_number, customer_name, plate_number, vehicle_make, vehicle_model)",
    )
    .order("created_at", { ascending: false })
    .limit(300)
  if (status === "open") query = query.not("status", "in", "(closed,cancelled,rejected,total_loss)")
  else if (status) query = query.eq("status", status)
  if (company) query = query.eq("company_id", company)
  if (q) query = query.or(`claim_ref.ilike.%${q}%,claim_number.ilike.%${q}%,policy_number.ilike.%${q}%`)

  const [{ data }, { data: companies }] = await Promise.all([
    query,
    sb.from("insurance_companies").select("id, legal_name, short_name").order("legal_name"),
  ])
  const rows = (data ?? []) as unknown as Row[]

  return (
    <AppShell user={user}>
      <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-4 md:p-6">
        <InsuranceHeader
          title="Insurance claims"
          description="Every claim is linked to a job card, customer and vehicle."
          actions={
            <Link href="/insurance/claims/new" className="rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90">
              New claim
            </Link>
          }
        />

        <form method="get" className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Search
            <Input name="q" defaultValue={q} placeholder="Claim, policy or INS ref" className="h-9 w-56" />
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Status
            <Select name="status" defaultValue={status} className="h-9">
              <option value="">All statuses</option>
              <option value="open">All open</option>
              {[...CLAIM_FLOW, ...CLAIM_EXCEPTIONS].map((s) => (
                <option key={s} value={s}>
                  {CLAIM_STATUS_LABEL[s]}
                </option>
              ))}
            </Select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Insurer
            <Select name="company" defaultValue={company} className="h-9">
              <option value="">All insurers</option>
              {(companies ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.short_name || c.legal_name}
                </option>
              ))}
            </Select>
          </label>
          <Button type="submit" size="sm">
            Apply
          </Button>
          {(status || company || q) && (
            <Link href="/insurance/claims" className="px-2 py-1.5 text-xs text-muted-foreground hover:text-foreground">
              Clear
            </Link>
          )}
        </form>

        <Card className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="border-b border-border text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium">Claim</th>
                <th className="px-4 py-2 font-medium">Insurer</th>
                <th className="px-4 py-2 font-medium">Job / vehicle</th>
                <th className="px-4 py-2 font-medium">Customer</th>
                <th className="px-4 py-2 font-medium">Accident</th>
                <th className="px-4 py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                    No claims match.
                  </td>
                </tr>
              )}
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-2">
                    <Link href={`/insurance/claims/${r.id}`} className="font-medium hover:underline">
                      {r.claim_ref}
                    </Link>
                    <span className="block text-xs text-muted-foreground">
                      {r.claim_number ?? "No claim no."} · {r.claim_type === "third_party" ? "Third party" : "Comprehensive"}
                    </span>
                  </td>
                  <td className="px-4 py-2">{r.company?.short_name || r.company?.legal_name || "–"}</td>
                  <td className="px-4 py-2">
                    {r.job ? (
                      <Link href={`/jobs/${r.job.id}`} className="hover:underline">
                        {r.job.job_number ?? "Job"}
                      </Link>
                    ) : (
                      "–"
                    )}
                    <span className="block text-xs text-muted-foreground">
                      {[r.job?.plate_number, r.job?.vehicle_make, r.job?.vehicle_model].filter(Boolean).join(" ")}
                    </span>
                  </td>
                  <td className="px-4 py-2">{r.job?.customer_name ?? "–"}</td>
                  <td className="whitespace-nowrap px-4 py-2 text-xs text-muted-foreground">{r.accident_date ?? "–"}</td>
                  <td className="px-4 py-2">
                    <StatusBadge label={CLAIM_STATUS_LABEL[r.status]} className={TONE_CLASS[statusTone(r.status)]} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </main>
    </AppShell>
  )
}
