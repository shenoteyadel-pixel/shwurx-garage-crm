import { Card, Input, Select } from "@/components/ui"
import { ActionButton, ActionForm, FormField, SubmitButton } from "@/components/insurance/action-form"
import { StatusBadge } from "@/components/insurance/insurance-header"
import {
  addEstimateItem,
  approveRemainingItems,
  recordItemDecision,
  removeEstimateItem,
  submitInsuranceEstimate,
} from "@/lib/actions-insurance"
import {
  CATEGORY_LABEL,
  DECISION_LABEL,
  ESTIMATE_CATEGORIES,
  ESTIMATE_STATUS_LABEL,
  PART_TYPES,
  PART_TYPE_LABEL,
  aed,
  type EstimateCategory,
} from "@/lib/insurance/constants"
import { cn } from "@/lib/utils"

export type EstimateItem = {
  id: string
  category: EstimateCategory
  description: string
  part_type: keyof typeof PART_TYPE_LABEL | null
  quantity: number
  labour_hours: number
  unit_price: number
  discount: number
  requested_amount: number
  approved_amount: number
  rejected_amount: number
  decision: string
  decision_note: string | null
  sort_order: number
}

export type Estimate = {
  id: string
  version: number
  kind: string
  status: string
  notes: string | null
  submitted_at: string | null
  decided_at: string | null
  items: EstimateItem[]
}

export type ApprovalLog = {
  id: string
  estimate_id: string
  item_id: string | null
  decision: string
  requested_amount: number | null
  approved_amount: number | null
  note: string | null
  approval_reference: string | null
  recorded_name: string | null
  created_at: string
}

const DECISION_CLASS: Record<string, string> = {
  pending: "bg-muted text-muted-foreground",
  approved: "bg-secondary text-secondary-foreground",
  partial: "bg-primary/15 text-primary",
  rejected: "bg-destructive/15 text-destructive",
  changes_requested: "bg-primary/15 text-primary",
}

const fmtDate = (iso: string) => new Date(iso).toLocaleString("en-AE", { dateStyle: "medium", timeStyle: "short" })

