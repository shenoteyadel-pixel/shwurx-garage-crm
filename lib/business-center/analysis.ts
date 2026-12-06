import "server-only"
import type { SupabaseClient } from "@supabase/supabase-js"
import { createClient } from "@/lib/supabase/server"
import { previousPeriod, resolvePeriod } from "@/lib/business-center/executive"

export type BreakdownRow = {
  key: string
  label: string
  jobs: number
  revenue: number
  partsCost: number
  gross: number
  marginPct: number | null
  prevRevenue: number
  changePct: number | null
  costMissingJobs: number
}

export type Finding = {
  kind: "missing_cost" | "below_cost" | "high_discount" | "parts_not_billed"
  severity: "high" | "medium"
  title: string
  detail: string
  amount: number
  href: string
}

export type Highlight = { label: string; winner: string | null; detail: string }

export type BusinessAnalysis = {
  period: { year: number; month: number | null; from: string; to: string; label: string; prevFrom: string; prevTo: string }
  totals: {
    revenue: number
    prevRevenue: number
    changePct: number | null
    partsCost: number
    gross: number
    marginPct: number | null
    invoices: number
    avgTicket: number | null
    costMissingJobs: number
  }
  highlights: Highlight[]
  brands: BreakdownRow[]
  otherMakes: { label: string; revenue: number; jobs: number }[]
  services: BreakdownRow[]
  jobTypes: BreakdownRow[]
  customerTypes: BreakdownRow[]
  topCustomers: BreakdownRow[]
  advisors: BreakdownRow[]
  technicians: BreakdownRow[]
  quotes: { count: number; converted: number; ratePct: number | null; quotedValue: number; convertedValue: number }
  outstanding: { count: number; amount: number; overdueCount: number; overdueAmount: number }
  retention: { customers: number; returning: number; returningPct: number | null }
  findings: Finding[]
  notAvailable: { label: string; reason: string; href?: string }[]
  generatedAt: string
}

export const TRACKED_BRANDS = [
  { label: "Porsche", match: ["porsche"] },
  { label: "Ferrari", match: ["ferrari"] },
  { label: "Lamborghini", match: ["lamborghini", "lambo"] },
  { label: "Bentley", match: ["bentley"] },
  { label: "Rolls-Royce", match: ["rolls"] },
  { label: "Mercedes-Benz", match: ["mercedes", "benz", "amg"] },
  { label: "BMW", match: ["bmw"] },
  { label: "Audi", match: ["audi"] },
  { label: "Land Rover", match: ["land rover", "landrover", "range rover", "rangerover", "defender"] },
  { label: "Maserati", match: ["maserati"] },
  { label: "Aston Martin", match: ["aston"] },
] as const

const OTHER_BRAND = "Other brands"

export function normalizeBrand(raw: string | null | undefined): { brand: string; make: string } {
  const s = (raw ?? "").trim().toLowerCase()
  if (!s) return { brand: OTHER_BRAND, make: "Unknown" }
  for (const b of TRACKED_BRANDS) if (b.match.some((m) => s.includes(m))) return { brand: b.label, make: b.label }
  const first = s.split(/\s+/)[0]
  return { brand: OTHER_BRAND, make: first.charAt(0).toUpperCase() + first.slice(1) }
}

const n = (v: unknown) => Number(v) || 0
const r2 = (v: number) => Math.round(v * 100) / 100
const pct = (a: number, b: number) => (b > 0 ? r2((a / b) * 100) : null)
const change = (now: number, prev: number) => (prev > 0 ? r2(((now - prev) / prev) * 100) : null)

async function inChunks<T>(ids: string[], run: (chunk: string[]) => PromiseLike<{ data: T[] | null }>) {
  const out: T[] = []
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await run(ids.slice(i, i + 200))
    out.push(...(data ?? []))
  }
  return out
}

