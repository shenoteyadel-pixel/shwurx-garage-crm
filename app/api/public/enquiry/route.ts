import { createServiceClient } from "@/lib/supabase/server"
import { resolveEnquiryContext } from "@/lib/website/intake-context"
import { needsMoreDetails, validatePhone, validateVehicleYear } from "@/lib/website/intake-validate"
import { preflight, jsonWithCors } from "@/lib/public-cors"
import { notifyByPermission } from "@/lib/actions-notifications"
import { getPublishedDocumentStrict } from "@/lib/website/store"
import { intakeIsDryRun, normalizePhone, readBoundedJson } from "@/lib/website/intake-guard"
import { publicPath, sanitizeTouch } from "@/lib/website/intake-attribution"
import { conversionToken } from "@/lib/website/conversion-token"
import type { WebsiteDocument } from "@/lib/website/types"
import { matchExistingCustomer } from "@/lib/website/customer-match"
import { newTrackingCode } from "@/lib/website/parts-request"

export const runtime = "nodejs"

export function OPTIONS(request: Request) {
  return preflight(request)
}

/**
 * Every response carries an explicit outcome. Only "received" (a new persisted
 * lead) and "duplicate" (the same submission already persisted) include an id,
 * and only "received" may be counted as a conversion or alert staff.
 */
type Outcome = "received" | "duplicate" | "dry_run" | "invalid" | "rejected" | "rate_limited" | "unavailable" | "error"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const SLUG = /^[a-z0-9-]{1,60}$/
const MIN_FILL_MS = 2500

function str(v: unknown, max: number): string {
  // eslint-disable-next-line no-control-regex
  return typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max) : ""
}
const optStr = (v: unknown, max: number) => str(v, max) || null

function reply(request: Request, outcome: Outcome, status: number, extra: Record<string, unknown> = {}) {
  const ok = outcome === "received" || outcome === "duplicate" || outcome === "dry_run"
  // Retries of the same persisted lead get the same id and the same opaque token.
  if ((outcome === "received" || outcome === "duplicate") && typeof extra.id === "string") {
    extra = { ...extra, conversionToken: conversionToken("lead", extra.id) }
  }
  return jsonWithCors(request, { ok, outcome, ...extra }, status)
}

async function findBySubmission(submissionId: string): Promise<string | null> {
  const { data } = await createServiceClient()
    .from("leads")
    .select("id")
    .eq("metadata->>submission_id", submissionId)
    .maybeSingle()
  return data?.id ?? null
}

/**
 * Contextual website enquiry into the existing `submit_lead` CRM pipeline.
 * Brand/service context is re-derived from the PUBLISHED document only.
 */
