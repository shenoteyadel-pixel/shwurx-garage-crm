import { NextResponse } from "next/server"
import { getSessionContext } from "@/lib/rbac/context"
import { can } from "@/lib/parts-network/crm-admin"
import { marketOverview, marketRevision } from "@/lib/parts-network/market/analytics"

export const dynamic = "force-dynamic"

export async function GET() {
  const ctx = await getSessionContext()
  if (!ctx || !ctx.isStaff || !can(ctx, "marketplace.view")) return NextResponse.json({ error: "Not found" }, { status: 404 })
  return NextResponse.json({ revision: marketRevision(), overview: marketOverview(), at: new Date().toISOString() }, { headers: { "Cache-Control": "no-store" } })
}
