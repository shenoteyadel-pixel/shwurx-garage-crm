"use client"

import { useMemo, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import {
  acceptQuotesAction, adjustStockAction, cancelRequestAction, createRequestAction, decideRegistrationAction,
  importInventoryAction, inspectPassportAction, installPassportAction, markNotificationsRead, orderAction,
  registerAccount, submitQuoteAction, updateMarketConfig, verifyBrandAction, withdrawQuoteAction,
} from "@/lib/actions-market"
import { cn } from "@/lib/utils"

export const inputCls = "h-9 w-full rounded-md border border-border bg-background px-2 text-sm"
export const btnCls = "inline-flex h-9 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50"
export const ghostCls = "inline-flex h-9 items-center justify-center rounded-md border border-border px-3 text-sm font-medium hover:bg-accent disabled:opacity-50"

type Msg = { ok: boolean; text: string } | null

function useRun() {
  const [msg, setMsg] = useState<Msg>(null)
  const [pending, start] = useTransition()
  const router = useRouter()
  const run = (fn: () => Promise<{ ok: boolean; message?: string; error?: string }>, after?: () => void) =>
    start(async () => {
      const r = await fn()
      setMsg(r.ok ? { ok: true, text: r.message ?? "Done." } : { ok: false, text: r.error ?? "Failed." })
      if (r.ok) {
        after?.()
        router.refresh()
      }
    })
  return { msg, pending, run, setMsg }
}

export function Feedback({ msg }: { msg: Msg }) {
  if (!msg) return null
  return (
    <p role="status" className={cn("text-sm", msg.ok ? "text-emerald-600 dark:text-emerald-400" : "text-destructive")}>
      {msg.text}
    </p>
  )
}

function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn("flex flex-col gap-1 text-sm", className)}>
      <span>{label}</span>
      {children}
    </label>
  )
}

/* ───────────── Registration ───────────── */

