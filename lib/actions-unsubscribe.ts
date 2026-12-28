"use server"

import { redirect } from "next/navigation"
import { applyUnsubscribe, readUnsubscribeToken } from "@/lib/trade/unsubscribe"

export async function confirmUnsubscribe(formData: FormData) {
  const token = String(formData.get("t") ?? "")
  const parsed = readUnsubscribeToken(token)
  if (!parsed) redirect("/unsubscribe")
  const scope = formData.get("scope") === "all" ? "all" : parsed.pref
  const ok = await applyUnsubscribe(parsed.userId, scope)
  redirect(`/unsubscribe?t=${encodeURIComponent(token)}&done=${ok ? scope : "error"}`)
}
