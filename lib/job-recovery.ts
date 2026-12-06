import "server-only"
import { createClient, createServiceClient } from "@/lib/supabase/server"
import { logAction, type SessionContext } from "@/lib/rbac/context"
import { closeReasonLabel, isCloseReason } from "@/lib/job-close"

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const UAE_OFFSET = "+04:00"

export function isUuid(v: unknown): v is string {
  return typeof v === "string" && UUID_RE.test(v)
}

export interface DeletedJobFilters {
  q?: string
  reason?: string
  by?: string
  from?: string
  to?: string
}

export interface DeletedJobRow {
  id: string
  jobNumber: string
  customerName: string
  vehicle: string
  plate: string | null
  vin: string | null
  stage: string | null
  deletedAt: string
  deletedByName: string
  reasonLabel: string
  note: string | null
}

export interface DeleterOption {
  id: string
  name: string
}

// PostgREST `.or()` filter strings treat , ( ) as syntax, so strip them from user input.
function cleanSearch(q?: string): string {
  return (q ?? "").replace(/[,()%*\\]/g, " ").trim().slice(0, 60)
}

async function namesFor(ids: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>()
  if (!ids.length) return map
  const supabase = await createClient()
  const { data } = await supabase.from("profiles").select("id, full_name").in("id", ids)
  for (const p of data ?? []) map.set(p.id as string, (p.full_name as string) || "Unknown")
  return map
}

export async function listDeletedJobs(
  filters: DeletedJobFilters,
): Promise<{ rows: DeletedJobRow[]; deleters: DeleterOption[] }> {
  const supabase = await createClient()

  let query = supabase
    .from("jobs")
    .select(
      "id, job_number, customer_name, vehicle_make, vehicle_model, vehicle_year, plate_number, vin, stage, deleted_at, deleted_by, close_reason, close_note",
    )
    .not("deleted_at", "is", null)
    .order("deleted_at", { ascending: false })
    .limit(300)

  const q = cleanSearch(filters.q)
  if (q) {
    query = query.or(
      `customer_name.ilike.%${q}%,customer_mobile.ilike.%${q}%,plate_number.ilike.%${q}%,job_number.ilike.%${q}%,vin.ilike.%${q}%`,
    )
  }
  if (isCloseReason(filters.reason)) query = query.eq("close_reason", filters.reason)
  if (isUuid(filters.by)) query = query.eq("deleted_by", filters.by)
  if (filters.from && DATE_RE.test(filters.from)) query = query.gte("deleted_at", `${filters.from}T00:00:00${UAE_OFFSET}`)
  if (filters.to && DATE_RE.test(filters.to)) query = query.lte("deleted_at", `${filters.to}T23:59:59.999${UAE_OFFSET}`)

  const [{ data: jobs }, { data: deleterRows }] = await Promise.all([
    query,
    supabase.from("jobs").select("deleted_by").not("deleted_at", "is", null).not("deleted_by", "is", null).limit(1000),
  ])

  const deleterIds = [...new Set((deleterRows ?? []).map((r) => r.deleted_by as string))]
  const names = await namesFor(deleterIds)

  const rows: DeletedJobRow[] = (jobs ?? []).map((j: any) => ({
    id: j.id,
    jobNumber: j.job_number || "Job card",
    customerName: j.customer_name || "No customer",
    vehicle: [j.vehicle_year, j.vehicle_make, j.vehicle_model].filter(Boolean).join(" ") || "Vehicle",
    plate: j.plate_number ?? null,
    vin: j.vin ?? null,
    stage: j.stage ?? null,
    deletedAt: j.deleted_at,
    deletedByName: j.deleted_by ? names.get(j.deleted_by) ?? "Unknown" : "Unknown",
    reasonLabel: j.close_reason ? closeReasonLabel(j.close_reason) : "No reason recorded",
    note: j.close_note ?? null,
  }))

  const deleters = deleterIds
    .map((id) => ({ id, name: names.get(id) ?? "Unknown" }))
    .sort((a, b) => a.name.localeCompare(b.name))

  return { rows, deleters }
}

export interface RecoveryEvent {
  id: string
  action: "deleted" | "restored"
  actorName: string
  at: string
  reason: string | null
  note: string | null
  bulk: boolean
}

/** Deletion and restoration history for one job, oldest first. */
export async function getJobRecoveryHistory(jobId: string): Promise<RecoveryEvent[]> {
  const svc = createServiceClient()
  const { data } = await svc
    .from("audit_logs")
    .select("id, action, actor_name, detail, created_at")
    .eq("resource_id", jobId)
    .in("action", ["job.delete", "job.restore", "recycle_bin.restore"])
    .order("created_at", { ascending: true })
    .limit(100)

  return (data ?? []).map((e: any) => {
    const d = (e.detail ?? {}) as Record<string, any>
    const deleted = e.action === "job.delete"
    return {
      id: e.id,
      action: deleted ? "deleted" : "restored",
      actorName: e.actor_name || "Unknown",
      at: e.created_at,
      reason: deleted && d.reason ? closeReasonLabel(d.reason) : null,
      note: (deleted ? d.note : d.restore_note) ?? null,
      bulk: Boolean(d.bulk),
    }
  })
}

/**
 * Bring soft-deleted job cards back. This only clears the deletion markers on the
 * original row, so linked quotations, invoices, parts, photos and payments reappear
 * as they were. It never creates invoices, stock movements, notifications or
 * financial entries, so restoring cannot produce duplicates.
 */
export async function restoreJobsCore(
  ctx: SessionContext,
  ids: string[],
  restoreNote: string | null,
): Promise<{ restored: number; skipped: number }> {
  const svc = createServiceClient()
  const { data: rows } = await svc
    .from("jobs")
    .select("id, job_number, deleted_at, deleted_by, close_reason, close_note")
    .in("id", ids)
    .not("deleted_at", "is", null)

  const bulk = ids.length > 1
  let restored = 0
  for (const row of rows ?? []) {
    // Match on the exact deleted_at we read so a concurrent restore can't double-log.
    const { data: updated } = await svc
      .from("jobs")
      .update({ deleted_at: null, deleted_by: null, close_reason: null, close_note: null })
      .eq("id", row.id)
      .eq("deleted_at", row.deleted_at)
      .select("id")
      .maybeSingle()
    if (!updated) continue
    restored++
    await logAction(ctx, "job.restore", "job", row.id as string, {
      job_number: row.job_number,
      was_deleted_at: row.deleted_at,
      was_deleted_by: row.deleted_by,
      reason: row.close_reason,
      delete_note: row.close_note,
      restore_note: restoreNote,
      bulk,
    })
  }
  return { restored, skipped: ids.length - restored }
}
