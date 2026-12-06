import "server-only"
import { createClient } from "@/lib/supabase/server"
import { loadFinanceReport } from "@/lib/finance"

export type MetricStatus = "ok" | "partial" | "missing"

export type Metric = {
  key: string
  label: string
  value: number | null
  unit: "money" | "pct" | "score"
  status: MetricStatus
  formula: string
  note?: string
  href?: string
}

export type MetricGroup = { title: string; metrics: Metric[] }

export type TrendPoint = { month: string; invoiced: number; collected: number; costs: number }

export type HealthFactor = { label: string; points: number; max: number; detail: string }

export type ExecutiveDashboard = {
  period: { year: number; month: number | null; from: string; to: string; label: string }
  groups: MetricGroup[]
  trend: TrendPoint[]
  health: { score: number; factors: HealthFactor[] }
  missing: Metric[]
  generatedAt: string
}

const n = (v: unknown) => Number(v) || 0
const r2 = (v: number) => Math.round(v * 100) / 100
const pad = (v: number) => String(v).padStart(2, "0")
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

export function resolvePeriod(yearParam?: string, monthParam?: string) {
  const now = new Date()
  const year = Number(yearParam) >= 2018 && Number(yearParam) <= now.getFullYear() ? Number(yearParam) : now.getFullYear()
  const monthRaw = monthParam === "all" ? null : Number(monthParam)
  const month =
    monthParam === "all" ? null : monthRaw && monthRaw >= 1 && monthRaw <= 12 ? monthRaw : now.getMonth() + 1
  const fromD = new Date(year, month ? month - 1 : 0, 1)
  const toD = month ? new Date(year, month, 0) : new Date(year, 12, 0)
  const label = month ? `${MONTH_NAMES[month - 1]} ${year}` : `Full year ${year}`
  return { year, month, from: iso(fromD), to: iso(toD), label, monthCount: month ? 1 : 12 }
}

export function previousPeriod(year: number, month: number | null) {
  if (!month) return { from: `${year - 1}-01-01`, to: `${year - 1}-12-31` }
  const fromD = new Date(year, month - 2, 1)
  const toD = new Date(year, month - 1, 0)
  return { from: iso(fromD), to: iso(toD) }
}

