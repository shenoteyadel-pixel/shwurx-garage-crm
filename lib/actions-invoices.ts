"use server"

import { bestPartMatch, partDocLink } from "@/lib/part-match"
import { findExistingInventoryItem } from "@/lib/inventory-match"
import { receiveQuotedPartsForInvoice } from "@/lib/parts-receive"
import { notifyJobAdvisor, notifyJobTechnicians } from "@/lib/job-notify"
import { logCurrent } from "@/lib/rbac/context"

import { createClient, createServiceClient } from "@/lib/supabase/server"
import { findDuplicateGroups } from "@/lib/invoice-duplicates"
import { get, del } from "@vercel/blob"
import { revalidatePath } from "next/cache"
import { requireAnyPermission, logAction, ForbiddenError, type SessionContext } from "@/lib/rbac/context"
import type { Permission } from "@/lib/rbac/roles"
import { getSettings } from "@/lib/settings"
import { notifyActivity } from "@/lib/activity"
import { extractInvoice, ocrFailureMessage } from "@/lib/invoice-ocr"
import { suggestSalePrice } from "@/lib/pricing"
import { isInvoiceLinked } from "@/lib/quote-duplicates"
import { linkInvoiceToOpenQuote, getJobApprovals, samePart } from "@/lib/quote-invoice"
import { settleOpenQuotes } from "@/lib/quote-settle"
import { reconcileJobParts } from "@/lib/job-parts-reconcile"
import { reconcilePartsRequests } from "@/lib/parts-requests-reconcile"
import { readConditionFromForm } from "@/lib/part-condition"

// Both purchasing managers and parts staff capture and receive supplier
// invoices, matching the nav, layout and dashboard buttons.
const INVOICE_PERMS: Permission[] = ["purchase_orders.manage", "parts.view"]

/**
 * Result contract for mutating invoice actions. We deliberately RETURN errors
 * instead of throwing: a thrown Server Action error is redacted by Next.js in
 * production into the opaque "Minified React error #441", which hides the real
 * cause from staff. Returning a plain object is always serializable and lets
 * the UI show the actual message.
 */
export type InvoiceActionResult = { ok: true } | { ok: false; error: string }

/** What a confirm actually wrote — shown to the user as a receipt. */
export type ConfirmSummary = {
  supplierId: string
  supplierName: string
  supplierCreated: boolean
  parts: {
    inventoryItemId: string
    name: string
    quantity: number
    created: boolean
    jobId: string | null
    crmPartId: string | null
    oemNumber: string | null
    salePrice: number
  }[]
}

export type ConfirmResult = { ok: true; summary: ConfirmSummary } | { ok: false; error: string }

/** Turn any caught value into a human-readable message (never leaks #441). */
function toActionError(e: unknown, fallback: string): { ok: false; error: string } {
  const msg =
    e instanceof ForbiddenError
      ? "You do not have permission to do this."
      : e instanceof Error && e.message
        ? e.message
        : fallback
  console.error(`[v0] invoice action failed: ${msg}`)
  return { ok: false, error: msg }
}

async function guard(): Promise<{
  supabase: Awaited<ReturnType<typeof createClient>>
  ctx: SessionContext
  userId: string
}> {
  const ctx = await requireAnyPermission(INVOICE_PERMS)
  const supabase = await createClient()
  return { supabase, ctx, userId: ctx.userId }
}

const n = (v: unknown, d = 0) => {
  const x = Number(v)
  return Number.isFinite(x) ? x : d
}
const s = (v: FormDataEntryValue | null) => (v ? String(v) : "") || null
const uuidOrNull = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null)

/** Normalize a part number for matching: case- and separator-insensitive. */
const normPartNumber = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, "")

/**
 * Build an OEM-number -> inventory-item-id index for auto-matching. An OEM
 * number that maps to more than one part is treated as ambiguous and dropped,
 * so it falls back to manual review rather than linking to the wrong part.
 */
async function buildOemIndex(
  supabase: Awaited<ReturnType<typeof createClient>>,
): Promise<Map<string, string>> {
  const { data } = await supabase
    .from("inventory_items")
    .select("id, oem_part_number")
    .is("deleted_at", null)
    .not("oem_part_number", "is", null)
  const map = new Map<string, string>()
  const ambiguous = new Set<string>()
  for (const it of data ?? []) {
    const key = normPartNumber(String(it.oem_part_number ?? ""))
    if (!key) continue
    if (map.has(key)) {
      ambiguous.add(key)
      continue
    }
    map.set(key, it.id as string)
  }
  for (const k of ambiguous) map.delete(k)
  return map
}

type OpenPartsRequest = {
  id: string
  job_id: string
  part_name: string
  job_number: string | null
  vehicle: string | null
}

/**
 * Load open parts requests (awaiting supply) with their job/vehicle, so a
 * scanned line can be auto-suggested against the job that already asked for it.
 */
async function loadOpenPartsRequests(
  supabase: Awaited<ReturnType<typeof createClient>>,
): Promise<OpenPartsRequest[]> {
  const { data } = await supabase
    .from("parts_requests")
    .select("id, job_id, part_name, status, jobs(job_number, vehicle_make, vehicle_model, plate_number)")
    .is("deleted_at", null)
    .neq("status", "received")
  return (data ?? []).map((r) => {
    const job = (Array.isArray(r.jobs) ? r.jobs[0] : r.jobs) as
      | { job_number?: string; vehicle_make?: string; vehicle_model?: string; plate_number?: string }
      | null
    return {
      id: r.id as string,
      job_id: r.job_id as string,
      part_name: String(r.part_name ?? ""),
      job_number: job?.job_number ?? null,
      vehicle: [job?.vehicle_make, job?.vehicle_model].filter(Boolean).join(" ") || job?.plate_number || null,
    }
  })
}

/** Loose word-overlap match between a scanned line and a requested part name. */
function suggestPartsRequest(
  description: string,
  oem: string | null,
  requests: OpenPartsRequest[],
): OpenPartsRequest | null {
  const hay = normPartNumber(description + " " + (oem ?? ""))
  for (const r of requests) {
    const key = normPartNumber(r.part_name)
    if (key.length >= 4 && (hay.includes(key) || key.includes(normPartNumber(description)))) return r
  }
  return null
}

type DuplicateInvoice = { id: string; label: string; status: string }

const normName = (v: string | null | undefined) => (v ?? "").toLowerCase().replace(/[^a-z0-9]/g, "")

/**
 * Find an existing (non-deleted) supplier invoice that is the same document:
 * an identical file, or the same invoice number from the same supplier (or
 * with the same total when the supplier is unknown on either side).
 */
async function findDuplicateInvoice(
  supabase: Awaited<ReturnType<typeof createClient>>,
  opts: {
    excludeId?: string
    fileHash?: string | null
    invoiceNumber?: string | null
    supplierId?: string | null
    supplierName?: string | null
    total?: number | null
    onlyConfirmed?: boolean
  },
): Promise<DuplicateInvoice | null> {
  const toDup = (r: { id: string; doc_number: string | null; invoice_number: string | null; status: string }) => ({
    id: r.id,
    label: r.doc_number || r.invoice_number || "an earlier upload",
    status: r.status,
  })

  if (opts.fileHash) {
    let q = supabase
      .from("supplier_invoices")
      .select("id, doc_number, invoice_number, status")
      .is("deleted_at", null)
      .eq("file_hash", opts.fileHash)
      .limit(1)
    if (opts.excludeId) q = q.neq("id", opts.excludeId)
    const { data } = await q
    if (data?.[0]) return toDup(data[0])
  }

  const num = normPartNumber(opts.invoiceNumber ?? "")
  if (!num) return null

  let q = supabase
    .from("supplier_invoices")
    .select("id, doc_number, invoice_number, status, supplier_id, supplier_name_raw, total")
    .is("deleted_at", null)
    .not("invoice_number", "is", null)
  if (opts.excludeId) q = q.neq("id", opts.excludeId)
  if (opts.onlyConfirmed) q = q.neq("status", "draft")
  const { data } = await q
  const supName = normName(opts.supplierName)
  const match = (data ?? []).find((r) => {
    if (normPartNumber(String(r.invoice_number ?? "")) !== num) return false
    if (opts.supplierId && r.supplier_id) return r.supplier_id === opts.supplierId
    if (supName && r.supplier_name_raw && normName(r.supplier_name_raw as string) === supName) return true
    const t = Number(opts.total ?? 0)
    return t > 0 && Math.abs(Number(r.total ?? 0) - t) < 0.01
  })
  return match ? toDup(match as never) : null
}

function duplicateMessage(d: DuplicateInvoice): string {
  return `This invoice was already uploaded as ${d.label} (${d.status}). Open the existing one instead of uploading it again.`
}

async function reportBlockedDuplicate(ctx: SessionContext, dup: DuplicateInvoice, invoiceNumber?: string | null) {
  try {
    await logAction(ctx, "supplier_invoice_duplicate_blocked", "supplier_invoice", dup.id, {
      invoice_number: invoiceNumber ?? null,
      existing: dup.label,
    })
  } catch (e) {
    console.error("reportBlockedDuplicate failed", e)
  }
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes as unknown as ArrayBuffer)
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("")
}

/* ============================================================
   1. Upload + OCR -> create a DRAFT supplier invoice
   ============================================================ */
export type ExtractResult = { ok: true; id: string } | { ok: false; error: string; duplicateId?: string }

export type UploadedInvoiceInput = {
  pathname: string
  contentType?: string | null
  fileName?: string | null
  docType?: "invoice" | "quote"
}

export async function extractAndCreateInvoice(input: UploadedInvoiceInput): Promise<ExtractResult> {
  // A server action that THROWS is surfaced to the browser as an opaque
  // "Minified React error #441" with no detail. Catch everything here and
  // return a readable message so the upload UI can show the real reason
  // instead of a cryptic React error.
  try {
    return await runExtractAndCreateInvoice(input)
  } catch (e) {
    console.error("[v0] extractAndCreateInvoice failed:", e)
    const message =
      e instanceof ForbiddenError
        ? e.message
        : e instanceof Error && e.message
          ? e.message
          : "Something went wrong while saving the invoice. Please try again."
    return { ok: false, error: message }
  }
}

type Extracted = Awaited<ReturnType<typeof extractInvoice>>
type ExtractedLineItem = Extracted["line_items"][number]
type InvoiceSettings = Awaited<ReturnType<typeof getSettings>>

/** A real number, or null for null/blank/"TBC" — unlike n(), null never becomes 0. */
const numOrNull = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null
  const x = Number(v)
  return Number.isFinite(x) ? x : null
}

function lineAmounts(l: ExtractedLineItem) {
  const quantity = numOrNull(l.quantity) ?? 1
  const unitCost = numOrNull(l.unit_cost) ?? 0
  const lineTotal = numOrNull(l.line_total) ?? Math.round(unitCost * quantity * 100) / 100
  return { quantity, unitCost, lineTotal }
}

/** Header totals; quotations often print no totals row, so derive them from the lines. */
function extractedTotals(extracted: Extracted | null, vatRate: number) {
  const lines = extracted?.line_items ?? []
  const lineSum = Math.round(lines.reduce((s, l) => s + lineAmounts(l).lineTotal, 0) * 100) / 100
  const subtotal = numOrNull(extracted?.subtotal) ?? lineSum
  const discount = numOrNull(extracted?.discount_amount) ?? 0
  const vat = numOrNull(extracted?.vat_amount) ?? Math.round((subtotal - discount) * (n(vatRate) / 100) * 100) / 100
  const total = numOrNull(extracted?.total) ?? Math.round((subtotal - discount + vat) * 100) / 100
  return { subtotal, discount_amount: discount, vat_amount: vat, total }
}

