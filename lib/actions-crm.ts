"use server"

import { logCurrent } from "@/lib/rbac/context"
import { findExistingInventoryItem } from "@/lib/inventory-match"

import { createClient, createServiceClient } from "@/lib/supabase/server"
import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { requirePermission, requireAnyPermission, logAction, type SessionContext } from "@/lib/rbac/context"
import { notifyActivity } from "@/lib/activity"
import { issueGatePass } from "@/lib/gate-pass"
import { getInvoiceBlockers } from "@/lib/invoice-readiness"
import { prepareContractClaims, saveContractClaims } from "@/lib/contract-claims"
import type { Permission } from "@/lib/rbac/roles"
import { STOCK_USAGE_TYPES, type StockUsageType } from "@/lib/stock-usage"
import { stock } from "@/lib/stock"

async function requireUser() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect("/auth/login")
  return { supabase, user }
}

async function guard(perm: Permission): Promise<{ supabase: Awaited<ReturnType<typeof createClient>>; ctx: SessionContext; user: { id: string } }> {
  const ctx = await requirePermission(perm)
  const supabase = await createClient()
  return { supabase, ctx, user: { id: ctx.userId } }
}

const num = (v: FormDataEntryValue | null, d = 0) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : d
}
const str = (v: FormDataEntryValue | null) => (v ? String(v) : "") || null

/** Only http(s) links are accepted, so a `javascript:` URL can't reach customers. */
function httpsUrl(v: FormDataEntryValue | null): string | null {
  const raw = str(v)?.trim()
  if (!raw) return null
  try {
    const u = new URL(raw)
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null
  } catch {
    return null
  }
}

