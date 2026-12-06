import "server-only"
import { createClient } from "@/lib/supabase/server"

type Module = {
  name: string
  table?: string
  dateCol?: string
  softDelete?: boolean
  note?: string
}

const MODULES: Module[] = [
  { name: "Job Cards", table: "jobs", dateCol: "created_at", softDelete: true },
  { name: "Quotations", table: "quotations", dateCol: "created_at" },
  { name: "Invoices", table: "invoices", dateCol: "created_at" },
  { name: "Payments", table: "payments", dateCol: "paid_at" },
  { name: "Customers", table: "customers", dateCol: "created_at" },
  { name: "Vehicles", table: "vehicles", dateCol: "created_at" },
  { name: "Inventory", table: "inventory_items", dateCol: "created_at", softDelete: true },
  { name: "Stock Movements", table: "stock_movements", dateCol: "created_at" },
  { name: "Suppliers", table: "suppliers", dateCol: "created_at", softDelete: true },
  { name: "Purchase Invoices", table: "supplier_invoices", dateCol: "invoice_date", softDelete: true },
  { name: "Expenses", table: "business_expenses", dateCol: "expense_date" },
  { name: "Payroll", table: "salary_payments", dateCol: "period_month" },
  { name: "Attendance", table: "attendance", dateCol: "work_date" },
  { name: "Technician Tasks", table: "technician_tasks", dateCol: "created_at" },
  { name: "Add-on Sales", table: "addon_sales", dateCol: "created_at" },
  { name: "Parts Requests", table: "parts_requests", dateCol: "created_at", softDelete: true },
  { name: "Insurance Claims", table: "insurance_claims", dateCol: "created_at" },
  { name: "Service Contracts", table: "contracts", dateCol: "created_at" },
  { name: "Leads", table: "leads", dateCol: "created_at" },
  { name: "Appointments", table: "appointments", dateCol: "created_at" },
  { name: "Bank Loans", note: "Not tracked in the CRM yet. Enter totals in Corporate Profile or import statements." },
  { name: "Assets & Equipment", note: "No fixed-asset register in the CRM yet." },
  { name: "Bank Statements / Cash Balance", note: "No bank feed connected. Cash balance cannot be calculated yet." },
  { name: "Marketing Spend", note: "Ad spend is read live from Meta/Google in AI Marketing; not stored historically." },
]

export type SourceStatus = "good" | "partial" | "empty" | "missing" | "error"

export type SourceRow = {
  name: string
  table: string | null
  rows: number | null
  earliest: string | null
  latest: string | null
  status: SourceStatus
  detail: string
}

export type DataIssue = { title: string; count: number; detail: string }

const HISTORY_START = "2018-01-01"

function coverageStatus(rows: number, earliest: string | null): { status: SourceStatus; detail: string } {
  if (rows === 0) return { status: "empty", detail: "Connected, but no records yet." }
  if (earliest && earliest.slice(0, 4) > "2018") {
    return { status: "partial", detail: `History starts ${earliest.slice(0, 7)}. Records before that need importing.` }
  }
  return { status: "good", detail: "Connected with history." }
}

async function loadModule(supabase: Awaited<ReturnType<typeof createClient>>, m: Module): Promise<SourceRow> {
  if (!m.table || !m.dateCol) {
    return { name: m.name, table: null, rows: null, earliest: null, latest: null, status: "missing", detail: m.note ?? "" }
  }
  const col = m.dateCol
  const base = () => {
    const q = supabase.from(m.table!)
    return q
  }
  try {
    let countQ = base().select("*", { count: "exact", head: true })
    if (m.softDelete) countQ = countQ.is("deleted_at", null)
    let firstQ = base().select(col).not(col, "is", null).order(col, { ascending: true }).limit(1)
    let lastQ = base().select(col).not(col, "is", null).order(col, { ascending: false }).limit(1)
    if (m.softDelete) {
      firstQ = firstQ.is("deleted_at", null)
      lastQ = lastQ.is("deleted_at", null)
    }
    const [c, f, l] = await Promise.all([countQ, firstQ, lastQ])
    const err = c.error ?? f.error ?? l.error
    if (err) {
      return { name: m.name, table: m.table, rows: null, earliest: null, latest: null, status: "error", detail: err.message }
    }
    const rows = c.count ?? 0
    const earliest = ((f.data?.[0] as Record<string, string> | undefined)?.[col] ?? null) as string | null
    const latest = ((l.data?.[0] as Record<string, string> | undefined)?.[col] ?? null) as string | null
    return { name: m.name, table: m.table, rows, earliest, latest, ...coverageStatus(rows, earliest) }
  } catch (e) {
    return {
      name: m.name,
      table: m.table,
      rows: null,
      earliest: null,
      latest: null,
      status: "error",
      detail: e instanceof Error ? e.message : "Unknown error",
    }
  }
}

async function loadIssues(supabase: Awaited<ReturnType<typeof createClient>>): Promise<DataIssue[]> {
  const issues: DataIssue[] = []

  const { data: hashes } = await supabase
    .from("supplier_invoices")
    .select("file_hash, supplier_id, invoice_number")
    .is("deleted_at", null)
  const seenHash = new Map<string, number>()
  const seenNumber = new Map<string, number>()
  for (const r of hashes ?? []) {
    if (r.file_hash) seenHash.set(r.file_hash, (seenHash.get(r.file_hash) ?? 0) + 1)
    if (r.supplier_id && r.invoice_number) {
      const k = `${r.supplier_id}|${String(r.invoice_number).trim().toLowerCase()}`
      seenNumber.set(k, (seenNumber.get(k) ?? 0) + 1)
    }
  }
  const dupFiles = [...seenHash.values()].filter((n) => n > 1).reduce((s, n) => s + n - 1, 0)
  const dupNumbers = [...seenNumber.values()].filter((n) => n > 1).reduce((s, n) => s + n - 1, 0)
  issues.push({
    title: "Duplicate purchase invoices (same file)",
    count: dupFiles,
    detail: "Same uploaded document saved more than once. Could double-count expenses.",
  })
  issues.push({
    title: "Duplicate purchase invoices (same supplier + number)",
    count: dupNumbers,
    detail: "Same supplier invoice number entered more than once.",
  })

  const { count: unlinked } = await supabase
    .from("payments")
    .select("*", { count: "exact", head: true })
    .is("invoice_id", null)
    .is("job_id", null)
    .is("quotation_id", null)
    .is("supplier_invoice_id", null)
    .is("po_id", null)
  issues.push({
    title: "Payments not linked to any invoice or job",
    count: unlinked ?? 0,
    detail: "Cash recorded with nothing to reconcile it against.",
  })

  const { count: paidNoAmount } = await supabase
    .from("jobs")
    .select("*", { count: "exact", head: true })
    .is("deleted_at", null)
    .not("paid_at", "is", null)
    .or("paid_amount.is.null,paid_amount.eq.0")
  issues.push({
    title: "Jobs marked paid with no amount",
    count: paidNoAmount ?? 0,
    detail: "Revenue on these jobs cannot be counted.",
  })

  return issues
}

export async function loadDataSources() {
  const supabase = await createClient()
  const [sources, issues] = await Promise.all([
    Promise.all(MODULES.map((m) => loadModule(supabase, m))),
    loadIssues(supabase),
  ])
  return { sources, issues, historyStart: HISTORY_START, checkedAt: new Date().toISOString() }
}