export async function POST(request: Request) {
  try {
    const body = await readBoundedJson(request)
    if (!body) return reply(request, "rejected", 413)

    // Honeypot: tell the bot nothing useful and never claim a lead exists.
    if (str(body.website, 200)) return reply(request, "rejected", 400)
    const startedAt = Number(body.startedAt)
    if (!Number.isFinite(startedAt) || Date.now() - startedAt < MIN_FILL_MS) {
      return reply(request, "invalid", 400, { fields: { form: "too_fast" } })
    }

    const submissionId = str(body.submissionId, 40)
    if (!UUID.test(submissionId)) return reply(request, "invalid", 400, { fields: { form: "bad_submission" } })

    for (const k of ["name", "phone", "model", "details"] as const) {
      if (body[k] !== undefined && body[k] !== null && typeof body[k] !== "string") {
        return reply(request, "invalid", 400, { fields: { [k]: "invalid" } })
      }
    }

    // Catalogue-independent checks: these must pass before a submission id is trusted.
    const errors: Record<string, string> = {}
    const name = str(body.name, 80)
    // The RAW phone is validated before any slicing so overlong input is rejected, not truncated.
    const phoneCheck = validatePhone(body.phone, { required: true })
    const phone = phoneCheck.ok ? phoneCheck.value ?? "" : ""
    const phoneDigits = phoneCheck.ok ? phoneCheck.digits ?? "" : normalizePhone(typeof body.phone === "string" ? body.phone : "")
    // Validate the RAW year before any normalization so "20160" is rejected, not truncated.
    const yearCheck = validateVehicleYear(body.year)
    const year = yearCheck.ok ? yearCheck.year : null
    if (name.length < 2) errors.name = "required"
    if (!phoneCheck.ok) errors.phone = phoneCheck.error
    if (!yearCheck.ok) errors.year = yearCheck.error

    const dryRun = await intakeIsDryRun()

    // Production retry of an already-persisted submission: answer from the durable
    // record before the catalogue is read, so later owner edits (hidden brand/service,
    // disabled form, unavailable document) cannot turn a received lead into an error.
    // Preview never reads real records.
    if (!dryRun && !Object.keys(errors).length) {
      const existing = await findBySubmission(submissionId)
      if (existing) return reply(request, "duplicate", 200, { id: existing })
    }

    const doc: WebsiteDocument | null = await getPublishedDocumentStrict()
    if (!doc) return reply(request, "unavailable", 503)
    if (!doc.forms.enquiry.enabled) return reply(request, "unavailable", 403)

    const model = str(body.model, 60)
    const details = str(body.details, 1000)
    const locale = body.locale === "ar" ? "ar" : "en"
    const brandRaw = str(body.brand, 60)
    const serviceRaw = str(body.service, 60)

    // Configured form key and page context are separate; the context must be a real published page.
    const ctx = resolveEnquiryContext(doc, body)
    if (!ctx.ok) {
      if (ctx.reason === "disabled") return reply(request, "unavailable", 403)
      errors[ctx.field] = "unknown"
    }
    const formKey = ctx.ok ? ctx.formKey : null
    const pageContext = ctx.ok ? ctx.context.id : null

    const brand = brandRaw ? doc.brands.find((b) => b.slug === brandRaw && b.visible) : undefined
    const service = serviceRaw ? doc.services.find((s) => s.slug === serviceRaw && s.visible) : undefined
    if (brandRaw && !brand) errors.brand = "unknown"
    if (serviceRaw && !service) errors.service = "unknown"
    // A service chosen alongside a brand must be one that brand actually offers.
    if (brand && service && !brand.serviceSlugs.includes(service.slug)) errors.service = "not_for_brand"

    // A known service gives enough context; otherwise ask for a model or details.
    if (needsMoreDetails({ service: service?.slug, model, details })) errors.details = "required"
    if (Object.keys(errors).length) return reply(request, "invalid", 400, { fields: errors })

    if (dryRun) return reply(request, "dry_run", 200, { id: null })

    const svc = createServiceClient()
    const since = new Date(Date.now() - 10 * 60 * 1000).toISOString()
    const { count } = await svc
      .from("leads")
      .select("id", { count: "exact", head: true })
      .eq("metadata->>phone_digits", phoneDigits)
      .gte("created_at", since)
    if ((count ?? 0) >= 3) return reply(request, "rate_limited", 429)

    const a = (body.attribution && typeof body.attribution === "object" ? body.attribution : {}) as Record<string, unknown>
    const first = (a.first && typeof a.first === "object" ? a.first : a) as Record<string, unknown>
    const latest = (a.latest && typeof a.latest === "object" ? a.latest : a) as Record<string, unknown>

    const trackingCode = newTrackingCode()
    const metadata = {
      kind: "website_enquiry",
      submission_id: submissionId,
      tracking_code: trackingCode,
      matched_customer_id: await matchExistingCustomer(phone),
      form_id: formKey,
      page_context: pageContext,
      locale,
      phone_digits: phoneDigits,
      brand_slug: brand?.slug ?? null,
      service_slug: service?.slug ?? null,
      vehicle_model: model || null,
      vehicle_year: year,
      submit_path: publicPath(body.submitPath),
      first_touch: sanitizeTouch(first),
      latest_touch: sanitizeTouch(latest),
    }

    const brandName = brand?.name.en ?? null
    const serviceName = service?.name.en ?? null
    const message = [
      brandName && `Brand: ${brandName}`,
      model && `Model: ${model}`,
      year && `Year: ${year}`,
      serviceName && `Service: ${serviceName}`,
      details && `Details: ${details}`,
    ]
      .filter(Boolean)
      .join("\n")

    // Server-only service-role call: matches the service_role-only EXECUTE contract.
    const { data, error } = await svc.rpc("submit_lead", {
      p_name: name,
      p_phone: phone,
      p_email: null,
      p_message: message || null,
      p_service_interest: [brandName, serviceName].filter(Boolean).join(" · ") || null,
      p_source: "website",
      p_metadata: metadata,
    })

    if (error) {
      // Only a race on THIS submission id is a duplicate; everything else fails.
      if (error.code === "23505") {
        const raced = await findBySubmission(submissionId)
        if (raced) return reply(request, "duplicate", 200, { id: raced })
      }
      return reply(request, "error", 500)
    }
    if (!data?.ok || !data?.id) return reply(request, "error", 500)

    try {
      await notifyByPermission("leads.manage", {
        title: "New website enquiry",
        body: `${name} sent an enquiry${brandName ? ` about ${brandName}` : ""}${serviceName ? ` (${serviceName})` : ""}.`,
        type: "info",
        link: "/leads",
      })
    } catch {
      /* notification is best-effort */
    }

    return reply(request, "received", 200, { id: data.id, trackingCode })
  } catch {
    return reply(request, "error", 500)
  }
}
