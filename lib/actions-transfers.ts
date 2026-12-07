"use server"

import { revalidatePath } from "next/cache"
import { createClient } from "@/lib/supabase/server"
import { getSessionContext, logAction } from "@/lib/rbac/context"
import { RECIPIENT_TYPES, TRANSFER_PURPOSES } from "@/lib/business-center/transfers"

type Result = { ok: true } | { ok: false; error: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const text = (fd: FormData, k: string, max: number) => {
  const v = String(fd.get(k) ?? "").trim()
  return v ? v.slice(0, max) : null
}

async function requireOwner() {
  const ctx = await getSessionContext()
  if (!ctx || !ctx.isActive || ctx.role !== "owner") return null
  return ctx
}

export async function addTransfer(fd: FormData): Promise<Result> {
  const ctx = await requireOwner()
  if (!ctx) return { ok: false, error: "Only the owner can record transfers." }

  const date = String(fd.get("transfer_date") ?? "")
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false, error: "Pick a valid date." }

  const amount = Number(String(fd.get("amount") ?? "").replace(/,/g, ""))
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100_000_000) {
    return { ok: false, error: "Amount must be more than 0." }
  }

  const recipientType = String(fd.get("recipient_type") ?? "")
  if (!RECIPIENT_TYPES.some((r) => r.value === recipientType)) return { ok: false, error: "Choose who received it." }

  const purpose = String(fd.get("purpose") ?? "")
  if (!TRANSFER_PURPOSES.some((p) => p.value === purpose)) return { ok: false, error: "Choose a purpose." }

  const staffId = String(fd.get("staff_id") ?? "")
  const supplierId = String(fd.get("supplier_id") ?? "")
  const payeeName = text(fd, "payee_name", 200)

  const row = {
    transfer_date: date,
    amount: Math.round(amount * 100) / 100,
    recipient_type: recipientType,
    purpose,
    staff_id: recipientType === "staff" && UUID.test(staffId) ? staffId : null,
    supplier_id: recipientType === "supplier" && UUID.test(supplierId) ? supplierId : null,
    payee_name: recipientType === "other" ? payeeName : null,
    from_account: text(fd, "from_account", 120),
    reference: text(fd, "reference", 120),
    notes: text(fd, "notes", 1000),
    created_by: ctx.userId,
  }
  if (recipientType === "staff" && !row.staff_id) return { ok: false, error: "Choose the staff member." }
  if (recipientType === "supplier" && !row.supplier_id) return { ok: false, error: "Choose the supplier." }
  if (recipientType === "other" && !row.payee_name) return { ok: false, error: "Enter the payee name." }

  const supabase = await createClient()
  const { data, error } = await supabase.from("bank_transfers").insert(row).select("id").single()
  if (error) return { ok: false, error: error.message }

  await logAction(ctx, "bank_transfer.create", "bank_transfers", data.id, { amount: row.amount, purpose })
  revalidatePath("/business-center/transfers")
  return { ok: true }
}

export async function deleteTransfer(id: string): Promise<Result> {
  const ctx = await requireOwner()
  if (!ctx) return { ok: false, error: "Only the owner can delete transfers." }
  if (!UUID.test(id)) return { ok: false, error: "Invalid transfer." }

  const supabase = await createClient()
  const { error } = await supabase
    .from("bank_transfers")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", id)
    .is("deleted_at", null)
  if (error) return { ok: false, error: error.message }

  await logAction(ctx, "bank_transfer.delete", "bank_transfers", id, {})
  revalidatePath("/business-center/transfers")
  return { ok: true }
}
