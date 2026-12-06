import { getShellUser } from "@/lib/shell-user"
import { AppShell } from "@/components/app-shell"
import { createClient } from "@/lib/supabase/server"
import { ctxCan, getSessionContext } from "@/lib/rbac/context"
import { ContractsHeader } from "@/components/contracts/contracts-header"
import { PlanList } from "@/components/contracts/plan-list"

export const metadata = { title: "Contract Plans · SHWURX Auto Service Center" }

export default async function PlansPage() {
  const [user, ctx, sb] = await Promise.all([getShellUser(), getSessionContext(), createClient()])
  const { data } = await sb
    .from("contract_plans")
    .select("id, kind, name, description, duration_months, mileage_limit_km, price, max_per_claim, max_total, excess_amount, service_visits, covered_items, exclusions, terms, status, contracts(count)")
    .order("status")
    .order("name")
  const plans = (data ?? []).map((p) => {
    const { contracts, ...rest } = p as typeof p & { contracts: { count: number }[] }
    return { ...rest, used: contracts?.[0]?.count ?? 0 }
  })

  return (
    <AppShell user={user}>
      <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-4 md:p-6">
        <ContractsHeader title="Contract plans" description="Ready-made warranty and service plans with price, duration and claim limits. Pick one when selling a contract." />
        <PlanList plans={plans} canManage={ctxCan(ctx, "contracts.manage")} />
      </main>
    </AppShell>
  )
}
