import "server-only"
import { cache } from "react"
import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"

export const TRADE_ORG_COOKIE = "trade_org"

export type TradeSide = "buyer" | "supplier" | "customer" | "admin"

export interface TradeMembership {
  orgId: string
  orgName: string
  orgType: "workshop" | "supplier" | "customer" | "swurx"
  role: string
}

export interface TradeActor {
  userId: string
  email: string
  memberships: TradeMembership[]
  active: TradeMembership
  side: TradeSide
  supplier: { id: string; name: string; verified: boolean } | null
}

function sideFor(m: TradeMembership): TradeSide {
  if (m.role === "swurx_admin") return "admin"
  if (m.orgType === "supplier") return "supplier"
  if (m.orgType === "customer") return "customer"
  return "buyer"
}

/** Resolves the signed-in marketplace member. All reads below run under the user's own session, so RLS scopes every row. */
export const getTradeActor = cache(async (): Promise<TradeActor | null> => {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return null

  const { data: rows } = await supabase
    .from("pn_memberships")
    .select("org_id, role, pn_organizations(name, type)")
    .eq("user_id", user.id)
  const memberships: TradeMembership[] = (rows ?? []).map((r) => {
    const org = (Array.isArray(r.pn_organizations) ? r.pn_organizations[0] : r.pn_organizations) as { name: string; type: TradeMembership["orgType"] } | null
    return { orgId: r.org_id, role: r.role, orgName: org?.name ?? "Organisation", orgType: org?.type ?? "workshop" }
  })
  if (memberships.length === 0) return null

  const wanted = (await cookies()).get(TRADE_ORG_COOKIE)?.value
  const active = memberships.find((m) => m.orgId === wanted) ?? memberships[0]

  let supplier: TradeActor["supplier"] = null
  if (active.orgType === "supplier") {
    const { data } = await supabase.from("pn_suppliers").select("id, name, trade_licence_status").eq("org_id", active.orgId).maybeSingle()
    if (data) supplier = { id: data.id, name: data.name, verified: data.trade_licence_status === "verified" }
  }
  return { userId: user.id, email: user.email ?? "", memberships, active, side: sideFor(active), supplier }
})

export async function requireTradeActor(): Promise<TradeActor> {
  const actor = await getTradeActor()
  if (!actor) redirect("/trade/welcome")
  return actor
}

export interface RequestRow {
  id: string
  make: string
  model: string
  modelYear: number | null
  vin: string | null
  country: string
  currency: string
  city: string | null
  status: string
  closesAt: string
  createdAt: string
  lineCount: number
  quoteCount: number
}

export async function listRequests(actor: TradeActor): Promise<RequestRow[]> {
  const supabase = await createClient()
  let q = supabase
    .from("pn_market_requests")
    .select("id, make, model, model_year, vin, country, currency, delivery_city, status, closes_at, created_at, pn_market_request_lines(count), pn_market_quotes(count)")
    .order("created_at", { ascending: false })
    .limit(100)
  if (actor.side === "buyer") q = q.eq("buyer_org_id", actor.active.orgId)
  if (actor.side === "customer") q = q.or(`buyer_org_id.eq.${actor.active.orgId},customer_org_id.eq.${actor.active.orgId}`)
  const { data, error } = await q
  if (error) throw new Error(error.message)
  return (data ?? []).map((r) => ({
    id: r.id,
    make: r.make,
    model: r.model,
    modelYear: r.model_year,
    vin: r.vin,
    country: r.country,
    currency: r.currency,
    city: r.delivery_city,
    status: r.status,
    closesAt: r.closes_at,
    createdAt: r.created_at,
    lineCount: (r.pn_market_request_lines as unknown as { count: number }[])?.[0]?.count ?? 0,
    quoteCount: (r.pn_market_quotes as unknown as { count: number }[])?.[0]?.count ?? 0,
  }))
}

export interface InboxRow extends RequestRow {
  reasons: string[]
  notifiedAt: string
  quotedLines: number
}

