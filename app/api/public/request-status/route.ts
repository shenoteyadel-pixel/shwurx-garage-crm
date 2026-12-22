import { createServiceClient } from "@/lib/supabase/server"
import { preflight, jsonWithCors } from "@/lib/public-cors"
import { intakeIsDryRun, normalizePhone } from "@/lib/website/intake-guard"
import { normalizeTrackingCode, phoneKey, publicStage, TRACKABLE_KINDS } from "@/lib/website/parts-request"

export const runtime = "nodejs"

export function OPTIONS(request: Request) {
  return preflight(request)
}

// Best-effort per-instance throttle on top of the 31^8 code space plus the phone check.
const hits = new Map<string, { n: number; reset: number }>()
const WINDOW_MS = 10 * 60 * 1000
const MAX_TRIES = 20

function throttled(ip: string): boolean {
  const now = Date.now()
  const h = hits.get(ip)
  if (!h || h.reset < now) {
    hits.set(ip, { n: 1, reset: now + WINDOW_MS })
    if (hits.size > 5000) hits.clear()
    return false
  }
  h.n++
  return h.n > MAX_TRIES
}

/**
 * Customer status lookup. Needs BOTH the tracking code and the phone used on
 * the request, and returns the same "not_found" for a wrong code or a wrong
 * phone. Only the public stage and dates are returned, never staff notes.
 */
export async function POST(request: Request) {
  try {
    const ip = (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown"
    if (throttled(ip)) return jsonWithCors(request, { ok: false, outcome: "rate_limited" }, 429)

    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
    const code = normalizeTrackingCode(body?.code)
    const phone = typeof body?.phone === "string" ? normalizePhone(body.phone.slice(0, 30)) : ""
    if (!code || phoneKey(phone).length < 9) return jsonWithCors(request, { ok: false, outcome: "invalid" }, 400)

    if (await intakeIsDryRun()) return jsonWithCors(request, { ok: false, outcome: "dry_run" }, 200)

    const { data } = await createServiceClient()
      .from("leads")
      .select("status, phone, created_at, updated_at, metadata")
      .eq("metadata->>tracking_code", code)
      .maybeSingle()

    const md = (data?.metadata ?? {}) as Record<string, unknown>
    const matches =
      !!data &&
      TRACKABLE_KINDS.has(String(md.kind)) &&
      !md.deleted_at &&
      phoneKey(String(md.phone_digits ?? data.phone ?? "")) === phoneKey(phone)
    if (!matches) return jsonWithCors(request, { ok: false, outcome: "not_found" }, 404)

    return jsonWithCors(request, {
      ok: true,
      outcome: "found",
      request: {
        code,
        kind: md.kind,
        stage: publicStage(data.status),
        createdAt: data.created_at,
        updatedAt: data.updated_at ?? data.created_at,
        photoCount: Array.isArray(md.photos) ? md.photos.length : 0,
      },
    })
  } catch {
    return jsonWithCors(request, { ok: false, outcome: "error" }, 500)
  }
}
