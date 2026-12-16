"use server"

import { revalidatePath } from "next/cache"
import { createClient, createServiceClient } from "@/lib/supabase/server"
import { requirePermission } from "@/lib/rbac/context"
import { stock, stockError } from "@/lib/stock"

export type StoreActionResult = { ok: true; status?: string } | { ok: false; error: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function fail(e: unknown): StoreActionResult {
  const msg = e instanceof Error ? e.message : String(e)
  return { ok: false, error: stockError(msg) }
}

async function refresh(requestId: string) {
  const svc = createServiceClient()
  const { data } = await svc.from("store_requests").select("status, job_id").eq("id", requestId).maybeSingle()
  revalidatePath("/store")
  revalidatePath(`/store/${requestId}`)
  revalidatePath("/inventory")
  if (data?.job_id) revalidatePath(`/jobs/${data.job_id}`)
  return data?.status as string | undefined
}

/** Issue units of one request line. The database checks the scanned code, quantity and stock. */
export async function issueStoreLine(input: {
  requestItemId: string
  qty: number
  code: string | null
  key: string
}): Promise<StoreActionResult> {
  try {
    await requirePermission("parts.manage")
    if (!UUID.test(input.requestItemId) || !UUID.test(input.key)) return { ok: false, error: "Invalid request." }
    const qty = Number(input.qty)
    if (!Number.isFinite(qty) || qty <= 0 || qty > 10000) return { ok: false, error: "Enter a quantity above 0." }
    const code = input.code ? String(input.code).trim().slice(0, 120) : null

    const db = await createClient()
    await stock.issue(db, { requestItemId: input.requestItemId, qty, code, key: `issue:${input.key}` })

    const { data: line } = await db.from("store_request_items").select("request_id").eq("id", input.requestItemId).maybeSingle()
    const status = line?.request_id ? await refresh(line.request_id) : undefined
    return { ok: true, status }
  } catch (e) {
    return fail(e)
  }
}

export async function startPreparing(requestId: string): Promise<StoreActionResult> {
  try {
    const ctx = await requirePermission("parts.manage")
    if (!UUID.test(requestId)) return { ok: false, error: "Invalid request." }
    const svc = createServiceClient()
    await svc
      .from("store_requests")
      .update({ status: "preparing", prepared_by: ctx.userId, updated_at: new Date().toISOString() })
      .eq("id", requestId)
      .eq("status", "pending")
    const status = await refresh(requestId)
    return { ok: true, status }
  } catch (e) {
    return fail(e)
  }
}

export async function rejectStoreRequest(requestId: string, reason: string): Promise<StoreActionResult> {
  try {
    await requirePermission("parts.manage")
    if (!UUID.test(requestId)) return { ok: false, error: "Invalid request." }
    const why = String(reason ?? "").trim()
    if (why.length < 3 || why.length > 300) return { ok: false, error: "Write a short reason (3–300 characters)." }
    const db = await createClient()
    await stock.rejectRequest(db, requestId, why)
    const status = await refresh(requestId)
    return { ok: true, status }
  } catch (e) {
    return fail(e)
  }
}
