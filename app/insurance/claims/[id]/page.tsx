import Link from "next/link"
import { notFound } from "next/navigation"
import { getShellUser } from "@/lib/shell-user"
import { AppShell } from "@/components/app-shell"
import { createClient } from "@/lib/supabase/server"
import { getSessionContext, ctxCan } from "@/lib/rbac/context"
import { Card, Input, Select, Textarea } from "@/components/ui"
import { InsuranceHeader, StatusBadge } from "@/components/insurance/insurance-header"
import { ActionForm, FormField, SubmitButton } from "@/components/insurance/action-form"
import { EstimateCard, type ApprovalLog, type Estimate } from "@/components/insurance/estimate-card"
import { changeClaimStatus, createInsuranceEstimate, updateInsuranceClaim } from "@/lib/actions-insurance"
import {
  APPROVED_ESTIMATE,
  CLAIM_EXCEPTIONS,
  CLAIM_FLOW,
  CLAIM_STATUS_LABEL,
  OPEN_ESTIMATE,
  TONE_CLASS,
  aed,
  flowIndex,
  forwardStatuses,
  isException,
  isTerminal,
  needsApproval,
  statusTone,
  type ClaimStatus,
} from "@/lib/insurance/constants"

export const metadata = { title: "Insurance Claim · SHWURX Auto Service Center" }

type Event = { id: string; event: string; from_status: string | null; to_status: string | null; note: string | null; actor_name: string | null; created_at: string }

const EVENT_LABEL: Record<string, string> = {
  created: "Claim opened",
  status_change: "Status changed",
  details_updated: "Claim details updated",
  estimate_created: "Estimate created",
  estimate_submitted: "Estimate submitted to insurer",
  estimate_decided: "Insurer decision complete",
}

const fmt = (iso: string) => new Date(iso).toLocaleString("en-AE", { dateStyle: "medium", timeStyle: "short" })

