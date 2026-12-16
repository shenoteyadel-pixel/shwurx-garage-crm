"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Card } from "@/components/ui"
import {
  cancelSalesOrder,
  createSalesInvoice,
  invoiceAndPay,
  recordSalesPayment,
  returnSalesItems,
  sendOrderToStore,
  trimOrderToIssued,
  updateSalesOrderPrices,
  type SalesResult,
} from "@/lib/actions-parts-sales"
import { cancelInvoice } from "@/lib/actions-crm"
import { aed } from "@/lib/parts-sales-labels"
import { cn } from "@/lib/utils"
import { Ban, Loader2, Pencil, Printer } from "lucide-react"

type Props = {
  orderId: string
  status: string
  paymentMethod: "cash" | "card"
  canManage: boolean
  isOwner?: boolean
  short: boolean
  partlyIssued: boolean
  invoice: { id: string; invoice_number: string; total: number; amount_paid: number; status: string } | null
  lines: { id: string; description: string; returnable: number; quantity: number; unitPrice: number; discount: number }[]
  orderDiscount: number
}

const btn = "inline-flex h-10 items-center justify-center gap-2 rounded-md px-4 text-sm font-medium disabled:opacity-50"
const primary = cn(btn, "bg-primary text-primary-foreground hover:opacity-90")
const outline = cn(btn, "border border-border hover:bg-muted")
const inputCls = "h-9 rounded-md border border-border bg-background px-3 text-sm"

