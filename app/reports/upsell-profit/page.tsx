import { getShellUser } from "@/lib/shell-user"
import { AppShell } from "@/components/app-shell"
import { requirePageAccess } from "@/lib/rbac/context"
import { createServiceClient } from "@/lib/supabase/server"
import { loadLedger, openAddonJobIds, syncAddonSales } from "@/lib/addon-sales-data"
import { dayRange, presetRanges } from "@/lib/addon-month"
import { UpsellProfitReport, type ProfitGroup, type ExtraGroup } from "@/components/upsell-profit-report"

export const metadata = { title: "Upsell Profit · SHWURX Auto Service Center" }

const SOLD = new Set(["approved", "completed"])
const EXTRA_LABEL: Record<string, string> = { pickup: "Pickup", delivery: "Delivery", washing: "Washing" }

function emptyGroup(key: string, label: string): ProfitGroup {
  return { key, label, count: 0, revenue: 0, cost: 0, profit: 0, commission: 0 }
}

function add(g: ProfitGroup, line: { netAmount: number; directCost: number; grossProfit: number; commission: number }, qty: number) {
  g.count += qty
  g.revenue += line.netAmount
  g.cost += line.directCost
  g.profit += line.grossProfit
  g.commission += line.commission
}

export default async function UpsellProfitPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; month?: string; advisor?: string }>
}) {
  await requirePageAccess(["reports.financial"], "Upsell Profit")
  const user = await getShellUser()
  const sp = await searchParams
  const range = dayRange(sp)
  const advisorFilter = sp.advisor && /^[0-9a-f-]{36}$/i.test(sp.advisor) ? sp.advisor : undefined

  await syncAddonSales(await openAddonJobIds())
  const svc = createServiceClient()
  const [rows, { data: extras }] = await Promise.all([
    loadLedger({ from: range.from, to: range.toExclusive, advisorId: advisorFilter }),
    svc
      .from("job_addons")
      .select("type, price, enabled, billable, created_at")
      .eq("enabled", true)
      .gte("created_at", range.from)
      .lt("created_at", range.toExclusive),
  ])

  const sold = rows.filter((r) => SOLD.has(r.status))
  const proposed = rows.filter((r) => r.status === "proposed")

  const total = emptyGroup("total", "Total")
  const byItem = new Map<string, ProfitGroup>()
  const byAdvisor = new Map<string, ProfitGroup>()
  for (const r of sold) {
    const qty = Number(r.quantity) || 1
    add(total, r.line, qty)
    const itemKey = r.catalog_id ?? r.name
    if (!byItem.has(itemKey)) byItem.set(itemKey, emptyGroup(itemKey, r.name))
    add(byItem.get(itemKey)!, r.line, qty)
    const advKey = r.advisor_id ?? "none"
    if (!byAdvisor.has(advKey)) byAdvisor.set(advKey, emptyGroup(advKey, r.advisor_name ?? "No advisor"))
    add(byAdvisor.get(advKey)!, r.line, qty)
  }

  const extraMap = new Map<string, ExtraGroup>()
  for (const e of extras ?? []) {
    if (e.billable === false) continue
    const key = e.type ?? "other"
    const g = extraMap.get(key) ?? { key, label: EXTRA_LABEL[key] ?? key, count: 0, revenue: 0 }
    g.count += 1
    g.revenue += Number(e.price) || 0
    extraMap.set(key, g)
  }

  const advisorOptions = new Map<string, string>()
  const { data: advisors } = await svc
    .from("profiles")
    .select("id, full_name")
    .eq("role", "service_advisor")
    .eq("is_active", true)
    .order("full_name")
  for (const a of advisors ?? []) advisorOptions.set(a.id, a.full_name ?? "Advisor")

  const byProfit = (a: ProfitGroup, b: ProfitGroup) => b.profit - a.profit

  return (
    <AppShell user={user}>
      <UpsellProfitReport
        range={{ from: range.from, to: range.to }}
        presets={presetRanges()}
        advisor={advisorFilter ?? ""}
        advisors={[...advisorOptions].map(([id, name]) => ({ id, name }))}
        total={total}
        pipeline={{ count: proposed.length, revenue: proposed.reduce((s, r) => s + r.line.netAmount, 0), profit: proposed.reduce((s, r) => s + r.line.grossProfit, 0) }}
        items={[...byItem.values()].sort(byProfit)}
        advisorGroups={[...byAdvisor.values()].sort(byProfit)}
        lines={sold.map((r) => ({
          id: r.id,
          date: r.created_at.slice(0, 10),
          job: r.job_number,
          jobId: r.job_id,
          customer: r.customer_name,
          item: r.name,
          advisor: r.advisor_name,
          revenue: r.line.netAmount,
          cost: r.line.directCost,
          profit: r.line.grossProfit,
          commission: r.line.commission,
        }))}
        extras={[...extraMap.values()].sort((a, b) => b.revenue - a.revenue)}
      />
    </AppShell>
  )
}
