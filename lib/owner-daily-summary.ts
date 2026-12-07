import "server-only"
import { createServiceClient } from "@/lib/supabase/server"
import { sendEmail } from "@/lib/email"
import { localDate } from "@/lib/attendance"
import { formatCurrency } from "@/lib/utils"

type Db = ReturnType<typeof createServiceClient>

type DayReportRow = {
  author_name: string | null
  status: string
  analysis: { summary?: string; issues?: string[]; followUps?: string[] } | null
}

export type OwnerDailySummary = {
  date: string
  jobsOpened: number
  jobsPaid: number
  paymentsTotal: number
  paymentsByMethod: Record<string, number>
  transfersTotal: number
  transfersCount: number
  partsOrdered: number
  partsReceived: number
  dayReports: DayReportRow[]
}

const esc = (v: string | null | undefined) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!)

function siteUrl(): string | null {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim()
  if (!raw) return null
  try {
    const u = new URL(raw.startsWith("http") ? raw : `https://${raw}`)
    return u.hostname.includes(".") ? u.origin : null
  } catch {
    return null
  }
}

export async function buildOwnerDailySummary(db: Db, date = localDate()): Promise<OwnerDailySummary> {
  const start = `${date}T00:00:00+04:00`
  const end = new Date(new Date(start).getTime() + 86_400_000).toISOString()

  const [opened, paid, payments, transfers, ordered, received, reports] = await Promise.all([
    db.from("jobs").select("id", { count: "exact", head: true }).is("deleted_at", null).gte("created_at", start).lt("created_at", end),
    db.from("jobs").select("id", { count: "exact", head: true }).is("deleted_at", null).gte("paid_at", start).lt("paid_at", end),
    db.from("payments").select("amount, method").gte("paid_at", start).lt("paid_at", end),
    db.from("bank_transfers").select("amount").is("deleted_at", null).eq("transfer_date", date),
    db.from("parts_requests").select("id", { count: "exact", head: true }).is("deleted_at", null).eq("status", "ordered").gte("updated_at", start).lt("updated_at", end),
    db.from("parts_requests").select("id", { count: "exact", head: true }).is("deleted_at", null).eq("status", "received").gte("updated_at", start).lt("updated_at", end),
    db.from("purchasing_day_reports").select("author_name, status, analysis").eq("report_date", date).order("created_at"),
  ])

  const paymentsByMethod: Record<string, number> = {}
  let paymentsTotal = 0
  for (const p of (payments.data ?? []) as { amount: number | null; method: string | null }[]) {
    const amt = Number(p.amount ?? 0)
    paymentsTotal += amt
    const key = p.method || "other"
    paymentsByMethod[key] = (paymentsByMethod[key] ?? 0) + amt
  }
  const transferRows = (transfers.data ?? []) as { amount: number }[]

  return {
    date,
    jobsOpened: opened.count ?? 0,
    jobsPaid: paid.count ?? 0,
    paymentsTotal,
    paymentsByMethod,
    transfersTotal: transferRows.reduce((s, t) => s + Number(t.amount), 0),
    transfersCount: transferRows.length,
    partsOrdered: ordered.count ?? 0,
    partsReceived: received.count ?? 0,
    dayReports: (reports.data ?? []) as DayReportRow[],
  }
}

const row = (label: string, value: string) =>
  `<tr><td style="padding:6px 0;color:#8b93a1">${esc(label)}</td><td style="padding:6px 0;text-align:right;color:#ffffff;font-weight:700">${esc(value)}</td></tr>`

const list = (items: string[]) =>
  items.length ? `<ul style="margin:4px 0 0;padding-left:18px">${items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>` : ""

