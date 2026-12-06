import { getShellUser } from "@/lib/shell-user"
import { AppShell } from "@/components/app-shell"
import { createClient } from "@/lib/supabase/server"
import { requirePageAccess } from "@/lib/rbac/context"
import { ContractsHeader } from "@/components/contracts/contracts-header"
import { ContractForm, type VehicleOption } from "@/components/contracts/contract-form"
import type { PlanValues } from "@/components/contracts/plan-form"

export const metadata = { title: "New Contract · SHWURX Auto Service Center" }

type VehicleRow = {
  id: string
  make: string | null
  model: string | null
  year: number | null
  plate_code: string | null
  plate_number: string | null
  mileage: number | null
  customer: { full_name: string | null } | null
}

export default async function NewContractPage({ searchParams }: { searchParams: Promise<{ vehicle?: string }> }) {
  await requirePageAccess(["contracts.manage"], "New contract")
  const sp = await searchParams
  const [user, sb] = await Promise.all([getShellUser(), createClient()])
  const [{ data: plans }, { data: vehicles }] = await Promise.all([
    sb
      .from("contract_plans")
      .select("id, kind, name, description, duration_months, mileage_limit_km, price, max_per_claim, max_total, excess_amount, service_visits, covered_items, exclusions, terms")
      .eq("status", "active")
      .order("kind")
      .order("name"),
    sb
      .from("vehicles")
      .select("id, make, model, year, plate_code, plate_number, mileage, customer:customers(full_name)")
      .order("created_at", { ascending: false })
      .limit(3000),
  ])

  const options: VehicleOption[] = ((vehicles ?? []) as unknown as VehicleRow[]).map((v) => ({
    id: v.id,
    label: [[v.plate_code, v.plate_number].filter(Boolean).join(" "), [v.year, v.make, v.model].filter(Boolean).join(" ")].filter(Boolean).join(" · ") || "Vehicle",
    customer: v.customer?.full_name ?? "No customer",
    mileage: v.mileage,
  }))

  return (
    <AppShell user={user}>
      <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 p-4 md:p-6">
        <ContractsHeader title="New contract" description="Sell a new warranty or service contract, or enter an old paper contract the car already has." />
        <ContractForm plans={(plans ?? []) as (PlanValues & { id: string })[]} vehicles={options} defaultVehicleId={sp.vehicle} />
      </main>
    </AppShell>
  )
}
