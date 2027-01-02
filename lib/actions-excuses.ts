"use server"

import { revalidatePath } from "next/cache"
import { del, put } from "@vercel/blob"
import { createServiceClient } from "@/lib/supabase/server"
import { ctxCan, requireStaff } from "@/lib/rbac/context"
import { localDate } from "@/lib/attendance"
import { notifyAttendanceManagers, notifyUsers } from "@/lib/attendance-notify"
import {
  EXCUSE_COLUMNS,
  EXCUSE_FILE_MAX_BYTES,
  EXCUSE_FILE_PREFIX,
  EXCUSE_FILE_TYPES,
  EXCUSE_KIND_LABEL,
  EXCUSE_STATUS_LABEL,
  FULL_DAY_KINDS,
  PARTIAL_KINDS,
  type ExcuseKind,
  type ExcuseRequest,
  type PayTreatment,
} from "@/lib/excuses"

type Result = { ok: true; id?: string } | { ok: false; error: string }

const LINK = "/attendance/excuses"

async function safeNotify(fn: () => Promise<void>) {
  try {
    await fn()
  } catch (e) {
    console.error("[excuses] notify failed:", (e as Error).message)
  }
}

export interface ExcuseInput {
  kind: ExcuseKind
  work_date: string
  start_time?: string
  end_time?: string
  reason: string
}

export interface ExcuseDecision {
  status: "approved" | "partially_approved" | "rejected" | "needs_info"
  pay_treatment?: PayTreatment
  approved_minutes?: number
  note?: string
}

const KINDS = Object.keys(EXCUSE_KIND_LABEL) as ExcuseKind[]
const TREATMENTS: PayTreatment[] = ["paid", "unpaid", "leave"]
const DATE = /^\d{4}-\d{2}-\d{2}$/
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const OPEN = ["pending", "needs_info"]

function toMinutes(t: string) {
  const [h, m] = t.split(":").map(Number)
  return h * 60 + m
}