export default async function InsuranceClaimPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const [user, ctx, sb] = await Promise.all([getShellUser(), getSessionContext(), createClient()])
  const canManage = ctxCan(ctx, "insurance.manage")
  const canApprove = ctxCan(ctx, "insurance.approve")

  const { data: claim } = await sb
    .from("insurance_claims")
    .select(
      "*, company:insurance_companies(id, legal_name, short_name, required_documents), contract:insurance_contracts(version_label, labour_rate, paint_rate, parts_markup_pct, discount_pct), job:jobs(id, job_number, customer_name, customer_mobile, plate_number, vehicle_make, vehicle_model, vehicle_year), surveyor:insurance_contacts(full_name, phone)",
    )
    .eq("id", id)
    .maybeSingle()
  if (!claim) notFound()

  const [{ data: estData }, { data: eventData }, { data: surveyorData }] = await Promise.all([
    sb.from("insurance_estimates").select("*, items:insurance_estimate_items(*)").eq("claim_id", id).order("version", { ascending: true }),
    sb.from("insurance_claim_events").select("*").eq("claim_id", id).order("created_at", { ascending: false }),
    sb.from("insurance_contacts").select("id, full_name, contact_role").eq("company_id", claim.company_id).eq("is_active", true).order("full_name"),
  ])
  const estimates = (estData ?? []) as Estimate[]
  const events = (eventData ?? []) as Event[]
  const contacts = surveyorData ?? []
  const surveyors = contacts.filter((c) => c.contact_role === "surveyor")

  const { data: approvalData } = estimates.length
    ? await sb.from("insurance_approvals").select("*").in("estimate_id", estimates.map((e) => e.id)).order("created_at", { ascending: false })
    : { data: [] }
  const approvals = (approvalData ?? []) as ApprovalLog[]

  const status = claim.status as ClaimStatus
  const company = claim.company as { id: string; legal_name: string; short_name: string | null; required_documents: string[] }
  const job = claim.job as {
    id: string
    job_number: string | null
    customer_name: string | null
    customer_mobile: string | null
    plate_number: string | null
    vehicle_make: string | null
    vehicle_model: string | null
    vehicle_year: number | null
  } | null
  const contract = claim.contract as { version_label: string; labour_rate: number; paint_rate: number; parts_markup_pct: number; discount_pct: number } | null

  const hasApproval = estimates.some((e) => APPROVED_ESTIMATE.includes(e.status))
  const approvedTotal = estimates.reduce((s, e) => s + e.items.reduce((a, i) => a + Number(i.approved_amount), 0), 0)
  const hasOpen = estimates.some((e) => OPEN_ESTIMATE.includes(e.status))
  const canAddOriginal = !hasOpen && !estimates.some((e) => e.kind === "original" && APPROVED_ESTIMATE.includes(e.status))
  const canAddSupplementary = !hasOpen && hasApproval
  const next = forwardStatuses(status)
  const terminal = isTerminal(status)
  const progress = isException(status) ? -1 : flowIndex(status)

  return (
    <AppShell user={user}>
      <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-4 md:p-6">
        <InsuranceHeader
          title={`Claim ${claim.claim_ref}`}
          description={[
            company.short_name || company.legal_name,
            claim.claim_type === "third_party" ? "Third party" : "Comprehensive",
            claim.claim_number && `Insurer no. ${claim.claim_number}`,
          ]
            .filter(Boolean)
            .join(" · ")}
          actions={<StatusBadge label={CLAIM_STATUS_LABEL[status]} className={`px-3 py-1 text-sm ${TONE_CLASS[statusTone(status)]}`} />}
        />

        <section aria-label="Repair workflow" className="flex flex-col gap-3">
          <ol className="flex gap-1 overflow-x-auto pb-1" aria-label="Workflow progress">
            {CLAIM_FLOW.map((s, i) => (
              <li
                key={s}
                aria-current={s === status ? "step" : undefined}
                className={`flex shrink-0 flex-col gap-1 rounded-md px-2 py-1 text-xs ${
                  s === status ? "bg-primary text-primary-foreground" : i < progress ? "bg-secondary text-secondary-foreground" : "bg-muted text-muted-foreground"
                }`}
              >
                {CLAIM_STATUS_LABEL[s]}
              </li>
            ))}
          </ol>

          {!hasApproval && !terminal && (
            <p role="status" className="rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-sm">
              No insurer approval is on record yet. Parts can&apos;t be ordered and repairs can&apos;t start until the estimate is approved.
            </p>
          )}
          {claim.status_reason && (
            <p className="text-xs text-muted-foreground">Last status note: {claim.status_reason}</p>
          )}

          {!terminal && (canManage || canApprove) && (
            <Card className="flex flex-col gap-4 p-4">
              {canManage && next.length > 0 && (
                <div className="flex flex-wrap items-end gap-3">
                  {next.map((to) => {
                    const blocked = needsApproval(to) && !hasApproval
                    return (
                      <ActionForm key={to} action={changeClaimStatus.bind(null, id)} className="gap-1">
                        <input type="hidden" name="to" value={to} />
                        <SubmitButton variant={blocked ? "outline" : "primary"}>Move to {CLAIM_STATUS_LABEL[to]}</SubmitButton>
                        {blocked && <span className="text-xs text-muted-foreground">Needs an approved estimate</span>}
                      </ActionForm>
                    )
                  })}
                </div>
              )}
              {canApprove && (
                <details>
                  <summary className="cursor-pointer text-xs font-medium text-destructive">Reject, cancel or mark total loss</summary>
                  <ActionForm action={changeClaimStatus.bind(null, id)} className="mt-3">
                    <div className="flex flex-wrap items-end gap-3">
                      <FormField label="Outcome">
                        <Select name="to" defaultValue="rejected" className="h-9">
                          {CLAIM_EXCEPTIONS.map((s) => (
                            <option key={s} value={s}>
                              {CLAIM_STATUS_LABEL[s]}
                            </option>
                          ))}
                        </Select>
                      </FormField>
                      <FormField label="Reason *" className="min-w-64 flex-1">
                        <Input name="reason" required className="h-9" />
                      </FormField>
                      <SubmitButton variant="danger">Confirm</SubmitButton>
                    </div>
                  </ActionForm>
                </details>
              )}
            </Card>
          )}
        </section>

        <div className="grid gap-6 lg:grid-cols-3">
          <div className="flex flex-col gap-6 lg:col-span-2">
            <section aria-label="Estimates" className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">Estimates</h2>
                {canManage && !terminal && (canAddOriginal || canAddSupplementary) && (
                  <ActionForm action={createInsuranceEstimate.bind(null, id)} className="flex-row items-center">
                    <input type="hidden" name="kind" value={canAddSupplementary ? "supplementary" : "original"} />
                    <SubmitButton variant="outline">
                      {canAddSupplementary ? "New supplementary estimate" : estimates.length ? "New revised estimate" : "Create estimate"}
                    </SubmitButton>
                  </ActionForm>
                )}
              </div>
              {estimates.length === 0 && (
                <Card className="p-6 text-center text-sm text-muted-foreground">No estimate yet. Create one after the damage inspection.</Card>
              )}
              {[...estimates].reverse().map((e) => (
                <EstimateCard
                  key={e.id}
                  estimate={e}
                  approvals={approvals.filter((a) => a.estimate_id === e.id)}
                  surveyors={surveyors}
                  canManage={canManage}
                  canApprove={canApprove}
                />
              ))}
            </section>

            <section aria-label="History" className="flex flex-col gap-2">
              <h2 className="text-sm font-semibold">History</h2>
              <Card>
                <ol className="flex flex-col divide-y divide-border">
                  {events.map((ev) => (
                    <li key={ev.id} className="flex flex-wrap justify-between gap-2 px-4 py-2 text-sm">
                      <span>
                        <span className="font-medium">{EVENT_LABEL[ev.event] ?? ev.event}</span>
                        {ev.to_status && (
                          <span className="text-muted-foreground">
                            {" "}
                            {ev.from_status ? `${CLAIM_STATUS_LABEL[ev.from_status as ClaimStatus] ?? ev.from_status} to ` : "· "}
                            {CLAIM_STATUS_LABEL[ev.to_status as ClaimStatus] ?? ev.to_status}
                          </span>
                        )}
                        {ev.note && <span className="block text-xs text-muted-foreground">{ev.note}</span>}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {ev.actor_name ?? "System"} · {fmt(ev.created_at)}
                      </span>
                    </li>
                  ))}
                </ol>
              </Card>
            </section>
          </div>

          <aside className="flex flex-col gap-6">
            <section aria-label="Job and vehicle" className="flex flex-col gap-2">
              <h2 className="text-sm font-semibold">Job card</h2>
              <Card className="flex flex-col gap-1 p-4 text-sm">
                {job ? (
                  <>
                    <Link href={`/jobs/${job.id}`} className="font-medium text-primary hover:underline">
                      {job.job_number ?? "Open job card"}
                    </Link>
                    <span>{[job.vehicle_year, job.vehicle_make, job.vehicle_model].filter(Boolean).join(" ")}</span>
                    <span className="text-muted-foreground">{job.plate_number ?? "No plate"}</span>
                    <span className="pt-2">{job.customer_name ?? "–"}</span>
                    {job.customer_mobile && <span className="text-muted-foreground">{job.customer_mobile}</span>}
                  </>
                ) : (
                  <span className="text-muted-foreground">Job card not available</span>
                )}
              </Card>
            </section>

            <section aria-label="Money" className="flex flex-col gap-2">
              <h2 className="text-sm font-semibold">Amounts</h2>
              <Card className="p-4">
                <dl className="grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <dt className="text-xs text-muted-foreground">Approved by insurer</dt>
                    <dd className="font-medium tabular-nums">{aed(approvedTotal)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Customer excess</dt>
                    <dd className="tabular-nums">{aed(claim.customer_excess)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Betterment</dt>
                    <dd className="tabular-nums">{aed(claim.betterment)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Approval ref</dt>
                    <dd>{claim.approval_reference ?? "–"}</dd>
                  </div>
                </dl>
                <p className="pt-3 text-xs text-muted-foreground">
                  {contract
                    ? `Contract ${contract.version_label}: labour ${aed(contract.labour_rate)}/h, paint ${aed(contract.paint_rate)}/h, parts +${Number(contract.parts_markup_pct)}%, discount ${Number(contract.discount_pct)}%.`
                    : "No contract linked. Estimate prices are entered by hand."}
                </p>
              </Card>
            </section>

            {company.required_documents?.length > 0 && (
              <section aria-label="Required documents" className="flex flex-col gap-2">
                <h2 className="text-sm font-semibold">Insurer needs</h2>
                <Card className="p-4">
                  <ul className="flex list-disc flex-col gap-1 pl-4 text-sm">
                    {company.required_documents.map((d) => (
                      <li key={d}>{d}</li>
                    ))}
                  </ul>
                </Card>
              </section>
            )}

            <section aria-label="Claim details" className="flex flex-col gap-2">
              <h2 className="text-sm font-semibold">Claim details</h2>
              <Card className="p-4">
                {canManage && !terminal ? (
                  <ActionForm action={updateInsuranceClaim.bind(null, id)} reset={false}>
                    <FormField label="Insurer claim number">
                      <Input name="claim_number" defaultValue={claim.claim_number ?? ""} />
                    </FormField>
                    <FormField label="Policy number">
                      <Input name="policy_number" defaultValue={claim.policy_number ?? ""} />
                    </FormField>
                    <FormField label="Police report number">
                      <Input name="police_report_number" defaultValue={claim.police_report_number ?? ""} />
                    </FormField>
                    <FormField label="Accident date">
                      <Input name="accident_date" type="date" defaultValue={claim.accident_date ?? ""} />
                    </FormField>
                    <FormField label="Surveyor">
                      <Select name="surveyor_contact_id" defaultValue={claim.surveyor_contact_id ?? ""}>
                        <option value="">Not assigned</option>
                        {contacts.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.full_name}
                          </option>
                        ))}
                      </Select>
                    </FormField>
                    <div className="grid grid-cols-2 gap-3">
                      <FormField label="Excess (AED)">
                        <Input name="customer_excess" type="number" min={0} step="0.01" defaultValue={claim.customer_excess} />
                      </FormField>
                      <FormField label="Betterment (AED)">
                        <Input name="betterment" type="number" min={0} step="0.01" defaultValue={claim.betterment} />
                      </FormField>
                    </div>
                    <FormField label="Approval / LPO reference">
                      <Input name="approval_reference" defaultValue={claim.approval_reference ?? ""} />
                    </FormField>
                    <FormField label="Coverage notes">
                      <Textarea name="coverage_notes" rows={3} defaultValue={claim.coverage_notes ?? ""} />
                    </FormField>
                    <label className="flex items-center gap-2 text-sm">
                      <input type="checkbox" name="towing" defaultChecked={claim.towing} className="size-4 accent-primary" />
                      Vehicle was towed in
                    </label>
                    <div>
                      <SubmitButton variant="outline">Save details</SubmitButton>
                    </div>
                  </ActionForm>
                ) : (
                  <dl className="flex flex-col gap-2 text-sm">
                    {[
                      ["Policy", claim.policy_number],
                      ["Police report", claim.police_report_number],
                      ["Accident date", claim.accident_date],
                      ["Surveyor", (claim.surveyor as { full_name: string } | null)?.full_name],
                      ["Towing", claim.towing ? "Yes" : "No"],
                      ["Coverage", claim.coverage_notes],
                    ].map(([k, v]) => (
                      <div key={k as string} className="flex flex-col">
                        <dt className="text-xs text-muted-foreground">{k}</dt>
                        <dd>{(v as string) || "–"}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </Card>
            </section>
          </aside>
        </div>
      </main>
    </AppShell>
  )
}
