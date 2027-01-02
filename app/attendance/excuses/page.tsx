import { createServiceClient } from "@/lib/supabase/server"
import { getShellUser } from "@/lib/shell-user"
import { ctxCan, ctxCanAny, requireStaff } from "@/lib/rbac/context"
import { AppShell } from "@/components/app-shell"
import { ExcusesManager } from "@/components/excuses-manager"
import { EXCUSE_COLUMNS, type ExcuseRequest } from "@/lib/excuses"

export const metadata = { title: "Excuse requests · SHWURX Auto Service Center" }

export default async function ExcusesPage() {
  const ctx = await requireStaff()
  const canReview = ctxCanAny(ctx, ["attendance.view_all", "attendance.manage"])
  const canDecide = ctxCan(ctx, "attendance.manage")

  const svc = createServiceClient()
  const since = new Date(Date.now() - 90 * 86_400_000).toISOString().slice(0, 10)

  const [shellUser, mineRes, teamRes] = await Promise.all([
    getShellUser(),
    svc
      .from("hr_excuse_requests")
      .select(EXCUSE_COLUMNS)
      .eq("user_id", ctx.userId)
      .gte("work_date", since)
      .order("work_date", { ascending: false })
      .limit(100),
    canReview
      ? svc
          .from("hr_excuse_requests")
          .select(EXCUSE_COLUMNS)
          .neq("user_id", ctx.userId)
          .neq("status", "cancelled")
          .gte("work_date", since)
          .order("created_at", { ascending: false })
          .limit(300)
      : Promise.resolve({ data: [] as ExcuseRequest[] }),
  ])

  const team = (teamRes.data ?? []) as ExcuseRequest[]
  const ids = [...new Set(team.map((r) => r.user_id))]
  const namesRes = ids.length ? await svc.from("profiles").select("id, full_name").in("id", ids) : { data: [] }
  const names: Record<string, string> = {}
  for (const p of (namesRes.data ?? []) as { id: string; full_name: string | null }[]) {
    names[p.id] = p.full_name ?? "Unnamed"
  }

  return (
    <AppShell user={shellUser}>
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 md:px-8">
        <ExcusesManager
          mine={(mineRes.data ?? []) as ExcuseRequest[]}
          team={team}
          names={names}
          canReview={canReview}
          canDecide={canDecide}
        />
      </div>
    </AppShell>
  )
}
