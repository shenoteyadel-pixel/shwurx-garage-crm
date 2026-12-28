"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Button, Input, Label, Select } from "@/components/ui"
import { createTradeRequest } from "@/lib/actions-trade"
import { QUALITY } from "./format"

type Line = { description: string; oemNumber: string; quantity: number; qualities: string[] }
const blank = (): Line => ({ description: "", oemNumber: "", quantity: 1, qualities: [] })

export function TradeRequestForm({ customers }: { customers: { id: string; name: string }[] }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [idem] = useState(() => crypto.randomUUID())
  const [lines, setLines] = useState<Line[]>([blank()])

  const setLine = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)))

  function submit(form: FormData) {
    setError(null)
    start(async () => {
      const year = String(form.get("year") ?? "")
      const res = await createTradeRequest({
        customerOrgId: (form.get("customer") as string) || null,
        vin: form.get("vin"),
        make: form.get("make"),
        model: form.get("model"),
        year: year ? Number(year) : null,
        engine: form.get("engine"),
        country: form.get("country"),
        city: form.get("city"),
        lines,
        idempotencyKey: idem,
      })
      if (!res.ok) return setError(res.error)
      router.push(`/trade/requests/${res.data!.id}`)
    })
  }

  return (
    <form action={submit} className="flex flex-col gap-5">
      <fieldset className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-card p-4 md:grid-cols-3">
        <legend className="px-1 text-sm font-semibold">Vehicle</legend>
        <div className="col-span-2 md:col-span-3">
          <Label htmlFor="vin">VIN (optional)</Label>
          <Input id="vin" name="vin" maxLength={17} autoCapitalize="characters" placeholder="17 characters" className="font-mono uppercase" />
        </div>
        <div>
          <Label htmlFor="make">Make</Label>
          <Input id="make" name="make" required maxLength={60} placeholder="Toyota" />
        </div>
        <div>
          <Label htmlFor="model">Model</Label>
          <Input id="model" name="model" required maxLength={80} placeholder="Land Cruiser" />
        </div>
        <div>
          <Label htmlFor="year">Year</Label>
          <Input id="year" name="year" type="number" min={1950} max={2100} inputMode="numeric" />
        </div>
        <div>
          <Label htmlFor="engine">Engine</Label>
          <Input id="engine" name="engine" maxLength={80} placeholder="4.0L V6" />
        </div>
        <div>
          <Label htmlFor="country">Deliver to</Label>
          <Select id="country" name="country" defaultValue="AE">
            <option value="AE">UAE</option>
            <option value="SA">Saudi Arabia</option>
            <option value="OM">Oman</option>
            <option value="BH">Bahrain</option>
            <option value="QA">Qatar</option>
            <option value="KW">Kuwait</option>
          </Select>
        </div>
        <div>
          <Label htmlFor="city">City</Label>
          <Input id="city" name="city" maxLength={80} placeholder="Dubai" />
        </div>
        {customers.length > 0 && (
          <div className="col-span-2 md:col-span-3">
            <Label htmlFor="customer">For customer (optional, they approve the order)</Label>
            <Select id="customer" name="customer" defaultValue="">
              <option value="">No customer approval needed</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </div>
        )}
      </fieldset>

      <fieldset className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
        <legend className="px-1 text-sm font-semibold">Parts</legend>
        {lines.map((l, i) => (
          <div key={i} className="flex flex-col gap-3 border-b border-border pb-3 last:border-0 last:pb-0">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium">Part {i + 1}</p>
              {lines.length > 1 && (
                <button type="button" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))} className="text-xs text-muted-foreground hover:text-destructive">
                  Remove
                </button>
              )}
            </div>
            <div>
              <Label htmlFor={`desc-${i}`}>Description</Label>
              <Input id={`desc-${i}`} required minLength={2} maxLength={300} value={l.description} onChange={(e) => setLine(i, { description: e.target.value })} placeholder="Front brake pad set" />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <Label htmlFor={`oem-${i}`}>OEM number</Label>
                <Input id={`oem-${i}`} maxLength={60} value={l.oemNumber} onChange={(e) => setLine(i, { oemNumber: e.target.value })} className="font-mono" placeholder="04465-60320" />
              </div>
              <div>
                <Label htmlFor={`qty-${i}`}>Qty</Label>
                <Input id={`qty-${i}`} type="number" min={1} max={100} required value={l.quantity} onChange={(e) => setLine(i, { quantity: Number(e.target.value) })} />
              </div>
            </div>
            <div role="group" aria-label={`Accepted quality for part ${i + 1}`} className="flex flex-wrap gap-2">
              {Object.entries(QUALITY).map(([k, label]) => {
                const on = l.qualities.includes(k)
                return (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setLine(i, { qualities: on ? l.qualities.filter((x) => x !== k) : [...l.qualities, k] })}
                    className={on ? "rounded-md bg-primary px-2 py-1 text-xs font-medium text-primary-foreground" : "rounded-md border border-border px-2 py-1 text-xs text-muted-foreground"}
                  >
                    {label}
                  </button>
                )
              })}
              <span className="self-center text-xs text-muted-foreground">{l.qualities.length === 0 ? "Any quality" : ""}</span>
            </div>
          </div>
        ))}
        {lines.length < 20 && (
          <Button type="button" variant="outline" size="sm" onClick={() => setLines((ls) => [...ls, blank()])}>
            Add another part
          </Button>
        )}
      </fieldset>

      {error && (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        {pending ? "Sending…" : "Send to suppliers"}
      </Button>
    </form>
  )
}
