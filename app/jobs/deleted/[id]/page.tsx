import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import { createClient } from "@/lib/supabase/server"
import { AppShell } from "@/components/app-shell"
import { RestoreJobButton } from "@/components/restore-job-button"
import { STAGES } from "@/lib/constants"
import { closeReasonLabel } from "@/lib/job-close"
import { getJobRecoveryHistory, isUuid } from "@/lib/job-recovery"
import {
  Empty,
  Facts,
  RecoveryTimeline,
  Section,
  money,
  when,
} from "@/components/deleted-jobs/deleted-job-preview"

export const metadata = { title: "Deleted job card preview" }

export default async function DeletedJobPreviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!isUuid(id)) notFound()

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  const { data: profile } = await supabase.from("profiles").select("full_name, role").eq("id", user!.id).maybeSingle()
  const isOwner = profile?.role === "owner"

  const { data: job } = await supabase
    .from("jobs")
    .select(
      "id, job_number, customer_name, customer_mobile, vehicle_make, vehicle_model, vehicle_year, variant, color, plate_number, plate_emirate, plate_code, vin, mileage, stage, approval_status, complaint, diagnosis, notes, job_type, created_at, paid_at, paid_amount, payment_method, advisor_id, technician_id, master_technician_id, deleted_at, deleted_by, close_reason, close_note",
    )
    .eq("id", id)
    .not("deleted_at", "is", null)
    .maybeSingle()
  if (!job) notFound()

  const [{ data: quotes }, { data: invoices }, { data: parts }, { data: photos }, history] = await Promise.all([
    supabase.from("quotations").select("id, description, total, created_at").eq("job_id", id).order("created_at"),
    supabase
      .from("invoices")
      .select("id, invoice_number, status, total, amount_paid, issue_date")
      .eq("job_id", id)
      .order("created_at"),
    supabase
      .from("parts_requests")
      .select("id, part_name, quantity, status, cost")
      .eq("job_id", id)
      .is("deleted_at", null)
      .order("created_at"),
    supabase
      .from("vehicle_photos")
      .select("id, url, caption, media_type")
      .eq("job_id", id)
      .is("deleted_at", null)
      .order("created_at")
      .limit(12),
    getJobRecoveryHistory(id),
  ])

  const staffIds = [job.advisor_id, job.technician_id, job.master_technician_id, job.deleted_by].filter(Boolean) as string[]
  const { data: staff } = staffIds.length
    ? await supabase.from("profiles").select("id, full_name").in("id", staffIds)
    : { data: [] as { id: string; full_name: string | null }[] }
  const nameOf = (uid: string | null) => (uid ? staff?.find((s) => s.id === uid)?.full_name || "Unknown" : "—")

  const vehicle = [job.vehicle_year, job.vehicle_make, job.vehicle_model, job.variant].filter(Boolean).join(" ") || "Vehicle"
  const plate = [job.plate_emirate, job.plate_code, job.plate_number].filter(Boolean).join(" ")
  const stageLabel = STAGES.find((s) => s.key === job.stage)?.label ?? job.stage ?? "—"
  const issuedInvoices = (invoices ?? []).filter((i) => i.status !== "draft")

  return (
    <AppShell user={{ name: profile?.full_name || user!.email || "Staff", role: profile?.role || "advisor" }}>
      <div className="mx-auto flex max-w-4xl flex-col gap-5">
        <Link
          href="/jobs?view=deleted"
          className="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" /> Deleted job cards
        </Link>

        <header className="flex flex-col gap-4 rounded-xl border border-destructive/40 bg-destructive/10 p-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex flex-col gap-1">
            <span className="w-fit rounded-full border border-destructive/40 px-2 py-0.5 text-[11px] font-medium text-destructive">
              Deleted
            </span>
            <h1 className="text-balance text-2xl font-bold tracking-tight">
              <span className="font-mono">{job.job_number}</span> · {vehicle}
            </h1>
            <p className="text-sm text-muted-foreground">
              {`Deleted ${when(job.deleted_at)} by ${nameOf(job.deleted_by)}`}
            </p>
            <p className="text-sm">
              <span className="text-muted-foreground">Reason: </span>
              {job.close_reason ? closeReasonLabel(job.close_reason) : "No reason recorded"}
              {job.close_note ? <span className="text-muted-foreground">{` — ${job.close_note}`}</span> : null}
            </p>
          </div>
          {isOwner ? (
            <RestoreJobButton id={job.id} redirectTo={`/jobs/${job.id}`} />
          ) : (
            <p className="text-xs text-muted-foreground">Only the Owner can restore this card.</p>
          )}
        </header>

        {issuedInvoices.length > 0 && (
          <p role="note" className="rounded-lg border border-border bg-card px-4 py-3 text-sm">
            {`This card has ${issuedInvoices.length} issued invoice${issuedInvoices.length === 1 ? "" : "s"}. Restoring keeps them as they are and does not create new ones.`}
          </p>
        )}

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <Section title="Customer">
            <Facts items={[["Name", job.customer_name], ["Mobile", job.customer_mobile]]} />
          </Section>
          <Section title="Vehicle">
            <Facts
              items={[
                ["Vehicle", vehicle],
                ["Plate", plate],
                ["VIN", job.vin && <span className="font-mono">{job.vin}</span>],
                ["Mileage", job.mileage ? `${Number(job.mileage).toLocaleString()} km` : null],
                ["Colour", job.color],
              ]}
            />
          </Section>
          <Section title="Job status at deletion">
            <Facts
              items={[
                ["Stage", stageLabel],
                ["Customer approval", job.approval_status],
                ["Job type", job.job_type],
                ["Opened", when(job.created_at)],
                ["Paid", job.paid_at ? `${money(job.paid_amount)} · ${job.payment_method ?? ""}` : "Not paid"],
              ]}
            />
          </Section>
          <Section title="Team">
            <Facts
              items={[
                ["Service advisor", nameOf(job.advisor_id)],
                ["Technician", nameOf(job.technician_id)],
                ["Master technician", nameOf(job.master_technician_id)],
              ]}
            />
          </Section>
        </div>

        {(job.complaint || job.diagnosis || job.notes) && (
          <Section title="Complaint & diagnosis">
            <Facts items={[["Complaint", job.complaint], ["Diagnosis", job.diagnosis], ["Notes", job.notes]]} />
          </Section>
        )}

        <Section title="Quotations" count={quotes?.length ?? 0}>
          {quotes?.length ? (
            <ul className="flex flex-col divide-y divide-border text-sm">
              {quotes.map((q) => (
                <li key={q.id} className="flex justify-between gap-3 py-2">
                  <span className="min-w-0 truncate">{q.description || "Quotation"}</span>
                  <span className="shrink-0 font-mono">{money(q.total)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>No quotations.</Empty>
          )}
        </Section>

        <Section title="Invoices" count={invoices?.length ?? 0}>
          {invoices?.length ? (
            <ul className="flex flex-col divide-y divide-border text-sm">
              {invoices.map((i) => (
                <li key={i.id} className="flex flex-wrap justify-between gap-3 py-2">
                  <span>
                    <span className="font-mono">{i.invoice_number}</span>
                    <span className="text-muted-foreground">{` · ${i.status} · ${i.issue_date ?? ""}`}</span>
                  </span>
                  <span className="font-mono">
                    {money(i.total)}
                    <span className="text-muted-foreground">{` (paid ${money(i.amount_paid)})`}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>No invoices.</Empty>
          )}
        </Section>

        <Section title="Parts" count={parts?.length ?? 0}>
          {parts?.length ? (
            <ul className="flex flex-col divide-y divide-border text-sm">
              {parts.map((p) => (
                <li key={p.id} className="flex justify-between gap-3 py-2">
                  <span className="min-w-0 truncate">{`${p.quantity ?? 1} × ${p.part_name}`}</span>
                  <span className="shrink-0 text-muted-foreground">{p.status}</span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>No parts requested.</Empty>
          )}
        </Section>

        <Section title="Photos" count={photos?.length ?? 0}>
          {photos?.length ? (
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {photos
                .filter((p) => p.media_type !== "video")
                .map((p) => (
                  <li key={p.id}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={p.url || "/placeholder.svg"}
                      alt={p.caption || "Vehicle photo"}
                      loading="lazy"
                      className="aspect-square w-full rounded-lg border border-border object-cover"
                    />
                  </li>
                ))}
            </ul>
          ) : (
            <Empty>No photos.</Empty>
          )}
        </Section>

        <Section title="Deletion & restore history">
          <RecoveryTimeline events={history} />
        </Section>
      </div>
    </AppShell>
  )
}
