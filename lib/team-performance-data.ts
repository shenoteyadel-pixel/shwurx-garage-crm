import "server-only"
import { createServiceClient } from "@/lib/supabase/server"
import { monthRange } from "@/lib/addon-month"
import { roleLabel } from "@/lib/rbac/roles"
import { buildScorecards } from "@/lib/advisor-performance"
import {
  loadApprovals,
  loadCollections,
  loadPerformanceSettings,
  loadReviewRequests,
  loadTargets,
} from "@/lib/advisor-performance-data"
import {
  finalize,
  pct,
  plural,
  roleGroup,
  scoreDown,
  scoreUp,
  type Metric,
  type PersonScore,
} from "@/lib/team-performance"

const EXCLUDED_ROLES = new Set(["owner", "customer", "viewer"])
const NO_FAULT = new Set(["customer", "none"])
const DEFAULT_LEAD_DAYS = 2
const DAY_MS = 86_400_000

type Count = Map<string, number>
const bump = (m: Count, id: string | null | undefined, n = 1) => {
  if (id) m.set(id, (m.get(id) ?? 0) + n)
}

export interface TeamPerformance {
  month: string
  openDays: number
  people: PersonScore[]
}

/**
 * Scores every active staff member for one month. Relative metrics (e.g. tasks
 * finished) compare against the best person in the same role group, so the whole
 * team is always loaded; pass `userId` to return only that person.
 */
