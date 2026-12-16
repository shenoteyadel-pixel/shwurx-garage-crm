import Link from "next/link"
import { createServiceClient } from "@/lib/supabase/server"
import { getShellUser } from "@/lib/shell-user"
import { requirePageAccess } from "@/lib/rbac/context"
import { AppShell } from "@/components/app-shell"
import { aed, salesStatus } from "@/lib/parts-sales-labels"
import { cn } from "@/lib/utils"

export const metadata = { title: "Parts sales report · SHWURX Auto Service Center" }

type ItemRow = {
  item_id: string | null
  description: string | null
  quantity: number | null
  unit_cost: number | null
  line_total: number | null
  returned_qty: number | null
}

type OrderRow = {
  id: string
  order_number: string
  customer_name: string
  status: string
  subtotal: number | null
  discount: number | null
  vat_rate: number | null
  payment_method: string | null
  invoice_id: string | null
  created_at: string
  parts_sales_order_items: ItemRow[]
}

const SOLD = ["invoiced", "returned"]
const isDate = (v: string | undefined): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v)
const round2 = (n: number) => Math.round(n * 100) / 100

function monthRange() {
  const d = new Date()
  const y = d.getFullYear()
  const m = d.getMonth() + 1
  const mm = String(m).padStart(2, "0")
  return { from: `${y}-${mm}-01`, to: `${y}-${mm}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}` }
}

function summarise(o: OrderRow) {
  const items = o.parts_sales_order_items ?? []
  const subtotal = Number(o.subtotal) || 0
  const ratio = subtotal > 0 ? (subtotal - (Number(o.discount) || 0)) / subtotal : 1
  let sales = 0
  let cost = 0
  let missingCost = false
  const lines = items.map((i) => {
    const qty = Number(i.quantity) || 0
    const net = Math.max(qty - (Number(i.returned_qty) || 0), 0)
    const lineSales = qty > 0 ? ((Number(i.line_total) || 0) * net) / qty * ratio : 0
    const lineCost = (Number(i.unit_cost) || 0) * net
    if (net > 0 && i.unit_cost == null) missingCost = true
    sales += lineSales
    cost += lineCost
    return { key: i.item_id ?? i.description ?? "part", name: i.description || "Unnamed part", net, lineSales, lineCost }
  })
  const vat = (sales * (Number(o.vat_rate) || 0)) / 100
  return { sales: round2(sales), cost: round2(cost), vat: round2(vat), profit: round2(sales - cost), missingCost, lines }
}

