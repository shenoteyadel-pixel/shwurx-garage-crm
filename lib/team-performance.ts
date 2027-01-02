/**
 * Pure scoring rules for the team performance meter. Each person gets 0–100 from
 * role-specific metrics; metrics with no data are left out so nobody is marked
 * down for work they were never given.
 */

export type Band = "high" | "medium" | "low"

export const BAND_LABEL: Record<Band, string> = { high: "High", medium: "Medium", low: "Low" }
export const HIGH_FROM = 80
export const MEDIUM_FROM = 60

export interface Metric {
  key: string
  label: string
  value: string
  /** 0–100, or null when there is no data this month */
  score: number | null
  weight: number
  /** plain-language reason shown when this metric pulls the score down */
  reason?: string
  /** what to do about it */
  tip?: string
}

export type RoleGroup = "technician" | "lead" | "advisor" | "parts" | "general"

export interface PersonScore {
  userId: string
  name: string
  role: string
  roleLabel: string
  jobTitle: string | null
  group: RoleGroup
  score: number | null
  band: Band | null
  metrics: Metric[]
  reasons: { text: string; tip?: string }[]
  strengths: string[]
}

export function bandFor(score: number): Band {
  if (score >= HIGH_FROM) return "high"
  if (score >= MEDIUM_FROM) return "medium"
  return "low"
}

export function roleGroup(role: string): RoleGroup {
  if (role === "technician") return "technician"
  if (["workshop_engineer", "master_technician", "ep_manager", "workshop_manager", "workshop_supervisor"].includes(role)) return "lead"
  if (role === "service_advisor") return "advisor"
  if (["parts_manager", "parts", "parts_staff"].includes(role)) return "parts"
  return "general"
}

export const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)))

/** Higher is better: reaching `goal` (a ratio) earns full marks. */
export const scoreUp = (ratio: number, goal: number) => clamp((ratio / goal) * 100)
/** Lower is better: hitting `worst` (a ratio) scores zero. */
export const scoreDown = (ratio: number, worst: number) => clamp(100 - (ratio / worst) * 100)

const LOW_REASON_BELOW = 70
const STRENGTH_FROM = 85

export function finalize(base: Omit<PersonScore, "score" | "band" | "reasons" | "strengths">): PersonScore {
  const scored = base.metrics.filter((m) => m.score !== null && m.weight > 0)
  const weight = scored.reduce((s, m) => s + m.weight, 0)
  const score = weight > 0 ? clamp(scored.reduce((s, m) => s + (m.score as number) * m.weight, 0) / weight) : null

  const reasons = scored
    .filter((m) => (m.score as number) < LOW_REASON_BELOW && m.reason)
    .sort((a, b) => (a.score as number) * a.weight - (b.score as number) * b.weight)
    .map((m) => ({ text: m.reason as string, tip: m.tip }))

  const strengths = scored.filter((m) => (m.score as number) >= STRENGTH_FROM).map((m) => `${m.label}: ${m.value}`)

  return { ...base, score, band: score === null ? null : bandFor(score), reasons, strengths }
}

export const pct = (n: number) => `${Math.round(n * 100)}%`
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