export async function loadTeamPerformance(opts: { month?: string; userId?: string } = {}): Promise<TeamPerformance> {
  const range = monthRange(opts.month)
  const svc = createServiceClient()
  const nowIso = new Date().toISOString()

  const [profilesRes, attendanceRes, doneTasksRes, overdueTasksRes, comebacksRes, deliveredRes, releasedRes, returnedRes] =
    await Promise.all([
      svc.from("profiles").select("id, full_name, role, job_title, is_active").neq("role", "customer"),
      svc.from("attendance").select("user_id, work_date, status").gte("work_date", range.from).lt("work_date", range.to),
      svc
        .from("technician_tasks")
        .select("technician_id, job_id, deadline, completed_at, rework_count, worked_seconds, estimated_hours")
        .gte("completed_at", range.from)
        .lt("completed_at", range.to),
      svc
        .from("technician_tasks")
        .select("technician_id, job_id, deadline")
        .is("completed_at", null)
        .gte("deadline", range.from)
        .lt("deadline", range.to < nowIso ? range.to : nowIso),
      svc
        .from("jobs")
        .select("id, comeback_of, comeback_responsibility, comeback_technician_id, comeback_advisor_id")
        .not("comeback_of", "is", null)
        .is("deleted_at", null)
        .gte("created_at", range.from)
        .lt("created_at", range.to),
      svc
        .from("jobs")
        .select("id, master_technician_id")
        .is("deleted_at", null)
        .not("master_technician_id", "is", null)
        .gte("paid_at", range.from)
        .lt("paid_at", range.to),
      svc
        .from("parts_requests")
        .select("released_by, created_at, released_at, lead_time_days")
        .is("deleted_at", null)
        .gte("released_at", range.from)
        .lt("released_at", range.to),
      svc
        .from("parts_requests")
        .select("released_by")
        .is("deleted_at", null)
        .gte("returned_at", range.from)
        .lt("returned_at", range.to),
    ])

  const staff = (profilesRes.data ?? []).filter(
    (p) => p.is_active !== false && !EXCLUDED_ROLES.has(String(p.role)),
  )

  const attendance = attendanceRes.data ?? []
  const openDays = new Set(attendance.map((a) => a.work_date)).size
  const daysAt: Count = new Map()
  const lateDays: Count = new Map()
  for (const a of attendance) {
    bump(daysAt, a.user_id)
    if (a.status === "late") bump(lateDays, a.user_id)
  }

  const doneTasks = doneTasksRes.data ?? []
  const overdueTasks = overdueTasksRes.data ?? []

  // Which jobs each lead ran, so their team's task timing counts towards them.
  const taskJobIds = [...new Set([...doneTasks, ...overdueTasks].map((t) => t.job_id).filter(Boolean))] as string[]
  const leadOfJob = new Map<string, string>()
  if (taskJobIds.length) {
    const { data } = await svc.from("jobs").select("id, master_technician_id").in("id", taskJobIds)
    for (const j of data ?? []) if (j.master_technician_id) leadOfJob.set(j.id, j.master_technician_id)
  }

  type Timing = { done: number; withDeadline: number; onTime: number; overdueOpen: number; rework: number; worked: number; estimated: number }
  const blank = (): Timing => ({ done: 0, withDeadline: 0, onTime: 0, overdueOpen: 0, rework: 0, worked: 0, estimated: 0 })
  const techTiming = new Map<string, Timing>()
  const leadTiming = new Map<string, Timing>()
  const timingFor = (m: Map<string, Timing>, id: string) => {
    if (!m.has(id)) m.set(id, blank())
    return m.get(id) as Timing
  }
  for (const t of doneTasks) {
    const targets: Timing[] = []
    if (t.technician_id) targets.push(timingFor(techTiming, t.technician_id))
    const lead = t.job_id ? leadOfJob.get(t.job_id) : undefined
    if (lead) targets.push(timingFor(leadTiming, lead))
    for (const s of targets) {
      s.done++
      if (t.deadline) {
        s.withDeadline++
        if (String(t.completed_at) <= String(t.deadline)) s.onTime++
      }
      if ((t.rework_count ?? 0) > 0) s.rework++
      if ((t.worked_seconds ?? 0) > 0 && Number(t.estimated_hours) > 0) {
        s.worked += Number(t.worked_seconds)
        s.estimated += Number(t.estimated_hours) * 3600
      }
    }
  }
  for (const t of overdueTasks) {
    if (t.technician_id) timingFor(techTiming, t.technician_id).overdueOpen++
    const lead = t.job_id ? leadOfJob.get(t.job_id) : undefined
    if (lead) timingFor(leadTiming, lead).overdueOpen++
  }

  const comebacks = (comebacksRes.data ?? []).filter((c) => !NO_FAULT.has(String(c.comeback_responsibility ?? "none")))
  const techComebacks: Count = new Map()
  const advisorComebacks: Count = new Map()
  const leadComebacks: Count = new Map()
  const originalIds = [...new Set(comebacks.map((c) => c.comeback_of).filter(Boolean))] as string[]
  const originalLead = new Map<string, string>()
  if (originalIds.length) {
    const { data } = await svc.from("jobs").select("id, master_technician_id").in("id", originalIds)
    for (const j of data ?? []) if (j.master_technician_id) originalLead.set(j.id, j.master_technician_id)
  }
  for (const c of comebacks) {
    const r = String(c.comeback_responsibility)
    if (r === "technician" || r === "both") bump(techComebacks, c.comeback_technician_id)
    if (r === "advisor" || r === "both") bump(advisorComebacks, c.comeback_advisor_id)
    if (r !== "parts" && r !== "advisor") bump(leadComebacks, originalLead.get(String(c.comeback_of)))
  }

  const jobsLed: Count = new Map()
  for (const j of deliveredRes.data ?? []) bump(jobsLed, j.master_technician_id)

  const partsReleased: Count = new Map()
  const partsLate: Count = new Map()
  for (const p of releasedRes.data ?? []) {
    if (!p.released_by) continue
    bump(partsReleased, p.released_by)
    const allowed = (Number(p.lead_time_days) > 0 ? Number(p.lead_time_days) : DEFAULT_LEAD_DAYS) * DAY_MS
    if (new Date(p.released_at).getTime() - new Date(p.created_at).getTime() > allowed) bump(partsLate, p.released_by)
  }
  const partsReturned: Count = new Map()
  for (const p of returnedRes.data ?? []) bump(partsReturned, p.released_by)

  const advisors = staff.filter((p) => roleGroup(String(p.role)) === "advisor")
  const advisorCards = advisors.length ? await loadAdvisorCards(advisors, range) : new Map<string, AdvisorCard>()

  const groupMax = (group: string, m: Count | Map<string, Timing>, pick?: (t: Timing) => number) =>
    Math.max(
      0,
      ...staff
        .filter((p) => roleGroup(String(p.role)) === group)
        .map((p) => {
          const v = m.get(p.id)
          if (v === undefined) return 0
          return typeof v === "number" ? v : (pick as (t: Timing) => number)(v)
        }),
    )
  const topTechTasks = groupMax("technician", techTiming, (t) => t.done)
  const topLeadJobs = groupMax("lead", jobsLed)

  const people = staff.map((p) => {
    const role = String(p.role)
    const group = roleGroup(role)
    const metrics: Metric[] = [...attendanceMetrics(daysAt.get(p.id) ?? 0, lateDays.get(p.id) ?? 0, openDays, group)]

    if (group === "technician") {
      const t = techTiming.get(p.id) ?? blank()
      metrics.push(
        {
          key: "tasks",
          label: "Tasks finished",
          value: plural(t.done, "task"),
          score: topTechTasks > 0 ? scoreUp(t.done, topTechTasks * 0.8) : null,
          weight: 20,
          reason: `Finished ${plural(t.done, "task")} this month; the busiest technician finished ${topTechTasks}.`,
          tip: "Ask your master technician for more tasks when you are free.",
        },
        onTimeMetric(t, 20),
        reworkMetric(t, 10),
        comebackMetric(techComebacks.get(p.id) ?? 0, 15, "Cars came back because the repair was not right"),
        efficiencyMetric(t, 10),
      )
    } else if (group === "lead") {
      const t = leadTiming.get(p.id) ?? blank()
      const led = jobsLed.get(p.id) ?? 0
      metrics.push(
        {
          key: "jobs_led",
          label: "Jobs delivered",
          value: plural(led, "job"),
          score: topLeadJobs > 0 ? scoreUp(led, topLeadJobs * 0.8) : null,
          weight: 20,
          reason: `Delivered ${plural(led, "job")} you led; the top lead delivered ${topLeadJobs}.`,
          tip: "Close finished jobs quickly so they move to delivery.",
        },
        { ...onTimeMetric(t, 25), label: "Team tasks on time" },
        comebackMetric(leadComebacks.get(p.id) ?? 0, 15, "Cars from jobs you led came back"),
      )
    } else if (group === "advisor") {
      const a = advisorCards.get(p.id)
      metrics.push(
        {
          key: "sales",
          label: "Sales target",
          value: a ? `${Math.round(a.mainPercent)}% of AED ${a.mainTarget.toLocaleString()}` : "No target",
          score: a && a.mainTarget > 0 ? scoreUp(a.mainPercent / 100, 1) : null,
          weight: 35,
          reason: a
            ? `Reached ${Math.round(a.mainPercent)}% of the sales target (AED ${Math.round(a.mainAchieved).toLocaleString()} of ${a.mainTarget.toLocaleString()}).`
            : undefined,
          tip: "Follow up open quotations and offer add-ons on every job.",
        },
        {
          key: "reviews",
          label: "Google reviews",
          value: a ? `${a.reviews} of ${a.reviewTarget}` : "0",
          score: a && a.reviewTarget > 0 ? scoreUp(a.reviews / a.reviewTarget, 1) : null,
          weight: 10,
          reason: a ? `Got ${plural(a.reviews, "verified review")} out of a target of ${a.reviewTarget}.` : undefined,
          tip: "Send the review link to every happy customer at delivery.",
        },
        comebackMetric(advisorComebacks.get(p.id) ?? 0, 15, "Cars came back because of a missed item or wrong diagnosis"),
      )
    } else if (group === "parts") {
      const released = partsReleased.get(p.id) ?? 0
      const late = partsLate.get(p.id) ?? 0
      const returned = partsReturned.get(p.id) ?? 0
      metrics.push(
        {
          key: "parts_speed",
          label: "Parts on time",
          value: released ? `${released - late} of ${released}` : "No parts released",
          score: released ? scoreUp((released - late) / released, 0.9) : null,
          weight: 30,
          reason: `${plural(late, "part")} took longer than the promised time (out of ${released}).`,
          tip: "Order early and update the expected date when a supplier is late.",
        },
        {
          key: "parts_returns",
          label: "Parts returned",
          value: released ? `${returned} of ${released}` : "0",
          score: released ? scoreDown(returned / released, 0.15) : null,
          weight: 25,
          reason: `${plural(returned, "part")} came back as wrong or faulty.`,
          tip: "Check the part number and VIN with the technician before ordering.",
        },
      )
    }

    return finalize({
      userId: p.id,
      name: p.full_name || "Unnamed",
      role,
      roleLabel: roleLabel(role),
      jobTitle: p.job_title ?? null,
      group,
      metrics,
    })
  })

  people.sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.name.localeCompare(b.name))
  return {
    month: range.month,
    openDays,
    people: opts.userId ? people.filter((p) => p.userId === opts.userId) : people,
  }
}

