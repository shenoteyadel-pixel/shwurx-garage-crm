"use client"

import { useMemo, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { FileClock, FilePlus2, Loader2 } from "lucide-react"
import { Button, Card, Input, Label, Select, Textarea } from "@/components/ui"
import { createContract } from "@/lib/actions-contracts"
import { addMonths, todayISO } from "@/lib/contracts"
import { ScanUpload } from "@/components/contracts/scan-upload"
import type { PlanValues } from "@/components/contracts/plan-form"

export type VehicleOption = {
  id: string
  label: string
  customer: string
  mileage: number | null
}

export function ContractForm({
  plans,
  vehicles,
  defaultVehicleId,
}: {
  plans: (PlanValues & { id: string })[]
  vehicles: VehicleOption[]
  defaultVehicleId?: string
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [source, setSource] = useState<"new" | "legacy">("new")
  const [search, setSearch] = useState("")
  const [vehicleId, setVehicleId] = useState(defaultVehicleId ?? "")
  const [planId, setPlanId] = useState("")
  const [kind, setKind] = useState("warranty")
  const [startDate, setStartDate] = useState(todayISO())
  const [months, setMonths] = useState(12)
  // Bumped when a plan is picked so the plan-driven inputs remount with the plan's values.
  const [formKey, setFormKey] = useState(0)

  const plan = plans.find((p) => p.id === planId)
  const vehicle = vehicles.find((v) => v.id === vehicleId)

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = q ? vehicles.filter((v) => `${v.label} ${v.customer}`.toLowerCase().includes(q)) : vehicles
    return list.slice(0, 200)
  }, [search, vehicles])

  function choosePlan(id: string) {
    setPlanId(id)
    const p = plans.find((x) => x.id === id)
    if (p) {
      setKind(p.kind)
      setMonths(p.duration_months)
    }
    setFormKey((k) => k + 1)
  }

  function submit(fd: FormData) {
    setError(null)
    fd.set("source", source)
    start(async () => {
      const res = await createContract(fd)
      if (!res.ok) return setError(res.error)
      router.push(`/contracts/${res.id}`)
    })
  }

  const v = (x: unknown) => (x == null ? "" : String(x))

  return (
    <form action={submit} className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Contract source">
        {(
          [
            { value: "new", icon: FilePlus2, title: "New contract", text: "Sell a plan now. The customer signs online with a link." },
            { value: "legacy", icon: FileClock, title: "Old contract (before CRM)", text: "Enter a paper contract the car already has and upload the scan." },
          ] as const
        ).map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={source === o.value}
            onClick={() => setSource(o.value)}
            className={`flex items-start gap-3 rounded-lg border p-4 text-left transition-colors ${
              source === o.value ? "border-primary bg-primary/10" : "border-border hover:bg-accent"
            }`}
          >
            <o.icon className={`mt-0.5 h-5 w-5 shrink-0 ${source === o.value ? "text-primary" : "text-muted-foreground"}`} aria-hidden />
            <span className="flex flex-col gap-1">
              <span className="font-medium">{o.title}</span>
              <span className="text-sm leading-relaxed text-muted-foreground">{o.text}</span>
            </span>
          </button>
        ))}
      </div>

      <Card className="flex flex-col gap-4 p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Car &amp; customer</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="c-search">Search plate, car or customer</Label>
            <Input id="c-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Type to filter…" />
          </div>
          <div>
            <Label htmlFor="c-vehicle">Car</Label>
            <Select id="c-vehicle" name="vehicle_id" required value={vehicleId} onChange={(e) => setVehicleId(e.target.value)}>
              <option value="">— Choose car —</option>
              {vehicle && !filtered.includes(vehicle) && <option value={vehicle.id}>{vehicle.label} · {vehicle.customer}</option>}
              {filtered.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.label} · {x.customer}
                </option>
              ))}
            </Select>
          </div>
        </div>
        {vehicle && (
          <p className="text-sm text-muted-foreground">
            Customer: <span className="font-medium text-foreground">{vehicle.customer}</span>
            {vehicle.mileage != null && <> · Last mileage {vehicle.mileage.toLocaleString()} km</>}
          </p>
        )}
      </Card>

      <Card className="flex flex-col gap-4 p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Plan</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <Label htmlFor="c-plan">Plan template</Label>
            <Select id="c-plan" name="plan_id" value={planId} onChange={(e) => choosePlan(e.target.value)}>
              <option value="">{source === "legacy" ? "— Custom / old plan (type below) —" : "— Custom plan (type below) —"}</option>
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.kind === "warranty" ? "Warranty" : "Service"} · {p.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="c-kind">Type</Label>
            <Select id="c-kind" name="kind" value={kind} disabled={!!plan} onChange={(e) => setKind(e.target.value)}>
              <option value="warranty">Warranty contract</option>
              <option value="service">Service contract</option>
            </Select>
          </div>
        </div>

        <div key={formKey} className="flex flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="sm:col-span-2">
              <Label htmlFor="c-pname">Plan name on contract</Label>
              <Input id="c-pname" name="plan_name" maxLength={120} required={!plan} defaultValue={plan?.name} />
            </div>
            <div>
              <Label htmlFor="c-start">Start date</Label>
              <Input id="c-start" name="start_date" type="date" required value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="c-months">Duration (months)</Label>
              <Input id="c-months" name="duration_months" type="number" min={1} value={months} onChange={(e) => setMonths(Number(e.target.value) || 1)} />
            </div>
            <div>
              <Label htmlFor="c-end">End date</Label>
              <Input id="c-end" name="end_date" type="date" key={`${startDate}-${months}`} defaultValue={startDate ? addMonths(startDate, months) : ""} />
            </div>
            <div>
              <Label htmlFor="c-smile">Mileage at start (km)</Label>
              <Input id="c-smile" name="start_mileage" type="number" min={1} defaultValue={v(vehicle?.mileage)} key={vehicleId} />
            </div>
            <div>
              <Label htmlFor="c-km">Mileage limit (km)</Label>
              <Input id="c-km" name="mileage_limit_km" type="number" min={1} placeholder="No limit" defaultValue={v(plan?.mileage_limit_km)} />
            </div>
            <div>
              <Label htmlFor="c-price">Price paid (AED)</Label>
              <Input id="c-price" name="price" type="number" min={0} step="0.01" defaultValue={v(plan?.price ?? 0)} />
            </div>
            <div>
              <Label htmlFor="c-mpc">Max per claim (AED)</Label>
              <Input id="c-mpc" name="max_per_claim" type="number" min={0} step="0.01" placeholder="No limit" defaultValue={v(plan?.max_per_claim)} />
            </div>
            <div>
              <Label htmlFor="c-mt">Max total cover (AED)</Label>
              <Input id="c-mt" name="max_total" type="number" min={0} step="0.01" placeholder="No limit" defaultValue={v(plan?.max_total)} />
            </div>
            <div>
              <Label htmlFor="c-ex">Customer excess / claim</Label>
              <Input id="c-ex" name="excess_amount" type="number" min={0} step="0.01" defaultValue={v(plan?.excess_amount ?? 0)} />
            </div>
            {kind === "service" && (
              <div>
                <Label htmlFor="c-visits">Included visits</Label>
                <Input id="c-visits" name="service_visits" type="number" min={1} placeholder="Unlimited" defaultValue={v(plan?.service_visits)} />
              </div>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="c-items">{kind === "service" ? "Included services (one per line)" : "Covered parts & systems (one per line)"}</Label>
              <Textarea id="c-items" name="covered_items" rows={5} defaultValue={plan?.covered_items?.join("\n")} />
            </div>
            <div>
              <Label htmlFor="c-excl">Not covered</Label>
              <Textarea id="c-excl" name="exclusions" rows={5} defaultValue={v(plan?.exclusions)} />
            </div>
          </div>
          <div>
            <Label htmlFor="c-terms">Terms &amp; conditions</Label>
            <Textarea id="c-terms" name="terms" rows={4} defaultValue={v(plan?.terms)} />
          </div>
        </div>
      </Card>

      {source === "legacy" && (
        <Card className="flex flex-col gap-4 p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Paper contract</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="c-ref">Paper contract number</Label>
              <Input id="c-ref" name="legacy_reference" maxLength={120} placeholder="e.g. WC-2024-118" />
            </div>
            <div className="flex flex-col justify-end">
              <ScanUpload />
            </div>
          </div>
          <p className="text-sm text-muted-foreground">Old contracts are saved as Active straight away because the customer already signed on paper.</p>
        </Card>
      )}

      <div>
        <Label htmlFor="c-notes">Internal notes</Label>
        <Textarea id="c-notes" name="notes" rows={2} maxLength={2000} />
      </div>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div>
        <Button type="submit" disabled={pending}>
          {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          {source === "legacy" ? "Save old contract" : "Create contract"}
        </Button>
      </div>
    </form>
  )
}
