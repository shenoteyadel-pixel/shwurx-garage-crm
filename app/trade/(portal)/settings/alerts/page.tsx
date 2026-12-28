import type { Metadata } from "next"
import { requireTradeActor } from "@/lib/trade/live"
import { ALERT_COPY, alertKeysFor, getAlertPrefs } from "@/lib/trade/alert-prefs"
import { AlertPrefsForm } from "@/components/trade/alert-prefs-form"

export const metadata: Metadata = { title: "Email alerts" }

export default async function AlertSettingsPage() {
  const actor = await requireTradeActor()
  const prefs = await getAlertPrefs(actor.userId)
  const items = alertKeysFor(actor.side).map((key) => ({
    key,
    label: ALERT_COPY[key].label,
    hint: ALERT_COPY[key].hint[actor.side],
  }))

  return (
    <section className="flex max-w-2xl flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="text-balance text-xl font-semibold">Email alerts</h1>
        <p className="text-pretty text-sm leading-relaxed text-muted-foreground">
          Choose which emails we send to <span className="font-medium text-foreground">{actor.email}</span>. These settings
          apply to every organisation you belong to.
        </p>
      </div>
      <AlertPrefsForm initial={prefs} items={items} />
    </section>
  )
}