function attendanceMetrics(present: number, late: number, openDays: number, group: string): Metric[] {
  const onlyAttendance = group === "general"
  const missed = Math.max(0, openDays - present)
  return [
    {
      key: "attendance",
      label: "Days at work",
      value: openDays ? `${present} of ${openDays} days` : "No days yet",
      score: openDays ? scoreUp(present / openDays, 0.9) : null,
      weight: onlyAttendance ? 60 : 15,
      reason: `Missed ${plural(missed, "working day")} out of ${openDays} this month.`,
      tip: "Tell your manager in advance when you need a day off.",
    },
    {
      key: "punctuality",
      label: "On time arrival",
      value: present ? `${present - late} of ${present} days` : "No check-ins",
      score: present ? scoreDown(late / present, 0.3) : null,
      weight: onlyAttendance ? 40 : 10,
      reason: `Arrived late ${plural(late, "day")} out of ${present} (${pct(present ? late / present : 0)}).`,
      tip: "Check in before your shift start time.",
    },
  ]
}

type TaskTiming = { done: number; withDeadline: number; onTime: number; overdueOpen: number; rework: number; worked: number; estimated: number }

function onTimeMetric(t: TaskTiming, weight: number): Metric {
  const total = t.withDeadline + t.overdueOpen
  const late = total - t.onTime
  return {
    key: "on_time",
    label: "Tasks on time",
    value: total ? `${t.onTime} of ${total}` : "No deadlines",
    score: total ? scoreUp(t.onTime / total, 0.9) : null,
    weight,
    reason: `${plural(late, "task")} finished after the deadline or ${t.overdueOpen === 1 ? "is" : "are"} still overdue (out of ${total}).`,
    tip: "Tell your lead early if a task needs more time or a part is missing.",
  }
}

