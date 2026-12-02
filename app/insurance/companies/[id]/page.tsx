import { notFound } from "next/navigation"
import { getShellUser } from "@/lib/shell-user"
import { AppShell } from "@/components/app-shell"
import { createClient } from "@/lib/supabase/server"
import { getSessionContext, ctxCan } from "@/lib/rbac/context"
import { Card, Input, Select } from "@/components/ui"
import { InsuranceHeader, StatusBadge } from "@/components/insurance/insurance-header"
import { CompanyForm, type CompanyValues } from "@/components/insurance/company-form"
import { ActionButton, ActionForm, FormField, SubmitButton } from "@/components/insurance/action-form"
import {
  addInsuranceContact,
  addInsuranceContract,
  setInsuranceContactActive,
  updateInsuranceCompany,
} from "@/lib/actions-insurance"
import { CONTACT_ROLES, CONTACT_ROLE_LABEL, aed } from "@/lib/insurance/constants"

export const metadata = { title: "Insurance Company · SHWURX Auto Service Center" }

type Contact = { id: string; full_name: string; contact_role: keyof typeof CONTACT_ROLE_LABEL; phone: string | null; email: string | null; is_active: boolean }
type Contract = {
  id: string
  version_label: string
  effective_from: string
  effective_to: string | null
  labour_rate: number
  paint_rate: number
  parts_markup_pct: number
  discount_pct: number
  payment_terms_days: number | null
  notes: string | null
}

