export const CLAIM_FLOW = [
  "vehicle_received",
  "damage_inspection",
  "estimate_prepared",
  "surveyor_inspection",
  "awaiting_approval",
  "approved",
  "parts_ordered",
  "repair_in_progress",
  "supplementary_approval",
  "quality_control",
  "ready_for_delivery",
  "delivered",
  "invoiced",
  "payment_pending",
  "settled",
  "closed",
] as const

export const CLAIM_EXCEPTIONS = ["rejected", "cancelled", "total_loss"] as const

export type FlowStatus = (typeof CLAIM_FLOW)[number]
export type ExceptionStatus = (typeof CLAIM_EXCEPTIONS)[number]
export type ClaimStatus = FlowStatus | ExceptionStatus

export const CLAIM_STATUS_LABEL: Record<ClaimStatus, string> = {
  vehicle_received: "Vehicle received",
  damage_inspection: "Damage inspection",
  estimate_prepared: "Estimate prepared",
  surveyor_inspection: "Surveyor inspection",
  awaiting_approval: "Awaiting approval",
  approved: "Approved / LPO received",
  parts_ordered: "Parts ordered",
  repair_in_progress: "Repair in progress",
  supplementary_approval: "Supplementary approval",
  quality_control: "Quality control",
  ready_for_delivery: "Ready for delivery",
  delivered: "Delivered",
  invoiced: "Invoiced",
  payment_pending: "Payment pending",
  settled: "Settled",
  closed: "Closed",
  rejected: "Rejected",
  cancelled: "Cancelled",
  total_loss: "Total loss",
}

export function isException(s: string): s is ExceptionStatus {
  return (CLAIM_EXCEPTIONS as readonly string[]).includes(s)
}

export function isTerminal(s: string): boolean {
  return s === "closed" || isException(s)
}

export function flowIndex(s: string): number {
  return (CLAIM_FLOW as readonly string[]).indexOf(s)
}

/** Allowed forward moves on the normal repair path. */
export function forwardStatuses(s: ClaimStatus): FlowStatus[] {
  if (isTerminal(s)) return []
  if (s === "repair_in_progress") return ["supplementary_approval", "quality_control"]
  if (s === "supplementary_approval") return ["repair_in_progress"]
  const i = flowIndex(s)
  if (i < 0 || i >= CLAIM_FLOW.length - 1) return []
  return [CLAIM_FLOW[i + 1]]
}

/** From "parts ordered" onward, work costs money, so an insurer approval must be on record. */
export function needsApproval(s: string): boolean {
  return flowIndex(s) >= flowIndex("parts_ordered")
}

export type StatusTone = "neutral" | "waiting" | "active" | "done" | "bad"

export function statusTone(s: string): StatusTone {
  if (isException(s)) return "bad"
  if (s === "awaiting_approval" || s === "supplementary_approval" || s === "payment_pending") return "waiting"
  if (s === "settled" || s === "closed") return "done"
  if (flowIndex(s) >= flowIndex("approved")) return "active"
  return "neutral"
}

export const TONE_CLASS: Record<StatusTone, string> = {
  neutral: "bg-muted text-muted-foreground",
  waiting: "bg-primary/15 text-primary",
  active: "bg-secondary text-secondary-foreground",
  done: "bg-muted text-foreground",
  bad: "bg-destructive/15 text-destructive",
}

export const ESTIMATE_CATEGORIES = [
  "mechanical_labour",
  "electrical_labour",
  "body_repair",
  "painting",
  "diagnostics",
  "programming",
  "calibration",
  "parts",
  "external_service",
] as const
export type EstimateCategory = (typeof ESTIMATE_CATEGORIES)[number]

export const CATEGORY_LABEL: Record<EstimateCategory, string> = {
  mechanical_labour: "Mechanical labour",
  electrical_labour: "Electrical labour",
  body_repair: "Body repair",
  painting: "Painting",
  diagnostics: "Diagnostics",
  programming: "Programming",
  calibration: "Calibration",
  parts: "Parts",
  external_service: "External service",
}

/** Categories priced by hours × rate (when hours are entered). */
export const LABOUR_CATEGORIES = new Set<string>([
  "mechanical_labour",
  "electrical_labour",
  "body_repair",
  "painting",
  "diagnostics",
  "programming",
  "calibration",
])

export const PART_TYPES = ["oem", "aftermarket", "used", "reconditioned"] as const
export const PART_TYPE_LABEL: Record<(typeof PART_TYPES)[number], string> = {
  oem: "OEM",
  aftermarket: "Aftermarket",
  used: "Used",
  reconditioned: "Reconditioned",
}

export const CONTACT_ROLES = ["claims_manager", "surveyor", "accounts", "coordinator", "other"] as const
export const CONTACT_ROLE_LABEL: Record<(typeof CONTACT_ROLES)[number], string> = {
  claims_manager: "Claims manager",
  surveyor: "Surveyor",
  accounts: "Accounts",
  coordinator: "Coordinator",
  other: "Other",
}

export const ESTIMATE_STATUS_LABEL: Record<string, string> = {
  draft: "Draft",
  submitted: "Submitted to insurer",
  approved: "Approved",
  partially_approved: "Partially approved",
  rejected: "Rejected",
  changes_requested: "Changes requested",
}

export const DECISION_LABEL: Record<string, string> = {
  pending: "Pending",
  approved: "Approved",
  partial: "Partly approved",
  rejected: "Rejected",
  changes_requested: "Changes requested",
}

export const OPEN_ESTIMATE = ["draft", "submitted"]
export const APPROVED_ESTIMATE = ["approved", "partially_approved"]

export const aed = (n: number) =>
  `AED ${Number(n || 0).toLocaleString("en-AE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