export function OrderActions({ orderId, status, paymentMethod, canManage, isOwner = false, short, partlyIssued, invoice, lines, orderDiscount }: Props) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [mode, setMode] = useState<"none" | "cancel" | "return" | "trim" | "edit">("none")
  const [edits, setEdits] = useState<Record<string, { qty: string; price: string; discount: string }>>({})
  const [editDiscount, setEditDiscount] = useState(String(orderDiscount))
  const canEdit = isOwner && !invoice && ["draft", "confirmed", "reserved", "issued"].includes(status)

  function startEdit() {
    setEdits(
      Object.fromEntries(
        lines.map((l) => [l.id, { qty: String(l.quantity), price: String(l.unitPrice), discount: String(l.discount) }]),
      ),
    )
    setEditDiscount(String(orderDiscount))
    setMode("edit")
  }
  const editSubtotal = lines.reduce((s, l) => {
    const e = edits[l.id]
    return s + (e ? (Number(e.qty) || 0) * (Number(e.price) || 0) - (Number(e.discount) || 0) : 0)
  }, 0)
  const qtyRaised = lines.some((l) => (Number(edits[l.id]?.qty) || 0) > l.quantity)
  const qtyLowered = lines.some((l) => edits[l.id] && (Number(edits[l.id].qty) || 0) < l.quantity)
  const canTrim = ["confirmed", "reserved"].includes(status) && partlyIssued
  const [reason, setReason] = useState("")
  const [amount, setAmount] = useState("")
  const [method, setMethod] = useState<string>(paymentMethod)
  const [saleMethod, setSaleMethod] = useState<"cash" | "card">(paymentMethod)
  const [reference, setReference] = useState("")
  const [returns, setReturns] = useState<Record<string, { qty: number; damaged: boolean }>>({})
  const [returnKey, setReturnKey] = useState(() => crypto.randomUUID())

  const balance = invoice ? Math.max(invoice.total - invoice.amount_paid, 0) : 0
  const canSend = ["draft", "confirmed"].includes(status) || (status === "reserved" && short)
  const canCancel = ["draft", "confirmed", "reserved"].includes(status) || (status === "issued" && !invoice && isOwner)
  const canReturn = ["issued", "invoiced"].includes(status) && lines.some((l) => l.returnable > 0)

  function run(fn: () => Promise<SalesResult>, after?: (r: SalesResult) => void) {
    setError(null)
    startTransition(async () => {
      const res = await fn()
      if (!res.ok) setError(res.error)
      else {
        after?.(res)
        router.refresh()
      }
    })
  }

  if (!canManage) {
    return invoice ? (
      <Card className="flex flex-col gap-2 p-4 lg:w-80">
        <InvoiceSummary invoice={invoice} balance={balance} isOwner={isOwner} />
      </Card>
    ) : null
  }

  return (
    <Card className="flex flex-col gap-4 p-4 lg:sticky lg:top-4 lg:w-80">
      <h2 className="text-sm font-semibold">Next step</h2>

      {canSend && (
        <button type="button" className={primary} disabled={pending} onClick={() => run(() => sendOrderToStore(orderId))}>
          {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          {status === "draft" ? "Send to store" : "Try to reserve missing parts"}
        </button>
      )}
      {status === "reserved" && !short && <p className="text-sm text-muted-foreground">Waiting for the store to scan and issue the parts.</p>}
      {status === "confirmed" && <p className="text-sm text-amber-300">Some parts are not in stock. Reserve again once stock arrives.</p>}

      {canTrim && mode !== "trim" && (
        <button type="button" className={outline} disabled={pending} onClick={() => setMode("trim")}>
          Invoice issued parts only
        </button>
      )}
      {mode === "trim" && (
        <form
          className="flex flex-col gap-2 rounded-md border border-border p-3"
          onSubmit={(e) => {
            e.preventDefault()
            run(() => trimOrderToIssued(orderId, reason), () => {
              setMode("none")
              setReason("")
            })
          }}
        >
          <p className="text-sm leading-relaxed">
            The order will be cut down to the parts already issued. Anything not issued goes back to free stock and the total is worked out again. You can then create the invoice.
          </p>
          <label htmlFor="trim-reason" className="text-xs text-muted-foreground">
            Reason (optional)
          </label>
          <input
            id="trim-reason"
            className={inputCls}
            placeholder="e.g. Customer took only what was in stock"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={300}
          />
          <div className="flex gap-2">
            <button type="button" className={cn(outline, "flex-1")} onClick={() => setMode("none")}>
              Back
            </button>
            <button type="submit" className={cn(primary, "flex-1")} disabled={pending}>
              {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Confirm
            </button>
          </div>
        </form>
      )}

      {status === "issued" && !invoice && (
        <div className="flex flex-col gap-2">
          <div className="flex gap-2" role="radiogroup" aria-label="Payment method">
            {(["cash", "card"] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={saleMethod === m}
                onClick={() => setSaleMethod(m)}
                className={cn(
                  "h-9 flex-1 rounded-md border text-sm capitalize",
                  saleMethod === m ? "border-primary bg-primary/10 font-medium" : "border-border hover:bg-muted",
                )}
              >
                {m}
              </button>
            ))}
          </div>
          <button
            type="button"
            className={primary}
            disabled={pending}
            onClick={() => run(() => invoiceAndPay(orderId, saleMethod))}
          >
            {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Create invoice & take {saleMethod}
          </button>
          <button type="button" className={outline} disabled={pending} onClick={() => run(() => createSalesInvoice(orderId))}>
            Create invoice only (pay later)
          </button>
        </div>
      )}

      {invoice && (
        <>
          <InvoiceSummary invoice={invoice} balance={balance} isOwner={isOwner} />
          {balance > 0 && invoice.status !== "cancelled" && (
            <form
              className="flex flex-col gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                run(
                  () => recordSalesPayment({ orderId, amount: Number(amount), method, reference: reference || null }),
                  () => {
                    setAmount("")
                    setReference("")
                  },
                )
              }}
            >
              <h3 className="text-xs font-semibold text-muted-foreground">Take payment</h3>
              <div className="flex gap-2">
                <label className="sr-only" htmlFor="pay-amount">
                  Amount
                </label>
                <input
                  id="pay-amount"
                  type="number"
                  min={0.01}
                  step="0.01"
                  max={balance}
                  placeholder={balance.toFixed(2)}
                  className={cn(inputCls, "min-w-0 flex-1")}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  required
                />
                <label className="sr-only" htmlFor="pay-method">
                  Method
                </label>
                <select id="pay-method" className={inputCls} value={method} onChange={(e) => setMethod(e.target.value)}>
                  <option value="cash">Cash</option>
                  <option value="card">Card</option>
                  <option value="bank">Bank</option>
                  <option value="cheque">Cheque</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <label className="sr-only" htmlFor="pay-ref">
                Reference
              </label>
              <input
                id="pay-ref"
                className={inputCls}
                placeholder="Reference (optional)"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                maxLength={120}
              />
              <div className="flex gap-2">
                <button type="button" className={cn(outline, "flex-1")} onClick={() => setAmount(balance.toFixed(2))}>
                  Full amount
                </button>
                <button type="submit" className={cn(primary, "flex-1")} disabled={pending}>
                  Record
                </button>
              </div>
            </form>
          )}
        </>
      )}

      {mode === "cancel" && (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            run(() => cancelSalesOrder(orderId, reason), () => setMode("none"))
          }}
        >
          <label htmlFor="cancel-reason" className="text-xs text-muted-foreground">
            {status === "issued"
              ? "Why cancel? Issued parts are booked back into stock."
              : "Why cancel? Held parts go back to free stock."}
          </label>
          <input id="cancel-reason" className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} required minLength={3} maxLength={300} />
          <div className="flex gap-2">
            <button type="button" className={cn(outline, "flex-1")} onClick={() => setMode("none")}>
              Back
            </button>
            <button type="submit" className={cn(btn, "flex-1 bg-destructive text-destructive-foreground")} disabled={pending}>
              Cancel order
            </button>
          </div>
        </form>
      )}

      {mode === "return" && (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            run(
              () =>
                returnSalesItems({
                  orderId,
                  reason,
                  key: returnKey,
                  lines: Object.entries(returns).map(([orderItemId, v]) => ({ orderItemId, qty: v.qty, damaged: v.damaged })),
                }),
              () => {
                setMode("none")
                setReturns({})
                setReturnKey(crypto.randomUUID())
              },
            )
          }}
        >
          <h3 className="text-xs font-semibold text-muted-foreground">Customer return</h3>
          {lines
            .filter((l) => l.returnable > 0)
            .map((l) => {
              const v = returns[l.id] ?? { qty: 0, damaged: false }
              return (
                <div key={l.id} className="flex flex-col gap-1 text-sm">
                  <span className="truncate">{l.description}</span>
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-1 text-xs text-muted-foreground">
                      Qty
                      <input
                        type="number"
                        min={0}
                        max={l.returnable}
                        step={1}
                        className={cn(inputCls, "w-20")}
                        value={v.qty}
                        onChange={(e) =>
                          setReturns((p) => ({
                            ...p,
                            [l.id]: { ...v, qty: Math.min(l.returnable, Math.max(0, Math.floor(Number(e.target.value) || 0))) },
                          }))
                        }
                      />
                      <span>/ {l.returnable}</span>
                    </label>
                    <label className="flex items-center gap-1 text-xs text-muted-foreground">
                      <input
                        type="checkbox"
                        checked={v.damaged}
                        onChange={(e) => setReturns((p) => ({ ...p, [l.id]: { ...v, damaged: e.target.checked } }))}
                      />
                      Damaged
                    </label>
                  </div>
                </div>
              )
            })}
          <label htmlFor="return-reason" className="text-xs text-muted-foreground">
            Reason
          </label>
          <input id="return-reason" className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} required minLength={3} maxLength={300} />
          <div className="flex gap-2">
            <button type="button" className={cn(outline, "flex-1")} onClick={() => setMode("none")}>
              Back
            </button>
            <button type="submit" className={cn(primary, "flex-1")} disabled={pending}>
              Return to stock
            </button>
          </div>
          {invoice && <p className="text-xs text-muted-foreground">Refund the customer through Finance; the invoice is not changed.</p>}
        </form>
      )}

      {mode === "edit" && (
        <form
          className="flex flex-col gap-3 rounded-md border border-border p-3"
          onSubmit={(e) => {
            e.preventDefault()
            run(
              () =>
                updateSalesOrderPrices({
                  orderId,
                  discount: Number(editDiscount) || 0,
                  lines: lines.map((l) => ({
                    id: l.id,
                    qty: Number(edits[l.id]?.qty) || 0,
                    unitPrice: Number(edits[l.id]?.price) || 0,
                    discount: Number(edits[l.id]?.discount) || 0,
                  })),
                }),
              () => setMode("none"),
            )
          }}
        >
          <h3 className="text-xs font-semibold text-muted-foreground">Edit order (owner)</h3>
          {lines.map((l) => {
            const v = edits[l.id] ?? { qty: "", price: "", discount: "" }
            return (
              <div key={l.id} className="flex flex-col gap-1 text-sm">
                <span className="truncate">
                  {l.description} <span className="text-muted-foreground">(was × {l.quantity})</span>
                </span>
                <div className="flex gap-2">
                  <label className="flex w-20 shrink-0 flex-col gap-0.5 text-xs text-muted-foreground">
                    Qty
                    <input
                      type="number"
                      min={1}
                      max={10000}
                      step={1}
                      required
                      className={inputCls}
                      value={v.qty}
                      onChange={(e) => setEdits((p) => ({ ...p, [l.id]: { ...v, qty: e.target.value } }))}
                    />
                  </label>
                  <label className="flex min-w-0 flex-1 flex-col gap-0.5 text-xs text-muted-foreground">
                    Unit price
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      required
                      className={inputCls}
                      value={v.price}
                      onChange={(e) => setEdits((p) => ({ ...p, [l.id]: { ...v, price: e.target.value } }))}
                    />
                  </label>
                  <label className="flex min-w-0 flex-1 flex-col gap-0.5 text-xs text-muted-foreground">
                    Line discount
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      className={inputCls}
                      value={v.discount}
                      onChange={(e) => setEdits((p) => ({ ...p, [l.id]: { ...v, discount: e.target.value } }))}
                    />
                  </label>
                </div>
              </div>
            )
          })}
          <label className="flex flex-col gap-0.5 text-xs text-muted-foreground">
            Order discount
            <input
              type="number"
              min={0}
              step="0.01"
              className={inputCls}
              value={editDiscount}
              onChange={(e) => setEditDiscount(e.target.value)}
            />
          </label>
          <p className="text-xs text-muted-foreground">
            New subtotal {aed(Math.max(editSubtotal - (Number(editDiscount) || 0), 0))} + VAT.
          </p>
          {qtyLowered && <p className="text-xs text-muted-foreground">Lower quantity: the extra parts go back into stock.</p>}
          {qtyRaised && (
            <p className="text-xs text-muted-foreground">
              Higher quantity: the extra is sent to the store to issue before you can invoice.
            </p>
          )}
          <div className="flex gap-2">
            <button type="button" className={cn(outline, "flex-1")} onClick={() => setMode("none")}>
              Back
            </button>
            <button type="submit" className={cn(primary, "flex-1")} disabled={pending}>
              {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Save
            </button>
          </div>
        </form>
      )}

      {mode === "none" && (canCancel || canReturn || canEdit) && (
        <div className="flex flex-col gap-2 border-t border-border pt-3">
          {canEdit && (
            <button type="button" className={outline} onClick={startEdit}>
              <Pencil className="h-4 w-4" aria-hidden /> Edit order
            </button>
          )}
          {canReturn && (
            <button type="button" className={outline} onClick={() => setMode("return")}>
              Customer return
            </button>
          )}
          {canCancel && (
            <button type="button" className={cn(outline, "text-red-300")} onClick={() => setMode("cancel")}>
              Cancel order
            </button>
          )}
        </div>
      )}

      {error && (
        <p role="alert" className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-300">
          {error}
        </p>
      )}
    </Card>
  )
}

