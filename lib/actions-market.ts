"use server"

import { createHash } from "node:crypto"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { requireNetworkActor, audit, denyAndLog } from "@/lib/parts-network/server"
import { withLock } from "@/lib/parts-network/demo-store"
import { authorize, type NetworkAction } from "@/lib/parts-network/access"
import { RateLimiter } from "@/lib/parts-network/security"
import { market, supplierForOrg } from "@/lib/parts-network/market/store"
import {
  MarketError, acceptQuotes, applyOrderAction, cancelRequest, createRequest, decideRegistration,
  recordInspection, recordInstallation, submitQuote, submitRegistration, verifyBrandAuthorisation, withdrawQuote,
  type OrderAction,
} from "@/lib/parts-network/market/engine"
import { importInventory, parseCsv } from "@/lib/parts-network/market/inventory"
import type { NetworkActor } from "@/lib/parts-network/types"

type Result<T = undefined> = { ok: true; message?: string; data?: T } | { ok: false; error: string }

const limiter = new RateLimiter(40, 60_000)
const QUALITY = z.enum(["genuine", "oem_supplier", "aftermarket", "used"])
const MAX_PHOTO_BYTES = 1_500_000
const MAX_DOC_BYTES = 5_000_000

async function guard(action: NetworkAction | null) {
  const { actor } = await requireNetworkActor()
  const rl = limiter.check(actor.userId)
  if (!rl.allowed) throw new MarketError("forbidden", `Too many requests. Try again in ${Math.ceil(rl.retryAfterMs / 1000)}s.`)
  if (action) {
    const a = authorize(actor, action, null)
    if (!a.ok) {
      denyAndLog(actor, action, "-", a.reason)
      throw new MarketError("forbidden", a.reason === "mfa" ? "This action needs a verified MFA session." : "Your role can't do this.")
    }
  }
  return actor
}

function fail(e: unknown, actor?: NetworkActor, action?: string): Result<never> {
  if (e instanceof MarketError) {
    if (actor && e.code === "forbidden") audit(actor, "access.denied", action ?? "-", e.message)
    return { ok: false, error: e.message }
  }
  if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message ?? "Invalid input." }
  console.log("[v0] market action error:", (e as Error)?.message)
  return { ok: false, error: "Something went wrong." }
}

function refresh() {
  revalidatePath("/parts-network", "layout")
}

/** Checks magic bytes so a renamed executable can't pass as an image/PDF. */
function sniff(buf: Buffer): "image/jpeg" | "image/png" | "image/webp" | "application/pdf" | null {
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg"
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png"
  if (buf.subarray(0, 4).toString() === "RIFF" && buf.subarray(8, 12).toString() === "WEBP") return "image/webp"
  if (buf.subarray(0, 5).toString() === "%PDF-") return "application/pdf"
  return null
}

/* ─────────────── Registration & approval ─────────────── */

const RegSchema = z.object({
  kind: z.enum(["customer", "garage", "supplier", "distributor"]),
  businessName: z.string().trim().min(2, "Business or full name is required.").max(120),
  contactName: z.string().trim().min(2, "Contact name is required.").max(80),
  email: z.string().trim().email("Enter a valid email.").max(160),
  phone: z.string().trim().regex(/^\+?[0-9 ]{8,16}$/, "Enter a valid phone number, e.g. +971 50 123 4567."),
  city: z.string().trim().min(2).max(60),
  tradeLicence: z.string().trim().max(40).optional().transform((v) => v || null),
  licenceExpiry: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")).transform((v) => v || null),
  brands: z.string().max(300).optional().transform((v) => (v ?? "").split(",").map((b) => b.trim()).filter(Boolean).slice(0, 20)),
})