type Inv = {
  id: string
  invoice_number: string
  job_id: string | null
  customer_name: string | null
  issue_date: string
  due_date: string | null
  parts_total: number
  labour_total: number
  discount: number
  subtotal: number
  total: number
  amount_paid: number
}
type Job = {
  id: string
  job_number: string
  vehicle_make: string | null
  advisor_id: string | null
  technician_id: string | null
  job_type: string | null
  customer_id: string | null
}

const INV_COLS = "id, invoice_number, job_id, customer_name, issue_date, due_date, parts_total, labour_total, discount, subtotal, total, amount_paid"

async function loadInvoices(supabase: SupabaseClient, from: string, to: string) {
  const { data } = await supabase
    .from("invoices")
    .select(INV_COLS)
    .neq("status", "cancelled")
    .gte("issue_date", from)
    .lte("issue_date", to)
  return (data ?? []) as Inv[]
}

type Acc = { label: string; jobs: Set<string>; revenue: number; partsCost: number; prevRevenue: number; costMissing: Set<string> }

function makeGrouper() {
  const map = new Map<string, Acc>()
  const get = (key: string, label: string) => {
    let a = map.get(key)
    if (!a) {
      a = { label, jobs: new Set(), revenue: 0, partsCost: 0, prevRevenue: 0, costMissing: new Set() }
      map.set(key, a)
    }
    return a
  }
  const rows = (opts?: { keepOrder?: string[]; limit?: number }): BreakdownRow[] => {
    const list = [...map.entries()].map(([key, a]) => {
      const gross = r2(a.revenue - a.partsCost)
      return {
        key,
        label: a.label,
        jobs: a.jobs.size,
        revenue: r2(a.revenue),
        partsCost: r2(a.partsCost),
        gross,
        marginPct: pct(gross, a.revenue),
        prevRevenue: r2(a.prevRevenue),
        changePct: change(a.revenue, a.prevRevenue),
        costMissingJobs: a.costMissing.size,
      }
    })
    if (opts?.keepOrder) {
      const order = opts.keepOrder
      return list.sort((x, y) => order.indexOf(x.key) - order.indexOf(y.key))
    }
    const sorted = list.filter((r) => r.revenue > 0 || r.prevRevenue > 0).sort((x, y) => y.revenue - x.revenue)
    return opts?.limit ? sorted.slice(0, opts.limit) : sorted
  }
  return { get, rows }
}

