import "server-only"
import { createServiceClient } from "@/lib/supabase/server"

type SnapItem = { key?: string; kind?: string; name?: string; description?: string; label?: string }

const blank = (v: unknown) => v == null || String(v).trim() === ""

// Advisors often add an inspection or diagnostic charge as a "part" line.
// It is billable work, not something to buy, so it counts as labour and
// never waits on a parts receipt.
const SERVICE_LINE = /\b(inspection|inspect|diagnos\w*|scan(ning)?|check[- ]?up|health check)\b/i
const isServiceName = (name: unknown) => SERVICE_LINE.test(String(name ?? ""))
const isLabourItem = (i: SnapItem) =>
  i.kind === "labor" || isServiceName(i.name ?? i.description ?? i.label)

const norm = (v: unknown) => String(v ?? "").trim().toLowerCase().replace(/\s+/g, " ")

type ApprovalRow = { id: string; status: string; snapshot: unknown }
type Db = ReturnType<typeof createServiceClient>

/**
 * Names of every part line the customer actually approved, across all
 * approved quotations for the job. Null when nothing is approved yet.
 */
async function approvedPartNames(db: Db, requests: ApprovalRow[]): Promise<Set<string> | null> {
  const approved = requests.filter((r) => r.status === "approved" || r.status === "partial")
  if (!approved.length) return null
  const { data: decisions } = await db
    .from("approval_item_decisions")
    .select("approval_request_id, item_key, decision")
    .in(
      "approval_request_id",
      approved.map((r) => r.id),
    )
  const rejected = new Set(
    (decisions ?? []).filter((d) => d.decision === "rejected").map((d) => `${d.approval_request_id}:${d.item_key}`),
  )
  const names = new Set<string>()
  for (const r of approved) {
    for (const i of ((r.snapshot ?? {}) as { items?: SnapItem[] }).items ?? []) {
      if (i.kind === "labor" || (i.key && rejected.has(`${r.id}:${i.key}`))) continue
      const n = norm(i.name ?? i.description ?? i.label)
      if (n) names.add(n)
    }
  }
  return names
}

export type RecommendedPart = { id: string; name: string; status: string }

/**
 * Parts on the job card that the customer did not approve on any quotation
 * and that have not been received, e.g. repairs found during an inspection.
 * They are recommendations: they do not block the invoice and can be moved
 * to a new job card if the customer decides to do the repair.
 */
export async function getRecommendedParts(jobId: string): Promise<RecommendedPart[]> {
  const db = createServiceClient()
  const [{ data: requests }, { data: parts }] = await Promise.all([
    db.from("approval_requests").select("id, status, snapshot").eq("job_id", jobId).neq("status", "superseded"),
    db
      .from("parts_requests")
      .select("id, part_name, status")
      .eq("job_id", jobId)
      .is("deleted_at", null)
      .is("returned_at", null)
      .neq("status", "received"),
  ])
  const approved = await approvedPartNames(db, (requests ?? []) as ApprovalRow[])
  if (!approved) return []
  return (parts ?? [])
    .filter((p) => !isServiceName(p.part_name) && !approved.has(norm(p.part_name)))
    .map((p) => ({ id: p.id as string, name: (p.part_name as string) || "Part", status: p.status as string }))
}

/**
 * Everything that must be finished before a job can be invoiced. Returns a
 * list of human-readable blockers; an empty list means the job is ready.
 * Reads with the service client because the caller has already confirmed the
 * user can access the job, and RLS on tasks/parts would otherwise hide rows
 * and let an unfinished job slip through.
 */
