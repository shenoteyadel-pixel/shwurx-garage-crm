"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Loader2 } from "lucide-react"
import { Button, Input, Label, Select, Textarea } from "@/components/ui"
import { savePlan } from "@/lib/actions-contracts"

export type PlanValues = {
  id?: string
  kind: string
  name: string
  description: string | null
  duration_months: number
  mileage_limit_km: number | null
  price: number | string
  max_per_claim: number | string | null
  max_total: number | string | null
  excess_amount: number | string
  service_visits: number | null
  covered_items: string[]
  exclusions: string | null
  terms: string | null
}

export function PlanForm({ plan, onDone }: { plan?: PlanValues; onDone?: () => void }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [kind, setKind] = useState(plan?.kind ?? "warranty")

  function submit(fd: FormData) {
    setError(null)
    start(async () => {
      const res = await savePlan(plan?.id ?? null, fd)
      if (!res.ok) return setError(res.error)
      router.refresh()
      onDone?.()
    })
  }

  const v = (x: unknown) => (x == null ? "" : String(x))

  return (
    <form action={submit} className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <Label htmlFor="p-kind">Type</Label>
          <Select id="p-kind" name="kind" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="warranty">Warranty contract</option>
            <option value="service">Service contract</option>
          </Select>
        </div>
        <div className="sm:col-span-2">
          <Label htmlFor="p-name">Plan name</Label>
          <Input id="p-name" name="name" required maxLength={120} defaultValue={plan?.name} placeholder={kind === "warranty" ? "e.g. Gold Powertrain 12 months" : "e.g. Annual Service Pack – 3 visits"} />
        </div>
      </div>
      <div>
        <Label htmlFor="p-desc">Short description</Label>
        <Input id="p-desc" name="description" maxLength={1000} defaultValue={v(plan?.description)} />
      </div>
      <div className="grid gap-4 sm:grid-cols-4">
        <div>
          <Label htmlFor="p-dur">Duration (months)</Label>
          <Input id="p-dur" name="duration_months" type="number" min={1} required defaultValue={plan?.duration_months ?? 12} />
        </div>
        <div>
          <Label htmlFor="p-km">Mileage limit (km)</Label>
          <Input id="p-km" name="mileage_limit_km" type="number" min={1} placeholder="No limit" defaultValue={v(plan?.mileage_limit_km)} />
        </div>
        <div>
          <Label htmlFor="p-price">Selling price (AED)</Label>
          <Input id="p-price" name="price" type="number" min={0} step="0.01" defaultValue={v(plan?.price ?? 0)} />
        </div>
        <div>
          <Label htmlFor="p-excess">Customer excess / claim</Label>
          <Input id="p-excess" name="excess_amount" type="number" min={0} step="0.01" defaultValue={v(plan?.excess_amount ?? 0)} />
        </div>
        <div>
          <Label htmlFor="p-mpc">Max per claim (AED)</Label>
          <Input id="p-mpc" name="max_per_claim" type="number" min={0} step="0.01" placeholder="No limit" defaultValue={v(plan?.max_per_claim)} />
        </div>
        <div>
          <Label htmlFor="p-mt">Max total cover (AED)</Label>
          <Input id="p-mt" name="max_total" type="number" min={0} step="0.01" placeholder="No limit" defaultValue={v(plan?.max_total)} />
        </div>
        {kind === "service" && (
          <div>
            <Label htmlFor="p-visits">Included visits</Label>
            <Input id="p-visits" name="service_visits" type="number" min={1} placeholder="Unlimited" defaultValue={v(plan?.service_visits)} />
          </div>
        )}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="p-items">{kind === "service" ? "Included services (one per line)" : "Covered parts & systems (one per line)"}</Label>
          <Textarea
            id="p-items"
            name="covered_items"
            rows={6}
            defaultValue={plan?.covered_items?.join("\n")}
            placeholder={kind === "service" ? "Engine oil & filter\nAir filter\nBrake inspection" : "Engine\nGearbox\nDifferential\nAC compressor"}
          />
        </div>
        <div>
          <Label htmlFor="p-excl">Not covered</Label>
          <Textarea id="p-excl" name="exclusions" rows={6} defaultValue={v(plan?.exclusions)} placeholder="Wear and tear, accident damage, tyres…" />
        </div>
      </div>
      <div>
        <Label htmlFor="p-terms">Terms &amp; conditions</Label>
        <Textarea id="p-terms" name="terms" rows={5} defaultValue={v(plan?.terms)} placeholder="Service must be done at our garage on time. Claims must be approved before work starts…" />
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          {plan?.id ? "Save plan" : "Create plan"}
        </Button>
        {onDone && (
          <Button type="button" variant="ghost" onClick={onDone}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  )
}
