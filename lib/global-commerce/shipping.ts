import type { ShippingMethod } from "./markets"

export type ShipmentStatus = "awaiting_dispatch" | "dispatched" | "in_transit" | "customs" | "out_for_delivery" | "delivered" | "exception" | "returned"

/** Allowed next statuses. Delivered and returned are final. */
const NEXT: Record<ShipmentStatus, ShipmentStatus[]> = {
  awaiting_dispatch: ["dispatched", "exception"],
  dispatched: ["in_transit", "customs", "out_for_delivery", "exception"],
  in_transit: ["customs", "out_for_delivery", "exception"],
  customs: ["in_transit", "out_for_delivery", "exception", "returned"],
  out_for_delivery: ["delivered", "exception"],
  exception: ["in_transit", "out_for_delivery", "returned"],
  delivered: [],
  returned: [],
}

export interface TrackingEvent {
  status: ShipmentStatus
  at: string
  note: string
  /** "staff" = typed in by SWURX staff; otherwise the id of a connected carrier integration. */
  source: string
}

export class ShipmentError extends Error {}

export function canMove(from: ShipmentStatus, to: ShipmentStatus): boolean {
  return NEXT[from].includes(to)
}

/** Adds a tracking event. Only staff or a connected carrier may add one; nothing is ever generated. */
export function addTrackingEvent(
  events: TrackingEvent[],
  method: ShippingMethod,
  next: { status: ShipmentStatus; note: string; source: string },
  now = new Date(),
): TrackingEvent[] {
  const current = events.at(-1)?.status ?? "awaiting_dispatch"
  if (!canMove(current, next.status)) throw new ShipmentError(`Can't move a shipment from ${current} to ${next.status}.`)
  if (next.source !== "staff" && next.source !== method.trackingProvider) {
    throw new ShipmentError("Tracking updates must come from staff or the connected carrier for this shipping option.")
  }
  if (next.note.length > 500) throw new ShipmentError("Note is too long.")
  return [...events, { status: next.status, at: now.toISOString(), note: next.note.trim(), source: next.source }]
}

export interface TrackingView {
  status: ShipmentStatus
  /** "not_connected" means no live carrier feed; the timeline only shows staff updates. */
  feed: "carrier" | "not_connected"
  events: TrackingEvent[]
}

export function trackingView(events: TrackingEvent[], method: ShippingMethod): TrackingView {
  return {
    status: events.at(-1)?.status ?? "awaiting_dispatch",
    feed: method.trackingProvider ? "carrier" : "not_connected",
    events,
  }
}
