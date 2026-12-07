export const TRANSFER_PURPOSES = [
  { value: "parts_purchase", label: "Parts purchase" },
  { value: "petty_cash", label: "Petty cash" },
  { value: "supplier_payment", label: "Supplier payment" },
  { value: "salary", label: "Salary / advance" },
  { value: "rent", label: "Rent" },
  { value: "utilities", label: "Utilities" },
  { value: "other", label: "Other" },
] as const

export const RECIPIENT_TYPES = [
  { value: "staff", label: "Staff (purchaser, etc.)" },
  { value: "supplier", label: "Supplier" },
  { value: "other", label: "Other payee" },
] as const

export type TransferPurpose = (typeof TRANSFER_PURPOSES)[number]["value"]
export type RecipientType = (typeof RECIPIENT_TYPES)[number]["value"]

export const purposeLabel = (v: string) => TRANSFER_PURPOSES.find((p) => p.value === v)?.label ?? v

export type TransferRow = {
  id: string
  transfer_date: string
  amount: number
  recipient_type: RecipientType
  payee: string
  purpose: string
  from_account: string | null
  reference: string | null
  notes: string | null
}

export type Option = { id: string; name: string }
