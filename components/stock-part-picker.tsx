"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { Loader2, PackageCheck, Search } from "lucide-react"
import { Button, Input } from "@/components/ui"
import { takePartFromStock } from "@/lib/actions-stock-job"
import { cn, formatCurrency } from "@/lib/utils"

export type StockOption = {
  id: string
  name: string
  partNo: string
  supplierPartNo: string
  supplier: string
  quantity: number
  unit: string
  salePrice: number
}

export function StockPartPicker({
  jobId,
  items,
  onDone,
  onManual,
}: {
  jobId: string
  items: StockOption[]
  onDone: (message: string) => void
  onManual?: () => void
}) {
  const router = useRouter()
  const [query, setQuery] = React.useState("")
  const [selected, setSelected] = React.useState<StockOption | null>(null)
  const [qty, setQty] = React.useState("1")
  const [error, setError] = React.useState<string | null>(null)
  const [pending, start] = React.useTransition()

  const q = query.trim().toLowerCase()
  const matches = (q
    ? items.filter((i) =>
        [i.name, i.partNo, i.supplierPartNo, i.supplier].some((v) => v.toLowerCase().includes(q)),
      )
    : items
  ).slice(0, 80)

  const submit = () => {
    if (!selected) return
    setError(null)
    start(async () => {
      const res = await takePartFromStock(jobId, selected.id, Number(qty))
      if (!res.ok) return setError(res.error)
      router.refresh()
      onDone(res.message)
    })
  }

  return (
    <div className="mb-4 flex flex-col gap-3 rounded-lg border border-border bg-background/40 p-3">
      <label className="relative flex items-center">
        <span className="sr-only">Search stock</span>
        <Search className="pointer-events-none absolute left-3 h-4 w-4 text-muted-foreground" aria-hidden />
        <Input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by name, part number or supplier (e.g. Wurth, Motul)"
          className="pl-9"
        />
      </label>

      <ul className="flex max-h-64 flex-col gap-1 overflow-y-auto" role="listbox" aria-label="Parts in stock">
        {matches.length === 0 && (
          <li className="py-3 text-center text-sm text-muted-foreground">No matching parts in stock.</li>
        )}
        {matches.map((i) => (
          <li key={i.id}>
            <button
              type="button"
              role="option"
              aria-selected={selected?.id === i.id}
              onClick={() => {
                setSelected(i)
                setQty("1")
              }}
              className={cn(
                "flex w-full items-center justify-between gap-3 rounded-md border px-3 py-2 text-left text-sm transition-colors",
                selected?.id === i.id ? "border-primary bg-primary/10" : "border-transparent hover:bg-muted/40",
              )}
            >
              <span className="min-w-0">
                <span className="block truncate font-medium">{i.name}</span>
                {(i.partNo || i.supplierPartNo || i.supplier) && (
                  <span className="block truncate text-xs text-muted-foreground">
                    {[i.partNo, i.supplierPartNo && i.supplierPartNo !== i.partNo ? `Supp. # ${i.supplierPartNo}` : "", i.supplier]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                )}
              </span>
              <span className="flex shrink-0 flex-col items-end text-xs">
                <span className="font-medium text-foreground">
                  {i.salePrice > 0 ? `${formatCurrency(i.salePrice)} / ${i.unit}` : "No sale price"}
                </span>
                <span className="text-muted-foreground">
                  {i.quantity} {i.unit} in stock
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>

      {error && <p className="text-xs text-red-300">{error}</p>}

      {selected && (
        <p className="text-xs text-muted-foreground">
          Customer price:{" "}
          <span className="font-medium text-foreground">
            {selected.salePrice > 0 ? formatCurrency(selected.salePrice * (Number(qty) || 0)) : "not set in stock"}
          </span>
        </p>
      )}

      <div className="flex flex-wrap items-end justify-end gap-2">
        {onManual && (
          <Button type="button" variant="ghost" size="sm" onClick={onManual} className="mr-auto">
            Not in stock? Add a new part
          </Button>
        )}
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Qty
          <Input
            type="number"
            min="0.01"
            step="any"
            max={selected?.quantity}
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            className="w-24"
          />
        </label>
        <Button type="button" size="sm" onClick={submit} disabled={!selected || pending}>
          {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PackageCheck className="h-3.5 w-3.5" />}
          Take from stock
        </Button>
      </div>
    </div>
  )
}