function InvoiceSummary({
  invoice,
  balance,
  isOwner = false,
}: {
  invoice: NonNullable<Props["invoice"]>
  balance: number
  isOwner?: boolean
}) {
  const router = useRouter()
  const [cancelling, startCancel] = useTransition()
  const [cancelError, setCancelError] = useState<string | null>(null)
  const active = invoice.status !== "cancelled"

  function cancel() {
    const paidNote = invoice.amount_paid > 0 ? ` ${aed(invoice.amount_paid)} was already paid — refund it through Finance.` : ""
    if (!window.confirm(`Cancel invoice ${invoice.invoice_number}? The sale goes back to "Issued" so you can make a new invoice.${paidNote}`)) return
    setCancelError(null)
    startCancel(async () => {
      try {
        await cancelInvoice(invoice.id)
        router.refresh()
      } catch (e) {
        setCancelError(e instanceof Error ? e.message : "Could not cancel the invoice.")
      }
    })
  }

  return (
    <div className="flex flex-col gap-1 rounded-md border border-border p-3 text-sm">
      <div className="flex items-center justify-between">
        <Link href={`/invoices/${invoice.id}`} className="font-mono font-semibold underline-offset-4 hover:underline">
          {invoice.invoice_number}
        </Link>
        <span className="text-xs capitalize text-muted-foreground">{invoice.status}</span>
      </div>
      <div className="flex justify-between text-muted-foreground">
        <span>Paid</span>
        <span className="tabular-nums">{aed(invoice.amount_paid)}</span>
      </div>
      <div className="flex justify-between font-semibold">
        <span>Balance</span>
        <span className="tabular-nums">{aed(balance)}</span>
      </div>
      <a
        href={`/invoices/${invoice.id}/print`}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-2 inline-flex h-9 items-center justify-center gap-2 rounded-md border border-border text-sm font-medium hover:bg-muted"
      >
        <Printer className="h-4 w-4" aria-hidden /> Print invoice
      </a>
      {isOwner && active && (
        <div className="mt-1 flex gap-2">
          <Link
            href={`/invoices/${invoice.id}/edit`}
            className="inline-flex h-9 flex-1 items-center justify-center gap-2 rounded-md border border-border text-sm font-medium hover:bg-muted"
          >
            <Pencil className="h-4 w-4" aria-hidden /> Edit
          </Link>
          <button
            type="button"
            onClick={cancel}
            disabled={cancelling}
            className="inline-flex h-9 flex-1 items-center justify-center gap-2 rounded-md border border-destructive/40 text-sm font-medium text-destructive hover:bg-destructive/10 disabled:opacity-50"
          >
            {cancelling ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Ban className="h-4 w-4" aria-hidden />} Cancel
          </button>
        </div>
      )}
      {cancelError && (
        <p role="alert" className="text-xs text-destructive">
          {cancelError}
        </p>
      )}
    </div>
  )
}
