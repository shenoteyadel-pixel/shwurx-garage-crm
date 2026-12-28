import { NextResponse } from "next/server"
import { verifySignedRequest } from "@/lib/parts-network/api-auth"
import { market } from "@/lib/parts-network/market/store"
import { marketRevision } from "@/lib/parts-network/market/analytics"

export const dynamic = "force-dynamic"

/**
 * Read-only, signed feed of the authoritative marketplace records, for a
 * separately deployed SWURX website or CRM. Records are referenced by their
 * IDs here; consumers must never copy them into a second database.
 */
const RESOURCES = {
  revision: () => ({ revision: marketRevision() }),
  suppliers: () => market().suppliers.map((s) => ({ id: s.id, orgId: s.orgId, name: s.name, licence: s.tradeLicence.status, brands: s.authorizedBrands })),
  orders: () => market().orders.map((o) => ({ id: o.id, poNumber: o.poNumber, status: o.status, buyerOrgId: o.buyerOrgId, supplierId: o.supplierId, jobCardId: o.jobCardId, total: o.total, version: o.version, createdAt: o.createdAt })),
  requests: () => market().requests.map((r) => ({ id: r.id, status: r.status, buyerOrgId: r.buyerOrgId, jobCardId: r.jobCardId, createdAt: r.createdAt })),
} as const

export async function GET(req: Request, { params }: { params: Promise<{ resource: string }> }) {
  const auth = verifySignedRequest(req, "")
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const { resource } = await params
  const fn = RESOURCES[resource as keyof typeof RESOURCES]
  if (!fn) return NextResponse.json({ error: "Unknown resource" }, { status: 404 })
  return NextResponse.json({ data: fn(), revision: marketRevision() }, { headers: { "Cache-Control": "no-store" } })
}
