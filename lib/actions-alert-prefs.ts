"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { RateLimiter } from "@/lib/parts-network/security"

const limiter = new RateLimiter(20, 60_000)

const PrefsSchema = z
  .object({
    new_requests: z.boolean(),
    quotes: z.boolean(),
    orders: z.boolean(),
    reminders: z.boolean(),
  })
  .strict()

export type SaveAlertPrefsResult = { ok: true } | { ok: false; error: string }

export async function saveAlertPrefs(input: unknown): Promise<SaveAlertPrefsResult> {
  const parsed = PrefsSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: "Those settings weren't valid. Refresh and try again." }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { ok: false, error: "Please sign in again." }
  if (!limiter.check(user.id).allowed) return { ok: false, error: "Too many changes. Wait a minute and try again." }

  const { error } = await supabase
    .from("pn_market_alert_prefs")
    .upsert({ user_id: user.id, ...parsed.data, updated_at: new Date().toISOString() }, { onConflict: "user_id" })
  if (error) return { ok: false, error: "Couldn't save your settings. Try again." }

  revalidatePath("/trade/settings/alerts")
  return { ok: true }
}
