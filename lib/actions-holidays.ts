"use server"

import { revalidatePath } from "next/cache"
import { createServiceClient } from "@/lib/supabase/server"
import { ctxCan, requireStaff } from "@/lib/rbac/context"
import { ROLE_TEAMS } from "@/lib/rbac/roles"
import { HOLIDAY_COLUMNS, type HolidayKind, type HolidayScope } from "@/lib/holidays"

type Result = { ok: true } | { ok: false; error: string }

export interface HolidayInput {
  id?: string
  name: string
  kind: HolidayKind
  start_date: string
  end_date: string
  scope: HolidayScope
  departments: string[]
  user_ids: string[]
  paid: boolean
  note?: string
  reason?: string
}

const KINDS: HolidayKind[] = ["public", "company", "personal"]
const SCOPES: HolidayScope[] = ["company", "department", "employees"]
const TEAMS = new Set<string>(ROLE_TEAMS.map((t) => t.value))
const DATE = /^\d{4}-\d{2}-\d{2}$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function validDate(d: unknown): d is string {
  return typeof d === "string" && DATE.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`))
}

function revalidateAll() {
  for (const p of ["/attendance", "/attendance/holidays", "/me", "/finance/expenses"]) revalidatePath(p)
}

export async function saveHoliday(input: HolidayInput): Promise<Result> {
  const ctx = await requireStaff()
  if (!ctxCan(ctx, "attendance.manage")) return { ok: false, error: "You don't have permission to manage holidays." }

  const name = String(input?.name ?? "").trim()
  if (name.length < 2 || name.length > 120) return { ok: false, error: "Name must be 2–120 characters." }
  if (!KINDS.includes(input.kind)) return { ok: false, error: "Pick a holiday type." }
  if (!SCOPES.includes(input.scope)) return { ok: false, error: "Pick who this holiday applies to." }
  if (!validDate(input.start_date) || !validDate(input.end_date)) return { ok: false, error: "Enter valid dates." }
  if (input.end_date < input.start_date) return { ok: false, error: "End date must be on or after the start date." }
  const spanDays = (Date.parse(input.end_date) - Date.parse(input.start_date)) / 86_400_000
  if (spanDays > 366) return { ok: false, error: "A holiday can't be longer than one year." }

  const departments =
    input.scope === "department" ? [...new Set((input.departments ?? []).filter((d) => TEAMS.has(d)))] : []
  const requestedIds =
    input.scope === "employees" ? [...new Set((input.user_ids ?? []).filter((u) => typeof u === "string" && UUID.test(u)))] : []
  if (input.scope === "department" && departments.length === 0) return { ok: false, error: "Pick at least one department." }

  const svc = createServiceClient()
  let user_ids: string[] = []
  if (input.scope === "employees") {
    if (requestedIds.length === 0) return { ok: false, error: "Pick at least one employee." }
    const { data } = await svc.from("profiles").select("id").in("id", requestedIds).eq("is_active", true)
    user_ids = (data ?? []).map((p: { id: string }) => p.id)
    if (user_ids.length !== requestedIds.length) return { ok: false, error: "One of the selected employees was not found." }
  }

  const note = input.note ? String(input.note).trim().slice(0, 500) || null : null
  const row = {
    name,
    kind: input.kind,
    start_date: input.start_date,
    end_date: input.end_date,
    scope: input.scope,
    departments,
    user_ids,
    paid: input.paid !== false,
    note,
    updated_by: ctx.userId,
    updated_at: new Date().toISOString(),
  }

  if (input.id) {
    if (!UUID.test(input.id)) return { ok: false, error: "Holiday not found." }
    const reason = String(input.reason ?? "").trim()
    if (reason.length < 3) return { ok: false, error: "Add a short reason for this change." }
    const { data: before } = await svc
      .from("hr_holidays")
      .select(HOLIDAY_COLUMNS)
      .eq("id", input.id)
      .is("archived_at", null)
      .maybeSingle()
    if (!before) return { ok: false, error: "Holiday not found." }
    const { error } = await svc.from("hr_holidays").update(row).eq("id", input.id)
    if (error) return { ok: false, error: "Could not save the holiday." }
    await svc.from("hr_holiday_audit").insert({
      holiday_id: input.id,
      action: "update",
      before,
      after: row,
      reason: reason.slice(0, 500),
      actor: ctx.userId,
    })
  } else {
    const { data, error } = await svc
      .from("hr_holidays")
      .insert({ ...row, created_by: ctx.userId })
      .select("id")
      .single()
    if (error || !data) return { ok: false, error: "Could not save the holiday." }
    await svc.from("hr_holiday_audit").insert({ holiday_id: data.id, action: "create", after: row, actor: ctx.userId })
  }

  revalidateAll()
  return { ok: true }
}

export async function archiveHoliday(id: string, reason: string): Promise<Result> {
  const ctx = await requireStaff()
  if (!ctxCan(ctx, "attendance.manage")) return { ok: false, error: "You don't have permission to manage holidays." }
  if (typeof id !== "string" || !UUID.test(id)) return { ok: false, error: "Holiday not found." }
  const why = String(reason ?? "").trim()
  if (why.length < 3) return { ok: false, error: "Add a short reason for removing this holiday." }

  const svc = createServiceClient()
  const { data: before } = await svc.from("hr_holidays").select(HOLIDAY_COLUMNS).eq("id", id).is("archived_at", null).maybeSingle()
  if (!before) return { ok: false, error: "Holiday not found." }
  const { error } = await svc
    .from("hr_holidays")
    .update({ archived_at: new Date().toISOString(), archived_by: ctx.userId })
    .eq("id", id)
  if (error) return { ok: false, error: "Could not remove the holiday." }
  await svc.from("hr_holiday_audit").insert({ holiday_id: id, action: "archive", before, reason: why.slice(0, 500), actor: ctx.userId })

  revalidateAll()
  return { ok: true }
}
