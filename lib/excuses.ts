export type ExcuseKind =
  | "late_arrival"
  | "early_departure"
  | "temporary_absence"
  | "emergency_leave"
  | "sick_leave"
  | "absence"
  | "attendance_correction"

export type ExcuseStatus = "pending" | "needs_info" | "approved" | "partially_approved" | "rejected" | "cancelled"
export type PayTreatment = "paid" | "unpaid" | "leave"

export interface ExcuseRequest {
  id: string
  user_id: string
  kind: ExcuseKind
  work_date: string
  full_day: boolean
  start_time: string | null
  end_time: string | null
  minutes: number
  reason: string
  status: ExcuseStatus
  pay_treatment: PayTreatment | null
  approved_minutes: number | null
  decision_note: string | null
  decided_by: string | null
  decided_at: string | null
  created_at: string
  attachment_path: string | null
  attachment_name: string | null
}

export const EXCUSE_COLUMNS =
  "id, user_id, kind, work_date, full_day, start_time, end_time, minutes, reason, status, pay_treatment, approved_minutes, decision_note, decided_by, decided_at, created_at, attachment_path, attachment_name"

/** Blob folder for excuse documents; served only by /api/excuse-file. */
export const EXCUSE_FILE_PREFIX = "hr-excuses/"
export const EXCUSE_FILE_MAX_BYTES = 8 * 1024 * 1024
export const EXCUSE_FILE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "application/pdf"]

export const EXCUSE_KIND_LABEL: Record<ExcuseKind, string> = {
  late_arrival: "Late arrival",
  early_departure: "Early leave",
  temporary_absence: "Step out during shift",
  emergency_leave: "Emergency leave",
  sick_leave: "Sick leave",
  absence: "Absence",
  attendance_correction: "Fix my attendance",
}

export const EXCUSE_STATUS_LABEL: Record<ExcuseStatus, string> = {
  pending: "Waiting",
  needs_info: "More info needed",
  approved: "Approved",
  partially_approved: "Partly approved",
  rejected: "Rejected",
  cancelled: "Cancelled",
}

export const PAY_TREATMENT_LABEL: Record<PayTreatment, string> = {
  paid: "Paid (no deduction)",
  leave: "From leave balance (no deduction)",
  unpaid: "Unpaid (deduct the time)",
}

/** Kinds that cover the whole day. */
export const FULL_DAY_KINDS: ExcuseKind[] = ["emergency_leave", "sick_leave", "absence"]
/** Kinds that cover part of the day and need a time range. */
export const PARTIAL_KINDS: ExcuseKind[] = ["late_arrival", "early_departure", "temporary_absence"]

export function isApproved(e: Pick<ExcuseRequest, "status">) {
  return e.status === "approved" || e.status === "partially_approved"
}

/** Minutes the manager actually approved (falls back to the requested minutes). */
export function approvedMinutes(e: Pick<ExcuseRequest, "approved_minutes" | "minutes">) {
  return Math.max(0, e.approved_minutes ?? e.minutes)
}