export async function registerAccount(fd: FormData): Promise<Result<{ id: string }>> {
  let actor: NetworkActor | undefined
  try {
    actor = await guard(null)
    const input = RegSchema.parse(Object.fromEntries(["kind", "businessName", "contactName", "email", "phone", "city", "tradeLicence", "licenceExpiry", "brands"].map((k) => [k, fd.get(k) ?? undefined])))
    let licenceDocument = null
    const file = fd.get("licenceDocument")
    if (file instanceof File && file.size > 0) {
      if (file.size > MAX_DOC_BYTES) throw new MarketError("invalid", "The licence document must be under 5 MB.")
      const buf = Buffer.from(await file.arrayBuffer())
      const mime = sniff(buf)
      if (!mime) throw new MarketError("invalid", "The licence document must be a PDF, JPG, PNG or WebP file.")
      licenceDocument = { sha256: createHash("sha256").update(buf).digest("hex"), mime, bytes: buf.length }
    }
    const reg = await withLock("market:registration", () => submitRegistration({ ...input, licenceDocument }, actor!.userId))
    audit(actor, "registration.submitted", reg.id, `${reg.kind} · ${reg.businessName}`)
    refresh()
    return { ok: true, message: "Registration submitted. A SWURX administrator will review it.", data: { id: reg.id } }
  } catch (e) {
    return fail(e, actor, "registration")
  }
}

const publicLimiter = new RateLimiter(5, 60 * 60_000)
const PublicRegSchema = RegSchema.extend({ kind: z.enum(["garage", "supplier", "distributor"]) })

/**
 * Public business sign-up (no login). Only business kinds are accepted, the
 * caller is rate limited by IP, and the record is always created as "pending"
 * so nothing is activated until a SWURX administrator approves it.
 */
export async function registerBusinessPublic(fd: FormData): Promise<Result<{ id: string }>> {
  try {
    if (String(fd.get("website") ?? "").length > 0) return { ok: true, message: "Registration submitted.", data: { id: "-" } }
    const { headers } = await import("next/headers")
    const h = await headers()
    const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || "unknown"
    if (!publicLimiter.check(`public-reg:${ip}`).allowed) throw new MarketError("forbidden", "Too many registrations from this connection. Please try again later.")

    const input = PublicRegSchema.parse(Object.fromEntries(["kind", "businessName", "contactName", "email", "phone", "city", "tradeLicence", "licenceExpiry", "brands"].map((k) => [k, fd.get(k) ?? undefined])))
    if (!input.tradeLicence) throw new MarketError("invalid", "A trade licence number is required.")
    if (!input.licenceExpiry) throw new MarketError("invalid", "The trade licence expiry date is required.")
    let licenceDocument = null
    const file = fd.get("licenceDocument")
    if (file instanceof File && file.size > 0) {
      if (file.size > MAX_DOC_BYTES) throw new MarketError("invalid", "The licence document must be under 5 MB.")
      const buf = Buffer.from(await file.arrayBuffer())
      const mime = sniff(buf)
      if (!mime) throw new MarketError("invalid", "The licence document must be a PDF, JPG, PNG or WebP file.")
      licenceDocument = { sha256: createHash("sha256").update(buf).digest("hex"), mime, bytes: buf.length }
    }
    const reg = await withLock("market:registration", () => submitRegistration({ ...input, licenceDocument }, "Public registration"))
    refresh()
    return { ok: true, message: "Registration submitted. A SWURX administrator will review it.", data: { id: reg.id } }
  } catch (e) {
    return fail(e)
  }
}

export async function decideRegistrationAction(id: string, decision: "approved" | "rejected", note: string): Promise<Result> {
  let actor: NetworkActor | undefined
  try {
    actor = await guard("supplier.approve")
    const cleanNote = z.string().trim().max(300).parse(note)
    if (decision === "rejected" && cleanNote.length < 5) throw new MarketError("invalid", "Give a reason when rejecting.")
    const reg = await withLock(`market:reg:${id}`, () => decideRegistration(id, decision, actor!, cleanNote))
    audit(actor, `registration.${decision}`, id, reg.orgId ? `org ${reg.orgId}` : cleanNote)
    refresh()
    return { ok: true, message: decision === "approved" ? `Approved. You can now switch to "${reg.contactName}" in the persona menu.` : "Registration rejected." }
  } catch (e) {
    return fail(e, actor, id)
  }
}

