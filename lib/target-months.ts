import type { SupabaseClient } from "@supabase/supabase-js"

type TargetRowLike = { user_id: string; kind: string; monthly_target: number | null; commission_percent: number | null }

/**
 * Each month has its own saved target in `staff_target_months`. A month without its own row
 * uses the latest earlier month that has one; months before any saved month use `staff_targets`.
 */
export async function applyMonthTargets<T extends TargetRowLike>(svc: SupabaseClient, rows: T[], month: string): Promise<T[]> {
  if (!rows.length) return rows
  const userIds = [...new Set(rows.map((r) => r.user_id))]
  const { data } = await svc
    .from("staff_target_months")
    .select("user_id, kind, month, monthly_target, commission_percent")
    .in("user_id", userIds)
    .lte("month", month)
    .order("month", { ascending: false })
  const latest = new Map<string, { monthly_target: number; commission_percent: number }>()
  for (const r of data ?? []) {
    const key = `${r.user_id}:${r.kind}`
    if (!latest.has(key)) latest.set(key, { monthly_target: Number(r.monthly_target) || 0, commission_percent: Number(r.commission_percent) || 0 })
  }
  return rows.map((r) => {
    const m = latest.get(`${r.user_id}:${r.kind}`)
    return m ? { ...r, monthly_target: m.monthly_target, commission_percent: m.commission_percent } : r
  })
}

/** The target and commission that apply to one person in a month (before saving that month's own row). */
export async function effectiveMonthTarget(svc: SupabaseClient, userId: string, kind: string, month: string) {
  const { data: base } = await svc
    .from("staff_targets")
    .select("user_id, kind, monthly_target, commission_percent")
    .eq("user_id", userId)
    .eq("kind", kind)
    .maybeSingle()
  if (!base) return null
  const [row] = await applyMonthTargets(svc, [base as TargetRowLike], month)
  return { monthly_target: Number(row.monthly_target) || 0, commission_percent: Number(row.commission_percent) || 0 }
}

export function currentMonth() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`
}
