import { cn } from "@/lib/utils"
import type { AuthenticityStatus, Confidence, Provenance } from "@/lib/parts-network/types"
import { SOURCE_LABELS, isVerifiedSource } from "@/lib/parts-network/passport"
import { AUTHENTICITY_LABELS } from "@/lib/parts-network/authenticity"

export function SectionTitle({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="flex flex-col gap-1">
      <h1 className="text-balance text-xl font-semibold">{title}</h1>
      {sub && <p className="text-pretty text-sm leading-relaxed text-muted-foreground">{sub}</p>}
    </div>
  )
}

const CONF: Record<Confidence, string> = {
  high: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  medium: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  low: "border-orange-500/40 bg-orange-500/10 text-orange-700 dark:text-orange-300",
  none: "border-border bg-muted text-muted-foreground",
}

export function ConfidencePill({ level }: { level: Confidence }) {
  return <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium", CONF[level])}>Confidence: {level}</span>
}

export function SourceTag({ source }: { source: Provenance }) {
  const verified = isVerifiedSource(source)
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs", verified ? "border-emerald-500/40 text-emerald-700 dark:text-emerald-300" : "border-amber-500/40 text-amber-700 dark:text-amber-300")}>
      {verified ? "Verified" : "Declared"} · {SOURCE_LABELS[source.kind]}
    </span>
  )
}

const AUTH: Record<AuthenticityStatus, string> = {
  independently_verified: "bg-emerald-600 text-primary-foreground",
  supplier_declared: "bg-amber-500 text-foreground",
  unverified: "bg-muted text-muted-foreground",
  flagged_for_investigation: "bg-destructive text-destructive-foreground",
}

export function AuthenticityBadge({ status }: { status: AuthenticityStatus }) {
  return <span className={cn("inline-flex rounded-md px-2 py-0.5 text-xs font-semibold", AUTH[status])}>{AUTHENTICITY_LABELS[status]}</span>
}

export function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-border bg-card p-4">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="font-mono text-2xl font-semibold">{value}</span>
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </div>
  )
}

export function aed(n: number) {
  return `AED ${n.toLocaleString("en-AE", { maximumFractionDigits: 0 })}`
}

export function fmtDate(iso: string | null) {
  return iso ? new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "—"
}

export function Denied({ what }: { what: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
      This demo user does not have permission to view {what}. Switch user above to test another role.
    </div>
  )
}
