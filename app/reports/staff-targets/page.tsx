import { redirect } from "next/navigation"
import { getShellUser } from "@/lib/shell-user"
import { AppShell } from "@/components/app-shell"
import { createServiceClient } from "@/lib/supabase/server"
import { StaffTargetsClient, type TargetRow } from "@/components/staff-targets-client"
import type { TargetKind } from "@/lib/actions-targets"
import { loadComebackDeductions, loadMasterWork, loadSectionWork } from "@/lib/target-progress"
import { departmentCommission, targetCommission } from "@/lib/salary-statement"
import { applyMonthTargets } from "@/lib/target-months"

export const metadata = { title: "Staff Targets · SHWURX Auto Service Center" }

function monthBounds(month: string | undefined) {
  const now = new Date()
  const valid = month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month)
  const [y, m] = valid ? month!.split("-").map(Number) : [now.getFullYear(), now.getMonth() + 1]
  const pad = (n: number) => String(n).padStart(2, "0")
  const lastDay = new Date(y, m, 0).getDate()
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${pad(m + 1)}-01`
  return { month: `${y}-${pad(m)}`, from: `${y}-${pad(m)}-01`, to: `${y}-${pad(m)}-${pad(lastDay)}`, next }
}

type Acc = { total: number; count: number }

function add(map: Map<string, Acc>, id: string | null, amount: unknown) {
  if (!id) return
  const row = map.get(id) ?? { total: 0, count: 0 }
  row.total += Number(amount) || 0
  row.count += 1
  map.set(id, row)
}

export default async function StaffTargetsPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const user = await getShellUser()
  if (user.role !== "owner") redirect("/denied?from=Staff%20Targets")

  const { month, from, to, next } = monthBounds((await searchParams).month)
  const svc = createServiceClient()

  const [purchasesRes, salesRes, staffRes, targetsRes, comebackCuts, section] = await Promise.all([
    svc
      .from("supplier_invoices")
      .select("created_by, total")
      .eq("status", "confirmed")
      .is("deleted_at", null)
      .or(`and(invoice_date.gte.${from},invoice_date.lte.${to}),and(invoice_date.is.null,created_at.gte.${from},created_at.lt.${next})`),
    svc
      .from("invoices")
      .select("total, jobs(advisor_id, technician_id, comeback_of)")
      .neq("status", "cancelled")
      .gte("issue_date", from)
      .lte("issue_date", to),
    svc.from("profiles").select("id, full_name, role, job_title, is_active").neq("role", "customer"),
    svc.from("staff_targets").select("user_id, kind, monthly_target, commission_percent"),
    loadComebackDeductions(svc, from, next),
    loadSectionWork(svc, from, to),
  ])

  const { data: workshopRows } = await svc
    .from("workshop_targets")
    .select("month, revenue_target")
    .lte("month", month)
    .order("month", { ascending: false })
    .limit(1)
  const latest = workshopRows?.[0]
  const workshopTarget = latest
    ? { amount: Number(latest.revenue_target) || 0, fromMonth: latest.month as string }
    : null

  let workshopRevenue = 0
  let workshopInvoices = 0
  for (const r of salesRes.data ?? []) {
    workshopRevenue += Number(r.total) || 0
    workshopInvoices += 1
  }

  const purchases = new Map<string, Acc>()
  for (const r of purchasesRes.data ?? []) add(purchases, r.created_by, r.total)

  const sales = new Map<string, Acc>()
  const technicianWork = new Map<string, Acc>()
  for (const r of (salesRes.data ?? []) as unknown as {
    total: number | null
    jobs: { advisor_id: string | null; technician_id: string | null; comeback_of: string | null } | null
  }[]) {
    if (r.jobs?.comeback_of) continue
    add(sales, r.jobs?.advisor_id ?? null, r.total)
    add(technicianWork, r.jobs?.technician_id ?? null, r.total)
  }

  const staff = (staffRes.data ?? []).map((p) => ({
    id: p.id as string,
    name: (p.full_name as string | null) || "Unnamed",
    title: (p.job_title as string | null) || (p.role as string),
    role: p.role as string,
    active: p.is_active !== false,
  }))
  const staffById = new Map(staff.map((s) => [s.id, s]))

  const targets: Record<TargetKind, Map<string, number>> = {
    purchase: new Map(),
    sales: new Map(),
    technician: new Map(),
    department: new Map(),
    master: new Map(),
  }
  const commissions: Record<TargetKind, Map<string, number>> = {
    purchase: new Map(),
    sales: new Map(),
    technician: new Map(),
    department: new Map(),
    master: new Map(),
  }
  const monthTargets = await applyMonthTargets(
    svc,
    (targetsRes.data ?? []).filter((t) => t.kind !== "addon"),
    month,
  )
  for (const t of monthTargets) {
    targets[t.kind as TargetKind]?.set(t.user_id, Number(t.monthly_target) || 0)
    commissions[t.kind as TargetKind]?.set(t.user_id, Number(t.commission_percent) || 0)
  }

  const sectionTotal = Math.round((section.programming + section.electrical) * 100) / 100
  const departmentRows: TargetRow[] = [...targets.department.keys()].map((id) => {
    const s = staffById.get(id)
    const commission = commissions.department.get(id) ?? 0
    return {
      userId: id,
      name: s?.name ?? "Former staff",
      title: s?.title ?? "",
      total: sectionTotal,
      count: section.count,
      target: targets.department.get(id) ?? 0,
      commission,
      note: `Programming ${section.programming.toLocaleString("en-US")} · Electrical ${section.electrical.toLocaleString("en-US")} · Commission earned ${departmentCommission(section.programming, commission).toLocaleString("en-US")} AED`,
    }
  })

  const masterIds = [
    ...new Set([
      ...staff.filter((s) => s.active && s.role === "master_technician").map((s) => s.id),
      ...targets.master.keys(),
    ]),
  ]
  const master = masterIds.length ? await loadMasterWork(svc, from, to, next, masterIds) : null
  const teamTechTargets = [...targets.technician.values()].reduce((t, v) => t + v, 0)
  const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 })
  const masterRows: TargetRow[] = masterIds.map((id) => {
    const s = staffById.get(id)
    const gross = master?.labour ?? 0
    const cut = master?.comebackCut ?? 0
    const net = Math.max(0, gross - cut)
    const target = targets.master.get(id) ?? 0
    const percent = commissions.master.get(id) ?? 0
    const own = master?.own.get(id)
    const above = Math.max(0, net - target)
    return {
      userId: id,
      name: s?.name ?? "Former staff",
      title: s?.title ?? "",
      total: net,
      gross,
      comebackDeduction: cut,
      comebacks: master?.comebacks ?? 0,
      count: master?.count ?? 0,
      target,
      commission: percent,
      note: [
        `His own cars: ${own?.count ?? 0} jobs · ${fmt(own?.labour ?? 0)} AED labour (included in the team total)`,
        target > 0
          ? `Above target: ${fmt(above)} AED → commission ${fmt(targetCommission(target, net, percent))} AED`
          : "Set a target to start earning commission on labour above it",
        teamTechTargets > 0 ? `Technicians' targets combined: ${fmt(teamTechTargets)} AED` : null,
      ]
        .filter(Boolean)
        .join(" · "),
    }
  })

  function rows(kind: Exclude<TargetKind, "department" | "master">, totals: Map<string, Acc>): TargetRow[] {
    const cuts = kind === "purchase" ? new Map<string, Acc>() : comebackCuts[kind]
    const ids = new Set([...totals.keys(), ...targets[kind].keys(), ...cuts.keys()])
    return [...ids]
      .map((id) => {
        const s = staffById.get(id)
        const gross = totals.get(id)?.total ?? 0
        const cut = cuts.get(id)
        return {
          userId: id,
          name: s?.name ?? "Former staff",
          title: s?.title ?? "",
          total: Math.max(0, gross - (cut?.total ?? 0)),
          gross,
          comebackDeduction: cut?.total ?? 0,
          comebacks: cut?.count ?? 0,
          count: totals.get(id)?.count ?? 0,
          target: targets[kind].get(id) ?? 0,
          commission: commissions[kind].get(id) ?? 0,
        }
      })
      .sort((a, b) => b.total - a.total)
  }

  return (
    <AppShell user={user}>
      <StaffTargetsClient
        month={month}
        workshop={{ target: workshopTarget, revenue: workshopRevenue, invoices: workshopInvoices }}
        purchasers={rows("purchase", purchases)}
        advisors={rows("sales", sales)}
        technicians={rows("technician", technicianWork)}
        masters={masterRows}
        departments={departmentRows}
        staff={staff.filter((s) => s.active).map(({ id, name }) => ({ id, name }))}
      />
    </AppShell>
  )
}
