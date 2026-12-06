"use server"

import { headers } from "next/headers"
import { revalidatePath } from "next/cache"
import { createClient } from "@/lib/supabase/server"
import { logAction, requirePermission } from "@/lib/rbac/context"
import { addMonths, signLink, type ContractKind } from "@/lib/contracts"

export type ActionResult = { ok: true; id?: string; link?: string } | { ok: false; error: string }

async function run(fn: () => Promise<Omit<Extract<ActionResult, { ok: true }>, "ok"> | void>): Promise<ActionResult> {
  try {
    const r = await fn()
    return { ok: true, ...(r ?? {}) }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Something went wrong" }
  }
}

function text(fd: FormData, key: string, max = 500): string | null {
  const v = fd.get(key)
  const s = typeof v === "string" ? v.trim() : ""
  return s ? s.slice(0, max) : null
}

function money(fd: FormData, key: string, label: string): number | null {
  const s = text(fd, key)
  if (s == null) return null
  const n = Number(s)
  if (!Number.isFinite(n) || n < 0 || n > 10_000_000) throw new Error(`${label} must be zero or a positive number`)
  return Math.round(n * 100) / 100
}

function whole(fd: FormData, key: string, label: string): number | null {
  const s = text(fd, key)
  if (s == null) return null
  const n = Number(s)
  if (!Number.isInteger(n) || n <= 0 || n > 10_000_000) throw new Error(`${label} must be a whole number above 0`)
  return n
}

function kindOf(fd: FormData): ContractKind {
  const k = text(fd, "kind")
  if (k !== "warranty" && k !== "service") throw new Error("Choose warranty or service")
  return k
}

function coveredItems(fd: FormData): string[] {
  const raw = text(fd, "covered_items", 4000) ?? ""
  return raw
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 60)
    .map((s) => s.slice(0, 200))
}

function isoDate(v: string | null, label: string): string {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error(`${label} is required`)
  return v
}

/* ------------------------------- Plans ------------------------------- */

export async function savePlan(planId: string | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requirePermission("contracts.manage")
    const sb = await createClient()
    const name = text(fd, "name", 120)
    if (!name) throw new Error("Plan name is required")
    const row = {
      kind: kindOf(fd),
      name,
      description: text(fd, "description", 1000),
      duration_months: whole(fd, "duration_months", "Duration") ?? 12,
      mileage_limit_km: whole(fd, "mileage_limit_km", "Mileage limit"),
      price: money(fd, "price", "Price") ?? 0,
      max_per_claim: money(fd, "max_per_claim", "Max per claim"),
      max_total: money(fd, "max_total", "Max total"),
      excess_amount: money(fd, "excess_amount", "Excess") ?? 0,
      service_visits: whole(fd, "service_visits", "Service visits"),
      covered_items: coveredItems(fd),
      exclusions: text(fd, "exclusions", 4000),
      terms: text(fd, "terms", 8000),
      updated_at: new Date().toISOString(),
    }
    if (planId) {
      const { error } = await sb.from("contract_plans").update(row).eq("id", planId)
      if (error) throw new Error(error.message)
      await logAction(ctx, "contract_plan.update", "contract_plan", planId, { name })
    } else {
      const { data, error } = await sb.from("contract_plans").insert({ ...row, created_by: ctx.userId }).select("id").single()
      if (error || !data) throw new Error(error?.message ?? "Could not save the plan")
      await logAction(ctx, "contract_plan.create", "contract_plan", data.id, { name })
      planId = data.id
    }
    revalidatePath("/contracts/plans")
    return { id: planId ?? undefined }
  })
}

export async function setPlanStatus(planId: string, status: "active" | "archived"): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requirePermission("contracts.manage")
    const sb = await createClient()
    const { error } = await sb.from("contract_plans").update({ status, updated_at: new Date().toISOString() }).eq("id", planId)
    if (error) throw new Error(error.message)
    await logAction(ctx, "contract_plan.status", "contract_plan", planId, { status })
    revalidatePath("/contracts/plans")
  })
}

