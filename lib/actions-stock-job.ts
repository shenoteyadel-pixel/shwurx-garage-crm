"use server"

import { revalidatePath } from "next/cache"
import { createServiceClient } from "@/lib/supabase/server"
import { requireJobWork } from "@/lib/rbac/job-access"
import { logCurrent } from "@/lib/rbac/context"
import { bestPartMatch } from "@/lib/part-match"
import { stock, availableQty } from "@/lib/stock"
import { notifyByPermission } from "@/lib/actions-notifications"

type Result = { ok: true; message: string } | { ok: false; error: string }

/** Takes a part out of garage stock and puts it on the job card. */
export async function takePartFromStock(jobId: string, itemId: string, rawQty: number): Promise<Result> {
  try {
    const { supabase, ctx } = await requireJobWork(["jobs.update_status", "parts.request"], jobId)
    const qty = Math.round(Number(rawQty) * 100) / 100
    if (!itemId || !Number.isFinite(qty) || qty <= 0 || qty > 999) {
      return { ok: false, error: "Choose a part and a quantity above 0." }
    }

    const { data: job } = await supabase
      .from("jobs")
      .select("job_number, deleted_at")
      .eq("id", jobId)
      .maybeSingle()
    if (!job || job.deleted_at) return { ok: false, error: "Job card not found." }

    // Stock rows are owner/parts-managed under RLS; the job permission above
    // authorises this specific movement, so write it with the service client.
    const db = createServiceClient()
    const { data: item } = await db
      .from("inventory_items")
      .select("id, name, sku, oem_part_number, quantity, cost_price, deleted_at")
      .eq("id", itemId)
      .maybeSingle()
    if (!item || item.deleted_at) return { ok: false, error: "That stock item no longer exists." }

    const free = await availableQty(db, itemId)
    if (qty > free) return { ok: false, error: `Only ${free} of "${item.name}" free in stock (the rest is reserved).` }

    const cost = Number(item.cost_price) || 0
    const partNo = item.oem_part_number || item.sku || ""

    // If this part is already requested on the job, fill that request instead of adding a second line.
    const { data: openReqs } = await db
      .from("parts_requests")
      .select("id, part_name, status, quantity, cost, supplier, oem_number, lead_time_days")
      .eq("job_id", jobId)
      .is("deleted_at", null)
      .is("returned_at", null)
      .neq("status", "received")
    const { data: alreadyReserved } = await db
      .from("stock_reservations")
      .select("parts_request_id")
      .eq("job_id", jobId)
      .eq("status", "active")
    const reservedReqIds = new Set((alreadyReserved ?? []).map((r) => r.parts_request_id))
    const candidates = (openReqs ?? []).filter((r) => !reservedReqIds.has(r.id))
    const name = String(item.name ?? "Part")
    const existing =
      candidates.find((r) => String(r.part_name).trim().toLowerCase() === name.trim().toLowerCase()) ??
      bestPartMatch(name, candidates, (r) => r.part_name)

    // Stock only goes down when the store scans and issues the part.
    const fields = {
      status: "ordered",
      quantity: qty,
      cost,
      supplier: "Garage stock",
      oem_number: partNo || null,
      lead_time_days: 0,
      updated_at: new Date().toISOString(),
    }
    let partsRequestId: string
    if (existing) {
      const { error } = await db.from("parts_requests").update(fields).eq("id", existing.id)
      if (error) return { ok: false, error: error.message }
      partsRequestId = existing.id
    } else {
      const { data: created, error } = await db
        .from("parts_requests")
        .insert({
          ...fields,
          job_id: jobId,
          part_name: name,
          notes: `Reserved from stock${partNo ? ` (${partNo})` : ""} – waiting for store`,
          requested_by: ctx.userId,
          part_condition: "new",
        })
        .select("id")
        .single()
      if (error) return { ok: false, error: error.message }
      partsRequestId = created.id
    }

    try {
      await stock.reserveRequest(db, {
        department: "workshop",
        kind: "job_card",
        reference: job.job_number,
        jobId,
        lines: [{ item_id: itemId, qty, parts_request_id: partsRequestId }],
        actor: ctx.userId,
      })
    } catch (e) {
      if (existing) {
        const { id: _id, part_name: _n, ...previous } = existing
        await db.from("parts_requests").update(previous).eq("id", existing.id)
      } else {
        await db.from("parts_requests").delete().eq("id", partsRequestId)
      }
      throw e
    }

    await notifyByPermission("parts.manage", {
      title: "New store request",
      body: `${qty} × ${name} for job ${job.job_number}`,
      link: "/store",
      type: "store_request",
    }).catch(() => {})

    await logCurrent("inventory.reserve_for_job", "inventory_item", itemId, { job_id: jobId, quantity: qty })
    revalidatePath(`/jobs/${jobId}`)
    revalidatePath("/inventory")
    revalidatePath("/store")
    return {
      ok: true,
      message: `${qty} × ${name} reserved${existing ? " on the existing request" : ""}. Waiting for the store to issue it.`,
    }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not take the part from stock." }
  }
}
