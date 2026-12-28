"use client"

import { useState, useTransition } from "react"
import { submitClaim } from "@/lib/actions-parts-network"

const FIELDS = [
  { kind: "original_invoice", label: "Original invoice no." },
  { kind: "serial_number", label: "Part serial number" },
  { kind: "vin", label: "Vehicle VIN" },
  { kind: "installation_mileage", label: "Installation mileage (km)" },
  { kind: "current_mileage", label: "Current mileage (km)" },
  { kind: "fault_description", label: "Fault description" },
  { kind: "dtc_codes", label: "Diagnostic trouble codes" },
  { kind: "technician_report", label: "Technician report" },
  { kind: "photos", label: "Photo references" },
  { kind: "videos", label: "Video references" },
] as const

export function NewClaimForm({ passports }: { passports: { id: string; label: string }[] }) {
  const [passportId, setPassportId] = useState(passports[0].id)
  const [amount, setAmount] = useState("")
  const [values, setValues] = useState<Record<string, string>>({})
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, start] = useTransition()

  return (
    <details className="rounded-xl border border-border bg-card p-4">
      <summary className="cursor-pointer font-semibold">Submit a new warranty claim</summary>
      <form
        className="mt-3 grid gap-3 md:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault()
          start(async () => {
            const evidence = FIELDS.map((f) => ({ kind: f.kind, value: (values[f.kind] ?? "").trim() })).filter((x) => x.value)
            const r = await submitClaim({ passportId, claimedAmount: Number(amount), evidence })
            if (!r.ok) return setMsg({ ok: false, text: r.error })
            setMsg({ ok: true, text: `${r.claimId} ${r.message ?? ""}${r.duplicates?.length ? ` Possible duplicates flagged: ${r.duplicates.join("; ")}` : ""}` })
            setValues({})
            setAmount("")
          })
        }}
      >
        <label className="flex flex-col gap-1 text-sm md:col-span-2">
          Part
          <select value={passportId} onChange={(e) => setPassportId(e.target.value)} className="h-9 rounded-md border border-border bg-background px-2">
            {passports.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Claimed amount (AED)
          <input required type="number" min={1} max={100000} value={amount} onChange={(e) => setAmount(e.target.value)} className="h-9 rounded-md border border-border bg-background px-2" />
        </label>
        {FIELDS.map((f) => (
          <label key={f.kind} className="flex flex-col gap-1 text-sm">
            {f.label}
            <input value={values[f.kind] ?? ""} maxLength={1000} onChange={(e) => setValues({ ...values, [f.kind]: e.target.value })} className="h-9 rounded-md border border-border bg-background px-2" />
          </label>
        ))}
        <div className="flex items-center gap-3 md:col-span-2">
          <button type="submit" disabled={pending} className="h-9 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50">
            {pending ? "Submitting…" : "Submit claim"}
          </button>
          <p className="text-xs text-muted-foreground">Missing evidence will not block submission — it will be listed for the reviewer.</p>
        </div>
        {msg && <p role="status" className={msg.ok ? "text-sm text-primary md:col-span-2" : "text-sm text-destructive md:col-span-2"}>{msg.text}</p>}
      </form>
    </details>
  )
}
