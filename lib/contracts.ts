export type ContractKind = "warranty" | "service"
export type ContractStatus = "draft" | "awaiting_signature" | "active" | "cancelled"

export const KIND_LABEL: Record<ContractKind, string> = {
  warranty: "Warranty contract",
  service: "Service contract",
}

export const STATUS_LABEL: Record<ContractStatus | "expired", string> = {
  draft: "Draft",
  awaiting_signature: "Waiting for signature",
  active: "Active",
  cancelled: "Cancelled",
  expired: "Expired",
}

export const STATUS_TONE: Record<ContractStatus | "expired", string> = {
  draft: "border-border text-muted-foreground",
  awaiting_signature: "border-amber-500/40 bg-amber-500/10 text-amber-500",
  active: "border-emerald-500/40 bg-emerald-500/10 text-emerald-500",
  cancelled: "border-border bg-muted text-muted-foreground",
  expired: "border-red-500/40 bg-red-500/10 text-red-500",
}

export type ContractLimits = {
  status: string
  start_date: string
  end_date: string
  start_mileage: number | null
  mileage_limit_km: number | null
  max_per_claim: number | null
  max_total: number | null
  service_visits: number | null
  kind: string
}

export function todayISO() {
  return new Date().toISOString().slice(0, 10)
}

/** Shown status: an active contract past its end date is "expired". */
export function effectiveStatus(c: { status: string; end_date: string }): ContractStatus | "expired" {
  if (c.status === "active" && c.end_date < todayISO()) return "expired"
  return c.status as ContractStatus
}

export function addMonths(isoDate: string, months: number) {
  const d = new Date(`${isoDate}T00:00:00Z`)
  d.setUTCMonth(d.getUTCMonth() + months)
  d.setUTCDate(d.getUTCDate() - 1)
  return d.toISOString().slice(0, 10)
}

export function maxMileage(c: Pick<ContractLimits, "start_mileage" | "mileage_limit_km">) {
  if (!c.mileage_limit_km) return null
  return (c.start_mileage ?? 0) + c.mileage_limit_km
}

/**
 * Why a contract can't cover a new claim right now, or null if it can.
 * `used` = amount already covered, `visits` = claims already made.
 */
export function coverageBlocker(
  c: ContractLimits,
  opts: { used: number; visits: number; amount: number; mileage: number | null },
): string | null {
  if (c.status !== "active") return "is not active (it must be signed first)"
  const today = todayISO()
  if (c.start_date > today) return `has not started yet (starts ${c.start_date})`
  if (c.end_date < today) return `expired on ${c.end_date}`
  const limitKm = maxMileage(c)
  if (limitKm && opts.mileage && opts.mileage > limitKm) {
    return `mileage limit passed (${opts.mileage.toLocaleString()} km, limit ${limitKm.toLocaleString()} km)`
  }
  if (c.service_visits && opts.visits >= c.service_visits) return `has used all ${c.service_visits} visits`
  if (c.max_per_claim != null && opts.amount > Number(c.max_per_claim) + 0.01) {
    return `max per claim is AED ${Number(c.max_per_claim).toFixed(2)} (this claim is AED ${opts.amount.toFixed(2)})`
  }
  if (c.max_total != null && opts.used + opts.amount > Number(c.max_total) + 0.01) {
    const left = Math.max(0, Number(c.max_total) - opts.used)
    return `only AED ${left.toFixed(2)} cover left of AED ${Number(c.max_total).toFixed(2)}`
  }
  return null
}

export function signLink(token: string) {
  const base = (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/$/, "")
  return `${base}/portal/contract/${token}`
}
