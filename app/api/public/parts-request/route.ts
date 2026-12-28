import { put, del } from "@vercel/blob"
import { createServiceClient } from "@/lib/supabase/server"
import { validatePhone, validateVehicleYear } from "@/lib/website/intake-validate"
import { preflight, jsonWithCors } from "@/lib/public-cors"
import { notifyByPermission } from "@/lib/actions-notifications"
import { getPublishedDocumentStrict } from "@/lib/website/store"
import { intakeIsDryRun, normalizePhone } from "@/lib/website/intake-guard"
import { publicPath } from "@/lib/website/intake-attribution"
import { matchExistingCustomer } from "@/lib/website/customer-match"
import { sendRequestStageEmail } from "@/lib/website/request-emails"
import {
  MAX_PARTS_REQUEST_BYTES,
  MAX_PHOTOS,
  MAX_PHOTO_BYTES,
  newTrackingCode,
  parsePartItems,
  parseQuality,
  sniffImage,
  validateEmail,
  validatePartNumber,
  validateVin,
  type PhotoType,
} from "@/lib/website/parts-request"
import { findPartsBrand } from "@/lib/website/parts-brands"

export const runtime = "nodejs"

export function OPTIONS(request: Request) {
  return preflight(request)
}

type Outcome = "received" | "duplicate" | "dry_run" | "invalid" | "rejected" | "rate_limited" | "unavailable" | "error"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const MIN_FILL_MS = 2500

function str(v: FormDataEntryValue | null, max: number): string {
  // eslint-disable-next-line no-control-regex
  return typeof v === "string" ? v.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, " ").trim().slice(0, max) : ""
}

function reply(request: Request, outcome: Outcome, status: number, extra: Record<string, unknown> = {}) {
  const ok = outcome === "received" || outcome === "duplicate" || outcome === "dry_run"
  return jsonWithCors(request, { ok, outcome, ...extra }, status)
}

async function findBySubmission(submissionId: string): Promise<{ id: string; code: string | null } | null> {
  const { data } = await createServiceClient()
    .from("leads")
    .select("id, metadata")
    .eq("metadata->>submission_id", submissionId)
    .maybeSingle()
  return data ? { id: data.id, code: (data.metadata as { tracking_code?: string } | null)?.tracking_code ?? null } : null
}

/**
 * Public spare-parts request with up to five photos. Photos are verified by
 * their bytes, stored as PRIVATE blobs, and only readable by CRM staff with
 * `leads.manage` via /api/lead-photo. The lead goes through `submit_lead`.
 */