/* ----------------------------- Contracts ----------------------------- */

const SCAN_PATH = /^contract-scans\/[0-9a-f-]{36}\.[a-z0-9]{1,5}$/i

export async function createContract(fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requirePermission("contracts.manage")
    const sb = await createClient()

    const source = text(fd, "source") === "legacy" ? "legacy" : "new"
    const vehicleId = text(fd, "vehicle_id")
    if (!vehicleId) throw new Error("Choose the car")
    const { data: vehicle } = await sb
      .from("vehicles")
      .select("id, customer_id, make, model, year, plate_emirate, plate_code, plate_number, vin, mileage, customer:customers(id, full_name, mobile, email)")
      .eq("id", vehicleId)
      .maybeSingle()
    if (!vehicle) throw new Error("Car not found")
    const customer = (vehicle as unknown as { customer: { id: string; full_name: string | null; mobile: string | null; email: string | null } | null }).customer
    if (!customer) throw new Error("This car has no customer linked. Link a customer to the car first.")

    const planId = text(fd, "plan_id")
    let plan: Record<string, unknown> | null = null
    if (planId) {
      const { data } = await sb.from("contract_plans").select("*").eq("id", planId).maybeSingle()
      if (!data) throw new Error("Plan not found")
      plan = data
    }

    const kind = plan ? (plan.kind as ContractKind) : kindOf(fd)
    const planName = text(fd, "plan_name", 120) ?? (plan?.name as string | undefined)
    if (!planName) throw new Error("Plan name is required")

    const startDate = isoDate(text(fd, "start_date"), "Start date")
    const months = whole(fd, "duration_months", "Duration") ?? (plan?.duration_months as number | undefined) ?? 12
    const endDate = text(fd, "end_date") ? isoDate(text(fd, "end_date"), "End date") : addMonths(startDate, months)
    if (endDate < startDate) throw new Error("End date must be after the start date")

    const pick = <T,>(formVal: T | null, planVal: unknown): T | null => (formVal ?? (planVal as T | null) ?? null)
    const scanPath = text(fd, "scan_pathname")
    if (scanPath && !SCAN_PATH.test(scanPath)) throw new Error("Invalid scan upload")
    if (source === "legacy" && !text(fd, "legacy_reference") && !scanPath) {
      throw new Error("For an old contract, add the paper contract number or upload the scan")
    }

    const typedItems = coveredItems(fd)
    const { data: num } = await sb.rpc("next_doc_number", { p_type: kind === "warranty" ? "wcontract" : "scontract", p_prefix: kind === "warranty" ? "WC" : "SC" })

    const row = {
      contract_number: (num as string | null) || `${kind === "warranty" ? "WC" : "SC"}-${Date.now()}`,
      kind,
      plan_id: plan ? planId : null,
      plan_name: planName,
      customer_id: customer.id,
      vehicle_id: vehicle.id,
      customer_name: customer.full_name ?? "Customer",
      customer_mobile: customer.mobile,
      customer_email: customer.email,
      vehicle_desc: [vehicle.year, vehicle.make, vehicle.model].filter(Boolean).join(" ") || null,
      plate: [vehicle.plate_emirate, vehicle.plate_code, vehicle.plate_number].filter(Boolean).join(" ") || null,
      vin: vehicle.vin,
      start_date: startDate,
      end_date: endDate,
      start_mileage: whole(fd, "start_mileage", "Start mileage") ?? vehicle.mileage ?? null,
      mileage_limit_km: pick(whole(fd, "mileage_limit_km", "Mileage limit"), plan?.mileage_limit_km),
      price: pick(money(fd, "price", "Price"), plan?.price) ?? 0,
      max_per_claim: pick(money(fd, "max_per_claim", "Max per claim"), plan?.max_per_claim),
      max_total: pick(money(fd, "max_total", "Max total"), plan?.max_total),
      excess_amount: pick(money(fd, "excess_amount", "Excess"), plan?.excess_amount) ?? 0,
      service_visits: pick(whole(fd, "service_visits", "Service visits"), plan?.service_visits),
      covered_items: typedItems.length ? typedItems : ((plan?.covered_items as string[] | undefined) ?? []),
      exclusions: text(fd, "exclusions", 4000) ?? (plan?.exclusions as string | null) ?? null,
      terms: text(fd, "terms", 8000) ?? (plan?.terms as string | null) ?? null,
      notes: text(fd, "notes", 2000),
      source,
      legacy_reference: source === "legacy" ? text(fd, "legacy_reference", 120) : null,
      scan_url: scanPath,
      // A paper contract signed before the CRM is already in force.
      status: source === "legacy" ? "active" : "draft",
      signed_at: source === "legacy" ? new Date(`${startDate}T00:00:00Z`).toISOString() : null,
      signed_name: source === "legacy" ? "Signed on paper (before CRM)" : null,
      created_by: ctx.userId,
    }

    const { data, error } = await sb.from("contracts").insert(row).select("id").single()
    if (error || !data) throw new Error(error?.message ?? "Could not create the contract")
    await logAction(ctx, "contract.create", "contract", data.id, { number: row.contract_number, source })
    revalidatePath("/contracts")
    return { id: data.id }
  })
}

