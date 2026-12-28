import "server-only"
import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import { z } from "zod"

// The parts network tables (scripts 093/094) only exist in the test project.
// This client is pinned to it so it can never read or write live CRM data.
const TEST_PROJECT_URL = "https://qqteizlaqymbteegwykf.supabase.co"

let client: SupabaseClient | null = null

export function testDb(): SupabaseClient {
  const key = process.env.PN_TEST_SUPABASE_SERVICE_ROLE_KEY
  if (!key) throw new Error("Test database is not configured")
  client ??= createClient(TEST_PROJECT_URL, key, { auth: { persistSession: false, autoRefreshToken: false } })
  return client
}

export interface TestSupplier {
  id: string
  name: string
  licenceStatus: string
  licenceExpiresAt: string | null
}

export interface TestInboxItem {
  requestId: string
  description: string
  oemNumber: string | null
  vin: string | null
  requestedAt: string
  invitedAt: string
  expiresAt: string
  status: "sent" | "quoted"
}

export const supplierIdSchema = z.string().uuid()

export async function listTestSuppliers(): Promise<TestSupplier[]> {
  const { data, error } = await testDb()
    .from("pn_suppliers")
    .select("id, name, trade_licence_status, trade_licence_expires_at")
    .order("name")
    .limit(200)
  if (error) throw new Error(`Could not load suppliers: ${error.message}`)
  return (data ?? []).map((s) => ({
    id: s.id,
    name: s.name,
    licenceStatus: s.trade_licence_status,
    licenceExpiresAt: s.trade_licence_expires_at,
  }))
}

/**
 * Same rules as `pn_decline_invitation`: only an open ('sent') invitation can be
 * declined. The status filter in the update makes a repeat click a no-op.
 */
export async function declineTestInvitation(requestId: string, supplierId: string, actorId: string): Promise<void> {
  const req = supplierIdSchema.parse(requestId)
  const sup = supplierIdSchema.parse(supplierId)
  const db = testDb()
  const { data, error } = await db
    .from("pn_request_invitations")
    .update({ status: "declined", responded_at: new Date().toISOString() })
    .eq("request_id", req)
    .eq("supplier_id", sup)
    .eq("status", "sent")
    .gt("expires_at", new Date().toISOString())
    .select("request_id")
  if (error) throw new Error(`Could not decline: ${error.message}`)
  if (!data?.length) throw new Error("This invitation is no longer open.")
  const { error: auditError } = await db.rpc("pn_audit", {
    p_action: "request.declined",
    p_table: "pn_request_invitations",
    p_target: req,
    p_detail: { supplier: sup, by_staff: actorId, via: "staff_preview" },
  })
  if (auditError) console.error("pn_audit failed:", auditError.message)
}

/** Same rules as `pn_supplier_inbox`: not declined and not expired, newest first. */
export async function testSupplierInbox(supplierId: string): Promise<TestInboxItem[]> {
  const id = supplierIdSchema.parse(supplierId)
  const { data, error } = await testDb()
    .from("pn_request_invitations")
    .select("status, invited_at, expires_at, pn_parts_requests!inner(id, description, oem_number, vin, created_at)")
    .eq("supplier_id", id)
    .neq("status", "declined")
    .gt("expires_at", new Date().toISOString())
    .order("invited_at", { ascending: false })
    .limit(200)
  if (error) throw new Error(`Could not load inbox: ${error.message}`)
  return (data ?? []).flatMap((row) => {
    const r = Array.isArray(row.pn_parts_requests) ? row.pn_parts_requests[0] : row.pn_parts_requests
    if (!r) return []
    return [{
      requestId: r.id,
      description: r.description,
      oemNumber: r.oem_number,
      vin: r.vin,
      requestedAt: r.created_at,
      invitedAt: row.invited_at,
      expiresAt: row.expires_at,
      status: row.status as "sent" | "quoted",
    }]
  })
}