export async function loadBusinessAnalysis(yearParam?: string, monthParam?: string): Promise<BusinessAnalysis> {
  const supabase = await createClient()
  const p = resolvePeriod(yearParam, monthParam)
  const prev = previousPeriod(p.year, p.month)
  const today = new Date().toISOString().slice(0, 10)

  const [invoices, prevInvoices, quotesRes] = await Promise.all([
    loadInvoices(supabase, p.from, p.to),
    loadInvoices(supabase, prev.from, prev.to),
    supabase
      .from("quotations")
      .select("id, job_id, subtotal")
      .gte("created_at", p.from)
      .lte("created_at", `${p.to}T23:59:59.999`),
  ])
  const quotes = (quotesRes.data ?? []) as { id: string; job_id: string | null; subtotal: number }[]

  const jobIds = [...new Set([...invoices, ...prevInvoices].map((i) => i.job_id).filter(Boolean) as string[])]
  const quoteJobIds = [...new Set(quotes.map((q) => q.job_id).filter(Boolean) as string[])]
  const customerNames = [...new Set(invoices.map((i) => (i.customer_name ?? "").trim()).filter(Boolean))]

  const [jobs, parts, quoteInvoices, earlierInvoices] = await Promise.all([
    inChunks<Job>(jobIds, (c) =>
      supabase.from("jobs").select("id, job_number, vehicle_make, advisor_id, technician_id, job_type, customer_id").in("id", c),
    ),
    inChunks<{ job_id: string; cost: number }>(jobIds, (c) =>
      supabase.from("parts_requests").select("job_id, cost").in("job_id", c).is("deleted_at", null).is("returned_at", null),
    ),
    inChunks<{ job_id: string }>(quoteJobIds, (c) =>
      supabase.from("invoices").select("job_id").neq("status", "cancelled").in("job_id", c),
    ),
    inChunks<{ customer_name: string }>(customerNames, (c) =>
      supabase.from("invoices").select("customer_name").neq("status", "cancelled").lt("issue_date", p.from).in("customer_name", c),
    ),
  ])

  const jobById = new Map(jobs.map((j) => [j.id, j]))
  const partsCostByJob = new Map<string, number>()
  for (const r of parts) partsCostByJob.set(r.job_id, n(partsCostByJob.get(r.job_id)) + n(r.cost))

  const peopleIds = [...new Set(jobs.flatMap((j) => [j.advisor_id, j.technician_id]).filter(Boolean) as string[])]
  const customerIds = [...new Set(jobs.map((j) => j.customer_id).filter(Boolean) as string[])]
  const [people, customers] = await Promise.all([
    inChunks<{ id: string; full_name: string | null }>(peopleIds, (c) => supabase.from("profiles").select("id, full_name").in("id", c)),
    inChunks<{ id: string; customer_type: string | null }>(customerIds, (c) =>
      supabase.from("customers").select("id, customer_type").in("id", c),
    ),
  ])
  const nameById = new Map(people.map((x) => [x.id, x.full_name || "Unnamed staff"]))
  const custTypeById = new Map(customers.map((c) => [c.id, c.customer_type || "individual"]))

  // Parts cost is attributed once per job, to the first invoice of that job, so multi-invoice jobs aren't double-counted.
  const costCharged = new Set<string>()
  const jobCost = (inv: Inv) => {
    if (!inv.job_id || costCharged.has(inv.job_id)) return 0
    costCharged.add(inv.job_id)
    return n(partsCostByJob.get(inv.job_id))
  }

  const brands = makeGrouper()
  const otherMakes = new Map<string, { revenue: number; jobs: Set<string> }>()
  const services = makeGrouper()
  const jobTypes = makeGrouper()
  const custTypes = makeGrouper()
  const custs = makeGrouper()
  const advisors = makeGrouper()
  const techs = makeGrouper()
  for (const b of TRACKED_BRANDS) brands.get(b.label, b.label)
  brands.get(OTHER_BRAND, OTHER_BRAND)
  services.get("labour", "Labour")
  services.get("parts", "Parts")

  const findings: Finding[] = []
  let totalRevenue = 0
  let totalPartsCost = 0
  const missingCostJobs = new Set<string>()

  const apply = (inv: Inv, isPrev: boolean) => {
    const job = inv.job_id ? jobById.get(inv.job_id) : undefined
    const revenue = n(inv.subtotal)
    const cost = isPrev ? 0 : jobCost(inv)
    const jobKey = inv.job_id ?? inv.id
    const partsRev = n(inv.parts_total)
    const missingCost = !isPrev && partsRev > 0 && inv.job_id != null && n(partsCostByJob.get(inv.job_id)) === 0

    const hit = (acc: Acc) => {
      if (isPrev) {
        acc.prevRevenue += revenue
        return
      }
      acc.revenue += revenue
      acc.partsCost += cost
      acc.jobs.add(jobKey)
      if (missingCost) acc.costMissing.add(jobKey)
    }

    const { brand, make } = normalizeBrand(job?.vehicle_make)
    hit(brands.get(brand, brand))
    if (!isPrev && brand === OTHER_BRAND) {
      const m = otherMakes.get(make) ?? { revenue: 0, jobs: new Set<string>() }
      m.revenue += revenue
      m.jobs.add(jobKey)
      otherMakes.set(make, m)
    }

    const jt = job?.job_type === "inspection_only" ? "Inspection only" : "Repair"
    hit(jobTypes.get(jt, jt))

    const ct = job?.customer_id ? custTypeById.get(job.customer_id) ?? "individual" : "individual"
    hit(custTypes.get(ct, ct === "company" ? "Company / fleet" : "Individual"))

    const cname = (inv.customer_name ?? "").trim() || "Walk-in"
    hit(custs.get(cname.toLowerCase(), cname))

    if (job?.advisor_id) hit(advisors.get(job.advisor_id, nameById.get(job.advisor_id) ?? "Unknown advisor"))
    if (job?.technician_id) hit(techs.get(job.technician_id, nameById.get(job.technician_id) ?? "Unknown technician"))

    // Service lines: discount is taken off proportionally so labour + parts still add up to the invoice subtotal.
    const gross = n(inv.labour_total) + partsRev
    const share = gross > 0 ? revenue / gross : 0
    const labourAcc = services.get("labour", "Labour")
    const partsAcc = services.get("parts", "Parts")
    if (isPrev) {
      labourAcc.prevRevenue += n(inv.labour_total) * share
      partsAcc.prevRevenue += partsRev * share
      return
    }
    if (n(inv.labour_total) > 0) {
      labourAcc.revenue += n(inv.labour_total) * share
      labourAcc.jobs.add(jobKey)
    }
    if (partsRev > 0 || cost > 0) {
      partsAcc.revenue += partsRev * share
      partsAcc.partsCost += cost
      partsAcc.jobs.add(jobKey)
      if (missingCost) partsAcc.costMissing.add(jobKey)
    }

    totalRevenue += revenue
    totalPartsCost += cost
    if (missingCost) missingCostJobs.add(jobKey)

    const ref = job?.job_number ? `job ${job.job_number}` : `invoice ${inv.invoice_number}`
    const href = inv.job_id ? `/jobs/${inv.job_id}` : `/invoices/${inv.id}`
    if (missingCost) {
      findings.push({
        kind: "missing_cost",
        severity: "medium",
        title: `No parts cost on ${ref}`,
        detail: `Invoice ${inv.invoice_number} billed AED ${partsRev.toFixed(0)} of parts, but no parts cost is recorded. Profit for this job is overstated.`,
        amount: r2(partsRev),
        href,
      })
    }
    if (cost > 0 && cost > partsRev * share + 0.5) {
      findings.push({
        kind: partsRev === 0 ? "parts_not_billed" : "below_cost",
        severity: "high",
        title: partsRev === 0 ? `Parts not billed on ${ref}` : `Parts sold below cost on ${ref}`,
        detail:
          partsRev === 0
            ? `AED ${cost.toFixed(0)} of parts were used but invoice ${inv.invoice_number} has no parts charge.`
            : `Parts cost AED ${cost.toFixed(0)} but were billed at AED ${(partsRev * share).toFixed(0)} after discount.`,
        amount: r2(cost - partsRev * share),
        href,
      })
    }
    const before = revenue + n(inv.discount)
    if (n(inv.discount) > 0 && before > 0 && n(inv.discount) / before > 0.15) {
      findings.push({
        kind: "high_discount",
        severity: n(inv.discount) / before > 0.3 ? "high" : "medium",
        title: `${Math.round((n(inv.discount) / before) * 100)}% discount on ${ref}`,
        detail: `AED ${n(inv.discount).toFixed(0)} discount given on invoice ${inv.invoice_number}. Check it was approved.`,
        amount: r2(n(inv.discount)),
        href,
      })
    }
  }

  for (const inv of invoices) apply(inv, false)
  for (const inv of prevInvoices) apply(inv, true)

  const prevRevenue = r2(prevInvoices.reduce((s, i) => s + n(i.subtotal), 0))
  const gross = r2(totalRevenue - totalPartsCost)

  const convertedJobs = new Set(quoteInvoices.map((q) => q.job_id))
  const converted = quotes.filter((q) => q.job_id && convertedJobs.has(q.job_id))

  const open = invoices.filter((i) => n(i.total) - n(i.amount_paid) > 0.01)
  const overdue = open.filter((i) => i.due_date && i.due_date < today)
  const balance = (rows: Inv[]) => r2(rows.reduce((s, i) => s + n(i.total) - n(i.amount_paid), 0))

  const returningNames = new Set(earlierInvoices.map((e) => (e.customer_name ?? "").trim()))
  const returning = customerNames.filter((c) => returningNames.has(c)).length

  const brandRows = brands.rows({ keepOrder: [...TRACKED_BRANDS.map((b) => b.label), OTHER_BRAND] })
  const serviceRows = services.rows({ keepOrder: ["labour", "parts"] })
  const advisorRows = advisors.rows()
  const techRows = techs.rows()
  const custTypeRows = custTypes.rows()

  const best = (rows: BreakdownRow[], what: string): Highlight => {
    const top = rows.filter((r) => r.revenue > 0).sort((a, b) => b.gross - a.gross)[0]
    return top
      ? {
          label: what,
          winner: top.label,
          detail: `AED ${Math.round(top.gross).toLocaleString("en-AE")} gross profit on AED ${Math.round(top.revenue).toLocaleString("en-AE")} revenue${top.marginPct !== null ? ` (${top.marginPct.toFixed(0)}% margin)` : ""}.`,
        }
      : { label: what, winner: null, detail: "No invoiced work in this period." }
  }

  return {
    period: { year: p.year, month: p.month, from: p.from, to: p.to, label: p.label, prevFrom: prev.from, prevTo: prev.to },
    totals: {
      revenue: r2(totalRevenue),
      prevRevenue,
      changePct: change(totalRevenue, prevRevenue),
      partsCost: r2(totalPartsCost),
      gross,
      marginPct: pct(gross, totalRevenue),
      invoices: invoices.length,
      avgTicket: invoices.length ? r2(totalRevenue / invoices.length) : null,
      costMissingJobs: missingCostJobs.size,
    },
    highlights: [
      best(brandRows.filter((r) => r.key !== OTHER_BRAND), "Most profitable brand"),
      best(serviceRows, "Most profitable service"),
      best(advisorRows, "Top advisor by profit"),
      best(custTypeRows, "Most profitable customer type"),
    ],
    brands: brandRows,
    otherMakes: [...otherMakes.entries()]
      .map(([label, v]) => ({ label, revenue: r2(v.revenue), jobs: v.jobs.size }))
      .sort((a, b) => b.revenue - a.revenue),
    services: serviceRows,
    jobTypes: jobTypes.rows(),
    customerTypes: custTypeRows,
    topCustomers: custs.rows({ limit: 10 }),
    advisors: advisorRows,
    technicians: techRows,
    quotes: {
      count: quotes.length,
      converted: converted.length,
      ratePct: pct(converted.length, quotes.length),
      quotedValue: r2(quotes.reduce((s, q) => s + n(q.subtotal), 0)),
      convertedValue: r2(converted.reduce((s, q) => s + n(q.subtotal), 0)),
    },
    outstanding: { count: open.length, amount: balance(open), overdueCount: overdue.length, overdueAmount: balance(overdue) },
    retention: { customers: customerNames.length, returning, returningPct: pct(returning, customerNames.length) },
    findings: findings.sort((a, b) => (a.severity === b.severity ? b.amount - a.amount : a.severity === "high" ? -1 : 1)),
    notAvailable: [
      { label: "Technician efficiency & productivity", reason: "Scored per person on the Team performance page.", href: "/performance/team" },
      { label: "Workshop capacity", reason: "Needs available bay and technician hours to compare against clocked time." },
      { label: "Supplier performance", reason: "Supplier invoices aren't linked to individual jobs yet, so cost per supplier can't be traced to profit." },
      { label: "Inventory turnover", reason: "Needs stock movement history (opening and closing stock per period)." },
      { label: "Insurance profitability", reason: "Invoices aren't tagged by payer (insurance, dealership, retail) yet." },
      { label: "Marketing ROI", reason: "Ad spend isn't linked to the customers and jobs it produced yet." },
    ],
    generatedAt: new Date().toISOString(),
  }
}
