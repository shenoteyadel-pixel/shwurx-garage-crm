import Link from "next/link"
import { redirect } from "next/navigation"
import { AppShell } from "@/components/app-shell"
import { getShellUser } from "@/lib/shell-user"
import { requireStaff } from "@/lib/rbac/context"
import { loadTeamPerformance } from "@/lib/team-performance-data"
import { canSeeTeamPerformance } from "@/lib/team-performance-access"
import { BandBadge, PerformanceMeter } from "@/components/performance/performance-meter"
import { MonthNav } from "@/components/performance/month-nav"

export const metadata = { title: "Team Performance · SHWURX Auto Service Center" }

export default async function TeamPerformancePage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const ctx = await requireStaff()
  if (!canSeeTeamPerformance(ctx.role)) redirect("/denied?from=Team%20Performance")
  const user = await getShellUser()
  const { month } = await searchParams
  const data = await loadTeamPerformance({ month })

  const counts = { high: 0, medium: 0, low: 0 }
  for (const p of data.people) if (p.band) counts[p.band]++

  return (
    <AppShell user={user}>
      <div className="mx-auto flex max-w-6xl flex-col gap-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">Team performance</h1>
            <p className="text-sm text-muted-foreground">
              {`${counts.high} high · ${counts.medium} medium · ${counts.low} low · ${data.openDays} working days so far`}
            </p>
          </div>
          <MonthNav month={data.month} basePath="/performance/team" />
        </header>

        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.people.map((p) => (
            <li key={p.userId}>
              <Link
                href={`/performance/team/${p.userId}?month=${data.month}`}
                className="flex h-full flex-col gap-3 rounded-xl border bg-card p-5 transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-primary"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-col">
                    <span className="truncate font-semibold">{p.name}</span>
                    <span className="truncate text-sm text-muted-foreground">{p.jobTitle || p.roleLabel}</span>
                  </div>
                  <BandBadge band={p.band} />
                </div>
                <PerformanceMeter score={p.score} band={p.band} className="self-center" />
                <p className="line-clamp-2 text-sm leading-relaxed text-muted-foreground">
                  {p.band === null
                    ? "Not enough work recorded yet."
                    : p.reasons[0]?.text ?? "No problems this month."}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </AppShell>
  )
}
