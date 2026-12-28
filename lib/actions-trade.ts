"use server"

import { cookies } from "next/headers"
import { revalidatePath } from "next/cache"
import { after } from "next/server"
import { z } from "zod"
import { notifyOrderAction, notifyOrdersCreated, notifyQuoteSent, notifyRequestMatched } from "@/lib/trade/notify"
import { createClient } from "@/lib/supabase/server"
import { RateLimiter } from "@/lib/parts-network/security"
import { getTradeActor, TRADE_ORG_COOKIE } from "@/lib/trade/live"

export type TradeResult<T = undefined> = { ok: true; message?: string; data?: T } | { ok: false; error: string }

const limiter = new RateLimiter(40, 60_000)

const ERRORS: Record<string, string> = {
  not_authenticated: "Please sign in again.",
  not_allowed: "Your role can't do this.",
  not_found: "Not found, or you don't have access.",
  invalid_lines: "Add between 1 and 20 parts.",
  invalid_customer: "Pick a valid customer.",
  not_open: "This request is no longer open.",
  closed: "This request is closed for quotes.",
  line_awarded: "This part has already been awarded.",
  invalid_quality: "Pick a valid part quality.",
  quality_not_accepted: "The buyer didn't ask for this quality.",
  invalid_stock: "That stock item isn't yours.",
  already_accepted: "This quote was already accepted and can't be changed.",
  invalid_selection: "Pick at least one quote.",
  quote_unavailable: "One of the quotes is no longer available. Refresh and try again.",
  one_per_line: "Pick only one quote per part.",
  stale: "Someone else updated this order. Refresh and try again.",
}

function friendly(message: string | undefined): string {
  if (!message) return "Something went wrong."
  for (const [code, text] of Object.entries(ERRORS)) if (message.includes(code)) return text
  if (message.includes("check constraint") || message.includes("invalid input")) return "Some details are invalid. Check the form and try again."
  console.log("[v0] trade rpc error:", message)
  return "Something went wrong."
}

async function begin() {
  const actor = await getTradeActor()
  if (!actor) return { error: "Please sign in with a marketplace account." as const }
  const rl = limiter.check(actor.userId)
  if (!rl.allowed) return { error: `Too many requests. Try again in ${Math.ceil(rl.retryAfterMs / 1000)}s.` }
  return { actor, supabase: await createClient() }
}

function refresh() {
  revalidatePath("/trade", "layout")
}

const uuid = z.string().uuid()
const QUALITIES = ["genuine", "oem_supplier", "aftermarket", "used", "refurbished"] as const

export async function switchTradeOrg(orgId: string): Promise<TradeResult> {
  const actor = await getTradeActor()
  if (!actor || !actor.memberships.some((m) => m.orgId === orgId)) return { ok: false, error: "Not found." }
  ;(await cookies()).set(TRADE_ORG_COOKIE, orgId, { httpOnly: true, sameSite: "lax", secure: true, path: "/trade" })
  refresh()
  return { ok: true }
}

const LineSchema = z.object({
  description: z.string().trim().min(2, "Describe each part.").max(300),
  oemNumber: z.string().trim().max(60).optional().default(""),
  quantity: z.coerce.number().int().min(1).max(100),
  qualities: z.array(z.enum(QUALITIES)).max(5).default([]),
  notes: z.string().trim().max(1000).optional().default(""),
})

const RequestSchema = z.object({
  customerOrgId: z.string().uuid().nullable().optional(),
  vin: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^([A-HJ-NPR-Z0-9]{17})?$/, "VIN must be 17 characters (no I, O or Q).")
    .optional()
    .default(""),
  make: z.string().trim().min(1, "Make is required.").max(60),
  model: z.string().trim().min(1, "Model is required.").max(80),
  year: z.coerce.number().int().min(1950).max(2100).nullable().optional(),
  engine: z.string().trim().max(80).optional().default(""),
  country: z.enum(["AE", "SA", "OM", "BH", "QA", "KW"]),
  city: z.string().trim().max(80).optional().default(""),
  lines: z.array(LineSchema).min(1, "Add at least one part.").max(20),
  idempotencyKey: z.string().min(8).max(100),
})

export async function createTradeRequest(input: unknown): Promise<TradeResult<{ id: string }>> {
  const ctx = await begin()
  if ("error" in ctx) return { ok: false, error: ctx.error! }
  const parsed = RequestSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." }
  const v = parsed.data
  if (!["buyer", "customer"].includes(ctx.actor.side)) return { ok: false, error: "Only workshops and customers can raise requests." }

  const { data, error } = await ctx.supabase.rpc("pn_market_create_request", {
    p_buyer_org: ctx.actor.active.orgId,
    p_customer_org: ctx.actor.side === "buyer" ? (v.customerOrgId ?? null) : null,
    p_vin: v.vin,
    p_make: v.make,
    p_model: v.model,
    p_year: v.year ?? null,
    p_engine: v.engine,
    p_country: v.country,
    p_city: v.city,
    p_lines: v.lines,
    p_idem: v.idempotencyKey,
  })
  if (error) return { ok: false, error: friendly(error.message) }
  const created = data as { id: string; reused?: boolean }
  if (!created.reused) {
    const actorId = ctx.actor.userId
    after(() => notifyRequestMatched(created.id, actorId))
  }
  refresh()
  return { ok: true, message: "Request sent to matching suppliers.", data: { id: created.id } }
}