export function ownerDailySummaryEmail(s: OwnerDailySummary, ownerName: string | null) {
  const methods = Object.entries(s.paymentsByMethod)
    .map(([m, v]) => row(`  ${m.replace(/_/g, " ")}`, formatCurrency(v)))
    .join("")

  const reports = s.dayReports.length
    ? s.dayReports
        .map(
          (r) => `<div style="margin:12px 0;padding:12px;border:1px solid #262b36;border-radius:10px">
            <div style="font-size:12px;color:#f59e0b;font-weight:700">${esc(r.author_name || "Purchasing")} &middot; ${esc(r.status)}</div>
            <p style="margin:6px 0 0">${esc(r.analysis?.summary || "No AI summary.")}</p>
            ${r.analysis?.issues?.length ? `<p style="margin:8px 0 0;color:#fca5a5;font-weight:700">Issues</p>${list(r.analysis.issues)}` : ""}
            ${r.analysis?.followUps?.length ? `<p style="margin:8px 0 0;color:#93c5fd;font-weight:700">Follow up tomorrow</p>${list(r.analysis.followUps)}` : ""}
          </div>`,
        )
        .join("")
    : `<p style="color:#8b93a1">No purchasing day report was submitted today.</p>`

  const base = siteUrl()
  const cta = base
    ? `<a href="${base}/business-center" style="display:inline-block;background:#f59e0b;color:#111827;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:10px">Open Business Center</a>`
    : ""

  return `<!doctype html><html><body style="margin:0;background:#0f1115;font-family:Arial,Helvetica,sans-serif;color:#e5e7eb;padding:32px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
    <table role="presentation" width="520" cellpadding="0" cellspacing="0" style="background:#171a21;border:1px solid #262b36;border-radius:14px">
      <tr><td style="padding:28px 32px 8px">
        <div style="font-size:13px;letter-spacing:2px;text-transform:uppercase;color:#f59e0b;font-weight:700">SHWURX Auto Service Center</div>
        <h1 style="margin:12px 0 0;font-size:20px;color:#ffffff">Daily summary &middot; ${esc(s.date)}</h1>
        <p style="margin:8px 0 0;color:#c4c9d4">Hi ${esc(ownerName || "there")}, here is how today went.</p>
      </td></tr>
      <tr><td style="padding:12px 32px;font-size:14px;line-height:1.6;color:#c4c9d4">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
          ${row("Jobs opened", String(s.jobsOpened))}
          ${row("Jobs paid", String(s.jobsPaid))}
          ${row("Money received", formatCurrency(s.paymentsTotal))}
          ${methods}
          ${row(`Bank transfers out (${s.transfersCount})`, formatCurrency(s.transfersTotal))}
          ${row("Parts ordered", String(s.partsOrdered))}
          ${row("Parts received", String(s.partsReceived))}
        </table>
        <h2 style="margin:20px 0 0;font-size:15px;color:#ffffff">Purchasing day report</h2>
        ${reports}
      </td></tr>
      <tr><td style="padding:8px 32px 28px">${cta}</td></tr>
    </table>
  </td></tr></table></body></html>`
}

/** Emails every active owner. Idempotent per owner per day, so cron retries won't double-send. */
export async function sendOwnerDailySummaries(date = localDate()) {
  const db = createServiceClient()
  const { data: owners, error } = await db
    .from("profiles")
    .select("id, email, full_name")
    .eq("role", "owner")
    .eq("is_active", true)
    .not("email", "is", null)
  if (error) throw new Error(error.message)

  const summary = await buildOwnerDailySummary(db, date)
  const results: { to: string; sent: boolean; error?: string }[] = []
  for (const o of (owners ?? []) as { id: string; email: string; full_name: string | null }[]) {
    const res = await sendEmail({
      to: o.email,
      subject: `Daily summary ${date}: ${formatCurrency(summary.paymentsTotal)} in, ${formatCurrency(summary.transfersTotal)} transferred`,
      html: ownerDailySummaryEmail(summary, o.full_name),
      idempotencyKey: `owner-daily-summary/${date}/${o.id}`,
    })
    results.push({ to: o.email, ...res })
  }
  return { date, owners: results.length, results }
}
