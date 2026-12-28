"use client"

import { useState, useTransition } from "react"
import { decideApproval } from "@/lib/actions-parts-network"

export function ApprovalButtons({ id }: { id: string }) {
  const [msg, setMsg] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const decide = (d: "approved" | "rejected") =>
    start(async () => {
      const r = await decideApproval(id, d)
      setMsg(r.ok ? null : r.error)
    })
  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex gap-2">
        <button type="button" disabled={pending} onClick={() => decide("approved")} className="h-8 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground disabled:opacity-50">Approve</button>
        <button type="button" disabled={pending} onClick={() => decide("rejected")} className="h-8 rounded-md border border-border px-3 text-xs font-medium disabled:opacity-50">Reject</button>
      </div>
      {msg && <p role="alert" className="text-xs text-destructive">{msg}</p>}
    </div>
  )
}
