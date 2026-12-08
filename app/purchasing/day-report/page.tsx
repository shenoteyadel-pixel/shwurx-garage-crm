import { getShellUser } from "@/lib/shell-user"
import { requirePageAccess } from "@/lib/rbac/context"
import { AppShell } from "@/components/app-shell"
import { PurchasingTabs } from "@/components/purchasing-tabs"
import { Card } from "@/components/ui"
import { createServiceClient } from "@/lib/supabase/server"
import { analysisSchema, dayReportDateRange, MIN_APPLY_CONFIDENCE } from "@/lib/purchasing-day-report"
import { DayReportForm } from "@/components/purchasing/day-report-form"
import { DayReportApply, type SuggestionRow } from "@/components/purchasing/day-report-apply"
import { formatDate } from "@/lib/utils"
import { AlertTriangle, ListChecks, NotebookPen } from "lucide-react"

export const metadata = { title: "Day Report · SHWURX Auto Service Center" }

type ReportRow = {
  id: string
  report_date: string
  author_id: string | null
  author_name: string | null
  body: string
  analysis: unknown
  status: "analyzed" | "applied" | "failed"
  applied_updates: Array<{ partId: string }> | null
  applied_at: string | null
  created_at: string
}

export default async function DayReportPage() {
  await requirePageAccess(["purchase_orders.manage", "parts.manage"], "Day Report")
  const user = await getShellUser()
  const canApply = true

  const db = createServiceClient()
  const { data } = await db
    .from("purchasing_day_reports")
    .select("id, report_date, author_id, author_name, body, analysis, status, applied_updates, applied_at, created_at")
    .order("report_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(20)
  const reports = (data ?? []) as ReportRow[]

  const partIds = new Set<string>()
  for (const r of reports) {
    const a = analysisSchema.safeParse(r.analysis)
    if (a.success) a.data.updates.forEach((u) => partIds.add(u.partId))
  }
  const partInfo = new Map<string, { jobId: string; jobNumber: string | null; name: string; status: string }>()
  if (partIds.size > 0) {
    const { data: parts } = await db
      .from("parts_requests")
      .select("id, job_id, part_name, status, jobs(job_number)")
      .in("id", [...partIds])
    for (const p of parts ?? []) {
      const job = Array.isArray(p.jobs) ? p.jobs[0] : p.jobs
      partInfo.set(p.id, {
        jobId: p.job_id,
        jobNumber: (job as { job_number: string | null } | null)?.job_number ?? null,
        name: p.part_name,
        status: p.status,
      })
    }
  }

  return (
    <AppShell user={user}>
      <div className="mx-auto max-w-4xl">
        <PurchasingTabs perms={user.permissions} />

        <header className="mb-6 flex flex-col gap-1">
          <h1 className="text-2xl font-semibold text-balance">Purchasing day report</h1>
          <p className="text-sm leading-relaxed text-muted-foreground text-pretty">
            At the end of the day, write what you ordered, received and what is delayed. The CRM reads it, matches each
            part to its job card, and suggests status updates.
          </p>
        </header>

        <Card className="mb-8 p-4">
          <DayReportForm {...dayReportDateRange()} />
        </Card>

        <h2 className="mb-3 text-lg font-semibold">Recent reports</h2>
        {reports.length === 0 ? (
          <Card className="flex flex-col items-center gap-2 p-10 text-center">
            <NotebookPen className="h-8 w-8 text-muted-foreground" aria-hidden />
            <p className="font-medium">No reports yet</p>
            <p className="text-sm text-muted-foreground">The first one you submit will show here.</p>
          </Card>
        ) : (
          <div className="flex flex-col gap-4">
            {reports.map((r) => (
              <ReportCard key={r.id} report={r} partInfo={partInfo} canApply={canApply} />
            ))}
          </div>
        )}
      </div>
    </AppShell>
  )
}

function ReportCard({
  report,
  partInfo,
  canApply,
}: {
  report: ReportRow
  partInfo: Map<string, { jobId: string; jobNumber: string | null; name: string; status: string }>
  canApply: boolean
}) {
  const parsed = analysisSchema.safeParse(report.analysis)
  const analysis = parsed.success ? parsed.data : null
  const applied = report.status === "applied"
  const appliedIds = new Set((report.applied_updates ?? []).map((u) => u.partId))

  const rows: SuggestionRow[] = (analysis?.updates ?? []).map((u) => {
    const info = partInfo.get(u.partId)
    return {
      partId: u.partId,
      jobId: info?.jobId ?? null,
      jobNumber: info?.jobNumber ?? null,
      partName: info?.name ?? "Part",
      from: info?.status ?? "?",
      to: u.newStatus,
      supplier: u.supplier,
      cost: u.cost,
      etaDays: u.etaDays,
      reason: u.reason,
      confidence: u.confidence,
      applicable:
        !!info && info.status !== "received" && info.status !== u.newStatus && u.confidence >= MIN_APPLY_CONFIDENCE,
    }
  })

  const statusChip = applied
    ? `Applied${appliedIds.size ? ` · ${appliedIds.size} updated` : ""}`
    : report.status === "failed"
      ? "Not analysed"
      : "Waiting review"

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-4">
        <div className="flex flex-col">
          <span className="font-medium">{report.author_name ?? "Purchaser"}</span>
          <span className="text-xs text-muted-foreground">
            Report for{" "}
            {new Date(`${report.report_date}T00:00:00Z`).toLocaleDateString("en-GB", {
              day: "2-digit",
              month: "short",
              year: "numeric",
              timeZone: "UTC",
            })}
            {report.report_date !== report.created_at.slice(0, 10) && ` · added ${formatDate(report.created_at)}`}
          </span>
        </div>
        <span className="rounded-full border border-border px-2.5 py-0.5 text-xs text-muted-foreground">{statusChip}</span>
      </div>

      <div className="flex flex-col gap-4 p-4">
        <blockquote className="whitespace-pre-wrap border-l-2 border-border pl-3 text-sm leading-relaxed text-muted-foreground">
          {report.body}
        </blockquote>

        {analysis && (
          <>
            <p className="text-sm leading-relaxed text-pretty">{analysis.summary}</p>

            {analysis.issues.length > 0 && (
              <section aria-label="Issues" className="flex flex-col gap-1">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold">
                  <AlertTriangle className="h-4 w-4 text-destructive" aria-hidden /> Issues
                </h3>
                <ul className="list-disc pl-5 text-sm leading-relaxed text-muted-foreground">
                  {analysis.issues.map((i, k) => (
                    <li key={k}>{i}</li>
                  ))}
                </ul>
              </section>
            )}

            {analysis.followUps.length > 0 && (
              <section aria-label="Follow ups" className="flex flex-col gap-1">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold">
                  <ListChecks className="h-4 w-4 text-primary" aria-hidden /> Tomorrow
                </h3>
                <ul className="list-disc pl-5 text-sm leading-relaxed text-muted-foreground">
                  {analysis.followUps.map((f, k) => (
                    <li key={k}>{f}</li>
                  ))}
                </ul>
              </section>
            )}

            {rows.length > 0 ? (
              <section aria-label="Suggested part updates" className="flex flex-col gap-2">
                <h3 className="text-sm font-semibold">Suggested job card updates</h3>
                <DayReportApply reportId={report.id} rows={rows} canApply={canApply} applied={applied} />
              </section>
            ) : (
              <p className="text-sm text-muted-foreground">No part on an open job card could be matched from this note.</p>
            )}

            {analysis.unmatched.length > 0 && (
              <p className="text-xs leading-relaxed text-muted-foreground">
                Not matched: {analysis.unmatched.join(", ")}
              </p>
            )}
          </>
        )}
      </div>
    </Card>
  )
}
