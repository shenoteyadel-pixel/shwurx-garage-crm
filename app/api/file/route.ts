import { type NextRequest, NextResponse } from "next/server"
import { get } from "@vercel/blob"
import { createClient } from "@/lib/supabase/server"
import { BACKUP_PREFIX } from "@/lib/database-backup"
import { getSessionContext } from "@/lib/rbac/context"

// Streams a PRIVATE blob (original supplier-invoice scan/PDF) to authenticated
// staff only. Private blob URLs are never exposed to the client directly.
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  // Customer portal accounts must never read internal files.
  const ctx = await getSessionContext()
  if (!ctx?.isStaff) return NextResponse.json({ error: "Forbidden" }, { status: 403 })

  const rawPathname = request.nextUrl.searchParams.get("pathname")
  if (!rawPathname) return NextResponse.json({ error: "Missing pathname" }, { status: 400 })
  const pathname = rawPathname.replace(/\\/g, "/").replace(/^\/+/, "")
  const segments = pathname.split("/")
  if (segments.some((s) => s === "" || s === "." || s === "..") || /%2e|%2f|%5c/i.test(pathname)) {
    return NextResponse.json({ error: "Invalid pathname" }, { status: 400 })
  }
  // Database backups hold every table; they are never downloadable through the app.
  if (pathname.startsWith(BACKUP_PREFIX)) return new NextResponse("Not found", { status: 404 })
  // Technician media is served by /api/technician-media, which enforces job access.
  if (pathname.startsWith("technician-media/")) return new NextResponse("Not found", { status: 404 })
  // Excuse documents (e.g. sick notes) are served by /api/excuse-file, which checks owner/manager access.
  if (pathname.startsWith("hr-excuses/")) return new NextResponse("Not found", { status: 404 })

  try {
    const result = await get(pathname, {
      access: "private",
      ifNoneMatch: request.headers.get("if-none-match") ?? undefined,
    })
    if (!result) return new NextResponse("Not found", { status: 404 })

    if (result.statusCode === 304) {
      return new NextResponse(null, {
        status: 304,
        headers: { ETag: result.blob.etag, "Cache-Control": "private, no-cache" },
      })
    }

    return new NextResponse(result.stream, {
      headers: {
        "Content-Type": result.blob.contentType,
        ETag: result.blob.etag,
        "Cache-Control": "private, no-cache",
      },
    })
  } catch (error) {
    console.error("[v0] serve private file error:", error)
    return NextResponse.json({ error: "Failed to serve file" }, { status: 500 })
  }
}