async function insertExtractedLines(
  supabase: Awaited<ReturnType<typeof createClient>>,
  invoiceId: string,
  lines: ExtractedLineItem[],
  settings: InvoiceSettings,
) {
  if (!lines.length) return
  // OEM-first auto-match: a line links to an existing part ONLY when its OEM
  // number matches exactly one inventory item. Supplier numbers and
  // descriptions are never used to auto-link — the review UI flags those as
  // "possible matches" for a human to confirm.
  const oemIndex = await buildOemIndex(supabase)
  const openRequests = await loadOpenPartsRequests(supabase)
  const { error } = await supabase.from("supplier_invoice_items").insert(
    lines.map((l, i) => {
      const { quantity, unitCost, lineTotal } = lineAmounts(l)
      const oem = l.oem_part_number?.trim() || null
      const supplierPn = l.supplier_part_number?.trim() || null
      const matchId = oem ? oemIndex.get(normPartNumber(oem)) : undefined
      const base = l.description?.trim() || "Item"
      const brand = l.brand?.trim()
      // Quotes list brand alternatives of the same part; keep them distinguishable.
      const description = brand && brand !== "—" && brand !== "-" && !base.toLowerCase().includes(brand.toLowerCase())
        ? `${base} (${brand})`
        : base
      const pr = suggestPartsRequest(base, oem, openRequests)
      return {
        invoice_id: invoiceId,
        line_no: i + 1,
        description,
        sku: oem ?? supplierPn,
        oem_part_number: oem,
        supplier_part_number: supplierPn,
        quantity,
        unit: l.unit || "pcs",
        unit_cost: unitCost,
        line_total: lineTotal,
        vat_rate: settings.vat_rate,
        inventory_item_id: matchId ?? null,
        match_status: matchId ? "matched" : "new",
        job_id: pr?.job_id ?? null,
        parts_request_id: pr?.id ?? null,
        markup_pct: settings.default_markup_pct,
        suggested_sale_price: suggestSalePrice(unitCost, settings.pricing_method, settings.default_markup_pct),
        confidence: l.confidence ?? null,
      }
    }),
  )
  if (error) throw new Error(`Saving extracted lines failed: ${error.message}`)
}

/**
 * Re-run the document reader on an already-uploaded bill or quote whose first
 * read failed (0 lines). Re-uploading the same photo is blocked as a duplicate,
 * so this is the only way to recover without typing every line by hand.
 */
export async function reextractInvoice(id: string): Promise<InvoiceActionResult & { lines?: number }> {
  try {
    const { supabase, ctx } = await guard()
    const { data: inv, error } = await supabase
      .from("supplier_invoices")
      .select("id, status, blob_pathname, file_type")
      .eq("id", id)
      .maybeSingle()
    if (error) return { ok: false, error: error.message }
    if (!inv) return { ok: false, error: "Document not found" }
    if (!inv.blob_pathname) return { ok: false, error: "No original file is attached to re-read." }
    if (inv.status === "confirmed" || inv.status === "void") {
      return { ok: false, error: "This bill is already confirmed. Reopen it for editing first." }
    }

    const { count } = await supabase
      .from("supplier_invoice_items")
      .select("id", { count: "exact", head: true })
      .eq("invoice_id", id)
    if (inv.status === "quoted" && (count ?? 0) > 0) {
      return { ok: false, error: "These quote prices were already sent to the job quotation." }
    }

    const stored = await get(inv.blob_pathname, { access: "private" })
    if (!stored) return { ok: false, error: "The original file could not be found." }
    const bytes = new Uint8Array(await new Response(stored.stream).arrayBuffer())
    const contentType = stored.blob.contentType || inv.file_type || "image/jpeg"

    let extracted: Extracted
    try {
      extracted = await extractInvoice(bytes, contentType)
    } catch (e) {
      console.error("[v0] invoice re-extract failed:", e)
      return { ok: false, error: ocrFailureMessage(e) }
    }
    const lines = extracted.line_items ?? []
    if (!lines.length) return { ok: false, error: "No part lines were found on this document." }

    const settings = await getSettings()
    if (count) {
      const { error: delErr } = await supabase.from("supplier_invoice_items").delete().eq("invoice_id", id)
      if (delErr) return { ok: false, error: delErr.message }
    }
    await insertExtractedLines(supabase, id, lines, settings)

    const { error: upErr } = await supabase
      .from("supplier_invoices")
      .update({
        ...extractedTotals(extracted, settings.vat_rate),
        // A quote that was "sent" with zero lines posted nothing; reopen it so the
        // prices can be reviewed and sent to the job quotation properly.
        status: "draft",
        ocr_confidence: extracted.confidence ?? null,
        ocr_raw: extracted as unknown as Record<string, unknown>,
      })
      .eq("id", id)
    if (upErr) return { ok: false, error: upErr.message }

    await logAction(ctx, "supplier_invoice_reextracted", "supplier_invoice", id)
    revalidatePath(`/purchasing/invoices/${id}`)
    revalidatePath("/purchasing/invoices")
    return { ok: true, lines: lines.length }
  } catch (e) {
    return toActionError(e, "Could not re-read the document.")
  }
}

async function runExtractAndCreateInvoice(input: UploadedInvoiceInput): Promise<ExtractResult> {
  const { supabase, ctx, userId } = await guard()

  // The browser already uploaded the original scan/PDF DIRECTLY to Vercel Blob
  // (private) and passes us only its pathname. This bypasses the ~4.5MB request
  // body limit on serverless Server Actions — a phone photo of an invoice is
  // usually several MB and was rejected before the action even ran, surfacing
  // as an opaque "React error #441".
  const blobPathname = input?.pathname
  if (!blobPathname) return { ok: false, error: "No file provided" }
  if (!/^supplier-invoices\/[0-9a-f-]{36}\.[a-z0-9]{1,5}$/i.test(blobPathname)) {
    return { ok: false, error: "Invalid upload" }
  }

  // Read the uploaded file back for OCR.
  let bytes: Uint8Array
  let contentType = input.contentType || "image/jpeg"
  try {
    const stored = await get(blobPathname, { access: "private" })
    if (!stored) return { ok: false, error: "Uploaded file could not be found" }
    contentType = stored.blob.contentType || contentType
    bytes = new Uint8Array(await new Response(stored.stream).arrayBuffer())
  } catch (e) {
    console.error("[v0] reading uploaded invoice blob failed:", e)
    return { ok: false, error: "Could not read the uploaded file" }
  }

  const discardUpload = async () => {
    try {
      await del(blobPathname)
    } catch (e) {
      console.error("[v0] failed to clean up duplicate invoice blob:", e)
    }
  }

  // Same exact file uploaded before? Stop before spending time on OCR.
  const fileHash = await sha256Hex(bytes)
  const sameFile = await findDuplicateInvoice(supabase, { fileHash })
  if (sameFile) {
    await discardUpload()
    await reportBlockedDuplicate(ctx, sameFile, sameFile.label)
    return { ok: false, error: duplicateMessage(sameFile), duplicateId: sameFile.id }
  }

  const settings = await getSettings()

  // OCR is best-effort: a failure still yields an editable draft with the file.
  let extracted: Awaited<ReturnType<typeof extractInvoice>> | null = null
  let ocrError: string | null = null
  try {
    extracted = await extractInvoice(bytes, contentType)
  } catch (e) {
    console.error("[v0] invoice OCR failed:", e)
    ocrError = ocrFailureMessage(e)
  }

  // Try to match the supplier by name.
  let supplierId: string | null = null
  if (extracted?.supplier_name) {
    const { data: match } = await supabase
      .from("suppliers")
      .select("id")
      .is("deleted_at", null)
      .ilike("name", `%${extracted.supplier_name.trim()}%`)
      .limit(1)
      .maybeSingle()
    supplierId = match?.id ?? null
  }

  // A quotation uploaded on the invoices page must never be booked as a final
  // invoice (that would add stock and payables), so the reader's verdict wins.
  const docType: "invoice" | "quote" =
    input.docType === "quote" || extracted?.document_kind === "quote" ? "quote" : "invoice"

  if (docType !== "quote" && !extracted?.invoice_number?.trim()) {
    await discardUpload()
    return { ok: false, error: MISSING_INVOICE_NUMBER }
  }

  // Same invoice photographed/scanned again (different file, same document).
  const sameInvoice = await findDuplicateInvoice(supabase, {
    invoiceNumber: extracted?.invoice_number,
    supplierId,
    supplierName: extracted?.supplier_name,
    total: n(extracted?.total),
  })
  if (sameInvoice) {
    await discardUpload()
    await reportBlockedDuplicate(ctx, sameInvoice, extracted?.invoice_number)
    return { ok: false, error: duplicateMessage(sameInvoice), duplicateId: sameInvoice.id }
  }

  const totals = extractedTotals(extracted, settings.vat_rate)
  const { data: inv, error } = await supabase
    .from("supplier_invoices")
    .insert({
      supplier_id: supplierId,
      supplier_name_raw: extracted?.supplier_name ?? null,
      invoice_number: extracted?.invoice_number ?? null,
      invoice_date: normalizeDate(extracted?.invoice_date),
      currency: extracted?.currency || "AED",
      ...totals,
      status: "draft",
      doc_type: docType,
      blob_pathname: blobPathname,
      file_hash: fileHash,
      file_type: contentType || null,
      ocr_confidence: extracted?.confidence ?? null,
      ocr_raw: extracted ? (extracted as unknown as Record<string, unknown>) : null,
      notes: ocrError,
      created_by: userId,
    })
    .select("id")
    .single()
  if (error) {
    // The row was rejected (e.g. RLS/permissions/schema) — don't leave the
    // uploaded file orphaned in blob storage.
    try {
      await del(blobPathname)
    } catch (e) {
      console.error("[v0] failed to clean up orphaned invoice blob:", e)
    }
    return { ok: false, error: error.message }
  }

  // The draft row now exists and is fully editable in the review UI. Every
  // step below (OEM auto-matching, line-item insert, audit log) is best-effort
  // enrichment — if any of it fails it must NOT fail the upload and strand the
  // user, since the draft is already saved.
  try {
    await insertExtractedLines(supabase, inv.id, extracted?.line_items ?? [], settings)

    if (docType !== "quote") {
      try {
        await linkInvoiceToOpenQuote(createServiceClient(), inv.id, supplierId, extracted?.supplier_name ?? null)
      } catch (e) {
        console.error("[v0] linking invoice to supplier quote failed:", e)
      }
    }

    await logAction(ctx, "supplier_invoice_captured", "supplier_invoice", inv.id)
  } catch (e) {
    // Draft is already created and editable — never fail the upload for an
    // enrichment error.
    console.error("[v0] invoice enrichment failed (draft still created):", e)
  }

  revalidatePath("/purchasing/invoices")
  revalidatePath("/purchasing/quotes")
  return { ok: true, id: inv.id }
}

type QuoteRow = {
  id?: string
  kind: string
  name: string | null
  part_number: string | null
  detail?: string | null
  quantity: number
  unit_price: number
  labour_hours: number
  labour_rate: number
  discount: number
}

/**
 * Put a purchased part straight onto the job card's quotation at its marked-up
 * sale price. Creates the quotation when the job has none, never duplicates a
 * part already on it (same part number, or same name when no number), and
 * re-derives the quotation totals from all lines so the job card stays exact.
 */
