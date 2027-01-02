import type { SupabaseClient } from "@supabase/supabase-js"
import { dayOffFor, EMPTY_CALENDAR, excusesFor, unpaidHolidayFor, type WorkCalendar } from "@/lib/holidays"
import { approvedMinutes, FULL_DAY_KINDS, PARTIAL_KINDS } from "@/lib/excuses"

export const TZ = "Asia/Dubai"
const TZ_OFFSET = "+04:00"

export type AttendanceStatus = "present" | "late" | "absent" | "leave" | "sick" | "off"

export interface AttendanceSettings {
  shift_start: string
  shift_end: string
  attendance_grace_minutes: number
  attendance_off_days: number[]
  workshop_lat: number | null
  workshop_lng: number | null
  geofence_radius_m: number
  attendance_require_location: boolean
  max_gps_accuracy_m: number
  attendance_start_date: string
  payroll_day_basis: PayrollBasis
  absence_deduction_days: number
  late_deduction_enabled: boolean
  late_fee_per_hour: number
  late_fee_under_half: number
  /** Per-employee override (user id -> HH:MM): late minutes are counted from this time instead of shift start + grace. */
  attendance_late_after: Record<string, string>
}

export type PayrollBasis = "30" | "calendar" | "working"

export interface PayrollLine {
  userId: string
  name: string
  role: string
  salary: number
  fullSalary: number
  startDate: string | null
  basisDays: number
  dailyRate: number
  absentDays: number
  absenceDeduction: number
  lateMinutes: number
  lateDeduction: number
  /** Approved unpaid leave days and unpaid part-day minutes. */
  unpaidLeaveDays: number
  unpaidMinutes: number
  unpaidDeduction: number
  missingCheckout: number
  totalDeduction: number
  net: number
}

export interface AttendanceRecord {
  id: string
  user_id: string
  work_date: string
  check_in_at: string | null
  check_out_at: string | null
  check_in_distance_m: number | null
  check_out_distance_m: number | null
  check_in_note: string | null
  check_out_note: string | null
  status: AttendanceStatus
  break_minutes: number
  source: "self" | "manual"
  edit_reason: string | null
}

export interface StaffMember {
  id: string
  full_name: string | null
  role: string
  created_at?: string | null
  start_date?: string | null
}

export interface EmployeeSummary {
  userId: string
  name: string
  role: string
  present: number
  late: number
  absent: number
  leave: number
  sick: number
  workedMinutes: number
  overtimeMinutes: number
  lateMinutes: number
  lateFee: number
  missingCheckout: number
  /** Paid holidays that applied to this employee (tracked days up to today). */
  holidays: number
  /** Days the employee was expected at work (not a holiday or weekly day off), up to today. */
  eligibleDays: number
  /** Holidays / days off the employee still worked, and the hours logged on them. */
  offDayWorked: number
  offDayWorkedMinutes: number
  /** Full days covered by an approved paid / leave-balance excuse (no deduction). */
  excusedDays: number
  /** Full days approved as unpaid leave: one day's pay each, never the absence penalty. */
  unpaidLeaveDays: number
  /** Late minutes waived by an approved excuse (no late fine). */
  excusedLateMinutes: number
  /** Part-day minutes approved as unpaid: deducted at the per-minute rate instead of a fine. */
  unpaidMinutes: number
}

export const DEFAULT_ATTENDANCE_SETTINGS: AttendanceSettings = {
  shift_start: "08:00",
  shift_end: "18:00",
  attendance_grace_minutes: 10,
  attendance_off_days: [5],
  workshop_lat: null,
  workshop_lng: null,
  geofence_radius_m: 300,
  attendance_require_location: true,
  max_gps_accuracy_m: 150,
  attendance_start_date: "2026-01-01",
  payroll_day_basis: "30",
  absence_deduction_days: 1,
  late_deduction_enabled: true,
  late_fee_per_hour: 100,
  late_fee_under_half: 50,
  attendance_late_after: {},
}

export const RECORD_COLUMNS =
  "id, user_id, work_date, check_in_at, check_out_at, check_in_distance_m, check_out_distance_m, check_in_note, check_out_note, status, break_minutes, source, edit_reason"

export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