export function RegisterForm() {
  const [kind, setKind] = useState("garage")
  const { msg, pending, run } = useRun()
  const business = kind !== "customer"
  return (
    <form
      className="grid gap-3 rounded-xl border border-border bg-card p-4 md:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault()
        const form = e.currentTarget
        const fd = new FormData(form)
        run(() => registerAccount(fd), () => form.reset())
      }}
    >
      <fieldset className="flex flex-col gap-2 md:col-span-2">
        <legend className="mb-1 text-sm font-medium">Account type</legend>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          {[
            ["customer", "Customer", "Vehicle owner"],
            ["garage", "Garage", "Workshop buying parts"],
            ["supplier", "Supplier", "Parts shop / dealer"],
            ["distributor", "Distributor", "Wholesale / importer"],
          ].map(([v, l, d]) => (
            <label key={v} className={cn("flex cursor-pointer flex-col gap-0.5 rounded-lg border p-3 text-sm", kind === v ? "border-primary bg-primary/10" : "border-border")}>
              <input type="radio" name="kind" value={v} checked={kind === v} onChange={() => setKind(v)} className="sr-only" />
              <span className="font-medium">{l}</span>
              <span className="text-xs text-muted-foreground">{d}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <Field label={business ? "Business name" : "Full name"}><input name="businessName" required maxLength={120} className={inputCls} /></Field>
      <Field label="Contact person"><input name="contactName" required maxLength={80} className={inputCls} /></Field>
      <Field label="Email"><input name="email" type="email" required maxLength={160} autoComplete="email" className={inputCls} /></Field>
      <Field label="Mobile / WhatsApp"><input name="phone" type="tel" required placeholder="+971 50 123 4567" className={inputCls} /></Field>
      <Field label="City"><input name="city" required maxLength={60} className={inputCls} /></Field>
      {business && (
        <>
          <Field label="Trade licence number"><input name="tradeLicence" required maxLength={40} className={inputCls} /></Field>
          <Field label="Licence expiry"><input name="licenceExpiry" type="date" required className={inputCls} /></Field>
          <Field label="Trade licence document (PDF/JPG/PNG, max 5 MB)"><input name="licenceDocument" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" className="text-sm" /></Field>
        </>
      )}
      {(kind === "supplier" || kind === "distributor") && (
        <Field label="Brands you claim to be authorised for (comma separated)" className="md:col-span-2">
          <input name="brands" maxLength={300} placeholder="Toyota, Denso, Aisin" className={inputCls} />
          <span className="text-xs text-muted-foreground">Shown as “claimed” until an administrator checks the authorisation letter.</span>
        </Field>
      )}
      <div className="flex flex-wrap items-center gap-3 md:col-span-2">
        <button disabled={pending} className={btnCls}>{pending ? "Submitting…" : "Submit for approval"}</button>
        <Feedback msg={msg} />
      </div>
    </form>
  )
}

export function RegistrationDecision({ id }: { id: string }) {
  const [note, setNote] = useState("")
  const { msg, pending, run } = useRun()
  return (
    <div className="flex flex-col gap-2">
      <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Decision note (required to reject)" aria-label="Decision note" className={inputCls} />
      <div className="flex gap-2">
        <button disabled={pending} onClick={() => run(() => decideRegistrationAction(id, "approved", note))} className={btnCls}>Approve</button>
        <button disabled={pending} onClick={() => run(() => decideRegistrationAction(id, "rejected", note))} className={ghostCls}>Reject</button>
      </div>
      <Feedback msg={msg} />
    </div>
  )
}

export function VerifyBrandButton({ supplierId, brand }: { supplierId: string; brand: string }) {
  const { msg, pending, run } = useRun()
  return (
    <span className="inline-flex items-center gap-2">
      <button disabled={pending} onClick={() => run(() => verifyBrandAction(supplierId, brand))} className="rounded-md border border-border px-2 py-0.5 text-xs hover:bg-accent">
        Verify {brand}
      </button>
      {msg && !msg.ok && <span className="text-xs text-destructive">{msg.text}</span>}
    </span>
  )
}

/* ───────────── Parts request ───────────── */

type Line = { description: string; oemNumber: string; quantity: number; qualities: string[]; notes: string }
const QUALITIES: [string, string][] = [["genuine", "Genuine"], ["oem_supplier", "OEM supplier"], ["aftermarket", "Aftermarket"], ["used", "Used"]]
const emptyLine = (): Line => ({ description: "", oemNumber: "", quantity: 1, qualities: [], notes: "" })

export function NewRequestForm({ customers, jobCards }: { customers: { id: string; name: string }[]; jobCards: string[] }) {
  const [key, setKey] = useState(() => crypto.randomUUID())
  const [vehicle, setVehicle] = useState({ vin: "", make: "", model: "", year: "", engine: "" })
  const [lines, setLines] = useState<Line[]>([emptyLine()])
  const [jobCardId, setJobCardId] = useState("")
  const [customerOrgId, setCustomerOrgId] = useState("")
  const { msg, pending, run } = useRun()
  const router = useRouter()
  const vinOk = !vehicle.vin || /^[A-HJ-NPR-Z0-9]{17}$/i.test(vehicle.vin)
  const setLine = (i: number, patch: Partial<Line>) => setLines(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)))

  return (
    <form
      className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4"
      onSubmit={(e) => {
        e.preventDefault()
        const fd = new FormData(e.currentTarget)
        fd.set("payload", JSON.stringify({
          idempotencyKey: key,
          jobCardId: jobCardId || null,
          customerOrgId: customerOrgId || null,
          vehicle: { vin: vehicle.vin.trim().toUpperCase() || null, make: vehicle.make, model: vehicle.model, year: vehicle.year ? Number(vehicle.year) : null, engine: vehicle.engine || null },
          lines: lines.map((l) => ({ ...l, oemNumber: l.oemNumber.trim() || null })),
        }))
        run(() => createRequestAction(fd).then((r) => {
          if (r.ok && r.data) { setKey(crypto.randomUUID()); router.push(`/parts-network/requests/${r.data.id}`) }
          return r
        }))
      }}
    >
      <h2 className="font-semibold">Vehicle</h2>
      <div className="grid gap-3 md:grid-cols-5">
        <Field label="VIN (17 characters)" className="md:col-span-2">
          <input value={vehicle.vin} onChange={(e) => setVehicle({ ...vehicle, vin: e.target.value })} maxLength={17} aria-invalid={!vinOk} className={cn(inputCls, "font-mono uppercase", !vinOk && "border-destructive")} />
          {!vinOk && <span className="text-xs text-destructive">VINs are 17 letters/numbers and never contain I, O or Q.</span>}
        </Field>
        <Field label="Make"><input value={vehicle.make} onChange={(e) => setVehicle({ ...vehicle, make: e.target.value })} maxLength={40} className={inputCls} /></Field>
        <Field label="Model"><input value={vehicle.model} onChange={(e) => setVehicle({ ...vehicle, model: e.target.value })} maxLength={40} className={inputCls} /></Field>
        <Field label="Year"><input type="number" min={1950} max={2028} value={vehicle.year} onChange={(e) => setVehicle({ ...vehicle, year: e.target.value })} className={inputCls} /></Field>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        <Field label="CRM job card (optional)">
          <input list="jobcards" value={jobCardId} onChange={(e) => setJobCardId(e.target.value)} maxLength={40} className={inputCls} />
          <datalist id="jobcards">{jobCards.map((j) => <option key={j} value={j} />)}</datalist>
        </Field>
        <Field label="Needs customer approval from">
          <select value={customerOrgId} onChange={(e) => setCustomerOrgId(e.target.value)} className={inputCls}>
            <option value="">No customer approval</option>
            {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="Photos (up to 4, JPG/PNG/WebP, 1.5 MB each)"><input name="photos" type="file" multiple accept="image/jpeg,image/png,image/webp" className="text-sm" /></Field>
      </div>

      <h2 className="font-semibold">Parts</h2>
      <ol className="flex flex-col gap-3">
        {lines.map((l, i) => (
          <li key={i} className="grid gap-3 rounded-lg border border-border p-3 md:grid-cols-6">
            <Field label={`Part ${i + 1} description`} className="md:col-span-2"><input value={l.description} onChange={(e) => setLine(i, { description: e.target.value })} maxLength={160} placeholder="Front brake pads" className={inputCls} /></Field>
            <Field label="OEM number"><input value={l.oemNumber} onChange={(e) => setLine(i, { oemNumber: e.target.value })} maxLength={40} className={cn(inputCls, "font-mono")} /></Field>
            <Field label="Qty"><input type="number" min={1} max={50} value={l.quantity} onChange={(e) => setLine(i, { quantity: Number(e.target.value) })} className={inputCls} /></Field>
            <fieldset className="flex flex-col gap-1 text-sm md:col-span-2">
              <legend>Acceptable quality (none = any)</legend>
              <div className="flex flex-wrap gap-2">
                {QUALITIES.map(([v, lbl]) => (
                  <label key={v} className="inline-flex items-center gap-1 text-xs">
                    <input type="checkbox" checked={l.qualities.includes(v)} onChange={(e) => setLine(i, { qualities: e.target.checked ? [...l.qualities, v] : l.qualities.filter((q) => q !== v) })} />
                    {lbl}
                  </label>
                ))}
              </div>
            </fieldset>
            <Field label="Notes" className="md:col-span-5"><input value={l.notes} onChange={(e) => setLine(i, { notes: e.target.value })} maxLength={300} className={inputCls} /></Field>
            <div className="flex items-end">
              {lines.length > 1 && <button type="button" onClick={() => setLines(lines.filter((_, j) => j !== i))} className={ghostCls}>Remove</button>}
            </div>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={lines.length >= 20} onClick={() => setLines([...lines, emptyLine()])} className={ghostCls}>Add another part</button>
        <button disabled={pending || !vinOk} className={btnCls}>{pending ? "Sending…" : "Send to matched suppliers"}</button>
        <Feedback msg={msg} />
      </div>
    </form>
  )
}

export function CancelRequestButton({ id }: { id: string }) {
  const { msg, pending, run } = useRun()
  return (
    <span className="inline-flex items-center gap-2">
      <button disabled={pending} onClick={() => confirm("Cancel this request? Suppliers will stop quoting.") && run(() => cancelRequestAction(id))} className={ghostCls}>Cancel request</button>
      <Feedback msg={msg} />
    </span>
  )
}

/* ───────────── Quotation (supplier) ───────────── */

export function QuoteForm({ requestId, lineId, defaults, stock, existingId }: {
  requestId: string
  lineId: string
  defaults: { partNumber: string; brand: string; quality: string; unitPrice: string; warrantyMonths: string; leadTimeDays: string; deliveryFee: string; availability: string; notes: string }
  stock: { id: string; label: string; partNumber: string; brand: string; quality: string; unitPrice: number; warrantyMonths: number; leadTimeDays: number }[]
  existingId: string | null
}) {
  const [v, setV] = useState(defaults)
  const [inventoryItemId, setInv] = useState("")
  const { msg, pending, run } = useRun()
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setV({ ...v, [k]: e.target.value })
  return (
    <form
      className="grid gap-2 rounded-lg border border-dashed border-border p-3 md:grid-cols-4"
      onSubmit={(e) => {
        e.preventDefault()
        run(() => submitQuoteAction({
          requestId, lineId, partNumber: v.partNumber, brand: v.brand, quality: v.quality, unitPrice: Number(v.unitPrice), deliveryFee: Number(v.deliveryFee || 0),
          warrantyMonths: Number(v.warrantyMonths || 0), availability: v.availability, leadTimeDays: Number(v.leadTimeDays || 0), inventoryItemId: inventoryItemId || null, notes: v.notes,
        }))
      }}
    >
      {stock.length > 0 && (
        <Field label="Quote from my stock" className="md:col-span-4">
          <select value={inventoryItemId} className={inputCls} onChange={(e) => {
            setInv(e.target.value)
            const s = stock.find((x) => x.id === e.target.value)
            if (s) setV({ ...v, partNumber: s.partNumber, brand: s.brand, quality: s.quality, unitPrice: String(s.unitPrice), warrantyMonths: String(s.warrantyMonths), leadTimeDays: String(s.leadTimeDays), availability: s.leadTimeDays === 0 ? "in_stock" : "to_order" })
          }}>
            <option value="">Not from stock</option>
            {stock.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </Field>
      )}
      <Field label="Part number"><input required value={v.partNumber} onChange={set("partNumber")} maxLength={40} className={cn(inputCls, "font-mono")} /></Field>
      <Field label="Brand"><input required value={v.brand} onChange={set("brand")} maxLength={60} className={inputCls} /></Field>
      <Field label="Quality">
        <select value={v.quality} onChange={set("quality")} className={inputCls}>{QUALITIES.map(([q, l]) => <option key={q} value={q}>{l}</option>)}</select>
      </Field>
      <Field label="Unit price (AED)"><input required type="number" min={1} step="0.01" value={v.unitPrice} onChange={set("unitPrice")} className={inputCls} /></Field>
      <Field label="Delivery fee (AED)"><input type="number" min={0} step="0.01" value={v.deliveryFee} onChange={set("deliveryFee")} className={inputCls} /></Field>
      <Field label="Warranty (months)"><input type="number" min={0} max={120} value={v.warrantyMonths} onChange={set("warrantyMonths")} className={inputCls} /></Field>
      <Field label="Availability">
        <select value={v.availability} onChange={set("availability")} className={inputCls}>
          <option value="in_stock">In stock</option><option value="to_order">To order</option><option value="backorder">Back-order</option>
        </select>
      </Field>
      <Field label="Lead time (days)"><input type="number" min={0} max={120} value={v.leadTimeDays} onChange={set("leadTimeDays")} className={inputCls} /></Field>
      <Field label="Notes" className="md:col-span-3"><input value={v.notes} onChange={set("notes")} maxLength={300} className={inputCls} /></Field>
      <div className="flex flex-wrap items-end gap-2">
        <button disabled={pending} className={btnCls}>{existingId ? "Update quote" : "Submit quote"}</button>
        {existingId && <button type="button" disabled={pending} onClick={() => run(() => withdrawQuoteAction(existingId))} className={ghostCls}>Withdraw</button>}
      </div>
      <div className="md:col-span-4"><Feedback msg={msg} /></div>
    </form>
  )
}

/* ───────────── Compare & accept (buyer) ───────────── */

export type CompareRow = {
  id: string
  supplier: string
  verified: boolean
  partNumber: string
  brand: string
  quality: string
  unitPrice: number
  qty: number
  landedTotal: number
  warrantyMonths: number
  availability: string
  eta: string
  score: number
  recommended: boolean
  reasons: string[]
  flags: string[]
}

const QL: Record<string, string> = Object.fromEntries(QUALITIES)

export function ComparePanel({ requestId, lines, canAccept }: { requestId: string; lines: { id: string; title: string; awarded: boolean; rows: CompareRow[] }[]; canAccept: boolean }) {
  const initial = useMemo(() => Object.fromEntries(lines.filter((l) => !l.awarded).map((l) => [l.id, l.rows.find((r) => r.recommended)?.id ?? ""])), [lines])
  const [pick, setPick] = useState<Record<string, string>>(initial)
  const { msg, pending, run } = useRun()
  const chosen = Object.values(pick).filter(Boolean)
  const total = lines.flatMap((l) => l.rows).filter((r) => chosen.includes(r.id)).reduce((s, r) => s + r.landedTotal, 0)

  return (
    <div className="flex flex-col gap-4">
      {lines.map((l) => (
        <section key={l.id} className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4">
          <h3 className="font-semibold">{l.title}{l.awarded && <span className="ms-2 rounded-full bg-emerald-600 px-2 py-0.5 text-xs text-primary-foreground">Ordered</span>}</h3>
          {l.rows.length === 0 && <p className="text-sm text-muted-foreground">No quotations yet. Matched suppliers have been notified.</p>}
          {l.rows.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead className="text-start text-xs text-muted-foreground">
                  <tr className="border-b border-border">
                    {!l.awarded && canAccept && <th className="p-2 text-start"><span className="sr-only">Select</span></th>}
                    <th className="p-2 text-start">Supplier</th><th className="p-2 text-start">Part</th><th className="p-2 text-start">Condition</th>
                    <th className="p-2 text-end">Landed total</th><th className="p-2 text-start">Warranty</th><th className="p-2 text-start">Availability</th><th className="p-2 text-start">Delivery by</th><th className="p-2 text-end">AI score</th>
                  </tr>
                </thead>
                <tbody>
                  {l.rows.map((r) => (
                    <tr key={r.id} className={cn("border-b border-border align-top last:border-0", r.recommended && "bg-primary/5")}>
                      {!l.awarded && canAccept && (
                        <td className="p-2">
                          <input type="radio" name={`line-${l.id}`} aria-label={`Choose ${r.supplier}`} checked={pick[l.id] === r.id} onChange={() => setPick({ ...pick, [l.id]: r.id })} />
                        </td>
                      )}
                      <td className="p-2">
                        <div className="font-medium">{r.supplier}</div>
                        <div className="text-xs text-muted-foreground">{r.verified ? "Verified business" : "Pending verification"}</div>
                      </td>
                      <td className="p-2"><div className="font-mono text-xs">{r.partNumber}</div><div className="text-xs">{r.brand}</div></td>
                      <td className="p-2">{QL[r.quality] ?? r.quality}</td>
                      <td className="p-2 text-end font-mono">AED {r.landedTotal.toLocaleString("en-AE")}<div className="text-xs text-muted-foreground">{r.qty} × {r.unitPrice}</div></td>
                      <td className="p-2">{r.warrantyMonths ? `${r.warrantyMonths} mo` : "None"}</td>
                      <td className="p-2">{r.availability.replace("_", " ")}</td>
                      <td className="p-2">{r.eta}</td>
                      <td className="p-2 text-end">
                        <span className="font-mono">{r.score}</span>
                        {r.recommended && <div className="text-xs font-medium text-primary">Recommended</div>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {l.rows.filter((r) => r.recommended || r.flags.length).map((r) => (
            <div key={r.id} className="text-xs leading-relaxed text-muted-foreground">
              <span className="font-medium text-foreground">{r.supplier}:</span> {r.reasons.join(" · ")}
              {r.flags.length > 0 && <span className="text-amber-600 dark:text-amber-400"> · {r.flags.join(" · ")}</span>}
            </div>
          ))}
        </section>
      ))}
      {canAccept && lines.some((l) => !l.awarded && l.rows.length) && (
        <div className="sticky bottom-2 flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3 shadow-sm">
          <span className="text-sm">{chosen.length} selected · <span className="font-mono">AED {total.toLocaleString("en-AE")}</span> before VAT</span>
          <button disabled={pending || chosen.length === 0} onClick={() => confirm(`Accept ${chosen.length} quotation(s) and create purchase orders?`) && run(() => acceptQuotesAction(requestId, chosen))} className={btnCls}>
            {pending ? "Creating orders…" : "Accept & create purchase orders"}
          </button>
          <Feedback msg={msg} />
        </div>
      )}
    </div>
  )
}

/* ───────────── Orders ───────────── */

export function OrderActions({ orderId, version, allowed, lines }: { orderId: string; version: number; allowed: string[]; lines: { lineId: string; description: string; quantity: number }[] }) {
  const { msg, pending, run } = useRun()
  const [reason, setReason] = useState("")
  const [ship, setShip] = useState({ carrier: "", trackingRef: "", eta: "" })
  const [serials, setSerials] = useState<Record<string, string>>({})
  const [result, setResult] = useState<"correct" | "incorrect">("correct")
  const act = (a: unknown) => run(() => orderAction(orderId, a, version))
  if (allowed.length === 0) return null
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
      <h2 className="font-semibold">Next step</h2>
      <div className="flex flex-wrap gap-2">
        {allowed.includes("customer_approve") && <button disabled={pending} onClick={() => act({ type: "customer_approve" })} className={btnCls}>Approve purchase</button>}
        {allowed.includes("confirm") && <button disabled={pending} onClick={() => act({ type: "confirm" })} className={btnCls}>Confirm order & reserve stock</button>}
        {allowed.includes("invoice") && <button disabled={pending} onClick={() => act({ type: "invoice" })} className={ghostCls}>Issue invoice</button>}
      </div>
      {allowed.includes("ship") && (
        <div className="grid gap-2 md:grid-cols-4">
          <Field label="Carrier"><input value={ship.carrier} onChange={(e) => setShip({ ...ship, carrier: e.target.value })} maxLength={60} className={inputCls} /></Field>
          <Field label="Tracking ref"><input value={ship.trackingRef} onChange={(e) => setShip({ ...ship, trackingRef: e.target.value })} maxLength={60} className={inputCls} /></Field>
          <Field label="ETA"><input type="date" value={ship.eta} onChange={(e) => setShip({ ...ship, eta: e.target.value })} className={inputCls} /></Field>
          <div className="flex items-end"><button disabled={pending} onClick={() => act({ type: "ship", ...ship, eta: ship.eta || null })} className={btnCls}>Mark shipped</button></div>
        </div>
      )}
      {allowed.includes("receive") && (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-muted-foreground">Enter the serial or batch numbers printed on each part (comma separated). Each unit gets a digital parts passport.</p>
          {lines.map((l) => (
            <Field key={l.lineId} label={`${l.description} × ${l.quantity}`}>
              <input value={serials[l.lineId] ?? ""} onChange={(e) => setSerials({ ...serials, [l.lineId]: e.target.value })} maxLength={2000} placeholder="Optional — leave blank if not printed" className={cn(inputCls, "font-mono")} />
            </Field>
          ))}
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <label className="inline-flex items-center gap-1"><input type="radio" checked={result === "correct"} onChange={() => setResult("correct")} /> Correct parts received</label>
            <label className="inline-flex items-center gap-1"><input type="radio" checked={result === "incorrect"} onChange={() => setResult("incorrect")} /> Wrong / damaged</label>
          </div>
          <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="Receiving note" aria-label="Receiving note" className={inputCls} />
          <button disabled={pending} onClick={() => act({ type: "receive", result, note: reason, serials: Object.fromEntries(Object.entries(serials).map(([k, v]) => [k, v.split(",").map((s) => s.trim()).filter(Boolean)])) })} className={cn(btnCls, "self-start")}>Confirm delivery</button>
        </div>
      )}
      {(allowed.includes("customer_decline") || allowed.includes("cancel")) && (
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Reason" className="min-w-48 flex-1"><input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} className={inputCls} /></Field>
          {allowed.includes("customer_decline") && <button disabled={pending} onClick={() => act({ type: "customer_decline", reason })} className={ghostCls}>Decline</button>}
          {allowed.includes("cancel") && <button disabled={pending} onClick={() => confirm("Cancel this order?") && act({ type: "cancel", reason })} className={ghostCls}>Cancel order</button>}
        </div>
      )}
      <Feedback msg={msg} />
    </div>
  )
}

export function PassportFitment({ passportId, inspected, installed, defaultVin }: { passportId: string; inspected: boolean; installed: boolean; defaultVin: string }) {
  const { msg, pending, run } = useRun()
  const [note, setNote] = useState("")
  const [f, setF] = useState({ vin: defaultVin, mileageKm: "", technician: "", at: new Date().toISOString().slice(0, 10) })
  if (installed) return <span className="text-xs text-emerald-600 dark:text-emerald-400">Installed · warranty active</span>
  return (
    <div className="flex flex-col gap-2">
      {!inspected ? (
        <div className="flex flex-wrap items-center gap-2">
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Inspection note" aria-label="Inspection note" className={cn(inputCls, "max-w-56")} />
          <button disabled={pending} onClick={() => run(() => inspectPassportAction(passportId, true, note))} className={ghostCls}>Passed QC</button>
          <button disabled={pending} onClick={() => run(() => inspectPassportAction(passportId, false, note))} className={ghostCls}>Failed QC</button>
        </div>
      ) : (
        <div className="grid gap-2 md:grid-cols-5">
          <input value={f.vin} onChange={(e) => setF({ ...f, vin: e.target.value })} maxLength={17} placeholder="VIN" aria-label="Installed on VIN" className={cn(inputCls, "font-mono uppercase md:col-span-2")} />
          <input type="number" min={0} value={f.mileageKm} onChange={(e) => setF({ ...f, mileageKm: e.target.value })} placeholder="Mileage km" aria-label="Mileage at installation" className={inputCls} />
          <input value={f.technician} onChange={(e) => setF({ ...f, technician: e.target.value })} maxLength={80} placeholder="Technician" aria-label="Technician" className={inputCls} />
          <input type="date" value={f.at} onChange={(e) => setF({ ...f, at: e.target.value })} aria-label="Installation date" className={inputCls} />
          <button disabled={pending} onClick={() => run(() => installPassportAction(passportId, { ...f, mileageKm: Number(f.mileageKm) }))} className={cn(btnCls, "md:col-span-5 md:justify-self-start")}>Record installation & activate warranty</button>
        </div>
      )}
      <Feedback msg={msg} />
    </div>
  )
}

/* ───────────── Inventory ───────────── */

export function InventoryImport() {
  const [report, setReport] = useState<{ created: number; updated: number; unchanged: number; errors: { row: number; message: string }[] } | null>(null)
  const [pending, start] = useTransition()
  const [msg, setMsg] = useState<Msg>(null)
  const router = useRouter()
  const submit = (form: HTMLFormElement, dryRun: boolean) => {
    const fd = new FormData(form)
    fd.set("dryRun", String(dryRun))
    start(async () => {
      const r = await importInventoryAction(fd)
      if (!r.ok) { setMsg({ ok: false, text: r.error }); setReport(null); return }
      setMsg({ ok: true, text: r.message ?? "Done." })
      setReport(r.data ?? null)
      if (!dryRun) router.refresh()
    })
  }
  return (
    <form className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4" onSubmit={(e) => { e.preventDefault(); submit(e.currentTarget, false) }}>
      <h2 className="font-semibold">Import stock from Excel or CSV</h2>
      <p className="text-xs leading-relaxed text-muted-foreground">
        Columns: <code className="font-mono">part_number, brand, description, quality, unit_price, quantity, warranty_months, lead_time_days, makes</code>. Existing rows with the same part number, brand and quality are updated, never duplicated.
      </p>
      <input name="file" type="file" accept=".csv,.xlsx,.xls,text/csv" aria-label="Stock file" className="text-sm" />
      <textarea name="text" rows={4} maxLength={2_000_000} placeholder={"…or paste CSV here\npart_number,brand,description,quality,unit_price,quantity\n04465-60320,Toyota,Brake pads,genuine,640,10"} aria-label="Paste CSV" className="rounded-md border border-border bg-background p-2 font-mono text-xs" />
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={pending} onClick={(e) => submit(e.currentTarget.form!, true)} className={ghostCls}>Preview changes</button>
        <button disabled={pending} className={btnCls}>Import</button>
      </div>
      <Feedback msg={msg} />
      {report && (
        <div className="text-sm">
          <p>{report.created} new · {report.updated} updated · {report.unchanged} unchanged · {report.errors.length} rejected</p>
          {report.errors.length > 0 && (
            <ul className="mt-1 max-h-40 overflow-y-auto text-xs text-destructive">
              {report.errors.slice(0, 50).map((e, i) => <li key={i}>Row {e.row}: {e.message}</li>)}
            </ul>
          )}
        </div>
      )}
    </form>
  )
}

export function StockEditor({ id, quantity, unitPrice }: { id: string; quantity: number; unitPrice: number }) {
  const [q, setQ] = useState(String(quantity))
  const [p, setP] = useState(String(unitPrice))
  const { msg, pending, run } = useRun()
  const dirty = q !== String(quantity) || p !== String(unitPrice)
  return (
    <div className="flex items-center gap-1">
      <input type="number" min={0} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Quantity" className="h-8 w-16 rounded-md border border-border bg-background px-1 text-sm" />
      <input type="number" min={1} step="0.01" value={p} onChange={(e) => setP(e.target.value)} aria-label="Unit price" className="h-8 w-20 rounded-md border border-border bg-background px-1 text-sm" />
      {dirty && <button disabled={pending} onClick={() => run(() => adjustStockAction(id, Number(q), Number(p)))} className="h-8 rounded-md bg-primary px-2 text-xs text-primary-foreground">Save</button>}
      {msg && !msg.ok && <span className="text-xs text-destructive">{msg.text}</span>}
    </div>
  )
}

export function MarkReadButton() {
  const { pending, run } = useRun()
  return <button disabled={pending} onClick={() => run(() => markNotificationsRead())} className={ghostCls}>Mark all read</button>
}

/* ───────────── Admin settings ───────────── */

type Plan = { id: string; name: string; monthlyFee: number; commissionPct: number; maxActiveQuotes: number | null }
export function MarketConfigForm({ config, suppliers, save = updateMarketConfig }: { config: { commissionsEnabled: boolean; defaultCommissionPct: number; membershipsEnabled: boolean; quoteWindowHours: number; plans: Plan[]; supplierPlans: Record<string, string> }; suppliers: { id: string; name: string }[]; save?: (raw: unknown) => Promise<{ ok: boolean; message?: string; error?: string }> }) {
  const [c, setC] = useState(config)
  const { msg, pending, run } = useRun()
  const setPlan = (i: number, patch: Partial<Plan>) => setC({ ...c, plans: c.plans.map((p, j) => (j === i ? { ...p, ...patch } : p)) })
  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); run(() => save(c)) }}>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={c.commissionsEnabled} onChange={(e) => setC({ ...c, commissionsEnabled: e.target.checked })} /> Charge commission on orders</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={c.membershipsEnabled} onChange={(e) => setC({ ...c, membershipsEnabled: e.target.checked })} /> Supplier membership plans</label>
        <Field label="Default commission %"><input type="number" min={0} max={25} step="0.1" value={c.defaultCommissionPct} onChange={(e) => setC({ ...c, defaultCommissionPct: Number(e.target.value) })} className={inputCls} /></Field>
        <Field label="Quotation window (hours)"><input type="number" min={1} max={168} value={c.quoteWindowHours} onChange={(e) => setC({ ...c, quoteWindowHours: Number(e.target.value) })} className={inputCls} /></Field>
      </div>
      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">Plans</h3>
        {c.plans.map((p, i) => (
          <div key={p.id} className="grid grid-cols-2 gap-2 md:grid-cols-4">
            <input value={p.name} onChange={(e) => setPlan(i, { name: e.target.value })} aria-label="Plan name" className={inputCls} />
            <input type="number" min={0} value={p.monthlyFee} onChange={(e) => setPlan(i, { monthlyFee: Number(e.target.value) })} aria-label="Monthly fee AED" className={inputCls} />
            <input type="number" min={0} max={25} step="0.1" value={p.commissionPct} onChange={(e) => setPlan(i, { commissionPct: Number(e.target.value) })} aria-label="Commission %" className={inputCls} />
            <input type="number" min={1} value={p.maxActiveQuotes ?? ""} placeholder="Unlimited" onChange={(e) => setPlan(i, { maxActiveQuotes: e.target.value ? Number(e.target.value) : null })} aria-label="Max active quotes" className={inputCls} />
          </div>
        ))}
        <p className="text-xs text-muted-foreground">Name · monthly fee (AED) · commission % · max active quotes</p>
      </div>
      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">Supplier plan assignment</h3>
        <div className="grid gap-2 md:grid-cols-2">
          {suppliers.map((s) => (
            <Field key={s.id} label={s.name}>
              <select value={c.supplierPlans[s.id] ?? ""} onChange={(e) => setC({ ...c, supplierPlans: { ...c.supplierPlans, [s.id]: e.target.value } })} className={inputCls}>
                <option value="">Default</option>
                {c.plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </Field>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={pending} className={btnCls}>Save settings</button>
        <Feedback msg={msg} />
      </div>
    </form>
  )
}