function reworkMetric(t: TaskTiming, weight: number): Metric {
  return {
    key: "rework",
    label: "Work done right first time",
    value: t.done ? `${t.done - t.rework} of ${t.done}` : "No tasks",
    score: t.done ? scoreDown(t.rework / t.done, 0.2) : null,
    weight,
    reason: `${plural(t.rework, "task")} had to be redone after QC.`,
    tip: "Run through the task checklist before marking it done.",
  }
}

function efficiencyMetric(t: TaskTiming, weight: number): Metric {
  const ratio = t.worked > 0 ? t.estimated / t.worked : 0
  const hrs = (s: number) => Math.round((s / 3600) * 10) / 10
  return {
    key: "efficiency",
    label: "Time vs estimate",
    value: t.worked ? `${hrs(t.worked)} h for ${hrs(t.estimated)} h estimated` : "No timed tasks",
    score: t.worked ? scoreUp(ratio, 1) : null,
    weight,
    reason: `Took ${hrs(t.worked)} hours for work estimated at ${hrs(t.estimated)} hours.`,
    tip: "Pause the timer when you stop work, and flag tasks that were under-estimated.",
  }
}

function comebackMetric(count: number, weight: number, why: string): Metric {
  return {
    key: "comebacks",
    label: "Comebacks",
    value: count ? plural(count, "car") : "None",
    score: Math.max(0, 100 - count * 34),
    weight,
    reason: `${why}: ${plural(count, "car")} this month.`,
    tip: "Road-test and double-check the customer complaint before delivery.",
  }
}

interface AdvisorCard {
  mainPercent: number
  mainTarget: number
  mainAchieved: number
  reviews: number
  reviewTarget: number
}

async function loadAdvisorCards(
  advisors: { id: string; full_name: string | null }[],
  range: { from: string; to: string },
): Promise<Map<string, AdvisorCard>> {
  const settings = await loadPerformanceSettings()
  const [collections, targets, approvals, reviews] = await Promise.all([
    loadCollections({ from: range.from, toExclusive: range.to, buckets: settings.buckets }),
    loadTargets({ fromMonth: range.from, toMonth: range.from }),
    loadApprovals({ fromMonth: range.from, toMonth: range.from }),
    loadReviewRequests({ from: range.from, toExclusive: range.to }),
  ])
  const verifiedByAdvisor = new Map<string, number>()
  for (const r of reviews) if (r.verified_at && r.mentions_advisor && r.advisor_id) bump(verifiedByAdvisor, r.advisor_id)

  const cards = buildScorecards({
    advisors: advisors.map((a) => ({ id: a.id, name: a.full_name ?? "" })),
    rows: collections.rows,
    verifiedByAdvisor,
    targets,
    approvals,
    defaults: settings.defaults,
  })
  return new Map(
    cards.map((c) => {
      const reviewCard = c.cards.find((x) => x.category === "reviews")
      return [
        c.advisorId,
        {
          mainPercent: c.mainPercent,
          mainTarget: c.mainTarget,
          mainAchieved: c.mainAchieved,
          reviews: verifiedByAdvisor.get(c.advisorId) ?? 0,
          reviewTarget: reviewCard?.hasTarget ? reviewCard.target : settings.defaults.reviews,
        },
      ]
    }),
  )
}
