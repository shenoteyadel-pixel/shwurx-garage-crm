import Link from "next/link"
import { getShellUser } from "@/lib/shell-user"
import { AppShell } from "@/components/app-shell"
import { createClient } from "@/lib/supabase/server"
import { getSessionContext, ctxCan } from "@/lib/rbac/context"
import { Card } from "@/components/ui"
import { InsuranceHeader, StatusBadge } from "@/components/insurance/insurance-header"
import { CompanyForm } from "@/components/insurance/company-form"
import { createInsuranceCompany } from "@/lib/actions-insurance"

export const metadata = { title: "Insurance Companies · SHWURX Auto Service Center" }

const STATUS_CLASS: Record<string, string> = {
  active: "bg-secondary text-secondary-foreground",
  prospect: "bg-primary/15 text-primary",
  inactive: "bg-muted text-muted-foreground",
}

type Row = {
  id: string
  legal_name: string
  short_name: string | null
  phone: string | null
  email: string | null
  payment_terms_days: number
  status: string
  contracts: { effective_to: string | null; effective_from: string }[]
  claims: { status: string }[]
}

export default async function InsuranceCompaniesPage() {
  const [user, ctx, sb] = await Promise.all([getShellUser(), getSessionContext(), createClient()])
  const canManage = ctxCan(ctx, "insurance.manage")
  const { data } = await sb
    .from("insurance_companies")
    .select(
      "id, legal_name, short_name, phone, email, payment_terms_days, status, contracts:insurance_contracts(effective_from, effective_to), claims:insurance_claims(status)",
    )
    .order("legal_name")
  const rows = (data ?? []) as unknown as Row[]
  const today = new Date().toISOString().slice(0, 10)

  return (
    <AppShell user={user}>
      <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-4 md:p-6">
        <InsuranceHeader title="Insurance companies" description="Insurer profiles, contacts, contracts and agreed rates." />

        {canManage && (
          <details className="group rounded-lg border border-border">
            <summary className="cursor-pointer list-none px-4 py-3 text-sm font-medium">
              <span className="group-open:hidden">+ Add insurance company</span>
              <span className="hidden group-open:inline">New insurance company</span>
            </summary>
            <div className="border-t border-border p-4">
              <CompanyForm action={createInsuranceCompany} redirectBase="/insurance/companies" submitLabel="Create company" />
            </div>
          </details>
        )}

        <Card className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="border-b border-border text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium">Company</th>
                <th className="px-4 py-2 font-medium">Contact</th>
                <th className="px-4 py-2 font-medium">Contract</th>
                <th className="px-4 py-2 text-right font-medium">Terms</th>
                <th className="px-4 py-2 text-right font-medium">Open claims</th>
                <th className="px-4 py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                    No insurance companies yet.
                  </td>
                </tr>
              )}
              {rows.map((r) => {
                const current = r.contracts.find((c) => c.effective_from <= today && (!c.effective_to || c.effective_to >= today))
                const openClaims = r.claims.filter((c) => !["closed", "cancelled", "rejected", "total_loss"].includes(c.status)).length
                return (
                  <tr key={r.id}>
                    <td className="px-4 py-2">
                      <Link href={`/insurance/companies/${r.id}`} className="font-medium hover:underline">
                        {r.legal_name}
                      </Link>
                      {r.short_name && <span className="block text-xs text-muted-foreground">{r.short_name}</span>}
                    </td>
                    <td className="px-4 py-2 text-xs">
                      {r.phone ?? "–"}
                      {r.email && <span className="block text-muted-foreground">{r.email}</span>}
                    </td>
                    <td className="px-4 py-2 text-xs">
                      {current ? (
                        <span>{current.effective_to ? `Until ${current.effective_to}` : "Active, no end date"}</span>
                      ) : (
                        <span className="text-destructive">No active contract</span>
                      )}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">{r.payment_terms_days}d</td>
                    <td className="px-4 py-2 text-right tabular-nums">{openClaims}</td>
                    <td className="px-4 py-2">
                      <StatusBadge label={r.status} className={`capitalize ${STATUS_CLASS[r.status] ?? STATUS_CLASS.inactive}`} />
                    </td>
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