export async function cancelTradeRequest(requestId: string): Promise<TradeResult> {
  const ctx = await begin()
  if ("error" in ctx) return { ok: false, error: ctx.error! }
  if (!uuid.safeParse(requestId).success) return { ok: false, error: "Not found." }
  const { error } = await ctx.supabase.rpc("pn_market_cancel_request", { p_request: requestId })
  if (error) return { ok: false, error: friendly(error.message) }
  refresh()
  return { ok: true, message: "Request cancelled." }
}

export async function declineTradeMatch(requestId: string): Promise<TradeResult> {
  const ctx = await begin()
  if ("error" in ctx) return { ok: false, error: ctx.error! }
  if (!uuid.safeParse(requestId).success) return { ok: false, error: "Not found." }
  const { error } = await ctx.supabase.rpc("pn_market_decline_match", { p_request: requestId })
  if (error) return { ok: false, error: friendly(error.message) }
  refresh()
  return { ok: true, message: "Request declined." }
}

const QuoteSchema = z.object({
  lineId: z.string().uuid(),
  partNumber: z.string().trim().min(1, "Part number is required.").max(60),
  brand: z.string().trim().min(1, "Brand is required.").max(60),
  quality: z.enum(QUALITIES),
  unitPrice: z.coerce.number().min(0).max(10_000_000),
  deliveryFee: z.coerce.number().min(0).max(100_000).default(0),
  warrantyMonths: z.coerce.number().int().min(0).max(120).default(0),
  availability: z.enum(["in_stock", "to_order", "backorder"]),
  leadTimeDays: z.coerce.number().int().min(0).max(365).default(0),
  notes: z.string().trim().max(1000).optional().default(""),
})

export async function submitTradeQuote(input: unknown): Promise<TradeResult> {
  const ctx = await begin()
  if ("error" in ctx) return { ok: false, error: ctx.error! }
  const parsed = QuoteSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." }
  const { lineId, ...q } = parsed.data
  const { data, error } = await ctx.supabase.rpc("pn_market_submit_quote", { p_line: lineId, p_q: q })
  if (error) return { ok: false, error: friendly(error.message) }
  refresh()
  const result = data as { id: string; revised: boolean }
  const actorId = ctx.actor.userId
  after(() => notifyQuoteSent(result.id, actorId))
  return { ok: true, message: result.revised ? "Quote updated." : "Quote sent." }
}

export async function withdrawTradeQuote(quoteId: string): Promise<TradeResult> {
  const ctx = await begin()
  if ("error" in ctx) return { ok: false, error: ctx.error! }
  if (!uuid.safeParse(quoteId).success) return { ok: false, error: "Not found." }
  const { error } = await ctx.supabase.rpc("pn_market_withdraw_quote", { p_quote: quoteId })
  if (error) return { ok: false, error: friendly(error.message) }
  refresh()
  return { ok: true, message: "Quote withdrawn." }
}

export async function acceptTradeQuotes(requestId: string, quoteIds: string[]): Promise<TradeResult<{ orders: string[] }>> {
  const ctx = await begin()
  if ("error" in ctx) return { ok: false, error: ctx.error! }
  const ids = z.array(uuid).min(1, "Pick at least one quote.").max(20).safeParse(quoteIds)
  if (!uuid.safeParse(requestId).success || !ids.success) return { ok: false, error: "Pick at least one quote." }
  const { data, error } = await ctx.supabase.rpc("pn_market_accept_quotes", { p_request: requestId, p_quotes: ids.data })
  if (error) return { ok: false, error: friendly(error.message) }
  refresh()
  const orders = (data as string[]) ?? []
  const actorId = ctx.actor.userId
  after(() => notifyOrdersCreated(orders, actorId))
  return { ok: true, message: orders.length > 1 ? `${orders.length} purchase orders created.` : "Purchase order created.", data: { orders } }
}

const ActionSchema = z.object({
  orderId: z.string().uuid(),
  action: z.enum(["customer_approve", "customer_decline", "confirm", "ship", "receive", "complete", "cancel"]),
  version: z.number().int().min(1),
  payload: z
    .object({
      note: z.string().trim().max(300).optional(),
      reason: z.string().trim().max(300).optional(),
      carrier: z.string().trim().max(60).optional(),
      trackingRef: z.string().trim().max(60).optional(),
      eta: z.string().datetime({ offset: true }).optional().or(z.literal("")),
      result: z.enum(["ok", "damaged", "wrong_part", "short"]).optional(),
    })
    .default({}),
})

export async function tradeOrderAction(input: unknown): Promise<TradeResult> {
  const ctx = await begin()
  if ("error" in ctx) return { ok: false, error: ctx.error! }
  const parsed = ActionSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." }
  const v = parsed.data
  if (v.action === "ship" && !v.payload.carrier) return { ok: false, error: "Enter the carrier." }
  if (v.action === "receive" && !v.payload.result) return { ok: false, error: "Say how the parts arrived." }
  const { error } = await ctx.supabase.rpc("pn_market_order_action", { p_order: v.orderId, p_action: v.action, p_version: v.version, p_payload: v.payload })
  if (error) return { ok: false, error: friendly(error.message) }
  refresh()
  const actorId = ctx.actor.userId
  after(() => notifyOrderAction(v.orderId, v.action, actorId))
  return { ok: true, message: "Order updated." }
}
