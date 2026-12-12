"use server"

import { revalidatePath } from "next/cache"
import { createClient } from "@/lib/supabase/server"
import { getSessionContext, logAction } from "@/lib/rbac/context"
import {
  ACCOUNT_KINDS,
  ASSET_CATEGORIES,
  ASSET_FUNDING,
  EQUITY_KINDS,
  FIN_TABLES,
  LOAN_KINDS,
  type FieldOption,
  type FinTable,
} from "@/lib/business-center/fin-setup"

type Result = { ok: true } | { ok: false; error: string }

const PATH = "/business-center/setup"
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DATE = /^\d{4}-\d{2}-\d{2}$/

class InputError extends Error {}

async function owner() {
  const ctx = await getSessionContext()
  if (!ctx || !ctx.isActive || ctx.role !== "owner") return null
  return ctx
}

function text(fd: FormData, k: string, max: number, required = false) {
  const v = String(fd.get(k) ?? "").trim()
  if (!v && required) throw new InputError(`Please fill in "${k.replace(/_/g, " ")}".`)
  return v ? v.slice(0, max) : null
}

function num(
  fd: FormData,
  k: string,
  label: string,
  { required = false, min = 0, max = 1_000_000_000, int = false }: { required?: boolean; min?: number; max?: number; int?: boolean } = {},
) {
  const raw = String(fd.get(k) ?? "").replace(/,/g, "").trim()
  if (!raw) {
    if (required) throw new InputError(`Enter ${label}.`)
    return null
  }
  const n = Number(raw)
  if (!Number.isFinite(n) || n < min || n > max || (int && !Number.isInteger(n))) {
    throw new InputError(`${label} is not a valid number.`)
  }
  return int ? n : Math.round(n * 100) / 100
}

function date(fd: FormData, k: string, label: string, required = true) {
  const v = String(fd.get(k) ?? "")
  if (!v) {
    if (required) throw new InputError(`Pick ${label}.`)
    return null
  }
  if (!DATE.test(v)) throw new InputError(`${label} is not a valid date.`)
  return v
}

function pick(fd: FormData, k: string, list: readonly FieldOption[], label: string) {
  const v = String(fd.get(k) ?? "")
  if (!list.some((o) => o.value === v)) throw new InputError(`Choose ${label}.`)
  return v
}

async function run(action: string, table: string, build: (fd: FormData) => Record<string, unknown>, fd: FormData): Promise<Result> {
  const ctx = await owner()
  if (!ctx) return { ok: false, error: "Only the owner can change financial setup." }
  let row: Record<string, unknown>
  try {
    row = build(fd)
  } catch (e) {
    if (e instanceof InputError) return { ok: false, error: e.message }
    throw e
  }
  const supabase = await createClient()
  const { data, error } = await supabase
    .from(table)
    .insert({ ...row, created_by: ctx.userId })
    .select("id")
    .single()
  if (error) return { ok: false, error: error.message }
  await logAction(ctx, action, table, data.id, {})
  revalidatePath(PATH)
  return { ok: true }
}

export async function saveFinSettings(fd: FormData): Promise<Result> {
  const ctx = await owner()
  if (!ctx) return { ok: false, error: "Only the owner can change financial setup." }
  let row: Record<string, unknown>
  try {
    row = {
      opening_date: date(fd, "opening_date", "the opening date"),
      opening_inventory: num(fd, "opening_inventory", "opening stock value"),
      opening_vat_payable: num(fd, "opening_vat_payable", "VAT owed", { min: -1_000_000_000 }) ?? 0,
      opening_other_assets: num(fd, "opening_other_assets", "other assets") ?? 0,
      opening_other_liabilities: num(fd, "opening_other_liabilities", "other liabilities") ?? 0,
      registered_capital: num(fd, "registered_capital", "registered capital"),
      no_loans_confirmed: fd.get("no_loans_confirmed") === "on",
      no_assets_confirmed: fd.get("no_assets_confirmed") === "on",
    }
  } catch (e) {
    if (e instanceof InputError) return { ok: false, error: e.message }
    throw e
  }
  const supabase = await createClient()
  const { error } = await supabase
    .from("fin_settings")
    .upsert({ id: 1, ...row, updated_by: ctx.userId, updated_at: new Date().toISOString() })
  if (error) return { ok: false, error: error.message }
  await logAction(ctx, "fin_settings.update", "fin_settings", "1", {})
  revalidatePath(PATH)
  return { ok: true }
}

export async function addBankAccount(fd: FormData) {
  return run(
    "fin_bank_account.create",
    "fin_bank_accounts",
    (f) => ({
      name: text(f, "name", 120, true),
      kind: pick(f, "kind", ACCOUNT_KINDS, "the account type"),
      bank_name: text(f, "bank_name", 120),
      account_ref: text(f, "account_ref", 60),
      opening_balance: num(f, "opening_balance", "opening balance", { required: true, min: -1_000_000_000 }),
    }),
    fd,
  )
}

export async function addLoan(fd: FormData) {
  return run(
    "fin_loan.create",
    "fin_loans",
    (f) => ({
      lender: text(f, "lender", 120, true),
      kind: pick(f, "kind", LOAN_KINDS, "the loan type"),
      start_date: date(f, "start_date", "the start date"),
      principal: num(f, "principal", "the loan amount", { required: true, min: 0.01 }),
      interest_rate: num(f, "interest_rate", "interest rate", { max: 100 }),
      term_months: num(f, "term_months", "term", { min: 1, max: 600, int: true }),
      notes: text(f, "notes", 1000),
    }),
    fd,
  )
}

export async function addAsset(fd: FormData) {
  return run(
    "fin_asset.create",
    "fin_assets",
    (f) => {
      const cost = num(f, "cost", "the cost", { required: true, min: 0.01 })!
      const salvage = num(f, "salvage_value", "salvage value") ?? 0
      if (salvage >= cost) throw new InputError("Value at end of life must be less than the cost.")
      return {
        name: text(f, "name", 160, true),
        category: pick(f, "category", ASSET_CATEGORIES, "a category"),
        purchase_date: date(f, "purchase_date", "the purchase date"),
        cost,
        useful_life_months: num(f, "useful_life_months", "useful life", { required: true, min: 1, max: 600, int: true }),
        salvage_value: salvage,
        funding: pick(f, "funding", ASSET_FUNDING, "who paid"),
        notes: text(f, "notes", 1000),
      }
    },
    fd,
  )
}

export async function addEquityEntry(fd: FormData) {
  return run(
    "fin_equity.create",
    "fin_equity",
    (f) => ({
      kind: pick(f, "kind", EQUITY_KINDS, "the entry type"),
      entry_date: date(f, "entry_date", "the date"),
      amount: num(f, "amount", "the amount", { required: true, min: 0.01 }),
      shareholder: text(f, "shareholder", 120),
      note: text(f, "note", 500),
    }),
    fd,
  )
}

export async function deleteFinRow(table: FinTable, id: string): Promise<Result> {
  const ctx = await owner()
  if (!ctx) return { ok: false, error: "Only the owner can change financial setup." }
  if (!FIN_TABLES.includes(table) || !UUID.test(id)) return { ok: false, error: "Invalid entry." }
  const supabase = await createClient()
  const { error } = await supabase
    .from(table)
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", id)
    .is("deleted_at", null)
  if (error) return { ok: false, error: error.message }
  await logAction(ctx, `${table}.delete`, table, id, {})
  revalidatePath(PATH)
  return { ok: true }
}
