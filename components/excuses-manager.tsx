"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { ArrowLeft, FilePlus2, Paperclip } from "lucide-react"
import { Badge, Button, Card, Field, Input, Select, Textarea } from "@/components/ui"
import {
  attachExcuseDocument,
  cancelExcuse,
  decideExcuse,
  replyToExcuse,
  submitExcuse,
  type ExcuseDecision,
} from "@/lib/actions-excuses"
import {
  EXCUSE_FILE_MAX_BYTES,
  EXCUSE_FILE_TYPES,
  EXCUSE_KIND_LABEL,
  EXCUSE_STATUS_LABEL,
  FULL_DAY_KINDS,
  PARTIAL_KINDS,
  PAY_TREATMENT_LABEL,
  type ExcuseKind,
  type ExcuseRequest,
  type ExcuseStatus,
  type PayTreatment,
} from "@/lib/excuses"

const STATUS_TONE: Record<ExcuseStatus, string> = {
  pending: "text-amber-400",
  needs_info: "text-sky-400",
  approved: "text-emerald-400",
  partially_approved: "text-emerald-400",
  rejected: "text-red-400",
  cancelled: "text-muted-foreground",
}

function fmtDate(d: string) {
  return new Date(`${d}T00:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })
}

function fmtMinutes(m: number) {
  const h = Math.floor(m / 60)
  const r = m % 60
  return h ? `${h}h${r ? ` ${r}m` : ""}` : `${r}m`
}

function when(r: ExcuseRequest) {
  if (r.full_day || !r.start_time || !r.end_time) return `${fmtDate(r.work_date)} · full day`
  return `${fmtDate(r.work_date)} · ${r.start_time.slice(0, 5)}–${r.end_time.slice(0, 5)} (${fmtMinutes(r.minutes)})`
}

function today() {
  return new Date().toLocaleDateString("en-CA")
}

const FILE_ACCEPT = EXCUSE_FILE_TYPES.join(",")

function checkFile(file: File | null): string | null {
  if (!file) return null
  if (file.size > EXCUSE_FILE_MAX_BYTES) return "File is too large (max 8 MB)."
  if (!EXCUSE_FILE_TYPES.includes(file.type)) return "Use a photo (JPG, PNG, WEBP, HEIC) or a PDF."
  return null
}

function uploadDocument(id: string, file: File) {
  const fd = new FormData()
  fd.set("id", id)
  fd.set("file", file)
  return attachExcuseDocument(fd)
}

function RequestLine({ r, name }: { r: ExcuseRequest; name?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        {name && <span className="font-medium text-foreground">{name}</span>}
        <span className={name ? "text-sm text-muted-foreground" : "font-medium text-foreground"}>{EXCUSE_KIND_LABEL[r.kind]}</span>
        <Badge className={STATUS_TONE[r.status]}>{EXCUSE_STATUS_LABEL[r.status]}</Badge>
        {r.pay_treatment && <Badge>{r.pay_treatment === "unpaid" ? "Unpaid" : r.pay_treatment === "leave" ? "Leave" : "Paid"}</Badge>}
      </div>
      <p className="text-sm text-muted-foreground">
        {when(r)}
        {r.status === "partially_approved" && r.approved_minutes != null && ` · ${fmtMinutes(r.approved_minutes)} approved`}
      </p>
      <p className="whitespace-pre-line text-pretty text-sm leading-relaxed text-foreground">{r.reason}</p>
      {r.attachment_path && (
        <a
          href={`/api/excuse-file?id=${r.id}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex w-fit items-center gap-1 text-sm text-foreground underline underline-offset-4 hover:text-muted-foreground"
        >
          <Paperclip className="h-4 w-4" aria-hidden="true" />
          {r.attachment_name || "Document"}
        </a>
      )}
      {r.decision_note && (
        <p className="text-pretty text-sm leading-relaxed text-muted-foreground">
          <span className="font-medium text-foreground">Manager: </span>
          {r.decision_note}
        </p>
      )}
    </div>
  )
}

