import Link from "next/link"
import { redirect } from "next/navigation"
import { CalendarDays, FileText } from "lucide-react"
import { createClient, createServiceClient } from "@/lib/supabase/server"
import { loadWorkCalendar } from "@/lib/holidays"
import { getShellUser } from "@/lib/shell-user"
import { getSettings } from "@/lib/settings"
import { ctxCan, ctxCanAny, requireStaff } from "@/lib/rbac/context"
import { AppShell } from "@/components/app-shell"
import { AttendanceView } from "@/components/attendance-view"
import { loadPasskeys } from "@/lib/faceid"
import {
  RECORD_COLUMNS,
  buildPayroll,
  buildSummaries,
  loadAttendanceSettings,
  localDate,
  monthRange,
  type AttendanceRecord,
  type StaffMember,
} from "@/lib/attendance"

export const metadata = { title: "Attendance · SHWURX Auto Service Center" }

export default async function AttendancePage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const sp = await searchParams
  const ctx = await requireStaff()
  // Marketing / Agency users are freelancers and are not tracked by attendance.
  if (ctx.role === "marketing") redirect("/marketing")
  const today = localDate()
  const month = sp.month && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : today.slice(0, 7)
  const { from, to, days } = monthRange(month)

  const canViewAll = ctxCanAny(ctx, ["attendance.view_all", "attendance.manage"])
  const canManage = ctxCan(ctx, "attendance.manage")
  const canRecord = ctxCanAny(ctx, ["attendance.manage", "attendance.record"])
  const canEditSettings = ctxCanAny(ctx, ["attendance.manage", "settings.manage"])

  const supabase = await createClient()
  const [shellUser, company, settings, staffRes, recordsRes, todayRes, salaryRes, passkeys] = await Promise.all([
    getShellUser(),
    getSettings(),
    loadAttendanceSettings(supabase),
    canViewAll
      ? supabase
          .from("profiles")
          .select("id, full_name, role, created_at")
          .eq("is_active", true)
          .not("role", "in", "(customer,owner,marketing)")
          .order("full_name")
      : supabase.from("profiles").select("id, full_name, role, created_at").eq("id", ctx.userId),
    (() => {
      const q = supabase.from("attendance").select(RECORD_COLUMNS).gte("work_date", from).lte("work_date", to)
      return (canViewAll ? q : q.eq("user_id", ctx.userId)).order("work_date", { ascending: false })
    })(),
    (() => {
      const q = supabase.from("attendance").select(RECORD_COLUMNS).eq("work_date", today)
      return canViewAll ? q : q.eq("user_id", ctx.userId)
    })(),
    (() => {
      const q = supabase.from("employee_salaries").select("user_id, monthly_salary, start_date")
      return canManage ? q : q.eq("user_id", ctx.userId)
    })(),
    loadPasskeys(ctx.userId),
  ])
  const calendar = await loadWorkCalendar(createServiceClient(), from, to)
  const faceIdDevices = passkeys.map((k) => ({
    id: k.id as string,
    label: (k.device_label as string | null) || "This device",
    createdAt: k.created_at as string,
  }))

  const isOwner = ctx.role === "owner"
  const staff = (
    staffRes.data?.length || isOwner ? (staffRes.data ?? []) : [{ id: ctx.userId, full_name: ctx.name, role: ctx.role }]
  ) as StaffMember[]
  const trackedIds = new Set(staff.map((s) => s.id))
  const records = ((recordsRes.data ?? []) as AttendanceRecord[]).filter((r) => trackedIds.has(r.user_id))
  const todayRecords = ((todayRes.data ?? []) as AttendanceRecord[]).filter((r) => trackedIds.has(r.user_id))
  const startDates = new Map(
    (salaryRes.data ?? []).filter((s) => s.start_date).map((s) => [s.user_id as string, s.start_date as string]),
  )
  for (const st of staff) st.start_date = startDates.get(st.id) ?? null
  const summaries = buildSummaries(staff, records, settings, days, today, calendar)
  const salaries = new Map((salaryRes.data ?? []).map((s) => [s.user_id as string, Number(s.monthly_salary)]))
  const payroll = buildPayroll(summaries, salaries, settings, days, startDates)

  return (
    <AppShell user={shellUser}>
      <div className="mx-auto max-w-6xl">
        <div className="flex justify-end gap-2 px-4 pt-4 md:px-8">
          <Link
            href="/attendance/excuses"
            className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-sm text-foreground hover:bg-accent"
          >
            <FileText className="h-4 w-4" aria-hidden="true" />
            Excuse requests
          </Link>
          {(canViewAll || canManage) && (
            <Link
              href="/attendance/holidays"
              className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-sm text-foreground hover:bg-accent"
            >
              <CalendarDays className="h-4 w-4" aria-hidden="true" />
              Holidays
            </Link>
          )}
        </div>
        <AttendanceView
          me={{ id: ctx.userId, name: ctx.name }}
          faceIdDevices={faceIdDevices}
          today={today}
          month={month}
          settings={settings}
          staff={staff}
          records={records}
          todayRecords={todayRecords}
          summaries={summaries}
          payroll={payroll}
          selfTracked={!isOwner}
          canViewAll={canViewAll}
          canManage={canManage}
          canRecord={canRecord}
          canEditSettings={canEditSettings}
          company={{ name: company.legal_name || company.company_name, trn: company.trn, address: company.address }}
        />
      </div>
    </AppShell>
  )
}
