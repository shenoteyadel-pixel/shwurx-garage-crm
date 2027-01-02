import { type NextRequest, NextResponse } from "next/server"
import { get } from "@vercel/blob"
import { createServiceClient } from "@/lib/supabase/server"
import { ctxCanAny, getSessionContext } from "@/lib/rbac/context"
import { EXCUSE_FILE_PREFIX } from "@/lib/excuses"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Streams an excuse document to the employee who sent it or to attendance managers. */
export async function GET(request: NextRequest) {
  const ctx = await getSessionContext()
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  if (!ctx.isStaff || !ctx.isActive) return NextResponse.json({ error: "Forbidden" }, { status: 403 })

  const id = request.nextUrl.searchParams.get("id") ?? ""
  if (!UUID.test(id)) return new NextResponse("Not found", { status: 404 })

  const svc = createServiceClient()
  const { data } = await svc
    .from("hr_excuse_requests")
    .select("user_id, attachment_path")
    .eq("id", id)
    .maybeSingle()
  const path = data?.attachment_path as string | undefined
  if (!data || !path || !path.startsWith(EXCUSE_FILE_PREFIX)) return new NextResponse("Not found", { status: 404 })

  const isOwner = data.user_id === ctx.userId
  if (!isOwner && !ctxCanAny(ctx, ["attendance.view_all", "attendance.manage"])) {
    return new NextResponse("Not found", { status: 404 })
  }

  try {
    const result = await get(path, { access: "private" })
    if (!result || result.statusCode !== 200) return new NextResponse("Not found", { status: 404 })
    return new NextResponse(result.stream, {
      headers: {
        "Content-Type": result.blob.contentType,
        "Content-Disposition": "inline",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    })
  } catch (error) {
    console.error("[excuses] file serve failed:", error)
    return NextResponse.json({ error: "Failed to load file" }, { status: 500 })
  }
}
