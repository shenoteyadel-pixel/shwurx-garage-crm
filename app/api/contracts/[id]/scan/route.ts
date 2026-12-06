import { NextResponse } from "next/server"
import { get } from "@vercel/blob"
import { createClient } from "@/lib/supabase/server"
import { ctxCan, getSessionContext } from "@/lib/rbac/context"

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const ctx = await getSessionContext()
  if (!ctx?.isStaff || !ctxCan(ctx, "contracts.view")) return NextResponse.json({ error: "Forbidden" }, { status: 403 })

  const sb = await createClient()
  const { data } = await sb.from("contracts").select("scan_url, contract_number").eq("id", id).maybeSingle()
  if (!data?.scan_url || !/^contract-scans\//.test(data.scan_url)) {
    return NextResponse.json({ error: "No scan attached" }, { status: 404 })
  }

  const stored = await get(data.scan_url, { access: "private" })
  if (!stored?.stream) return NextResponse.json({ error: "Scan not found" }, { status: 404 })
  const ext = data.scan_url.split(".").pop()
  return new NextResponse(stored.stream, {
    headers: {
      "Content-Type": stored.blob.contentType || "application/octet-stream",
      "Content-Disposition": `inline; filename="${data.contract_number}-scan.${ext}"`,
      "Cache-Control": "private, no-store",
    },
  })
}
