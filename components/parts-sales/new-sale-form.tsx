"use client"

import { useMemo, useRef, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Card } from "@/components/ui"
import { createSalesOrder, searchSellableParts, type PartOption } from "@/lib/actions-parts-sales"
import { aed } from "@/lib/parts-sales-labels"
import { cn } from "@/lib/utils"
import { Loader2, Search, Trash2 } from "lucide-react"

type Line = PartOption & { qty: number; unitPrice: number }

const VAT_RATE = 5
const inputCls = "h-9 rounded-md border border-border bg-background px-3 text-sm"

export function NewSaleForm() {
  const router = useRouter()
  const [name, setName] = useState("")
  const [mobile, setMobile] = useState("")
  const [email, setEmail] = useState("")
  const [trn, setTrn] = useState("")
  const [tradeLicense, setTradeLicense] = useState("")
  const [payMethod, setPayMethod] = useState<"cash" | "card">("cash")
  const [notes, setNotes] = useState("")
  const [discount, setDiscount] = useState(0)
  const [lines, setLines] = useState<Line[]>([])
  const [q, setQ] = useState("")
  const [results, setResults] = useState<PartOption[]>([])
  const [searching, setSearching] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const searchSeq = useRef(0)

  function onSearch(value: string) {
    setQ(value)
    if (timer.current) clearTimeout(timer.current)
    if (value.trim().length < 2) {
      setResults([])
      return
    }
    timer.current = setTimeout(async () => {
      const seq = ++searchSeq.current
      setSearching(true)
      const found = await searchSellableParts(value)
      if (seq === searchSeq.current) {
        setResults(found)
        setSearching(false)
      }
    }, 250)
  }

  function addPart(p: PartOption) {
    setLines((prev) => {
      const hit = prev.find((l) => l.id === p.id)
      if (hit) return prev.map((l) => (l.id === p.id ? { ...l, qty: l.qty + 1 } : l))
      return [...prev, { ...p, qty: 1, unitPrice: p.price }]
    })
    setQ("")
    setResults([])
  }

  const totals = useMemo(() => {
    const subtotal = lines.reduce((s, l) => s + l.qty * l.unitPrice, 0)
    const taxable = Math.max(subtotal - discount, 0)
    const vat = (taxable * VAT_RATE) / 100
    return { subtotal, vat, total: taxable + vat }
  }, [lines, discount])

  function submit(sendToStore: boolean, asQuote = false) {
    setError(null)
    startTransition(async () => {
      const res = await createSalesOrder({
        customerName: name,
        customerMobile: mobile || null,
        customerEmail: email || null,
        customerTrn: trn || null,
        customerTradeLicense: tradeLicense || null,
        paymentMethod: payMethod,
        notes: notes || null,
        discount,
        sendToStore,
        lines: lines.map((l) => ({ itemId: l.id, qty: l.qty, unitPrice: l.unitPrice })),
      })
      if (!res.ok) setError(res.error)
      else router.push(asQuote ? `/parts-sales/${res.id}/quote` : `/parts-sales/${res.id}`)
    })
  }

  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
      <div className="flex min-w-0 flex-1 flex-col gap-6">
        <Card className="flex flex-col gap-4 p-4">
          <h2 className="text-sm font-semibold">Customer</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Name
              <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} maxLength={150} required />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Mobile
              <input className={inputCls} value={mobile} onChange={(e) => setMobile(e.target.value)} maxLength={30} inputMode="tel" />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Email (optional)
              <input type="email" className={inputCls} value={email} onChange={(e) => setEmail(e.target.value)} maxLength={200} />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              TRN number (optional)
              <input
                className={inputCls}
                value={trn}
                onChange={(e) => setTrn(e.target.value)}
                maxLength={20}
                inputMode="numeric"
                placeholder="15 digits"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground sm:col-span-2">
              Trade licence number (optional)
              <input className={inputCls} value={tradeLicense} onChange={(e) => setTradeLicense(e.target.value)} maxLength={60} />
            </label>
          </div>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-xs text-muted-foreground">Payment</legend>
            <div className="flex gap-2">
              {(["cash", "card"] as const).map((m) => (
                <label
                  key={m}
                  className={cn(
                    "flex h-9 flex-1 cursor-pointer items-center justify-center rounded-md border text-sm capitalize",
                    payMethod === m ? "border-primary bg-primary/10 font-medium" : "border-border hover:bg-muted",
                  )}
                >
                  <input
                    type="radio"
                    name="pay-method"
                    value={m}
                    checked={payMethod === m}
                    onChange={() => setPayMethod(m)}
                    className="sr-only"
                  />
                  {m}
                </label>
              ))}
            </div>
          </fieldset>
        </Card>

        <Card className="flex flex-col gap-4 p-4">
          <h2 className="text-sm font-semibold">Parts</h2>
          <div className="relative">
            <label htmlFor="part-search" className="sr-only">
              Search parts
            </label>
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" aria-hidden />
            <input
              id="part-search"
              className={cn(inputCls, "w-full pl-9")}
              placeholder="Search by name, SKU or part number"
              value={q}
              onChange={(e) => onSearch(e.target.value)}
              autoComplete="off"
            />
            {searching && <Loader2 className="absolute right-3 top-2.5 h-4 w-4 animate-spin text-muted-foreground" aria-hidden />}
            {results.length > 0 && (
              <ul className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-md border border-border bg-popover shadow-lg" role="listbox">
                {results.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => addPart(p)}
                      className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-muted"
                    >
                      <span className="min-w-0">
                        <span className="block truncate">{p.name}</span>
                        <span className="block truncate text-xs text-muted-foreground">{[p.sku, p.oem].filter(Boolean).join(" · ")}</span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end text-xs">
                        <span className="tabular-nums">{aed(p.price)}</span>
                        <span className={cn("tabular-nums", p.available > 0 ? "text-emerald-400" : "text-red-400")}>
                          {p.available} free
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {lines.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Search above to add parts.</p>
          ) : (
            <ul className="divide-y divide-border">
              {lines.map((l) => (
                <li key={l.id} className="flex flex-wrap items-center gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">{l.name}</p>
                    <p className={cn("text-xs", l.qty > l.available ? "text-amber-400" : "text-muted-foreground")}>
                      {l.available} free{l.qty > l.available ? " · short, will wait for stock" : ""}
                    </p>
                  </div>
                  <label className="flex items-center gap-1 text-xs text-muted-foreground">
                    Qty
                    <input
                      type="number"
                      min={1}
                      step={1}
                      className={cn(inputCls, "w-20")}
                      value={l.qty}
                      onChange={(e) =>
                        setLines((prev) => prev.map((x) => (x.id === l.id ? { ...x, qty: Math.max(1, Math.floor(Number(e.target.value) || 1)) } : x)))
                      }
                    />
                  </label>
                  <label className="flex items-center gap-1 text-xs text-muted-foreground">
                    Price
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      className={cn(inputCls, "w-28")}
                      value={l.unitPrice}
                      onChange={(e) =>
                        setLines((prev) => prev.map((x) => (x.id === l.id ? { ...x, unitPrice: Math.max(0, Number(e.target.value) || 0) } : x)))
                      }
                    />
                  </label>
                  <span className="w-28 text-right text-sm tabular-nums">{aed(l.qty * l.unitPrice)}</span>
                  <button
                    type="button"
                    onClick={() => setLines((prev) => prev.filter((x) => x.id !== l.id))}
                    className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                    aria-label={`Remove ${l.name}`}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-4">
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Notes
            <textarea
              className="min-h-20 rounded-md border border-border bg-background px-3 py-2 text-sm"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={1000}
            />
          </label>
        </Card>
      </div>

      <Card className="flex flex-col gap-3 p-4 lg:sticky lg:top-4 lg:w-80">
        <h2 className="text-sm font-semibold">Summary</h2>
        <dl className="flex flex-col gap-2 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Subtotal</dt>
            <dd className="tabular-nums">{aed(totals.subtotal)}</dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="text-muted-foreground">
              <label htmlFor="order-discount">Discount</label>
            </dt>
            <dd>
              <input
                id="order-discount"
                type="number"
                min={0}
                step="0.01"
                className={cn(inputCls, "w-28 text-right")}
                value={discount}
                onChange={(e) => setDiscount(Math.max(0, Number(e.target.value) || 0))}
              />
            </dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted-foreground">VAT {VAT_RATE}%</dt>
            <dd className="tabular-nums">{aed(totals.vat)}</dd>
          </div>
          <div className="flex justify-between border-t border-border pt-2 text-base font-semibold">
            <dt>Total</dt>
            <dd className="tabular-nums">{aed(totals.total)}</dd>
          </div>
        </dl>
        {error && (
          <p role="alert" className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-300">
            {error}
          </p>
        )}
        <button
          type="button"
          disabled={pending || lines.length === 0}
          onClick={() => submit(true)}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50"
        >
          {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Save and send to store
        </button>
        <button
          type="button"
          disabled={pending || lines.length === 0}
          onClick={() => submit(false)}
          className="h-10 rounded-md border border-border px-4 text-sm hover:bg-muted disabled:opacity-50"
        >
          Save as draft
        </button>
        <button
          type="button"
          disabled={pending || lines.length === 0}
          onClick={() => submit(false, true)}
          className="h-10 rounded-md border border-border px-4 text-sm hover:bg-muted disabled:opacity-50"
        >
          Save as quote
        </button>
        <p className="text-xs text-muted-foreground">
          Sending to the store holds the parts for 48 hours. A quote does not hold stock; send it to the store later from the sale page.
        </p>
      </Card>
    </div>
  )
}