export async function verifyBrandAction(supplierId: string, brand: string): Promise<Result> {
  let actor: NetworkActor | undefined
  try {
    actor = await guard("supplier.approve")
    verifyBrandAuthorisation(supplierId, z.string().trim().min(1).max(60).parse(brand), actor)
    audit(actor, "supplier.brand_verified", supplierId, brand)
    refresh()
    return { ok: true, message: `${brand} authorisation marked as document-verified.` }
  } catch (e) {
    return fail(e, actor, supplierId)
  }
}

/* ─────────────── Parts requests ─────────────── */

const LineSchema = z.object({
  description: z.string().trim().max(160),
  oemNumber: z.string().trim().max(40).nullable(),
  quantity: z.number().int().min(1, "Quantity must be at least 1.").max(50, "Maximum 50 per line."),
  qualities: z.array(QUALITY).max(4),
  notes: z.string().trim().max(300),
})

const RequestSchema = z.object({
  idempotencyKey: z.string().uuid(),
  jobCardId: z.string().trim().max(40).nullable(),
  customerOrgId: z.string().max(40).nullable(),
  vehicle: z.object({
    vin: z.string().trim().max(17).nullable(),
    make: z.string().trim().max(40),
    model: z.string().trim().max(40),
    year: z.number().int().min(1950).max(2028).nullable(),
    engine: z.string().trim().max(40).nullable(),
  }),
  lines: z.array(LineSchema).min(1, "Add at least one part.").max(20, "Maximum 20 parts per request."),
})

export async function createRequestAction(fd: FormData): Promise<Result<{ id: string }>> {
  let actor: NetworkActor | undefined
  try {
    actor = await guard("request.create")
    const input = RequestSchema.parse(JSON.parse(String(fd.get("payload") ?? "{}")))
    if (input.customerOrgId && !market().orgs.some((o) => o.id === input.customerOrgId && o.type === "customer")) throw new MarketError("invalid", "Unknown customer.")
    const photos: { sha256: string; mime: string; bytes: number; dataUrl: string }[] = []
    for (const f of fd.getAll("photos").slice(0, 4)) {
      if (!(f instanceof File) || f.size === 0) continue
      if (f.size > MAX_PHOTO_BYTES) throw new MarketError("invalid", "Each photo must be under 1.5 MB.")
      const buf = Buffer.from(await f.arrayBuffer())
      const mime = sniff(buf)
      if (!mime || mime === "application/pdf") throw new MarketError("invalid", "Photos must be JPG, PNG or WebP.")
      photos.push({ sha256: createHash("sha256").update(buf).digest("hex"), mime, bytes: buf.length, dataUrl: `data:${mime};base64,${buf.toString("base64")}` })
    }
    const { request, reused } = await withLock(`market:req:${actor.orgId}`, () =>
      createRequest({ ...input, photos, lines: input.lines.map((l) => ({ ...l, oemNumber: l.oemNumber || null })) }, actor!),
    )
    if (!reused) audit(actor, "request.created", request.id, `${request.lines.length} line(s), matched ${request.matches.length} supplier(s)`)
    refresh()
    return { ok: true, message: reused ? "This request was already submitted." : `Request sent to ${request.matches.length} matched supplier(s).`, data: { id: request.id } }
  } catch (e) {
    return fail(e, actor, "request")
  }
}

export async function cancelRequestAction(id: string): Promise<Result> {
  let actor: NetworkActor | undefined
  try {
    actor = await guard("request.create")
    await withLock(`market:request:${id}`, () => cancelRequest(id, actor!))
    audit(actor, "request.cancelled", id)
    refresh()
    return { ok: true, message: "Request cancelled." }
  } catch (e) {
    return fail(e, actor, id)
  }
}

