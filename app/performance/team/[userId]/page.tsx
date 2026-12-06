import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import { AppShell } from "@/components/app-shell"
import { getShellUser } from "@/lib/shell-user"
import { requireStaff } from "@/lib/rbac/context"
import { loadTeamPerformance } from "@/lib/team-performance-data"
import { canSeeTeamPerformance } from "@/lib/team-performance-access"
import { PersonPerformance } from "@/components/performance/person-performance"
import { MonthNav } from "@/components/performance/month-nav"

export const metadata = { title: "Staff Performance · SHWURX Auto Service Center" }

export default async function StaffPerformancePage({
  params,
  searchParams,
}: {
  params: Promise<{ userId: string }>
  searchParams: Promise<{ month?: string }>
}) {
  const ctx = await requireStaff()
  if (!canSeeTeamPerformance(ctx.role)) redirect("/denied?from=Team%20Performance")
  const user = await getShellUser()
  const [{ userId }, { month }] = await Promise.all([params, searchParams])
  const data = await loadTeamPerformance({ month, userId })
  const person = data.people[0]
  if (!person) notFound()

  return (
    <AppShell user={user}>
      <div className="mx-auto flex max-w-3xl flex-col gap-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href={`/performance/team?month=${data.month}`}
            className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Team performance
          </Link>
          <MonthNav month={data.month} basePath={`/performance/team/${userId}`} />
        </header>
        <PersonPerformance person={person} self={false} />
      </div>
    </AppShell>
  )
}