export async function loadExecutiveDashboard(yearParam?: string, monthParam?: string): Promise<ExecutiveDashboard> {
  const supabase = await createClient()
  const p = resolvePeriod(yearParam, monthParam)
  const prev = previousPeriod(p.year, p.month)
  const today = iso(new Date())

  const trendEnd = new Date(p.to)
  const trendStart = iso(new Date(trendEnd.getFullYear(), trendEnd.getMonth() - 11, 1))

  const [report, todayInv, prevInv, addons, inventory, profileRes, trendInv, trendPay, trendExp, trendSal] =
    await Promise.all([
      loadFinanceReport(supabase, p.from, p.to),
      supabase.from("invoices").select("subtotal").neq("status", "cancelled").eq("issue_date", today),
      supabase
        .from("invoices")
        .select("subtotal")
        .neq("status", "cancelled")
        .gte("issue_date", prev.from)
        .lte("issue_date", prev.to),
      supabase
        .from("addon_sales")
        .select("net_amount, completed_at")
        .is("cancelled_at", null)
        .not("completed_at", "is", null)
        .gte("completed_at", p.from)
        .lte("completed_at", `${p.to}T23:59:59.999`),
      supabase.from("inventory_items").select("quantity, cost_price").is("deleted_at", null).gt("quantity", 0),
      supabase
        .from("corporate_profile")
        .select("outstanding_loans, total_assets, total_liabilities")
        .eq("id", 1)
        .maybeSingle(),
      supabase
        .from("invoices")
        .select("issue_date, subtotal")
        .neq("status", "cancelled")
        .gte("issue_date", trendStart)
        .lte("issue_date", p.to),
      supabase.from("payments").select("paid_at, amount").eq("direction", "in").gte("paid_at", trendStart).lte("paid_at", p.to),
      supabase.from("business_expenses").select("expense_date, amount").gte("expense_date", trendStart).lte("expense_date", p.to),
      supabase.from("salary_payments").select("paid_on, net_amount").gte("paid_on", trendStart).lte("paid_on", p.to),
    ])

  const sum = (rows: any[] | null, col: string) => r2((rows ?? []).reduce((s, r) => s + n(r[col]), 0))
  const pnl = report.pnl
  const finHref = `/finance?from=${p.from}&to=${p.to}`
  const profile = (profileRes.data ?? {}) as Record<string, number | null>

  const invoiced = pnl.salesNet
  const collected = report.cash.moneyIn
  const opex = r2(pnl.expenses + pnl.runningCosts + pnl.salaries)
  const prevInvoiced = sum(prevInv.data as any[], "subtotal")
  const growth = prevInvoiced > 0 ? r2(((invoiced - prevInvoiced) / prevInvoiced) * 100) : null
  const addonRevenue = sum(addons.data as any[], "net_amount")
  const inventoryValue = r2(((inventory.data as any[]) ?? []).reduce((s, r) => s + n(r.quantity) * n(r.cost_price), 0))
  const workingCapital = r2(report.receivables.total + inventoryValue - report.payables.total)
  const grossMarginPct = invoiced > 0 ? pnl.grossProfit / invoiced : 0
  const monthlyFixed = opex / p.monthCount
  const breakEven = grossMarginPct > 0 ? r2(monthlyFixed / grossMarginPct) : null
  const loans = profile.outstanding_loans
  const assets = profile.total_assets

  const groups: MetricGroup[] = [
    {
      title: "Revenue",
      metrics: [
        {
          key: "today",
          label: "Today's revenue",
          value: sum(todayInv.data as any[], "subtotal"),
          unit: "money",
          status: "ok",
          formula: "Sum of invoice subtotals (before VAT) issued today, excluding cancelled invoices.",
          href: `/finance?from=${today}&to=${today}`,
        },
        {
          key: "invoiced",
          label: p.month ? "Monthly revenue (invoiced)" : "Annual revenue (invoiced)",
          value: invoiced,
          unit: "money",
          status: "ok",
          formula: "Parts + labour − discount on all non-cancelled invoices issued in the period, before VAT.",
          href: finHref,
        },
        {
          key: "collected",
          label: "Cash collected",
          value: collected,
          unit: "money",
          status: "ok",
          formula: "All incoming payments recorded in the period, whatever invoice they belong to.",
          note: "Collected cash is not the same as invoiced revenue.",
          href: finHref,
        },
        {
          key: "recognized",
          label: "Recognized revenue",
          value: invoiced,
          unit: "money",
          status: "partial",
          formula: "Equals invoiced revenue: the CRM recognizes revenue on the invoice issue date.",
          note: "No separate revenue-recognition schedule (e.g. for service contracts) exists yet.",
          href: finHref,
        },
        {
          key: "growth",
          label: "Growth vs previous period",
          value: growth,
          unit: "pct",
          status: growth === null ? "missing" : "ok",
          formula: `Invoiced revenue vs ${prev.from} to ${prev.to}.`,
          note: growth === null ? "No invoices in the previous period to compare against." : undefined,
        },
      ],
    },
    {
      title: "Revenue mix",
      metrics: [
        {
          key: "labour",
          label: "Labour revenue",
          value: pnl.labourRevenue,
          unit: "money",
          status: "ok",
          formula: "Sum of labour totals on invoices in the period.",
          href: finHref,
        },
        {
          key: "parts",
          label: "Parts revenue",
          value: pnl.partsRevenue,
          unit: "money",
          status: "partial",
          formula: "Sum of parts totals on invoices in the period.",
          note: "Invoices don't split new vs used parts, so this is combined.",
          href: finHref,
        },
        {
          key: "addon",
          label: "Add-on revenue",
          value: addonRevenue,
          unit: "money",
          status: "ok",
          formula: "Net amount of add-on sales completed in the period (cancelled excluded). Already included in invoice totals.",
          href: "/my-addon-sales",
        },
      ],
    },
    {
      title: "Profitability",
      metrics: [
        {
          key: "gross",
          label: "Gross profit",
          value: pnl.grossProfit,
          unit: "money",
          status: report.partsProfit.missingCostJobs > 0 ? "partial" : "ok",
          formula: "Invoiced revenue − supplier purchases in the period.",
          note:
            report.partsProfit.missingCostJobs > 0
              ? `${report.partsProfit.missingCostJobs} invoiced jobs have no parts cost recorded, so profit may be overstated.`
              : undefined,
          href: finHref,
        },
        {
          key: "opex",
          label: "Operating expenses",
          value: opex,
          unit: "money",
          status: "ok",
          formula: "Business expenses + running costs + salaries paid in the period.",
          href: "/finance/expenses",
        },
        {
          key: "net",
          label: "Net profit",
          value: pnl.netProfit,
          unit: "money",
          status: "ok",
          formula: "Gross profit − operating expenses.",
          href: finHref,
        },
        {
          key: "ebitda",
          label: "EBITDA",
          value: pnl.netProfit,
          unit: "money",
          status: "partial",
          formula: "Net profit + interest + tax + depreciation + amortization.",
          note: "No interest, tax or depreciation is recorded yet, so EBITDA currently equals net profit.",
          href: finHref,
        },
        {
          key: "breakeven",
          label: "Break-even revenue / month",
          value: breakEven,
          unit: "money",
          status: breakEven === null ? "missing" : "ok",
          formula: "Monthly operating expenses ÷ gross margin %.",
          note: breakEven === null ? "Needs positive gross margin in the period." : undefined,
        },
      ],
    },
    {
      title: "Financial position",
      metrics: [
        {
          key: "receivables",
          label: "Customer receivables",
          value: report.receivables.total,
          unit: "money",
          status: "ok",
          formula: "Unpaid balances on all open customer invoices (as of today).",
          href: finHref,
        },
        {
          key: "payables",
          label: "Supplier payables",
          value: report.payables.total,
          unit: "money",
          status: "ok",
          formula: "Unpaid balances on confirmed supplier invoices (as of today).",
          href: finHref,
        },
        {
          key: "inventory",
          label: "Inventory value",
          value: inventoryValue,
          unit: "money",
          status: "ok",
          formula: "Quantity × cost price for every active stock item (as of today).",
          href: "/inventory",
        },
        {
          key: "working",
          label: "Working capital",
          value: workingCapital,
          unit: "money",
          status: "partial",
          formula: "Receivables + inventory − payables.",
          note: "Cash balance is not connected, so cash is left out.",
        },
        {
          key: "loans",
          label: "Outstanding loans",
          value: loans ?? null,
          unit: "money",
          status: loans == null ? "missing" : "ok",
          formula: "Entered manually in Corporate Profile.",
          note: loans == null ? "Add the total in Corporate Profile." : undefined,
          href: "/business-center/profile",
        },
        {
          key: "assets",
          label: "Asset value",
          value: assets ?? null,
          unit: "money",
          status: assets == null ? "missing" : "ok",
          formula: "Entered manually in Corporate Profile (no fixed-asset register yet).",
          note: assets == null ? "Add total assets in Corporate Profile." : undefined,
          href: "/business-center/profile",
        },
      ],
    },
  ]

  const missing: Metric[] = [
    {
      key: "cash",
      label: "Cash balance",
      value: null,
      unit: "money",
      status: "missing",
      formula: "Needs a bank feed or imported bank statements.",
    },
    {
      key: "insurance",
      label: "Insurance & dealership revenue",
      value: null,
      unit: "money",
      status: "missing",
      formula: "Invoices aren't tagged by payer type (insurance, dealership, retail) yet.",
    },
    {
      key: "utilization",
      label: "Workshop utilization",
      value: null,
      unit: "pct",
      status: "missing",
      formula: "Needs available bay/technician hours to compare with clocked task time.",
    },
    {
      key: "forecast",
      label: "Forecasts & Funding Readiness Score",
      value: null,
      unit: "money",
      status: "missing",
      formula: "Coming in the Forecasting and Bank Financing sections.",
    },
  ]

  const buckets = new Map<string, TrendPoint>()
  for (let i = 0; i < 12; i++) {
    const d = new Date(trendEnd.getFullYear(), trendEnd.getMonth() - 11 + i, 1)
    const key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`
    buckets.set(key, { month: `${MONTH_NAMES[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`, invoiced: 0, collected: 0, costs: 0 })
  }
  const add = (date: string | null, field: keyof Omit<TrendPoint, "month">, amount: number) => {
    const b = date ? buckets.get(String(date).slice(0, 7)) : undefined
    if (b) b[field] = r2(b[field] + amount)
  }
  for (const r of (trendInv.data as any[]) ?? []) add(r.issue_date, "invoiced", n(r.subtotal))
  for (const r of (trendPay.data as any[]) ?? []) add(r.paid_at, "collected", n(r.amount))
  for (const r of (trendExp.data as any[]) ?? []) add(r.expense_date, "costs", n(r.amount))
  for (const r of (trendSal.data as any[]) ?? []) add(r.paid_on, "costs", n(r.net_amount))

  const margin = invoiced > 0 ? (pnl.netProfit / invoiced) * 100 : 0
  const collectionRate = invoiced > 0 ? (collected / invoiced) * 100 : 0
  const over90 = report.receivables.buckets.find((b) => b.label === "Over 90 days")?.amount ?? 0
  const over90Share = report.receivables.total > 0 ? (over90 / report.receivables.total) * 100 : 0
  const all = [...groups.flatMap((g) => g.metrics), ...missing]
  const known = all.filter((m) => m.status !== "missing").length

  const factors: HealthFactor[] = [
    {
      label: "Profitability",
      max: 25,
      points: margin >= 15 ? 25 : margin >= 5 ? 15 : margin > 0 ? 8 : 0,
      detail: `Net margin ${margin.toFixed(1)}%. Full points at 15% or more.`,
    },
    {
      label: "Cash collection",
      max: 25,
      points: collectionRate >= 90 ? 25 : collectionRate >= 70 ? 15 : invoiced > 0 ? 5 : 0,
      detail: `Collected ${collectionRate.toFixed(0)}% of invoiced revenue. Full points at 90% or more.`,
    },
    {
      label: "Receivables age",
      max: 20,
      points: over90Share < 10 ? 20 : over90Share < 25 ? 10 : 0,
      detail: `${over90Share.toFixed(0)}% of receivables are over 90 days old. Full points under 10%.`,
    },
    {
      label: "Growth",
      max: 15,
      points: growth === null ? 0 : growth >= 0 ? 15 : growth >= -10 ? 8 : 0,
      detail: growth === null ? "No previous period to compare." : `Revenue ${growth >= 0 ? "up" : "down"} ${Math.abs(growth).toFixed(1)}% vs previous period.`,
    },
    {
      label: "Data completeness",
      max: 15,
      points: Math.round((known / all.length) * 15),
      detail: `${known} of ${all.length} dashboard metrics have data.`,
    },
  ]

  return {
    period: { year: p.year, month: p.month, from: p.from, to: p.to, label: p.label },
    groups,
    trend: [...buckets.values()],
    health: { score: factors.reduce((s, f) => s + f.points, 0), factors },
    missing,
    generatedAt: new Date().toISOString(),
  }
}
