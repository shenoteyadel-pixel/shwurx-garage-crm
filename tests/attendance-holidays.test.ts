import { test } from "node:test"
import assert from "node:assert/strict"
import {
  buildPayroll,
  buildSummaries,
  DEFAULT_ATTENDANCE_SETTINGS,
  type AttendanceRecord,
  type AttendanceSettings,
} from "../lib/attendance"
import type { Holiday, WorkCalendar } from "../lib/holidays"
import type { ExcuseRequest } from "../lib/excuses"

const settings: AttendanceSettings = {
  ...DEFAULT_ATTENDANCE_SETTINGS,
  shift_start: "08:00",
  shift_end: "18:00",
  attendance_off_days: [],
  attendance_start_date: "2026-01-01",
  payroll_day_basis: "30",
  absence_deduction_days: 2,
}
const staff = [{ id: "u1", full_name: "Sara", role: "technician", start_date: "2026-01-01" }]
const days = ["2026-12-01", "2026-12-02"]
const today = "2026-12-31"

const holiday = (paid: boolean): Holiday => ({
  id: "h1",
  name: "National Day",
  kind: "public",
  start_date: "2026-12-01",
  end_date: "2026-12-02",
  scope: "company",
  departments: [],
  user_ids: [],
  paid,
  note: null,
})

const cal = (holidays: Holiday[], excuses: ExcuseRequest[] = []): WorkCalendar => {
  const map = new Map<string, Map<string, ExcuseRequest[]>>()
  for (const e of excuses) {
    if (!map.has(e.user_id)) map.set(e.user_id, new Map())
    const d = map.get(e.user_id)!
    d.set(e.work_date, [...(d.get(e.work_date) ?? []), e])
  }
  return { holidays, schedules: new Map(), excuses: map }
}

const payFor = (c: WorkCalendar, records: AttendanceRecord[] = [], d = days) =>
  buildPayroll(buildSummaries(staff, records, settings, d, today, c), new Map([["u1", 3000]]), settings, d)[0]

test("a paid holiday never deducts salary", () => {
  const line = payFor(cal([holiday(true)]))
  assert.equal(line.absentDays, 0)
  assert.equal(line.totalDeduction, 0)
})

test("an unpaid holiday costs exactly one day's pay, not the absence penalty", () => {
  const line = payFor(cal([holiday(false)]))
  assert.equal(line.absentDays, 0)
  assert.equal(line.absenceDeduction, 0)
  assert.equal(line.unpaidLeaveDays, 2)
  assert.equal(line.totalDeduction, 200)
})

test("an unpaid holiday plus an unpaid leave request deducts the day only once", () => {
  const leave = {
    id: "e1",
    user_id: "u1",
    work_date: "2026-12-01",
    kind: "absence",
    pay_treatment: "unpaid",
    status: "approved",
    minutes: 0,
    approved_minutes: null,
  } as unknown as ExcuseRequest
  const line = payFor(cal([holiday(false)], [leave]), [], ["2026-12-01"])
  assert.equal(line.unpaidLeaveDays, 1)
  assert.equal(line.totalDeduction, 100)
})

test("working on an unpaid holiday is paid normally with no late fine", () => {
  const rec = {
    id: "r1",
    user_id: "u1",
    work_date: "2026-12-01",
    check_in_at: "2026-12-01T08:00:00Z",
    check_out_at: "2026-12-01T14:00:00Z",
    status: "late",
    break_minutes: 0,
    source: "self",
  } as unknown as AttendanceRecord
  const line = payFor(cal([holiday(false)]), [rec], ["2026-12-01"])
  assert.equal(line.totalDeduction, 0)
})

test("overlapping unpaid part-day excuses never deduct more than one shift", () => {
  const part = (id: string) =>
    ({
      id,
      user_id: "u1",
      work_date: "2026-12-03",
      kind: "early_departure",
      pay_treatment: "unpaid",
      status: "approved",
      minutes: 480,
      approved_minutes: null,
    }) as unknown as ExcuseRequest
  const rec = {
    id: "r2",
    user_id: "u1",
    work_date: "2026-12-03",
    check_in_at: "2026-12-03T04:00:00Z",
    check_out_at: "2026-12-03T06:00:00Z",
    status: "present",
    break_minutes: 0,
    source: "self",
  } as unknown as AttendanceRecord
  const line = payFor(cal([], [part("a"), part("b")]), [rec], ["2026-12-03"])
  assert.equal(line.unpaidMinutes, 600)
  assert.equal(line.unpaidDeduction, 100)
})