export async function POST(request: Request) {
  const uploaded: string[] = []
  try {
    const declared = Number(request.headers.get("content-length") ?? 0)
    if (declared > MAX_PARTS_REQUEST_BYTES) return reply(request, "rejected", 413, { fields: { photos: "too_large" } })
    if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("multipart/form-data")) {
      return reply(request, "rejected", 415)
    }

    let form: FormData
    try {
      form = await request.formData()
    } catch {
      return reply(request, "rejected", 400)
    }

    if (str(form.get("website"), 200)) return reply(request, "rejected", 400)
    const startedAt = Number(str(form.get("startedAt"), 20))
    if (!Number.isFinite(startedAt) || Date.now() - startedAt < MIN_FILL_MS) {
      return reply(request, "invalid", 400, { fields: { form: "too_fast" } })
    }
    const submissionId = str(form.get("submissionId"), 40)
    if (!UUID.test(submissionId)) return reply(request, "invalid", 400, { fields: { form: "bad_submission" } })

    const errors: Record<string, string> = {}
    const name = str(form.get("name"), 80)
    if (name.length < 2) errors.name = "required"
    const rawPhone = form.get("phone")
    const phoneCheck = validatePhone(typeof rawPhone === "string" ? rawPhone : "", { required: true })
    if (!phoneCheck.ok) errors.phone = phoneCheck.error
    const phone = phoneCheck.ok ? phoneCheck.value ?? "" : ""
    const phoneDigits = phoneCheck.ok ? phoneCheck.digits ?? "" : normalizePhone(typeof rawPhone === "string" ? rawPhone : "")
    const emailCheck = validateEmail(form.get("email"))
    if (!emailCheck.ok) errors.email = "invalid"
    const yearCheck = validateVehicleYear(str(form.get("year"), 10))
    if (!yearCheck.ok) errors.year = yearCheck.error
    const vinCheck = validateVin(form.get("vin"))
    if (!vinCheck.ok) errors.vin = "invalid"
    const pnCheck = validatePartNumber(form.get("partNumber"))
    if (!pnCheck.ok) errors.partNumber = "invalid"
    const itemsCheck = parsePartItems(form.get("items"))
    if (!itemsCheck.ok) errors.items = itemsCheck.error
    const items = itemsCheck.ok ? itemsCheck.items : []
    const model = str(form.get("model"), 60)
    const details = str(form.get("details"), 1000)
    const quality = parseQuality(form.get("quality"))
    const locale = form.get("locale") === "ar" ? "ar" : "en"
    const brandRaw = str(form.get("brand"), 60)

    // Photos: type comes from the bytes, never the browser-declared MIME type or name.
    const files = form.getAll("photos").filter((f): f is File => typeof f === "object" && f !== null && "arrayBuffer" in f && f.size > 0)
    if (files.length > MAX_PHOTOS) errors.photos = "too_many"
    const photos: { bytes: Uint8Array; type: PhotoType }[] = []
    if (!errors.photos) {
      for (const file of files) {
        if (file.size > MAX_PHOTO_BYTES) {
          errors.photos = "too_large"
          break
        }
        const bytes = new Uint8Array(await file.arrayBuffer())
        const type = sniffImage(bytes)
        if (!type) {
          errors.photos = "bad_type"
          break
        }
        photos.push({ bytes, type })
      }
    }

    const vin = vinCheck.ok ? vinCheck.value : null
    const partNumber = (pnCheck.ok ? pnCheck.value : null) ?? items.find((i) => i.partNumber)?.partNumber ?? null
    // A part request must say which part: a listed part, a part number, a description, or photos.
    if (!errors.details && !errors.items && items.length === 0 && !partNumber && details.length < 3 && photos.length === 0) {
      errors.details = "required"
    }

    const dryRun = await intakeIsDryRun()
    if (!dryRun && !Object.keys(errors).length) {
      const existing = await findBySubmission(submissionId)
      if (existing) return reply(request, "duplicate", 200, { id: existing.id, trackingCode: existing.code })
    }

    const doc = await getPublishedDocumentStrict()
    if (!doc) return reply(request, "unavailable", 503)
    if (!doc.forms.enquiry.enabled || !doc.catalog.partsPage.visible) return reply(request, "unavailable", 403)

    const brand = brandRaw ? findPartsBrand(doc.brands, brandRaw) : null
    if (brandRaw && !brand) errors.brand = "unknown"
    if (Object.keys(errors).length) return reply(request, "invalid", 400, { fields: errors })

    // Preview / non-production: fully validated, nothing stored, nothing uploaded.
    if (dryRun) return reply(request, "dry_run", 200, { id: null, trackingCode: null })

    const svc = createServiceClient()
    const since = new Date(Date.now() - 10 * 60 * 1000).toISOString()
    const { count } = await svc
      .from("leads")
      .select("id", { count: "exact", head: true })
      .eq("metadata->>phone_digits", phoneDigits)
      .gte("created_at", since)
    if ((count ?? 0) >= 3) return reply(request, "rate_limited", 429)

    for (let i = 0; i < photos.length; i++) {
      const p = photos[i]
      const pathname = `parts-requests/${submissionId}/${i + 1}.${p.type.ext}`
      await put(pathname, Buffer.from(p.bytes), {
        access: "private",
        contentType: p.type.mime,
        addRandomSuffix: false,
        allowOverwrite: true,
      })
      uploaded.push(pathname)
    }

    const trackingCode = newTrackingCode()
    const matchedCustomerId = await matchExistingCustomer(phone)
    const year = yearCheck.ok ? yearCheck.year : null
    const brandName = brand?.nameEn ?? null

    const metadata = {
      kind: "parts_request",
      submission_id: submissionId,
      tracking_code: trackingCode,
      form_id: "parts",
      page_context: "spare-parts",
      locale,
      phone_digits: phoneDigits,
      brand_slug: brand?.slug ?? null,
      vehicle_model: model || null,
      vehicle_year: year,
      vin,
      part_number: partNumber,
      part_quality: quality,
      items,
      photos: uploaded,
      matched_customer_id: matchedCustomerId,
      submit_path: publicPath(form.get("submitPath")),
    }

    const message = [
      brandName && `Brand: ${brandName}`,
      model && `Model: ${model}`,
      year && `Year: ${year}`,
      vin && `VIN: ${vin}`,
      partNumber && `Part number: ${partNumber}`,
      quality !== "any" && `Quality: ${quality}`,
      items.length > 0 &&
        `Parts (${items.length}):\n` +
          items
            .map(
              (it, i) =>
                `${i + 1}. ${[it.description, it.partNumber && `#${it.partNumber}`, `x${it.quantity}`, it.quality !== "any" && it.quality]
                  .filter(Boolean)
                  .join(" · ")}`,
            )
            .join("\n"),
      details && `Details: ${details}`,
      uploaded.length && `Photos: ${uploaded.length}`,
    ]
      .filter(Boolean)
      .join("\n")

    const { data, error } = await svc.rpc("submit_lead", {
      p_name: name,
      p_phone: phone,
      p_email: emailCheck.ok ? emailCheck.value : null,
      p_message: message || null,
      p_service_interest: ["Spare parts", brandName].filter(Boolean).join(" · "),
      p_source: "website",
      p_metadata: metadata,
    })

    if (error || !data?.ok || !data?.id) {
      if (error?.code === "23505") {
        const raced = await findBySubmission(submissionId)
        if (raced) return reply(request, "duplicate", 200, { id: raced.id, trackingCode: raced.code })
      }
      if (uploaded.length) await del(uploaded).catch(() => {})
      return reply(request, "error", 500)
    }

    await Promise.allSettled([
      notifyByPermission("leads.manage", {
        title: "New spare parts request",
        body: `${name} requested ${items.length > 1 ? `${items.length} parts` : "a part"}${brandName ? ` for ${brandName}` : ""}${uploaded.length ? ` (${uploaded.length} photo${uploaded.length > 1 ? "s" : ""})` : ""}.`,
        type: "info",
        link: "/leads",
      }),
      emailCheck.ok && emailCheck.value
        ? sendRequestStageEmail({ to: emailCheck.value, name, code: trackingCode, stage: "received", lang: locale, kind: "parts_request", leadId: data.id })
        : Promise.resolve(),
    ])

    return reply(request, "received", 200, { id: data.id, trackingCode })
  } catch {
    if (uploaded.length) await del(uploaded).catch(() => {})
    return reply(request, "error", 500)
  }
}
