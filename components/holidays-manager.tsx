"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { ArrowLeft, CalendarPlus, Pencil, Trash2 } from "lucide-react"
import { Badge, Button, Card, Field, Input, Select } from "@/components/ui"
import { archiveHoliday, saveHoliday, type HolidayInput } from "@/lib/actions-holidays"
import { HOLIDAY_KIND_LABEL, type Holiday, type HolidayKind, type HolidayScope } from "@/lib/holidays"

type Option = { value: string; label: string }

const EMPTY: HolidayInput = {
  name: "",
  kind: "public",
  start_date: "",
  end_date: "",
  scope: "company",
  departments: [],
  user_ids: [],
  paid: true,
  note: "",
}

function fmt(d: string) {
  return new Date(`${d}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
}

function dayCount(h: { start_date: string; end_date: string }) {
  return Math.round((Date.parse(h.end_date) - Date.parse(h.start_date)) / 86_400_000) + 1
}

export function HolidaysManager({
  holidays,
  staff,
  departments,
  canManage,
}: {
  holidays: Holiday[]
  staff: { id: string; name: string }[]
  departments: Option[]
  canManage: boolean
}) {
  const [form, setForm] = useState<HolidayInput | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  const staffName = new Map(staff.map((s) => [s.id, s.name]))
  const deptName = new Map(departments.map((d) => [d.value, d.label]))
  const today = new Date().toISOString().slice(0, 10)
  const upcoming = holidays.filter((h) => h.end_date >= today).sort((a, b) => a.start_date.localeCompare(b.start_date))
  const past = holidays.filter((h) => h.end_date < today)

  const set = <K extends keyof HolidayInput>(k: K, v: HolidayInput[K]) => setForm((f) => (f ? { ...f, [k]: v } : f))
  const toggle = (k: "departments" | "user_ids", v: string) =>
    setForm((f) => (f ? { ...f, [k]: f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v] } : f))

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!form) return
    setError(null)
    startTransition(async () => {
      const res = await saveHoliday(form)
      if (res.ok) setForm(null)
      else setError(res.error)
    })
  }

  function remove(h: Holiday) {
    const reason = window.prompt(`Why remove "${h.name}"? Attendance and payroll will be recalculated.`)
    if (reason === null) return
    startTransition(async () => {
      const res = await archiveHoliday(h.id, reason)
      if (!res.ok) window.alert(res.error)
    })
  }

  function appliesTo(h: Holiday) {
    if (h.scope === "company") return "Everyone"
    if (h.scope === "department") return h.departments.map((d) => deptName.get(d) ?? d).join(", ")
    return h.user_ids.map((u) => staffName.get(u) ?? "Former staff").join(", ")
  }

  function row(h: Holiday) {
    const n = dayCount(h)
    return (
      <li key={h.id} className="flex flex-col gap-3 py-4 md:flex-row md:items-center md:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-foreground">{h.name}</span>
            <Badge>{HOLIDAY_KIND_LABEL[h.kind]}</Badge>
            {!h.paid && <Badge className="text-amber-400">Unpaid</Badge>}
          </div>
          <p className="text-sm text-muted-foreground">
            {fmt(h.start_date)}
            {h.end_date !== h.start_date && ` – ${fmt(h.end_date)}`} · {n} {n === 1 ? "day" : "days"} · {appliesTo(h)}
          </p>
          {h.note && <p className="text-pretty text-sm text-muted-foreground">{h.note}</p>}
        </div>
        {canManage && (
          <div className="flex shrink-0 gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={pending}
              onClick={() => {
                setError(null)
                setForm({ ...h, note: h.note ?? "", reason: "" })
              }}
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
              Edit
            </Button>
            <Button variant="outline" size="sm" disabled={pending} onClick={() => remove(h)} aria-label={`Remove ${h.name}`}>
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        )}
      </li>
    )
  }

  return (
    <>
      <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="flex flex-col gap-2">
          <Link href="/attendance" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Attendance
          </Link>
          <h1 className="text-balance text-2xl font-semibold text-foreground">Holidays</h1>
          <p className="text-pretty text-sm leading-relaxed text-muted-foreground">
            Paid holidays are never counted as absent or late. Hours worked on a holiday are logged separately.
          </p>
        </div>
        {canManage && !form && (
          <Button
            onClick={() => {
              setError(null)
              setForm({ ...EMPTY })
            }}
          >
            <CalendarPlus className="h-4 w-4" aria-hidden="true" />
            Add holiday
          </Button>
        )}
      </header>

      {form && (
        <Card className="p-5">
          <form onSubmit={submit} className="flex flex-col gap-4">
            <h2 className="text-lg font-semibold text-foreground">{form.id ? "Edit holiday" : "New holiday"}</h2>
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Name" htmlFor="h-name">
                <Input
                  id="h-name"
                  required
                  maxLength={120}
                  value={form.name}
                  onChange={(e) => set("name", e.target.value)}
                  placeholder="e.g. Eid Al Fitr"
                />
              </Field>
              <Field label="Type" htmlFor="h-kind">
                <Select id="h-kind" value={form.kind} onChange={(e) => set("kind", e.target.value as HolidayKind)}>
                  {(Object.keys(HOLIDAY_KIND_LABEL) as HolidayKind[]).map((k) => (
                    <option key={k} value={k}>
                      {HOLIDAY_KIND_LABEL[k]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="From" htmlFor="h-start">
                <Input
                  id="h-start"
                  type="date"
                  required
                  value={form.start_date}
                  onChange={(e) => {
                    const v = e.target.value
                    setForm((f) => (f ? { ...f, start_date: v, end_date: !f.end_date || f.end_date < v ? v : f.end_date } : f))
                  }}
                />
              </Field>
              <Field label="To" htmlFor="h-end">
                <Input
                  id="h-end"
                  type="date"
                  required
                  min={form.start_date || undefined}
                  value={form.end_date}
                  onChange={(e) => set("end_date", e.target.value)}
                />
              </Field>
              <Field label="Applies to" htmlFor="h-scope">
                <Select id="h-scope" value={form.scope} onChange={(e) => set("scope", e.target.value as HolidayScope)}>
                  <option value="company">Everyone</option>
                  <option value="department">Some departments</option>
                  <option value="employees">Some employees</option>
                </Select>
              </Field>
              <Field label="Pay">
                <label className="flex h-10 items-center gap-2 text-sm text-foreground">
                  <input type="checkbox" checked={form.paid} onChange={(e) => set("paid", e.target.checked)} />
                  Paid holiday (no salary deduction)
                </label>
              </Field>
            </div>

            {form.scope !== "company" && (
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-2 text-sm font-medium text-foreground">
                  {form.scope === "department" ? "Departments" : "Employees"}
                </legend>
                <div className="flex max-h-56 flex-wrap gap-2 overflow-y-auto">
                  {(form.scope === "department"
                    ? departments
                    : staff.map((s) => ({ value: s.id, label: s.name }))
                  ).map((o) => {
                    const key = form.scope === "department" ? "departments" : "user_ids"
                    const on = form[key].includes(o.value)
                    return (
                      <button
                        type="button"
                        key={o.value}
                        aria-pressed={on}
                        onClick={() => toggle(key, o.value)}
                        className={
                          on
                            ? "rounded-full border border-primary bg-primary px-3 py-1 text-sm text-primary-foreground"
                            : "rounded-full border border-border px-3 py-1 text-sm text-foreground hover:bg-accent"
                        }
                      >
                        {o.label}
                      </button>
                    )
                  })}
                </div>
              </fieldset>
            )}

            <Field label="Note (optional)" htmlFor="h-note">
              <Input id="h-note" maxLength={500} value={form.note ?? ""} onChange={(e) => set("note", e.target.value)} />
            </Field>
            {form.id && (
              <Field label="Reason for change" htmlFor="h-reason" hint="Saved in the holiday history.">
                <Input id="h-reason" required minLength={3} maxLength={500} value={form.reason ?? ""} onChange={(e) => set("reason", e.target.value)} />
              </Field>
            )}

            {error && (
              <p role="alert" className="text-sm text-red-400">
                {error}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={pending}>
                {pending ? "Saving..." : "Save holiday"}
              </Button>
              <Button type="button" variant="ghost" disabled={pending} onClick={() => setForm(null)}>
                Cancel
              </Button>
            </div>
          </form>
        </Card>
      )}

      <Card className="p-5">
        <h2 className="text-lg font-semibold text-foreground">Upcoming & current</h2>
        {upcoming.length ? (
          <ul className="divide-y divide-border">{upcoming.map(row)}</ul>
        ) : (
          <p className="py-4 text-sm text-muted-foreground">No upcoming holidays yet.</p>
        )}
      </Card>

      {past.length > 0 && (
        <Card className="p-5">
          <h2 className="text-lg font-semibold text-foreground">Past</h2>
          <ul className="divide-y divide-border">{past.map(row)}</ul>
        </Card>
      )}
    </>
  )
}