export default async function InsuranceCompanyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const [user, ctx, sb] = await Promise.all([getShellUser(), getSessionContext(), createClient()])
  const canManage = ctxCan(ctx, "insurance.manage")

  const [{ data: company }, { data: contactData }, { data: contractData }] = await Promise.all([
    sb.from("insurance_companies").select("*").eq("id", id).maybeSingle(),
    sb.from("insurance_contacts").select("*").eq("company_id", id).order("is_active", { ascending: false }).order("full_name"),
    sb.from("insurance_contracts").select("*").eq("company_id", id).order("effective_from", { ascending: false }),
  ])
  if (!company) notFound()
  const contacts = (contactData ?? []) as Contact[]
  const contracts = (contractData ?? []) as Contract[]
  const today = new Date().toISOString().slice(0, 10)

  return (
    <AppShell user={user}>
      <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-4 md:p-6">
        <InsuranceHeader
          title={company.legal_name}
          description={[company.short_name, company.trn && `TRN ${company.trn}`, `${company.payment_terms_days}-day terms`].filter(Boolean).join(" · ")}
        />

        <div className="grid gap-6 lg:grid-cols-2">
          <section aria-label="Contracts and rates" className="flex flex-col gap-2 lg:col-span-2">
            <h2 className="text-sm font-semibold">Contracts and agreed rates</h2>
            <p className="text-pretty text-xs text-muted-foreground">
              New claims pick the contract that covers the accident date. Old versions stay on record so past claims keep their pricing.
            </p>
            <Card className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead className="border-b border-border text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2 font-medium">Version</th>
                    <th className="px-4 py-2 font-medium">Effective</th>
                    <th className="px-4 py-2 text-right font-medium">Labour / hr</th>
                    <th className="px-4 py-2 text-right font-medium">Paint / hr</th>
                    <th className="px-4 py-2 text-right font-medium">Parts markup</th>
                    <th className="px-4 py-2 text-right font-medium">Discount</th>
                    <th className="px-4 py-2 text-right font-medium">Terms</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {contracts.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-4 py-6 text-center text-muted-foreground">
                        No contracts yet. Without one, estimate prices must be typed in by hand.
                      </td>
                    </tr>
                  )}
                  {contracts.map((c) => {
                    const current = c.effective_from <= today && (!c.effective_to || c.effective_to >= today)
                    return (
                      <tr key={c.id}>
                        <td className="px-4 py-2">
                          <span className="font-medium">{c.version_label}</span>
                          {current && <StatusBadge label="Current" className="ml-2 bg-primary/15 text-primary" />}
                          {c.notes && <span className="block text-xs text-muted-foreground">{c.notes}</span>}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2 text-xs">
                          {c.effective_from} to {c.effective_to ?? "open"}
                        </td>
                        <td className="px-4 py-2 text-right tabular-nums">{aed(c.labour_rate)}</td>
                        <td className="px-4 py-2 text-right tabular-nums">{aed(c.paint_rate)}</td>
                        <td className="px-4 py-2 text-right tabular-nums">{Number(c.parts_markup_pct)}%</td>
                        <td className="px-4 py-2 text-right tabular-nums">{Number(c.discount_pct)}%</td>
                        <td className="px-4 py-2 text-right tabular-nums">{c.payment_terms_days ?? company.payment_terms_days}d</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </Card>
            {canManage && (
              <details className="rounded-lg border border-border">
                <summary className="cursor-pointer px-4 py-3 text-sm font-medium">+ Add contract version</summary>
                <div className="border-t border-border p-4">
                  <ActionForm action={addInsuranceContract.bind(null, id)}>
                    <div className="grid gap-3 sm:grid-cols-4">
                      <FormField label="Version name *">
                        <Input name="version_label" required placeholder="2026 rates" />
                      </FormField>
                      <FormField label="Effective from *">
                        <Input name="effective_from" type="date" required />
                      </FormField>
                      <FormField label="Effective to">
                        <Input name="effective_to" type="date" />
                      </FormField>
                      <FormField label="Payment terms (days)">
                        <Input name="payment_terms_days" type="number" min={0} placeholder={String(company.payment_terms_days)} />
                      </FormField>
                      <FormField label="Labour rate / hr">
                        <Input name="labour_rate" type="number" min={0} step="0.01" />
                      </FormField>
                      <FormField label="Paint rate / hr">
                        <Input name="paint_rate" type="number" min={0} step="0.01" />
                      </FormField>
                      <FormField label="Parts markup %">
                        <Input name="parts_markup_pct" type="number" min={0} step="0.01" />
                      </FormField>
                      <FormField label="Discount %">
                        <Input name="discount_pct" type="number" min={0} step="0.01" />
                      </FormField>
                      <FormField label="Notes / discount rules" className="sm:col-span-4">
                        <Input name="notes" />
                      </FormField>
                    </div>
                    <div>
                      <SubmitButton>Add contract</SubmitButton>
                    </div>
                  </ActionForm>
                </div>
              </details>
            )}
          </section>

          <section aria-label="Contacts" className="flex flex-col gap-2">
            <h2 className="text-sm font-semibold">Contacts and surveyors</h2>
            <Card className="flex flex-col divide-y divide-border">
              {contacts.length === 0 && <p className="px-4 py-6 text-center text-sm text-muted-foreground">No contacts yet.</p>}
              {contacts.map((c) => (
                <div key={c.id} className={`flex items-center justify-between gap-3 px-4 py-2 text-sm ${c.is_active ? "" : "opacity-60"}`}>
                  <div className="flex min-w-0 flex-col">
                    <span className="font-medium">
                      {c.full_name} <span className="text-xs font-normal text-muted-foreground">· {CONTACT_ROLE_LABEL[c.contact_role]}</span>
                    </span>
                    <span className="truncate text-xs text-muted-foreground">{[c.phone, c.email].filter(Boolean).join(" · ") || "No contact details"}</span>
                  </div>
                  {canManage && (
                    <ActionButton action={setInsuranceContactActive.bind(null, c.id, id, !c.is_active)} variant="ghost">
                      {c.is_active ? "Deactivate" : "Reactivate"}
                    </ActionButton>
                  )}
                </div>
              ))}
            </Card>
            {canManage && (
              <Card className="p-4">
                <ActionForm action={addInsuranceContact.bind(null, id)}>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <FormField label="Name *">
                      <Input name="full_name" required />
                    </FormField>
                    <FormField label="Role">
                      <Select name="contact_role" defaultValue="surveyor">
                        {CONTACT_ROLES.map((r) => (
                          <option key={r} value={r}>
                            {CONTACT_ROLE_LABEL[r]}
                          </option>
                        ))}
                      </Select>
                    </FormField>
                    <FormField label="Phone">
                      <Input name="phone" type="tel" />
                    </FormField>
                    <FormField label="Email">
                      <Input name="email" type="email" />
                    </FormField>
                  </div>
                  <div>
                    <SubmitButton>Add contact</SubmitButton>
                  </div>
                </ActionForm>
              </Card>
            )}
          </section>

          <section aria-label="Company profile" className="flex flex-col gap-2">
            <h2 className="text-sm font-semibold">Company profile</h2>
            <Card className="p-4">
              {canManage ? (
                <CompanyForm action={updateInsuranceCompany.bind(null, id)} values={company as CompanyValues} submitLabel="Save changes" />
              ) : (
                <dl className="grid grid-cols-2 gap-3 text-sm">
                  {[
                    ["Phone", company.phone],
                    ["Email", company.email],
                    ["Website", company.website],
                    ["Address", company.address],
                    ["Required documents", (company.required_documents as string[]).join(", ")],
                  ].map(([k, v]) => (
                    <div key={k} className="flex flex-col">
                      <dt className="text-xs text-muted-foreground">{k}</dt>
                      <dd>{v || "–"}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </Card>
          </section>
        </div>
      </main>
    </AppShell>
  )
}