/* ─────────────── Quotations ─────────────── */

const QuoteSchema = z.object({
  requestId: z.string().max(40),
  lineId: z.string().max(40),
  partNumber: z.string().trim().min(2).max(40),
  brand: z.string().trim().min(1).max(60),
  quality: QUALITY,
  unitPrice: z.number().positive("Price must be above 0.").max(1_000_000),
  deliveryFee: z.number().min(0).max(10_000),
  warrantyMonths: z.number().int().min(0).max(120),
  availability: z.enum(["in_stock", "to_order", "backorder"]),
  leadTimeDays: z.number().int().min(0).max(120),
  inventoryItemId: z.string().max(40).nullable(),
  notes: z.string().trim().max(300),
})

export async function submitQuoteAction(raw: unknown): Promise<Result> {
  let actor: NetworkActor | undefined
  try {
    actor = await guard("quote.create")
    const input = QuoteSchema.parse(raw)
    const { quote, revised } = await withLock(`market:request:${input.requestId}`, () => submitQuote(input, actor!))
    audit(actor, revised ? "quote.revised" : "quote.submitted", quote.id, `${input.requestId}/${input.lineId} AED ${quote.unitPrice}`)
    refresh()
    return { ok: true, message: revised ? "Quotation updated." : "Quotation submitted." }
  } catch (e) {
    return fail(e, actor, "quote")
  }
}

export async function withdrawQuoteAction(id: string): Promise<Result> {
  let actor: NetworkActor | undefined
  try {
    actor = await guard("quote.create")
    const q = market().quotes.find((x) => x.id === id)
    await withLock(`market:request:${q?.requestId ?? id}`, () => withdrawQuote(id, actor!))
    audit(actor, "quote.withdrawn", id)
    refresh()
    return { ok: true, message: "Quotation withdrawn." }
  } catch (e) {
    return fail(e, actor, id)
  }
}

export async function acceptQuotesAction(requestId: string, quoteIds: string[]): Promise<Result<{ orders: string[] }>> {
  let actor: NetworkActor | undefined
  try {
    actor = await guard("quote.accept")
    const ids = z.array(z.string().max(40)).min(1, "Select at least one quotation.").max(20).parse(quoteIds)
    const orders = await withLock(`market:request:${requestId}`, () => acceptQuotes(requestId, ids, actor!))
    audit(actor, "quote.accepted", requestId, orders.map((o) => o.poNumber).join(", "))
    refresh()
    return { ok: true, message: `${orders.length} purchase order(s) created.`, data: { orders: orders.map((o) => o.id) } }
  } catch (e) {
    return fail(e, actor, requestId)
  }
}

/* ─────────────── Orders ─────────────── */

const OrderActionSchema: z.ZodType<OrderAction> = z.discriminatedUnion("type", [
  z.object({ type: z.literal("customer_approve") }),
  z.object({ type: z.literal("customer_decline"), reason: z.string().trim().min(3, "Give a reason.").max(300) }),
  z.object({ type: z.literal("confirm") }),
  z.object({ type: z.literal("invoice") }),
  z.object({ type: z.literal("ship"), carrier: z.string().trim().min(2).max(60), trackingRef: z.string().trim().min(3).max(60), eta: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable() }),
  z.object({ type: z.literal("receive"), result: z.enum(["correct", "incorrect"]), note: z.string().trim().max(300), serials: z.record(z.string(), z.array(z.string().trim().max(60)).max(50)) }),
  z.object({ type: z.literal("cancel"), reason: z.string().trim().min(3, "Give a reason.").max(300) }),
])