export default async function PartsSalesReportPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>
}) {
  await requirePageAccess(["reports.financial"], "Parts sales report")
  const sp = await searchParams
  const def = monthRange()
  const from = isDate(sp.from) ? sp.from : def.from
  const to = isDate(sp.to) ? sp.to : def.to

  const shellUser = await getShellUser()
  const svc = createServiceClient()

  const { data: orderData } = await svc
    .from("parts_sales_orders")
    .select(
      "id, order_number, customer_name, status, subtotal, discount, vat_rate, payment_method, invoice_id, created_at, parts_sales_order_items(item_id, description, quantity, unit_cost, line_total, returned_qty)",
    )
    .in("status", SOLD)
    .gte("created_at", `${from}T00:00:00+04:00`)
    .lte("created_at", `${to}T23:59:59.999+04:00`)
    .order("created_at", { ascending: false })
    .limit(2000)

  const orders = (orderData ?? []) as unknown as OrderRow[]
  const invoiceIds = orders.map((o) => o.invoice_id).filter((v): v is string => !!v)
  const { data: invData } = invoiceIds.length
    ? await svc.from("invoices").select("id, invoice_number, total, amount_paid").in("id", invoiceIds)
    : { data: [] as { id: string; invoice_number: string | null; total: number | null; amount_paid: number | null }[] }
  const invoices = new Map((invData ?? []).map((i) => [i.id as string, i]))

  const rows = orders.map((o) => {
    const s = summarise(o)
    const inv = o.invoice_id ? invoices.get(o.invoice_id) : undefined
    const paid = Number(inv?.amount_paid) || 0
    const due = Math.max(round2(s.sales + s.vat - paid), 0)
    return { ...o, ...s, inv, paid, due }
  })

  const totals = rows.reduce(
    (t, r) => {
      t.sales += r.sales
      t.cost += r.cost
      t.vat += r.vat
      t.due += r.due
      if (r.payment_method === "card") t.card += r.paid
      else t.cash += r.paid
      if (r.missingCost) t.missingCost += 1
      return t
    },
    { sales: 0, cost: 0, vat: 0, due: 0, cash: 0, card: 0, missingCost: 0 },
  )
  const profit = totals.sales - totals.cost
  const margin = totals.sales ? Math.round((profit / totals.sales) * 1000) / 10 : 0

  const partMap = new Map<string, { name: string; qty: number; sales: number; cost: number }>()
  for (const r of rows) {
    for (const l of r.lines) {
      if (l.net <= 0) continue
      const p = partMap.get(l.key) ?? { name: l.name, qty: 0, sales: 0, cost: 0 }
      p.qty += l.net
      p.sales += l.lineSales
      p.cost += l.lineCost
      partMap.set(l.key, p)
    }
  }
  const topParts = [...partMap.values()].sort((a, b) => b.sales - a.sales).slice(0, 10)

  const cards = [
    { label: "Net sales (before VAT)", value: aed(totals.sales), hint: `${rows.length} ${rows.length === 1 ? "order" : "orders"}, after returns and discounts` },
    { label: "Cost of parts", value: aed(totals.cost), hint: totals.missingCost ? `${totals.missingCost} order(s) have parts with no cost price` : "What these parts cost you" },
    { label: "Profit", value: aed(profit), hint: `${margin}% margin`, tone: profit < 0 ? "text-destructive" : "" },
    { label: "VAT collected", value: aed(totals.vat), hint: "Include this in your VAT return" },
  ]

  return (
    <AppShell user={shellUser}>
      <main className="mx-auto flex max-w-6xl flex-col gap-6">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-col gap-1">
            <h1 className="text-balance text-xl font-semibold">Parts sales report</h1>
            <p className="max-w-2xl text-pretty text-sm leading-relaxed text-muted-foreground">
              Direct counter sales of spare parts that have been invoiced. Returned parts are taken out of sales and cost.
            </p>
          </div>
          <form className="flex flex-wrap items-end gap-2" method="get">
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              From
              <input type="date" name="from" defaultValue={from} className="rounded-md border border-border bg-background px-2 py-1.5 text-sm text-foreground" />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              To
              <input type="date" name="to" defaultValue={to} className="rounded-md border border-border bg-background px-2 py-1.5 text-sm text-foreground" />
            </label>
            <button type="submit" className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90">
              Show
            </button>
          </form>
        </header>

        <section aria-label="Totals" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {cards.map((c) => (
            <div key={c.label} className="flex flex-col gap-1 rounded-lg border border-border bg-card p-4">
              <span className="text-xs text-muted-foreground">{c.label}</span>
              <span className={cn("text-2xl font-semibold tabular-nums", c.tone)}>{c.value}</span>
              <span className="text-xs text-muted-foreground">{c.hint}</span>
            </div>
          ))}
        </section>

        <section aria-label="Money collected" className="grid gap-3 sm:grid-cols-3">
          <div className="flex flex-col gap-1 rounded-lg border border-border bg-card p-4">
            <span className="text-xs text-muted-foreground">Collected in cash</span>
            <span className="text-lg font-semibold tabular-nums">{aed(totals.cash)}</span>
          </div>
          <div className="flex flex-col gap-1 rounded-lg border border-border bg-card p-4">
            <span className="text-xs text-muted-foreground">Collected by card</span>
            <span className="text-lg font-semibold tabular-nums">{aed(totals.card)}</span>
          </div>
          <div className={cn("flex flex-col gap-1 rounded-lg border bg-card p-4", totals.due > 0 ? "border-destructive/40" : "border-border")}>
            <span className="text-xs text-muted-foreground">Still to collect</span>
            <span className={cn("text-lg font-semibold tabular-nums", totals.due > 0 && "text-destructive")}>{aed(totals.due)}</span>
          </div>
        </section>

        {rows.length === 0 ? (
          <p className="rounded-lg border border-border bg-card p-6 text-sm text-muted-foreground">
            No invoiced parts sales in this period.
          </p>
        ) : (
          <>
            <div className="overflow-x-auto rounded-lg border border-border bg-card">
              <table className="w-full text-sm">
                <caption className="px-4 pt-4 text-left text-sm font-semibold">Best-selling parts</caption>
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th scope="col" className="px-4 py-3 font-medium">Part</th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">Qty sold</th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">Sales</th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">Profit</th>
                  </tr>
                </thead>
                <tbody>
                  {topParts.map((p) => (
                    <tr key={p.name} className="border-b border-border last:border-0">
                      <td className="px-4 py-3 font-medium">{p.name}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{p.qty}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{aed(p.sales)}</td>
                      <td className={cn("px-4 py-3 text-right tabular-nums", p.sales - p.cost < 0 && "text-destructive")}>
                        {aed(p.sales - p.cost)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="overflow-x-auto rounded-lg border border-border bg-card">
              <table className="w-full text-sm">
                <caption className="px-4 pt-4 text-left text-sm font-semibold">All orders</caption>
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th scope="col" className="px-4 py-3 font-medium">Order</th>
                    <th scope="col" className="px-4 py-3 font-medium">Customer</th>
                    <th scope="col" className="px-4 py-3 font-medium">Paid by</th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">Sales</th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">Profit</th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">Still to collect</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const st = salesStatus(r.status)
                    return (
                      <tr key={r.id} className="border-b border-border align-top last:border-0">
                        <td className="px-4 py-3">
                          <Link href={`/parts-sales/${r.id}`} className="font-mono font-medium underline-offset-2 hover:underline">
                            {r.order_number}
                          </Link>
                          <div className="text-xs text-muted-foreground">
                            {[r.inv?.invoice_number, new Date(r.created_at).toLocaleDateString("en-AE", { timeZone: "Asia/Dubai" })]
                              .filter(Boolean)
                              .join(" · ")}
                          </div>
                          {r.status !== "invoiced" ? (
                            <span className={cn("mt-1 inline-block rounded-full border px-2 py-0.5 text-xs", st.chip)}>{st.label}</span>
                          ) : null}
                        </td>
                        <td className="px-4 py-3">{r.customer_name}</td>
                        <td className="px-4 py-3 capitalize">{r.payment_method || "cash"}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{aed(r.sales)}</td>
                        <td className={cn("px-4 py-3 text-right tabular-nums", r.profit < 0 && "text-destructive")}>
                          {aed(r.profit)}
                          {r.missingCost ? <div className="text-xs text-muted-foreground">No cost price</div> : null}
                        </td>
                        <td className={cn("px-4 py-3 text-right tabular-nums", r.due > 0 && "text-destructive")}>{aed(r.due)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </main>
    </AppShell>
  )
}
