import "server-only"
import { createServiceClient } from "@/lib/supabase/server"
import { esc, sendEmail, shell } from "@/lib/email"
import { unsubscribeToken } from "@/lib/trade/unsubscribe"

const BUYER_ROLES = ["workshop_owner", "parts_manager", "service_advisor"]
const SUPPLIER_ROLES = ["supplier_admin", "supplier_staff"]
const CUSTOMER_ROLES = ["customer"]

type Recipient = { userId: string; email: string; pref: AlertPref }

function siteUrl() {
  const raw = process.env.NEXT_PUBLIC_SITE_URL || (process.env.RESEND_EMAIL_DOMAIN ? `https://${process.env.RESEND_EMAIL_DOMAIN}` : "")
  return raw.replace(/\/$/, "")
}

function money(amount: number | string | null, currency: string) {
  const n = Number(amount ?? 0)
  return `${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`
}

function table(rows: [string, string][]) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:14px 0 4px">${rows
    .filter(([, v]) => v)
    .map(
      ([k, v]) =>
        `<tr><td style="padding:4px 12px 4px 0;color:#8b93a1;font-size:12px;text-transform:uppercase;letter-spacing:1px">${esc(k)}</td><td style="padding:4px 0;color:#ffffff;font-size:14px;font-weight:600">${esc(v)}</td></tr>`,
    )
    .join("")}</table>`
}

export type AlertPref = "new_requests" | "quotes" | "orders" | "reminders"

async function recipients(orgId: string | null, roles: string[], excludeUserId: string, pref: AlertPref): Promise<Recipient[]> {
  if (!orgId) return []
  const admin = createServiceClient()
  const { data } = await admin.from("pn_memberships").select("user_id, role").eq("org_id", orgId).in("role", roles)
  const candidates = [...new Set((data ?? []).map((m) => m.user_id as string))].filter((id) => id !== excludeUserId)
  if (!candidates.length) return []
  const { data: optedOut } = await admin.from("pn_market_alert_prefs").select("user_id").in("user_id", candidates).eq(pref, false)
  const off = new Set((optedOut ?? []).map((p) => p.user_id as string))
  const ids = candidates.filter((id) => !off.has(id)).slice(0, 25)
  const users = await Promise.all(ids.map((id) => admin.auth.admin.getUserById(id)))
  return users.flatMap((u) => (u.data.user?.email ? [{ userId: u.data.user.id, email: u.data.user.email, pref }] : []))
}

async function supplierOrg(supplierId: string) {
  const { data } = await createServiceClient().from("pn_suppliers").select("org_id, name").eq("id", supplierId).maybeSingle()
  return data as { org_id: string; name: string } | null
}

// Seeded test accounts use a domain with no mailbox; Resend's sink accepts the send without a bounce.
const TEST_DOMAIN = "@pn-test.swurx.app"
const TEST_SINK = "delivered@resend.dev"

const UNSUB_LABEL: Record<AlertPref, string> = {
  new_requests: "new request",
  quotes: "quote",
  orders: "order",
  reminders: "reminder",
}

function withUnsubscribe(html: string, r: Recipient) {
  const token = unsubscribeToken(r.userId, r.pref)
  if (!token) return { html, headers: undefined }
  const base = siteUrl()
  const pageUrl = `${base}/unsubscribe?t=${token}`
  const footer = `<p style="margin:10px 0 0;font-size:11px;color:#6b7280;text-align:center">
    <a href="${pageUrl}" style="color:#9ca3af;text-decoration:underline">Unsubscribe from ${UNSUB_LABEL[r.pref]} emails</a>
    &nbsp;·&nbsp;<a href="${base}/trade/settings/alerts" style="color:#9ca3af;text-decoration:underline">Manage email alerts</a></p>`
  return {
    html: html.replace("</td></tr></table></body>", `${footer}</td></tr></table></body>`),
    headers: {
      "List-Unsubscribe": `<${base}/api/unsubscribe?t=${token}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  }
}

