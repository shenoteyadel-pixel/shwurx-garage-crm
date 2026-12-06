import { cn } from "@/lib/utils"
import { BAND_LABEL, HIGH_FROM, MEDIUM_FROM, type Band } from "@/lib/team-performance"

export const BAND_TEXT: Record<Band, string> = {
  high: "text-primary",
  medium: "text-warning",
  low: "text-destructive",
}
export const BAND_BG: Record<Band, string> = {
  high: "bg-primary text-primary-foreground",
  medium: "bg-warning text-warning-foreground",
  low: "bg-destructive text-destructive-foreground",
}

const ARC = "M 10 60 A 50 50 0 0 1 110 60"

export function PerformanceMeter({
  score,
  band,
  size = "md",
  className,
}: {
  score: number | null
  band: Band | null
  size?: "sm" | "md" | "lg"
  className?: string
}) {
  const value = score ?? 0
  const angle = Math.PI * (1 - value / 100)
  const nx = 60 + 40 * Math.cos(angle)
  const ny = 60 - 40 * Math.sin(angle)
  const width = size === "sm" ? "w-20" : size === "lg" ? "w-56" : "w-36"

  return (
    <div
      className={cn("flex flex-col items-center", width, className)}
      role="meter"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={score ?? undefined}
      aria-label={score === null ? "Performance: not enough data" : `Performance ${score} out of 100, ${band ? BAND_LABEL[band] : ""}`}
    >
      <svg viewBox="0 0 120 68" className="w-full" aria-hidden="true">
        <path d={ARC} pathLength={100} fill="none" strokeWidth={10} className="stroke-destructive" strokeDasharray={`${MEDIUM_FROM} 100`} />
        <path
          d={ARC}
          pathLength={100}
          fill="none"
          strokeWidth={10}
          className="stroke-warning"
          strokeDasharray={`${HIGH_FROM - MEDIUM_FROM} 100`}
          strokeDashoffset={-MEDIUM_FROM}
        />
        <path
          d={ARC}
          pathLength={100}
          fill="none"
          strokeWidth={10}
          className="stroke-primary"
          strokeDasharray={`${100 - HIGH_FROM} 100`}
          strokeDashoffset={-HIGH_FROM}
        />
        {score !== null && (
          <>
            <line x1={60} y1={60} x2={nx} y2={ny} strokeWidth={3} strokeLinecap="round" className="stroke-foreground" />
            <circle cx={60} cy={60} r={4} className="fill-foreground" />
          </>
        )}
      </svg>
      {size !== "sm" && (
        <div className="-mt-1 flex flex-col items-center">
          <span className={cn("font-mono font-semibold tabular-nums", size === "lg" ? "text-4xl" : "text-2xl", band && BAND_TEXT[band])}>
            {score ?? "--"}
          </span>
          <span className="text-xs text-muted-foreground">{band ? BAND_LABEL[band] : "Not enough data"}</span>
        </div>
      )}
    </div>
  )
}

export function BandBadge({ band }: { band: Band | null }) {
  if (!band) return <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">No data</span>
  return <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", BAND_BG[band])}>{BAND_LABEL[band]}</span>
}
