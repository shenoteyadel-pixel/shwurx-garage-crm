import { market, nextId } from "./store"
import type { Channel, CrmSyncRecord, MarketNotification } from "./types"

/**
 * Notification fan-out. In-app messages are stored and shown immediately.
 * Email and WhatsApp go through adapters; in preview the adapters only record
 * what *would* be sent ("simulated") so no real customer is ever contacted.
 */
export interface ChannelAdapter {
  channel: Exclude<Channel, "in_app">
  provider: string
  /** Credentials exist on the project — used to show readiness in the admin view. */
  configured: boolean
  live: boolean
}

export function channelAdapters(env: Record<string, string | undefined> = process.env): ChannelAdapter[] {
  // Live sending stays off in preview, even when credentials exist.
  const live = env.PARTS_NETWORK_LIVE_NOTIFICATIONS === "true" && env.VERCEL_ENV === "production"
  return [
    { channel: "email", provider: "Resend", configured: !!env.RESEND_API_KEY, live },
    { channel: "whatsapp", provider: "360dialog WhatsApp", configured: !!env.D360_API_KEY, live },
  ]
}

function contactFor(orgId: string) {
  const reg = market().registrations.find((r) => r.orgId === orgId && r.status === "approved")
  return reg ? { email: reg.email, phone: reg.phone } : null
}

export function notifyOrg(orgId: string, msg: { subject: string; body: string; link?: string | null }, now = new Date().toISOString()): MarketNotification[] {
  const s = market()
  const contact = contactFor(orgId)
  const out: MarketNotification[] = [{ id: nextId("NT", 1), orgId, channel: "in_app", subject: msg.subject, body: msg.body, link: msg.link ?? null, delivery: "delivered", createdAt: now, readAt: null }]
  for (const a of channelAdapters()) {
    const to = a.channel === "email" ? contact?.email : contact?.phone
    out.push({
      id: nextId("NT", 1), orgId, channel: a.channel, subject: msg.subject,
      body: to ? `${msg.body}\n\nTo: ${to}` : `${msg.body}\n\n(No ${a.channel === "email" ? "email address" : "WhatsApp number"} on file)`,
      link: msg.link ?? null, delivery: "simulated", createdAt: now, readAt: null,
    })
  }
  s.notifications.unshift(...out)
  if (s.notifications.length > 2000) s.notifications.length = 2000
  return out
}

/**
 * CRM bridge. Marketplace events are queued for the CRM (job card link,
 * purchase order, supplier invoice, customer approval, stock receipt,
 * warranty certificate). In preview they are only queued — never written to
 * the live CRM tables.
 */
export function queueCrmSync(kind: CrmSyncRecord["kind"], orgId: string, ref: string, payload: Record<string, unknown>, now = new Date().toISOString()) {
  const s = market()
  if (s.crmOutbox.some((r) => r.kind === kind && r.ref === ref)) return
  s.crmOutbox.unshift({ id: nextId("CRM", 1), at: now, kind, orgId, ref, payload: JSON.stringify(payload).slice(0, 2000), status: "queued_preview" })
}

/** Licensed catalog / VIN providers. None are connected in preview. */
export function catalogProviders(env: Record<string, string | undefined> = process.env) {
  return [
    { id: "vin", name: "VIN decoding (CarsXE)", status: env.CARSXE_API_KEY ? "Credentials present — not called by the marketplace in preview" : "Not configured", usedFor: "Vehicle make, model, year, engine from VIN" },
    { id: "epc", name: "OEM electronic parts catalog (EPC)", status: "Needs a licensed provider contract (e.g. TecDoc / OEM EPC)", usedFor: "Part numbers, fitment, supersessions" },
    { id: "auth", name: "Manufacturer authenticity APIs", status: "Needs brand-specific agreements", usedFor: "Independent verification of serials / QR codes" },
    { id: "pay", name: "Marketplace payments & payouts", status: "Not connected — orders are recorded, no money moves", usedFor: "Escrow, supplier payouts, refunds" },
  ]
}
