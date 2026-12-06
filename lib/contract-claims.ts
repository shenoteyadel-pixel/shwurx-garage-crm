import "server-only"
import type { SupabaseClient } from "@supabase/supabase-js"
import { coverageBlocker, type ContractLimits } from "@/lib/contracts"

type ClaimLine = {
  description: string
  quantity: number
  unit_price: number
  billing_type?: string
  contract_id?: string | null
  free_reason?: string | null
}

export type PreparedClaim = { contract_id: string; amount: number; excess: number; mileage: number | null; number: string }

const UUID = /^[0-9a-f-]{36}$/i

export async function loadActiveContracts(supabase: SupabaseClient) {
  const today = new Date().toISOString().slice(0, 10)
  const { data } = await supabase
    .from("contracts")
    .select("id, contract_number, plan_name, kind, vehicle_id, end_date")
    .eq("status", "active")
    .gte("end_date", today)
    .order("end_date")
    .limit(500)
  return data ?? []
}

/**
 * Validates every "contract" line against its contract's limits (dates, mileage,
 * visits, per-claim and total cover) and returns one claim per contract.
 * `excludeInvoiceId` ignores the invoice's own earlier claims when editing.
 */
export async function prepareContractClaims(
  supabase: SupabaseClient,
  lines: ClaimLine[],
  jobId: string | null,
  excludeInvoiceId: string | null,
): Promise<{ error: string } | { claims: PreparedClaim[] }> {
  const covered = lines.filter((l) => l.billing_type === "contract")
  if (!covered.length) return { claims: [] }

  const byContract = new Map<string, number>()
  for (const l of covered) {
    if (!l.contract_id || !UUID.test(l.contract_id)) {
      return { error: `Pick which contract covers "${l.description.trim().slice(0, 60)}".` }
    }
    byContract.set(l.contract_id, (byContract.get(l.contract_id) ?? 0) + l.quantity * l.unit_price)
  }

  let mileage: number | null = null
  let jobVehicle: string | null = null
  if (jobId) {
    const { data: job } = await supabase.from("jobs").select("mileage, vehicle_id").eq("id", jobId).maybeSingle()
    mileage = job?.mileage != null ? Number(job.mileage) : null
    jobVehicle = job?.vehicle_id ?? null
  }

  const ids = [...byContract.keys()]
  const [{ data: contracts }, { data: prior }] = await Promise.all([
    supabase
      .from("contracts")
      .select("id, contract_number, kind, status, start_date, end_date, start_mileage, mileage_limit_km, max_per_claim, max_total, service_visits, excess_amount, vehicle_id")
      .in("id", ids),
    supabase.from("contract_claims").select("contract_id, amount_covered, invoice_id").in("contract_id", ids),
  ])

  const claims: PreparedClaim[] = []
  for (const id of ids) {
    const c = contracts?.find((x) => x.id === id)
    if (!c) return { error: "A selected contract was not found." }
    if (jobVehicle && c.vehicle_id && c.vehicle_id !== jobVehicle) {
      return { error: `Contract ${c.contract_number} belongs to a different car.` }
    }
    const others = (prior ?? []).filter((p) => p.contract_id === id && (!excludeInvoiceId || p.invoice_id !== excludeInvoiceId))
    const amount = Math.round((byContract.get(id) ?? 0) * 100) / 100
    const blocker = coverageBlocker(c as ContractLimits, {
      used: others.reduce((s, p) => s + Number(p.amount_covered), 0),
      visits: others.length,
      amount,
      mileage,
    })
    if (blocker) return { error: `Contract ${c.contract_number} ${blocker}.` }
    claims.push({ contract_id: id, amount, excess: Number(c.excess_amount) || 0, mileage, number: c.contract_number })
  }

  for (const l of covered) {
    if (!l.free_reason?.trim()) {
      const n = claims.find((c) => c.contract_id === l.contract_id)?.number
      l.free_reason = `Covered by contract ${n}`
    }
  }
  return { claims }
}

export async function saveContractClaims(
  supabase: SupabaseClient,
  claims: PreparedClaim[],
  invoiceId: string,
  jobId: string | null,
  userId: string | null,
) {
  await supabase.from("contract_claims").delete().eq("invoice_id", invoiceId)
  if (!claims.length) return
  await supabase.from("contract_claims").insert(
    claims.map((c) => ({
      contract_id: c.contract_id,
      invoice_id: invoiceId,
      job_id: jobId,
      amount_covered: c.amount,
      excess_charged: c.excess,
      mileage: c.mileage,
      created_by: userId,
    })),
  )
}
