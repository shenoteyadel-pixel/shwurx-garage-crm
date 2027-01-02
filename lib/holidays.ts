import type { SupabaseClient } from "@supabase/supabase-js"
import { ROLE_MAP, type RoleTeam } from "@/lib/rbac/roles"
import { EXCUSE_COLUMNS, type ExcuseRequest } from "@/lib/excuses"

export type HolidayKind = "public" | "company" | "personal"
export type HolidayScope = "company" | "department" | "employees"

export interface Holiday {
  id: string
  name: string
  kind: HolidayKind
  start_date: string
  end_date: string
  scope: HolidayScope
  departments: string[]
  user_ids: string[]
  paid: boolean
  note: string | null
}

export const HOLIDAY_COLUMNS = "id, name, kind, start_date, end_date, scope, departments, user_ids, paid, note"

export const HOLIDAY_KIND_LABEL: Record<HolidayKind, string> = {
  public: "UAE public holiday",
  company: "Company holiday",
  personal: "Employee day off",
}

/** Holidays and per-employee weekly days off used by attendance, payroll and targets. */
export interface WorkCalendar {
  holidays: Holiday[]
  /** user id -> weekly off days (0 = Sun). Missing = company default. */
  schedules: Map<string, number[]>
  /** Approved excuse requests: user id -> work date -> requests. */
  excuses: Map<string, Map<string, ExcuseRequest[]>>
}

export const EMPTY_CALENDAR: WorkCalendar = { holidays: [], schedules: new Map(), excuses: new Map() }

export function excusesFor(cal: WorkCalendar, userId: string, day: string): ExcuseRequest[] {
  return cal.excuses?.get(userId)?.get(day) ?? []
}

export type DayOff = { type: "holiday"; holiday: Holiday } | { type: "weekly" }

export function departmentOf(role: string): RoleTeam | null {
  return ROLE_MAP[role]?.team ?? null
}

export function holidayApplies(h: Holiday, userId: string, role: string): boolean {
  if (h.scope === "company") return true
  if (h.scope === "employees") return h.user_ids.includes(userId)
  const dept = departmentOf(role)
  return dept !== null && h.departments.includes(dept)
}

export function offDaysFor(cal: WorkCalendar, userId: string, companyOffDays: number[]): number[] {
  return cal.schedules.get(userId) ?? companyOffDays
}

/** Why an employee is not expected at work on a day, or null for a normal working day. Paid holidays win over weekly days off. */
export function dayOffFor(
  cal: WorkCalendar,
  userId: string,
  role: string,
  day: string,
  companyOffDays: number[],
  weekday: number,
): DayOff | null {
  const holiday = cal.holidays.find(
    (h) => h.paid && day >= h.start_date && day <= h.end_date && holidayApplies(h, userId, role),
  )
  if (holiday) return { type: "holiday", holiday }
  if (offDaysFor(cal, userId, companyOffDays).includes(weekday)) return { type: "weekly" }
  return null
}

/** An unpaid holiday covering this employee on this day: they are not expected at work, but the day is not paid. */
export function unpaidHolidayFor(cal: WorkCalendar, userId: string, role: string, day: string): Holiday | null {
  return (
    cal.holidays.find(
      (h) => !h.paid && day >= h.start_date && day <= h.end_date && holidayApplies(h, userId, role),
    ) ?? null
  )
}

export async function loadWorkCalendar(admin: SupabaseClient, from: string, to: string): Promise<WorkCalendar> {
  const [hRes, sRes, eRes] = await Promise.all([
    admin
      .from("hr_holidays")
      .select(HOLIDAY_COLUMNS)
      .is("archived_at", null)
      .lte("start_date", to)
      .gte("end_date", from)
      .order("start_date"),
    admin.from("employee_work_schedules").select("user_id, off_days"),
    admin
      .from("hr_excuse_requests")
      .select(EXCUSE_COLUMNS)
      .in("status", ["approved", "partially_approved"])
      .gte("work_date", from)
      .lte("work_date", to),
  ])
  if (hRes.error) console.error("[holidays] load failed:", hRes.error.message)
  if (eRes.error) console.error("[excuses] load failed:", eRes.error.message)
  const excuses = new Map<string, Map<string, ExcuseRequest[]>>()
  for (const e of (eRes.data ?? []) as ExcuseRequest[]) {
    if (!excuses.has(e.user_id)) excuses.set(e.user_id, new Map())
    const byDay = excuses.get(e.user_id)!
    byDay.set(e.work_date, [...(byDay.get(e.work_date) ?? []), e])
  }
  return {
    holidays: (hRes.data ?? []) as Holiday[],
    schedules: new Map((sRes.data ?? []).map((r) => [r.user_id as string, (r.off_days as number[]) ?? []])),
    excuses,
  }
}
