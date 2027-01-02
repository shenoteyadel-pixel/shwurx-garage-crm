import { createClient } from "@/lib/supabase/server"
import { getShellUser } from "@/lib/shell-user"
import { AppShell } from "@/components/app-shell"
import { ReportsClient } from "@/components/reports-client"
import { canViewFinancials } from "@/lib/rbac/visibility"

const EMPTY_SUMMARY = {
  salesSubtotal: 0,
  salesVat: 0,
  salesTotal: 0,
  collected: 0,
  outstanding: 0,
  partsSales: 0,
  labourSales: 0,
  purchaseSubtotal: 0,
  purchaseVat: 0,
  purchaseTotal: 0,
  payable: 0,
  stockValue: 0,
  netVat: 0,
  grossProfit: 0,
  invoiceCount: 0,
  poCount: 0,
}

export const metadata = { title: "Reports · SHWURX Auto Service Center" }

function monthRange() {
  const now = new Date()
  const from = new Date(now.getFullYear(), now.getMonth(), 1)
  const to = new Date(now.getFullYear(), now.getMonth() + 1, 0)
  const fmt = (d: Date) => d.toISOString().slice(0, 10)
  return { from: fmt(from), to: fmt(to) }
}

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>
}) {
  const sp = await searchParams
  const shellUser = await getShellUser()
  const supabase = await createClient()

  const def = monthRange()
  const from = sp.from || def.from
  const to = sp.to || def.to
  if (!canViewFinancials(shellUser.permissions)) {
    return (
      <AppShell user={shellUser}>
        <div className="mx-auto max-w-6xl">
          <ReportsClient from={from} to={to} summary={EMPTY_SUMMARY} invoices={[]} purchases={[]} showMoney={false} />
        </div>
      </AppShell>
    )
  }

  const [{ data: invoices }, { data: pos }, { data: bills }, { data: items }] = await Promise.all([
    supabase
      .from("invoices")
      .select("invoice_number, customer_name, status, issue_date, subtotal, vat_amount, total, amount_paid, parts_total, labour_total")
      .gte("issue_date", from)
      .lte("issue_date", to)
      .neq("status", "cancelled"),
    supabase
      .from("purchase_orders")
      .select("po_number, order_date, status, subtotal, vat_amount, total, amount_paid, suppliers(name)")
      .gte("order_date", from)
      .lte("order_date", to)
      .neq("status", "cancelled"),
    supabase
      .from("supplier_invoices")
      .select("doc_number, invoice_date, status, subtotal, vat_amount, total, amount_paid, suppliers(name)")
      .eq("status", "confirmed")
      .gte("invoice_date", from)
      .lte("invoice_date", to),
    supabase.from("inventory_items").select("quantity, cost_price").is("deleted_at", null),
  ])

  const inv = invoices ?? []
  // Captured supplier invoices count as purchases too (payables + input VAT).
  const supplierBills = (bills ?? []).map((b) => ({
    po_number: b.doc_number,
    order_date: b.invoice_date,
    status: b.status,
    subtotal: b.subtotal,
    vat_amount: b.vat_amount,
    total: b.total,
    amount_paid: b.amount_paid,
    suppliers: (b as any).suppliers,
  }))
  const purchases = [...(pos ?? []), ...supplierBills]

  const salesSubtotal = inv.reduce((s, i) => s + (Number(i.subtotal) || 0), 0)
  const salesVat = inv.reduce((s, i) => s + (Number(i.vat_amount) || 0), 0)
  const salesTotal = inv.reduce((s, i) => s + (Number(i.total) || 0), 0)
  const collected = inv.reduce((s, i) => s + (Number(i.amount_paid) || 0), 0)
  const outstanding = inv.reduce((s, i) => s + ((Number(i.total) || 0) - (Number(i.amount_paid) || 0)), 0)
  const partsSales = inv.reduce((s, i) => s + (Number(i.parts_total) || 0), 0)
  const labourSales = inv.reduce((s, i) => s + (Number(i.labour_total) || 0), 0)

  const purchaseSubtotal = purchases.reduce((s, p) => s + (Number(p.subtotal) || 0), 0)
  const purchaseVat = purchases.reduce((s, p) => s + (Number(p.vat_amount) || 0), 0)
  const purchaseTotal = purchases.reduce((s, p) => s + (Number(p.total) || 0), 0)
  const payable = purchases.reduce((s, p) => s + ((Number(p.total) || 0) - (Number(p.amount_paid) || 0)), 0)

  const stockValue = (items ?? []).reduce((s, i) => s + (Number(i.quantity) || 0) * (Number(i.cost_price) || 0), 0)

  // Net VAT position (output VAT collected on sales minus input VAT on purchases).
  const netVat = salesVat - purchaseVat
  // Gross profit approximation = sales subtotal − purchase subtotal in the period.
  const grossProfit = salesSubtotal - purchaseSubtotal

  return (
    <AppShell user={shellUser}>
      <div className="mx-auto max-w-6xl">
      <ReportsClient
        from={from}
        to={to}
        summary={{
          salesSubtotal,
          salesVat,
          salesTotal,
          collected,
          outstanding,
          partsSales,
          labourSales,
          purchaseSubtotal,
          purchaseVat,
          purchaseTotal,
          payable,
          stockValue,
          netVat,
          grossProfit,
          invoiceCount: inv.length,
          poCount: purchases.length,
        }}
        invoices={inv as any[]}
        purchases={purchases as any[]}
      />
      </div>
    </AppShell>
  )
}
