import { type NextRequest, NextResponse } from "next/server"
import { get } from "@vercel/blob"
import { createServiceClient } from "@/lib/supabase/server"
import { ctxCan, getSessionContext } from "@/lib/rbac/context"
import { getPortalCustomerId } from "@/lib/portal-payments"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Streams a bank-transfer receipt to the customer who uploaded it or to finance staff.
export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("id") ?? ""
  if (!UUID.test(id)) return new NextResponse("Not found", { status: 404 })

  const { data: row } = await createServiceClient()
    .from("payment_proofs")
    .select("customer_id, file_path")
    .eq("id", id)
    .maybeSingle()
  if (!row?.file_path) return new NextResponse("Not found", { status: 404 })

  const ctx = await getSessionContext()
  const isFinance = !!ctx?.isStaff && ctxCan(ctx, "invoices.view")
  if (!isFinance) {
    const who = await getPortalCustomerId()
    if (!who || who.customerId !== row.customer_id) return new NextResponse("Not found", { status: 404 })
  }

  try {
    const result = await get(row.file_path as string, { access: "private" })
    if (!result || result.statusCode === 304) return new NextResponse("Not found", { status: 404 })
    return new NextResponse(result.stream, {
      headers: {
        "Content-Type": result.blob.contentType,
        "Content-Disposition": "inline",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    })
  } catch {
    return NextResponse.json({ error: "Failed to load receipt" }, { status: 500 })
  }
}
