"use client"

import { useState, useTransition } from "react"
import { moveClaim } from "@/lib/actions-parts-network"

export function ClaimActions({ claimId, version, options }: { claimId: string; version: number; options: { value: string; label: string }[] }) {
  const [to, setTo] = useState(options[0]?.value ?? "")
  const [note, setNote] = useState("")
  const [resolution, setResolution] = useState<"replacement" | "repair" | "refund">("replacement")
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, start] = useTransition()

  return (
    <form
      className="flex flex-col gap-2 rounded-lg border border-border p-3 md:flex-row md:items-end"
      onSubmit={(e) => {
        e.preventDefault()
        start(async () => {
          const r = await moveClaim({ claimId, to, note, expectedVersion: version, resolution: to === "resolution" ? resolution : undefined })
          setMsg(r.ok ? { ok: true, text: r.message ?? "Updated" } : { ok: false, text: r.error })
          if (r.ok) setNote("")
        })
      }}
    >
      <label className="flex flex-col gap-1 text-xs">
        Move to
        <select value={to} onChange={(e) => setTo(e.target.value)} className="h-9 rounded-md border border-border bg-background px-2 text-sm">
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </label>
      {to === "resolution" && (
        <label className="flex flex-col gap-1 text-xs">
          Remedy
          <select value={resolution} onChange={(e) => setResolution(e.target.value as typeof resolution)} className="h-9 rounded-md border border-border bg-background px-2 text-sm">
            <option value="replacement">Replacement</option>
            <option value="repair">Repair</option>
            <option value="refund">Refund</option>
          </select>
        </label>
      )}
      <label className="flex flex-1 flex-col gap-1 text-xs">
        Reason / findings (required for decisions)
        <input value={note} onChange={(e) => setNote(e.target.value)} className="h-9 rounded-md border border-border bg-background px-2 text-sm" maxLength={2000} />
      </label>
      <button type="submit" disabled={pending} className="h-9 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50">
        {pending ? "Saving…" : "Update"}
      </button>
      {msg && <p role="status" className={msg.ok ? "text-xs text-primary" : "text-xs text-destructive"}>{msg.text}</p>}
    </form>
  )
}