/* ============================ Settings ============================ */
export async function saveSettings(formData: FormData) {
  const { supabase } = await guard("settings.manage")
  const patch = {
    company_name: String(formData.get("company_name") || "SHWURX Auto Service Center"),
    legal_name: str(formData.get("legal_name")),
    trade_license: str(formData.get("trade_license")),
    trn: str(formData.get("trn")),
    address: str(formData.get("address")),
    phone: str(formData.get("phone")),
    email: str(formData.get("email")),
    website: str(formData.get("website")),
    logo_url: str(formData.get("logo_url")),
    footer_note: str(formData.get("footer_note")),
    labour_rate_default: num(formData.get("labour_rate_default")),
    quotation_validity_days: num(formData.get("quotation_validity_days"), 14),
    tracking_expire_after_delivery_days: Math.max(0, num(formData.get("tracking_expire_after_delivery_days"), 30)),
    default_markup_pct: Math.max(0, num(formData.get("default_markup_pct"), 35)),
    used_parts_markup_pct: Math.max(0, num(formData.get("used_parts_markup_pct"), 20)),
    pricing_method: String(formData.get("pricing_method") || "markup") === "margin" ? "margin" : "markup",
    vat_rate: Math.max(0, num(formData.get("vat_rate"), 5)),
    parts_release_mode: String(formData.get("parts_release_mode") || "auto") === "advisor" ? "advisor" : "auto",
    bank_account_name: str(formData.get("bank_account_name")),
    bank_name: str(formData.get("bank_name")),
    bank_iban: str(formData.get("bank_iban"))?.replace(/\s+/g, "").toUpperCase() || null,
    bank_account_number: str(formData.get("bank_account_number")),
    bank_swift: str(formData.get("bank_swift"))?.replace(/\s+/g, "").toUpperCase() || null,
    bank_note: str(formData.get("bank_note")),
    default_payment_link_url: httpsUrl(formData.get("default_payment_link_url")),
    default_payment_link_label: str(formData.get("default_payment_link_label")),
    card_payments_enabled: String(formData.get("card_payments_enabled") || "") === "on",
    updated_at: new Date().toISOString(),
  }
  const { error } = await supabase.from("settings").update(patch).eq("id", 1)
  if (error) throw new Error(error.message)
  await logCurrent("settings.update", "settings", null)
  revalidatePath("/settings")
  }

  /* ==================== Website tracking / marketing ==================== */
  // Keep only the digits/letters an ID may legitimately contain, so a pasted
  // full <script> tag or stray characters can't inject markup site-wide.
  function trackingId(value: FormDataEntryValue | null, allowed: RegExp): string | null {
    const raw = str(value)
    if (!raw) return null
    const cleaned = raw.trim().match(allowed)?.[0]
    return cleaned || null
  }

  export async function saveMarketingSettings(formData: FormData) {
  const { supabase } = await guard("marketing.manage")
  const patch = {
  tracking_enabled: String(formData.get("tracking_enabled") || "") === "on",
  // Google verification tokens are long base64-ish strings; keep safe chars only.
  google_site_verification: (() => {
    const raw = str(formData.get("google_site_verification"))
    if (!raw) return null
    return raw.trim().replace(/^<meta[^>]*content=["']?/i, "").replace(/["'][^>]*>?$/i, "").replace(/[^A-Za-z0-9_\-]/g, "") || null
  })(),
  ga4_measurement_id: trackingId(formData.get("ga4_measurement_id"), /G-[A-Z0-9]+/i),
  gtm_container_id: trackingId(formData.get("gtm_container_id"), /GTM-[A-Z0-9]+/i),
  meta_pixel_id: trackingId(formData.get("meta_pixel_id"), /\d{5,}/),
  updated_at: new Date().toISOString(),
  }
  const { error } = await supabase.from("settings").update(patch).eq("id", 1)
  if (error) throw new Error(error.message)
  revalidatePath("/marketing")
  revalidatePath("/", "layout")
  }

  /* ============================ Suppliers ============================ */
export async function saveSupplier(formData: FormData) {
  const { supabase, user } = await guard("parts.manage")
  const id = str(formData.get("id"))
  const payload = {
    name: String(formData.get("name") || ""),
    contact_person: str(formData.get("contact_person")),
    mobile: str(formData.get("mobile")),
    whatsapp: str(formData.get("whatsapp")),
    email: str(formData.get("email")),
    trn: str(formData.get("trn")),
    address: str(formData.get("address")),
    brands: str(formData.get("brands")),
    credit_terms: str(formData.get("credit_terms")),
    opening_balance: num(formData.get("opening_balance")),
    notes: str(formData.get("notes")),
    updated_at: new Date().toISOString(),
  }
  if (id) {
    const { error } = await supabase.from("suppliers").update(payload).eq("id", id)
    if (error) throw new Error(error.message)
  } else {
    const { error } = await supabase.from("suppliers").insert({ ...payload, created_by: user.id })
    if (error) throw new Error(error.message)
  }
  await logCurrent("supplier.save", "supplier", id, { name: payload.name })
  revalidatePath("/suppliers")
}

export async function deleteSupplier(id: string) {
  const { supabase, ctx } = await guard("parts.manage")
  // Soft delete: archive so it can be restored from the Recycle Bin.
  const { error } = await supabase
    .from("suppliers")
    .update({ deleted_at: new Date().toISOString(), deleted_by: ctx.userId })
    .eq("id", id)
  if (error) throw new Error(error.message)
  await logAction(ctx, "supplier_archived", "supplier", id)
  revalidatePath("/suppliers")
}

/* ============================ Inventory ============================ */
export async function saveInventoryItem(formData: FormData) {
  const { supabase } = await guard("parts.manage")
  const id = str(formData.get("id"))
  const payload = {
    sku: str(formData.get("sku")),
    name: String(formData.get("name") || ""),
    // OEM number is entered/edited by staff — never auto-generated, never
    // overwritten by the system. The CRM Part ID is assigned by a DB trigger
    // on insert and is immutable, so it is intentionally not in this payload.
    oem_part_number: str(formData.get("oem_part_number")),
    // Supplier part number is only written when the form actually submitted it
    // (the field is hidden from staff without supplier visibility), so we never
    // clobber an existing value with a null from a restricted editor.
    ...(formData.has("supplier_part_number")
      ? { supplier_part_number: str(formData.get("supplier_part_number")) }
      : {}),
    category: str(formData.get("category")),
    brand: str(formData.get("brand")),
    unit: String(formData.get("unit") || "pcs"),
    cost_price: num(formData.get("cost_price")),
    sale_price: num(formData.get("sale_price")),
    reorder_level: num(formData.get("reorder_level")),
    location: str(formData.get("location")),
    supplier_id: str(formData.get("supplier_id")),
    notes: str(formData.get("notes")),
    updated_at: new Date().toISOString(),
  }
  if (id) {
    // Never overwrite quantity directly here — quantity changes go through movements.
    const { error } = await supabase.from("inventory_items").update(payload).eq("id", id)
    if (error) throw new Error(error.message)
  } else {
    const opening = num(formData.get("quantity"))
    const duplicateId = await findExistingInventoryItem(supabase, {
      name: payload.name,
      numbers: [payload.oem_part_number, payload.sku, formData.get("supplier_part_number") as string | null],
      supplierId: payload.supplier_id,
      })
    if (duplicateId) {
      const { data: dup } = await supabase
        .from("inventory_items")
        .select("name, oem_part_number, sku")
        .eq("id", duplicateId)
        .maybeSingle()
      const ref = dup?.oem_part_number || dup?.sku
      throw new Error(
        `"${dup?.name ?? payload.name}"${ref ? ` (${ref})` : ""} is already in stock. Open it and use Stock in instead of adding it again.`,
      )
    }
    const { data, error } = await supabase
      .from("inventory_items")
      .insert({ ...payload, quantity: 0 })
      .select("id")
      .single()
    if (error) throw new Error(error.message)
    if (opening > 0) {
      await stock.receive(supabase, {
        itemId: data.id,
        qty: opening,
        unitCost: payload.cost_price,
        reference: "Opening stock",
        key: `opening-${data.id}`,
      })
    }
  }
  await logCurrent("inventory.save", "inventory_item", id, { name: payload.name })
  revalidatePath("/inventory")
}

export async function deleteInventoryItem(id: string) {
  const { supabase, ctx } = await guard("parts.manage")
  // Soft delete: archive so it can be restored from the Recycle Bin.
  const { error } = await supabase
    .from("inventory_items")
    .update({ deleted_at: new Date().toISOString(), deleted_by: ctx.userId })
    .eq("id", id)
  if (error) throw new Error(error.message)
  await logAction(ctx, "inventory_item_archived", "inventory_item", id)
  revalidatePath("/inventory")
}

// Record a stock movement and adjust the item quantity atomically-ish.
export async function recordStockMovement(formData: FormData) {
  const { supabase, user } = await guard("parts.manage")
  const itemId = String(formData.get("item_id") || "")
  const kind = String(formData.get("kind") || "in") as "in" | "out" | "adjust"
  const qty = num(formData.get("quantity"))
  if (!itemId || qty <= 0) throw new Error("Item and a positive quantity are required")

  const { data: item, error: readErr } = await supabase
    .from("inventory_items")
    .select("quantity, cost_price")
    .eq("id", itemId)
    .single()
  if (readErr) throw new Error(readErr.message)

  const current = Number(item.quantity) || 0
  let nextQty = current
  if (kind === "in") nextQty = current + qty
  else if (kind === "out") nextQty = Math.max(0, current - qty)
  else nextQty = qty // adjust = set absolute count

  const note = str(formData.get("note"))?.trim() || null
  let usageType: string | null = null
  let jobId: string | null = null
  let reference = str(formData.get("reference"))
  if (kind === "out") {
    if (qty > current) throw new Error(`Only ${current} in stock — cannot take out ${qty}.`)
    usageType = String(formData.get("usage_type") || "")
    if (!STOCK_USAGE_TYPES.includes(usageType as StockUsageType)) throw new Error("Choose what the part was used for.")
    if (!note) throw new Error("Add a comment explaining where the part went.")
    if (usageType === "car") {
      jobId = str(formData.get("job_id"))
      if (!jobId) throw new Error("Choose the car / job card the part was used on.")
      const { data: job } = await supabase
        .from("jobs")
        .select("job_number, deleted_at")
        .eq("id", jobId)
        .maybeSingle()
      if (!job || job.deleted_at) throw new Error("That job card was not found or has been deleted.")
      reference = reference || job.job_number
    }
  }

  if (kind === "in") {
    await stock.receive(supabase, {
      itemId,
      qty,
      unitCost: num(formData.get("unit_cost"), Number(item.cost_price) || 0),
      reference,
      note,
      actor: user.id,
    })
  } else if (kind === "out") {
    await stock.consume(supabase, {
      itemId,
      qty,
      department: jobId ? "workshop" : "store",
      jobId,
      reference,
      usageType,
      note,
      actor: user.id,
    })
  } else {
    await stock.adjust(supabase, { itemId, newQty: nextQty, note, actor: user.id })
  }

  await logCurrent("inventory.stock_movement", "inventory_item", itemId, { kind, quantity: qty })
  revalidatePath("/inventory")
}

/* ============================ Purchase Orders ============================ */
type POLine = { description: string; item_id?: string | null; quantity: number; unit_cost: number }

export async function createPurchaseOrder(payload: {
  supplierId: string | null
  jobId: string | null
  expectedDate: string | null
  vatRate: number
  notes: string
  items: POLine[]
}) {
  const { supabase, user } = await guard("purchase_orders.manage")
  const vatRate = Number.isFinite(payload.vatRate) ? payload.vatRate : 5
  const lines = payload.items.filter((l) => l.description.trim())
  const subtotal = lines.reduce((s, l) => s + (Number(l.quantity) || 0) * (Number(l.unit_cost) || 0), 0)
  const vat = (subtotal * vatRate) / 100
  const total = subtotal + vat

  const { data: poNum } = await supabase.rpc("next_doc_number", { p_type: "po", p_prefix: "PO" })

  const { data: po, error } = await supabase
    .from("purchase_orders")
    .insert({
      po_number: poNum || `PO-${Date.now()}`,
      supplier_id: payload.supplierId,
      job_id: payload.jobId,
      status: "ordered",
      expected_date: payload.expectedDate,
      subtotal,
      vat_amount: vat,
      total,
      notes: payload.notes || null,
      created_by: user.id,
    })
    .select("id")
    .single()
  if (error) throw new Error(error.message)

  if (lines.length) {
    const { error: itemErr } = await supabase.from("purchase_order_items").insert(
      lines.map((l) => ({
        po_id: po.id,
        item_id: l.item_id || null,
        description: l.description,
        quantity: Number(l.quantity) || 0,
        unit_cost: Number(l.unit_cost) || 0,
        line_total: (Number(l.quantity) || 0) * (Number(l.unit_cost) || 0),
      })),
    )
    if (itemErr) throw new Error(itemErr.message)
  }
  await notifyActivity({ title: "Purchase order created", link: `/purchasing/${po.id}` })
  revalidatePath("/purchasing")
  redirect(`/purchasing/${po.id}`)
}

// Mark a PO received: sets status, records supplier invoice, and adds stock for linked items.
export async function receivePurchaseOrder(poId: string, formData: FormData) {
  const { supabase, user } = await guard("purchase_orders.manage")
  const supplierInvoiceNo = str(formData.get("supplier_invoice_no"))

  const { data: po } = await supabase.from("purchase_orders").select("status").eq("id", poId).maybeSingle()
  if (!po) throw new Error("Purchase order not found.")
  if (po.status === "received") throw new Error("This purchase order has already been received.")
  if (po.status === "cancelled") throw new Error("This purchase order is cancelled.")

  const { data: items } = await supabase
    .from("purchase_order_items")
    .select("id, item_id, description, quantity, unit_cost, received_qty")
    .eq("po_id", poId)

  // Permission was checked above; the stock function locks each row and refuses
  // to receive more than was ordered, and the key stops a double click posting twice.
  const db = createServiceClient()
  for (const it of items ?? []) {
    const remaining = (Number(it.quantity) || 0) - (Number(it.received_qty) || 0)
    if (remaining <= 0) continue
    if (!it.item_id) {
      await supabase.from("purchase_order_items").update({ received_qty: it.quantity }).eq("id", it.id)
      continue
    }
    await stock.receive(db, {
      itemId: it.item_id,
      qty: remaining,
      unitCost: Number(it.unit_cost) || 0,
      poItemId: it.id,
      reference: supplierInvoiceNo || "Goods received",
      key: `po-${it.id}-${Number(it.received_qty) || 0}`,
      actor: user.id,
    })
  }
  await supabase
    .from("purchase_orders")
    .update({ status: "received", supplier_invoice_no: supplierInvoiceNo, updated_at: new Date().toISOString() })
    .eq("id", poId)

  await notifyActivity({
    title: "Goods received",
    body: supplierInvoiceNo ? `Supplier invoice ${supplierInvoiceNo}` : undefined,
    link: `/purchasing/${poId}`,
  })
  revalidatePath("/purchasing")
  revalidatePath(`/purchasing/${poId}`)
}

export async function payPurchaseOrder(
  poId: string,
  formData: FormData,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { supabase, user } = await guard("payments.record")
  const amount = num(formData.get("amount"))
  if (amount <= 0) return { ok: false, error: "Amount must be positive" }
  const method = String(formData.get("method") || "bank")
  const receiptPath = str(formData.get("receipt_path"))
  if (receiptPath && !receiptPath.startsWith("payment-receipts/")) {
    return { ok: false, error: "Invalid receipt file" }
  }
  if (["card", "bank", "bank_transfer"].includes(method) && !receiptPath) {
    return {
      ok: false,
      error: method === "card" ? "Upload the card payment receipt as proof." : "Upload the bank transfer receipt as proof.",
    }
  }
  const { error: insertError } = await supabase.from("payments").insert({
    direction: "out",
    po_id: poId,
    amount,
    method,
    receipt_path: receiptPath,
    reference: str(formData.get("reference")),
    note: str(formData.get("note")),
    created_by: user.id,
  })
  if (insertError) return { ok: false, error: insertError.message }
  // Recompute from the payment rows instead of adding to a stale total, so
  // concurrent payments can't overwrite each other.
  const { data: poPayments } = await supabase.from("payments").select("amount").eq("po_id", poId)
  const paidTotal = (poPayments ?? []).reduce((t, p) => t + (Number(p.amount) || 0), 0)
  await supabase.from("purchase_orders").update({ amount_paid: paidTotal }).eq("id", poId)
  await notifyActivity({ title: "Supplier payment recorded", body: `AED ${amount}`, link: `/purchasing/${poId}` })
  revalidatePath(`/purchasing/${poId}`)
  revalidatePath("/purchasing")
  return { ok: true }
}

/* ============================ Invoices ============================ */
type InvLine = {
  kind: "part" | "labour" | "fee"
  description: string
  quantity: number
  unit_price: number
  billing_type?: "normal" | "satisfaction" | "warranty" | "contract"
  free_reason?: string | null
  warranty_value?: number | null
  warranty_unit?: "days" | "months" | null
  contract_id?: string | null
}

function readBilling(raw: InvLine): NonNullable<InvLine["billing_type"]> {
  return raw.billing_type === "satisfaction" || raw.billing_type === "warranty" || raw.billing_type === "contract" ? raw.billing_type : "normal"
}

const chargeable = (i: InvLine) => !i.billing_type || i.billing_type === "normal"

const MAX_LINE_QTY = 10_000
const MAX_UNIT_PRICE = 1_000_000

/** Rejects client-supplied numbers that would corrupt totals (negative, NaN, absurdly large). */
function checkInvoiceLine(raw: InvLine): { error: string } | { kind: InvLine["kind"]; quantity: number; unit_price: number } {
  const label = `"${raw.description.trim().slice(0, 60)}"`
  const kind = raw.kind === "part" || raw.kind === "labour" || raw.kind === "fee" ? raw.kind : null
  if (!kind) return { error: `Invalid line type for ${label}.` }
  const quantity = Number(raw.quantity)
  if (!Number.isFinite(quantity) || quantity <= 0 || quantity > MAX_LINE_QTY) {
    return { error: `Quantity for ${label} must be more than 0 and at most ${MAX_LINE_QTY}.` }
  }
  const unitPrice = Number(raw.unit_price)
  if (!Number.isFinite(unitPrice) || unitPrice < 0 || unitPrice > MAX_UNIT_PRICE) {
    return { error: `Price for ${label} must be between 0 and ${MAX_UNIT_PRICE}.` }
  }
  return { kind, quantity, unit_price: Math.round(unitPrice * 100) / 100 }
}

function checkInvoiceTotals(lines: InvLine[], rawDiscount: unknown, rawVat: unknown): { error: string } | { discount: number; vatRate: number } {
  const vatRate = rawVat === undefined || rawVat === null || rawVat === "" ? 5 : Number(rawVat)
  if (!Number.isFinite(vatRate) || vatRate < 0 || vatRate > 100) return { error: "VAT rate must be between 0 and 100." }
  const discount = Number(rawDiscount) || 0
  if (!Number.isFinite(discount) || discount < 0) return { error: "Discount can't be negative." }
  const gross = lines.filter(chargeable).reduce((s, i) => s + i.quantity * i.unit_price, 0)
  if (discount > gross + 0.001) return { error: "Discount can't be more than the invoice amount." }
  return { discount: Math.round(discount * 100) / 100, vatRate }
}

function computeInvoice(items: InvLine[], discount: number, vatRate: number) {
  const billed = items.filter(chargeable)
  const partsTotal = billed.filter((i) => i.kind === "part").reduce((s, i) => s + i.quantity * i.unit_price, 0)
  const labourTotal = billed
    .filter((i) => i.kind !== "part")
    .reduce((s, i) => s + i.quantity * i.unit_price, 0)
  const gross = partsTotal + labourTotal
  const subtotal = Math.max(0, gross - discount)
  const vat = (subtotal * vatRate) / 100
  const total = subtotal + vat
  return { partsTotal, labourTotal, subtotal, vat, total }
}

export async function createInvoice(payload: {
  jobId: string | null
  customerName: string
  customerMobile: string
  customerTrn: string
  vehicleDesc: string
  plate: string
  dueDate: string | null
  discount: number
  vatRate: number
  notes: string
  items: InvLine[]
  overrideReason?: string
}): Promise<{
  error: string
  existingInvoiceId?: string
  existingInvoiceNumber?: string
  blockers?: string[]
  canOverride?: boolean
} | void> {
  const { supabase, user, ctx } = await guard("invoices.create")
  const canOverride = ctx.role === "owner" || ctx.role === "general_manager"
  const overrideReason = (payload.overrideReason ?? "").trim()
  let overriddenBlockers: string[] = []

  // Prevent duplicate invoices for the same job. A job should have at most one
  // live invoice; billing it twice (e.g. a double-click or reopening "New
  // Invoice" from the job) creates a phantom outstanding balance. Cancelled
  // invoices are ignored so a job can be re-invoiced after voiding one.
  // Returned (not thrown) because production masks thrown server-action
  // messages and the page would crash instead of explaining the problem.
  if (payload.jobId) {
    const { data: job } = await supabase
      .from("jobs")
      .select("master_technician_id")
      .eq("id", payload.jobId)
      .maybeSingle()
    if (!job) return { error: "Job not found or not accessible." }
    const blockers = await getInvoiceBlockers(payload.jobId)
    if (blockers.length) {
      if (!overrideReason) {
        return { error: "Cannot create the invoice yet:", blockers, canOverride }
      }
      if (!canOverride) {
        return { error: "Only the General Manager can override these checks.", blockers, canOverride }
      }
      if (overrideReason.length < 10) {
        return { error: "Write a clear override reason (at least 10 characters).", blockers, canOverride }
      }
      overriddenBlockers = blockers
    }

    const { data: existing } = await supabase
      .from("invoices")
      .select("id, invoice_number")
      .eq("job_id", payload.jobId)
      .neq("status", "cancelled")
      .limit(1)
      .maybeSingle()
    if (existing) {
      return {
        error: `This job already has invoice ${existing.invoice_number}. Open that invoice instead, or cancel it first if you need to re-bill.`,
        existingInvoiceId: existing.id,
        existingInvoiceNumber: existing.invoice_number,
      }
    }
  }

  const lines: InvLine[] = []
  for (const raw of (Array.isArray(payload.items) ? payload.items : []).filter((l) => String(l?.description ?? "").trim())) {
    const checked = checkInvoiceLine(raw)
    if ("error" in checked) return { error: checked.error }
    const billing = readBilling(raw)
    const reason = (raw.free_reason ?? "").trim()
    if (billing !== "normal" && billing !== "contract" && !reason) {
      return { error: `Add a reason for the free item "${raw.description.trim()}".` }
    }
    const wValue = Math.floor(Number(raw.warranty_value) || 0)
    const wUnit = raw.warranty_unit === "days" || raw.warranty_unit === "months" ? raw.warranty_unit : null
    if (wUnit && wValue <= 0) {
      return { error: `Enter how many ${wUnit} of warranty for "${raw.description.trim()}".` }
    }
    lines.push({
      ...raw,
      ...checked,
      billing_type: billing,
      free_reason: billing === "normal" ? null : reason.slice(0, 300),
      contract_id: billing === "contract" ? raw.contract_id ?? null : null,
      warranty_value: wUnit ? wValue : null,
      warranty_unit: wUnit,
    })
  }
  const totals = checkInvoiceTotals(lines, payload.discount, payload.vatRate)
  if ("error" in totals) return { error: totals.error }
  const { discount, vatRate } = totals
  const t = computeInvoice(lines, discount, vatRate)
  const prepared = await prepareContractClaims(supabase, lines, payload.jobId, null)
  if ("error" in prepared) return { error: prepared.error }

  let dueDate = payload.dueDate || null
  if (!dueDate && payload.jobId) {
    const { data: jobCustomer } = await supabase.from("jobs").select("customer_id").eq("id", payload.jobId).maybeSingle()
    if (jobCustomer?.customer_id) {
      const { data: terms } = await createServiceClient()
        .from("customers")
        .select("payment_terms_days")
        .eq("id", jobCustomer.customer_id)
        .maybeSingle()
      const days = Number(terms?.payment_terms_days ?? 0)
      if (Number.isInteger(days) && days > 0 && days <= 365) {
        dueDate = new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)
      }
    }
  }

  const { data: invNum } = await supabase.rpc("next_doc_number", { p_type: "invoice", p_prefix: "INV" })

  const { data: inv, error } = await supabase
    .from("invoices")
    .insert({
      invoice_number: invNum || `INV-${Date.now()}`,
      job_id: payload.jobId,
      customer_name: payload.customerName || null,
      customer_mobile: payload.customerMobile || null,
      customer_trn: payload.customerTrn || null,
      vehicle_desc: payload.vehicleDesc || null,
      plate: payload.plate || null,
      status: "unpaid",
      due_date: dueDate,
      parts_total: t.partsTotal,
      labour_total: t.labourTotal,
      discount,
      subtotal: t.subtotal,
      vat_rate: vatRate,
      vat_amount: t.vat,
      total: t.total,
      notes: payload.notes || null,
      created_by: user.id,
    })
    .select("id")
    .single()
  if (error?.message?.includes("JOB_ALREADY_INVOICED")) {
    return { error: "This job already has an invoice. Open that invoice instead, or cancel it first if you need to re-bill." }
  }
  if (error || !inv) return { error: error?.message ?? "Could not create the invoice. Please try again." }

  if (lines.length) {
    await supabase.from("invoice_items").insert(
      lines.map((l, idx) => ({
        invoice_id: inv.id,
        kind: l.kind,
        description: l.description,
        quantity: l.quantity,
        unit_price: l.unit_price,
        line_total: chargeable(l) ? l.quantity * l.unit_price : 0,
        sort_order: idx,
        billing_type: l.billing_type ?? "normal",
        free_reason: l.free_reason ?? null,
        warranty_value: l.warranty_value ?? null,
        warranty_unit: l.warranty_unit ?? null,
        contract_id: l.contract_id ?? null,
      })),
    )
  }
  await saveContractClaims(supabase, prepared.claims, inv.id, payload.jobId, user.id)
  if (payload.jobId) await applyJobDeposits(supabase, payload.jobId, inv.id, t.total)
  await logAction(ctx, "invoice.create", "invoice", inv.id, { invoice_number: invNum, total: t.total })
  if (overriddenBlockers.length) {
    await logAction(ctx, "invoice.readiness_override", "invoice", inv.id, {
      invoice_number: invNum,
      job_id: payload.jobId,
      reason: overrideReason.slice(0, 1000),
      skipped_checks: overriddenBlockers,
    })
  }
  revalidatePath("/invoices")
  redirect(`/invoices/${inv.id}`)
}

/** Owner-only: rewrite an invoice's lines and totals in place, keeping its number and payments. */
export async function updateInvoice(
  invoiceId: string,
  payload: {
    customerName: string
    customerMobile: string
    customerTrn: string
    vehicleDesc: string
    plate: string
    dueDate: string | null
    discount: number
    vatRate: number
    notes: string
    items: InvLine[]
  },
): Promise<{ error: string } | void> {
  const { supabase, ctx } = await guard("invoices.edit")
  if (ctx.role !== "owner") return { error: "Only the owner can edit an invoice." }

  const { data: current } = await supabase
    .from("invoices")
    .select("id, invoice_number, status, amount_paid, job_id")
    .eq("id", invoiceId)
    .maybeSingle()
  if (!current) return { error: "Invoice not found." }
  if (current.status === "cancelled") return { error: "A cancelled invoice can't be edited." }

  const lines: InvLine[] = []
  for (const raw of (Array.isArray(payload.items) ? payload.items : []).filter((l) => String(l?.description ?? "").trim())) {
    const checked = checkInvoiceLine(raw)
    if ("error" in checked) return { error: checked.error }
    const billing = readBilling(raw)
    const reason = (raw.free_reason ?? "").trim()
    if (billing !== "normal" && billing !== "contract" && !reason) return { error: `Add a reason for the free item "${raw.description.trim()}".` }
    const wValue = Math.floor(Number(raw.warranty_value) || 0)
    const wUnit = raw.warranty_unit === "days" || raw.warranty_unit === "months" ? raw.warranty_unit : null
    if (wUnit && wValue <= 0) return { error: `Enter how many ${wUnit} of warranty for "${raw.description.trim()}".` }
    lines.push({
      ...raw,
      ...checked,
      billing_type: billing,
      free_reason: billing === "normal" ? null : reason.slice(0, 300),
      contract_id: billing === "contract" ? raw.contract_id ?? null : null,
      warranty_value: wUnit ? wValue : null,
      warranty_unit: wUnit,
    })
  }
  if (!lines.length) return { error: "Add at least one line item." }

  const totals = checkInvoiceTotals(lines, payload.discount, payload.vatRate)
  if ("error" in totals) return { error: totals.error }
  const { discount, vatRate } = totals
  const t = computeInvoice(lines, discount, vatRate)
  const prepared = await prepareContractClaims(supabase, lines, current.job_id ?? null, invoiceId)
  if ("error" in prepared) return { error: prepared.error }
  const paid = Number(current.amount_paid) || 0
  if (paid > t.total + 0.01) {
    return { error: `The customer already paid ${paid.toFixed(2)}, which is more than the new total. Refund first or keep the total higher.` }
  }
  const status = paid >= t.total - 0.01 && t.total > 0 ? "paid" : paid > 0 ? "partial" : "unpaid"

  const { error } = await supabase
    .from("invoices")
    .update({
      customer_name: payload.customerName || null,
      customer_mobile: payload.customerMobile || null,
      customer_trn: payload.customerTrn || null,
      vehicle_desc: payload.vehicleDesc || null,
      plate: payload.plate || null,
      due_date: payload.dueDate,
      parts_total: t.partsTotal,
      labour_total: t.labourTotal,
      discount,
      subtotal: t.subtotal,
      vat_rate: vatRate,
      vat_amount: t.vat,
      total: t.total,
      notes: payload.notes || null,
      status,
      updated_at: new Date().toISOString(),
    })
    .eq("id", invoiceId)
  if (error) return { error: error.message }

  const { error: delErr } = await supabase.from("invoice_items").delete().eq("invoice_id", invoiceId)
  if (delErr) return { error: delErr.message }
  const { error: insErr } = await supabase.from("invoice_items").insert(
    lines.map((l, idx) => ({
      invoice_id: invoiceId,
      kind: l.kind,
      description: l.description,
      quantity: l.quantity,
      unit_price: l.unit_price,
      line_total: chargeable(l) ? l.quantity * l.unit_price : 0,
      sort_order: idx,
      billing_type: l.billing_type ?? "normal",
      free_reason: l.free_reason ?? null,
      warranty_value: l.warranty_value ?? null,
      warranty_unit: l.warranty_unit ?? null,
      contract_id: l.contract_id ?? null,
    })),
  )
  if (insErr) return { error: insErr.message }
  await saveContractClaims(supabase, prepared.claims, invoiceId, current.job_id ?? null, ctx.userId ?? null)

  await logAction(ctx, "invoice.update", "invoice", invoiceId, { invoice_number: current.invoice_number, total: t.total })
  await notifyActivity({ title: `Invoice ${current.invoice_number} edited`, link: `/invoices/${invoiceId}` })
  revalidatePath(`/invoices/${invoiceId}`)
  revalidatePath("/invoices")
  redirect(`/invoices/${invoiceId}`)
}

export async function recordInvoicePayment(invoiceId: string, formData: FormData) {
  const { supabase, user, ctx } = await guard("payments.record")
  const amount = num(formData.get("amount"))
  if (amount <= 0) throw new Error("Amount must be positive")

  await supabase.from("payments").insert({
    direction: "in",
    invoice_id: invoiceId,
    amount,
    method: String(formData.get("method") || "cash"),
    reference: str(formData.get("reference")),
    note: str(formData.get("note")),
    created_by: user.id,
  })

  const { data: inv } = await supabase
    .from("invoices")
    .select("amount_paid, total, job_id")
    .eq("id", invoiceId)
    .single()
  const paid = (Number(inv?.amount_paid) || 0) + amount
  const total = Number(inv?.total) || 0
  const status = paid >= total - 0.01 ? "paid" : paid > 0 ? "partial" : "unpaid"
  const nowIso = new Date().toISOString()
  await supabase.from("invoices").update({ amount_paid: paid, status, updated_at: nowIso }).eq("id", invoiceId)

  // When the invoice is fully paid, stamp the linked job as paid so the Car
  // Flow / dashboard boards reflect it and it moves into History.
  if (status === "paid" && inv?.job_id) {
    await supabase
      .from("jobs")
      .update({
        paid_at: nowIso,
        paid_amount: paid,
        payment_method: String(formData.get("method") || "cash"),
        updated_at: nowIso,
      })
      .eq("id", inv.job_id)
      .is("paid_at", null)
    await issueGatePass(inv.job_id, { amount: paid, method: String(formData.get("method") || "cash"), issuedBy: user.id })
    revalidatePath("/crm")
    revalidatePath("/flow")
    revalidatePath("/history")
    revalidatePath(`/jobs/${inv.job_id}`)
  }

  await logAction(ctx, "payment.record", "invoice", invoiceId, { amount })
  revalidatePath(`/invoices/${invoiceId}`)
  revalidatePath("/invoices")
}

/**
 * Attach (or replace) the receipt on a customer payment that was already
 * recorded, e.g. uploading the card slip after the invoice is marked paid.
 */
export async function attachInvoicePaymentReceipt(
  invoiceId: string,
  paymentId: string,
  receiptPath: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { ctx } = await guard("payments.record")
  if (!receiptPath || !receiptPath.startsWith("payment-receipts/")) {
    return { ok: false, error: "Invalid receipt file" }
  }
  // Service client: guard() verified payments.record, and some roles that can
  // record payments cannot update payment rows under RLS.
  const db = createServiceClient()
  const { data: payment } = await db
    .from("payments")
    .select("id, invoice_id, direction")
    .eq("id", paymentId)
    .maybeSingle()
  if (!payment || payment.invoice_id !== invoiceId || payment.direction !== "in") {
    return { ok: false, error: "Payment not found on this invoice" }
  }
  const { error } = await db.from("payments").update({ receipt_path: receiptPath }).eq("id", paymentId)
  if (error) return { ok: false, error: error.message }

  await logAction(ctx, "payment.receipt_upload", "invoice", invoiceId, { payment_id: paymentId })
  revalidatePath(`/invoices/${invoiceId}`)
  return { ok: true }
}

const DEPOSIT_METHODS = new Set(["cash", "card", "bank", "cheque", "other"])

/**
 * Take a customer deposit on a job card / quotation before an invoice exists.
 * Service advisors (quotations.edit) may take deposits as well as finance roles.
 * Unapplied deposits are moved onto the job's invoice when it is created.
 */
export async function recordJobDeposit(
  jobId: string,
  formData: FormData,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const ctx = await requireAnyPermission(["payments.record", "quotations.edit"])
  const supabase = await createClient()
  const amount = Math.round(num(formData.get("amount")) * 100) / 100
  if (!(amount > 0)) return { ok: false, error: "Enter a deposit amount greater than zero." }
  if (amount > 1_000_000) return { ok: false, error: "Deposit amount is too large." }
  const methodRaw = String(formData.get("method") || "cash")
  const method = DEPOSIT_METHODS.has(methodRaw) ? methodRaw : "cash"

  const { data: job } = await supabase.from("jobs").select("id, job_number").eq("id", jobId).maybeSingle()
  if (!job) return { ok: false, error: "Job not found." }
  const { data: quotation } = await supabase
    .from("quotations")
    .select("id")
    .eq("job_id", jobId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle()
  const { data: invoice } = await supabase
    .from("invoices")
    .select("id")
    .eq("job_id", jobId)
    .neq("status", "cancelled")
    .limit(1)
    .maybeSingle()
  if (invoice) {
    return { ok: false, error: "This job already has an invoice. Record the payment on the invoice instead." }
  }

  const { error } = await supabase.from("payments").insert({
    direction: "in",
    job_id: jobId,
    quotation_id: quotation?.id ?? null,
    is_deposit: true,
    amount,
    method,
    reference: str(formData.get("reference"))?.slice(0, 200) ?? null,
    note: str(formData.get("note"))?.slice(0, 500) ?? null,
    created_by: ctx.userId,
  })
  if (error) return { ok: false, error: error.message }

  await logAction(ctx, "payment.deposit", "job", jobId, { amount, method })
  await notifyActivity({ title: `Deposit ${amount.toFixed(2)} AED taken on ${job.job_number}`, link: `/jobs/${jobId}` })
  revalidatePath(`/jobs/${jobId}`)
  return { ok: true }
}

/** Moves a job's unapplied deposits onto its new invoice and updates the paid amount. */
async function applyJobDeposits(
  supabase: Awaited<ReturnType<typeof createClient>>,
  jobId: string,
  invoiceId: string,
  total: number,
) {
  const { data: deposits } = await supabase
    .from("payments")
    .select("id, amount")
    .eq("job_id", jobId)
    .eq("is_deposit", true)
    .is("invoice_id", null)
  if (!deposits?.length) return
  const paid = deposits.reduce((s, d) => s + (Number(d.amount) || 0), 0)
  await supabase.from("payments").update({ invoice_id: invoiceId }).in("id", deposits.map((d) => d.id))
  const status = paid >= total - 0.01 ? "paid" : paid > 0 ? "partial" : "unpaid"
  await supabase.from("invoices").update({ amount_paid: paid, status }).eq("id", invoiceId)
}

export async function cancelInvoice(invoiceId: string) {
  const { supabase, ctx } = await guard("invoices.edit")
  if (ctx.role !== "owner") throw new Error("Only the owner can cancel an invoice.")
  const { data: inv } = await supabase
    .from("invoices")
    .update({ status: "cancelled", updated_at: new Date().toISOString() })
    .eq("id", invoiceId)
    .select("invoice_number, job_id")
    .maybeSingle()
  await supabase.from("contract_claims").delete().eq("invoice_id", invoiceId)
  const { data: freedOrders } = await createServiceClient()
    .from("parts_sales_orders")
    .update({ invoice_id: null, status: "issued", updated_at: new Date().toISOString() })
    .eq("invoice_id", invoiceId)
    .eq("status", "invoiced")
    .select("id")
  for (const o of freedOrders ?? []) revalidatePath(`/parts-sales/${o.id}`)
  await logAction(ctx, "invoice.cancel", "invoice", invoiceId, { invoice_number: inv?.invoice_number })
  await notifyActivity({ title: `Invoice ${inv?.invoice_number ?? ""} cancelled`.trim(), link: `/invoices/${invoiceId}` })
  revalidatePath(`/invoices/${invoiceId}`)
  revalidatePath("/invoices")
  if (inv?.job_id) revalidatePath(`/jobs/${inv.job_id}`)
}

/* ===================== Manual online payment link ===================== */

function normalizePaymentUrl(raw: string | null): string | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  // Require an explicit, safe scheme so we never render a javascript:/data: link.
  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    throw new Error("Enter a valid payment link starting with https://")
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("Payment link must be an http(s) URL")
  }
  return url.toString()
}

