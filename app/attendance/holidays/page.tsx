import { redirect } from "next/navigation"
import { createServiceClient } from "@/lib/supabase/server"
import { getShellUser } from "@/lib/shell-user"
import { ctxCan, ctxCanAny, requireStaff } from "@/lib/rbac/context"
import { ROLE_TEAMS } from "@/lib/rbac/roles"
import { AppShell } from "@/components/app-shell"
import { HolidaysManager } from "@/components/holidays-manager"
import { HOLIDAY_COLUMNS, type Holiday } from "@/lib/holidays"

export const metadata = { title: "Holidays · SHWURX Auto Service Center" }

export default async function HolidaysPage() {
  const ctx = await requireStaff()
  if (!ctxCanAny(ctx, ["attendance.view_all", "attendance.manage"])) redirect("/attendance")
  const canManage = ctxCan(ctx, "attendance.manage")

  const svc = createServiceClient()
  const [shellUser, holidaysRes, staffRes] = await Promise.all([
    getShellUser(),
    svc.from("hr_holidays").select(HOLIDAY_COLUMNS).is("archived_at", null).order("start_date", { ascending: false }).limit(300),
    svc
      .from("profiles")
      .select("id, full_name")
      .eq("is_active", true)
      .not("role", "in", "(customer,owner,marketing)")
      .not("full_name", "is", null)
      .order("full_name"),
  ])

  return (
    <AppShell user={shellUser}>
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 md:px-8">
        <HolidaysManager
          holidays={(holidaysRes.data ?? []) as Holiday[]}
          staff={(staffRes.data ?? []).map((s: { id: string; full_name: string }) => ({ id: s.id, name: s.full_name }))}
          departments={ROLE_TEAMS.map((t) => ({ value: t.value, label: t.label }))}
          canManage={canManage}
        />
      </div>
    </AppShell>
  )
}
