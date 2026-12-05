import "server-only"
import type { SupabaseClient } from "@supabase/supabase-js"
import { loadVatReport } from "@/lib/vat-report"
import { expenseCategoryLabel } from "@/lib/expense-categories"

export type SaleRow = {
  number: string
  date: string
  customer: string
  plate: string
  net: number
  vat: number
  total: number
  paid: number
  balance: number
  status: string
}

export type PurchaseRow = {
  number: string
  date: string
  supplier: string
  net: number
  vat: number
  total: number
  paid: number
  balance: number
  status: string
}

export type PaymentRow = {
  date: string
  direction: "in" | "out"
  amount: number
  method: string
  reference: string
  against: string
  party: string
  hasReceipt: boolean
}

export type ExpenseRow = {
  date: string
  category: string
  vendor: string
  description: string
  amount: number
  hasInvoice: boolean
  reference: string
}

export type RunningCostRow = {
  date: string
  category: string
  categoryLabel: string
  vendor: string
  description: string
  amount: number
  vat: number
  method: string
  hasInvoice: boolean
  hasReceipt: boolean
  reference: string
}

export type PayrollRow = {
  paidOn: string
  month: string
  employee: string
  base: number
  allowances: number
  overtime: number
  deductions: number
  net: number
  method: string
  reference: string
}

export type AgingRow = {
  ref: string
  party: string
  date: string
  total: number
  paid: number
  balance: number
  days: number
  bucket: AgingBucket
}

export type AuditRow = {
  at: string
  actor: string
  role: string
  action: string
  resource: string
  status: string
  detail: string
}

export const AGING_BUCKETS = ["Current (0-30)", "31-60 days", "61-90 days", "Over 90 days"] as const
export type AgingBucket = (typeof AGING_BUCKETS)[number]

export type LedgerRow = {
  date: string
  type: "Sale" | "Purchase" | "Payment in" | "Payment out" | "Expense" | "Running cost" | "Salary"
  ref: string
  party: string
  moneyIn: number
  moneyOut: number
}

export type PartsProfitRow = {
  invoices: string
  date: string
  customer: string
  plate: string
  revenue: number
  cost: number
  profit: number
  costSource: "supplier" | "request" | "none"
}

export type PartsProfit = {
  revenue: number
  cost: number
  profit: number
  margin: number
  missingCostJobs: number
  missingCostRevenue: number
  rows: PartsProfitRow[]
}

export type FinanceReport = {
  from: string
  to: string
  generatedAt: string
  partsProfit: PartsProfit
  pnl: {
    partsRevenue: number
    labourRevenue: number
    discount: number
    salesNet: number
    purchasesNet: number
    expenses: number
    runningCosts: number
    salaries: number
    grossProfit: number
    netProfit: number
    margin: number
  }
  cash: { moneyIn: number; moneyOut: number; net: number; byMethod: { method: string; moneyIn: number; moneyOut: number }[] }
  vat: { output: number; input: number; net: number; blocked: number }
  receivables: { total: number; buckets: { label: AgingBucket; amount: number }[]; rows: AgingRow[] }
  payables: { total: number; buckets: { label: AgingBucket; amount: number }[]; rows: AgingRow[] }
  sales: SaleRow[]
  purchases: PurchaseRow[]
  payments: PaymentRow[]
  expenses: ExpenseRow[]
  runningCosts: RunningCostRow[]
  payroll: PayrollRow[]
  ledger: LedgerRow[]
  audit: AuditRow[]
}

const n = (v: unknown) => Number(v) || 0
const r2 = (v: number) => Math.round(v * 100) / 100
const day = (v: string | null | undefined) => (v ? String(v).slice(0, 10) : "")

function bucketFor(days: number): AgingBucket {
  if (days <= 30) return AGING_BUCKETS[0]
  if (days <= 60) return AGING_BUCKETS[1]
  if (days <= 90) return AGING_BUCKETS[2]
  return AGING_BUCKETS[3]
}

function aging(rows: AgingRow[]) {
  return {
    total: r2(rows.reduce((s, r) => s + r.balance, 0)),
    buckets: AGING_BUCKETS.map((label) => ({
      label,
      amount: r2(rows.filter((r) => r.bucket === label).reduce((s, r) => s + r.balance, 0)),
    })),
    rows: rows.sort((a, b) => b.days - a.days),
  }
}

