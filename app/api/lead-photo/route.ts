import { type NextRequest, NextResponse } from "next/server"
import { get } from "@vercel/blob"
import { createServiceClient } from "@/lib/supabase/server"
import { ctxCan, getSessionContext } from "@/lib/rbac/context"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Streams a parts-request photo to staff who can manage leads. The blob path
 * is read from the lead itself, so a caller can only reach photos attached to
 * a lead, never an arbitrary private blob.
 */
export async function GET(request: NextRequest) {
  const ctx = await getSessionContext()
  if (!ctx?.isStaff || !ctxCan(ctx, "leads.manage")) return new NextResponse("Not found", { status: 404 })

  const id = request.nextUrl.searchParams.get("lead") ?? ""
  const index = Number(request.nextUrl.searchParams.get("i"))
  if (!UUID.test(id) || !Number.isInteger(index) || index < 0 || index > 9) return new NextResponse("Not found", { status: 404 })

  const { data } = await createServiceClient().from("leads").select("metadata").eq("id", id).maybeSingle()
  const photos = (data?.metadata as { photos?: unknown } | null)?.photos
  const pathname = Array.isArray(photos) ? photos[index] : null
  if (typeof pathname !== "string" || !pathname.startsWith("parts-requests/")) return new NextResponse("Not found", { status: 404 })

  try {
    const result = await get(pathname, { access: "private" })
    if (!result || result.statusCode === 304) return new NextResponse("Not found", { status: 404 })
    return new NextResponse(result.stream, {
      headers: {
        "Content-Type": result.blob.contentType,
        "Content-Disposition": "inline",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; img-src 'self'; sandbox",
      },
    })
  } catch {
    return new NextResponse("Failed to load photo", { status: 500 })
  }
}