/** Set (or update) the manual PAY NOW link shown to the customer for an invoice. */
export async function setInvoicePaymentLink(invoiceId: string, formData: FormData) {
  const { supabase, ctx } = await guard("payments.record")
  const url = normalizePaymentUrl(str(formData.get("payment_link_url")))
  const label = str(formData.get("payment_link_label"))
  const enabled = formData.get("payment_link_enabled") === "on" && !!url
  const { error } = await supabase
    .from("invoices")
    .update({ payment_link_url: url, payment_link_label: label, payment_link_enabled: enabled, updated_at: new Date().toISOString() })
    .eq("id", invoiceId)
  if (error) throw new Error(error.message)
  await logAction(ctx, "invoice.payment_link.set", "invoice", invoiceId, { enabled })
  revalidatePath(`/invoices/${invoiceId}`)
  revalidatePath("/invoices")
}

/** Set (or update) the manual PAY NOW / deposit link shown to the customer for a quotation. */
export async function setQuotationPaymentLink(quotationId: string, formData: FormData) {
  const { supabase, ctx } = await guard("payments.record")
  const url = normalizePaymentUrl(str(formData.get("payment_link_url")))
  const label = str(formData.get("payment_link_label"))
  const enabled = formData.get("payment_link_enabled") === "on" && !!url
  const { error } = await supabase
    .from("quotations")
    .update({ payment_link_url: url, payment_link_label: label, payment_link_enabled: enabled, updated_at: new Date().toISOString() })
    .eq("id", quotationId)
  if (error) throw new Error(error.message)
  await logAction(ctx, "quotation.payment_link.set", "quotation", quotationId, { enabled })
  revalidatePath(`/quotations/${quotationId}`)
  revalidatePath("/quotations")
}
