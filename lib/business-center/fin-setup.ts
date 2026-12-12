export type FieldOption = { value: string; label: string }

export type FieldSpec = {
  name: string
  label: string
  type: "text" | "number" | "date" | "select" | "textarea" | "checkbox"
  required?: boolean
  options?: readonly FieldOption[]
  step?: string
  min?: string
  placeholder?: string
  defaultValue?: string
  defaultChecked?: boolean
  hint?: string
  full?: boolean
}

export const ACCOUNT_KINDS = [
  { value: "bank", label: "Bank account" },
  { value: "cash", label: "Cash / petty cash" },
] as const

export const LOAN_KINDS = [
  { value: "term_loan", label: "Bank term loan" },
  { value: "invoice_financing", label: "Invoice financing" },
  { value: "overdraft", label: "Overdraft / credit line" },
  { value: "shareholder_loan", label: "Loan from owner / shareholder" },
  { value: "other", label: "Other loan" },
] as const

export const ASSET_CATEGORIES = [
  { value: "equipment", label: "Workshop equipment" },
  { value: "vehicle", label: "Vehicle" },
  { value: "furniture", label: "Furniture & fit-out" },
  { value: "it", label: "Computers & IT" },
  { value: "leasehold", label: "Leasehold improvements" },
  { value: "other", label: "Other" },
] as const

export const ASSET_FUNDING = [
  { value: "cash", label: "Paid by the company" },
  { value: "owner", label: "Paid by owner (counts as capital)" },
] as const

export const EQUITY_KINDS = [
  { value: "share_capital", label: "Share capital paid in" },
  { value: "contribution", label: "Extra money put in by owner" },
  { value: "drawing", label: "Money taken out by owner" },
] as const

export const FIN_TABLES = ["fin_bank_accounts", "fin_loans", "fin_assets", "fin_equity"] as const
export type FinTable = (typeof FIN_TABLES)[number]

export const labelOf = (list: readonly FieldOption[], v: string) => list.find((o) => o.value === v)?.label ?? v

export function monthsBetween(fromIso: string, toIso: string) {
  const [fy, fm, fd] = fromIso.split("-").map(Number)
  const [ty, tm, td] = toIso.split("-").map(Number)
  const m = (ty - fy) * 12 + (tm - fm) - (td < fd ? 1 : 0)
  return Math.max(0, m)
}

export function assetBookValue(
  a: { cost: number; salvage_value: number; useful_life_months: number; purchase_date: string },
  asOf: string,
) {
  const used = Math.min(monthsBetween(a.purchase_date, asOf), a.useful_life_months)
  const depreciable = Math.max(0, a.cost - a.salvage_value)
  const accumulated = Math.round((depreciable * used * 100) / a.useful_life_months) / 100
  return { accumulated, bookValue: Math.round((a.cost - accumulated) * 100) / 100 }
}