export async function orderAction(orderId: string, raw: unknown, expectedVersion: number): Promise<Result> {
  let actor: NetworkActor | undefined
  try {
    actor = await guard("order.view")
    const action = OrderActionSchema.parse(raw)
    const o = await withLock(`market:order:${orderId}`, () => applyOrderAction(orderId, action, actor!, expectedVersion))
    audit(actor, `order.${action.type}`, o.poNumber, o.status)
    refresh()
    return { ok: true, message: `Order ${o.poNumber}: ${o.status.replace(/_/g, " ")}.` }
  } catch (e) {
    return fail(e, actor, orderId)
  }
}

export async function inspectPassportAction(passportId: string, passed: boolean, note: string): Promise<Result> {
  let actor: NetworkActor | undefined
  try {
    actor = await guard("install.record")
    await withLock(`passport:${passportId}`, () => recordInspection(passportId, passed, z.string().trim().max(300).parse(note), actor!))
    audit(actor, "passport.inspected", passportId, passed ? "passed" : "failed")
    refresh()
    return { ok: true, message: passed ? "Inspection recorded as passed." : "Inspection recorded as failed." }
  } catch (e) {
    return fail(e, actor, passportId)
  }
}

const InstallSchema = z.object({
  vin: z.string().trim().length(17, "VIN must be 17 characters."),
  mileageKm: z.number().int().min(0).max(2_000_000),
  technician: z.string().trim().min(2).max(80),
  at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
})

export async function installPassportAction(passportId: string, raw: unknown): Promise<Result> {
  let actor: NetworkActor | undefined
  try {
    actor = await guard("install.record")
    const input = InstallSchema.parse(raw)
    if (input.at > new Date().toISOString().slice(0, 10)) throw new MarketError("invalid", "Installation date can't be in the future.")
    const p = await withLock(`passport:${passportId}`, () => recordInstallation(passportId, { ...input, vin: input.vin.toUpperCase(), at: `${input.at}T12:00:00.000Z` }, actor!))
    audit(actor, "passport.installed", passportId, `${p.certificates.length} warranty certificate(s) issued`)
    refresh()
    return { ok: true, message: `Installed. ${p.certificates.length} warranty certificate(s) activated.` }
  } catch (e) {
    return fail(e, actor, passportId)
  }
}

/* ─────────────── Inventory ─────────────── */

export async function importInventoryAction(fd: FormData): Promise<Result<{ created: number; updated: number; unchanged: number; errors: { row: number; message: string }[] }>> {
  let actor: NetworkActor | undefined
  try {
    actor = await guard("inventory.manage")
    const supplier = supplierForOrg(actor.orgId)
    if (!supplier) throw new MarketError("forbidden", "Only supplier organisations have inventory.")
    const dryRun = fd.get("dryRun") === "true"
    let table: string[][] = []
    const file = fd.get("file")
    const pasted = String(fd.get("text") ?? "")
    if (file instanceof File && file.size > 0) {
      if (file.size > 2_000_000) throw new MarketError("invalid", "File must be under 2 MB.")
      const name = file.name.toLowerCase()
      const buf = Buffer.from(await file.arrayBuffer())
      if (name.endsWith(".xlsx") || name.endsWith(".xls")) {
        const XLSX = await import("xlsx")
        const wb = XLSX.read(buf, { type: "buffer" })
        const ws = wb.Sheets[wb.SheetNames[0]]
        table = (XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: "" }) as unknown[][]).map((r) => r.map((c) => String(c ?? "")))
      } else if (name.endsWith(".csv") || file.type === "text/csv") {
        table = parseCsv(buf.toString("utf8"))
      } else throw new MarketError("invalid", "Upload a .csv or .xlsx file.")
    } else if (pasted.trim()) {
      if (pasted.length > 2_000_000) throw new MarketError("invalid", "Text is too large.")
      table = parseCsv(pasted)
    } else throw new MarketError("invalid", "Choose a file or paste CSV rows.")
    const report = await withLock(`market:inventory:${supplier.id}`, () => importInventory(table, supplier.id, new Date().toISOString(), dryRun))
    if (!dryRun) {
      audit(actor, "inventory.imported", supplier.id, `+${report.created} ~${report.updated} =${report.unchanged} !${report.errors.length}`)
      refresh()
    }
    return { ok: true, data: report, message: dryRun ? "Preview only — nothing saved." : "Import complete." }
  } catch (e) {
    return fail(e, actor, "inventory")
  }
}

