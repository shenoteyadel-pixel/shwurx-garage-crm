"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { createClient, createServiceClient } from "@/lib/supabase/server"
import { requirePermission, logAction } from "@/lib/rbac/context"
import { nextJobNumber } from "@/lib/job-number"
import { getRecommendedParts } from "@/lib/invoice-readiness"
import type { Stage } from "@/lib/constants"

const UUID = /^[0-9a-f-]{36}$/i

/**
 * Opens a new job card for the same customer and car and moves the selected
 * recommended (not approved, not received) parts onto it, so the original
 * job can be invoiced for what was approved, e.g. only the inspection.
 */
export async function transferRecommendedParts(jobId: string, partIds: string[]) {
  const ctx = await requirePermission("jobs.create")
  if (!UUID.test(jobId)) throw new Error("Invalid job card.")
  const wanted = new Set((Array.isArray(partIds) ? partIds : []).filter((id) => typeof id === "string" && UUID.test(id)))
  if (!wanted.size) throw new Error("Pick at least one part to move.")

  // Load with the user's client so RLS confirms they can access this job.
  const supabase = await createClient()
  const { data: original, error: loadErr } = await supabase
    .from("jobs")
    .select(
      "id, job_number, customer_name, customer_mobile, customer_id, vehicle_id, vehicle_make, vehicle_model, variant, color, body_type, vehicle_year, plate_emirate, plate_code, plate_number, vin, mileage, advisor_id, technician_id, master_technician_id, vehicle_reference_image_url, vehicle_image_source, deleted_at",
    )
    .eq("id", jobId)
    .maybeSingle()
  if (loadErr) throw new Error(loadErr.message)
  if (!original || original.deleted_at) throw new Error("The job card was not found.")

  // Only parts that really are recommendations on this job can be moved.
  const movable = (await getRecommendedParts(jobId)).filter((p) => wanted.has(p.id))
  if (!movable.length) throw new Error("Those parts can no longer be moved. Refresh the page and try again.")

  const names = movable.map((p) => p.name).join(", ")
  const payload = {
    job_number: await nextJobNumber(),
    customer_name: original.customer_name,
    customer_mobile: original.customer_mobile,
    customer_id: original.customer_id,
    vehicle_id: original.vehicle_id,
    vehicle_make: original.vehicle_make,
    vehicle_model: original.vehicle_model,
    variant: original.variant,
    color: original.color,
    body_type: original.body_type,
    vehicle_year: original.vehicle_year,
    plate_emirate: original.plate_emirate,
    plate_code: original.plate_code,
    plate_number: original.plate_number,
    vin: original.vin,
    mileage: original.mileage,
    vehicle_reference_image_url: original.vehicle_reference_image_url,
    vehicle_image_source: original.vehicle_image_source,
    complaint: `Recommended repair from inspection ${original.job_number}: ${names}`,
    advisor_id: ctx.role === "service_advisor" ? ctx.userId : original.advisor_id,
    technician_id: original.technician_id,
    master_technician_id: original.master_technician_id,
    stage: "check_in" as Stage,
    created_by: ctx.userId,
  }

  const { data: created, error } = await supabase.from("jobs").insert(payload).select("id").single()
  if (error) throw new Error(error.message)

  const db = createServiceClient()
  const { error: moveErr } = await db
    .from("parts_requests")
    .update({ job_id: created.id, task_id: null })
    .eq("job_id", jobId)
    .neq("status", "received")
    .in(
      "id",
      movable.map((p) => p.id),
    )
  if (moveErr) {
    await db.from("jobs").update({ deleted_at: new Date().toISOString(), deleted_by: ctx.userId }).eq("id", created.id)
    throw new Error(moveErr.message)
  }

  await logAction(ctx, "job.transfer_recommended_parts", "job", created.id, {
    job_number: payload.job_number,
    from_job: original.job_number,
    parts: movable.map((p) => ({ id: p.id, name: p.name })),
  })

  revalidatePath("/jobs")
  revalidatePath(`/jobs/${jobId}`)
  redirect(`/jobs/${created.id}`)
}
