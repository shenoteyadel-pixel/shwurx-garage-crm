"use server"

import { logCurrent } from "@/lib/rbac/context"

import { createClient, createServiceClient } from "@/lib/supabase/server"
import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { after } from "next/server"
import { randomBytes } from "crypto"
import { type Stage, STAGE_MAP } from "@/lib/constants"
import { inferBodyType } from "@/lib/vehicle"
import { resolveVehicleImage } from "@/lib/vehicle-image"
import { sanitizeMileage } from "@/lib/utils"
import { appBaseUrl } from "@/lib/account-links"
import { requirePermission, logAction, type SessionContext } from "@/lib/rbac/context"
import type { Permission } from "@/lib/rbac/roles"

/**
 * Resolve and persist a vehicle's CarsXE reference image OUT OF BAND.
 * Runs via `after()` so the slow external lookup never blocks (or times out)
 * the save request — this is the fix for the "Save & Continue" #441 timeouts.
 * Uses the service client because request cookies may be gone post-response.
 * Never overwrites a custom (manually uploaded) photo.
 */
async function backfillVehicleImage(vehicleId: string) {
  try {
    const svc = createServiceClient()
    const { data: v } = await svc
      .from("vehicles")
      .select("make, model, year, color, variant, reference_image_url, image_source")
      .eq("id", vehicleId)
      .maybeSingle()
    if (!v) return
    if (v.image_source === "custom") return
    if (v.reference_image_url && v.image_source === "ai-studio") return
    const image = await resolveVehicleImage({
      make: v.make,
      model: v.model,
      year: v.year,
      color: v.color,
      trim: v.variant,
    })
    if (!image) return
    const stamp = new Date().toISOString()
    await svc
      .from("vehicles")
      .update({ reference_image_url: image.url, image_source: image.source, image_resolved_at: stamp })
      .eq("id", vehicleId)
    await svc
      .from("jobs")
      .update({ vehicle_reference_image_url: image.url, vehicle_image_source: image.source })
      .eq("vehicle_id", vehicleId)
  } catch (e) {
    console.log("[v0] backfillVehicleImage failed:", (e as Error).message)
  }
}

async function requireUser() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect("/auth/login")
  return { supabase, user }
}

async function guard(perm: Permission): Promise<{ supabase: Awaited<ReturnType<typeof createClient>>; ctx: SessionContext; user: { id: string } }> {
  const ctx = await requirePermission(perm)
  const supabase = await createClient()
  return { supabase, ctx, user: { id: ctx.userId } }
}

function genJobNumber() {
  const d = new Date()
  const y = String(d.getFullYear()).slice(2)
  const rand = Math.floor(1000 + Math.random() * 9000)
  return `SW-${y}${String(d.getMonth() + 1).padStart(2, "0")}-${rand}`
}

/** Only same-site relative paths are allowed as post-save destinations. */
function safeRedirect(fd: FormData): string {
  const v = String(fd.get("redirect_to") || "")
  return v.startsWith("/") && !v.startsWith("//") && !v.startsWith("/\\") ? v : ""
}

function s(fd: FormData, key: string): string | null {
  const v = String(fd.get(key) || "").trim()
  return v || null
}

// Normalize a value for identity comparison (case/space/punctuation-insensitive).
function norm(v: string | null | undefined): string {
  return (v || "").toLowerCase().replace(/[^a-z0-9]/g, "")
}

/* ---------------- Customer lookups (dedupe) ---------------- */

