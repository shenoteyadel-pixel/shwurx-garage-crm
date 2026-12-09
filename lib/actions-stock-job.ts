"use server"

import { revalidatePath } from "next/cache"
import { createServiceClient } from "@/lib/supabase/server"
import { requireJobWork } from "@/lib/rbac/job-access"
import { logCurrent } from "@/lib/rbac/context"
import { bestPartMatch } from "@/lib/part-match"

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

    const current = Number(item.quantity) || 0
    if (qty > current) return { ok: false, error: `Only ${current} of "${item.name}" in stock.` }

    // Conditional update so two people can't take the last unit at once.
    const { data: updated, error: updErr } = await db
      .from("inventory_items")
      .update({ quantity: Math.round((current - qty) * 100) / 100, updated_at: new Date().toISOString() })
      .eq("id", itemId)
      .eq("quantity", item.quantity)
      .select("id")
      .maybeSingle()
    if (updErr) return { ok: false, error: updErr.message }
    if (!updated) return { ok: false, error: "Stock just changed. Please try again." }

    const cost = Number(item.cost_price) || 0
    const partNo = item.oem_part_number || item.sku || ""
    const { error: mvErr } = await db.from("stock_movements").insert({
      item_id: itemId,
      kind: "out",
      quantity: qty,
      unit_cost: cost,
      reference: job.job_number,
      job_id: jobId,
      usage_type: "car",
      note: "Taken from stock for job card",
      created_by: ctx.userId,
    })
    if (mvErr) {
      await db.from("inventory_items").update({ quantity: current }).eq("id", itemId)
      return { ok: false, error: mvErr.message }
    }

    // If this part is already requested on the job, fill that request instead of adding a second line.
    const { data: openReqs } = await db
      .from("parts_requests")
      .select("id, part_name, status")
      .eq("job_id", jobId)
      .is("deleted_at", null)
      .is("returned_at", null)
      .neq("status", "received")
    const name = String(item.name ?? "Part")
    const existing =
      (openReqs ?? []).find((r) => String(r.part_name).trim().toLowerCase() === name.trim().toLowerCase()) ??
      bestPartMatch(name, openReqs ?? [], (r) => r.part_name)

    const fields = {
      status: "received",
      quantity: qty,
      cost,
      supplier: "Garage stock",
      oem_number: partNo || null,
      lead_time_days: 0,
      updated_at: new Date().toISOString(),
    }
    const { error: reqErr } = existing
      ? await db.from("parts_requests").update(fields).eq("id", existing.id)
      : await db.from("parts_requests").insert({
          ...fields,
          job_id: jobId,
          part_name: name,
          notes: `From stock${partNo ? ` (${partNo})` : ""}`,
          requested_by: ctx.userId,
          part_condition: "new",
        })
    if (reqErr) return { ok: false, error: reqErr.message }

    await logCurrent("inventory.take_for_job", "inventory_item", itemId, { job_id: jobId, quantity: qty })
    revalidatePath(`/jobs/${jobId}`)
    revalidatePath("/inventory")
    return {
      ok: true,
      message: `${qty} × ${name} taken from stock${existing ? " and matched to the existing request" : ""}. ${Math.round((current - qty) * 100) / 100} left.`,
    }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not take the part from stock." }
  }
}
