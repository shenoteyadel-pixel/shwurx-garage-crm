"use server"

import { revalidatePath } from "next/cache"
import { createClient, createServiceClient } from "@/lib/supabase/server"
import { logAction, requirePermission } from "@/lib/rbac/context"
import { stock, stockError } from "@/lib/stock"

export type SalesResult = { ok: true; id?: string } | { ok: false; error: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const VAT_RATE = 5
const RESERVE_HOURS = 48
const METHODS = ["cash", "card", "bank", "cheque", "other"] as const
const SALE_METHODS = ["cash", "card"] as const
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const TRN = /^\d{15}$/

const round2 = (n: number) => Math.round(n * 100) / 100

function fail(e: unknown): SalesResult {
  const msg = e instanceof Error ? e.message : String(e)
  return { ok: false, error: stockError(msg) }
}

function refresh(orderId?: string) {
  revalidatePath("/parts-sales")
  if (orderId) revalidatePath(`/parts-sales/${orderId}`)
  revalidatePath("/store")
  revalidatePath("/inventory")
}

type LineInput = { itemId: string; qty: number; unitPrice: number; discount?: number }

export async function createSalesOrder(input: {
  customerId?: string | null
  customerName: string
  customerMobile?: string | null
  customerEmail?: string | null
  customerTrn?: string | null
  customerTradeLicense?: string | null
  paymentMethod?: string
  notes?: string | null
  discount?: number
  lines: LineInput[]
  sendToStore: boolean
}): Promise<SalesResult> {
  try {
    const ctx = await requirePermission("parts_sales.manage")
    const name = String(input.customerName ?? "").trim().slice(0, 150)
    if (name.length < 2) return { ok: false, error: "Enter the customer name." }
    const mobile = input.customerMobile ? String(input.customerMobile).trim().slice(0, 30) || null : null
    const email = input.customerEmail ? String(input.customerEmail).trim().toLowerCase().slice(0, 200) || null : null
    if (email && !EMAIL.test(email)) return { ok: false, error: "The email address doesn't look right." }
    const trn = input.customerTrn ? String(input.customerTrn).replace(/[\s-]/g, "") || null : null
    if (trn && !TRN.test(trn)) return { ok: false, error: "TRN must be 15 digits." }
    const tradeLicense = input.customerTradeLicense ? String(input.customerTradeLicense).trim().slice(0, 60) || null : null
    const paymentMethod = SALE_METHODS.find((m) => m === input.paymentMethod) ?? "cash"
    const notes = input.notes ? String(input.notes).trim().slice(0, 1000) : null
    const customerId = input.customerId && UUID.test(input.customerId) ? input.customerId : null

    if (!Array.isArray(input.lines) || input.lines.length === 0) return { ok: false, error: "Add at least one part." }
    if (input.lines.length > 100) return { ok: false, error: "Too many lines on one order (max 100)." }

    const merged = new Map<string, LineInput>()
    for (const l of input.lines) {
      if (!UUID.test(String(l.itemId))) return { ok: false, error: "One of the parts is not valid." }
      const qty = Number(l.qty)
      const price = Number(l.unitPrice)
      const disc = Number(l.discount ?? 0)
      if (!Number.isInteger(qty) || qty <= 0 || qty > 10000) return { ok: false, error: "Quantity must be a whole number above 0." }
      if (!Number.isFinite(price) || price < 0 || price > 1_000_000) return { ok: false, error: "Enter a valid selling price." }
      if (!Number.isFinite(disc) || disc < 0 || disc > qty * price) return { ok: false, error: "A line discount is more than the line total." }
      const prev = merged.get(l.itemId)
      if (prev) prev.qty += qty
      else merged.set(l.itemId, { itemId: l.itemId, qty, unitPrice: round2(price), discount: round2(disc) })
    }

    const svc = createServiceClient()
    const { data: items, error: itemErr } = await svc
      .from("inventory_items")
      .select("id, name, sku, cost_price")
      .in("id", [...merged.keys()])
      .is("deleted_at", null)
    if (itemErr) return { ok: false, error: itemErr.message }
    if ((items ?? []).length !== merged.size) return { ok: false, error: "One of the parts no longer exists in stock." }
    const byId = new Map(items!.map((i) => [i.id as string, i]))

    const lines = [...merged.values()].map((l, idx) => {
      const it = byId.get(l.itemId)!
      const lineTotal = round2(l.qty * l.unitPrice - (l.discount ?? 0))
      return {
        item_id: l.itemId,
        description: [it.name, it.sku].filter(Boolean).join(" · ").slice(0, 300) || "Part",
        quantity: l.qty,
        unit_price: l.unitPrice,
        unit_cost: Number(it.cost_price) || 0,
        discount: l.discount ?? 0,
        line_total: lineTotal,
        sort_order: idx,
      }
    })

    const subtotal = round2(lines.reduce((s, l) => s + l.line_total, 0))
    const discount = round2(Number(input.discount ?? 0))
    if (!Number.isFinite(discount) || discount < 0 || discount > subtotal) return { ok: false, error: "Order discount can't be more than the subtotal." }
    const taxable = round2(subtotal - discount)
    const vat = round2((taxable * VAT_RATE) / 100)
    const total = round2(taxable + vat)

    const { data: num } = await svc.rpc("next_doc_number", { p_type: "sales_order", p_prefix: "SO" })
    const { data: order, error } = await svc
      .from("parts_sales_orders")
      .insert({
        order_number: num || `SO-${Date.now()}`,
        customer_id: customerId,
        customer_name: name,
        customer_mobile: mobile,
        customer_email: email,
        customer_trn: trn,
        customer_trade_license: tradeLicense,
        payment_method: paymentMethod,
        salesperson_id: ctx.userId,
        status: "draft",
        subtotal,
        discount,
        vat_rate: VAT_RATE,
        vat_amount: vat,
        total,
        notes,
        created_by: ctx.userId,
      })
      .select("id, order_number")
      .single()
    if (error || !order) return { ok: false, error: error?.message ?? "Could not create the order." }

    const { error: liErr } = await svc.from("parts_sales_order_items").insert(lines.map((l) => ({ ...l, order_id: order.id })))
    if (liErr) {
      await svc.from("parts_sales_orders").delete().eq("id", order.id)
      return { ok: false, error: liErr.message }
    }

    await logAction(ctx, "parts_sales.create", "parts_sales_order", order.id, { order_number: order.order_number, total })

    if (input.sendToStore) {
      const db = await createClient()
      const expires = new Date(Date.now() + RESERVE_HOURS * 3600_000).toISOString()
      await db.rpc("sales_order_reserve", { p_order: order.id, p_expires: expires }).then(({ error: e }) => {
        if (e) throw new Error(e.message)
      })
    }
    refresh(order.id)
    return { ok: true, id: order.id }
  } catch (e) {
    return fail(e)
  }
}

/** Reserve free stock for the order and send it to the store. Safe to repeat for lines still short. */
export async function sendOrderToStore(orderId: string): Promise<SalesResult> {
  try {
    await requirePermission("parts_sales.manage")
    if (!UUID.test(orderId)) return { ok: false, error: "Invalid order." }
    const db = await createClient()
    const expires = new Date(Date.now() + RESERVE_HOURS * 3600_000).toISOString()
    const { error } = await db.rpc("sales_order_reserve", { p_order: orderId, p_expires: expires })
    if (error) throw new Error(error.message)
    refresh(orderId)
    return { ok: true }
  } catch (e) {
    return fail(e)
  }
}

export async function cancelSalesOrder(orderId: string, reason: string): Promise<SalesResult> {
  try {
    const ctx = await requirePermission("parts_sales.manage")
    if (!UUID.test(orderId)) return { ok: false, error: "Invalid order." }
    const why = String(reason ?? "").trim()
    if (why.length < 3 || why.length > 300) return { ok: false, error: "Write a short reason (3–300 characters)." }
    const db = await createClient()
    const { data: so } = await db.from("parts_sales_orders").select("status, invoice_id").eq("id", orderId).maybeSingle()
    if (!so) return { ok: false, error: "Order not found." }
    if (so.invoice_id) return { ok: false, error: "Cancel the invoice first." }
    const issuedStage = so.status === "issued"
    if (issuedStage && ctx.role !== "owner") return { ok: false, error: "Only the owner can cancel an order that is ready to invoice." }
    const { error } = await db.rpc(issuedStage ? "sales_order_cancel_with_return" : "sales_order_cancel", { p_order: orderId, p_reason: why })
    if (error) throw new Error(error.message)
    await logAction(ctx, "parts_sales.cancel", "parts_sales_order", orderId, { reason: why, returned_to_stock: issuedStage })
    refresh(orderId)
    return { ok: true }
  } catch (e) {
    return fail(e)
  }
}

/** Owner-only: change selling prices and discounts before the order is invoiced. Quantities stay as issued. */
export async function updateSalesOrderPrices(input: {
  orderId: string
  discount: number
  lines: { id: string; unitPrice: number; discount: number }[]
}): Promise<SalesResult> {
  try {
    const ctx = await requirePermission("parts_sales.manage")
    if (ctx.role !== "owner") return { ok: false, error: "Only the owner can edit this order." }
    if (!UUID.test(input.orderId)) return { ok: false, error: "Invalid order." }
    if (!Array.isArray(input.lines) || input.lines.length === 0 || input.lines.length > 100) return { ok: false, error: "Nothing to save." }

    const svc = createServiceClient()
    const { data: so } = await svc.from("parts_sales_orders").select("id, status, invoice_id, vat_rate, total").eq("id", input.orderId).maybeSingle()
    if (!so) return { ok: false, error: "Order not found." }
    if (so.invoice_id || !["draft", "confirmed", "reserved", "issued"].includes(so.status)) {
      return { ok: false, error: "This order can no longer be edited." }
    }
    const { data: items, error: itemErr } = await svc.from("parts_sales_order_items").select("id, quantity").eq("order_id", so.id)
    if (itemErr) return { ok: false, error: itemErr.message }
    const qtyById = new Map((items ?? []).map((i) => [i.id as string, Number(i.quantity)]))

    const updates: { id: string; unit_price: number; discount: number; line_total: number }[] = []
    for (const l of input.lines) {
      const qty = qtyById.get(String(l.id))
      if (qty === undefined) return { ok: false, error: "One of the lines is not on this order." }
      const price = round2(Number(l.unitPrice))
      const disc = round2(Number(l.discount ?? 0))
      if (!Number.isFinite(price) || price < 0 || price > 1_000_000) return { ok: false, error: "Enter a valid selling price." }
      if (!Number.isFinite(disc) || disc < 0 || disc > qty * price) return { ok: false, error: "A line discount is more than the line total." }
      updates.push({ id: l.id, unit_price: price, discount: disc, line_total: round2(qty * price - disc) })
    }
    if (updates.length !== qtyById.size) return { ok: false, error: "Send every line of the order." }

    const subtotal = round2(updates.reduce((s, u) => s + u.line_total, 0))
    const discount = round2(Number(input.discount ?? 0))
    if (!Number.isFinite(discount) || discount < 0 || discount > subtotal) return { ok: false, error: "Order discount can't be more than the subtotal." }
    const vatRate = Number(so.vat_rate) || VAT_RATE
    const vat = round2(((subtotal - discount) * vatRate) / 100)
    const total = round2(subtotal - discount + vat)

    for (const u of updates) {
      const { error } = await svc
        .from("parts_sales_order_items")
        .update({ unit_price: u.unit_price, discount: u.discount, line_total: u.line_total })
        .eq("id", u.id)
        .eq("order_id", so.id)
      if (error) return { ok: false, error: error.message }
    }
    const { error } = await svc
      .from("parts_sales_orders")
      .update({ subtotal, discount, vat_amount: vat, total, updated_at: new Date().toISOString() })
      .eq("id", so.id)
      .is("invoice_id", null)
    if (error) return { ok: false, error: error.message }

    await logAction(ctx, "parts_sales.edit_prices", "parts_sales_order", so.id, { old_total: Number(so.total), new_total: total })
    refresh(so.id)
    return { ok: true }
  } catch (e) {
    return fail(e)
  }
}

/** Cuts the order down to what the store already issued and frees the rest, so it can be invoiced now. */
export async function trimOrderToIssued(orderId: string, reason: string): Promise<SalesResult> {
  try {
    const ctx = await requirePermission("parts_sales.manage")
    if (!UUID.test(orderId)) return { ok: false, error: "Invalid order." }
    const why = String(reason ?? "").trim().slice(0, 300) || "Invoiced issued parts only"
    const db = await createClient()
    const { error } = await db.rpc("sales_order_trim_to_issued", { p_order: orderId, p_reason: why })
    if (error) {
      if (error.message.includes("NOTHING_ISSUED")) return { ok: false, error: "The store has not issued any parts yet." }
      if (error.message.includes("CANNOT_TRIM")) return { ok: false, error: "This order can no longer be changed." }
      throw new Error(error.message)
    }
    await logAction(ctx, "parts_sales.trim_to_issued", "parts_sales_order", orderId, { reason: why })
    refresh(orderId)
    return { ok: true }
  } catch (e) {
    return fail(e)
  }
}

/** Only issued parts can be invoiced, so the invoice always matches what left the store. */
export async function createSalesInvoice(orderId: string): Promise<SalesResult> {
  try {
    const ctx = await requirePermission("parts_sales.manage")
    if (!UUID.test(orderId)) return { ok: false, error: "Invalid order." }
    const svc = createServiceClient()
    const { data: so } = await svc.from("parts_sales_orders").select("*").eq("id", orderId).maybeSingle()
    if (!so) return { ok: false, error: "Order not found." }
    if (so.invoice_id) return { ok: true, id: so.invoice_id }
    if (so.status !== "issued") return { ok: false, error: "The store must issue all parts before you can invoice." }

    const { data: lines } = await svc
      .from("parts_sales_order_items")
      .select("description, quantity, unit_price, line_total, sort_order")
      .eq("order_id", orderId)
      .order("sort_order")

    const { data: num } = await svc.rpc("next_doc_number", { p_type: "invoice", p_prefix: "INV" })
    const today = new Date().toISOString().slice(0, 10)
    const { data: inv, error } = await svc
      .from("invoices")
      .insert({
        invoice_number: num || `INV-${Date.now()}`,
        department: "parts_sales",
        sales_order_id: orderId,
        customer_name: so.customer_name,
        customer_mobile: so.customer_mobile,
        customer_email: so.customer_email,
        customer_trn: so.customer_trn,
        customer_trade_license: so.customer_trade_license,
        status: "unpaid",
        issue_date: today,
        due_date: today,
        parts_total: so.subtotal,
        labour_total: 0,
        discount: so.discount,
        subtotal: round2(Number(so.subtotal) - Number(so.discount)),
        vat_rate: so.vat_rate,
        vat_amount: so.vat_amount,
        total: so.total,
        amount_paid: 0,
        notes: so.notes,
        created_by: ctx.userId,
      })
      .select("id, invoice_number")
      .single()
    if (error || !inv) return { ok: false, error: error?.message ?? "Could not create the invoice." }

    const { data: claimed } = await svc
      .from("parts_sales_orders")
      .update({ invoice_id: inv.id, status: "invoiced", updated_at: new Date().toISOString() })
      .eq("id", orderId)
      .is("invoice_id", null)
      .eq("status", "issued")
      .select("id")
    if (!claimed?.length) {
      await svc.from("invoices").delete().eq("id", inv.id)
      const { data: again } = await svc.from("parts_sales_orders").select("invoice_id").eq("id", orderId).maybeSingle()
      return again?.invoice_id ? { ok: true, id: again.invoice_id } : { ok: false, error: "The order changed. Refresh and try again." }
    }

    await svc.from("invoice_items").insert(
      (lines ?? []).map((l, idx) => ({
        invoice_id: inv.id,
        kind: "part",
        description: l.description,
        quantity: l.quantity,
        unit_price: l.unit_price,
        line_total: l.line_total,
        sort_order: idx,
        billing_type: "normal",
      })),
    )
    await logAction(ctx, "invoice.create", "invoice", inv.id, { invoice_number: inv.invoice_number, total: so.total, sales_order_id: orderId })
    refresh(orderId)
    revalidatePath("/invoices")
    return { ok: true, id: inv.id }
  } catch (e) {
    return fail(e)
  }
}

/** One click at the counter: create the invoice and take the full amount by the order's cash/card choice. */
export async function invoiceAndPay(orderId: string, method: string, reference?: string | null): Promise<SalesResult> {
  try {
    await requirePermission("parts_sales.manage")
    if (!UUID.test(orderId)) return { ok: false, error: "Invalid order." }
    const payMethod = SALE_METHODS.find((m) => m === method)
    if (!payMethod) return { ok: false, error: "Pick cash or card." }
    const created = await createSalesInvoice(orderId)
    if (!created.ok) return created
    const svc = createServiceClient()
    const { data: inv } = await svc.from("invoices").select("total, amount_paid").eq("id", created.id!).maybeSingle()
    const balance = round2(Number(inv?.total ?? 0) - Number(inv?.amount_paid ?? 0))
    if (balance <= 0) return { ok: true, id: created.id }
    const paid = await recordSalesPayment({ orderId, amount: balance, method: payMethod, reference })
    return paid.ok ? { ok: true, id: created.id } : paid
  } catch (e) {
    return fail(e)
  }
}

export async function recordSalesPayment(input: {
  orderId: string
  amount: number
  method: string
  reference?: string | null
}): Promise<SalesResult> {
  try {
    const ctx = await requirePermission("parts_sales.manage")
    if (!UUID.test(input.orderId)) return { ok: false, error: "Invalid order." }
    const method = METHODS.find((m) => m === input.method)
    if (!method) return { ok: false, error: "Pick a payment method." }
    const amount = round2(Number(input.amount))
    if (!Number.isFinite(amount) || amount <= 0) return { ok: false, error: "Enter an amount above 0." }
    const reference = input.reference ? String(input.reference).trim().slice(0, 120) : null

    const svc = createServiceClient()
    const { data: so } = await svc.from("parts_sales_orders").select("invoice_id").eq("id", input.orderId).maybeSingle()
    if (!so?.invoice_id) return { ok: false, error: "Create the invoice first." }
    const { data: inv } = await svc.from("invoices").select("id, total, status").eq("id", so.invoice_id).maybeSingle()
    if (!inv || inv.status === "cancelled") return { ok: false, error: "This invoice is cancelled." }

    const { data: paid } = await svc.from("payments").select("amount").eq("invoice_id", inv.id).eq("direction", "in")
    const already = round2((paid ?? []).reduce((s, p) => s + Number(p.amount), 0))
    const balance = round2(Number(inv.total) - already)
    if (balance <= 0) return { ok: false, error: "This invoice is already fully paid." }
    if (amount > balance) return { ok: false, error: `Amount is more than the balance (AED ${balance.toFixed(2)}).` }

    const { error } = await svc.from("payments").insert({
      direction: "in",
      invoice_id: inv.id,
      amount,
      method,
      reference,
      paid_at: new Date().toISOString().slice(0, 10),
      created_by: ctx.userId,
    })
    if (error) return { ok: false, error: error.message }

    const { data: after } = await svc.from("payments").select("amount").eq("invoice_id", inv.id).eq("direction", "in")
    const totalPaid = round2((after ?? []).reduce((s, p) => s + Number(p.amount), 0))
    await svc
      .from("invoices")
      .update({
        amount_paid: totalPaid,
        status: totalPaid >= Number(inv.total) ? "paid" : "partial",
        updated_at: new Date().toISOString(),
      })
      .eq("id", inv.id)

    await logAction(ctx, "payment.record", "invoice", inv.id, { amount, method, sales_order_id: input.orderId })
    refresh(input.orderId)
    revalidatePath("/invoices")
    return { ok: true }
  } catch (e) {
    return fail(e)
  }
}

/** Customer brings parts back. Good parts go back on the shelf; damaged ones go to damaged stock. */
export async function returnSalesItems(input: {
  orderId: string
  reason: string
  key: string
  lines: { orderItemId: string; qty: number; damaged: boolean }[]
}): Promise<SalesResult> {
  try {
    const ctx = await requirePermission("parts_sales.manage")
    if (!UUID.test(input.orderId) || !UUID.test(input.key)) return { ok: false, error: "Invalid request." }
    const why = String(input.reason ?? "").trim()
    if (why.length < 3 || why.length > 300) return { ok: false, error: "Write a short reason (3–300 characters)." }
    const lines = (input.lines ?? []).filter((l) => Number(l.qty) > 0)
    if (!lines.length) return { ok: false, error: "Enter how many to return on at least one line." }

    const svc = createServiceClient()
    const { data: rows } = await svc
      .from("parts_sales_order_items")
      .select("id, item_id")
      .eq("order_id", input.orderId)
    const byId = new Map((rows ?? []).map((r) => [r.id as string, r.item_id as string]))

    const db = await createClient()
    for (const l of lines) {
      const itemId = byId.get(l.orderItemId)
      const qty = Number(l.qty)
      if (!itemId) return { ok: false, error: "A return line doesn't belong to this order." }
      if (!Number.isInteger(qty) || qty <= 0) return { ok: false, error: "Return quantities must be whole numbers." }
      await stock.returnStock(db, {
        itemId,
        qty,
        direction: "in",
        department: "parts_sales",
        salesOrderItemId: l.orderItemId,
        toDamaged: Boolean(l.damaged),
        reason: why,
        key: `sale-return:${input.key}:${l.orderItemId}`,
      })
    }

    const { data: after } = await svc.from("parts_sales_order_items").select("quantity, returned_qty").eq("order_id", input.orderId)
    if ((after ?? []).every((r) => Number(r.returned_qty) >= Number(r.quantity))) {
      await svc.from("parts_sales_orders").update({ status: "returned", updated_at: new Date().toISOString() }).eq("id", input.orderId)
    }
    await logAction(ctx, "parts_sales.return", "parts_sales_order", input.orderId, { reason: why, lines })
    refresh(input.orderId)
    return { ok: true }
  } catch (e) {
    return fail(e)
  }
}

export type PartOption = { id: string; name: string; sku: string | null; oem: string | null; price: number; available: number }

export async function searchSellableParts(q: string): Promise<PartOption[]> {
  await requirePermission("parts_sales.view")
  const term = String(q ?? "").trim().replace(/[%,()]/g, " ").slice(0, 60)
  if (term.length < 2) return []
  const db = await createClient()
  const like = `%${term}%`
  const { data } = await db
    .from("stock_levels")
    .select("id, name, sku, oem_part_number, sale_price, available")
    .or(`name.ilike.${like},sku.ilike.${like},oem_part_number.ilike.${like},supplier_part_number.ilike.${like},crm_part_id.ilike.${like}`)
    .order("name")
    .limit(20)
  return (data ?? []).map((r) => ({
    id: r.id,
    name: r.name,
    sku: r.sku,
    oem: r.oem_part_number,
    price: Number(r.sale_price) || 0,
    available: Number(r.available) || 0,
  }))
}