function describeDetail(detail: unknown) {
  if (!detail) return ""
  if (typeof detail === "string") return detail
  try {
    return Object.entries(detail as Record<string, unknown>)
      .filter(([, v]) => v !== null && v !== undefined && v !== "")
      .map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : v}`)
      .join("; ")
  } catch {
    return ""
  }
}

const chunk = <T,>(arr: T[], size = 200) => {
  const out: T[][] = []
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size))
  return out
}

/**
 * Parts profit per job invoiced in the period. Cost per job is the larger of
 * what was paid on supplier invoices and the cost entered on parts requests:
 * supplier invoices often cover only some of a job's parts, so taking the
 * larger figure avoids overstating profit.
 */
async function loadPartsProfit(supabase: SupabaseClient, invData: any[]): Promise<PartsProfit> {
  type Group = { invoices: string[]; date: string; customer: string; plate: string; revenue: number }
  const groups = new Map<string, Group>()
  for (const i of invData) {
    const revenue = n(i.parts_total)
    if (revenue <= 0) continue
    const key: string = i.job_id ?? `inv:${i.invoice_number}`
    const g: Group = groups.get(key) ?? { invoices: [], date: day(i.issue_date), customer: i.customer_name ?? "", plate: i.plate ?? "", revenue: 0 }
    g.invoices.push(i.invoice_number)
    g.revenue += revenue
    groups.set(key, g)
  }

  const jobIds = [...groups.keys()].filter((k) => !k.startsWith("inv:"))
  const supplierCost = new Map<string, number>()
  const requestCost = new Map<string, number>()
  const add = (map: Map<string, number>, k: string, v: number) => map.set(k, (map.get(k) ?? 0) + v)

  await Promise.all(
    chunk(jobIds).map(async (ids) => {
      const [sup, req] = await Promise.all([
        supabase
          .from("supplier_invoice_items")
          .select("job_id, line_total, quantity, unit_cost, supplier_invoices!inner(status, deleted_at)")
          .in("job_id", ids)
          .not("match_status", "in", "(ignore,expense)")
          .eq("supplier_invoices.status", "confirmed")
          .is("supplier_invoices.deleted_at", null),
        supabase.from("parts_requests").select("job_id, cost").in("job_id", ids).is("deleted_at", null).is("returned_at", null),
      ])
      for (const r of (sup.data as any[]) ?? []) add(supplierCost, r.job_id, n(r.line_total) || n(r.quantity) * n(r.unit_cost))
      for (const r of (req.data as any[]) ?? []) add(requestCost, r.job_id, n(r.cost))
    }),
  )

  const rows: PartsProfitRow[] = [...groups.entries()].map(([key, g]) => {
    const s = supplierCost.get(key) ?? 0
    const q = requestCost.get(key) ?? 0
    const cost = r2(Math.max(s, q))
    const costSource: PartsProfitRow["costSource"] = cost <= 0 ? "none" : s >= q ? "supplier" : "request"
    const revenue = r2(g.revenue)
    return { invoices: g.invoices.join(", "), date: g.date, customer: g.customer, plate: g.plate, revenue, cost, profit: r2(revenue - cost), costSource }
  })
  rows.sort((a, b) => a.profit - b.profit)

  const revenue = r2(rows.reduce((s, r) => s + r.revenue, 0))
  const cost = r2(rows.reduce((s, r) => s + r.cost, 0))
  const profit = r2(revenue - cost)
  const missing = rows.filter((r) => r.costSource === "none")
  return {
    revenue,
    cost,
    profit,
    margin: revenue ? r2((profit / revenue) * 100) : 0,
    missingCostJobs: missing.length,
    missingCostRevenue: r2(missing.reduce((s, r) => s + r.revenue, 0)),
    rows,
  }
}

export async function loadFinanceReport(supabase: SupabaseClient, from: string, to: string): Promise<FinanceReport> {
  const toEnd = `${to}T23:59:59.999`
  const today = new Date()

  const [bizRes, salRes] = await Promise.all([
    supabase
      .from("business_expenses")
      .select("expense_date, category, vendor, description, amount, vat_amount, payment_method, has_invoice, receipt_path, reference")
      .gte("expense_date", from)
      .lte("expense_date", to)
      .order("expense_date"),
    supabase
      .from("salary_payments")
      .select("paid_on, period_month, base_salary, allowances, overtime, deductions, net_amount, payment_method, reference, profiles!salary_payments_user_id_fkey(full_name)")
      .gte("paid_on", from)
      .lte("paid_on", to)
      .order("paid_on"),
  ])

  const [invRes, billRes, poRes, payRes, expRes, openInvRes, openBillRes, auditRes, vat] = await Promise.all([
    supabase
      .from("invoices")
      .select("invoice_number, job_id, issue_date, customer_name, plate, parts_total, labour_total, discount, subtotal, vat_amount, total, amount_paid, status")
      .neq("status", "cancelled")
      .gte("issue_date", from)
      .lte("issue_date", to)
      .order("issue_date"),
    supabase
      .from("supplier_invoices")
      .select("doc_number, invoice_number, invoice_date, supplier_name_raw, subtotal, vat_amount, total, amount_paid, payment_status, suppliers(name)")
      .eq("status", "confirmed")
      .is("deleted_at", null)
      .gte("invoice_date", from)
      .lte("invoice_date", to)
      .order("invoice_date"),
    supabase
      .from("purchase_orders")
      .select("po_number, supplier_invoice_no, order_date, subtotal, vat_amount, total, status, suppliers(name)")
      .neq("status", "cancelled")
      .gte("order_date", from)
      .lte("order_date", to)
      .order("order_date"),
    supabase
      .from("payments")
      .select("direction, amount, method, reference, paid_at, note, invoice_id, supplier_invoice_id, po_id, receipt_path")
      .gte("paid_at", from)
      .lte("paid_at", toEnd)
      .order("paid_at"),
    supabase
      .from("car_expenses")
      .select("expense_date, category, vendor, description, amount, has_invoice, reference")
      .gte("expense_date", from)
      .lte("expense_date", to)
      .order("expense_date"),
    supabase
      .from("invoices")
      .select("invoice_number, issue_date, due_date, customer_name, total, amount_paid, status")
      .not("status", "in", "(cancelled,draft)")
      .lte("issue_date", to),
    supabase
      .from("supplier_invoices")
      .select("doc_number, invoice_number, invoice_date, supplier_name_raw, total, amount_paid, suppliers(name)")
      .eq("status", "confirmed")
      .is("deleted_at", null)
      .lte("invoice_date", to),
    supabase
      .from("audit_logs")
      .select("created_at, actor_name, actor_role, action, resource_type, resource_id, status, detail")
      .gte("created_at", from)
      .lte("created_at", toEnd)
      .order("created_at")
      .limit(5000),
    loadVatReport(supabase, from, to),
  ])

  const sales: SaleRow[] = (invRes.data ?? []).map((i) => {
    const total = n(i.total)
    const paid = n(i.amount_paid)
    return {
      number: i.invoice_number,
      date: day(i.issue_date),
      customer: i.customer_name ?? "",
      plate: i.plate ?? "",
      net: n(i.subtotal),
      vat: n(i.vat_amount),
      total,
      paid,
      balance: r2(Math.max(0, total - paid)),
      status: i.status ?? "",
    }
  })

  const purchases: PurchaseRow[] = [
    ...(billRes.data ?? []).map((b: any) => {
      const total = n(b.total)
      const paid = n(b.amount_paid)
      return {
        number: b.invoice_number || b.doc_number,
        date: day(b.invoice_date),
        supplier: b.suppliers?.name ?? b.supplier_name_raw ?? "Unknown supplier",
        net: n(b.subtotal),
        vat: n(b.vat_amount),
        total,
        paid,
        balance: r2(Math.max(0, total - paid)),
        status: b.payment_status ?? "",
      }
    }),
    ...(poRes.data ?? []).map((p: any) => ({
      number: p.supplier_invoice_no || p.po_number,
      date: day(p.order_date),
      supplier: p.suppliers?.name ?? "Unknown supplier",
      net: n(p.subtotal),
      vat: n(p.vat_amount),
      total: n(p.total),
      paid: 0,
      balance: 0,
      status: p.status ?? "",
    })),
  ].sort((a, b) => a.date.localeCompare(b.date))

  // Payments can settle documents issued outside the period, so resolve their references separately.
  const payRows = payRes.data ?? []
  const ids = (key: "invoice_id" | "supplier_invoice_id" | "po_id") =>
    [...new Set(payRows.map((p) => p[key]).filter(Boolean))] as string[]
  const invIds = ids("invoice_id")
  const billIds = ids("supplier_invoice_id")
  const poIds = ids("po_id")
  const [refInv, refBill, refPo] = await Promise.all([
    invIds.length ? supabase.from("invoices").select("id, invoice_number, customer_name").in("id", invIds) : { data: [] },
    billIds.length
      ? supabase.from("supplier_invoices").select("id, invoice_number, doc_number, supplier_name_raw, suppliers(name)").in("id", billIds)
      : { data: [] },
    poIds.length ? supabase.from("purchase_orders").select("id, po_number, suppliers(name)").in("id", poIds) : { data: [] },
  ])
  const invMap = new Map((refInv.data ?? []).map((x: any) => [x.id, x]))
  const billMap = new Map((refBill.data ?? []).map((x: any) => [x.id, x]))
  const poMap = new Map((refPo.data ?? []).map((x: any) => [x.id, x]))

  const payments: PaymentRow[] = payRows.map((p: any) => {
    let against = ""
    let party = ""
    if (p.invoice_id && invMap.has(p.invoice_id)) {
      const x: any = invMap.get(p.invoice_id)
      against = x.invoice_number
      party = x.customer_name ?? ""
    } else if (p.supplier_invoice_id && billMap.has(p.supplier_invoice_id)) {
      const x: any = billMap.get(p.supplier_invoice_id)
      against = x.invoice_number || x.doc_number
      party = x.suppliers?.name ?? x.supplier_name_raw ?? ""
    } else if (p.po_id && poMap.has(p.po_id)) {
      const x: any = poMap.get(p.po_id)
      against = x.po_number
      party = x.suppliers?.name ?? ""
    }
    return {
      date: day(p.paid_at),
      direction: p.direction === "out" ? "out" : "in",
      amount: n(p.amount),
      method: p.method || "cash",
      reference: p.reference || p.note || "",
      against,
      party,
      hasReceipt: !!p.receipt_path,
    }
  })

  const expenses: ExpenseRow[] = (expRes.data ?? []).map((e: any) => ({
    date: day(e.expense_date),
    category: e.category ?? "other",
    vendor: e.vendor ?? "",
    description: e.description ?? "",
    amount: n(e.amount),
    hasInvoice: !!e.has_invoice,
    reference: e.reference ?? "",
  }))

  const runningCosts: RunningCostRow[] = (bizRes.data ?? []).map((e: any) => ({
    date: day(e.expense_date),
    category: e.category ?? "other",
    categoryLabel: expenseCategoryLabel(e.category),
    vendor: e.vendor ?? "",
    description: e.description ?? "",
    amount: n(e.amount),
    vat: n(e.vat_amount),
    method: e.payment_method || "cash",
    hasInvoice: !!e.has_invoice,
    hasReceipt: !!e.receipt_path,
    reference: e.reference ?? "",
  }))

  const payroll: PayrollRow[] = (salRes.data ?? []).map((s: any) => ({
    paidOn: day(s.paid_on),
    month: day(s.period_month).slice(0, 7),
    employee: s.profiles?.full_name ?? "Employee",
    base: n(s.base_salary),
    allowances: n(s.allowances),
    overtime: n(s.overtime),
    deductions: n(s.deductions),
    net: n(s.net_amount),
    method: s.payment_method || "bank_transfer",
    reference: s.reference ?? "",
  }))

  const daysSince = (d: string) => Math.max(0, Math.floor((today.getTime() - new Date(d).getTime()) / 86_400_000))

  const receivableRows: AgingRow[] = (openInvRes.data ?? [])
    .map((i: any) => {
      const total = n(i.total)
      const paid = n(i.amount_paid)
      const d = day(i.due_date || i.issue_date)
      const days = daysSince(d)
      return { ref: i.invoice_number, party: i.customer_name ?? "", date: day(i.issue_date), total, paid, balance: r2(total - paid), days, bucket: bucketFor(days) }
    })
    .filter((r) => r.balance > 0.009)

  const payableRows: AgingRow[] = (openBillRes.data ?? [])
    .map((b: any) => {
      const total = n(b.total)
      const paid = n(b.amount_paid)
      const d = day(b.invoice_date)
      const days = daysSince(d)
      return {
        ref: b.invoice_number || b.doc_number,
        party: b.suppliers?.name ?? b.supplier_name_raw ?? "Unknown supplier",
        date: d,
        total,
        paid,
        balance: r2(total - paid),
        days,
        bucket: bucketFor(days),
      }
    })
    .filter((r) => r.balance > 0.009)

  const sum = <T,>(rows: T[], f: (r: T) => number) => r2(rows.reduce((s, r) => s + f(r), 0))
  const invData = invRes.data ?? []
  const salesNet = sum(sales, (s) => s.net)
  const purchasesNet = sum(purchases, (p) => p.net)
  const expenseTotal = sum(expenses, (e) => e.amount)
  const grossProfit = r2(salesNet - purchasesNet)
  // Running costs are recorded VAT-inclusive; only the net part is a P&L cost.
  const runningTotal = sum(runningCosts, (e) => e.amount - e.vat)
  const salaryTotal = sum(payroll, (s) => s.net)
  const netProfit = r2(grossProfit - expenseTotal - runningTotal - salaryTotal)

  const methods = new Map<string, { moneyIn: number; moneyOut: number }>()
  for (const p of payments) {
    const m = methods.get(p.method) ?? { moneyIn: 0, moneyOut: 0 }
    if (p.direction === "in") m.moneyIn += p.amount
    else m.moneyOut += p.amount
    methods.set(p.method, m)
  }
  const moneyIn = sum(payments.filter((p) => p.direction === "in"), (p) => p.amount)
  const moneyOut = sum(payments.filter((p) => p.direction === "out"), (p) => p.amount)

  const ledger: LedgerRow[] = [
    ...sales.map((s) => ({ date: s.date, type: "Sale" as const, ref: s.number, party: s.customer, moneyIn: 0, moneyOut: 0 })),
    ...purchases.map((p) => ({ date: p.date, type: "Purchase" as const, ref: p.number, party: p.supplier, moneyIn: 0, moneyOut: 0 })),
    ...payments.map((p) => ({
      date: p.date,
      type: (p.direction === "in" ? "Payment in" : "Payment out") as LedgerRow["type"],
      ref: p.against || p.reference || "-",
      party: p.party,
      moneyIn: p.direction === "in" ? p.amount : 0,
      moneyOut: p.direction === "out" ? p.amount : 0,
    })),
    ...expenses.map((e) => ({ date: e.date, type: "Expense" as const, ref: e.reference || e.category, party: e.vendor, moneyIn: 0, moneyOut: e.amount })),
    ...runningCosts.map((e) => ({ date: e.date, type: "Running cost" as const, ref: e.reference || e.categoryLabel, party: e.vendor, moneyIn: 0, moneyOut: e.amount })),
    ...payroll.map((s) => ({ date: s.paidOn, type: "Salary" as const, ref: `Salary ${s.month}`, party: s.employee, moneyIn: 0, moneyOut: s.net })),
  ].sort((a, b) => a.date.localeCompare(b.date))

  const audit: AuditRow[] = (auditRes.data ?? []).map((a: any) => ({
    at: a.created_at,
    actor: a.actor_name ?? "System",
    role: a.actor_role ?? "",
    action: String(a.action ?? "").replace(/[._]/g, " "),
    resource: [a.resource_type, a.resource_id ? String(a.resource_id).slice(0, 8) : ""].filter(Boolean).join(" #"),
    status: a.status ?? "",
    detail: describeDetail(a.detail),
  }))

  const partsProfit = await loadPartsProfit(supabase, invData)

  return {
    from,
    to,
    generatedAt: new Date().toISOString(),
    partsProfit,
    pnl: {
      partsRevenue: sum(invData, (i: any) => n(i.parts_total)),
      labourRevenue: sum(invData, (i: any) => n(i.labour_total)),
      discount: sum(invData, (i: any) => n(i.discount)),
      salesNet,
      purchasesNet,
      expenses: expenseTotal,
      runningCosts: runningTotal,
      salaries: salaryTotal,
      grossProfit,
      netProfit,
      margin: salesNet ? r2((netProfit / salesNet) * 100) : 0,
    },
    cash: {
      moneyIn,
      moneyOut,
      net: r2(moneyIn - moneyOut),
      byMethod: [...methods.entries()].map(([method, v]) => ({ method, moneyIn: r2(v.moneyIn), moneyOut: r2(v.moneyOut) })),
    },
    vat: { output: vat.box12, input: vat.box13, net: vat.box14, blocked: vat.blockedInputVat },
    receivables: aging(receivableRows),
    payables: aging(payableRows),
    sales,
    purchases,
    payments,
    expenses,
    runningCosts,
    payroll,
    ledger,
    audit,
  }
}