function shiftDays(date: string, n: number) {
  const d = new Date(`${date}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

function revalidateAll() {
  for (const p of ["/attendance", "/attendance/excuses", "/me", "/finance/expenses"]) revalidatePath(p)
}

async function audit(
  svc: ReturnType<typeof createServiceClient>,
  row: { request_id: string; action: string; before?: unknown; after?: unknown; note?: string | null; actor: string },
) {
  const { error } = await svc.from("hr_excuse_audit").insert({
    request_id: row.request_id,
    action: row.action,
    before: row.before ?? null,
    after: row.after ?? null,
    note: row.note ?? null,
    actor: row.actor,
  })
  if (error) console.error("[excuses] audit failed:", error.message)
}

export async function submitExcuse(input: ExcuseInput): Promise<Result> {
  const ctx = await requireStaff()

  if (!KINDS.includes(input?.kind)) return { ok: false, error: "Pick a request type." }
  const date = String(input.work_date ?? "")
  if (!DATE.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) return { ok: false, error: "Enter a valid date." }
  const today = localDate()
  if (date < shiftDays(today, -60)) return { ok: false, error: "Requests can only go back 60 days." }
  if (date > shiftDays(today, 90)) return { ok: false, error: "Requests can only be made up to 90 days ahead." }

  const reason = String(input.reason ?? "").trim()
  if (reason.length < 3 || reason.length > 1000) return { ok: false, error: "Write a reason (3–1000 characters)." }

  const fullDay = FULL_DAY_KINDS.includes(input.kind)
  const needsTimes = PARTIAL_KINDS.includes(input.kind)
  let start_time: string | null = null
  let end_time: string | null = null
  let minutes = 0
  if (!fullDay) {
    const s = String(input.start_time ?? "")
    const e = String(input.end_time ?? "")
    if (needsTimes || s || e) {
      if (!TIME.test(s) || !TIME.test(e)) return { ok: false, error: "Enter a start and end time." }
      minutes = toMinutes(e) - toMinutes(s)
      if (minutes <= 0) return { ok: false, error: "End time must be after start time." }
      start_time = s
      end_time = e
    }
  }
  // Part-day kinds without times (attendance correction) are stored as a whole-day note.
  const full_day = fullDay || start_time === null

  const svc = createServiceClient()
  const { data, error } = await svc
    .from("hr_excuse_requests")
    .insert({ user_id: ctx.userId, kind: input.kind, work_date: date, full_day, start_time, end_time, minutes, reason })
    .select(EXCUSE_COLUMNS)
    .single()
  if (error) {
    if (error.code === "23505") return { ok: false, error: "You already have an open request of this type for that day." }
    console.error("[excuses] submit failed:", error.message)
    return { ok: false, error: "Could not send the request. Try again." }
  }
  await audit(svc, { request_id: data.id, action: "submit", after: data, actor: ctx.userId })
  await notifyAttendanceManagers(
    {
      title: `${ctx.name || "An employee"} sent a request`,
      body: `${EXCUSE_KIND_LABEL[input.kind]} · ${date}`,
      type: "info",
      link: LINK,
    },
    ctx.userId,
  )
  revalidateAll()
  return { ok: true, id: data.id as string }
}

/** Adds or replaces the supporting document (sick note, photo, PDF) on the employee's own open request. */
export async function attachExcuseDocument(formData: FormData): Promise<Result> {
  const ctx = await requireStaff()
  const id = String(formData.get("id") ?? "")
  const file = formData.get("file")
  if (!UUID.test(id)) return { ok: false, error: "Request not found." }
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose a file." }
  if (file.size > EXCUSE_FILE_MAX_BYTES) return { ok: false, error: "File is too large (max 8 MB)." }
  if (!EXCUSE_FILE_TYPES.includes(file.type)) return { ok: false, error: "Use a photo (JPG, PNG, WEBP, HEIC) or a PDF." }

  const { svc, req } = await loadOwn(id, ctx.userId)
  if (!req) return { ok: false, error: "Request not found." }
  if (!OPEN.includes(req.status)) return { ok: false, error: "You can only add documents to waiting requests." }

  const ext = file.type === "application/pdf" ? "pdf" : file.type.split("/")[1]
  const pathname = `${EXCUSE_FILE_PREFIX}${ctx.userId}/${id}-${Date.now()}.${ext}`
  const name = file.name.replace(/[^\w.\- ]+/g, "_").slice(0, 120) || `document.${ext}`
  try {
    await put(pathname, file, { access: "private", contentType: file.type, addRandomSuffix: true })
  } catch (e) {
    console.error("[excuses] upload failed:", (e as Error).message)
    return { ok: false, error: "Could not upload the file. Try again." }
  }

  const { data: saved } = await svc
    .from("hr_excuse_requests")
    .select("attachment_path")
    .eq("id", id)
    .maybeSingle()
  const { data, error } = await svc
    .from("hr_excuse_requests")
    .update({ attachment_path: pathname, attachment_name: name, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", ctx.userId)
    .in("status", OPEN)
    .select(EXCUSE_COLUMNS)
    .maybeSingle()
  if (error || !data) {
    await del(pathname).catch(() => {})
    return { ok: false, error: "Could not save the document." }
  }
  const old = saved?.attachment_path as string | null
  if (old && old !== pathname) await del(old).catch(() => {})
  await audit(svc, { request_id: id, action: "update", before: req, after: data, note: "document attached", actor: ctx.userId })
  revalidateAll()
  return { ok: true }
}

async function loadOwn(id: string, userId: string) {
  const svc = createServiceClient()
  const { data } = await svc.from("hr_excuse_requests").select(EXCUSE_COLUMNS).eq("id", id).maybeSingle()
  const req = data as ExcuseRequest | null
  return { svc, req: req && req.user_id === userId ? req : null }
}

export async function cancelExcuse(id: string): Promise<Result> {
  const ctx = await requireStaff()
  if (typeof id !== "string" || !UUID.test(id)) return { ok: false, error: "Request not found." }
  const { svc, req } = await loadOwn(id, ctx.userId)
  if (!req) return { ok: false, error: "Request not found." }
  if (!OPEN.includes(req.status)) return { ok: false, error: "Only waiting requests can be cancelled." }

  const { data, error } = await svc
    .from("hr_excuse_requests")
    .update({ status: "cancelled", updated_at: new Date().toISOString() })
    .eq("id", id)
    .in("status", OPEN)
    .select(EXCUSE_COLUMNS)
    .maybeSingle()
  if (error || !data) return { ok: false, error: "Could not cancel the request." }
  await audit(svc, { request_id: id, action: "cancel", before: req, after: data, actor: ctx.userId })
  revalidateAll()
  return { ok: true }
}

/** Employee answers a "more info needed" request; it goes back to the waiting list. */
export async function replyToExcuse(id: string, info: string): Promise<Result> {
  const ctx = await requireStaff()
  if (typeof id !== "string" || !UUID.test(id)) return { ok: false, error: "Request not found." }
  const extra = String(info ?? "").trim()
  if (extra.length < 3 || extra.length > 500) return { ok: false, error: "Write your answer (3–500 characters)." }
  const { svc, req } = await loadOwn(id, ctx.userId)
  if (!req) return { ok: false, error: "Request not found." }
  if (req.status !== "needs_info") return { ok: false, error: "This request is not waiting for more info." }

  const reason = `${req.reason}\n\nMore info: ${extra}`.slice(0, 1000)
  const { data, error } = await svc
    .from("hr_excuse_requests")
    .update({ reason, status: "pending", updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "needs_info")
    .select(EXCUSE_COLUMNS)
    .maybeSingle()
  if (error || !data) return { ok: false, error: "Could not send your answer." }
  await audit(svc, { request_id: id, action: "update", before: req, after: data, note: extra, actor: ctx.userId })
  await safeNotify(() =>
    notifyUsers(req.decided_by && req.decided_by !== ctx.userId ? [req.decided_by] : [], {
      title: `${ctx.name || "An employee"} answered your question`,
      body: EXCUSE_KIND_LABEL[req.kind],
      type: "info",
      link: LINK,
    }),
  )
  revalidateAll()
  return { ok: true }
}

export async function decideExcuse(id: string, d: ExcuseDecision): Promise<Result> {
  const ctx = await requireStaff()
  if (!ctxCan(ctx, "attendance.manage")) return { ok: false, error: "You don't have permission to decide requests." }
  if (typeof id !== "string" || !UUID.test(id)) return { ok: false, error: "Request not found." }
  if (!["approved", "partially_approved", "rejected", "needs_info"].includes(d?.status)) {
    return { ok: false, error: "Pick a decision." }
  }

  const svc = createServiceClient()
  const { data: current } = await svc.from("hr_excuse_requests").select(EXCUSE_COLUMNS).eq("id", id).maybeSingle()
  const req = current as ExcuseRequest | null
  if (!req) return { ok: false, error: "Request not found." }
  if (req.user_id === ctx.userId) return { ok: false, error: "You can't decide your own request. Ask another manager." }
  if (req.status === "cancelled") return { ok: false, error: "This request was cancelled by the employee." }

  const note = String(d.note ?? "").trim().slice(0, 500) || null
  const approving = d.status === "approved" || d.status === "partially_approved"
  let pay_treatment: PayTreatment | null = null
  let approved_minutes: number | null = null

  if (approving) {
    if (req.kind === "attendance_correction") {
      pay_treatment = "paid"
    } else {
      if (!d.pay_treatment || !TREATMENTS.includes(d.pay_treatment)) return { ok: false, error: "Pick how this time is paid." }
      pay_treatment = d.pay_treatment
    }
    if (d.status === "partially_approved") {
      if (req.full_day) return { ok: false, error: "Full-day requests can only be approved or rejected." }
      const m = Math.round(Number(d.approved_minutes))
      if (!Number.isFinite(m) || m <= 0 || m >= req.minutes) {
        return { ok: false, error: `Approved minutes must be between 1 and ${req.minutes - 1}.` }
      }
      approved_minutes = m
    }
  }
  if (d.status !== "approved" && !note) return { ok: false, error: "Add a note so the employee knows why." }
  if (req.status !== "pending" && req.status !== "needs_info" && !note) {
    return { ok: false, error: "Add a note explaining why the decision changed." }
  }

  const { data, error } = await svc
    .from("hr_excuse_requests")
    .update({
      status: d.status,
      pay_treatment,
      approved_minutes,
      decision_note: note,
      decided_by: ctx.userId,
      decided_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .neq("status", "cancelled")
    .select(EXCUSE_COLUMNS)
    .maybeSingle()
  if (error || !data) {
    console.error("[excuses] decide failed:", error?.message)
    return { ok: false, error: "Could not save the decision." }
  }
  await audit(svc, { request_id: id, action: "decide", before: req, after: data, note, actor: ctx.userId })
  await safeNotify(() =>
    notifyUsers([req.user_id], {
      title: `Your request: ${EXCUSE_STATUS_LABEL[d.status]}`,
      body: `${EXCUSE_KIND_LABEL[req.kind]} · ${req.work_date}${note ? ` — ${note}` : ""}`.slice(0, 300),
      type: d.status === "rejected" ? "warning" : "info",
      link: LINK,
    }),
  )
  revalidateAll()
  return { ok: true }
}
