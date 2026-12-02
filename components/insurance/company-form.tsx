"use client"

import { Input, Select, Textarea } from "@/components/ui"
import { ActionForm, FormField, SubmitButton } from "@/components/insurance/action-form"
import type { ActionResult } from "@/lib/actions-insurance"

export type CompanyValues = {
  legal_name: string
  short_name: string | null
  trn: string | null
  address: string | null
  phone: string | null
  email: string | null
  website: string | null
  payment_terms_days: number
  status: string
  required_documents: string[]
  notes: string | null
}

export function CompanyForm({
  action,
  values,
  redirectBase,
  submitLabel,
}: {
  action: (fd: FormData) => Promise<ActionResult>
  values?: CompanyValues
  redirectBase?: string
  submitLabel: string
}) {
  return (
    <ActionForm action={action} redirectBase={redirectBase} reset={!values}>
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField label="Legal name *">
          <Input name="legal_name" required defaultValue={values?.legal_name} />
        </FormField>
        <FormField label="Short name">
          <Input name="short_name" defaultValue={values?.short_name ?? ""} placeholder="e.g. AXA" />
        </FormField>
        <FormField label="TRN">
          <Input name="trn" defaultValue={values?.trn ?? ""} />
        </FormField>
        <FormField label="Status">
          <Select name="status" defaultValue={values?.status ?? "active"}>
            <option value="active">Active</option>
            <option value="prospect">Prospect</option>
            <option value="inactive">Inactive</option>
          </Select>
        </FormField>
        <FormField label="Phone">
          <Input name="phone" type="tel" defaultValue={values?.phone ?? ""} />
        </FormField>
        <FormField label="Email">
          <Input name="email" type="email" defaultValue={values?.email ?? ""} />
        </FormField>
        <FormField label="Website">
          <Input name="website" defaultValue={values?.website ?? ""} />
        </FormField>
        <FormField label="Payment terms (days)">
          <Input name="payment_terms_days" type="number" min={0} defaultValue={values?.payment_terms_days ?? 60} />
        </FormField>
        <FormField label="Address" className="sm:col-span-2">
          <Input name="address" defaultValue={values?.address ?? ""} />
        </FormField>
        <FormField label="Required documents (one per line)" className="sm:col-span-2">
          <Textarea
            name="required_documents"
            rows={3}
            defaultValue={values?.required_documents.join("\n") ?? ""}
            placeholder={"Police report\nDriving licence\nRegistration card"}
          />
        </FormField>
        <FormField label="Notes" className="sm:col-span-2">
          <Textarea name="notes" rows={2} defaultValue={values?.notes ?? ""} />
        </FormField>
      </div>
      <div>
        <SubmitButton>{submitLabel}</SubmitButton>
      </div>
    </ActionForm>
  )
}