export async function supplierInbox(actor: TradeActor): Promise<InboxRow[]> {
  if (!actor.supplier) return []
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("pn_market_matches")
    .select("reasons, notified_at, declined_at, pn_market_requests!inner(id, make, model, model_year, vin, country, currency, delivery_city, status, closes_at, created_at, pn_market_request_lines(count))")
    .eq("supplier_id", actor.supplier.id)
    .is("declined_at", null)
    .order("notified_at", { ascending: false })
    .limit(100)
  if (error) throw new Error(error.message)

  const { data: mine } = await supabase.from("pn_market_quotes").select("request_id, line_id, status").eq("supplier_id", actor.supplier.id)
  const quoted = new Map<string, Set<string>>()
  for (const q of mine ?? []) {
    if (q.status === "withdrawn") continue
    if (!quoted.has(q.request_id)) quoted.set(q.request_id, new Set())
    quoted.get(q.request_id)!.add(q.line_id)
  }

  const now = Date.now()
  return (data ?? [])
    .map((m) => {
      const r = (Array.isArray(m.pn_market_requests) ? m.pn_market_requests[0] : m.pn_market_requests) as Record<string, unknown>
      return {
        id: r.id as string,
        make: r.make as string,
        model: r.model as string,
        modelYear: r.model_year as number | null,
        vin: r.vin as string | null,
        country: r.country as string,
        currency: r.currency as string,
        city: r.delivery_city as string | null,
        status: r.status as string,
        closesAt: r.closes_at as string,
        createdAt: r.created_at as string,
        lineCount: (r.pn_market_request_lines as { count: number }[])?.[0]?.count ?? 0,
        quoteCount: 0,
        reasons: m.reasons ?? [],
        notifiedAt: m.notified_at,
        quotedLines: quoted.get(r.id as string)?.size ?? 0,
      }
    })
    .filter((r) => ["open", "partially_awarded"].includes(r.status) && Date.parse(r.closesAt) > now)
}

export interface QuoteRow {
  id: string
  lineId: string
  supplierId: string
  supplierName: string
  partNumber: string
  brand: string
  quality: string
  unitPrice: number
  quantity: number
  deliveryFee: number
  currency: string
  warrantyMonths: number
  availability: string
  leadTimeDays: number
  notes: string
  status: string
  validUntil: string
  version: number
}

export interface LineRow {
  id: string
  position: number
  description: string
  oemNumber: string | null
  quantity: number
  qualities: string[]
  notes: string
  awardedQuoteId: string | null
  quotes: QuoteRow[]
}

export interface RequestDetail extends Omit<RequestRow, "lineCount" | "quoteCount"> {
  engine: string | null
  buyerOrgId: string
  customerOrgId: string | null
  lines: LineRow[]
  matchCount: number
  myMatch: { reasons: string[]; declinedAt: string | null } | null
}

export async function getRequest(actor: TradeActor, id: string): Promise<RequestDetail | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  const supabase = await createClient()
  const { data: r } = await supabase
    .from("pn_market_requests")
    .select("id, make, model, model_year, vin, engine, country, currency, delivery_city, status, closes_at, created_at, buyer_org_id, customer_org_id")
    .eq("id", id)
    .maybeSingle()
  if (!r) return null

  const [{ data: lines }, { data: quotes }, { data: matches }] = await Promise.all([
    supabase.from("pn_market_request_lines").select("*").eq("request_id", id).order("position"),
    supabase.from("pn_market_quotes").select("*, pn_suppliers(name)").eq("request_id", id).order("unit_price"),
    supabase.from("pn_market_matches").select("supplier_id, reasons, declined_at").eq("request_id", id),
  ])

  const quoteRows: QuoteRow[] = (quotes ?? []).map((q) => ({
    id: q.id,
    lineId: q.line_id,
    supplierId: q.supplier_id,
    supplierName: ((Array.isArray(q.pn_suppliers) ? q.pn_suppliers[0] : q.pn_suppliers) as { name: string } | null)?.name ?? "Supplier",
    partNumber: q.part_number,
    brand: q.brand,
    quality: q.quality,
    unitPrice: Number(q.unit_price),
    quantity: q.quantity,
    deliveryFee: Number(q.delivery_fee),
    currency: q.currency,
    warrantyMonths: q.warranty_months,
    availability: q.availability,
    leadTimeDays: q.lead_time_days,
    notes: q.notes,
    status: q.status,
    validUntil: q.valid_until,
    version: q.version,
  }))

  const mine = actor.supplier ? (matches ?? []).find((m) => m.supplier_id === actor.supplier!.id) : null
  return {
    id: r.id,
    make: r.make,
    model: r.model,
    modelYear: r.model_year,
    vin: r.vin,
    engine: r.engine,
    country: r.country,
    currency: r.currency,
    city: r.delivery_city,
    status: r.status,
    closesAt: r.closes_at,
    createdAt: r.created_at,
    buyerOrgId: r.buyer_org_id,
    customerOrgId: actor.side === "supplier" ? null : r.customer_org_id,
    matchCount: (matches ?? []).filter((m) => !m.declined_at).length,
    myMatch: mine ? { reasons: mine.reasons ?? [], declinedAt: mine.declined_at } : null,
    lines: (lines ?? []).map((l) => ({
      id: l.id,
      position: l.position,
      description: l.description,
      oemNumber: l.oem_number,
      quantity: l.quantity,
      qualities: l.qualities ?? [],
      notes: l.notes,
      awardedQuoteId: l.awarded_quote_id,
      quotes: quoteRows.filter((q) => q.lineId === l.id),
    })),
  }
}

export interface OrderRow {
  id: string
  poNumber: string
  requestId: string
  supplierName: string
  currency: string
  total: number
  status: string
  createdAt: string
  estimatedDeliveryAt: string | null
}