async function addPartToJobQuotation(
  supabase: Awaited<ReturnType<typeof createClient>>,
  jobId: string,
  part: {
    name: string
    partNumber: string | null
    quantity: number
    unitPrice: number
    detail: string
    condition?: "new" | "used" | null
    warrantyDays?: number | null
  },
  defaultVat: number,
  opts: { keepCustomerPrice?: boolean; targetItemId?: string | null } = {},
): Promise<"added" | "updated"> {
  const { data: existing } = await supabase
    .from("quotations")
    .select(
      "id, vat_rate, vat_inclusive, quotation_items(id, kind, name, part_number, detail, quantity, unit_price, labour_hours, labour_rate, discount, sort_order)",
    )
    .eq("job_id", jobId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle()

  let quote = existing
  if (!quote) {
    const { data: created, error } = await supabase
      .from("quotations")
      .insert({ job_id: jobId, vat_rate: defaultVat, vat_inclusive: false, total: 0 })
      .select("id, vat_rate, vat_inclusive")
      .single()
    if (error) throw new Error(`Could not create the job card quotation: ${error.message}`)
    quote = { ...created, quotation_items: [] }
  }

  const vatRate = Number(quote.vat_rate ?? defaultVat)
  const inclusive = Boolean(quote.vat_inclusive)
  const items = ((quote.quotation_items as QuoteRow[] | null) ?? []).map((i) => ({ ...i }))
  const lineMath = (i: QuoteRow) => {
    const hours = Number(i.labour_hours) || 0
    const rate = Number(i.labour_rate) || 0
    const gross = i.kind === "labor" ? (hours > 0 ? hours * rate : rate) : (Number(i.quantity) || 0) * (Number(i.unit_price) || 0)
    const discount = Number(i.discount) || 0
    const base = Math.max(0, gross - discount)
    const net = inclusive ? base / (1 + vatRate / 100) : base
    const vat = inclusive ? base - net : (base * vatRate) / 100
    return { gross, discount, net, vat, lineTotal: inclusive ? base : base + vat }
  }

  const pn = part.partNumber?.trim().toLowerCase() || ""
  const nm = part.name.trim().toLowerCase()
  // Same part number wins; otherwise the same name, as long as the two lines
  // don't carry different part numbers. This lets an invoice line replace a
  // manually added / requested line instead of duplicating it.
  const isPart = (i: QuoteRow) => i.kind === "part"
  const linePn = (i: QuoteRow) => (i.part_number ?? "").trim().toLowerCase()
  const pnCompatible = (i: QuoteRow) => !pn || !linePn(i) || linePn(i) === pn
  const incomingDoc = partDocLink(part.detail)
  // A bill can fulfil an estimate or a supplier-quote line; a supplier quote
  // can only price a line no supplier document has touched yet.
  const isOpenFor = (i: QuoteRow) => {
    const doc = partDocLink(i.detail)
    return incomingDoc === "bill" ? doc !== "bill" : incomingDoc === "quote" ? doc === null : false
  }
  const exactMatch =
    (pn ? items.find((i) => isPart(i) && linePn(i) === pn) : undefined) ??
    items.find((i) => isPart(i) && (i.name ?? "").trim().toLowerCase() === nm && pnCompatible(i))
  // Different wording for the same part ("Front lower arm (copy)" vs
  // "FRONT LOWER ARM RH ESCAPE 2013-2017") still fulfils the open line.
  const smartMatch = exactMatch
    ? null
    : bestPartMatch(
        part.name,
        items.filter((i) => isPart(i) && isOpenFor(i) && pnCompatible(i)),
        (i) => i.name,
      )
  // The purchaser's explicit choice beats any name matching.
  const conditionPatch = part.condition
    ? { part_condition: part.condition, warranty_days: part.condition === "used" ? (part.warrantyDays ?? 0) : null }
    : {}
  const target = opts.targetItemId ?? null
  const chosen = target && target !== "new" ? items.find((i) => isPart(i) && i.id === target) : undefined
  const match = target === "new" ? undefined : (chosen ?? exactMatch ?? smartMatch)
  const openFor = (i: QuoteRow) => Boolean(chosen && i.id === chosen.id) || isOpenFor(i)

  // One estimate line covered by several purchases (qty 2 "Front lower arm"
  // bought as one RH + one LH): fulfil part of it and leave the rest open.
  const split = Boolean(match?.id && openFor(match) && part.quantity < (Number(match.quantity) || 0))
  let outcome: "added" | "updated"
  if (match?.id && split) {
    const remaining = (Number(match.quantity) || 0) - part.quantity
    match.quantity = remaining
    const mOld = lineMath(match)
    const { error: splitErr } = await supabase
      .from("quotation_items")
      .update({ quantity: remaining, vat: mOld.vat, line_total: mOld.lineTotal })
      .eq("id", match.id)
    if (splitErr) throw new Error(`Could not update "${match.name}" on the job card: ${splitErr.message}`)
    const unitPrice = opts.keepCustomerPrice
      ? Number(match.unit_price) || 0
      : incomingDoc === "bill"
        ? Math.max(Number(match.unit_price) || 0, part.unitPrice)
        : part.unitPrice
    part = { ...part, unitPrice }
  }
  if (!split && match?.id && opts.keepCustomerPrice) {
    // The invoice fulfils a quote the customer already approved: the price and
    // quantity they signed for stay as they are; only the bill reference changes.
    const { error } = await supabase
      .from("quotation_items")
      .update({ detail: part.detail, part_number: match.part_number || part.partNumber, ...conditionPatch })
      .eq("id", match.id)
    if (error) throw new Error(`Could not update "${part.name}" on the job card: ${error.message}`)
    return "updated"
  } else if (!split && match?.id) {
    const takeInvoice = incomingDoc !== null && openFor(match)
    // Merging a purchase into a manual line: it is the same part at the same
    // cost, so keep whichever selling price earns more.
    const unitPrice = takeInvoice ? Math.max(Number(match.unit_price) || 0, part.unitPrice) : part.unitPrice
    match.unit_price = unitPrice
    match.part_number = takeInvoice ? part.partNumber || match.part_number : match.part_number || part.partNumber
    if (takeInvoice) {
      match.quantity = part.quantity
      match.detail = part.detail
    }
    const m = lineMath(match)
    const { error } = await supabase
      .from("quotation_items")
      .update({
        unit_price: unitPrice,
        part_number: match.part_number,
        quantity: match.quantity,
        ...(takeInvoice ? { detail: part.detail } : {}),
        ...conditionPatch,
        vat: m.vat,
        line_total: m.lineTotal,
      })
      .eq("id", match.id)
    if (error) throw new Error(`Could not update "${part.name}" on the job card: ${error.message}`)
    outcome = "updated"
  } else {
    const row: QuoteRow = {
      kind: "part",
      name: part.name,
      part_number: part.partNumber,
      quantity: part.quantity,
      unit_price: part.unitPrice,
      labour_hours: 0,
      labour_rate: 0,
      discount: 0,
    }
    const m = lineMath(row)
    const { error } = await supabase.from("quotation_items").insert({
      quotation_id: quote.id,
      ...row,
      detail: part.detail,
      description: part.name,
      labor: 0,
      vat: m.vat,
      line_total: m.lineTotal,
      recommendation: "required",
      sort_order: items.length,
      ...conditionPatch,
    })
    if (error) throw new Error(`Could not add "${part.name}" to the job card: ${error.message}`)
    items.push(row)
    outcome = "added"
  }

  const sums = items.reduce(
    (s, i) => {
      const m = lineMath(i)
      const contrib = inclusive ? m.net : m.gross
      if (i.kind === "labor") s.labor += contrib
      else s.parts += contrib
      s.discount += m.discount
      s.vat += m.vat
      return s
    },
    { parts: 0, labor: 0, discount: 0, vat: 0 },
  )
  const subtotal = inclusive ? sums.parts + sums.labor : sums.parts + sums.labor - sums.discount
  const { error: totErr } = await supabase
    .from("quotations")
    .update({
      parts_total: sums.parts,
      labor_total: sums.labor,
      discount_total: sums.discount,
      subtotal,
      vat_amount: sums.vat,
      total: subtotal + sums.vat,
    })
    .eq("id", quote.id)
  if (totErr) throw new Error(`Could not update the job card totals: ${totErr.message}`)
  return outcome
}

/** Auto part number for a manually purchased part without an OEM number. */
function genManualPartNumber(): string {
  const d = new Date()
  const ymd = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`
  return `SHW-M-${ymd}-${Math.floor(1000 + Math.random() * 9000)}`
}

/**
 * Purchaser records a part bought without a supplier invoice (cash / no bill).
 * Logs the cost on the job's parts list and posts it to the job card
 * quotation at the marked-up sale price from Financial settings.
 */
export async function addManualPurchasedPart(
  jobId: string,
  formData: FormData,
): Promise<InvoiceActionResult & { partNumber?: string; salePrice?: number }> {
  try {
    const { supabase, ctx } = await guard()
    if (!ctx.permissions.has("purchase_orders.manage") && ctx.role !== "owner") {
      throw new ForbiddenError("purchase_orders.manage")
    }
    const name = String(formData.get("name") || "").trim().slice(0, 200)
    if (!name) return { ok: false, error: "Part name is required." }
    const quantity = Math.max(1, Math.min(999, Math.round(n(formData.get("quantity"), 1))))
    const unitCost = n(formData.get("unit_cost"))
    if (unitCost < 0) return { ok: false, error: "Cost cannot be negative." }
    const supplier = String(formData.get("supplier") || "").trim().slice(0, 200) || null
    const oem = String(formData.get("oem") || "").trim().slice(0, 100) || null
    const markupRaw = String(formData.get("markup_pct") || "").trim()

    const cond = readConditionFromForm(formData, { required: true })
    if (!cond.ok) return { ok: false, error: cond.error }
    const isUsed = cond.condition === "used"

    const settings = await getSettings()
    const markup =
      markupRaw !== "" && n(markupRaw, -1) >= 0
        ? n(markupRaw)
        : isUsed
          ? n(settings.used_parts_markup_pct, 20)
          : settings.default_markup_pct
    const salePrice = Math.round(suggestSalePrice(unitCost, settings.pricing_method, markup) * 100) / 100
    const partNumber = oem ?? genManualPartNumber()

    const { error: prErr } = await supabase.from("parts_requests").insert({
      job_id: jobId,
      part_name: name,
      quantity,
      status: "received",
      supplier,
      cost: unitCost,
      notes: `Manual purchase (no invoice) · ${partNumber}`,
      requested_by: ctx.userId,
      part_condition: cond.condition,
      warranty_days: cond.warrantyDays,
    })
    if (prErr) throw new Error(`Could not add the part to the job: ${prErr.message}`)

    await addPartToJobQuotation(
      createServiceClient(),
      jobId,
      {
        name,
        partNumber,
        quantity,
        unitPrice: salePrice,
        detail: isUsed ? "Used part · manual purchase (no invoice)" : "Manual purchase (no invoice)",
        condition: cond.condition,
        warrantyDays: cond.warrantyDays,
      },
      n(settings.vat_rate, 5),
    )
    await reconcileJobs([jobId])
    await logCurrent("parts.manual_purchase", "job", jobId, { name, partNumber, unitCost, salePrice, quantity })
    revalidatePath(`/jobs/${jobId}`)
    return { ok: true, partNumber, salePrice }
  } catch (e) {
    return toActionError(e, "Could not add the part.")
  }
}

/**
 * After an invoice is confirmed, move a line that went to General Stock onto a
 * specific car. Does exactly what confirm would have done for a job line:
 * tags the stock movement with the job, records the part on the job's parts
 * list with its real cost, and posts it to the job card quotation at the
 * marked-up sale price.
 */
export async function assignInvoiceLineToJob(itemId: string, jobId: string): Promise<InvoiceActionResult> {
  try {
    // Anyone who captures invoices (purchaser / parts staff) may link a stocked
    // part to a car. Changing a car that's already set still needs the owner.
    const { ctx } = await guard()
    const supabase = createServiceClient()
    if (!itemId || !jobId) return { ok: false, error: "Choose a job card." }

    const { data: it, error: itErr } = await supabase
      .from("supplier_invoice_items")
      .select(
        "id, invoice_id, description, quantity, unit_cost, suggested_sale_price, oem_part_number, inventory_item_id, match_status, job_id",
      )
      .eq("id", itemId)
      .single()
    if (itErr || !it) return { ok: false, error: "Invoice line not found." }
    if (it.job_id) return { ok: false, error: "This part is already assigned to a car." }
    if (it.match_status !== "matched" || !it.inventory_item_id) {
      return { ok: false, error: "Only stocked parts can be moved to a car." }
    }

    const { data: invoice } = await supabase
      .from("supplier_invoices")
      .select("id, status, doc_number, invoice_number, supplier_id, supplier_name_raw")
      .eq("id", it.invoice_id)
      .single()
    if (!invoice || invoice.status !== "confirmed") {
      return { ok: false, error: "Only confirmed invoices can be reassigned." }
    }

    const { data: job } = await supabase.from("jobs").select("id, deleted_at").eq("id", jobId).maybeSingle()
    if (!job) return { ok: false, error: "Job card not found." }
    if (job.deleted_at) return { ok: false, error: "This job card was deleted. Choose the car's active job card." }

    let supplierName = (invoice.supplier_name_raw as string | null) ?? ""
    if (invoice.supplier_id) {
      const { data: sup } = await supabase.from("suppliers").select("name").eq("id", invoice.supplier_id).maybeSingle()
      supplierName = (sup?.name as string | null) || supplierName
    }

    const settings = await getSettings()
    const qty = n(it.quantity, 1)
    const cost = n(it.unit_cost)
    const sale =
      n(it.suggested_sale_price) > 0
        ? n(it.suggested_sale_price)
        : Math.round(suggestSalePrice(cost, settings.pricing_method, settings.default_markup_pct) * 100) / 100
    const reference = `Supplier invoice ${invoice.invoice_number || invoice.doc_number || ""}`.trim()

    const { data: inv } = await supabase
      .from("inventory_items")
      .select("crm_part_id, oem_part_number")
      .eq("id", it.inventory_item_id)
      .maybeSingle()
    const crmPartId = (inv?.crm_part_id as string | null) ?? null
    const oemNumber = (inv?.oem_part_number as string | null) || (it.oem_part_number as string | null) || null

    const { data: pr, error: prErr } = await supabase
      .from("parts_requests")
      .insert({
        job_id: jobId,
        part_name: it.description || "Part",
        quantity: qty,
        status: "received",
        supplier: supplierName || null,
        cost,
        notes: `${reference} · moved from General Stock`,
        requested_by: ctx.userId,
      })
      .select("id")
      .single()
    if (prErr || !pr) throw new Error(`Could not add the part to the job: ${prErr?.message ?? "no row returned"}`)

    const { error: lineErr } = await supabase
      .from("supplier_invoice_items")
      .update({ job_id: jobId, parts_request_id: pr.id, suggested_sale_price: sale })
      .eq("id", itemId)
    if (lineErr) throw new Error(lineErr.message)

    const stockRef = invoice.invoice_number ? `Bill ${invoice.invoice_number}` : "Supplier invoice"
    await supabase
      .from("stock_movements")
      .update({ job_id: jobId })
      .eq("item_id", it.inventory_item_id)
      .eq("kind", "in")
      .eq("reference", stockRef)
      .is("job_id", null)

    await addPartToJobQuotation(
      createServiceClient(),
      jobId,
      {
        name: it.description || "Part",
        partNumber: oemNumber ?? crmPartId,
        quantity: qty,
        unitPrice: sale,
        detail: crmPartId && oemNumber ? `${crmPartId} · ${reference}` : reference,
      },
      n(settings.vat_rate, 5),
    )

    await reconcileJobs([jobId])
    await logCurrent("supplier_invoice.line_assigned", "supplier_invoice", it.invoice_id as string, { itemId, jobId })
    revalidatePath(`/purchasing/invoices/${it.invoice_id}`)
    revalidatePath(`/jobs/${jobId}`)
    return { ok: true }
  } catch (e) {
    return toActionError(e, "Could not move the part to the car.")
  }
}

function normalizeDate(v: string | null | undefined): string | null {
  if (!v) return null
  const d = new Date(v)
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10)
}

/* ============================================================
   2. Save edits to a draft (header + replace line items)
   ============================================================ */
export type DraftLine = {
  description: string
  oem_part_number: string | null
  supplier_part_number: string | null
  quantity: number
  unit: string
  unit_cost: number
  vat_rate: number
  inventory_item_id: string | null
  match_status: "new" | "matched" | "ignore" | "expense"
  job_id: string | null
  parts_request_id: string | null
  suggested_sale_price: number
  markup_pct: number
  /** Which job card line this purchase fulfils: null = auto match, "new" = always add a line, else a quotation_items id. */
  job_line_link?: string | null
}

const MISSING_INVOICE_NUMBER =
  "No invoice number found, so this was not saved. If this is a supplier quote, upload it under Supplier Quotes. If it is an invoice, make sure the invoice number is visible and upload it again."

export type SaveDraftPayload = {
  id: string
  supplierId: string | null
  /** Supplier name as printed on the document; used to create the supplier on confirm when none is picked. */
  supplierName?: string | null
  invoiceNumber: string | null
  invoiceDate: string | null
  discountAmount: number
  notes: string | null
  docType?: "invoice" | "quote"
  lines: DraftLine[]
}

/**
 * Core draft-save DB logic. Takes an already-guarded client and does NOT
 * revalidate — the exported wrappers own guarding and cache revalidation so
 * this can be reused by the combined save+confirm action. Throws on failure.
 */
async function applyDraft(
  supabase: Awaited<ReturnType<typeof createClient>>,
  ctx: SessionContext,
  payload: SaveDraftPayload,
): Promise<void> {
  const clean = payload.lines.filter((l) => (l.description || "").trim())
  const subtotal = clean.reduce((t, l) => t + n(l.quantity) * n(l.unit_cost), 0)
  const vat = clean.reduce((t, l) => t + (n(l.quantity) * n(l.unit_cost) * n(l.vat_rate)) / 100, 0)
  const discount = n(payload.discountAmount)
  const total = subtotal - discount + vat

  const { data: current } = await supabase
    .from("supplier_invoices")
    .select("doc_type, status")
    .eq("id", payload.id)
    .single()
  if (!current) throw new Error("Invoice not found.")
  if (current.status !== "draft") throw new Error("Only draft invoices can be edited.")
  let docType = payload.docType
  if (!docType) {
    docType = current.doc_type === "quote" ? "quote" : "invoice"
  }
  if (docType !== "quote" && !payload.invoiceNumber?.trim()) throw new Error(MISSING_INVOICE_NUMBER)

  const dup = await findDuplicateInvoice(supabase, {
    excludeId: payload.id,
    invoiceNumber: payload.invoiceNumber,
    supplierId: uuidOrNull(payload.supplierId),
    total,
  })
  if (dup) {
    await reportBlockedDuplicate(ctx, dup, payload.invoiceNumber)
    throw new Error(
      `Duplicate invoice: invoice ${payload.invoiceNumber} from this supplier already exists as ${dup.label} (${dup.status}). It was not saved.`,
    )
  }

  const { error: headErr } = await supabase
    .from("supplier_invoices")
    .update({
      // An unselected <select> sends "" — Postgres rejects "" for a uuid column
      // ("invalid input syntax for type uuid"), which silently blocked confirms.
      supplier_id: uuidOrNull(payload.supplierId),
      ...(payload.supplierName !== undefined ? { supplier_name_raw: payload.supplierName?.trim() || null } : {}),
      invoice_number: payload.invoiceNumber,
      invoice_date: payload.invoiceDate || null,
      discount_amount: discount,
      notes: payload.notes,
      ...(payload.docType ? { doc_type: payload.docType === "quote" ? "quote" : "invoice" } : {}),
      subtotal,
      vat_amount: vat,
      total,
      updated_at: new Date().toISOString(),
    })
    .eq("id", payload.id)
    .eq("status", "draft")
  if (headErr) throw new Error(headErr.message)

  await supabase.from("supplier_invoice_items").delete().eq("invoice_id", payload.id)
  if (clean.length) {
    const { error: itemErr } = await supabase.from("supplier_invoice_items").insert(
      clean.map((l, i) => {
        const oem = l.oem_part_number?.trim() || null
        const supplierPn = l.supplier_part_number?.trim() || null
        return {
          invoice_id: payload.id,
          line_no: i + 1,
          description: l.description,
          sku: oem ?? supplierPn,
          oem_part_number: oem,
          supplier_part_number: supplierPn,
          quantity: n(l.quantity, 1),
          unit: l.unit || "pcs",
          unit_cost: n(l.unit_cost),
          line_total: n(l.quantity, 1) * n(l.unit_cost),
          vat_rate: n(l.vat_rate, 5),
          inventory_item_id: uuidOrNull(l.inventory_item_id),
          match_status: l.match_status,
          job_id: uuidOrNull(l.job_id),
          parts_request_id: uuidOrNull(l.parts_request_id),
          suggested_sale_price: n(l.suggested_sale_price),
          markup_pct: n(l.markup_pct),
          job_line_link: l.job_id ? (l.job_line_link === "new" ? "new" : uuidOrNull(l.job_line_link ?? null)) : null,
        }
      }),
    )
    if (itemErr) throw new Error(itemErr.message)
  }
}

/**
 * Save edits to a draft (exported wrapper: guard + apply). Used by the
 * standalone "Save draft" button.
 *
 * Like saveAndConfirmSupplierInvoice, this intentionally does NOT call
 * revalidatePath(): that would stream an inline RSC re-render with the action
 * response, which can reject the whole POST with the opaque #441 (e.g. on
 * deploy/version skew) and hide a save that actually succeeded. The client
 * calls router.refresh() after { ok: true } to re-sync instead.
 */
export async function saveInvoiceDraft(payload: SaveDraftPayload): Promise<InvoiceActionResult> {
  try {
    const { supabase, ctx } = await guard()
    await applyDraft(supabase, ctx, payload)
    return { ok: true }
  } catch (e) {
    return toActionError(e, "Could not save the invoice draft.")
  }
}

/* ============================================================
   3. Confirm -> post to inventory, stock movements, ledger
   ============================================================ */
/**
 * Core confirm DB logic. Takes an already-guarded client and does NOT
 * revalidate — the exported wrappers own guarding and cache revalidation so
 * this can be reused by the combined save+confirm action. Throws on failure.
 */
async function applyConfirm(
  supabase: Awaited<ReturnType<typeof createClient>>,
  ctx: SessionContext,
  userId: string,
  id: string,
): Promise<ConfirmSummary> {
  const { data: invoice, error: invErr } = await supabase
    .from("supplier_invoices")
    .select("id, status, doc_type, doc_number, supplier_id, supplier_name_raw, invoice_number, total, ocr_raw, source_quote_id")
    .eq("id", id)
    .single()
  if (invErr) throw new Error(invErr.message)
  if (invoice.status !== "draft") throw new Error("Only draft invoices can be confirmed")
  // A supplier QUOTE only prices the parts for the customer quotation: no stock,
  // no payables, no VAT. The final supplier invoice is uploaded later.
  const isQuote = invoice.doc_type === "quote"
  if (!isQuote && !String(invoice.invoice_number ?? "").trim()) throw new Error(MISSING_INVOICE_NUMBER)

  const { data: pricedLines } = await supabase
    .from("supplier_invoice_items")
    .select("quantity, unit_cost")
    .eq("invoice_id", id)
  const hasAmount = (pricedLines ?? []).some((l) => Number(l.quantity) * Number(l.unit_cost) > 0)
  if (!hasAmount) {
    throw new Error(
      "This document has no priced lines (total AED 0.00). Tap \"Re-read document\" or add the line amounts before confirming.",
    )
  }

  // Final guard: the number may have been typed/edited during review, so
  // re-check against invoices already posted to stock and the supplier ledger.
  const dup = await findDuplicateInvoice(supabase, {
    excludeId: id,
    invoiceNumber: invoice.invoice_number as string | null,
    supplierId: invoice.supplier_id as string | null,
    supplierName: invoice.supplier_name_raw as string | null,
    total: Number(invoice.total ?? 0),
    onlyConfirmed: true,
  })
  if (dup) {
    await reportBlockedDuplicate(ctx, dup, invoice.invoice_number as string | null)
    throw new Error(
      `Duplicate invoice: supplier invoice ${invoice.invoice_number} is already confirmed as ${dup.label}. Delete this draft instead of confirming it twice.`,
    )
  }

  // Auto-fill the Suppliers module: create a supplier from the scanned details
  // when none was matched, or backfill any missing contact fields on the matched
  // supplier (never overwriting values a human already entered).
  const raw = (invoice.ocr_raw ?? {}) as Record<string, unknown>
  const rawStr = (k: string) => {
    const v = raw[k]
    return typeof v === "string" && v.trim() ? v.trim() : null
  }
  let supplierId = invoice.supplier_id as string | null
  let supplierName = ""
  let supplierCreated = false
  if (!supplierId) {
    const name = (invoice.supplier_name_raw as string | null)?.trim() || rawStr("supplier_name") || "Unknown supplier"
    // Reuse an existing supplier with the same name instead of creating a
    // duplicate every time the same vendor's invoice is scanned.
    const { data: existing } = await supabase
      .from("suppliers")
      .select("id")
      .is("deleted_at", null)
      .ilike("name", name)
      .limit(1)
      .maybeSingle()
    if (existing?.id) supplierId = existing.id as string
  }
  if (!supplierId) {
    const name = (invoice.supplier_name_raw as string | null)?.trim() || rawStr("supplier_name") || "Unknown supplier"
    supplierName = name
    supplierCreated = true
    const { data: created, error: supErr } = await supabase
      .from("suppliers")
      .insert({
        name,
        trn: rawStr("supplier_trn"),
        mobile: rawStr("supplier_phone"),
        email: rawStr("supplier_email"),
        address: rawStr("supplier_address"),
        created_by: userId,
      })
      .select("id")
      .single()
    if (supErr) throw new Error(supErr.message)
    supplierId = created.id
  } else {
    const { data: sup } = await supabase
      .from("suppliers")
      .select("name, trn, mobile, email, address")
      .eq("id", supplierId)
      .single()
    supplierName = (sup?.name as string | undefined) ?? ""
    const backfill: Record<string, string> = {}
    if (!sup?.trn && rawStr("supplier_trn")) backfill.trn = rawStr("supplier_trn")!
    if (!sup?.mobile && rawStr("supplier_phone")) backfill.mobile = rawStr("supplier_phone")!
    if (!sup?.email && rawStr("supplier_email")) backfill.email = rawStr("supplier_email")!
    if (!sup?.address && rawStr("supplier_address")) backfill.address = rawStr("supplier_address")!
    if (Object.keys(backfill).length) await supabase.from("suppliers").update(backfill).eq("id", supplierId)
  }
  invoice.supplier_id = supplierId
  const { error: linkErr } = await supabase.from("supplier_invoices").update({ supplier_id: supplierId }).eq("id", id)
  if (linkErr) throw new Error(`Could not link the supplier: ${linkErr.message}`)

  const { data: items, error: itemsErr } = await supabase
    .from("supplier_invoice_items")
    .select("*")
    .eq("invoice_id", id)
    .order("line_no")
  if (itemsErr) throw new Error(itemsErr.message)

  const lineJobIds = [...new Set((items ?? []).map((it) => it.job_id as string | null).filter(Boolean))] as string[]
  if (lineJobIds.length) {
    const { data: deletedJobs } = await supabase
      .from("jobs")
      .select("job_number")
      .in("id", lineJobIds)
      .not("deleted_at", "is", null)
    if (deletedJobs?.length) {
      throw new Error(
        `Job card ${deletedJobs.map((j) => j.job_number).join(", ")} was deleted. Assign these lines to the car's active job card.`,
      )
    }
  }

  const parts: ConfirmSummary["parts"] = []
  const settings = await getSettings()

  const reference = isQuote
    ? invoice.invoice_number
      ? `Quote ${invoice.invoice_number}`
      : "Supplier quote"
    : invoice.invoice_number
      ? `Bill ${invoice.invoice_number}`
      : "Supplier invoice"

  for (const it of items ?? []) {
    if (it.match_status === "ignore") continue
    if (isQuote) {
      if (it.match_status === "expense") continue
      const qQty = n(it.quantity)
      if (qQty <= 0) continue
      const qCost = n(it.unit_cost)
      const qSale =
        n(it.suggested_sale_price) > 0
          ? n(it.suggested_sale_price)
          : suggestSalePrice(
              qCost,
              settings.pricing_method,
              n(it.markup_pct) > 0 ? n(it.markup_pct) : settings.default_markup_pct,
            )
      const qJob = (it.job_id as string | null) ?? null
      const qOem = (it.oem_part_number as string | null)?.trim() || null
      if (qJob) {
        // Mark the part as ordered on the job so the final invoice later
        // closes the same request instead of creating a second one.
        if (it.parts_request_id) {
          await supabase
            .from("parts_requests")
            .update({ status: "ordered", cost: qCost, supplier: supplierName || null, updated_at: new Date().toISOString() })
            .eq("id", it.parts_request_id)
        } else {
          const { data: pr, error: prErr } = await supabase
            .from("parts_requests")
            .insert({
              job_id: qJob,
              part_name: it.description || "Part",
              quantity: qQty,
              status: "ordered",
              supplier: supplierName || null,
              cost: qCost,
              notes: reference,
            })
            .select("id")
            .single()
          if (prErr) throw new Error(`Could not link "${it.description}" to the job card: ${prErr.message}`)
          await supabase.from("supplier_invoice_items").update({ parts_request_id: pr.id }).eq("id", it.id)
        }
        await addPartToJobQuotation(
          createServiceClient(),
          qJob,
          {
            name: it.description || "Part",
            partNumber: qOem ?? (it.supplier_part_number as string | null) ?? null,
            quantity: qQty,
            unitPrice: qSale,
            detail: reference,
          },
          n(settings.vat_rate, 5),
          { targetItemId: (it.job_line_link as string | null) ?? null },
        )
      }
      parts.push({
        inventoryItemId: (it.inventory_item_id as string | null) ?? "",
        name: it.description || "Part",
        quantity: qQty,
        created: false,
        jobId: qJob,
        crmPartId: null,
        oemNumber: qOem,
        salePrice: qSale,
      })
      continue
    }
    const qty = n(it.quantity)
    if (qty <= 0) continue
    const cost = n(it.unit_cost)
    // Sale price always carries the markup from Financial settings unless the
    // reviewer set one explicitly on the line.
    const sale =
      n(it.suggested_sale_price) > 0
        ? n(it.suggested_sale_price)
        : suggestSalePrice(
            cost,
            settings.pricing_method,
            n(it.markup_pct) > 0 ? n(it.markup_pct) : settings.default_markup_pct,
          )

    let itemId = it.inventory_item_id as string | null
    let crmPartId: string | null = null
    let oemNumber = (it.oem_part_number as string | null)?.trim() || null
    const jobId = (it.job_id as string | null) ?? null
    // Same part number (or same name with no number) already in stock: top up
    // that row instead of creating a duplicate.
    if (!itemId && it.match_status !== "expense") {
      itemId = await findExistingInventoryItem(supabase, {
        name: it.description,
        numbers: [it.oem_part_number, it.supplier_part_number, it.sku],
      supplierId: invoice.supplier_id as string | null,
      })
    }
    const created = !itemId

    // Non-part lines (labour, towing, sublet, fees…) never touch stock. When a
    // car is chosen they post to that job's Car Expenses; otherwise they stay on
    // the invoice as a general purchase cost (already counted in payables).
    if (it.match_status === "expense") {
      const amount = Math.round(qty * cost * 100) / 100
      if (jobId && amount > 0) {
        const { error: expErr } = await supabase.from("car_expenses").insert({
          job_id: jobId,
          category: "other",
          description: it.description || "Supplier invoice expense",
          amount,
          vendor: supplierName || null,
          has_invoice: true,
          reference,
          created_by: userId,
        })
        if (expErr) throw new Error(`Could not add expense "${it.description}" to the car: ${expErr.message}`)
      }
      continue
    }

    if (itemId) {
      // Existing part: top up stock, refresh cost and (if provided) sale price.
      // Backfill OEM / supplier numbers ONLY when the part lacks them — never
      // overwrite an existing OEM number, and never touch the CRM Part ID.
      const { data: cur } = await supabase
        .from("inventory_items")
        .select("quantity, oem_part_number, supplier_part_number, crm_part_id")
        .eq("id", itemId)
        .single()
      crmPartId = (cur?.crm_part_id as string | null) ?? null
      oemNumber = (cur?.oem_part_number as string | null) || oemNumber
      const nextQty = (n(cur?.quantity) || 0) + qty
      const { error: updItemErr } = await supabase
        .from("inventory_items")
        .update({
          quantity: nextQty,
          cost_price: cost,
          ...(sale > 0 ? { sale_price: sale } : {}),
          ...(!cur?.oem_part_number && it.oem_part_number ? { oem_part_number: it.oem_part_number } : {}),
          ...(!cur?.supplier_part_number && it.supplier_part_number
            ? { supplier_part_number: it.supplier_part_number }
            : {}),
          updated_at: new Date().toISOString(),
        })
        .eq("id", itemId)
      if (updItemErr) throw new Error(`Could not update part "${it.description}": ${updItemErr.message}`)
    } else {
      // New part: create the inventory record with opening quantity. The CRM
      // Part ID is assigned automatically by a DB trigger (SHW-P-######).
      const { data: newItem, error: createErr } = await supabase
        .from("inventory_items")
        .insert({
          sku: it.oem_part_number ?? it.supplier_part_number ?? it.sku,
          name: it.description || "Part",
          oem_part_number: it.oem_part_number ?? null,
          supplier_part_number: it.supplier_part_number ?? null,
          unit: it.unit || "pcs",
          cost_price: cost,
          sale_price: sale,
          quantity: qty,
          supplier_id: invoice.supplier_id,
        })
        .select("id, crm_part_id, sku")
        .single()
      if (createErr) throw new Error(`Could not create part "${it.description}": ${createErr.message}`)
      itemId = newItem.id as string
      crmPartId = (newItem.crm_part_id as string | null) ?? null
      // No OEM / supplier number on the bill: the auto-generated CRM Part ID
      // becomes the part number so every part is still searchable.
      if (!newItem.sku && crmPartId) {
        await supabase.from("inventory_items").update({ sku: crmPartId }).eq("id", itemId)
      }
    }

    const { error: lineErr } = await supabase
      .from("supplier_invoice_items")
      .update({ inventory_item_id: itemId, match_status: "matched" })
      .eq("id", it.id)
    if (lineErr) throw new Error(lineErr.message)

    const { error: mvErr } = await supabase.from("stock_movements").insert({
      item_id: itemId,
      kind: "in",
      quantity: qty,
      unit_cost: cost,
      reference,
      job_id: jobId,
      supplier_id: invoice.supplier_id,
      created_by: userId,
    })
    if (mvErr) throw new Error(`Could not record stock for "${it.description}": ${mvErr.message}`)

    // Link the part to the chosen job card / car so it shows on that job's
    // parts list with its real cost. Reuse the originating parts request when
    // there is one, otherwise record a new "received" request on the job.
    if (jobId) {
      if (it.parts_request_id) {
        const { error: prErr } = await supabase
          .from("parts_requests")
          .update({ status: "received", cost, supplier: supplierName || null, updated_at: new Date().toISOString() })
          .eq("id", it.parts_request_id)
        if (prErr) throw new Error(prErr.message)
      } else {
        // The part may already be on the job as "ordered" from an earlier
        // supplier quote: close that request rather than adding a duplicate.
        const { data: openReqs } = await supabase
          .from("parts_requests")
          .select("id, part_name")
          .eq("job_id", jobId)
          .neq("status", "received")
          .is("deleted_at", null)
        const lineName = (it.description || "Part").trim()
        const openReq =
          (openReqs ?? []).find((r) => String(r.part_name ?? "").trim().toLowerCase() === lineName.toLowerCase()) ??
          bestPartMatch(lineName, openReqs ?? [], (r) => r.part_name)
        if (openReq?.id) {
          await supabase
            .from("parts_requests")
            .update({ status: "received", cost, supplier: supplierName || null, updated_at: new Date().toISOString() })
            .eq("id", openReq.id)
          await supabase.from("supplier_invoice_items").update({ parts_request_id: openReq.id }).eq("id", it.id)
        } else {
          // A re-confirm (after re-scan or a failed attempt) must reuse the row it already posted.
          const [{ data: posted }, { data: claimed }] = await Promise.all([
            supabase
              .from("parts_requests")
              .select("id")
              .eq("job_id", jobId)
              .eq("notes", reference)
              .eq("part_name", it.description || "Part")
              .is("deleted_at", null),
            supabase
              .from("supplier_invoice_items")
              .select("parts_request_id")
              .eq("invoice_id", invoice.id)
              .neq("id", it.id)
              .not("parts_request_id", "is", null),
          ])
          const taken = new Set(((claimed ?? []) as { parts_request_id: string }[]).map((c) => c.parts_request_id))
          const reuse = ((posted ?? []) as { id: string }[]).find((p) => !taken.has(p.id))
          const { data: pr, error: prErr } = reuse
            ? await supabase
                .from("parts_requests")
                .update({ status: "received", cost, quantity: qty, supplier: supplierName || null })
                .eq("id", reuse.id)
                .select("id")
                .single()
            : await supabase
                .from("parts_requests")
                .insert({
                  job_id: jobId,
                  part_name: it.description || "Part",
                  quantity: qty,
                  status: "received",
                  supplier: supplierName || null,
                  cost,
                  notes: reference,
                })
                .select("id")
                .single()
          if (prErr || !pr) throw new Error(`Could not link "${it.description}" to the job card: ${prErr?.message ?? "no row returned"}`)
          await supabase.from("supplier_invoice_items").update({ parts_request_id: pr.id }).eq("id", it.id)
        }
      }

      // Purchasers (parts role) confirm invoices but don't hold quotation
      // permissions, so RLS would block the automatic job-card posting. The
      // caller already passed guard(); post the priced part with the service
      // client so the job card is updated regardless of the purchaser's role.
      await addPartToJobQuotation(
        createServiceClient(),
        jobId,
        {
          name: it.description || "Part",
          partNumber: oemNumber ?? crmPartId,
          quantity: qty,
          unitPrice: sale,
          detail: crmPartId && oemNumber ? `${crmPartId} · ${reference}` : reference,
        },
        n(settings.vat_rate, 5),
        { keepCustomerPrice: Boolean(invoice.source_quote_id), targetItemId: (it.job_line_link as string | null) ?? null },
      )
    }

    parts.push({
      inventoryItemId: itemId,
      name: it.description || "Part",
      quantity: qty,
      created,
      jobId,
      crmPartId,
      oemNumber,
      salePrice: sale,
    })
  }

  // An invoice the owner reopened for editing keeps its original number.
  const existingNumber = (invoice.doc_number as string | null) || null
  const { data: docNum } = existingNumber
    ? { data: existingNumber }
    : isQuote
      ? await supabase.rpc("next_doc_number", { p_type: "squote", p_prefix: "SQ" })
      : await supabase.rpc("next_doc_number", { p_type: "sinv", p_prefix: "SINV" })

  // Payments recorded before the owner reopened the invoice stay on it.
  let paidSoFar = 0
  if (!isQuote) {
    const { data: paidRows } = await createServiceClient()
      .from("payments")
      .select("amount")
      .eq("supplier_invoice_id", id)
    paidSoFar = (paidRows ?? []).reduce((t, p) => t + n(p.amount), 0)
  }
  const invTotal = n(invoice.total)
  const payStatus = paidSoFar <= 0 ? "unpaid" : paidSoFar + 0.01 >= invTotal ? "paid" : "partial"

  // Quotes get their own "quoted" status so every finance, VAT and payables
  // query (all filtered on status = 'confirmed') ignores them automatically.
  const { error: updErr } = await supabase
    .from("supplier_invoices")
    .update({
      status: isQuote ? "quoted" : "confirmed",
      doc_number: docNum || `${isQuote ? "SQ" : "SINV"}-${Date.now()}`,
      ...(isQuote ? {} : { payment_status: payStatus }),
      amount_paid: paidSoFar,
      confirmed_by: userId,
      confirmed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
  if (updErr) throw new Error(updErr.message)

  await logAction(ctx, "supplier_invoice_confirmed", "supplier_invoice", id)

  if (!isQuote) {
    await settleOpenQuotes(createServiceClient()).catch((e) => console.error("[invoice] quote settle failed", e))
  }

  // Supplier quote priced → advisor sends the quotation; bill received →
  // mechanics can fit the parts. One message per job, listing its parts.
  const byJob = new Map<string, string[]>()
  for (const p of parts) {
    if (!p.jobId) continue
    byJob.set(p.jobId, [...(byJob.get(p.jobId) ?? []), `${p.name} × ${p.quantity}`])
  }
  for (const [jobId, names] of byJob) {
    const list = names.length > 3 ? `${names.slice(0, 3).join(", ")} +${names.length - 3} more` : names.join(", ")
    try {
      if (isQuote) {
        await notifyJobAdvisor(jobId, (job) => ({
          title: "Quotation ready to send",
          body: `Supplier prices are on job ${job}: ${list}. Review and send to the customer.`,
          type: "quotation",
          link: `/jobs/${jobId}`,
        }))
      } else {
        await notifyJobTechnicians(jobId, (job) => ({
          title: "Parts ready to fit",
          body: `Parts received for job ${job}: ${list}.`,
          type: "parts",
          link: `/jobs/${jobId}`,
        }))
      }
    } catch (err) {
      console.error("[parts] notification failed", jobId, err)
    }
  }

  // Invoice brought parts the customer never approved (extra parts, or no
  // approval yet): they are already on the job card, so the advisor must get
  // the customer's approval for them.
  if (!isQuote && byJob.size) {
    try {
      const approvals = await getJobApprovals(createServiceClient(), [...byJob.keys()])
      for (const jobId of byJob.keys()) {
        const approved = approvals.get(jobId)?.approved ?? []
        const unapproved = parts.filter(
          (p) =>
            p.jobId === jobId &&
            !approved.some((a) => samePart(a, { description: p.name, oem_part_number: p.oemNumber })),
        )
        if (!unapproved.length) continue
        const names = unapproved.map((p) => `${p.name} × ${p.quantity}`)
        const list = names.length > 3 ? `${names.slice(0, 3).join(", ")} +${names.length - 3} more` : names.join(", ")
        await notifyJobAdvisor(jobId, (job) => ({
          title: "Customer approval needed",
          body: `Supplier invoice added parts to job ${job} without customer approval: ${list}. Send them to the customer for approval.`,
          type: "approval",
          link: `/jobs/${jobId}`,
        }))
      }
    } catch (err) {
      console.error("[parts] approval-needed notification failed", err)
    }
  }

  return { supplierId: supplierId as string, supplierName, supplierCreated, parts }
}

/** Confirm an already-saved draft (standalone confirm button). */
/** After parts land on job cards, remove quote lines the invoice just fulfilled. Never blocks the confirm. */
async function reconcileJobs(jobIds: (string | null | undefined)[]) {
  const db = createServiceClient()
  for (const jobId of [...new Set(jobIds.filter(Boolean) as string[])]) {
    try {
      await reconcileJobParts(db, jobId, { useAI: true })
      await reconcilePartsRequests(db, jobId)
    } catch (e) {
      console.error("[reconcileJobs] failed for job", jobId, e)
    }
  }
}

async function reconcileInvoiceJobs(invoiceId: string) {
  try {
    await receiveQuotedPartsForInvoice(createServiceClient(), invoiceId)
  } catch (e) {
    console.error("[receiveQuotedPartsForInvoice] failed", invoiceId, e)
  }
  const { data } = await createServiceClient()
    .from("supplier_invoice_items")
    .select("job_id, job_line_link")
    .eq("invoice_id", invoiceId)
  // Lines where the purchaser picked the job card line are already exact; the
  // automatic merge must not second-guess those choices.
  const rows = (data as { job_id: string | null; job_line_link: string | null }[] | null) ?? []
  await reconcileJobs(rows.filter((r) => !r.job_line_link).map((r) => r.job_id))
  try {
    await ensureInvoicePartsOnQuotations(invoiceId)
  } catch (e) {
    console.error("[ensureInvoicePartsOnQuotations] failed", invoiceId, e)
  }
}

export type JobCardPartLine = {
  id: string
  name: string
  partNumber: string | null
  quantity: number
  /** "bill" / "quote" when a purchase is already linked to this line. */
  linked: "bill" | "quote" | null
}

/** Part lines on a car's current job card quotation, for the purchaser to link an invoice line to. */
export async function getJobCardPartLines(jobId: string): Promise<JobCardPartLine[]> {
  await guard()
  if (!jobId) return []
  const { data: quote } = await createServiceClient()
    .from("quotations")
    .select("id, quotation_items(id, kind, name, part_number, quantity, detail, sort_order)")
    .eq("job_id", jobId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle()
  const items =
    (quote?.quotation_items as
      | { id: string; kind: string; name: string | null; part_number: string | null; quantity: number; detail: string | null; sort_order: number | null }[]
      | null) ?? []
  return items
    .filter((i) => i.kind === "part")
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
    .map((i) => ({
      id: i.id,
      name: String(i.name || "Part"),
      partNumber: i.part_number,
      quantity: n(i.quantity),
      linked: partDocLink(i.detail),
    }))
}

/**
 * Last safety net after a purchase is confirmed: every part line assigned to a
 * car must be on that job card's quotation at its marked-up sale price. A line
 * that is missing (and wasn't merged into a bought line) is posted again.
 */
async function ensureInvoicePartsOnQuotations(invoiceId: string) {
  const db = createServiceClient()
  const { data: inv } = await db
    .from("supplier_invoices")
    .select("doc_type, invoice_number, status, source_quote_id")
    .eq("id", invoiceId)
    .maybeSingle()
  if (!inv || (inv.status !== "confirmed" && inv.status !== "quoted")) return
  const isQuote = inv.doc_type === "quote"
  const reference = isQuote
    ? inv.invoice_number
      ? `Quote ${inv.invoice_number}`
      : "Supplier quote"
    : inv.invoice_number
      ? `Bill ${inv.invoice_number}`
      : "Supplier invoice"

  const { data: lines } = await db
    .from("supplier_invoice_items")
    .select("job_id, description, quantity, unit_cost, suggested_sale_price, markup_pct, oem_part_number, supplier_part_number, match_status, job_line_link")
    .eq("invoice_id", invoiceId)
    .not("job_id", "is", null)
  const parts = (lines ?? []).filter(
    (l) =>
      l.match_status !== "ignore" &&
      l.match_status !== "expense" &&
      n(l.quantity) > 0 &&
      // Posted onto a line the purchaser picked, so it sits on the job card under that line's name.
      (!l.job_line_link || l.job_line_link === "new"),
  )
  if (!parts.length) return

  const settings = await getSettings()
  for (const l of parts) {
    const jobId = l.job_id as string
    const name = String(l.description || "Part").trim()
    const pn = String(l.oem_part_number || l.supplier_part_number || "").trim().toLowerCase()
    const { data: quote } = await db
      .from("quotations")
      .select("id, quotation_items(name, part_number, kind)")
      .eq("job_id", jobId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle()
    const items = ((quote?.quotation_items as { name: string | null; part_number: string | null; kind: string }[] | null) ?? []).filter(
      (i) => i.kind === "part",
    )
    const present = items.some(
      (i) =>
        (pn && String(i.part_number ?? "").trim().toLowerCase() === pn) ||
        String(i.name ?? "").trim().toLowerCase() === name.toLowerCase() ||
        bestPartMatch(name, [i], (x) => x.name) !== null,
    )
    if (present) continue

    const cost = n(l.unit_cost)
    const sale =
      n(l.suggested_sale_price) > 0
        ? n(l.suggested_sale_price)
        : suggestSalePrice(cost, settings.pricing_method, n(l.markup_pct) > 0 ? n(l.markup_pct) : settings.default_markup_pct)
    console.warn("[ensureInvoicePartsOnQuotations] re-posting missing part", { invoiceId, jobId, name })
    await addPartToJobQuotation(
      db,
      jobId,
      {
        name,
        partNumber: (l.oem_part_number as string | null) || (l.supplier_part_number as string | null) || null,
        quantity: n(l.quantity),
        unitPrice: sale,
        detail: reference,
      },
      n(settings.vat_rate, 5),
      { keepCustomerPrice: Boolean(inv.source_quote_id) },
    )
  }
}

export async function confirmSupplierInvoice(id: string): Promise<ConfirmResult> {
  try {
    const { supabase, ctx, userId } = await guard()
    const summary = await applyConfirm(supabase, ctx, userId, id)
    await reconcileInvoiceJobs(id)
    return { ok: true, summary }
  } catch (e) {
    return toActionError(e, "Could not confirm the invoice.")
  }
}

/**
 * Save the user's latest edits AND confirm in ONE server action.
 *
 * IMPORTANT: this action deliberately does NOT call revalidatePath(). Calling
 * revalidatePath() inside a Server Action makes Next.js stream an inline RSC
 * re-render of the current route back as part of the action response. If that
 * streamed re-render throws for ANY reason — a transient render error, or (most
 * commonly in production) deployment/version skew between the browser's cached
 * client bundle and a freshly deployed server — Next.js rejects the whole POST
 * with the opaque "Server Components render" error (minified React #441) and
 * DISCARDS this action's already-committed { ok: true } result. The write
 * succeeded on the server, but the user sees only #441 and the invoice looks
 * stuck as a draft.
 *
 * Because every invoice route renders dynamically (it reads the session via
 * cookies(), so there is no full-route cache to invalidate), revalidatePath()
 * buys us nothing here except that fragile inline re-render. Instead the client
 * calls router.refresh() after it receives { ok: true } — a fresh, independent
 * server round-trip that re-syncs the UI to the confirmed state and cannot take
 * the action's result down with it if it fails.
 */
export async function saveAndConfirmSupplierInvoice(payload: SaveDraftPayload): Promise<ConfirmResult> {
  try {
    const { supabase, ctx, userId } = await guard()
    await applyDraft(supabase, ctx, payload)
    const summary = await applyConfirm(supabase, ctx, userId, payload.id)
    await reconcileInvoiceJobs(payload.id)
    return { ok: true, summary }
  } catch (e) {
    return toActionError(e, "Could not confirm the invoice.")
  }
}

/* ============================================================
   4. Record a payment against a confirmed invoice
   ============================================================ */
export async function recordSupplierInvoicePayment(id: string, formData: FormData): Promise<InvoiceActionResult> {
  try {
  const { supabase, userId } = await guard()
  const amount = n(formData.get("amount"))
  if (amount <= 0) throw new Error("Enter a positive amount")

  const method = s(formData.get("method")) || "cash"
  const receiptPath = s(formData.get("receipt_path"))
  if (receiptPath && !receiptPath.startsWith("payment-receipts/")) throw new Error("Invalid receipt file")
  if (["card", "bank", "bank_transfer"].includes(method) && !receiptPath) {
    throw new Error(
      method === "card"
        ? "Upload the card payment receipt as proof."
        : "Upload the bank transfer receipt as proof.",
    )
  }

  const { data: invoice } = await supabase.from("supplier_invoices").select("status").eq("id", id).single()
  if (!invoice || invoice.status !== "confirmed") throw new Error("Invoice is not confirmed")

  // The RPC locks the invoice row, re-checks the balance, inserts the payment and
  // updates the status in one transaction, so two payments can't overpay it.
  // Service client: guard() already checked access, and the parts role can't
  // read or insert payments under RLS.
  const db = createServiceClient()
  const { data: result, error: rpcError } = await db.rpc("record_supplier_invoice_payment", {
    p_invoice_id: id,
    p_amount: amount,
    p_method: method,
    p_receipt_path: receiptPath,
    p_reference: s(formData.get("reference")),
    p_paid_at: s(formData.get("paid_at")) || new Date().toISOString().slice(0, 10),
    p_note: s(formData.get("note")),
    p_created_by: userId,
  })
  if (rpcError) throw new Error(rpcError.message)
  const status = (result as { status?: string } | null)?.status ?? "partial"
  await notifyActivity({
    title: "Supplier invoice payment",
    body: `AED ${amount} (${status})`,
    link: `/purchasing/invoices/${id}`,
  })

  // No revalidatePath here (see saveAndConfirmSupplierInvoice): an inline
  // re-render failure would discard this committed result. The client refreshes.
  return { ok: true }
  } catch (e) {
    return toActionError(e, "Could not record the payment.")
  }
}

/**
 * Flag a confirmed invoice as on-account / credit (bought on the supplier's
 * credit terms, not yet paid). Toggles back to unpaid if undone.
 */
export async function setSupplierInvoiceOnAccount(id: string, onAccount: boolean): Promise<InvoiceActionResult> {
  try {
  await guard()
  const db = createServiceClient()
  const { data: invoice } = await db
    .from("supplier_invoices")
    .select("status, total, deleted_at")
    .eq("id", id)
    .maybeSingle()
  if (!invoice || invoice.deleted_at || invoice.status !== "confirmed") throw new Error("Invoice is not confirmed")
  // Recompute from the real payment rows so the status can never drift.
  const { data: paidRows } = await db.from("payments").select("amount").eq("supplier_invoice_id", id)
  const paid = (paidRows ?? []).reduce((t, p) => t + n(p.amount), 0)
  const total = n(invoice.total)
  const fullyPaid = paid > 0 && paid + 0.01 >= total
  if (onAccount && fullyPaid) throw new Error("This invoice is already fully paid.")
  const status = onAccount ? "credit" : paid <= 0 ? "unpaid" : fullyPaid ? "paid" : "partial"
  const { error: updErr } = await db
    .from("supplier_invoices")
    .update({ payment_status: status, amount_paid: paid, updated_at: new Date().toISOString() })
    .eq("id", id)
  if (updErr) throw new Error(updErr.message)
  await logCurrent("supplier_invoice.on_account", "supplier_invoice", id, { on_account: onAccount })
  return { ok: true }
  } catch (e) {
    return toActionError(e, "Could not update the invoice.")
  }
}

/* ============================================================
   6. Delete a draft (removes stored original)
   ============================================================ */
export async function deleteInvoiceDraft(id: string): Promise<InvoiceActionResult> {
  try {
  const { supabase, ctx } = await guard()
  const { data: invoice } = await supabase.from("supplier_invoices").select("status, blob_pathname").eq("id", id).single()
  if (!invoice) return { ok: true }
  if (invoice.status !== "draft") throw new Error("Only draft invoices can be deleted")

  if (invoice.blob_pathname) {
    try {
      await del(invoice.blob_pathname)
    } catch (e) {
      console.error("[v0] blob delete failed:", e)
    }
  }
  await supabase.from("supplier_invoices").delete().eq("id", id)
  await logAction(ctx, "supplier_invoice_deleted", "supplier_invoice", id)
  revalidatePath("/purchasing/invoices")
  return { ok: true }
  } catch (e) {
    return toActionError(e, "Could not delete the draft.")
  }
}

/* ============================================================
   7. Delete a confirmed duplicate (reverses stock + job links)
   ============================================================ */
/**
 * A confirmed invoice has already added stock, written stock movements and
 * linked parts to job cards, so removing a duplicate must undo those postings
 * or stock and job costs stay counted twice. Restricted to purchasing managers
 * because the reversal touches inventory; runs on the service client since
 * inventory/stock RLS requires parts.manage. Soft-deletes the invoice row so
 * the audit trail survives.
 */
export type DeleteDuplicateResult =
  | { ok: true }
  | { ok: false; error: string; paymentTotal?: number; paymentCount?: number }

export async function deleteDuplicateInvoice(
  id: string,
  opts: { removePayments?: boolean } = {},
): Promise<DeleteDuplicateResult> {
  try {
    const ctx = await requireAnyPermission(["purchase_orders.manage"])
    const db = createServiceClient()

    const { data: inv, error: invErr } = await db
      .from("supplier_invoices")
      .select("id, status, doc_number, invoice_number, supplier_id, supplier_name_raw, amount_paid, deleted_at")
      .eq("id", id)
      .maybeSingle()
    if (invErr) throw new Error(invErr.message)
    if (!inv || inv.deleted_at) return { ok: true }
    if (inv.status !== "confirmed") throw new Error("Use Delete draft for invoices that are not confirmed yet.")
    if (!inv.invoice_number) throw new Error("This invoice has no invoice number, so it cannot be a duplicate.")

    const { data: sameNumber } = await db
      .from("supplier_invoices")
      .select("id, doc_number, invoice_number, supplier_id, supplier_name_raw, deleted_at")
      .is("deleted_at", null)
      .ilike("invoice_number", String(inv.invoice_number).trim())
    const twins = findDuplicateGroups([inv, ...(sameNumber ?? []).filter((r) => r.id !== id)]).get(id) ?? []
    if (!twins.length) throw new Error("This invoice is no longer a duplicate — the other copy was already removed.")

    const { data: copyPayments, error: payErr } = await db
      .from("payments")
      .select("id, amount")
      .eq("supplier_invoice_id", id)
    if (payErr) throw new Error(payErr.message)
    const paymentCount = copyPayments?.length ?? 0
    const paymentTotal = (copyPayments ?? []).reduce((s, p) => s + n(p.amount), 0)
    if ((paymentCount > 0 || n(inv.amount_paid) > 0) && !opts.removePayments) {
      return {
        ok: false,
        error: "This copy has a payment recorded on it.",
        paymentCount,
        paymentTotal: paymentTotal || n(inv.amount_paid),
      }
    }

    const { data: items, error: itemsErr } = await db
      .from("supplier_invoice_items")
      .select("id, description, quantity, unit_cost, inventory_item_id, match_status, parts_request_id")
      .eq("invoice_id", id)
    if (itemsErr) throw new Error(itemsErr.message)

    const reference = `Reversal of duplicate ${inv.doc_number ?? `bill ${inv.invoice_number}`}`
    const billRef = `Bill ${inv.invoice_number}`

    for (const it of items ?? []) {
      if (it.match_status === "ignore" || !it.inventory_item_id) continue
      const qty = n(it.quantity)
      if (qty <= 0) continue

      const { data: cur } = await db.from("inventory_items").select("quantity").eq("id", it.inventory_item_id).single()
      const onHand = Math.max(0, n(cur?.quantity))
      const removed = Math.min(qty, onHand)
      if (removed > 0) {
        const { error: qErr } = await db
          .from("inventory_items")
          .update({ quantity: onHand - removed, updated_at: new Date().toISOString() })
          .eq("id", it.inventory_item_id)
        if (qErr) throw new Error(`Could not reverse stock for "${it.description}": ${qErr.message}`)
        const { error: mvErr } = await db.from("stock_movements").insert({
          item_id: it.inventory_item_id,
          kind: "out",
          quantity: removed,
          unit_cost: n(it.unit_cost),
          reference,
          supplier_id: inv.supplier_id,
          created_by: ctx.userId,
        })
        if (mvErr) throw new Error(`Could not record the stock reversal for "${it.description}": ${mvErr.message}`)
      }

      // Remove the job-card part line this copy created, but only when no other
      // live invoice also points at it (the original copy keeps it).
      if (it.parts_request_id) {
        const { data: others } = await db
          .from("supplier_invoice_items")
          .select("id, supplier_invoices!inner(deleted_at)")
          .eq("parts_request_id", it.parts_request_id)
          .neq("invoice_id", id)
          .is("supplier_invoices.deleted_at", null)
          .limit(1)
        if (!others?.length) {
          await db.from("parts_requests").delete().eq("id", it.parts_request_id).eq("notes", billRef)
        }
      }
    }

    const { error: delErr } = await db
      .from("supplier_invoices")
      .update({ deleted_at: new Date().toISOString(), deleted_by: ctx.userId })
      .eq("id", id)
    if (delErr) throw new Error(delErr.message)

    // The duplicate copy's payment is a duplicate record too; remove it so the
    // supplier ledger and cash reports don't count the same bill paid twice.
    if (paymentCount > 0) {
      const { error: pdErr } = await db.from("payments").delete().eq("supplier_invoice_id", id)
      if (pdErr) throw new Error(`Invoice removed, but its payment could not be deleted: ${pdErr.message}`)
    }

    await logAction(ctx, "supplier_invoice_duplicate_deleted", "supplier_invoice", id, {
      payments_removed: paymentCount,
      payment_total: paymentTotal,
    })
    revalidatePath("/purchasing/payments")
    revalidatePath("/purchasing/invoices")
    revalidatePath("/inventory")
    return { ok: true }
  } catch (e) {
    return toActionError(e, "Could not delete the duplicate invoice.")
  }
}

/* ============================================================
   8. Owner: reopen / delete a confirmed invoice, create blank
   ============================================================ */
type ServiceDb = ReturnType<typeof createServiceClient>

async function recomputeQuotationTotals(db: ServiceDb, quotationId: string) {
  const { data: q } = await db
    .from("quotations")
    .select("vat_rate, vat_inclusive, quotation_items(kind, quantity, unit_price, labour_hours, labour_rate, discount)")
    .eq("id", quotationId)
    .single()
  if (!q) return
  const vatRate = n(q.vat_rate)
  const inclusive = Boolean(q.vat_inclusive)
  type Sums = { parts: number; labor: number; discount: number; vat: number }
  const sums = ((q.quotation_items as Partial<QuoteRow>[] | null) ?? []).reduce<Sums>(
    (acc, i) => {
      const hours = n(i.labour_hours)
      const rate = n(i.labour_rate)
      const gross = i.kind === "labor" ? (hours > 0 ? hours * rate : rate) : n(i.quantity) * n(i.unit_price)
      const discount = n(i.discount)
      const base = Math.max(0, gross - discount)
      const net = inclusive ? base / (1 + vatRate / 100) : base
      const vat = inclusive ? base - net : (base * vatRate) / 100
      const contrib = inclusive ? net : gross
      if (i.kind === "labor") acc.labor += contrib
      else acc.parts += contrib
      acc.discount += discount
      acc.vat += vat
      return acc
    },
    { parts: 0, labor: 0, discount: 0, vat: 0 },
  )
  const subtotal = inclusive ? sums.parts + sums.labor : sums.parts + sums.labor - sums.discount
  await db
    .from("quotations")
    .update({
      parts_total: sums.parts,
      labor_total: sums.labor,
      discount_total: sums.discount,
      subtotal,
      vat_amount: sums.vat,
      total: subtotal + sums.vat,
    })
    .eq("id", quotationId)
}

/**
 * Undo everything a confirmed invoice posted: stock it added, part lines and
 * car expenses it put on job cards, and the priced lines it added to the job
 * quotations. Parts requests that existed before the invoice go back to
 * "ordered" instead of being deleted.
 */
async function reverseInvoicePostings(db: ServiceDb, ctx: SessionContext, invoiceId: string, reason: string) {
  const { data: inv, error: invErr } = await db
    .from("supplier_invoices")
    .select("id, doc_number, invoice_number, supplier_id")
    .eq("id", invoiceId)
    .single()
  if (invErr || !inv) throw new Error(invErr?.message ?? "Invoice not found")

  const { data: items, error: itemsErr } = await db
    .from("supplier_invoice_items")
    .select("id, description, quantity, unit_cost, inventory_item_id, match_status, parts_request_id, job_id")
    .eq("invoice_id", invoiceId)
  if (itemsErr) throw new Error(itemsErr.message)

  const refs = [
    inv.invoice_number ? `Bill ${inv.invoice_number}` : "Supplier invoice",
    `Supplier invoice ${inv.invoice_number || inv.doc_number || ""}`.trim(),
  ]
  const reference = `${reason} ${inv.doc_number ?? `bill ${inv.invoice_number ?? ""}`}`.trim()
  const jobIds = new Set<string>()

  for (const it of items ?? []) {
    if (it.job_id) jobIds.add(it.job_id as string)
    if (it.match_status === "ignore" || it.match_status === "expense") continue
    const qty = n(it.quantity)
    if (it.inventory_item_id && qty > 0) {
      const { data: cur } = await db.from("inventory_items").select("quantity").eq("id", it.inventory_item_id).single()
      const onHand = Math.max(0, n(cur?.quantity))
      const removed = Math.min(qty, onHand)
      if (removed > 0) {
        const { error: qErr } = await db
          .from("inventory_items")
          .update({ quantity: onHand - removed, updated_at: new Date().toISOString() })
          .eq("id", it.inventory_item_id)
        if (qErr) throw new Error(`Could not reverse stock for "${it.description}": ${qErr.message}`)
        await db.from("stock_movements").insert({
          item_id: it.inventory_item_id,
          kind: "out",
          quantity: removed,
          unit_cost: n(it.unit_cost),
          reference,
          supplier_id: inv.supplier_id,
          created_by: ctx.userId,
        })
      }
    }

    if (it.parts_request_id) {
      const { data: pr } = await db
        .from("parts_requests")
        .select("id, job_id, notes")
        .eq("id", it.parts_request_id)
        .maybeSingle()
      if (pr) {
        if (pr.job_id) jobIds.add(pr.job_id as string)
        if (refs.includes((pr.notes as string | null) ?? "")) {
          await db.from("parts_requests").delete().eq("id", pr.id)
        } else {
          await db
            .from("parts_requests")
            .update({ status: "ordered", updated_at: new Date().toISOString() })
            .eq("id", pr.id)
        }
      }
      await db.from("supplier_invoice_items").update({ parts_request_id: null }).eq("id", it.id)
    }
  }

  // Car expenses posted from non-part lines.
  if (jobIds.size) {
    await db.from("car_expenses").delete().in("job_id", [...jobIds]).in("reference", refs)
  }

  // Priced part lines this invoice added to the job card quotations.
  for (const jobId of jobIds) {
    const { data: quotes } = await db.from("quotations").select("id").eq("job_id", jobId)
    for (const q of quotes ?? []) {
      let removed = false
      for (const r of refs) {
        const { data: gone } = await db
          .from("quotation_items")
          .delete()
          .eq("quotation_id", q.id)
          .eq("kind", "part")
          .ilike("detail", `%${r}`)
          .select("id")
        if (gone?.length) removed = true
      }
      if (removed) await recomputeQuotationTotals(db, q.id as string)
    }
  }
}

function requireOwner(ctx: SessionContext) {
  if (ctx.role !== "owner") throw new Error("Only the owner can edit or delete a confirmed invoice.")
}

/** Owner: put a confirmed invoice back to draft so every field can be edited. */
export async function reopenInvoiceForEdit(id: string): Promise<InvoiceActionResult> {
  try {
    const { ctx } = await guard()
    requireOwner(ctx)
    const db = createServiceClient()
    const { data: inv } = await db.from("supplier_invoices").select("status, deleted_at").eq("id", id).maybeSingle()
    if (!inv || inv.deleted_at) throw new Error("Invoice not found")
    if (inv.status === "draft") return { ok: true }
    if (inv.status !== "confirmed" && inv.status !== "quoted") throw new Error("This invoice cannot be edited.")

    await reverseInvoicePostings(db, ctx, id, "Reopened for edit")
    const { error } = await db
      .from("supplier_invoices")
      .update({ status: "draft", confirmed_by: null, confirmed_at: null, updated_at: new Date().toISOString() })
      .eq("id", id)
    if (error) throw new Error(error.message)

    await logAction(ctx, "supplier_invoice_reopened", "supplier_invoice", id)
    revalidatePath("/purchasing/invoices")
    revalidatePath("/inventory")
    return { ok: true }
  } catch (e) {
    return toActionError(e, "Could not reopen the invoice.")
  }
}

/** Owner: delete a confirmed invoice and undo its stock, job and payment records. */
export async function deleteConfirmedInvoice(
  id: string,
  opts: { removePayments?: boolean } = {},
): Promise<DeleteDuplicateResult> {
  try {
    const { ctx } = await guard()
    requireOwner(ctx)
    const db = createServiceClient()
    const { data: inv } = await db
      .from("supplier_invoices")
      .select("status, amount_paid, deleted_at")
      .eq("id", id)
      .maybeSingle()
    if (!inv || inv.deleted_at) return { ok: true }

    const { data: pays } = await db.from("payments").select("amount").eq("supplier_invoice_id", id)
    const paymentCount = pays?.length ?? 0
    const paymentTotal = (pays ?? []).reduce((t, p) => t + n(p.amount), 0)
    if (paymentCount > 0 && !opts.removePayments) {
      return { ok: false, error: "This invoice has payments recorded.", paymentCount, paymentTotal }
    }

    if (inv.status === "confirmed" || inv.status === "quoted") {
      await reverseInvoicePostings(db, ctx, id, "Deleted invoice")
    }
    const { error: delErr } = await db
      .from("supplier_invoices")
      .update({ deleted_at: new Date().toISOString(), deleted_by: ctx.userId })
      .eq("id", id)
    if (delErr) throw new Error(delErr.message)
    if (paymentCount > 0) {
      const { error: pdErr } = await db.from("payments").delete().eq("supplier_invoice_id", id)
      if (pdErr) throw new Error(`Invoice removed, but its payments could not be deleted: ${pdErr.message}`)
    }

    await logAction(ctx, "supplier_invoice_deleted_by_owner", "supplier_invoice", id, {
      payments_removed: paymentCount,
      payment_total: paymentTotal,
    })
    revalidatePath("/purchasing/payments")
    revalidatePath("/purchasing/invoices")
    revalidatePath("/inventory")
    return { ok: true }
  } catch (e) {
    return toActionError(e, "Could not delete the invoice.")
  }
}

/** Start a blank invoice to type in manually (no scan). */
export async function createBlankInvoice(): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  try {
    const { supabase, userId } = await guard()
    const { data, error } = await supabase
      .from("supplier_invoices")
      .insert({
        currency: "AED",
        subtotal: 0,
        discount_amount: 0,
        vat_amount: 0,
        total: 0,
        status: "draft",
        created_by: userId,
      })
      .select("id")
      .single()
    if (error) throw new Error(error.message)
    revalidatePath("/purchasing/invoices")
    return { ok: true, id: data.id as string }
  } catch (e) {
    return toActionError(e, "Could not create the invoice.")
  }
}
