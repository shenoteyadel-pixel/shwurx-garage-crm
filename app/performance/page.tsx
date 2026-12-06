import { AppShell } from "@/components/app-shell"
import { getShellUser } from "@/lib/shell-user"
import { requireStaff } from "@/lib/rbac/context"
import { loadTeamPerformance } from "@/lib/team-performance-data"
import { PersonPerformance } from "@/components/performance/person-performance"
import { MonthNav } from "@/components/performance/month-nav"

export const metadata = { title: "My Performance Meter · SHWURX Auto Service Center" }

export default async function PerformancePage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const ctx = await requireStaff()
  const user = await getShellUser()
  const { month } = await searchParams
  const data = await loadTeamPerformance({ month, userId: ctx.userId })
  const me = data.people[0]

  return (
    <AppShell user={user}>
      <div className="mx-auto flex max-w-3xl flex-col gap-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">My performance</h1>
            <p className="text-sm text-muted-foreground">Only you and the owner can see this.</p>
          </div>
          <MonthNav month={data.month} basePath="/performance" />
        </header>
        {me ? (
          <PersonPerformance person={me} self />
        ) : (
          <p className="rounded-xl border bg-card p-6 text-muted-foreground">
            Performance is tracked for workshop, front office and parts staff.
          </p>
        )}
      </div>
    </AppShell>
  )
}
