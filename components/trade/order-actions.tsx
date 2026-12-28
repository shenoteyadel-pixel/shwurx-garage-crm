"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Button, Input, Label, Select } from "@/components/ui"
import { tradeOrderAction } from "@/lib/actions-trade"
import { ACTION_LABEL } from "./format"

export function OrderActions({ orderId, version, actions }: { orderId: string; version: number; actions: string[] }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [form, setForm] = useState<"ship" | "receive" | null>(null)

  function run(action: string, payload: Record<string, string> = {}) {
    setError(null)
    start(async () => {
      const res = await tradeOrderAction({ orderId, action, version, payload })
      if (!res.ok) return setError(res.error)
      setForm(null)
      router.refresh()
    })
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-primary/40 bg-card p-4">
      <h2 className="text-sm font-semibold">Next step</h2>
      <div className="flex flex-wrap gap-2">
        {actions.map((a) => {
          const destructive = a === "cancel" || a === "customer_decline"
          return (
            <Button
              key={a}
              type="button"
              size="sm"
              variant={destructive ? "outline" : "primary"}
              disabled={pending}
              onClick={() => {
                if (a === "ship" || a === "receive") return setForm(a)
                if (destructive && !window.confirm(`${ACTION_LABEL[a]}? This can't be undone.`)) return
                run(a)
              }}
            >
              {ACTION_LABEL[a] ?? a}
            </Button>
          )
        })}
      </div>

      {form === "ship" && (
        <form
          action={(f) => {
            const eta = String(f.get("eta") ?? "")
            run("ship", { carrier: String(f.get("carrier") ?? ""), trackingRef: String(f.get("trackingRef") ?? ""), eta: eta ? new Date(eta).toISOString() : "" })
          }}
          className="grid grid-cols-2 gap-3 border-t border-border pt-3"
        >
          <div>
            <Label htmlFor="carrier">Carrier</Label>
            <Input id="carrier" name="carrier" required maxLength={60} placeholder="Own van, Aramex…" />
          </div>
          <div>
            <Label htmlFor="tracking">Tracking ref</Label>
            <Input id="tracking" name="trackingRef" maxLength={60} />
          </div>
          <div className="col-span-2">
            <Label htmlFor="eta">Expected delivery</Label>
            <Input id="eta" name="eta" type="datetime-local" />
          </div>
          <Button type="submit" disabled={pending} className="col-span-2">
            {pending ? "Saving…" : "Confirm shipment"}
          </Button>
        </form>
      )}

      {form === "receive" && (
        <form action={(f) => run("receive", { result: String(f.get("result")), note: String(f.get("note") ?? "") })} className="flex flex-col gap-3 border-t border-border pt-3">
          <div>
            <Label htmlFor="result">How did the parts arrive?</Label>
            <Select id="result" name="result" defaultValue="ok">
              <option value="ok">All correct and undamaged</option>
              <option value="damaged">Damaged</option>
              <option value="wrong_part">Wrong part</option>
              <option value="short">Short delivery</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="note">Note</Label>
            <Input id="note" name="note" maxLength={300} />
          </div>
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : "Record delivery"}
          </Button>
        </form>
      )}

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