// Live search for the intake wizard: match on name, mobile, company.
export async function searchCustomers(query: string) {
  const { supabase } = await guard("customers.view")
  const q = String(query ?? "").replace(/[,()*%\\"]/g, "").trim().slice(0, 80)
  if (q.length < 2) return []
  const { data } = await supabase
    .from("customers")
    .select("id, full_name, mobile, alt_mobile, company_name, email, status")
    .or(
      `full_name.ilike.%${q}%,mobile.ilike.%${q}%,alt_mobile.ilike.%${q}%,company_name.ilike.%${q}%`,
    )
    .order("full_name")
    .limit(8)
  return data ?? []
}

// Exact mobile match — used to warn about duplicates before creating.
export async function findCustomerByMobile(mobile: string) {
  const { supabase } = await guard("customers.view")
  return findByMobileKey(supabase, mobile)
}

// Matches on the last 9 digits so "+971 50…", "050…" and "97150…" are the same customer.
function mobileKey(mobile: string | null | undefined) {
  const digits = (mobile ?? "").replace(/\D/g, "")
  return digits.length >= 9 ? digits.slice(-9) : null
}

async function findByMobileKey(
  supabase: Awaited<ReturnType<typeof requireUser>>["supabase"],
  mobile: string | null | undefined,
) {
  const key = mobileKey(mobile)
  if (!key) return null
  const { data } = await supabase
    .from("customers")
    .select("id, full_name, mobile")
    .ilike("mobile", `%${key.slice(-4)}`)
    .limit(50)
  return (data ?? []).find((c) => mobileKey(c.mobile) === key) ?? null
}

/* ---------------- Customer CRUD ---------------- */

const CUSTOMER_FIELDS = [
  "full_name",
  "mobile",
  "alt_mobile",
  "whatsapp",
  "email",
  "customer_type",
  "company_name",
  "trn",
  "trade_license",
  "address",
  "notes",
] as const

export async function createCustomer(fd: FormData) {
  const { supabase, user } = await guard("customers.create")
  const payload: Record<string, unknown> = { created_by: user.id }
  for (const f of CUSTOMER_FIELDS) payload[f] = s(fd, f)
  payload.full_name = s(fd, "full_name") || "Unnamed Customer"
  const redirectTo = safeRedirect(fd)

  // One profile per mobile number: open the existing customer instead of creating a duplicate.
  const existing = await findByMobileKey(supabase, payload.mobile as string | null)
  if (existing) {
    if (redirectTo) redirect(redirectTo)
    redirect(`/customers/${existing.id}`)
  }

  const { data, error } = await supabase.from("customers").insert(payload).select("id").single()
  if (error) {
    // Double-tap race: the unique mobile index rejected the second insert.
    if (error.code === "23505") {
      const dup = await findByMobileKey(supabase, payload.mobile as string | null)
      if (dup) redirect(redirectTo || `/customers/${dup.id}`)
    }
    throw new Error(error.message)
  }
  await logCurrent("customer.create", "customer", data.id, { name: payload.full_name })
  revalidatePath("/customers")
  if (redirectTo) redirect(redirectTo)
  redirect(`/customers/${data.id}`)
}

export async function updateCustomer(id: string, fd: FormData) {
  const { supabase } = await guard("customers.edit")
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() }
  for (const f of CUSTOMER_FIELDS) if (fd.has(f)) patch[f] = s(fd, f)
  if (fd.has("status")) patch.status = String(fd.get("status") || "active")
  const { error } = await supabase.from("customers").update(patch).eq("id", id)
  if (error) throw new Error(error.message)
  // Corrected name/mobile flow through to this customer's active job cards.
  if (fd.has("full_name") || fd.has("mobile")) {
    const jobPatch: Record<string, unknown> = { updated_at: new Date().toISOString() }
    if (fd.has("full_name")) jobPatch.customer_name = s(fd, "full_name") || "Unnamed Customer"
    if (fd.has("mobile")) jobPatch.customer_mobile = s(fd, "mobile")
    await supabase.from("jobs").update(jobPatch).eq("customer_id", id)
  }
  await logCurrent("customer.update", "customer", id)
  revalidatePath(`/customers/${id}`)
  revalidatePath("/customers")
  revalidatePath("/jobs")
  revalidatePath("/flow")
  const redirectTo = safeRedirect(fd)
  if (redirectTo.startsWith("/")) redirect(redirectTo)
}

// Inline create used by the intake wizard — returns the row instead of redirecting.
export async function createCustomerInline(input: {
  full_name: string
  mobile?: string | null
  alt_mobile?: string | null
  whatsapp?: string | null
  email?: string | null
  company_name?: string | null
  trn?: string | null
  address?: string | null
}) {
  const { supabase, user } = await guard("customers.create")
  const { data, error } = await supabase
    .from("customers")
    .insert({
      full_name: input.full_name.trim() || "Unnamed Customer",
      mobile: input.mobile?.trim() || null,
      alt_mobile: input.alt_mobile?.trim() || null,
      whatsapp: input.whatsapp?.trim() || null,
      email: input.email?.trim() || null,
      company_name: input.company_name?.trim() || null,
      trn: input.trn?.trim() || null,
      address: input.address?.trim() || null,
      created_by: user.id,
    })
    .select("id, full_name, mobile, email, company_name")
    .single()
  if (error) throw new Error(error.message)
  await logCurrent("customer.create", "customer", null, { name: input.full_name })
  revalidatePath("/customers")
  return data
}

/* ---------------- Vehicle lookups (dedupe) ---------------- */

export async function findVehicleByVinOrPlate(input: {
  vin?: string | null
  plate_emirate?: string | null
  plate_code?: string | null
  plate_number?: string | null
}) {
  const { supabase } = await guard("customers.view")
  const vin = (input.vin || "").trim()
  if (vin) {
    const { data } = await supabase
      .from("vehicles")
      .select("id, make, model, year, plate_number, vin, customer_id")
      .ilike("vin", vin)
      .limit(1)
      .maybeSingle()
    if (data) return data
  }
  const plate = (input.plate_number || "").trim()
  if (plate) {
    const { data } = await supabase
      .from("vehicles")
      .select("id, make, model, year, plate_number, vin, customer_id")
      .ilike("plate_number", plate)
      .ilike("plate_code", (input.plate_code || "").trim() || "%")
      .limit(1)
      .maybeSingle()
    if (data) return data
  }
  return null
}

/* ---------------- Vehicle CRUD ---------------- */

const VEHICLE_TEXT = [
  "make",
  "model",
  "variant",
  "color",
  "plate_emirate",
  "plate_code",
  "plate_number",
  "vin",
  "engine_number",
  "body_type",
  "notes",
] as const

function vehiclePayloadFromForm(fd: FormData) {
  const payload: Record<string, unknown> = {}
  for (const f of VEHICLE_TEXT) payload[f] = s(fd, f)
  payload.year = fd.get("year") ? Number(fd.get("year")) : null
  payload.mileage = sanitizeMileage(fd.get("mileage"))
  if (!payload.body_type) payload.body_type = inferBodyType(payload.make as string, payload.model as string)
  return payload
}

export async function createVehicle(fd: FormData) {
  const { supabase, user } = await guard("vehicles.create")
  const payload = vehiclePayloadFromForm(fd)
  payload.created_by = user.id
  payload.customer_id = s(fd, "customer_id")

  // Save the master record FIRST; the CarsXE image resolves in the background
  // so a slow external lookup can never block or fail the save.
  const { data, error } = await supabase.from("vehicles").insert(payload).select("id").single()
  if (error) throw new Error(error.message)
  after(() => backfillVehicleImage(data.id))
  await logCurrent("vehicle.create", "vehicle", data.id)
  revalidatePath("/customers")
  const redirectTo = safeRedirect(fd)
  if (redirectTo) redirect(redirectTo)
  redirect(`/vehicles/${data.id}`)
}

export type VehicleRow = {
  id: string
  make: string | null
  model: string | null
  variant: string | null
  year: number | null
  color: string | null
  plate_emirate: string | null
  plate_code: string | null
  plate_number: string | null
  vin: string | null
  reference_image_url: string | null
}
export type VehicleSaveResult = { ok: true; vehicle: VehicleRow } | { ok: false; error: string }

// Inline create used by the intake wizard. Returns an { ok, error } result
// (never throws) so a failure shows a real message instead of the redacted
// "Minified React error #441". The CarsXE image resolves in the background
// AFTER the row is saved, so the save is instant and reliable.
export async function createVehicleInline(input: {
  customer_id: string
  make?: string | null
  model?: string | null
  variant?: string | null
  year?: number | null
  color?: string | null
  body_type?: string | null
  plate_emirate?: string | null
  plate_code?: string | null
  plate_number?: string | null
  vin?: string | null
  mileage?: number | null
}): Promise<VehicleSaveResult> {
  try {
    const { supabase, user } = await guard("vehicles.create")
    if (!input.customer_id) return { ok: false, error: "A customer is required before adding a vehicle." }
    if (!input.make?.trim() && !input.model?.trim() && !input.plate_number?.trim() && !input.vin?.trim()) {
      return { ok: false, error: "Enter at least a make, model, plate, or VIN to save the vehicle." }
    }
    const { data, error } = await supabase
      .from("vehicles")
      .insert({
        customer_id: input.customer_id,
        make: input.make?.trim() || null,
        model: input.model?.trim() || null,
        variant: input.variant?.trim() || null,
        year: input.year || null,
        color: input.color?.trim() || null,
        body_type: input.body_type?.trim() || inferBodyType(input.make ?? null, input.model ?? null),
        plate_emirate: input.plate_emirate?.trim() || null,
        plate_code: input.plate_code?.trim() || null,
        plate_number: input.plate_number?.trim() || null,
        vin: input.vin?.trim() || null,
        mileage: sanitizeMileage(input.mileage),
        created_by: user.id,
      })
      .select(
        "id, make, model, variant, year, color, plate_emirate, plate_code, plate_number, vin, reference_image_url",
      )
      .single()
    if (error) return { ok: false, error: error.message }
    after(() => backfillVehicleImage(data.id))
    await logCurrent("vehicle.create", "vehicle", null, { make: input.make ?? null, model: input.model ?? null })
    revalidatePath(`/customers/${input.customer_id}`)
    return { ok: true, vehicle: data as VehicleRow }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not save the vehicle. Please try again." }
  }
}

// List all vehicles owned by a customer (for the wizard's vehicle step).
export async function getCustomerVehicles(customerId: string) {
  const { supabase } = await guard("customers.view")
  const { data } = await supabase
    .from("vehicles")
    .select("id, make, model, variant, year, color, plate_emirate, plate_code, plate_number, vin, reference_image_url")
    .eq("customer_id", customerId)
    .order("created_at", { ascending: false })
  return data ?? []
}

// Propagate corrected vehicle identity onto every ACTIVE job card linked to this
// vehicle so Job Card, Car Flow, and Search reflect the correction immediately.
// Visit-specific mileage is intentionally left untouched. Finalized invoices keep
// their own issued snapshot (invoices.vehicle_desc/plate) and are not rewritten.
async function syncVehicleToJobs(
  supabase: Awaited<ReturnType<typeof requireUser>>["supabase"],
  vehicleId: string,
  v: Record<string, any>,
) {
  const jobPatch = {
    vehicle_make: v.make ?? null,
    vehicle_model: v.model ?? null,
    vehicle_year: v.year ?? null,
    variant: v.variant ?? null,
    color: v.color ?? null,
    plate_emirate: v.plate_emirate ?? null,
    plate_code: v.plate_code ?? null,
    plate_number: v.plate_number ?? null,
    vin: v.vin ?? null,
    body_type: v.body_type ?? null,
    vehicle_reference_image_url: v.reference_image_url ?? null,
    vehicle_image_source: v.image_source ?? null,
    updated_at: new Date().toISOString(),
  }
  await supabase.from("jobs").update(jobPatch).eq("vehicle_id", vehicleId)
}

export async function updateVehicle(id: string, fd: FormData) {
  const { supabase } = await guard("vehicles.edit")

  // Read the current identity so we can detect a make/model/variant/year/color change.
  const { data: before } = await supabase
    .from("vehicles")
    .select("make, model, variant, year, color, image_source")
    .eq("id", id)
    .single()

  const patch = vehiclePayloadFromForm(fd)
  patch.updated_at = new Date().toISOString()

  const identityChanged =
    !!before &&
    (norm(before.make) !== norm(patch.make as string) ||
      norm(before.model) !== norm(patch.model as string) ||
      norm(before.variant) !== norm(patch.variant as string) ||
      String(before.year ?? "") !== String(patch.year ?? "") ||
      norm(before.color) !== norm(patch.color as string))

  // Custom (manually uploaded) reference photos are never auto-overwritten.
  const isCustom = before?.image_source === "custom"

  if (identityChanged && !isCustom) {
    // The vehicle identity changed, so the cached image is now wrong. Clear it
    // and regenerate the correct studio image in the background (see after()
    // below) rather than blocking the save on a ~30-60s render.
    patch.reference_image_url = null
    patch.image_source = null
    patch.image_resolved_at = null
  }

  const { data: updated, error } = await supabase
    .from("vehicles")
    .update(patch)
    .eq("id", id)
    .select(
      "make, model, year, variant, color, plate_emirate, plate_code, plate_number, vin, body_type, reference_image_url, image_source",
    )
    .single()
  if (error) throw new Error(error.message)
  await syncVehicleToJobs(supabase, id, updated)
  // Regenerate the correct studio image in the background after an identity change.
  if (identityChanged && !isCustom) after(() => backfillVehicleImage(id))
  await logCurrent("vehicle.update", "vehicle", id)
  revalidatePath(`/vehicles/${id}`)
  revalidatePath("/jobs")
  revalidatePath("/flow")
  revalidatePath("/crm")
  return { identityChanged: identityChanged && !isCustom }
}

// Re-resolve the cached reference image for a master vehicle (manual refresh).
// `force` overrides a custom image (used when the user explicitly clicks refresh).
export async function refreshVehicleMasterImage(id: string, opts?: { force?: boolean }) {
  const { supabase } = await guard("vehicles.edit")
  const { data: v, error: readErr } = await supabase
    .from("vehicles")
    .select("make, model, year, color, variant, image_source")
    .eq("id", id)
    .single()
  if (readErr) throw new Error(readErr.message)

  // Never silently discard a custom photo unless the caller forces it.
  if (v.image_source === "custom" && !opts?.force) return { found: true, custom: true }

  const image = await resolveVehicleImage({
    make: v.make,
    model: v.model,
    year: v.year,
    color: v.color,
    trim: v.variant,
  })

  // On a miss, keep whatever image already exists rather than wiping to null.
  if (!image) {
    revalidatePath(`/vehicles/${id}`)
    return { found: false }
  }

  const stamp = new Date().toISOString()
  const { error } = await supabase
    .from("vehicles")
    .update({
      reference_image_url: image.url,
      image_source: image.source,
      image_resolved_at: stamp,
      updated_at: stamp,
    })
    .eq("id", id)
  if (error) throw new Error(error.message)
  await supabase
    .from("jobs")
    .update({
      vehicle_reference_image_url: image.url,
      vehicle_image_source: image.source,
      updated_at: stamp,
    })
    .eq("vehicle_id", id)
  revalidatePath(`/vehicles/${id}`)
  revalidatePath("/jobs")
  revalidatePath("/flow")
  return { found: true }
}

// Save a manually-uploaded custom reference photo (owner/admin override).
// Marked source="custom" so auto-refresh never overwrites it.
export async function setCustomVehicleImage(id: string, url: string) {
  const { supabase } = await guard("vehicles.edit")
  const clean = (url || "").trim()
  if (!/^https?:\/\//.test(clean)) throw new Error("A valid image URL is required.")
  const stamp = new Date().toISOString()
  const { error } = await supabase
    .from("vehicles")
    .update({
      reference_image_url: clean,
      image_source: "custom",
      image_resolved_at: stamp,
      updated_at: stamp,
    })
    .eq("id", id)
  if (error) throw new Error(error.message)
  await supabase
    .from("jobs")
    .update({ vehicle_reference_image_url: clean, vehicle_image_source: "custom", updated_at: stamp })
    .eq("vehicle_id", id)
  await logCurrent("vehicle.image_set", "vehicle", id)
  revalidatePath(`/vehicles/${id}`)
  revalidatePath("/jobs")
  revalidatePath("/flow")
  return { ok: true }
}

// Bulk re-resolve reference photos across ALL master vehicles. Skips vehicles
// that already have a valid non-custom image (no wasted CarsXE calls) unless
// `onlyMissing` is false. Custom images are always preserved.
export async function refreshAllMasterVehicleImages(opts?: { onlyMissing?: boolean }) {
  const { supabase } = await guard("vehicles.edit")
  const onlyMissing = opts?.onlyMissing ?? true
  const { data: vehicles, error: readErr } = await supabase
    .from("vehicles")
    .select("id, make, model, year, color, variant, reference_image_url, image_source")
  if (readErr) throw new Error(readErr.message)

  let skipped = 0
  const toResolve = (vehicles ?? []).filter((v) => {
    if (v.image_source === "custom") {
      skipped++
      return false
    }
    // Skip vehicles that already have a resolved image when only filling gaps.
    if (onlyMissing && v.reference_image_url && v.image_source === "ai-studio") {
      skipped++
      return false
    }
    return true
  })
  const scanned = toResolve.length

  // Generate in parallel — each studio render takes ~30-60s, so a serial loop
  // over the whole fleet would exceed the function time limit.
  const results = await Promise.all(
    toResolve.map(async (v) => {
      const image = await resolveVehicleImage({
        make: v.make,
        model: v.model,
        year: v.year,
        color: v.color,
        trim: v.variant,
      })
      if (!image) return false
      const stamp = new Date().toISOString()
      const { error } = await supabase
        .from("vehicles")
        .update({ reference_image_url: image.url, image_source: image.source, image_resolved_at: stamp })
        .eq("id", v.id)
      if (error) return false
      await supabase
        .from("jobs")
        .update({ vehicle_reference_image_url: image.url, vehicle_image_source: image.source })
        .eq("vehicle_id", v.id)
      return true
    }),
  )
  const updated = results.filter(Boolean).length
  revalidatePath("/crm")
  revalidatePath("/flow")
  revalidatePath("/vehicles")
  return { total: (vehicles ?? []).length, scanned, updated, skipped }
}

// Transfer a vehicle to another owner (used when a car is sold).
export async function transferVehicleOwner(vehicleId: string, newCustomerId: string) {
  const { supabase, ctx } = await guard("vehicles.transfer")
  const { error } = await supabase
    .from("vehicles")
    .update({ customer_id: newCustomerId, updated_at: new Date().toISOString() })
    .eq("id", vehicleId)
  if (error) throw new Error(error.message)
  await logAction(ctx, "vehicle.transfer", "vehicle", vehicleId, { new_customer_id: newCustomerId })
  revalidatePath(`/vehicles/${vehicleId}`)
  revalidatePath("/customers")
}

// Owner-only: remove a sold vehicle from a customer's profile. A vehicle with
// job history is unlinked (customer_id = null) so job cards, invoices and the
// audit trail stay intact; a vehicle with no jobs is deleted outright.
export async function removeVehicleFromCustomer(
  vehicleId: string,
  customerId: string,
): Promise<{ ok: true; mode: "deleted" | "unlinked" } | { ok: false; error: string }> {
  const { ctx } = await guard("vehicles.view")
  if (ctx.role !== "owner") return { ok: false, error: "Only the owner account can remove vehicles." }

  const svc = createServiceClient()
  const { data: vehicle } = await svc
    .from("vehicles")
    .select("id, customer_id, make, model, plate_number")
    .eq("id", vehicleId)
    .maybeSingle()
  if (!vehicle || vehicle.customer_id !== customerId) {
    return { ok: false, error: "Vehicle not found on this customer." }
  }

  const { count } = await svc.from("jobs").select("id", { count: "exact", head: true }).eq("vehicle_id", vehicleId)
  const hasJobs = (count ?? 0) > 0

  const { error } = hasJobs
    ? await svc
        .from("vehicles")
        .update({ customer_id: null, updated_at: new Date().toISOString() })
        .eq("id", vehicleId)
    : await svc.from("vehicles").delete().eq("id", vehicleId)
  if (error) return { ok: false, error: error.message }

  const mode = hasJobs ? "unlinked" : "deleted"
  await logAction(ctx, "vehicle.remove_from_customer", "vehicle", vehicleId, {
    customer_id: customerId,
    mode,
    vehicle: [vehicle.make, vehicle.model, vehicle.plate_number].filter(Boolean).join(" "),
  })
  revalidatePath(`/customers/${customerId}`)
  revalidatePath("/vehicles")
  return { ok: true, mode }
}

/* ---------------- Job creation from master records ---------------- */

export type JobCreateResult =
  | {
      ok: true
      jobId: string
      jobNumber: string
      customerName: string
      customerMobile: string | null
      vehicleLabel: string
      plate: string | null
      trackingPath: string | null
      portalPath: string
      access: import("@/lib/actions-customer-portal").CustomerAccessResult
    }
  | { ok: false; error: string }
  // The vehicle already has an open (non-delivered) job. A vehicle may only have
  // one active job at a time (enforced by the jobs_one_active_per_vehicle DB
  // index), so the wizard shows an "already has an active job" prompt with
  // Open Existing / Cancel instead of creating a duplicate.
  | {
      ok: false
      duplicate: true
      existing: {
        jobId: string
        jobNumber: string
        stage: Stage
        stageLabel: string
        createdAt: string
        advisorName: string | null
      }
    }

// Resolve an advisor's display name for the duplicate-job prompt.
async function advisorNameFor(supabase: any, advisorId: string | null): Promise<string | null> {
  if (!advisorId) return null
  const { data } = await supabase.from("profiles").select("full_name").eq("id", advisorId).maybeSingle()
  return data?.full_name ?? null
}

// The intake wizard resolves (or creates) a customer + vehicle first, then calls
// this with their ids. We snapshot the vehicle/customer fields onto the job so the
// job card remains an accurate point-in-time document even if the master changes.
// Returns an { ok, error } result (never throws) so the wizard can show a real
// success popup with honest customer-access status instead of redirecting blind.
export async function createJobFromMaster(fd: FormData): Promise<JobCreateResult> {
  try {
    const { supabase, user, ctx } = await guard("jobs.create")

    const customerId = s(fd, "customer_id")
    const vehicleId = s(fd, "vehicle_id")
    if (!customerId || !vehicleId) return { ok: false, error: "A customer and vehicle are required." }

    const [{ data: customer }, { data: vehicle }] = await Promise.all([
      supabase.from("customers").select("*").eq("id", customerId).single(),
      supabase.from("vehicles").select("*").eq("id", vehicleId).single(),
    ])
    if (!customer || !vehicle) return { ok: false, error: "Customer or vehicle not found." }

    // Duplicate guard: a vehicle may only have one open (non-delivered) job at a
    // time. This stops double-submits (the exact cause of the two Audi Q7 rows
    // created 5s apart) and any accidental re-creation while a job is in flight.
    // The DB index jobs_one_active_per_vehicle enforces the same rule as a hard
    // backstop against concurrent races.
    {
      const { data: existing } = await supabase
        .from("jobs")
        .select("id, job_number, stage, created_at, advisor_id")
        .eq("vehicle_id", vehicleId)
        .neq("stage", "delivered")
        .is("deleted_at", null)
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle()
      if (existing) {
        return {
          ok: false,
          duplicate: true,
          existing: {
            jobId: existing.id,
            jobNumber: existing.job_number,
            stage: existing.stage as Stage,
            stageLabel: STAGE_MAP[existing.stage as Stage]?.label ?? existing.stage,
            createdAt: existing.created_at,
            advisorName: await advisorNameFor(supabase, existing.advisor_id),
          },
        }
      }
    }

    // Mileage the advisor entered in the wizard (validated); null if none/invalid.
    const freshMileage = fd.get("mileage") !== null ? sanitizeMileage(fd.get("mileage")) : null

    // Snapshot whatever image the vehicle already has. If none yet, it resolves
    // in the background and backfills every linked job (never blocks creation).
    const payload = {
      job_number: genJobNumber(),
      customer_id: customerId,
      vehicle_id: vehicleId,
      // Snapshot (denormalized) fields — keep the job card self-contained.
      customer_name: customer.full_name,
      customer_mobile: customer.mobile ?? "",
      vehicle_make: vehicle.make,
      vehicle_model: vehicle.model,
      variant: vehicle.variant,
      color: vehicle.color,
      body_type: vehicle.body_type || inferBodyType(vehicle.make, vehicle.model),
      vehicle_year: vehicle.year,
      vehicle_reference_image_url: vehicle.reference_image_url,
      vehicle_image_source: vehicle.image_source,
      vehicle_image_resolved_at: vehicle.image_resolved_at,
      plate_emirate: vehicle.plate_emirate,
      plate_code: vehicle.plate_code,
      plate_number: vehicle.plate_number,
      vin: vehicle.vin,
      mileage: freshMileage ?? sanitizeMileage(vehicle.mileage),
      complaint: s(fd, "complaint"),
      job_type: s(fd, "job_type") === "inspection_only" ? "inspection_only" : "repair",
      // A service advisor opening a job card owns it automatically.
      advisor_id: ctx.role === "service_advisor" ? ctx.userId : s(fd, "advisor_id"),
      technician_id: s(fd, "technician_id"),
      notes: s(fd, "notes"),
      stage: "check_in" as Stage,
      created_by: user.id,
    }

    const { data: job, error } = await supabase.from("jobs").insert(payload).select("id").single()
    if (error) {
      // 23505 = the jobs_one_active_per_vehicle partial unique index fired,
      // meaning a concurrent request already opened an active job for this
      // vehicle between our check above and this insert. Degrade gracefully to
      // the same "already has an active job" prompt instead of a hard error.
      if (error.code === "23505") {
        const { data: existing } = await supabase
          .from("jobs")
          .select("id, job_number, stage, created_at, advisor_id")
          .eq("vehicle_id", vehicleId)
          .neq("stage", "delivered")
          .is("deleted_at", null)
          .order("created_at", { ascending: true })
          .limit(1)
          .maybeSingle()
        if (existing) {
          return {
            ok: false,
            duplicate: true,
            existing: {
              jobId: existing.id,
              jobNumber: existing.job_number,
              stage: existing.stage as Stage,
              stageLabel: STAGE_MAP[existing.stage as Stage]?.label ?? existing.stage,
              createdAt: existing.created_at,
              advisorName: await advisorNameFor(supabase, existing.advisor_id),
            },
          }
        }
      }
      return { ok: false, error: error.message }
    }

    // The job row now EXISTS. Everything below is a best-effort side effect
    // (image backfill, mileage sync, photos, audit log, tracking token,
    // portal/email provisioning, cache revalidation). None of these may turn a
    // successfully created job into a reported failure — if one throws and we
    // fall to the outer catch, the UI shows "something went wrong" for a job
    // that WAS created, and the retry then trips the duplicate guard. That is
    // the exact "I deleted the car and can't add it again" loop. So we run the
    // whole tail inside its own try/catch and always return ok:true with the
    // new job id; a partial side-effect failure just degrades gracefully.
    const vehicleLabel = [vehicle.year, vehicle.make, vehicle.model].filter(Boolean).join(" ") || "Vehicle"
    const plate = [vehicle.plate_emirate, vehicle.plate_code, vehicle.plate_number].filter(Boolean).join(" ") || null
    let trackingPath: string | null = null
    let access: import("@/lib/actions-customer-portal").CustomerAccessResult = {
      portalStatus: "failed",
      emailStatus: "skipped",
      passwordStatus: "pending",
      setPasswordLink: null,
      hasEmail: false,
    }

    try {
      if (!vehicle.reference_image_url) after(() => backfillVehicleImage(vehicleId))

      // If the wizard collected a fresher (valid) mileage, update the master vehicle too.
      if (freshMileage !== null) {
        await supabase
          .from("vehicles")
          .update({ mileage: freshMileage, updated_at: new Date().toISOString() })
          .eq("id", vehicleId)
      }

      const photoUrls = String(fd.get("photo_urls") || "").split(",").filter(Boolean)
      const damageUrls = String(fd.get("damage_urls") || "").split(",").filter(Boolean)
      const rows = [
        ...photoUrls.map((url) => ({ job_id: job.id, url, kind: "vehicle" })),
        ...damageUrls.map((url) => ({ job_id: job.id, url, kind: "damage" })),
      ]
      if (rows.length) await supabase.from("vehicle_photos").insert(rows)

      await logAction(ctx, "job.create", "job", job.id, {
        job_number: payload.job_number,
        vehicle_id: vehicleId,
      })

      // Issue a secure, opaque tracking token (no raw DB ids exposed).
      try {
        const svc = createServiceClient()
        // Reuse a live token if one already exists for this customer.
        const { data: live } = await svc
          .from("customer_portal_tokens")
          .select("token, expires_at, revoked")
          .eq("customer_id", customerId)
          .eq("revoked", false)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle()
        let token = live && !live.revoked && new Date(live.expires_at).getTime() > Date.now() ? live.token : null
        if (!token) {
          token = randomBytes(24).toString("base64url")
          await svc.from("customer_portal_tokens").insert({
            customer_id: customerId,
            token,
            expires_at: new Date(Date.now() + 90 * 86400_000).toISOString(),
            created_by: user.id,
          })
        }
        trackingPath = `/track/${token}`
      } catch (e) {
        console.log("[v0] tracking token issue failed:", (e as Error).message)
      }

      // Provision (or reuse) the customer portal account and send the check-in email.
      const base = appBaseUrl()
      const { ensureCustomerPortalForJob } = await import("@/lib/actions-customer-portal")
      access = await ensureCustomerPortalForJob({
        customerId,
        jobId: job.id,
        jobNumber: payload.job_number,
        vehicleLabel,
        plate,
        trackingUrl: trackingPath ? `${base}${trackingPath}` : `${base}/portal`,
        portalUrl: `${base}/portal`,
      })

      revalidatePath("/crm")
      revalidatePath(`/customers/${customerId}`)
      revalidatePath(`/vehicles/${vehicleId}`)
      revalidatePath("/jobs")
      revalidatePath("/flow")
    } catch (e) {
      // Job was created; a side-effect failed. Log and still report success.
      console.log("[v0] createJobFromMaster post-insert side-effect failed:", (e as Error).message)
    }

    return {
      ok: true,
      jobId: job.id,
      jobNumber: payload.job_number,
      customerName: customer.full_name,
      customerMobile: customer.mobile ?? null,
      vehicleLabel,
      plate,
      trackingPath,
      portalPath: "/portal",
      access,
    }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not create the job card." }
  }
}
