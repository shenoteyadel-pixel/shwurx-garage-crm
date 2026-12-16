import Link from "next/link"
import { notFound } from "next/navigation"
import { createClient, createServiceClient } from "@/lib/supabase/server"
import { getShellUser } from "@/lib/shell-user"
import { ctxCan, getSessionContext } from "@/lib/rbac/context"
import { AppShell } from "@/components/app-shell"
import { Card } from "@/components/ui"
import { OrderActions } from "@/components/parts-sales/order-actions"
import { aed, salesStatus } from "@/lib/parts-sales-labels"
import { storeStatus } from "@/lib/store-labels"
import { cn } from "@/lib/utils"
import { ArrowLeft, FileText } from "lucide-react"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function SalesOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const [user, ctx, supabase] = await Promise.all([getShellUser(), getSessionContext(), createClient()])
  const canManage = ctxCan(ctx, "parts_sales.manage")

  const { data: so } = await supabase.from("parts_sales_orders").select("*").eq("id", id).maybeSingle()
  if (!so) notFound()

  const svc = createServiceClient()
  const [{ data: items }, { data: reservations }, { data: requests }, invoiceRes] = await Promise.all([
    supabase.from("parts_sales_order_items").select("*").eq("order_id", id).order("sort_order"),
    svc.from("stock_reservations").select("sales_order_item_id, quantity, issued_qty, status").eq("sales_order_id", id),
    svc.from("store_requests").select("id, request_number, status, created_at").eq("sales_order_id", id).order("created_at"),
    so.invoice_id
      ? svc.from("invoices").select("id, invoice_number, total, amount_paid, status").eq("id", so.invoice_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ])
  const invoice = invoiceRes.data as { id: string; invoice_number: string; total: number; amount_paid: number; status: string } | null

  const held = new Map<string, number>()
  const issued = new Map<string, number>()
  for (const r of reservations ?? []) {
    const k = r.sales_order_item_id as string
    if (r.status === "active") held.set(k, (held.get(k) ?? 0) + Number(r.quantity) - Number(r.issued_qty))
    issued.set(k, (issued.get(k) ?? 0) + Number(r.issued_qty))
  }
  const lines = (items ?? []).map((l) => ({
    id: l.id as string,
    description: l.description as string,
    quantity: Number(l.quantity),
    unitPrice: Number(l.unit_price),
    lineTotal: Number(l.line_total),
    discount: Number(l.discount) || 0,
    held: held.get(l.id) ?? 0,
    issued: issued.get(l.id) ?? 0,
    returned: Number(l.returned_qty),
  }))
  const st = salesStatus(so.status)
  const short = lines.some((l) => l.issued + l.held < l.quantity)
  const partlyIssued = lines.some((l) => l.issued > 0) && lines.some((l) => l.issued < l.quantity)

  return (
    <AppShell user={user}>
      <Link href="/parts-sales" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" aria-hidden /> Spare Parts Sales
      </Link>

      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-mono text-2xl font-bold tracking-tight">{so.order_number}</h1>
            <span className={cn("rounded-full border px-2.5 py-0.5 text-xs", st.chip)}>{st.label}</span>
          </div>
          <p className="text-sm">
            {so.customer_name}
            {so.customer_mobile ? <span className="text-muted-foreground"> · {so.customer_mobile}</span> : null}
            {so.customer_email ? <span className="text-muted-foreground"> · {so.customer_email}</span> : null}
          </p>
          {(so.customer_trn || so.customer_trade_license) && (
            <p className="text-xs text-muted-foreground">
              {so.customer_trn ? `TRN ${so.customer_trn}` : null}
              {so.customer_trn && so.customer_trade_license ? " · " : null}
              {so.customer_trade_license ? `Trade licence ${so.customer_trade_license}` : null}
            </p>
          )}
          <p className="text-xs capitalize text-muted-foreground">Pays by {so.payment_method ?? "cash"}</p>
          <p className="text-xs text-muted-foreground">{st.hint}</p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <p className="text-2xl font-bold tabular-nums">{aed(so.total)}</p>
          {so.status !== "cancelled" && (
            <a
              href={`/parts-sales/${so.id}/quote`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-2 rounded-md border border-border px-3 text-sm font-medium hover:bg-muted"
            >
              <FileText className="h-4 w-4" aria-hidden /> Print quote
            </a>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <div className="flex min-w-0 flex-1 flex-col gap-6">
          <Card className="overflow-hidden">
            <table className="w-full text-sm">
              <thead className="border-b border-border text-left text-xs text-muted-foreground">
                <tr>
                  <th className="p-3 font-medium">Part</th>
                  <th className="p-3 text-right font-medium">Qty</th>
                  <th className="p-3 text-right font-medium">Issued</th>
                  <th className="hidden p-3 text-right font-medium sm:table-cell">Price</th>
                  <th className="p-3 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {lines.map((l) => (
                  <tr key={l.id}>
                    <td className="p-3">
                      {l.description}
                      {l.returned > 0 && <span className="block text-xs text-amber-400">{l.returned} returned</span>}
                      {l.held > 0 && <span className="block text-xs text-sky-400">{l.held} held at store</span>}
                    </td>
                    <td className="p-3 text-right tabular-nums">{l.quantity}</td>
                    <td className={cn("p-3 text-right tabular-nums", l.issued >= l.quantity ? "text-emerald-400" : "text-muted-foreground")}>
                      {l.issued}
                    </td>
                    <td className="hidden p-3 text-right tabular-nums sm:table-cell">{aed(l.unitPrice)}</td>
                    <td className="p-3 text-right tabular-nums">{aed(l.lineTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <dl className="flex flex-col gap-1 border-t border-border p-3 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Subtotal</dt>
                <dd className="tabular-nums">{aed(so.subtotal)}</dd>
              </div>
              {Number(so.discount) > 0 && (
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Discount</dt>
                  <dd className="tabular-nums">-{aed(so.discount)}</dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt className="text-muted-foreground">VAT {Number(so.vat_rate)}%</dt>
                <dd className="tabular-nums">{aed(so.vat_amount)}</dd>
              </div>
              <div className="flex justify-between font-semibold">
                <dt>Total</dt>
                <dd className="tabular-nums">{aed(so.total)}</dd>
              </div>
            </dl>
          </Card>

          {(requests ?? []).length > 0 && (
            <Card className="flex flex-col gap-2 p-4">
              <h2 className="text-sm font-semibold">Store requests</h2>
              <ul className="flex flex-col gap-1 text-sm">
                {(requests ?? []).map((r) => {
                  const rs = storeStatus(r.status)
                  return (
                    <li key={r.id} className="flex items-center justify-between gap-2">
                      <span className="font-mono">{r.request_number}</span>
                      <span className={cn("rounded-full border px-2 py-0.5 text-xs", rs.chip)}>{rs.label}</span>
                    </li>
                  )
                })}
              </ul>
            </Card>
          )}

          {so.notes && (
            <Card className="p-4">
              <h2 className="mb-1 text-sm font-semibold">Notes</h2>
              <p className="whitespace-pre-wrap text-sm text-muted-foreground">{so.notes}</p>
            </Card>
          )}
          {so.cancelled_reason && (
            <p className="text-sm text-red-300">Cancelled: {so.cancelled_reason}</p>
          )}
        </div>

        <OrderActions
          orderId={so.id}
          status={so.status}
          paymentMethod={so.payment_method === "card" ? "card" : "cash"}
          canManage={canManage}
          isOwner={ctx?.role === "owner"}
          short={short}
          partlyIssued={partlyIssued}
          invoice={invoice ? { ...invoice, total: Number(invoice.total), amount_paid: Number(invoice.amount_paid) } : null}
          lines={lines.map((l) => ({
            id: l.id,
            description: l.description,
            returnable: l.issued - l.returned,
            quantity: l.quantity,
            unitPrice: l.unitPrice,
            discount: l.discount,
          }))}
          orderDiscount={Number(so.discount) || 0}
        />
      </div>
    </AppShell>
  )
}