export async function getInvoiceBlockers(jobId: string): Promise<string[]> {
  const db = createServiceClient()
  const blockers: string[] = []

  const [{ data: job }, { data: requests }, { data: tasks }, { data: parts }, { data: quotes }] = await Promise.all([
    db
      .from("jobs")
      .select(
        "customer_name, customer_mobile, vehicle_make, vehicle_model, plate_number, vin, complaint, diagnosis, master_technician_id, advisor_id, comeback_of",
      )
      .eq("id", jobId)
      .maybeSingle(),
    db
      .from("approval_requests")
      .select("id, status, snapshot, created_at")
      .eq("job_id", jobId)
      .neq("status", "superseded")
      .order("created_at", { ascending: false }),
    db.from("technician_tasks").select("title, status").eq("job_id", jobId),
    db
      .from("parts_requests")
      .select("part_name, status")
      .eq("job_id", jobId)
      .is("deleted_at", null)
      .is("returned_at", null),
    db.from("quotations").select("id").eq("job_id", jobId).limit(1),
  ])

  if (!job) return ["Job not found."]

  const missing: string[] = []
  if (blank(job.customer_name)) missing.push("customer name")
  if (blank(job.customer_mobile)) missing.push("customer mobile")
  if (blank(job.vehicle_make)) missing.push("vehicle make")
  if (blank(job.vehicle_model)) missing.push("vehicle model")
  if (blank(job.plate_number) && blank(job.vin)) missing.push("plate number or VIN")
  if (blank(job.complaint)) missing.push("customer complaint")
  if (blank(job.diagnosis)) missing.push("fault diagnosis")
  if (missing.length) blockers.push(`Job card details missing: ${missing.join(", ")}.`)

  if (!job.advisor_id) blockers.push("No Service Advisor is assigned to this job card.")
  if (!job.master_technician_id) blockers.push("Assign a Master Technician to this job card.")

  const latest = (requests ?? [])[0]
  if (!latest) {
    blockers.push(
      quotes?.length
        ? "The quotation has not been sent to the customer for approval."
        : "No quotation has been created and approved for this job.",
    )
  } else if (latest.status !== "approved" && latest.status !== "partial") {
    blockers.push(
      latest.status === "rejected"
        ? "The customer rejected the quotation."
        : "The customer has not approved the quotation yet.",
    )
  } else if (!job.comeback_of) {
    // A comeback is rework on an earlier job, so it is invoiced without labour.
    // Add-on approvals (e.g. an extra part) often carry no labour, so labour
    // is checked across every approved request for the job, not just the latest.
    const approved = (requests ?? []).filter((r) => r.status === "approved" || r.status === "partial")
    const labour = approved.flatMap((r) =>
      (((r.snapshot ?? {}) as { items?: SnapItem[] }).items ?? [])
        .filter(isLabourItem)
        .map((i) => ({ requestId: r.id as string, key: i.key })),
    )
    if (!labour.length) {
      blockers.push("The approved quotation has no labour line.")
    } else {
      const { data: decisions } = await db
        .from("approval_item_decisions")
        .select("approval_request_id, item_key, decision")
        .in(
          "approval_request_id",
          approved.map((r) => r.id),
        )
      const rejected = new Set(
        (decisions ?? [])
          .filter((d) => d.decision === "rejected")
          .map((d) => `${d.approval_request_id}:${d.item_key}`),
      )
      if (labour.every((i) => i.key && rejected.has(`${i.requestId}:${i.key}`))) {
        blockers.push("No labour on the quotation was approved by the customer.")
      }
    }
  }

  const taskList = tasks ?? []
  if (!taskList.length) {
    blockers.push("No technician tasks are recorded for this job.")
  } else {
    const open = taskList.filter((t) => t.status !== "qc_approved")
    if (open.length) {
      const names = open.slice(0, 3).map((t) => t.title || "Task").join(", ")
      const more = open.length > 3 ? ` and ${open.length - 3} more` : ""
      blockers.push(`${open.length} technician task(s) are not finished and QC approved: ${names}${more}.`)
    }
  }

  // Parts the customer never approved are recommendations (e.g. found during
  // an inspection) and are not billed on this job, so they do not block it.
  const approvedNames = await approvedPartNames(db, (requests ?? []) as ApprovalRow[])
  const pending = (parts ?? []).filter(
    (p) =>
      p.status !== "received" &&
      !isServiceName(p.part_name) &&
      (!approvedNames || approvedNames.has(norm(p.part_name))),
  )
  if (pending.length) {
    const names = pending.slice(0, 3).map((p) => p.part_name || "Part").join(", ")
    const more = pending.length > 3 ? ` and ${pending.length - 3} more` : ""
    blockers.push(
      `${pending.length} part(s) are not received yet: ${names}${more}. Mark them received on the job card, or remove them if they were not used.`,
    )
  }

  return blockers
}