export async function adjustStockAction(itemId: string, quantity: number, unitPrice: number): Promise<Result> {
  let actor: NetworkActor | undefined
  try {
    actor = await guard("inventory.manage")
    const q = z.number().int().min(0).max(100_000).parse(quantity)
    const p = z.number().positive().max(1_000_000).parse(unitPrice)
    const supplier = supplierForOrg(actor.orgId)
    await withLock(`market:inventory:${supplier?.id}`, () => {
      const item = market().inventory.find((i) => i.id === itemId)
      if (!item || !supplier || item.supplierId !== supplier.id) throw new MarketError("not_found", "Item not found.")
      if (q < item.reserved) throw new MarketError("invalid", `${item.reserved} unit(s) are reserved by open orders.`)
      item.quantity = q
      item.unitPrice = Math.round(p * 100) / 100
      item.updatedAt = new Date().toISOString()
    })
    audit(actor, "inventory.adjusted", itemId, `qty ${q} · AED ${p}`)
    refresh()
    return { ok: true, message: "Stock updated." }
  } catch (e) {
    return fail(e, actor, itemId)
  }
}

/* ─────────────── Notifications & settings ─────────────── */

export async function markNotificationsRead(): Promise<Result> {
  try {
    const actor = await guard(null)
    const now = new Date().toISOString()
    for (const n of market().notifications) if (n.orgId === actor.orgId && !n.readAt) n.readAt = now
    refresh()
    return { ok: true }
  } catch (e) {
    return fail(e)
  }
}

const ConfigSchema = z.object({
  commissionsEnabled: z.boolean(),
  defaultCommissionPct: z.number().min(0).max(25),
  membershipsEnabled: z.boolean(),
  quoteWindowHours: z.number().int().min(1).max(168),
  plans: z.array(z.object({ id: z.string().regex(/^[a-z0-9-]{2,20}$/), name: z.string().trim().min(2).max(40), monthlyFee: z.number().min(0).max(100_000), commissionPct: z.number().min(0).max(25), maxActiveQuotes: z.number().int().min(1).max(100_000).nullable() })).max(6),
  supplierPlans: z.record(z.string().max(40), z.string().max(20)),
})

export async function updateMarketConfig(raw: unknown): Promise<Result> {
  let actor: NetworkActor | undefined
  try {
    actor = await guard("market.configure")
    const input = ConfigSchema.parse(raw)
    const planIds = new Set(input.plans.map((p) => p.id))
    if (planIds.size !== input.plans.length) throw new MarketError("invalid", "Plan IDs must be unique.")
    const s = market()
    for (const [sid, pid] of Object.entries(input.supplierPlans)) {
      if (!s.suppliers.some((x) => x.id === sid)) throw new MarketError("invalid", "Unknown supplier.")
      if (pid && !planIds.has(pid)) throw new MarketError("invalid", "Unknown plan.")
    }
    const before = JSON.stringify({ c: s.config.commissionsEnabled, p: s.config.defaultCommissionPct, m: s.config.membershipsEnabled })
    s.config = { ...input, supplierPlans: Object.fromEntries(Object.entries(input.supplierPlans).filter(([, v]) => v)), updatedAt: new Date().toISOString(), updatedBy: actor.name }
    audit(actor, "market.config_updated", "config", `${before} → commissions ${input.commissionsEnabled ? "on" : "off"} ${input.defaultCommissionPct}% · memberships ${input.membershipsEnabled ? "on" : "off"}`)
    refresh()
    return { ok: true, message: "Settings saved. They apply to new orders only." }
  } catch (e) {
    return fail(e, actor, "config")
  }
}
