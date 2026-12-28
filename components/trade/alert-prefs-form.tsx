"use client"

import { useState, useTransition } from "react"
import { saveAlertPrefs } from "@/lib/actions-alert-prefs"
import { cn } from "@/lib/utils"

type Key = "new_requests" | "quotes" | "orders" | "reminders"
type Prefs = Record<Key, boolean>

export function AlertPrefsForm({
  initial,
  items,
}: {
  initial: Prefs
  items: { key: Key; label: string; hint: string }[]
}) {
  const [prefs, setPrefs] = useState<Prefs>(initial)
  const [saved, setSaved] = useState<Prefs>(initial)
  const [status, setStatus] = useState<{ kind: "ok" | "error"; text: string } | null>(null)
  const [pending, startTransition] = useTransition()
  const dirty = items.some((i) => prefs[i.key] !== saved[i.key])

  function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setStatus(null)
    startTransition(async () => {
      const res = await saveAlertPrefs(prefs)
      if (res.ok) {
        setSaved(prefs)
        setStatus({ kind: "ok", text: "Saved. Your alerts are up to date." })
      } else {
        setStatus({ kind: "error", text: res.error })
      }
    })
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <fieldset className="flex flex-col overflow-hidden rounded-xl border border-border bg-card">
        <legend className="sr-only">Email alerts</legend>
        {items.map((i, idx) => {
          const id = `alert-${i.key}`
          return (
            <label
              key={i.key}
              htmlFor={id}
              className={cn("flex cursor-pointer items-start justify-between gap-4 p-4", idx > 0 && "border-t border-border")}
            >
              <span className="flex flex-col gap-1">
                <span className="text-sm font-medium">{i.label}</span>
                <span id={`${id}-hint`} className="text-pretty text-sm leading-relaxed text-muted-foreground">
                  {i.hint}
                </span>
              </span>
              <span className="relative mt-0.5 inline-flex shrink-0">
                <input
                  id={id}
                  type="checkbox"
                  role="switch"
                  aria-describedby={`${id}-hint`}
                  checked={prefs[i.key]}
                  onChange={(e) => setPrefs((p) => ({ ...p, [i.key]: e.target.checked }))}
                  className="peer sr-only"
                />
                <span
                  aria-hidden="true"
                  className="h-6 w-11 rounded-full bg-muted transition-colors peer-checked:bg-primary peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background"
                />
                <span
                  aria-hidden="true"
                  className="absolute left-0.5 top-0.5 size-5 rounded-full bg-background shadow transition-transform peer-checked:translate-x-5"
                />
              </span>
            </label>
          )
        })}
      </fieldset>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={!dirty || pending}
          className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
        >
          {pending ? "Saving..." : "Save changes"}
        </button>
        <p
          role="status"
          aria-live="polite"
          className={cn("text-sm", status?.kind === "error" ? "text-destructive" : "text-muted-foreground")}
        >
          {status?.text}
        </p>
      </div>
    </form>
  )
}
