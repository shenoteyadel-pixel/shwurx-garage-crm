import "server-only"
import { createServiceClient } from "@/lib/supabase/server"
import { STAGE_MAP, STAGE_ORDER, type Stage } from "@/lib/constants"
import { loadInvoiceComments } from "@/lib/invoice-comments"

export interface PortalJob {
  id: string
  job_number: string | null
  stage: Stage
  stage_label: string
  vehicle_label: string
  plate: string | null
  created_at: string
  updated_at: string | null
}

export type PortalInvoiceState = "paid" | "partial" | "unpaid" | "overdue"

export interface PortalInvoice {
  id: string
  invoice_number: string | null
  status: string | null
  state: PortalInvoiceState
  total: number | null
  amount_paid: number | null
  balance: number
  issue_date: string | null
  due_date: string | null
  vehicle_label: string | null
  created_at: string
  pay_link_url: string | null
  pay_link_label: string | null
  po_number: string | null
  comments: { id: string; body: string; author_name: string | null; created_at: string }[]
}

export interface PortalPayment {
  id: string
  invoice_id: string
  invoice_number: string | null
  amount: number
  method: string
  is_deposit: boolean
  paid_at: string
}

export interface PortalSummary {
  total_invoiced: number
  total_paid: number
  outstanding: number
  overdue_amount: number
  overdue_count: number
  unpaid_count: number
  last_payment: { amount: number; paid_at: string } | null
}

export interface PortalAccountTerms {
  company_name: string | null
  credit_limit: number | null
  available_credit: number | null
  payment_terms_days: number
  po_required: boolean
}

export interface PortalData {
  customer: { id: string; full_name: string; phone: string | null }
  account: PortalAccountTerms
  jobs: PortalJob[]
  invoices: PortalInvoice[]
  payments: PortalPayment[]
  summary: PortalSummary
}

const round2 = (n: number) => Math.round(n * 100) / 100

/** Today's calendar date in the garage's timezone, as YYYY-MM-DD. */
function todayInDubai(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai" }).format(new Date())
}

/** Lifecycle of a tracking link, driven by the customer's job state. */
export type TrackingStatus = "active" | "completed" | "expired"

export interface TrackingResult {
  status: TrackingStatus
  data: PortalData
}

/** A job is "open" until it has been delivered. */
function hasOpenJob(data: PortalData): boolean {
  return data.jobs.some((j) => j.stage !== "delivered")
}

/**
 * Resolve a tracking token into a lifecycle status + customer-safe data.
 * Returns null ONLY when the token is missing or revoked — an expired link
 * still resolves (status "expired") so we can show a friendly notice with a
 * link to the customer portal instead of a dead end.
 *
 * Expiry rules:
 *  - expiry_mode "while_open" (default): the link NEVER expires while the
 *    customer still has an open job. Once every job is delivered, the
 *    owner-configured grace window (expires_at, stamped at delivery) applies.
 *  - expiry_mode "fixed" (legacy): expires_at is an absolute deadline.
 */
export async function resolveTrackingToken(token: string): Promise<TrackingResult | null> {
  if (!token) return null
  const svc = createServiceClient()

  const { data: row } = await svc
    .from("customer_portal_tokens")
    .select("customer_id, expires_at, revoked, expiry_mode")
    .eq("token", token)
    .maybeSingle()

  if (!row || row.revoked) return null

  const data = await loadPortalDataByCustomer(row.customer_id as string)
  if (!data) return null

  const open = hasOpenJob(data)
  const mode = (row.expiry_mode as string) ?? "while_open"
  const deadline = row.expires_at ? new Date(row.expires_at as string).getTime() : null

  let expired = false
  if (mode === "while_open") {
    // Only a delivered-and-past-grace link can expire.
    expired = !open && deadline !== null && deadline < Date.now()
  } else {
    expired = deadline !== null && deadline < Date.now()
  }

  // Best-effort freshness marker (never blocks).
  await svc
    .from("customer_portal_tokens")
    .update({ last_used_at: new Date().toISOString() })
    .eq("token", token)
    .then(undefined, () => {})

  const status: TrackingStatus = expired ? "expired" : open ? "active" : "completed"
  return { status, data }
}

/**
 * Backwards-compatible resolver returning customer-safe data or null when the
 * link is invalid, revoked, or fully expired.
 */
export async function resolvePortalToken(token: string): Promise<PortalData | null> {
  const result = await resolveTrackingToken(token)
  if (!result || result.status === "expired") return null
  return result.data
}

/**
 * Load customer-safe portal data for a customer id (used by both the token
 * portal and a logged-in customer's own portal). Only exposes progress +
 * billing summaries — never internal costs, staff notes, or parts pricing.
 */
