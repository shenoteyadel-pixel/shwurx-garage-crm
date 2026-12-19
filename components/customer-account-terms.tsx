"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Button, Card, Input, Label } from "@/components/ui"
import { updateCustomerAccountTerms } from "@/lib/actions-portal-account"

export function CustomerAccountTerms({
  customerId,
  creditLimit,
  paymentTermsDays,
  poRequired,
  canEdit,
}: {
  customerId: string
  creditLimit: number | null
  paymentTermsDays: number
  poRequired: boolean
  canEdit: boolean
}) {
  const router = useRouter()
  const [limit, setLimit] = useState(creditLimit == null ? "" : String(creditLimit))
  const [days, setDays] = useState(String(paymentTermsDays ?? 0))
  const [po, setPo] = useState(poRequired)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, start] = useTransition()

  function save(e: React.FormEvent) {
    e.preventDefault()
    setMsg(null)
    start(async () => {
      const res = await updateCustomerAccountTerms(customerId, {
        creditLimit: limit.trim() === "" ? null : limit,
        paymentTermsDays: Number(days || 0),
        poRequired: po,
      })
      if (!res.ok) return setMsg({ ok: false, text: res.error })
      setMsg({ ok: true, text: "Saved." })
      router.refresh()
    })
  }

  return (
    <Card className="p-4">
      <form onSubmit={save} className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <Label htmlFor="terms-limit">Credit limit (AED)</Label>
            <Input
              id="terms-limit"
              type="number"
              min={0}
              step="0.01"
              inputMode="decimal"
              placeholder="No limit"
              value={limit}
              disabled={!canEdit}
              onChange={(e) => setLimit(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="terms-days">Payment terms (days)</Label>
            <Input
              id="terms-days"
              type="number"
              min={0}
              max={365}
              step={1}
              value={days}
              disabled={!canEdit}
              onChange={(e) => setDays(e.target.value)}
            />
            <p className="mt-1 text-xs text-muted-foreground">0 = due on receipt. New invoices use this for the due date.</p>
          </div>
          <label className="flex items-start gap-2 pt-6 text-sm">
            <input
              type="checkbox"
              checked={po}
              disabled={!canEdit}
              onChange={(e) => setPo(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-primary"
            />
            <span>
              PO number required
              <span className="block text-xs text-muted-foreground">They must add a PO before paying online.</span>
            </span>
          </label>
        </div>
        {canEdit && (
          <div className="flex items-center gap-3">
            <Button type="submit" size="sm" disabled={pending}>
              {pending ? "Saving…" : "Save terms"}
            </Button>
            {msg && (
              <p role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "text-emerald-400" : "text-red-400"}`}>
                {msg.text}
              </p>
            )}
          </div>
        )}
      </form>
    </Card>
  )
}
