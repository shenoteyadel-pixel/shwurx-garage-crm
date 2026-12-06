import { AlertTriangle, CheckCircle2, Lightbulb } from "lucide-react"
import { cn } from "@/lib/utils"
import { bandFor, HIGH_FROM, MEDIUM_FROM, type PersonScore } from "@/lib/team-performance"
import { BAND_BG, BandBadge, PerformanceMeter } from "@/components/performance/performance-meter"

export function PersonPerformance({ person, self }: { person: PersonScore; self: boolean }) {
  const headline =
    person.band === "high"
      ? self
        ? "Great work this month. Keep it up."
        : `${person.name} is performing well this month.`
      : person.band === "medium"
        ? "Doing okay, but a few things are pulling the score down."
        : person.band === "low"
          ? "The score is low this month. Here is why and what to fix."
          : "Not enough work recorded this month to give a score yet."

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col items-center gap-6 rounded-xl border bg-card p-6 md:flex-row md:items-center">
        <PerformanceMeter score={person.score} band={person.band} size="lg" />
        <div className="flex flex-1 flex-col gap-2 text-center md:text-left">
          <div className="flex flex-wrap items-center justify-center gap-2 md:justify-start">
            <h2 className="text-xl font-semibold text-balance">{person.name}</h2>
            <BandBadge band={person.band} />
          </div>
          <p className="text-sm text-muted-foreground">
            {person.roleLabel}
            {person.jobTitle ? ` · ${person.jobTitle}` : ""}
          </p>
          <p className="leading-relaxed text-pretty">{headline}</p>
          <p className="text-xs text-muted-foreground">
            {`High is ${HIGH_FROM}+ · Medium is ${MEDIUM_FROM}–${HIGH_FROM - 1} · Low is under ${MEDIUM_FROM}`}
          </p>
        </div>
      </section>

      {person.reasons.length > 0 && (
        <section className="flex flex-col gap-3 rounded-xl border bg-card p-5" aria-labelledby="why-heading">
          <h3 id="why-heading" className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="size-4 text-warning" aria-hidden="true" />
            {person.band === "high" ? "Small things to watch" : `Why ${self ? "your" : "the"} score is ${person.band}`}
          </h3>
          <ul className="flex flex-col gap-3">
            {person.reasons.map((r) => (
              <li key={r.text} className="flex flex-col gap-1 rounded-lg bg-muted/50 p-3">
                <span className="leading-relaxed">{r.text}</span>
                {r.tip && (
                  <span className="flex items-start gap-1.5 text-sm text-muted-foreground">
                    <Lightbulb className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                    {r.tip}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {person.strengths.length > 0 && (
        <section className="flex flex-col gap-3 rounded-xl border bg-card p-5" aria-labelledby="good-heading">
          <h3 id="good-heading" className="flex items-center gap-2 font-semibold">
            <CheckCircle2 className="size-4 text-primary" aria-hidden="true" />
            Doing well
          </h3>
          <ul className="flex flex-wrap gap-2">
            {person.strengths.map((s) => (
              <li key={s} className="rounded-full border px-3 py-1 text-sm">
                {s}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="flex flex-col gap-3 rounded-xl border bg-card p-5" aria-labelledby="breakdown-heading">
        <h3 id="breakdown-heading" className="font-semibold">
          Score breakdown
        </h3>
        <ul className="flex flex-col gap-4">
          {person.metrics.map((m) => (
            <li key={m.key} className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="font-medium">{m.label}</span>
                <span className="text-right text-muted-foreground">{m.value}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                {m.score !== null && (
                  <div className={cn("h-full rounded-full", BAND_BG[bandFor(m.score)])} style={{ width: `${Math.max(m.score, 3)}%` }} />
                )}
              </div>
              <span className="text-xs text-muted-foreground">
                {m.score === null ? "Not counted this month (no data)" : `${m.score} / 100`}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
