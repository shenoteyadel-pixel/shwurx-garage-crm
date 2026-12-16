import "server-only"
import type { SupabaseClient } from "@supabase/supabase-js"

/**
 * Every stock change goes through these Postgres functions (scripts/090_central_store.sql).
 * They lock the item row, so stock can't be oversold or issued twice.
 * Pass the service client + actor when the app has already checked permission,
 * or the user client to let Postgres check it.
 */

type Db = SupabaseClient

const FRIENDLY: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/INSUFFICIENT_STOCK: (.*)/, (m) => `Not enough stock: ${m[1]}.`],
  [/INSUFFICIENT_STOCK/, () => "Not enough free stock (some may be reserved)."],
  [/WRONG_PART: (.*)/, (m) => `Wrong part — ${m[1]}.`],
  [/TOO_MANY: (.*)/, (m) => `Too many units — ${m[1]}.`],
  [/OVER_RECEIVE: (.*)/, (m) => `More than ordered — ${m[1]}.`],
  [/OVER_RETURN: (.*)/, (m) => `More than was issued — ${m[1]}.`],
  [/BELOW_RESERVED: (.*)/, (m) => `Count can't be below reserved stock (${m[1]}).`],
  [/REQUEST_CLOSED: (\w+)/, (m) => `This store request is already ${m[1]}.`],
  [/RESERVATION_(\w+)/, (m) => `The reservation is ${m[1].toLowerCase()}.`],
  [/CANNOT_CANCEL: (.*)/, (m) => `Can't cancel: ${m[1]}.`],
  [/CANNOT_REJECT: (.*)/, (m) => `Can't reject: ${m[1]}.`],
  [/ORDER_CLOSED: (\w+)/, (m) => `This order is already ${m[1]}.`],
  [/FORBIDDEN/, () => "You don't have permission for this stock action."],
  [/ITEM_NOT_FOUND/, () => "That stock item no longer exists."],
  [/BAD_QTY/, () => "Enter a quantity above 0."],
]

export function stockError(message: string): string {
  for (const [re, fmt] of FRIENDLY) {
    const m = message.match(re)
    if (m) return fmt(m)
  }
  return message
}

async function call<T>(db: Db, fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.rpc(fn, args)
  if (error) throw new Error(stockError(error.message))
  return data as T
}

export type ReserveLine = { item_id: string; qty: number; parts_request_id?: string | null; sales_order_item_id?: string | null }

export const stock = {
  reserveRequest: (
    db: Db,
    a: {
      department: "workshop" | "parts_sales" | "store"
      kind: "job_card" | "direct_sale" | "customer_order" | "transfer" | "return"
      reference: string | null
      jobId?: string | null
      salesOrderId?: string | null
      lines: ReserveLine[]
      expiresAt?: string | null
      actor?: string | null
    },
  ) =>
    call<string>(db, "stock_reserve_request", {
      p_department: a.department,
      p_kind: a.kind,
      p_reference: a.reference,
      p_job: a.jobId ?? null,
      p_sales_order: a.salesOrderId ?? null,
      p_lines: a.lines,
      p_expires: a.expiresAt ?? null,
      p_actor: a.actor ?? null,
    }),

  release: (db: Db, reservationId: string, reason: string, actor?: string | null) =>
    call<void>(db, "stock_release", { p_reservation: reservationId, p_reason: reason, p_actor: actor ?? null }),

  issue: (db: Db, a: { requestItemId: string; qty: number; code: string | null; key: string; actor?: string | null }) =>
    call<string>(db, "stock_issue", {
      p_request_item: a.requestItemId,
      p_qty: a.qty,
      p_code: a.code,
      p_key: a.key,
      p_actor: a.actor ?? null,
    }),

  rejectRequest: (db: Db, requestId: string, reason: string, actor?: string | null) =>
    call<void>(db, "store_request_reject", { p_request: requestId, p_reason: reason, p_actor: actor ?? null }),

  receive: (
    db: Db,
    a: {
      itemId: string
      qty: number
      unitCost?: number | null
      supplierId?: string | null
      poItemId?: string | null
      reference?: string | null
      note?: string | null
      key?: string | null
      actor?: string | null
    },
  ) =>
    call<string>(db, "stock_receive", {
      p_item: a.itemId,
      p_qty: a.qty,
      p_unit_cost: a.unitCost ?? null,
      p_supplier: a.supplierId ?? null,
      p_po_item: a.poItemId ?? null,
      p_reference: a.reference ?? null,
      p_note: a.note ?? null,
      p_key: a.key ?? null,
      p_actor: a.actor ?? null,
    }),

  consume: (
    db: Db,
    a: {
      itemId: string
      qty: number
      department?: "workshop" | "parts_sales" | "purchasing" | "store"
      jobId?: string | null
      reference?: string | null
      usageType?: string | null
      note?: string | null
      key?: string | null
      actor?: string | null
    },
  ) =>
    call<string>(db, "stock_consume", {
      p_item: a.itemId,
      p_qty: a.qty,
      p_department: a.department ?? "store",
      p_job: a.jobId ?? null,
      p_reference: a.reference ?? null,
      p_usage_type: a.usageType ?? null,
      p_note: a.note ?? null,
      p_key: a.key ?? null,
      p_actor: a.actor ?? null,
    }),

  returnStock: (
    db: Db,
    a: {
      itemId: string
      qty: number
      direction: "in" | "out"
      department: "workshop" | "parts_sales" | "purchasing" | "store"
      salesOrderId?: string | null
      salesOrderItemId?: string | null
      jobId?: string | null
      supplierId?: string | null
      toDamaged?: boolean
      reason?: string | null
      key?: string | null
      actor?: string | null
    },
  ) =>
    call<string>(db, "stock_return", {
      p_item: a.itemId,
      p_qty: a.qty,
      p_direction: a.direction,
      p_department: a.department,
      p_sales_order: a.salesOrderId ?? null,
      p_sales_order_item: a.salesOrderItemId ?? null,
      p_job: a.jobId ?? null,
      p_supplier: a.supplierId ?? null,
      p_to_damaged: a.toDamaged ?? false,
      p_reason: a.reason ?? null,
      p_key: a.key ?? null,
      p_actor: a.actor ?? null,
    }),

  markDamaged: (db: Db, a: { itemId: string; qty: number; note: string | null; key?: string | null; actor?: string | null }) =>
    call<string>(db, "stock_mark_damaged", {
      p_item: a.itemId,
      p_qty: a.qty,
      p_note: a.note,
      p_key: a.key ?? null,
      p_actor: a.actor ?? null,
    }),

  adjust: (db: Db, a: { itemId: string; newQty: number; note: string | null; key?: string | null; actor?: string | null }) =>
    call<string | null>(db, "stock_adjust", {
      p_item: a.itemId,
      p_new_qty: a.newQty,
      p_note: a.note,
      p_key: a.key ?? null,
      p_actor: a.actor ?? null,
    }),

  transfer: (
    db: Db,
    a: { fromId: string; toId: string; qty: number; note: string | null; key?: string | null; actor?: string | null },
  ) =>
    call<string>(db, "stock_transfer", {
      p_from: a.fromId,
      p_to: a.toId,
      p_qty: a.qty,
      p_note: a.note,
      p_key: a.key ?? null,
      p_actor: a.actor ?? null,
    }),
}

/** Free stock (physical minus active reservations) for one item. */
export async function availableQty(db: Db, itemId: string): Promise<number> {
  const { data } = await db.from("stock_levels").select("available").eq("id", itemId).maybeSingle()
  return Number(data?.available) || 0
}