/** Calendar date (YYYY-MM-DD) in workshop local time. */
export function localDate(d: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d)
}

/** Minutes since local midnight in workshop time. */
export function localMinutes(d: Date): number {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(d)
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0)
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0)
  return h * 60 + m
}

export function hhmmToMinutes(t: string): number {
  const [h, m] = t.slice(0, 5).split(":").map(Number)
  return (h || 0) * 60 + (m || 0)
}

/** Build an ISO timestamp from a local date + HH:MM in workshop time. */
export function localToIso(date: string, hhmm: string): string {
  return new Date(`${date}T${hhmm.slice(0, 5)}:00${TZ_OFFSET}`).toISOString()
}

export function isoToLocalHHMM(iso: string | null): string {
  if (!iso) return ""
  const m = localMinutes(new Date(iso))
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`
}

export function formatTime(iso: string | null): string {
  if (!iso) return "—"
  return new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(
    new Date(iso),
  )
}

export function formatDuration(minutes: number): string {
  const m = Math.max(0, Math.round(minutes))
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`
}

export function weekdayOf(date: string): number {
  return new Date(`${date}T12:00:00${TZ_OFFSET}`).getUTCDay()
}

/** Great-circle distance in metres. */
export function distanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000
  const toRad = (x: number) => (x * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  return Math.round(2 * R * Math.asin(Math.sqrt(a)))
}

export function workedMinutes(r: Pick<AttendanceRecord, "check_in_at" | "check_out_at" | "break_minutes">, now = new Date()) {
  if (!r.check_in_at) return 0
  const end = r.check_out_at ? new Date(r.check_out_at) : now
  return Math.max(0, (end.getTime() - new Date(r.check_in_at).getTime()) / 60000 - (r.break_minutes || 0))
}

export function lateMinutesFor(checkInIso: string | null, s: AttendanceSettings, userId?: string): number {
  if (!checkInIso) return 0
  const lateAfter = userId ? s.attendance_late_after?.[userId] : undefined
  if (lateAfter) return Math.max(0, localMinutes(new Date(checkInIso)) - hhmmToMinutes(lateAfter))
  const diff = localMinutes(new Date(checkInIso)) - hhmmToMinutes(s.shift_start)
  return diff > s.attendance_grace_minutes ? diff : 0
}

/** Fixed late fine for one day: the full rate per whole hour, then the full rate again if the leftover is 30+ minutes, or the half rate if it is under 30. */
export function lateFeeFor(minutes: number, s: Pick<AttendanceSettings, "late_fee_per_hour" | "late_fee_under_half">): number {
  if (minutes <= 0) return 0
  const rest = minutes % 60
  return Math.floor(minutes / 60) * s.late_fee_per_hour + (rest >= 30 ? s.late_fee_per_hour : rest > 0 ? s.late_fee_under_half : 0)
}

/** Calendar days in the month on or after the employee's start date. */
export function employedDays(days: string[], startDate: string | null | undefined): number {
  if (!startDate) return days.length
  return days.filter((d) => d >= startDate).length
}

export function proratedSalary(salary: number, days: string[], startDate: string | null | undefined): number {
  const worked = employedDays(days, startDate)
  return worked >= days.length ? salary : round2((salary * worked) / Math.max(1, days.length))
}

export function shiftMinutes(s: AttendanceSettings): number {
  return Math.max(0, hhmmToMinutes(s.shift_end) - hhmmToMinutes(s.shift_start))
}

