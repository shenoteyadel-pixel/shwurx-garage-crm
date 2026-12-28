"use client"

import { useTransition } from "react"
import { switchPersona } from "@/lib/actions-parts-network"

export function PersonaSwitcher({ personas, current }: { personas: { id: string; label: string; mfa: boolean }[]; current: string }) {
  const [pending, start] = useTransition()
  return (
    <label className="flex items-center gap-2 text-xs">
      <span className="whitespace-nowrap font-medium">View as demo user</span>
      <select
        className="h-9 max-w-72 rounded-lg border border-border bg-background px-2 text-sm text-foreground"
        value={current}
        disabled={pending}
        onChange={(e) => start(async () => void (await switchPersona(e.target.value)))}
      >
        {personas.map((p) => (
          <option key={p.id} value={p.id}>
            {p.label}
            {p.mfa ? "" : " (no MFA)"}
          </option>
        ))}
      </select>
    </label>
  )
}