export async function loadPortalDataByCustomer(customerId: string): Promise<PortalData | null> {
  const svc = createServiceClient()

  const [{ data: customer }, { data: jobs }] = await Promise.all([
    svc
      .from("customers")
      .select("id, full_name, mobile, company_name, credit_limit, payment_terms_days, po_required")
      .eq("id", customerId)
      .maybeSingle(),
    svc
      .from("jobs")
      .select(
        "id, job_number, stage, created_at, updated_at, vehicle_make, vehicle_model, vehicle_year, plate_number, plate_emirate, plate_code",
      )
      .eq("customer_id", customerId)
      .order("created_at", { ascending: false }),
  ])

  if (!customer) return null

  const jobIdList = (jobs ?? []).map((j) => j.id as string)
  const { data: invoices } = jobIdList.length
    ? await svc
        .from("invoices")
        .select(
          "id, invoice_number, status, total, amount_paid, issue_date, due_date, created_at, job_id, payment_link_url, payment_link_label, payment_link_enabled, po_number",
        )
        .in("job_id", jobIdList)
        .neq("status", "cancelled")
        .order("created_at", { ascending: false })
    : { data: [] as any[] }

  const jobIds = new Set(jobIdList)

  const portalJobs: PortalJob[] = (jobs ?? []).map((j) => {
    const stage = (STAGE_ORDER.includes(j.stage as Stage) ? j.stage : "check_in") as Stage
    const veh = [j.vehicle_year, j.vehicle_make, j.vehicle_model].filter(Boolean).join(" ")
    const plate = [j.plate_emirate, j.plate_code, j.plate_number].filter(Boolean).join(" ") || null
    return {
      id: j.id,
      job_number: j.job_number,
      stage,
      stage_label: STAGE_MAP[stage]?.label ?? stage,
      vehicle_label: veh || "Vehicle",
      plate,
      created_at: j.created_at,
      updated_at: j.updated_at,
    }
  })

  const ownInvoices = (invoices ?? []).filter((inv) => inv.job_id && jobIds.has(inv.job_id))
  const ownInvoiceIds = ownInvoices.map((inv) => inv.id as string)
  const [allComments, { data: paymentRows }] = await Promise.all([
    loadInvoiceComments(ownInvoiceIds),
    ownInvoiceIds.length
      ? svc
          .from("payments")
          .select("id, invoice_id, amount, method, is_deposit, paid_at, created_at")
          .eq("direction", "in")
          .in("invoice_id", ownInvoiceIds)
      : Promise.resolve({ data: [] as any[] }),
  ])

  const vehicleByJob = new Map(portalJobs.map((j) => [j.id, j.plate ? `${j.vehicle_label} · ${j.plate}` : j.vehicle_label]))
  const today = todayInDubai()

  const portalInvoices: PortalInvoice[] = ownInvoices.map((inv) => {
    const total = Number(inv.total) || 0
    const paid = Number(inv.amount_paid) || 0
    const balance = round2(Math.max(0, total - paid))
    const due = (inv.due_date as string | null) ?? null
    const state: PortalInvoiceState =
      balance <= 0.01 ? "paid" : due && due < today ? "overdue" : paid > 0.01 ? "partial" : "unpaid"
    const linkLive = !!inv.payment_link_enabled && !!inv.payment_link_url && balance > 0.01
    return {
      id: inv.id,
      invoice_number: inv.invoice_number,
      status: inv.status,
      state,
      total: inv.total,
      amount_paid: inv.amount_paid,
      balance,
      issue_date: (inv.issue_date as string | null) ?? null,
      due_date: due,
      vehicle_label: vehicleByJob.get(inv.job_id as string) ?? null,
      created_at: inv.created_at,
      pay_link_url: linkLive ? (inv.payment_link_url as string) : null,
      pay_link_label: linkLive ? ((inv.payment_link_label as string) ?? null) : null,
      po_number: (inv.po_number as string | null) ?? null,
      comments: allComments
        .filter((c) => c.invoice_id === inv.id)
        .map((c) => ({ id: c.id, body: c.body, author_name: c.author_name, created_at: c.created_at })),
    }
  })

  const numberById = new Map(portalInvoices.map((i) => [i.id, i.invoice_number]))
  const payments: PortalPayment[] = (paymentRows ?? [])
    .map((p) => ({
      id: p.id as string,
      invoice_id: p.invoice_id as string,
      invoice_number: numberById.get(p.invoice_id as string) ?? null,
      amount: round2(Number(p.amount) || 0),
      method: (p.method as string) || "other",
      is_deposit: !!p.is_deposit,
      paid_at: ((p.paid_at as string | null) ?? (p.created_at as string)) || "",
    }))
    .filter((p) => p.amount > 0)
    .sort((a, b) => b.paid_at.localeCompare(a.paid_at))

  const sum = (xs: number[]) => round2(xs.reduce((s, n) => s + n, 0))
  const overdue = portalInvoices.filter((i) => i.state === "overdue")
  const summary: PortalSummary = {
    total_invoiced: sum(portalInvoices.map((i) => Number(i.total) || 0)),
    total_paid: sum(portalInvoices.map((i) => Number(i.amount_paid) || 0)),
    outstanding: sum(portalInvoices.map((i) => i.balance)),
    overdue_amount: sum(overdue.map((i) => i.balance)),
    overdue_count: overdue.length,
    unpaid_count: portalInvoices.filter((i) => i.balance > 0.01).length,
    last_payment: payments[0] ? { amount: payments[0].amount, paid_at: payments[0].paid_at } : null,
  }

  const creditLimit = customer.credit_limit == null ? null : Number(customer.credit_limit)
  return {
    customer: { id: customer.id, full_name: customer.full_name, phone: customer.mobile },
    account: {
      company_name: (customer.company_name as string | null) ?? null,
      credit_limit: creditLimit,
      available_credit: creditLimit == null ? null : round2(creditLimit - summary.outstanding),
      payment_terms_days: Number(customer.payment_terms_days) || 0,
      po_required: !!customer.po_required,
    },
    jobs: portalJobs,
    invoices: portalInvoices,
    payments,
    summary,
  }
}

/**
 * Best-effort audit of a tracking-link open. Atomically bumps open_count and
 * first/last opened timestamps via the record_tracking_open RPC. Never throws
 * into the render path — callers should still guard with .catch().
 */
export async function recordTrackingOpen(
  token: string,
  _meta?: { ip?: string | null; userAgent?: string | null },
): Promise<void> {
  if (!token) return
  const svc = createServiceClient()
  await svc.rpc("record_tracking_open", { p_token: token })
}

export function portalStageProgress(stage: Stage): number {
  const idx = STAGE_ORDER.indexOf(stage)
  if (idx < 0) return 0
  return Math.round(((idx + 1) / STAGE_ORDER.length) * 100)
}
