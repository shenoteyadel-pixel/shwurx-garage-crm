import { NextResponse } from "next/server"
import { getSessionContext } from "@/lib/rbac/context"
import { loadTeamPerformance } from "@/lib/team-performance-data"
import { canSeeTeamPerformance } from "@/lib/team-performance-access"

export async function GET() {
  const ctx = await getSessionContext()
  if (!ctx || !ctx.isActive || !ctx.isStaff) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  if (canSeeTeamPerformance(ctx.role)) {
    const team = await loadTeamPerformance()
    const counts = { high: 0, medium: 0, low: 0 }
    for (const p of team.people) if (p.band) counts[p.band]++
    const low = team.people.filter((p) => p.band === "low").map((p) => p.name)
    return NextResponse.json({ kind: "team", counts, low }, { headers: { "Cache-Control": "private, no-store" } })
  }

  const { people } = await loadTeamPerformance({ userId: ctx.userId })
  const me = people[0]
  if (!me) return NextResponse.json({ kind: "none" })
  return NextResponse.json(
    { kind: "self", score: me.score, band: me.band, reason: me.reasons[0]?.text ?? null },
    { headers: { "Cache-Control": "private, no-store" } },
  )
}
