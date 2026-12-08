"use server"

import { revalidatePath } from "next/cache"
import { createServiceClient } from "@/lib/supabase/server"
import { requireAnyPermission, logAction } from "@/lib/rbac/context"
import { notifyJobTechnicians } from "@/lib/job-notify"
import { notifyOwners } from "@/lib/actions-notifications"
import {
  analyzeDayReport,
  analysisSchema,
  loadOpenParts,
  MIN_APPLY_CONFIDENCE,
  dayReportDateRange,
  type DayAnalysis,
} from "@/lib/purchasing-day-report"

export type DayReportState = { ok: boolean; error?: string; message?: string }

const WRITE_PERMS = ["purchase_orders.manage", "parts.manage"] as const
const APPLY_PERMS = ["purchase_orders.manage", "parts.manage"] as const

export async function submitDayReport(_prev: DayReportState, formData: FormData): Promise<DayReportState> {
  const ctx = await requireAnyPermission([...WRITE_PERMS])
  const body = String(formData.get("body") ?? "").trim()
  if (body.length < 5) return { ok: false, error: "Write a few words about your day first." }
  if (body.length > 5000) return { ok: false, error: "Keep it under 5000 characters." }

  const reportDate = String(formData.get("reportDate") ?? "").trim()
  const { today, minDate } = dayReportDateRange()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(reportDate) || Number.isNaN(Date.parse(`${reportDate}T00:00:00Z`))) {
    return { ok: false, error: "Pick a valid report date." }
  }
  if (reportDate > today) return { ok: false, error: "The report date cannot be in the future." }
  if (reportDate < minDate) return { ok: false, error: "You can only add reports for the last 60 days." }

  const db = createServiceClient()
  let analysis: DayAnalysis | null = null
  let status: "analyzed" | "failed" = "analyzed"
  try {
    const parts = await loadOpenParts(db)
    analysis = await analyzeDayReport(body, parts)
  } catch (err) {
    console.error("day report analysis failed:", (err as Error)?.message)
    status = "failed"
  }

  const { data, error } = await db
    .from("purchasing_day_reports")
    .insert({ author_id: ctx.userId, author_name: ctx.name, report_date: reportDate, body, analysis, status })
    .select("id")
    .single()
  if (error) return { ok: false, error: "Could not save the report. Try again." }

  await logAction(ctx, "purchasing.day_report", "purchasing_day_report", data.id, {
    updates: analysis?.updates.length ?? 0,
  })
  if (analysis && (analysis.issues.length > 0 || analysis.updates.length > 0)) {
    await notifyOwners({
      title: `Purchasing day report from ${ctx.name}`,
      body: analysis.summary.slice(0, 240),
      type: "parts",
      link: "/purchasing/day-report",
    })
  }
  revalidatePath("/purchasing/day-report")
  return status === "failed"
    ? { ok: true, message: "Saved. The AI could not read it right now, so nothing was suggested." }
    : { ok: true, message: `Saved. ${analysis?.updates.length ?? 0} part update(s) suggested below.` }
}

export async function applyDayReport(reportId: string, partIds: string[]): Promise<DayReportState> {
  const ctx = await requireAnyPermission([...APPLY_PERMS])
  if (typeof reportId !== "string" || !Array.isArray(partIds) || partIds.length === 0 || partIds.length > 60) {
    return { ok: false, error: "Pick at least one update." }
  }
  const wanted = new Set(partIds.filter((id) => typeof id === "string"))

  const db = createServiceClient()
  const { data: report } = await db
    .from("purchasing_day_reports")
    .select("id, status, analysis")
    .eq("id", reportId)
    .maybeSingle()
  if (!report) return { ok: false, error: "Report not found." }
  if (report.status === "applied") return { ok: false, error: "This report was already applied." }

  const parsed = analysisSchema.safeParse(report.analysis)
  if (!parsed.success) return { ok: false, error: "This report has no usable suggestions." }

  const chosen = parsed.data.updates.filter((u) => wanted.has(u.partId) && u.confidence >= MIN_APPLY_CONFIDENCE)
  if (chosen.length === 0) return { ok: false, error: "None of the picked updates can be applied." }

  const { data: current } = await db
    .from("parts_requests")
    .select("id, job_id, part_name, quantity, status, supplier, cost")
    .in(
      "id",
      chosen.map((u) => u.partId),
    )
    .is("deleted_at", null)
  const byId = new Map((current ?? []).map((p) => [p.id as string, p]))

  const applied: Array<{ partId: string; jobId: string; from: string; to: string }> = []
  const now = new Date().toISOString()
  for (const u of chosen) {
    const part = byId.get(u.partId)
    if (!part || part.status === "received" || part.status === u.newStatus) continue
    const patch: Record<string, unknown> = { status: u.newStatus, updated_at: now }
    if (u.supplier && !part.supplier) patch.supplier = u.supplier
    if (u.cost != null && part.cost == null) patch.cost = u.cost
    if (u.etaDays != null) {
      patch.lead_time_days = u.etaDays
      patch.estimated_availability = new Date(Date.now() + u.etaDays * 86_400_000).toISOString().slice(0, 10)
    }
    const { error } = await db.from("parts_requests").update(patch).eq("id", u.partId).neq("status", "received")
    if (error) continue
    applied.push({ partId: u.partId, jobId: part.job_id, from: part.status, to: u.newStatus })

    if (u.newStatus === "received") {
      await notifyJobTechnicians(part.job_id, (job) => ({
        title: "Parts ready to fit",
        body: `${part.part_name} × ${part.quantity} has arrived for job ${job}.`,
        type: "parts",
        link: `/jobs/${part.job_id}`,
      }))
    }
  }

  await db
    .from("purchasing_day_reports")
    .update({ status: "applied", applied_updates: applied, applied_by: ctx.userId, applied_at: now })
    .eq("id", reportId)

  await logAction(ctx, "purchasing.day_report_apply", "purchasing_day_report", reportId, { applied: applied.length })
  for (const jobId of new Set(applied.map((a) => a.jobId))) revalidatePath(`/jobs/${jobId}`)
  revalidatePath("/purchasing/day-report")
  revalidatePath("/parts")
  return { ok: true, message: `${applied.length} part(s) updated.` }
}