function NewRequestForm({ onDone }: { onDone: () => void }) {
  const [kind, setKind] = useState<ExcuseKind>("late_arrival")
  const [date, setDate] = useState(today())
  const [start, setStart] = useState("")
  const [end, setEnd] = useState("")
  const [reason, setReason] = useState("")
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const fullDay = FULL_DAY_KINDS.includes(kind)
  const timesRequired = PARTIAL_KINDS.includes(kind)

  function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    const fileError = checkFile(file)
    if (fileError) return setError(fileError)
    startTransition(async () => {
      const res = await submitExcuse({
        kind,
        work_date: date,
        start_time: fullDay ? undefined : start,
        end_time: fullDay ? undefined : end,
        reason,
      })
      if (!res.ok) return setError(res.error)
      if (file && res.id) {
        const up = await uploadDocument(res.id, file)
        if (!up.ok) {
          setError(`Request sent, but the document failed: ${up.error} You can add it from "My requests".`)
          return
        }
      }
      onDone()
    })
  }

  return (
    <Card className="p-5">
      <form onSubmit={submit} className="flex flex-col gap-4">
        <h2 className="text-lg font-semibold text-foreground">New request</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Type" htmlFor="x-kind">
            <Select id="x-kind" value={kind} onChange={(e) => setKind(e.target.value as ExcuseKind)}>
              {(Object.keys(EXCUSE_KIND_LABEL) as ExcuseKind[]).map((k) => (
                <option key={k} value={k}>
                  {EXCUSE_KIND_LABEL[k]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Date" htmlFor="x-date">
            <Input id="x-date" type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          {!fullDay && (
            <>
              <Field label={timesRequired ? "From" : "From (optional)"} htmlFor="x-start">
                <Input id="x-start" type="time" required={timesRequired} value={start} onChange={(e) => setStart(e.target.value)} />
              </Field>
              <Field label={timesRequired ? "To" : "To (optional)"} htmlFor="x-end">
                <Input id="x-end" type="time" required={timesRequired} value={end} onChange={(e) => setEnd(e.target.value)} />
              </Field>
            </>
          )}
        </div>
        <Field
          label="Reason"
          htmlFor="x-reason"
          hint={kind === "attendance_correction" ? "Say what is wrong, e.g. forgot to check out at 18:00." : undefined}
        >
          <Textarea id="x-reason" required minLength={3} maxLength={1000} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        <Field
          label="Document (optional)"
          htmlFor="x-file"
          hint={kind === "sick_leave" ? "Attach the sick note. Photo or PDF, max 8 MB." : "Photo or PDF, max 8 MB."}
        >
          <Input id="x-file" type="file" accept={FILE_ACCEPT} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </Field>
        {error && (
          <p role="alert" className="text-sm text-red-400">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onDone} disabled={pending}>
            Close
          </Button>
          <Button type="submit" disabled={pending}>
            {pending ? "Sending…" : "Send request"}
          </Button>
        </div>
      </form>
    </Card>
  )
}

function MyRequest({ r }: { r: ExcuseRequest }) {
  const [reply, setReply] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const open = r.status === "pending" || r.status === "needs_info"

  function run(fn: () => Promise<{ ok: true } | { ok: false; error: string }>) {
    setError(null)
    startTransition(async () => {
      const res = await fn()
      if (!res.ok) setError(res.error)
    })
  }

  return (
    <li className="flex flex-col gap-3 py-4">
      <RequestLine r={r} />
      {r.status === "needs_info" && (
        <div className="flex flex-col gap-2 md:flex-row">
          <Input
            aria-label="Your answer"
            placeholder="Answer the manager's question"
            value={reply}
            maxLength={500}
            onChange={(e) => setReply(e.target.value)}
          />
          <Button size="sm" disabled={pending || reply.trim().length < 3} onClick={() => run(() => replyToExcuse(r.id, reply))}>
            Send answer
          </Button>
        </div>
      )}
      {open && (
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border px-3 py-1.5 text-sm text-foreground hover:bg-muted focus-within:ring-2 focus-within:ring-ring">
            <Paperclip className="h-4 w-4" aria-hidden="true" />
            {r.attachment_path ? "Replace document" : "Add document"}
            <input
              type="file"
              accept={FILE_ACCEPT}
              className="sr-only"
              disabled={pending}
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null
                e.target.value = ""
                const fileError = checkFile(f)
                if (fileError) return setError(fileError)
                if (f) run(() => uploadDocument(r.id, f))
              }}
            />
          </label>
          <Button variant="outline" size="sm" disabled={pending} onClick={() => run(() => cancelExcuse(r.id))}>
            Cancel request
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-400">
          {error}
        </p>
      )}
    </li>
  )
}

function TeamRequest({ r, name, canDecide }: { r: ExcuseRequest; name: string; canDecide: boolean }) {
  const [editing, setEditing] = useState(r.status === "pending")
  const [pay, setPay] = useState<PayTreatment>(r.pay_treatment ?? (r.kind === "sick_leave" ? "paid" : "unpaid"))
  const [minutes, setMinutes] = useState(String(r.approved_minutes ?? Math.max(1, Math.floor(r.minutes / 2))))
  const [note, setNote] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const isCorrection = r.kind === "attendance_correction"
  const canPartial = !r.full_day && r.minutes > 1

  function decide(status: ExcuseDecision["status"]) {
    setError(null)
    startTransition(async () => {
      const res = await decideExcuse(r.id, {
        status,
        pay_treatment: isCorrection ? undefined : pay,
        approved_minutes: status === "partially_approved" ? Number(minutes) : undefined,
        note,
      })
      if (res.ok) {
        setEditing(false)
        setNote("")
      } else setError(res.error)
    })
  }

  return (
    <li className="flex flex-col gap-3 py-4">
      <RequestLine r={r} name={name} />
      {canDecide && !editing && (
        <div>
          <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
            Change decision
          </Button>
        </div>
      )}
      {canDecide && editing && (
        <div className="flex flex-col gap-3 rounded-lg border border-border p-4">
          <div className="grid gap-3 md:grid-cols-2">
            {!isCorrection && (
              <Field label="Pay" htmlFor={`pay-${r.id}`}>
                <Select id={`pay-${r.id}`} value={pay} onChange={(e) => setPay(e.target.value as PayTreatment)}>
                  {(Object.keys(PAY_TREATMENT_LABEL) as PayTreatment[]).map((p) => (
                    <option key={p} value={p}>
                      {PAY_TREATMENT_LABEL[p]}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            {canPartial && (
              <Field label="Minutes to approve (partial only)" htmlFor={`min-${r.id}`} hint={`Requested: ${r.minutes} min`}>
                <Input
                  id={`min-${r.id}`}
                  type="number"
                  min={1}
                  max={r.minutes - 1}
                  value={minutes}
                  onChange={(e) => setMinutes(e.target.value)}
                />
              </Field>
            )}
          </div>
          <Field label="Note to employee" htmlFor={`note-${r.id}`} hint="Required unless you fully approve.">
            <Input id={`note-${r.id}`} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          {error && (
            <p role="alert" className="text-sm text-red-400">
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={pending} onClick={() => decide("approved")}>
              Approve
            </Button>
            {canPartial && (
              <Button size="sm" variant="outline" disabled={pending} onClick={() => decide("partially_approved")}>
                Approve part
              </Button>
            )}
            <Button size="sm" variant="outline" disabled={pending} onClick={() => decide("needs_info")}>
              Ask for more info
            </Button>
            <Button size="sm" variant="outline" disabled={pending} onClick={() => decide("rejected")}>
              Reject
            </Button>
            {r.status !== "pending" && (
              <Button size="sm" variant="outline" disabled={pending} onClick={() => setEditing(false)}>
                Close
              </Button>
            )}
          </div>
        </div>
      )}
    </li>
  )
}

export function ExcusesManager({
  mine,
  team,
  names,
  canReview,
  canDecide,
}: {
  mine: ExcuseRequest[]
  team: ExcuseRequest[]
  names: Record<string, string>
  canReview: boolean
  canDecide: boolean
}) {
  const [showForm, setShowForm] = useState(false)
  const waiting = team.filter((r) => r.status === "pending" || r.status === "needs_info")
  const decided = team.filter((r) => r.status !== "pending" && r.status !== "needs_info")

  return (
    <>
      <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="flex flex-col gap-2">
          <Link href="/attendance" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Attendance
          </Link>
          <h1 className="text-balance text-2xl font-semibold text-foreground">Excuse requests</h1>
          <p className="text-pretty text-sm leading-relaxed text-muted-foreground">
            Ask for late arrival, early leave, sick or emergency leave, or an attendance fix. Approved requests remove the
            late fine or absence deduction, or deduct only the approved unpaid time.
          </p>
        </div>
        {!showForm && (
          <Button onClick={() => setShowForm(true)}>
            <FilePlus2 className="h-4 w-4" aria-hidden="true" />
            New request
          </Button>
        )}
      </header>

      {showForm && <NewRequestForm onDone={() => setShowForm(false)} />}

      {canReview && (
        <Card className="p-5">
          <h2 className="text-lg font-semibold text-foreground">
            Waiting for decision <span className="text-muted-foreground">({waiting.length})</span>
          </h2>
          {waiting.length === 0 ? (
            <p className="py-4 text-sm text-muted-foreground">No requests waiting.</p>
          ) : (
            <ul className="divide-y divide-border">
              {waiting.map((r) => (
                <TeamRequest key={r.id} r={r} name={names[r.user_id] ?? "Unknown"} canDecide={canDecide} />
              ))}
            </ul>
          )}
        </Card>
      )}

      <Card className="p-5">
        <h2 className="text-lg font-semibold text-foreground">My requests</h2>
        {mine.length === 0 ? (
          <p className="py-4 text-sm text-muted-foreground">You have no requests in the last 90 days.</p>
        ) : (
          <ul className="divide-y divide-border">
            {mine.map((r) => (
              <MyRequest key={r.id} r={r} />
            ))}
          </ul>
        )}
      </Card>

      {canReview && decided.length > 0 && (
        <Card className="p-5">
          <h2 className="text-lg font-semibold text-foreground">Decided (last 90 days)</h2>
          <ul className="divide-y divide-border">
            {decided.map((r) => (
              <TeamRequest key={`${r.id}-${r.status}`} r={r} name={names[r.user_id] ?? "Unknown"} canDecide={canDecide} />
            ))}
          </ul>
        </Card>
      )}
    </>
  )
}
