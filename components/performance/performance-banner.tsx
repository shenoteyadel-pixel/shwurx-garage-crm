"use client"

import Link from "next/link"
import useSWR from "swr"
import { useEffect, useState } from "react"
import { usePathname } from "next/navigation"
import { X } from "lucide-react"
import { cn } from "@/lib/utils"
import { BAND_LABEL, type Band } from "@/lib/team-performance"
import { BAND_TEXT, PerformanceMeter } from "@/components/performance/performance-meter"

type Data =
  | { kind: "self"; score: number | null; band: Band | null; reason: string | null }
  | { kind: "team"; counts: Record<Band, number>; low: string[] }
  | { kind: "none" }

const DISMISS_KEY = "perf-banner-hidden"
const fetcher = (url: string) => fetch(url).then((r) => (r.ok ? r.json() : { kind: "none" }))

export function PerformanceBanner() {
  const pathname = usePathname()
  const [hidden, setHidden] = useState(true)
  useEffect(() => setHidden(sessionStorage.getItem(DISMISS_KEY) === "1"), [])
  const { data } = useSWR<Data>("/api/me/performance", fetcher, {
    revalidateOnFocus: false,
    dedupingInterval: 5 * 60_000,
  })

  if (hidden || !data || data.kind === "none" || pathname.startsWith("/performance")) return null

  const dismiss = () => {
    sessionStorage.setItem(DISMISS_KEY, "1")
    setHidden(true)
  }

  return (
    <aside
      className="mb-4 flex items-center gap-4 rounded-xl border bg-card px-4 py-3"
      aria-label={data.kind === "team" ? "Team performance" : "Your performance"}
    >
      {data.kind === "self" ? (
        <>
          <PerformanceMeter score={data.score} band={data.band} size="sm" className="shrink-0" />
          <div className="flex min-w-0 flex-1 flex-col">
            <p className="text-sm font-medium">
              {"Your performance this month: "}
              <span className={cn("font-semibold", data.band && BAND_TEXT[data.band])}>
                {data.band ? `${BAND_LABEL[data.band]} (${data.score})` : "not enough data yet"}
              </span>
            </p>
            {data.reason && data.band !== "high" && (
              <p className="truncate text-sm text-muted-foreground">{data.reason}</p>
            )}
          </div>
          <Link href="/performance" className="shrink-0 text-sm font-medium text-primary underline-offset-4 hover:underline">
            See why
          </Link>
        </>
      ) : (
        <>
          <div className="flex min-w-0 flex-1 flex-col">
            <p className="text-sm font-medium">
              {"Team this month: "}
              <span className="text-primary">{`${data.counts.high} high`}</span>
              {" · "}
              <span className="text-warning">{`${data.counts.medium} medium`}</span>
              {" · "}
              <span className="text-destructive">{`${data.counts.low} low`}</span>
            </p>
            {data.low.length > 0 && (
              <p className="truncate text-sm text-muted-foreground">{`Needs attention: ${data.low.join(", ")}`}</p>
            )}
          </div>
          <Link
            href="/performance/team"
            className="shrink-0 text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            View team
          </Link>
        </>
      )}
      <button
        type="button"
        onClick={dismiss}
        className="shrink-0 rounded-md p-1 text-muted-foreground hover:bg-muted"
        aria-label="Hide performance banner"
      >
        <X className="size-4" aria-hidden="true" />
      </button>
    </aside>
  )
}