export async function sendForSignature(contractId: string): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requirePermission("contracts.manage")
    const sb = await createClient()
    const { data: c } = await sb.from("contracts").select("id, status, sign_token, contract_number").eq("id", contractId).maybeSingle()
    if (!c) throw new Error("Contract not found")
    if (c.status === "cancelled") throw new Error("This contract is cancelled")
    if (c.status === "active") throw new Error("This contract is already signed")
    const { error } = await sb
      .from("contracts")
      .update({ status: "awaiting_signature", sent_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq("id", contractId)
    if (error) throw new Error(error.message)
    await logAction(ctx, "contract.send", "contract", contractId, { number: c.contract_number })
    revalidatePath(`/contracts/${contractId}`)
    return { link: signLink(c.sign_token) }
  })
}

export async function cancelContract(contractId: string, reason: string): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requirePermission("contracts.manage")
    const why = reason.trim().slice(0, 500)
    if (why.length < 5) throw new Error("Write a short reason for cancelling")
    const sb = await createClient()
    const { error } = await sb
      .from("contracts")
      .update({ status: "cancelled", cancelled_at: new Date().toISOString(), cancel_reason: why, updated_at: new Date().toISOString() })
      .eq("id", contractId)
      .neq("status", "cancelled")
    if (error) throw new Error(error.message)
    await logAction(ctx, "contract.cancel", "contract", contractId, { reason: why })
    revalidatePath(`/contracts/${contractId}`)
    revalidatePath("/contracts")
  })
}

export async function attachContractScan(contractId: string, pathname: string): Promise<ActionResult> {
  return run(async () => {
    const ctx = await requirePermission("contracts.manage")
    if (!SCAN_PATH.test(pathname)) throw new Error("Invalid upload")
    const sb = await createClient()
    const { error } = await sb.from("contracts").update({ scan_url: pathname, updated_at: new Date().toISOString() }).eq("id", contractId)
    if (error) throw new Error(error.message)
    await logAction(ctx, "contract.scan", "contract", contractId, {})
    revalidatePath(`/contracts/${contractId}`)
  })
}

/* --------------------------- Public signing --------------------------- */

const TOKEN = /^[0-9a-f-]{36}$/i

export async function signContractPublic(token: string, name: string, signature: string): Promise<ActionResult> {
  return run(async () => {
    if (!TOKEN.test(token)) throw new Error("This link is not valid")
    const sb = await createClient()
    const h = await headers()
    const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || null
    const { data, error } = await sb.rpc("sign_contract", {
      p_token: token,
      p_name: name,
      p_signature: signature,
      p_ip: ip,
    })
    if (error) throw new Error("Could not save your signature. Please try again.")
    const res = data as { ok?: boolean; error?: string } | null
    if (!res?.ok) throw new Error(res?.error ?? "Could not save your signature.")
    revalidatePath(`/portal/contract/${token}`)
  })
}
