import { type NextRequest, NextResponse } from "next/server"
import { get } from "@vercel/blob"
import { createServiceClient } from "@/lib/supabase/server"
import { ctxCan, getSessionContext } from "@/lib/rbac/context"

const UUID = /^[0-9a-f-]{36}$/i

// Streams a review screenshot. Only the advisor who owns the review or a payroll admin can open it.
export async function GET(request: NextRequest) {
  const ctx = await getSessionContext()
  if (!ctx || !ctx.isActive) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const id = request.nextUrl.searchParams.get("id") ?? ""
  if (!UUID.test(id)) return new NextResponse("Not found", { status: 404 })

  const { data: row } = await createServiceClient()
    .from("review_requests")
    .select("advisor_id, screenshot_path")
    .eq("id", id)
    .maybeSingle()
  if (!row?.screenshot_path) return new NextResponse("Not found", { status: 404 })
  if (row.advisor_id !== ctx.userId && !ctxCan(ctx, "payroll.manage")) {
    return new NextResponse("Not found", { status: 404 })
  }

  try {
    const result = await get(row.screenshot_path, { access: "private" })
    if (!result || result.statusCode === 304) return new NextResponse("Not found", { status: 404 })
    return new NextResponse(result.stream, {
      headers: {
        "Content-Type": result.blob.contentType,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    })
  } catch (error) {
    console.error("[v0] review proof error:", error)
    return NextResponse.json({ error: "Failed to load screenshot" }, { status: 500 })
  }
}