export async function listOrders(actor: TradeActor): Promise<OrderRow[]> {
  const supabase = await createClient()
  let q = supabase
    .from("pn_market_orders")
    .select("id, po_number, request_id, currency, total, status, created_at, estimated_delivery_at, pn_suppliers(name)")
    .order("created_at", { ascending: false })
    .limit(100)
  if (actor.side === "supplier" && actor.supplier) q = q.eq("supplier_id", actor.supplier.id)
  else if (actor.side === "buyer") q = q.eq("buyer_org_id", actor.active.orgId)
  else if (actor.side === "customer") q = q.eq("customer_org_id", actor.active.orgId)
  const { data, error } = await q
  if (error) throw new Error(error.message)
  return (data ?? []).map((o) => ({
    id: o.id,
    poNumber: o.po_number,
    requestId: o.request_id,
    supplierName: ((Array.isArray(o.pn_suppliers) ? o.pn_suppliers[0] : o.pn_suppliers) as { name: string } | null)?.name ?? "Supplier",
    currency: o.currency,
    total: Number(o.total),
    status: o.status,
    createdAt: o.created_at,
    estimatedDeliveryAt: o.estimated_delivery_at,
  }))
}

export interface OrderDetail extends OrderRow {
  subtotal: number
  deliveryFee: number
  vat: number
  vin: string | null
  version: number
  buyerOrgId: string
  customerOrgId: string | null
  supplierId: string
  shipment: { carrier?: string; trackingRef?: string; eta?: string; at?: string } | null
  receipt: { result?: string; note?: string; at?: string } | null
  lines: { id: string; description: string; partNumber: string; brand: string; quality: string; quantity: number; unitPrice: number; warrantyMonths: number }[]
  events: { id: number; kind: string; note: string; at: string }[]
}

export async function getOrder(id: string): Promise<OrderDetail | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  const supabase = await createClient()
  const { data: o } = await supabase.from("pn_market_orders").select("*, pn_suppliers(name)").eq("id", id).maybeSingle()
  if (!o) return null
  const [{ data: lines }, { data: events }] = await Promise.all([
    supabase.from("pn_market_order_lines").select("id, description, part_number, brand, quality, quantity, unit_price, warranty_months").eq("order_id", id),
    supabase.from("pn_market_order_events").select("id, kind, note, at").eq("order_id", id).order("at"),
  ])
  return {
    id: o.id,
    poNumber: o.po_number,
    requestId: o.request_id,
    supplierName: ((Array.isArray(o.pn_suppliers) ? o.pn_suppliers[0] : o.pn_suppliers) as { name: string } | null)?.name ?? "Supplier",
    currency: o.currency,
    total: Number(o.total),
    subtotal: Number(o.subtotal),
    deliveryFee: Number(o.delivery_fee),
    vat: Number(o.vat),
    status: o.status,
    createdAt: o.created_at,
    estimatedDeliveryAt: o.estimated_delivery_at,
    vin: o.vin,
    version: o.version,
    buyerOrgId: o.buyer_org_id,
    customerOrgId: o.customer_org_id,
    supplierId: o.supplier_id,
    shipment: o.shipment,
    receipt: o.receipt,
    lines: (lines ?? []).map((l) => ({
      id: l.id,
      description: l.description,
      partNumber: l.part_number,
      brand: l.brand,
      quality: l.quality,
      quantity: l.quantity,
      unitPrice: Number(l.unit_price),
      warrantyMonths: l.warranty_months,
    })),
    events: events ?? [],
  }
}

/** Mirrors the transitions in `pn_market_order_action`, so the UI only offers steps the database will accept. */
export function allowedOrderActions(o: OrderDetail, actor: TradeActor): string[] {
  const role = actor.active.role
  const isSupplier = actor.supplier?.id === o.supplierId && ["supplier_admin", "supplier_staff"].includes(role)
  const isBuyer = actor.active.orgId === o.buyerOrgId && ["workshop_owner", "parts_manager", "service_advisor", "technician"].includes(role)
  const isCustomer = actor.active.orgId === o.customerOrgId && role === "customer"
  const out: string[] = []
  if (isCustomer && o.status === "pending_customer_approval") out.push("customer_approve", "customer_decline")
  if (isSupplier && o.status === "placed") out.push("confirm")
  if (isSupplier && o.status === "confirmed") out.push("ship")
  if (isBuyer && o.status === "shipped") out.push("receive")
  if (isBuyer && o.status === "delivered") out.push("complete")
  if ((isBuyer || isSupplier) && ["pending_customer_approval", "placed"].includes(o.status)) out.push("cancel")
  else if (isBuyer && o.status === "confirmed") out.push("cancel")
  return out
}

export async function customerOrgs(): Promise<{ id: string; name: string }[]> {
  const supabase = await createClient()
  const { data } = await supabase.from("pn_organizations").select("id, name").eq("type", "customer").order("name")
  return data ?? []
}
