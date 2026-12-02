import Link from "next/link"
import { getShellUser } from "@/lib/shell-user"
import { AppShell } from "@/components/app-shell"
import { createClient } from "@/lib/supabase/server"
import { requirePageAccess } from "@/lib/rbac/context"
import { Card, Input, Select, Textarea } from "@/components/ui"
import { InsuranceHeader } from "@/components/insurance/insurance-header"
import { ActionForm, FormField, SubmitButton } from "@/components/insurance/action-form"
import { createInsuranceClaim } from "@/lib/actions-insurance"

export const metadata = { title: "New Insurance Claim · SHWURX Auto Service Center" }

export default async function NewInsuranceClaimPage({ searchParams }: { searchParams: Promise<{ job?: string }> }) {
  await requirePageAccess(["insurance.manage"], "New insurance claim")
  const { job } = await searchParams
  const [user, sb] = await Promise.all([getShellUser(), createClient()])
  const [{ data: companies }, { data: jobs }] = await Promise.all([
    sb.from("insurance_companies").select("id, legal_name, short_name").eq("status", "active").order("legal_name"),
    sb
      .from("jobs")
      .select("id, job_number, customer_name, plate_number, vehicle_make, vehicle_model")
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(300),
  ])

  return (
    <AppShell user={user}>
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-4 md:p-6">
        <InsuranceHeader title="New insurance claim" description="Open the job card first, then link it here. The customer and vehicle come from the job card." />

        {!companies?.length ? (
          <Card className="p-6 text-sm">
            No active insurance companies yet.{" "}
            <Link href="/insurance/companies" className="font-medium text-primary hover:underline">
              Add one first
            </Link>
            .
          </Card>
        ) : (
          <Card className="p-4">
            <ActionForm action={createInsuranceClaim} redirectBase="/insurance/claims">
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField label="Insurance company *">
                  <Select name="company_id" required defaultValue="">
                    <option value="" disabled>
                      Choose insurer
                    </option>
                    {companies.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.short_name ? `${c.short_name} – ${c.legal_name}` : c.legal_name}
                      </option>
                    ))}
                  </Select>
                </FormField>
                <FormField label="Job card *">
                  <Select name="job_id" required defaultValue={job ?? ""}>
                    <option value="" disabled>
                      Choose job card
                    </option>
                    {(jobs ?? []).map((j) => (
                      <option key={j.id} value={j.id}>
                        {[j.job_number, j.plate_number, j.vehicle_make, j.vehicle_model, j.customer_name && `· ${j.customer_name}`]
                          .filter(Boolean)
                          .join(" ")}
                      </option>
                    ))}
                  </Select>
                </FormField>
                <FormField label="Claim type">
                  <Select name="claim_type" defaultValue="comprehensive">
                    <option value="comprehensive">Comprehensive</option>
                    <option value="third_party">Third party</option>
                  </Select>
                </FormField>
                <FormField label="Accident date">
                  <Input name="accident_date" type="date" />
                </FormField>
                <FormField label="Insurer claim number">
                  <Input name="claim_number" />
                </FormField>
                <FormField label="Policy number">
                  <Input name="policy_number" />
                </FormField>
                <FormField label="Police report number">
                  <Input name="police_report_number" />
                </FormField>
                <label className="flex items-center gap-2 self-end pb-2 text-sm">
                  <input type="checkbox" name="towing" className="size-4 accent-primary" />
                  Vehicle was towed in
                </label>
                <FormField label="Customer excess (AED)">
                  <Input name="customer_excess" type="number" min={0} step="0.01" defaultValue={0} />
                </FormField>
                <FormField label="Betterment (AED)">
                  <Input name="betterment" type="number" min={0} step="0.01" defaultValue={0} />
                </FormField>
                <FormField label="Coverage notes" className="sm:col-span-2">
                  <Textarea name="coverage_notes" rows={3} placeholder="What the policy covers and does not cover" />
                </FormField>
              </div>
              <div>
                <SubmitButton>Create claim</SubmitButton>
              </div>
            </ActionForm>
          </Card>
        )}
      </main>
    </AppShell>
  )
}