export function monthRange(month: string): { from: string; to: string; days: string[] } {
  const [y, m] = month.split("-").map(Number)
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const days = Array.from({ length: last }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`)
  return { from: days[0], to: days[days.length - 1], days }
}

export function buildSummaries(
  staff: StaffMember[],
  records: AttendanceRecord[],
  s: AttendanceSettings,
  days: string[],
  today: string,
  cal: WorkCalendar = EMPTY_CALENDAR,
): EmployeeSummary[] {
  const byUser = new Map<string, Map<string, AttendanceRecord>>()
  for (const r of records) {
    if (!byUser.has(r.user_id)) byUser.set(r.user_id, new Map())
    byUser.get(r.user_id)!.set(r.work_date, r)
  }
  const scheduled = shiftMinutes(s)

  return staff.map((st) => {
    const recs = byUser.get(st.id) ?? new Map<string, AttendanceRecord>()
    const sum: EmployeeSummary = {
      userId: st.id,
      name: st.full_name || "Unnamed",
      role: st.role,
      present: 0,
      late: 0,
      absent: 0,
      leave: 0,
      sick: 0,
      workedMinutes: 0,
      overtimeMinutes: 0,
      lateMinutes: 0,
      lateFee: 0,
      missingCheckout: 0,
      holidays: 0,
      eligibleDays: 0,
      offDayWorked: 0,
      offDayWorkedMinutes: 0,
      excusedDays: 0,
      unpaidLeaveDays: 0,
      excusedLateMinutes: 0,
      unpaidMinutes: 0,
    }
    /** Applies an approved full-day excuse; returns false when there is none. */
    const coverFullDay = (day: string): boolean => {
      const e = excusesFor(cal, st.id, day).find((x) => FULL_DAY_KINDS.includes(x.kind))
      if (!e) return false
      if (e.pay_treatment === "unpaid") sum.unpaidLeaveDays++
      else {
        sum.excusedDays++
        if (e.kind === "sick_leave") sum.sick++
        else sum.leave++
      }
      return true
    }
    const joined = st.start_date || (st.created_at ? localDate(new Date(st.created_at)) : "")
    const trackingStart = joined > s.attendance_start_date ? joined : s.attendance_start_date
    for (const day of days) {
      if (day > today) break
      if (st.start_date && day < st.start_date) continue
      const dayOff = dayOffFor(cal, st.id, st.role, day, s.attendance_off_days, weekdayOf(day))
      const unpaidHoliday = dayOff ? null : unpaidHolidayFor(cal, st.id, st.role, day)
      if (day >= trackingStart) {
        if (dayOff?.type === "holiday") sum.holidays++
        else if (!dayOff && !unpaidHoliday) sum.eligibleDays++
      }
      const r = recs.get(day)
      const stayedHome = !r || (!r.check_in_at && r.status !== "off")
      // An unpaid holiday costs exactly one day's pay, never the absence penalty, and only once.
      if (unpaidHoliday && stayedHome) {
        if (day < today && day >= trackingStart) sum.unpaidLeaveDays++
        continue
      }
      if (!r) {
        if (!dayOff && day < today && day >= trackingStart && !coverFullDay(day)) sum.absent++
        continue
      }
      if ((dayOff || unpaidHoliday) && r.check_in_at && r.status !== "leave" && r.status !== "sick") {
        // Working on a holiday or day off: log the hours, never a late fine or absence.
        if (!r.check_out_at && day < today) {
          sum.missingCheckout++
          continue
        }
        const w = workedMinutes(r)
        sum.workedMinutes += w
        sum.offDayWorked++
        sum.offDayWorkedMinutes += w
        continue
      }
      // An approved excuse decides pay for the day (e.g. unpaid leave); otherwise the manual mark stands.
      if (r.status === "leave" || r.status === "sick") {
        if (!coverFullDay(day)) {
          if (r.status === "leave") sum.leave++
          else sum.sick++
        }
      } else if (r.status === "absent") {
        if (!dayOff && !coverFullDay(day)) sum.absent++
      } else if (r.status === "off") continue
      else if (r.check_in_at) {
        sum.present++
        const dayExcuses = excusesFor(cal, st.id, day)
        const rawLate = lateMinutesFor(r.check_in_at, s, st.id)
        const lateExcuse = dayExcuses.find((x) => x.kind === "late_arrival")
        const waived = lateExcuse ? Math.min(rawLate, approvedMinutes(lateExcuse)) : 0
        const late = rawLate - waived
        let dayUnpaid = 0
        if (waived > 0) {
          sum.excusedLateMinutes += waived
          if (lateExcuse?.pay_treatment === "unpaid") dayUnpaid += waived
        }
        for (const x of dayExcuses) {
          if (x.kind !== "late_arrival" && PARTIAL_KINDS.includes(x.kind) && x.pay_treatment === "unpaid") {
            dayUnpaid += approvedMinutes(x)
          }
        }
        // Overlapping unpaid excuses can never deduct more than one shift for a single day.
        sum.unpaidMinutes += Math.min(dayUnpaid, scheduled)
        // A saved "late" status from a self check-in can be out of date after the late rule changes,
        // so only a manual "late" mark counts without late minutes.
        if (late > 0 || (r.status === "late" && r.source === "manual")) {
          sum.late++
          sum.lateMinutes += late
          sum.lateFee += lateFeeFor(late, s)
        }
        if (!r.check_out_at && day < today) {
          sum.missingCheckout++
          continue
        }
        const w = workedMinutes(r)
        sum.workedMinutes += w
        if (w > scheduled) sum.overtimeMinutes += w - scheduled
      }
    }
    return sum
  })
}

const round2 = (n: number) => Math.round(n * 100) / 100

export function basisDaysFor(s: AttendanceSettings, days: string[]): number {
  if (s.payroll_day_basis === "calendar") return days.length
  if (s.payroll_day_basis === "working") {
    return Math.max(1, days.filter((d) => !s.attendance_off_days.includes(weekdayOf(d))).length)
  }
  return 30
}

/** Salary deductions: each absent day costs (daily rate × absence_deduction_days); each late day is a fixed fine (see lateFeeFor). Salary is prorated from the start date. */
export function buildPayroll(
  summaries: EmployeeSummary[],
  salaries: Map<string, number>,
  s: AttendanceSettings,
  days: string[],
  startDates: Map<string, string> = new Map(),
): PayrollLine[] {
  const basisDays = basisDaysFor(s, days)
  return summaries.map((sum) => {
    const fullSalary = salaries.get(sum.userId) ?? 0
    const salary = proratedSalary(fullSalary, days, startDates.get(sum.userId))
    const dailyRate = fullSalary / basisDays
    const absenceDeduction = round2(sum.absent * s.absence_deduction_days * dailyRate)
    const lateDeduction = s.late_deduction_enabled ? round2(sum.lateFee) : 0
    const perMinute = dailyRate / Math.max(1, shiftMinutes(s))
    const unpaidDeduction = round2(sum.unpaidLeaveDays * dailyRate + sum.unpaidMinutes * perMinute)
    const totalDeduction = Math.min(salary, round2(absenceDeduction + lateDeduction + unpaidDeduction))
    return {
      userId: sum.userId,
      name: sum.name,
      role: sum.role,
      salary,
      fullSalary,
      startDate: startDates.get(sum.userId) ?? null,
      basisDays,
      dailyRate: round2(dailyRate),
      absentDays: sum.absent,
      absenceDeduction,
      lateMinutes: sum.lateMinutes,
      lateDeduction,
      unpaidLeaveDays: sum.unpaidLeaveDays,
      unpaidMinutes: sum.unpaidMinutes,
      unpaidDeduction,
      missingCheckout: sum.missingCheckout,
      totalDeduction,
      net: round2(salary - totalDeduction),
    }
  })
}

export async function loadAttendanceSettings(supabase: SupabaseClient): Promise<AttendanceSettings> {
  const { data } = await supabase
    .from("settings")
    .select(
      "shift_start, shift_end, attendance_grace_minutes, attendance_off_days, workshop_lat, workshop_lng, geofence_radius_m, attendance_require_location, max_gps_accuracy_m, attendance_start_date, payroll_day_basis, absence_deduction_days, late_deduction_enabled, late_fee_per_hour, late_fee_under_half, attendance_late_after",
    )
    .eq("id", 1)
    .maybeSingle()
  if (!data) return DEFAULT_ATTENDANCE_SETTINGS
  return {
    ...DEFAULT_ATTENDANCE_SETTINGS,
    ...data,
    late_fee_per_hour: Number(data.late_fee_per_hour ?? 100),
    late_fee_under_half: Number(data.late_fee_under_half ?? 50),
    shift_start: String(data.shift_start ?? "08:00").slice(0, 5),
    shift_end: String(data.shift_end ?? "18:00").slice(0, 5),
    attendance_off_days: data.attendance_off_days ?? [],
    attendance_late_after: (data.attendance_late_after as Record<string, string> | null) ?? {},
    absence_deduction_days: Number(data.absence_deduction_days ?? 1),
    attendance_start_date: String(data.attendance_start_date ?? DEFAULT_ATTENDANCE_SETTINGS.attendance_start_date),
  }
}
