import "server-only"
import { createHmac, timingSafeEqual } from "node:crypto"
import { createServiceClient } from "@/lib/supabase/server"

export const UNSUB_PREFS = ["new_requests", "quotes", "orders", "reminders"] as const
export type UnsubPref = (typeof UNSUB_PREFS)[number]
export type UnsubScope = UnsubPref | "all"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function key(): Buffer | null {
  const secret = process.env.CRON_SECRET
  if (!secret) return null
  // Derived key keeps unsubscribe signatures separate from the cron bearer secret.
  return createHmac("sha256", secret).update("trade-alert-unsubscribe:v1").digest()
}

function sign(payload: string, k: Buffer) {
  return createHmac("sha256", k).update(payload).digest("base64url")
}

export function unsubscribeToken(userId: string, pref: UnsubPref): string | null {
  const k = key()
  if (!k || !UUID.test(userId)) return null
  const payload = Buffer.from(`${userId}:${pref}`).toString("base64url")
  return `${payload}.${sign(payload, k)}`
}

export function readUnsubscribeToken(token: string | null | undefined): { userId: string; pref: UnsubPref } | null {
  const k = key()
  if (!k || !token || token.length > 300) return null
  const [payload, sig] = token.split(".")
  if (!payload || !sig) return null
  const expected = Buffer.from(sign(payload, k))
  const given = Buffer.from(sig)
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null
  const [userId, pref] = Buffer.from(payload, "base64url").toString().split(":")
  if (!UUID.test(userId ?? "") || !(UNSUB_PREFS as readonly string[]).includes(pref ?? "")) return null
  return { userId, pref: pref as UnsubPref }
}

export async function applyUnsubscribe(userId: string, scope: UnsubScope): Promise<boolean> {
  const off = scope === "all" ? Object.fromEntries(UNSUB_PREFS.map((p) => [p, false])) : { [scope]: false }
  const { error } = await createServiceClient()
    .from("pn_market_alert_prefs")
    .upsert({ user_id: userId, ...off, updated_at: new Date().toISOString() }, { onConflict: "user_id" })
  if (error) console.log("[v0] unsubscribe failed:", error.message)
  return !error
}
