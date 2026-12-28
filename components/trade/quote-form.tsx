"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Button, Input, Label, Select } from "@/components/ui"
import { cancelTradeRequest, declineTradeMatch, submitTradeQuote, withdrawTradeQuote } from "@/lib/actions-trade"
import type { LineRow, QuoteRow } from "@/lib/trade/live"
import { QUALITY } from "./format"

function Feedback({ error, message }: { error: string | null; message: string | null }) {
  if (error) return <p role="alert" className="text-sm text-destructive">{error}</p>
  if (message) return <p role="status" className="text-sm text-emerald-500">{message}</p>
  return null
}

export function QuoteForm({ line, existing }: { line: LineRow; existing?: QuoteRow }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [open, setOpen] = useState(!existing)
  const qualities = line.qualities.length ? line.qualities : Object.keys(QUALITY)
  const p = `q-${line.id}`

  if (!open)
    return (
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
        Revise quote
      </Button>
    )

  function submit(form: FormData) {
    setError(null)
    setMessage(null)
    start(async () => {
      const res = await submitTradeQuote({
        lineId: line.id,
        partNumber: form.get("partNumber"),
        brand: form.get("brand"),
        quality: form.get("quality"),
        unitPrice: form.get("unitPrice"),
        deliveryFee: form.get("deliveryFee") || 0,
        warrantyMonths: form.get("warrantyMonths") || 0,
        availability: form.get("availability"),
        leadTimeDays: form.get("leadTimeDays") || 0,
        notes: form.get("notes"),
      })
      if (!res.ok) return setError(res.error)
      setMessage(res.message ?? "Saved.")
      setOpen(false)
      router.refresh()
    })
  }

  return (
    <form action={submit} className="grid grid-cols-2 gap-3 border-t border-border pt-3">
      <div>
        <Label htmlFor={`${p}-pn`}>Part number</Label>
        <Input id={`${p}-pn`} name="partNumber" required maxLength={60} defaultValue={existing?.partNumber ?? line.oemNumber ?? ""} className="font-mono" />
      </div>
      <div>
        <Label htmlFor={`${p}-brand`}>Brand</Label>
        <Input id={`${p}-brand`} name="brand" required maxLength={60} defaultValue={existing?.brand} />
      </div>
      <div>
        <Label htmlFor={`${p}-quality`}>Quality</Label>
        <Select id={`${p}-quality`} name="quality" defaultValue={existing?.quality ?? qualities[0]}>
          {qualities.map((q) => (
            <option key={q} value={q}>
              {QUALITY[q] ?? q}
            </option>
          ))}
        </Select>
      </div>
      <div>
        <Label htmlFor={`${p}-avail`}>Availability</Label>
        <Select id={`${p}-avail`} name="availability" defaultValue={existing?.availability ?? "in_stock"}>
          <option value="in_stock">In stock</option>
          <option value="to_order">To order</option>
          <option value="backorder">Backorder</option>
        </Select>
      </div>
      <div>
        <Label htmlFor={`${p}-price`}>Unit price</Label>
        <Input id={`${p}-price`} name="unitPrice" type="number" step="0.01" min={0} required inputMode="decimal" defaultValue={existing?.unitPrice} />
      </div>
      <div>
        <Label htmlFor={`${p}-fee`}>Delivery fee</Label>
        <Input id={`${p}-fee`} name="deliveryFee" type="number" step="0.01" min={0} inputMode="decimal" defaultValue={existing?.deliveryFee ?? 0} />
      </div>
      <div>
        <Label htmlFor={`${p}-warranty`}>Warranty (months)</Label>
        <Input id={`${p}-warranty`} name="warrantyMonths" type="number" min={0} max={120} defaultValue={existing?.warrantyMonths ?? 12} />
      </div>
      <div>
        <Label htmlFor={`${p}-lead`}>Lead time (days)</Label>
        <Input id={`${p}-lead`} name="leadTimeDays" type="number" min={0} max={365} defaultValue={existing?.leadTimeDays ?? 0} />
      </div>
      <div className="col-span-2">
        <Label htmlFor={`${p}-notes`}>Notes</Label>
        <Input id={`${p}-notes`} name="notes" maxLength={1000} defaultValue={existing?.notes} />
      </div>
      <div className="col-span-2 flex flex-col gap-2">
        <Feedback error={error} message={message} />
        <Button type="submit" disabled={pending}>
          {pending ? "Sending…" : existing ? "Update quote" : `Send quote for ${line.quantity} unit${line.quantity === 1 ? "" : "s"}`}
        </Button>
      </div>
    </form>
  )
}

export function WithdrawButton({ quoteId }: { quoteId: string }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  return (
    <>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await withdrawTradeQuote(quoteId)
            if (!res.ok) setError(res.error)
            else router.refresh()
          })
        }
        className="text-xs text-muted-foreground underline-offset-4 hover:text-destructive hover:underline"
      >
        {pending ? "Withdrawing…" : "Withdraw"}
      </button>
      {error && <span role="alert" className="text-xs text-destructive">{error}</span>}
    </>
  )
}

export function RequestButton({ kind, requestId }: { kind: "cancel" | "decline"; requestId: string }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const label = kind === "cancel" ? "Cancel request" : "Decline request"
  return (
    <div className="flex flex-col gap-1">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={pending}
        onClick={() => {
          if (!window.confirm(kind === "cancel" ? "Cancel this request? Suppliers can no longer quote." : "Decline this request? It will leave your inbox.")) return
          start(async () => {
            const res = kind === "cancel" ? await cancelTradeRequest(requestId) : await declineTradeMatch(requestId)
            if (!res.ok) return setError(res.error)
            if (kind === "decline") router.push("/trade")
            else router.refresh()
          })
        }}
      >
        {pending ? "Working…" : label}
      </Button>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </div>
  )
}
