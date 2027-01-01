import { redirect } from "next/navigation"
import { getShellUser } from "@/lib/shell-user"
import { AppShell } from "@/components/app-shell"
import { GrowthDashboard } from "@/components/growth/growth-dashboard"
import { canViewGrowth, loadGrowthData, parsePeriod } from "@/lib/growth/data"

export const metadata = {
  title: "Growth Intelligence · SHWURX Auto Service Center",
  robots: { index: false, follow: false },
}
export const dynamic = "force-dynamic"

export default async function GrowthPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await getShellUser()
  if (!canViewGrowth(user.role)) redirect("/denied?from=Growth%20Intelligence")

  const data = await loadGrowthData(parsePeriod((await searchParams).days))
  if (!data) redirect("/denied?from=Growth%20Intelligence")

  return (
    <AppShell user={user}>
      <div className="mx-auto max-w-5xl">
        <GrowthDashboard data={data} />
      </div>
    </AppShell>
  )
}