export function EstimateCard({
  estimate,
  approvals,
  surveyors,
  canManage,
  canApprove,
}: {
  estimate: Estimate
  approvals: ApprovalLog[]
  surveyors: { id: string; full_name: string }[]
  canManage: boolean
  canApprove: boolean
}) {
  const items = [...estimate.items].sort((a, b) => a.sort_order - b.sort_order)
  const requested = items.reduce((s, i) => s + Number(i.requested_amount), 0)
  const approved = items.reduce((s, i) => s + Number(i.approved_amount), 0)
  const rejected = items.reduce((s, i) => s + Number(i.rejected_amount), 0)
  const isDraft = estimate.status === "draft"
  const isSubmitted = estimate.status === "submitted"
  const pending = items.filter((i) => i.decision === "pending").length
  const itemName = new Map(items.map((i) => [i.id, i.description]))

  return (
    <Card className="flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold">
            Estimate v{estimate.version}
            {estimate.kind === "supplementary" && " · Supplementary"}
          </h3>
          <StatusBadge
            label={ESTIMATE_STATUS_LABEL[estimate.status] ?? estimate.status}
            className={isDraft ? "bg-muted text-muted-foreground" : isSubmitted ? "bg-primary/15 text-primary" : DECISION_CLASS[estimate.status === "partially_approved" ? "partial" : estimate.status] ?? "bg-muted"}
          />
        </div>
        <dl className="flex flex-wrap gap-4 text-xs">
          <div>
            <dt className="text-muted-foreground">Requested</dt>
            <dd className="font-medium tabular-nums">{aed(requested)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Approved</dt>
            <dd className="font-medium tabular-nums">{aed(approved)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Rejected</dt>
            <dd className={cn("font-medium tabular-nums", rejected > 0 && "text-destructive")}>{aed(rejected)}</dd>
          </div>
        </dl>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="border-b border-border text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-2 font-medium">Line</th>
              <th className="px-4 py-2 text-right font-medium">Qty / hrs</th>
              <th className="px-4 py-2 text-right font-medium">Rate</th>
              <th className="px-4 py-2 text-right font-medium">Discount</th>
              <th className="px-4 py-2 text-right font-medium">Requested</th>
              <th className="px-4 py-2 text-right font-medium">Approved</th>
              <th className="px-4 py-2 font-medium">Decision</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {items.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-center text-muted-foreground">
                  No lines yet.
                </td>
              </tr>
            )}
            {items.map((i) => (
              <tr key={i.id} className="align-top">
                <td className="px-4 py-2">
                  <span className="font-medium">{i.description}</span>
                  <span className="block text-xs text-muted-foreground">
                    {CATEGORY_LABEL[i.category]}
                    {i.part_type && ` · ${PART_TYPE_LABEL[i.part_type]}`}
                  </span>
                  {i.decision_note && <span className="block text-xs text-muted-foreground">Note: {i.decision_note}</span>}
                </td>
                <td className="px-4 py-2 text-right tabular-nums">
                  {Number(i.labour_hours) > 0 ? `${Number(i.labour_hours)} h` : Number(i.quantity)}
                </td>
                <td className="px-4 py-2 text-right tabular-nums">{aed(i.unit_price)}</td>
                <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">{aed(i.discount)}</td>
                <td className="px-4 py-2 text-right tabular-nums">{aed(i.requested_amount)}</td>
                <td className="px-4 py-2 text-right tabular-nums">{i.decision === "pending" ? "–" : aed(i.approved_amount)}</td>
                <td className="px-4 py-2">
                  <div className="flex flex-col items-start gap-2">
                    <StatusBadge label={DECISION_LABEL[i.decision] ?? i.decision} className={DECISION_CLASS[i.decision] ?? "bg-muted"} />
                    {isDraft && canManage && (
                      <ActionButton action={removeEstimateItem.bind(null, i.id)} variant="ghost" confirmText="Remove this line?">
                        Remove
                      </ActionButton>
                    )}
                    {isSubmitted && canApprove && i.decision === "pending" && (
                      <details className="w-56">
                        <summary className="cursor-pointer text-xs font-medium text-primary">Record decision</summary>
                        <ActionForm action={recordItemDecision.bind(null, i.id)} className="mt-2">
                          <Select name="decision" defaultValue="approved" aria-label="Decision" className="h-8 text-xs">
                            <option value="approved">Approve in full</option>
                            <option value="partial">Approve part</option>
                            <option value="rejected">Reject</option>
                            <option value="changes_requested">Request changes</option>
                          </Select>
                          <Input name="approved_amount" type="number" min={0} step="0.01" placeholder="Approved AED (partial only)" aria-label="Approved amount" className="h-8 text-xs" />
                          <Input name="note" placeholder="Surveyor note" aria-label="Note" className="h-8 text-xs" />
                          <Input name="approval_reference" placeholder="Approval / LPO ref" aria-label="Approval reference" className="h-8 text-xs" />
                          <SubmitButton>Save decision</SubmitButton>
                        </ActionForm>
                      </details>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {isDraft && canManage && (
        <div className="flex flex-col gap-3 border-t border-border p-4">
          <ActionForm action={addEstimateItem.bind(null, estimate.id)}>
            <div className="grid gap-3 sm:grid-cols-4">
              <FormField label="Category">
                <Select name="category" defaultValue="body_repair">
                  {ESTIMATE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {CATEGORY_LABEL[c]}
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField label="Description *" className="sm:col-span-2">
                <Input name="description" required placeholder="e.g. Front bumper replace" />
              </FormField>
              <FormField label="Part type (parts only)">
                <Select name="part_type" defaultValue="">
                  <option value="">–</option>
                  {PART_TYPES.map((p) => (
                    <option key={p} value={p}>
                      {PART_TYPE_LABEL[p]}
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField label="Quantity">
                <Input name="quantity" type="number" min={0.01} step="0.01" defaultValue={1} />
              </FormField>
              <FormField label="Labour hours">
                <Input name="labour_hours" type="number" min={0} step="0.25" placeholder="0" />
              </FormField>
              <FormField label="Unit price / rate">
                <Input name="unit_price" type="number" min={0} step="0.01" placeholder="Blank = contract rate" />
              </FormField>
              <FormField label="Discount (AED)">
                <Input name="discount" type="number" min={0} step="0.01" placeholder="Blank = contract %" />
              </FormField>
            </div>
            <p className="text-pretty text-xs text-muted-foreground">
              Labour lines with hours use the contract labour or paint rate unless you type a rate. Parts get the contract markup added.
            </p>
            <div>
              <SubmitButton variant="outline">Add line</SubmitButton>
            </div>
          </ActionForm>
          <div className="flex flex-wrap items-center gap-3 border-t border-border pt-3">
            <ActionButton
              action={submitInsuranceEstimate.bind(null, estimate.id)}
              variant="primary"
              confirmText="Submit this estimate to the insurer? Lines can't be changed after this."
            >
              Submit to insurer
            </ActionButton>
            <span className="text-xs text-muted-foreground">After submitting, the lines are locked. Extra damage goes on a supplementary estimate.</span>
          </div>
        </div>
      )}

      {isSubmitted && canApprove && pending > 0 && (
        <div className="border-t border-border p-4">
          <ActionForm action={approveRemainingItems.bind(null, estimate.id)} confirmText={`Approve all ${pending} pending lines in full?`}>
            <div className="flex flex-wrap items-end gap-3">
              <FormField label="Approval / LPO reference">
                <Input name="approval_reference" className="h-9" />
              </FormField>
              <FormField label="Approved by surveyor">
                <Select name="surveyor_contact_id" defaultValue="" className="h-9">
                  <option value="">–</option>
                  {surveyors.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.full_name}
                    </option>
                  ))}
                </Select>
              </FormField>
              <SubmitButton variant="success">Approve {pending} remaining in full</SubmitButton>
            </div>
          </ActionForm>
        </div>
      )}

      {approvals.length > 0 && (
        <details className="border-t border-border">
          <summary className="cursor-pointer px-4 py-3 text-xs font-medium text-muted-foreground">
            Approval history ({approvals.length}, can&apos;t be edited)
          </summary>
          <ol className="flex flex-col divide-y divide-border border-t border-border">
            {approvals.map((a) => (
              <li key={a.id} className="flex flex-wrap justify-between gap-2 px-4 py-2 text-xs">
                <span>
                  <span className="font-medium">{DECISION_LABEL[a.decision] ?? a.decision}</span>
                  {a.item_id && ` · ${itemName.get(a.item_id) ?? "line"}`}
                  {a.approved_amount != null && ` · ${aed(a.approved_amount)} of ${aed(a.requested_amount ?? 0)}`}
                  {a.approval_reference && ` · Ref ${a.approval_reference}`}
                  {a.note && <span className="block text-muted-foreground">{a.note}</span>}
                </span>
                <span className="text-muted-foreground">
                  {a.recorded_name ?? "Staff"} · {fmtDate(a.created_at)}
                </span>
              </li>
            ))}
          </ol>
        </details>
      )}
    </Card>
  )
}
