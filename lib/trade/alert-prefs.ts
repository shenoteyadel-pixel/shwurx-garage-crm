import "server-only"
import { createClient } from "@/lib/supabase/server"
import type { TradeSide } from "@/lib/trade/live"

export const ALERT_KEYS = ["new_requests", "quotes", "orders", "reminders"] as const
export type AlertKey = (typeof ALERT_KEYS)[number]
export type AlertPrefs = Record<AlertKey, boolean>

export const ALERT_COPY: Record<AlertKey, { label: string; hint: Record<TradeSide, string> }> = {
  new_requests: {
    label: "New matching requests",
    hint: {
      supplier: "When a buyer posts a request that matches your parts and area.",
      buyer: "When a request matches your organisation.",
      customer: "When a request matches your organisation.",
      admin: "When a request matches a supplier you belong to.",
    },
  },
  quotes: {
    label: "New quotes",
    hint: {
      supplier: "When a quote is sent on a request you follow.",
      buyer: "When a supplier sends a quote on one of your requests.",
      customer: "When a supplier sends a quote on one of your requests.",
      admin: "When a quote is sent on a request you follow.",
    },
  },
  orders: {
    label: "Order updates",
    hint: {
      supplier: "New purchase orders, cancellations, and delivery confirmations.",
      buyer: "Order confirmations, dispatch, delivery, and cancellations.",
      customer: "Order confirmations, dispatch, and delivery.",
      admin: "Every status change on orders you take part in.",
    },
  },
  reminders: {
    label: "Reminders",
    hint: {
      supplier: "A heads-up before a request you haven't quoted on closes.",
      buyer: "When quotes are ready to compare, and before quotes expire.",
      customer: "When quotes are ready to compare, and before quotes expire.",
      admin: "Closing and expiry reminders.",
    },
  },
}

export function alertKeysFor(side: TradeSide): AlertKey[] {
  if (side === "supplier") return ["new_requests", "orders", "reminders"]
  if (side === "customer") return ["quotes", "orders"]
  if (side === "buyer") return ["quotes", "orders", "reminders"]
  return [...ALERT_KEYS]
}

export async function getAlertPrefs(userId: string): Promise<AlertPrefs> {
  const supabase = await createClient()
  const { data } = await supabase
    .from("pn_market_alert_prefs")
    .select("new_requests, quotes, orders, reminders")
    .eq("user_id", userId)
    .maybeSingle()
  return {
    new_requests: data?.new_requests ?? true,
    quotes: data?.quotes ?? true,
    orders: data?.orders ?? true,
    reminders: data?.reminders ?? true,
  }
}