async function deliver(list: Recipient[], key: string, subject: string, html: string) {
  const results = await Promise.all(
    list.map((r) => {
      const personal = withUnsubscribe(html, r)
      return sendEmail({
        to: r.email.toLowerCase().endsWith(TEST_DOMAIN) ? TEST_SINK : r.email,
        subject,
        html: personal.html,
        headers: personal.headers,
        idempotencyKey: `${key}-${r.userId}`.slice(0, 256),
      })
    }),
  )
  const failed = results.filter((x) => !x.sent).length
  if (failed) console.log(`[v0] trade alert "${subject}": ${failed}/${list.length} not sent`)
}

function vehicle(r: { make?: string | null; model?: string | null; model_year?: number | null }) {
  return [r.make, r.model, r.model_year].filter(Boolean).join(" ")
}

export async function notifyRequestMatched(requestId: string, actorUserId: string) {
  try {
    const admin = createServiceClient()
    const [{ data: r }, { data: lines }, { data: matches }] = await Promise.all([
      admin
        .from("pn_market_requests")
        .select("id, make, model, model_year, country, delivery_city, closes_at")
        .eq("id", requestId)
        .maybeSingle(),
      admin.from("pn_market_request_lines").select("description, quantity").eq("request_id", requestId).order("position"),
      admin.from("pn_market_matches").select("supplier_id, reasons").eq("request_id", requestId).is("declined_at", null).limit(50),
    ])
    if (!r || !matches?.length) return

    const parts = (lines ?? []).map((l) => `${l.description} × ${l.quantity}`)
    const partsHtml = `<ul style="margin:10px 0;padding-left:18px">${parts
      .slice(0, 10)
      .map((p) => `<li style="margin:2px 0">${esc(p)}</li>`)
      .join("")}${parts.length > 10 ? `<li>and ${parts.length - 10} more</li>` : ""}</ul>`
    const closes = r.closes_at
      ? new Date(r.closes_at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Dubai" }) + " (UAE time)"
      : ""
    const subject = `New parts request: ${vehicle(r)} — ${parts.length} part${parts.length === 1 ? "" : "s"}`

    for (const m of matches) {
      const sup = await supplierOrg(m.supplier_id)
      const to = await recipients(sup?.org_id ?? null, SUPPLIER_ROLES, actorUserId, "new_requests")
      if (!to.length) continue
      const reasons = ((m.reasons as string[] | null) ?? []).join(" · ")
      const html = shell(
        "A new request matches your business",
        `<p>A buyer needs parts for a <strong>${esc(vehicle(r))}</strong>.</p>
         ${partsHtml}
         ${table([
           ["Deliver to", [r.delivery_city, r.country].filter(Boolean).join(", ")],
           ["Quotes close", closes],
           ["Why you", reasons],
         ])}
         <p style="margin-top:14px">Send your quote before it closes. You can also decline if you can't supply it.</p>`,
        { label: "Send a quote", url: `${siteUrl()}/trade/requests/${r.id}` },
        "You get this email because your business is a verified supplier on SWURX Trade.",
      )
      await deliver(to, `trade-match-${r.id}-${m.supplier_id}`, subject, html)
    }
  } catch (e) {
    console.log("[v0] notifyRequestMatched failed:", (e as Error).message)
  }
}

export async function notifyQuoteSent(quoteId: string, actorUserId: string) {
  try {
    const admin = createServiceClient()
    const { data: q } = await admin
      .from("pn_market_quotes")
      .select("id, version, request_id, line_id, supplier_id, brand, quality, unit_price, quantity, delivery_fee, currency, lead_time_days")
      .eq("id", quoteId)
      .maybeSingle()
    if (!q) return
    const [{ data: r }, { data: line }, sup] = await Promise.all([
      admin.from("pn_market_requests").select("id, buyer_org_id, make, model, model_year").eq("id", q.request_id).maybeSingle(),
      admin.from("pn_market_request_lines").select("description").eq("id", q.line_id).maybeSingle(),
      supplierOrg(q.supplier_id),
    ])
    if (!r) return
    const revised = q.version > 1
    const to = await recipients(r.buyer_org_id, [...BUYER_ROLES, ...CUSTOMER_ROLES], actorUserId, "quotes")
    const part = line?.description ?? "a part"
    const subject = `${revised ? "Updated quote" : "New quote"} for ${part} — ${vehicle(r)}`
    const html = shell(
      revised ? "A supplier updated their quote" : "You have a new quote",
      `<p><strong>${esc(sup?.name ?? "A supplier")}</strong> ${revised ? "changed their quote" : "sent a quote"} for your ${esc(vehicle(r))} request.</p>
       ${table([
         ["Part", part],
         ["Brand", `${q.brand} (${String(q.quality).replace(/_/g, " ")})`],
         ["Price", `${money(q.unit_price, q.currency)} × ${q.quantity}`],
         ["Delivery", money(q.delivery_fee, q.currency)],
         ["Lead time", q.lead_time_days ? `${q.lead_time_days} day(s)` : "Same day"],
       ])}
       <p style="margin-top:14px">Compare all quotes and accept the best one to create a purchase order.</p>`,
      { label: "Compare quotes", url: `${siteUrl()}/trade/requests/${r.id}` },
      "You get this email because your business is on SWURX Trade.",
    )
    await deliver(to, `trade-quote-${q.id}-v${q.version}`, subject, html)
  } catch (e) {
    console.log("[v0] notifyQuoteSent failed:", (e as Error).message)
  }
}

type OrderRow = {
  id: string
  po_number: string
  status: string
  version: number
  buyer_org_id: string
  customer_org_id: string | null
  supplier_id: string
  total: number
  currency: string
  shipment: { carrier?: string; trackingRef?: string } | null
}

async function loadOrder(orderId: string) {
  const { data } = await createServiceClient()
    .from("pn_market_orders")
    .select("id, po_number, status, version, buyer_org_id, customer_org_id, supplier_id, total, currency, shipment")
    .eq("id", orderId)
    .maybeSingle()
  return data as OrderRow | null
}

function orderLink(id: string) {
  return { label: "Open the order", url: `${siteUrl()}/trade/orders/${id}` }
}

export async function notifyOrdersCreated(orderIds: string[], actorUserId: string) {
  try {
    for (const id of orderIds) {
      const o = await loadOrder(id)
      if (!o) continue
      const sup = await supplierOrg(o.supplier_id)
      const details = table([
        ["PO number", o.po_number],
        ["Total", money(o.total, o.currency)],
      ])
      const footnote = "You get this email because your business is on SWURX Trade."

      if (o.status === "pending_customer_approval") {
        const customers = await recipients(o.customer_org_id, CUSTOMER_ROLES, actorUserId, "orders")
        await deliver(
          customers,
          `trade-order-${o.id}-approve`,
          `Please approve parts order ${o.po_number}`,
          shell(
            "Your workshop needs your approval",
            `<p>Your workshop picked parts from <strong>${esc(sup?.name ?? "a supplier")}</strong> for your car. Please review and approve the order so it can be placed.</p>${details}`,
            orderLink(o.id),
            footnote,
          ),
        )
      }

      const suppliers = await recipients(sup?.org_id ?? null, SUPPLIER_ROLES, actorUserId, "orders")
      const waiting = o.status === "pending_customer_approval"
      await deliver(
        suppliers,
        `trade-order-${o.id}-created`,
        `${waiting ? "Quote accepted" : "New purchase order"} ${o.po_number}`,
        shell(
          waiting ? "Your quote was accepted" : "You have a new purchase order",
          waiting
            ? `<p>The buyer accepted your quote. The order is waiting for the vehicle owner's approval. We'll email you when it's placed.</p>${details}`
            : `<p>The buyer accepted your quote and placed a purchase order. Please confirm it so they know it's on the way.</p>${details}`,
          orderLink(o.id),
          footnote,
        ),
      )
    }
  } catch (e) {
    console.log("[v0] notifyOrdersCreated failed:", (e as Error).message)
  }
}

const ORDER_COPY: Record<string, { title: string; body: string; to: ("buyer" | "supplier" | "customer")[] }> = {
  customer_approve: { title: "Order approved and placed", body: "The vehicle owner approved this order. It's now placed.", to: ["buyer", "supplier"] },
  customer_decline: { title: "Order declined by the vehicle owner", body: "The vehicle owner declined this order. The parts are open for quotes again.", to: ["buyer", "supplier"] },
  confirm: { title: "Supplier confirmed your order", body: "The supplier confirmed this order and is preparing it.", to: ["buyer"] },
  ship: { title: "Your parts are on the way", body: "The supplier shipped this order.", to: ["buyer"] },
  receive: { title: "Buyer received the parts", body: "The buyer marked this order as delivered.", to: ["supplier"] },
  complete: { title: "Order completed", body: "The buyer marked this order as completed.", to: ["supplier"] },
  cancel: { title: "Order cancelled", body: "This order was cancelled. The parts are open for quotes again.", to: ["buyer", "supplier", "customer"] },
}

export async function notifyOrderAction(orderId: string, action: string, actorUserId: string) {
  try {
    const copy = ORDER_COPY[action]
    if (!copy) return
    const o = await loadOrder(orderId)
    if (!o) return
    const sup = await supplierOrg(o.supplier_id)
    const groups = await Promise.all(
      copy.to.map((side) =>
        side === "buyer"
          ? recipients(o.buyer_org_id, BUYER_ROLES, actorUserId, "orders")
          : side === "supplier"
            ? recipients(sup?.org_id ?? null, SUPPLIER_ROLES, actorUserId, "orders")
            : recipients(o.customer_org_id, CUSTOMER_ROLES, actorUserId, "orders"),
      ),
    )
    const seen = new Set<string>()
    const to = groups.flat().filter((r) => !seen.has(r.userId) && seen.add(r.userId))
    const rows: [string, string][] = [
      ["PO number", o.po_number],
      ["Supplier", sup?.name ?? ""],
      ["Total", money(o.total, o.currency)],
    ]
    if (action === "ship") rows.push(["Carrier", o.shipment?.carrier ?? ""], ["Tracking", o.shipment?.trackingRef ?? ""])
    await deliver(
      to,
      `trade-order-${o.id}-v${o.version}-${action}`,
      `${copy.title} — ${o.po_number}`,
      shell(copy.title, `<p>${esc(copy.body)}</p>${table(rows)}`, orderLink(o.id), "You get this email because your business is on SWURX Trade."),
    )
  } catch (e) {
    console.log("[v0] notifyOrderAction failed:", (e as Error).message)
  }
}

export const REMINDER_WINDOW_HOURS = 6

export async function sendQuoteClosingReminders() {
  const admin = createServiceClient()
  const now = new Date()
  const until = new Date(now.getTime() + REMINDER_WINDOW_HOURS * 3600_000)
  const { data: requests, error } = await admin
    .from("pn_market_requests")
    .select("id, make, model, model_year, delivery_city, country, closes_at")
    .in("status", ["open", "partially_awarded"])
    .gt("closes_at", now.toISOString())
    .lte("closes_at", until.toISOString())
    .limit(200)
  if (error) throw new Error(error.message)

  let reminded = 0
  for (const r of requests ?? []) {
    const [{ data: matches }, { data: quoted }, { data: lines }] = await Promise.all([
      admin.from("pn_market_matches").select("supplier_id").eq("request_id", r.id).is("declined_at", null).is("reminded_at", null),
      admin.from("pn_market_quotes").select("supplier_id").eq("request_id", r.id).in("status", ["active", "accepted"]),
      admin.from("pn_market_request_lines").select("description, quantity").eq("request_id", r.id).order("position"),
    ])
    const hasQuoted = new Set((quoted ?? []).map((q) => q.supplier_id as string))
    const pending = (matches ?? []).map((m) => m.supplier_id as string).filter((id) => !hasQuoted.has(id))
    if (!pending.length) continue

    const hoursLeft = Math.max(1, Math.round((new Date(r.closes_at).getTime() - now.getTime()) / 3600_000))
    const closes =
      new Date(r.closes_at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Dubai" }) +
      " (UAE time)"
    const parts = (lines ?? []).map((l) => `${l.description} × ${l.quantity}`)
    const subject = `Quotes close in ${hoursLeft}h: ${vehicle(r)}`

    for (const supplierId of pending) {
      // Claim the reminder first so overlapping cron runs never email the same supplier twice.
      const { data: claimed } = await admin
        .from("pn_market_matches")
        .update({ reminded_at: now.toISOString() })
        .eq("request_id", r.id)
        .eq("supplier_id", supplierId)
        .is("reminded_at", null)
        .select("supplier_id")
      if (!claimed?.length) continue

      const sup = await supplierOrg(supplierId)
      const to = await recipients(sup?.org_id ?? null, SUPPLIER_ROLES, "", "reminders")
      if (!to.length) continue
      const html = shell(
        "Quotes close soon",
        `<p>You haven't quoted on this <strong>${esc(vehicle(r))}</strong> request yet. Quotes close in about ${hoursLeft} hour${hoursLeft === 1 ? "" : "s"}.</p>
         ${table([
           ["Parts", parts.slice(0, 5).join(", ") + (parts.length > 5 ? ` +${parts.length - 5} more` : "")],
           ["Deliver to", [r.delivery_city, r.country].filter(Boolean).join(", ")],
           ["Quotes close", closes],
         ])}`,
        { label: "Send a quote", url: `${siteUrl()}/trade/requests/${r.id}` },
        "You get this email because your business matched this request on SWURX Trade.",
      )
      await deliver(to, `quote-reminder-${r.id}-${supplierId}`, subject, html)
      reminded++
    }
  }
  return { requests: requests?.length ?? 0, reminded }
}

const BUYER_READY_LOOKBACK_HOURS = 48

export async function sendBuyerQuotesReady() {
  const admin = createServiceClient()
  const now = new Date()
  const since = new Date(now.getTime() - BUYER_READY_LOOKBACK_HOURS * 3600_000)
  const { data: requests, error } = await admin
    .from("pn_market_requests")
    .select("id, buyer_org_id, created_by, make, model, model_year, currency, closes_at")
    .in("status", ["open", "partially_awarded"])
    .is("buyer_reminded_at", null)
    .gt("closes_at", since.toISOString())
    .limit(200)
  if (error) throw new Error(error.message)

  let notified = 0
  for (const r of requests ?? []) {
    const [{ data: lines }, { data: matches }, { data: quotes }] = await Promise.all([
      admin.from("pn_market_request_lines").select("id, description, awarded_quote_id").eq("request_id", r.id),
      admin.from("pn_market_matches").select("supplier_id, declined_at").eq("request_id", r.id),
      admin
        .from("pn_market_quotes")
        .select("line_id, supplier_id, unit_price, quantity")
        .eq("request_id", r.id)
        .eq("status", "active")
        .gt("valid_until", now.toISOString()),
    ])
    const openLines = new Set((lines ?? []).filter((l) => !l.awarded_quote_id).map((l) => l.id as string))
    const usable = (quotes ?? []).filter((q) => openLines.has(q.line_id as string))
    if (!usable.length) continue

    const closed = new Date(r.closes_at).getTime() <= now.getTime()
    const quotedBy = new Set((quotes ?? []).map((q) => q.supplier_id as string))
    const allReplied = (matches ?? []).every((m) => m.declined_at || quotedBy.has(m.supplier_id as string))
    if (!closed && !allReplied) continue

    // Claim first so overlapping cron runs never email the buyer twice.
    const { data: claimed } = await admin
      .from("pn_market_requests")
      .update({ buyer_reminded_at: now.toISOString() })
      .eq("id", r.id)
      .is("buyer_reminded_at", null)
      .select("id")
    if (!claimed?.length) continue

    const to = await recipients(r.buyer_org_id, BUYER_ROLES, "", "reminders")
    if (!to.length) continue

    const suppliers = new Set(usable.map((q) => q.supplier_id as string)).size
    const coveredLines = new Set(usable.map((q) => q.line_id as string)).size
    const cheapest = new Map<string, number>()
    for (const q of usable) {
      const total = Number(q.unit_price) * Number(q.quantity)
      const prev = cheapest.get(q.line_id as string)
      if (prev === undefined || total < prev) cheapest.set(q.line_id as string, total)
    }
    const lowest = [...cheapest.values()].reduce((a, b) => a + b, 0)

    const subject = `Your quotes are ready: ${vehicle(r)}`
    const html = shell(
      "Your quotes are ready",
      `<p>${closed ? "Quoting has closed" : "Every matched supplier has replied"} on your <strong>${esc(vehicle(r))}</strong> request. Compare the quotes and pick the ones you want.</p>
       ${table([
         ["Quotes", `${usable.length} from ${suppliers} supplier${suppliers === 1 ? "" : "s"}`],
         ["Parts covered", `${coveredLines} of ${openLines.size}`],
         ["Lowest parts total", `${money(lowest, r.currency)} + delivery & VAT`],
       ])}
       <p style="margin-top:14px">Quotes stay valid for a limited time, so choose soon to lock in these prices.</p>`,
      { label: "Compare quotes", url: `${siteUrl()}/trade/requests/${r.id}` },
      "You get this email because your business raised this parts request on SWURX Trade.",
    )
    await deliver(to, `buyer-quotes-ready-${r.id}`, subject, html)
    notified++
  }
  return { checked: requests?.length ?? 0, notified }
}

const EXPIRY_WINDOW_HOURS = 24

export async function sendBuyerQuotesExpiring() {
  const admin = createServiceClient()
  const now = new Date()
  const until = new Date(now.getTime() + EXPIRY_WINDOW_HOURS * 3600_000)
  const { data: expiring, error } = await admin
    .from("pn_market_quotes")
    .select("request_id")
    .eq("status", "active")
    .gt("valid_until", now.toISOString())
    .lte("valid_until", until.toISOString())
    .limit(1000)
  if (error) throw new Error(error.message)
  const requestIds = [...new Set((expiring ?? []).map((q) => q.request_id as string))]
  if (!requestIds.length) return { checked: 0, notified: 0 }

  const { data: requests } = await admin
    .from("pn_market_requests")
    .select("id, buyer_org_id, make, model, model_year, currency")
    .in("id", requestIds.slice(0, 200))
    .in("status", ["open", "partially_awarded"])
    .is("expiry_reminded_at", null)

  let notified = 0
  for (const r of requests ?? []) {
    const [{ data: lines }, { data: quotes }] = await Promise.all([
      admin.from("pn_market_request_lines").select("id, awarded_quote_id").eq("request_id", r.id),
      admin
        .from("pn_market_quotes")
        .select("line_id, supplier_id, valid_until")
        .eq("request_id", r.id)
        .eq("status", "active")
        .gt("valid_until", now.toISOString())
        .lte("valid_until", until.toISOString()),
    ])
    const openLines = new Set((lines ?? []).filter((l) => !l.awarded_quote_id).map((l) => l.id as string))
    const soon = (quotes ?? []).filter((q) => openLines.has(q.line_id as string))
    if (!soon.length) continue

    // Claim first so overlapping cron runs never email the buyer twice.
    const { data: claimed } = await admin
      .from("pn_market_requests")
      .update({ expiry_reminded_at: now.toISOString() })
      .eq("id", r.id)
      .is("expiry_reminded_at", null)
      .select("id")
    if (!claimed?.length) continue

    const to = await recipients(r.buyer_org_id, BUYER_ROLES, "", "reminders")
    if (!to.length) continue

    const first = soon.reduce((min, q) => Math.min(min, new Date(q.valid_until as string).getTime()), Infinity)
    const hoursLeft = Math.max(1, Math.round((first - now.getTime()) / 3600_000))
    const suppliers = new Set(soon.map((q) => q.supplier_id as string)).size

    const subject = `Quotes expire soon: ${vehicle(r)}`
    const html = shell(
      "Your quotes expire soon",
      `<p>Some quotes on your <strong>${esc(vehicle(r))}</strong> request stop being valid in about <strong>${hoursLeft} hour${hoursLeft === 1 ? "" : "s"}</strong>. After that the supplier must quote again and the price may change.</p>
       ${table([
         ["Expiring quotes", `${soon.length} from ${suppliers} supplier${suppliers === 1 ? "" : "s"}`],
         ["Parts still open", String(openLines.size)],
         ["First expiry", new Date(first).toUTCString().replace(" GMT", " UTC")],
       ])}`,
      { label: "Review quotes", url: `${siteUrl()}/trade/requests/${r.id}` },
      "You get this email because your business raised this parts request on SWURX Trade.",
    )
    await deliver(to, `buyer-quotes-expiring-${r.id}`, subject, html)
    notified++
  }
  return { checked: requests?.length ?? 0, notified }
}
