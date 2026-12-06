export type ProfileFieldType = "text" | "money" | "year" | "int" | "date" | "month"

export type ProfileField = {
  key: string
  label: string
  type: ProfileFieldType
  group: "Identity" | "Legal & Registration" | "Capital & Ownership" | "Financial Position"
  hint?: string
}

export const PROFILE_FIELDS: ProfileField[] = [
  { key: "trading_brand", label: "Trading brand", type: "text", group: "Identity" },
  { key: "company_name", label: "Company name", type: "text", group: "Identity" },
  { key: "country", label: "Country", type: "text", group: "Identity" },
  { key: "currency", label: "Currency", type: "text", group: "Identity" },
  { key: "established_year", label: "Established", type: "year", group: "Identity" },
  { key: "rebranding_year", label: "Rebranding year", type: "year", group: "Identity" },
  { key: "employee_count", label: "Employee count", type: "int", group: "Identity" },

  { key: "legal_company_name", label: "Legal company name", type: "text", group: "Legal & Registration" },
  { key: "legal_structure", label: "Legal structure", type: "text", group: "Legal & Registration", hint: "e.g. LLC, Sole Establishment" },
  { key: "trade_license_number", label: "Trade license number", type: "text", group: "Legal & Registration" },
  { key: "trade_license_expiry", label: "Trade license expiry", type: "date", group: "Legal & Registration" },
  { key: "vat_trn", label: "VAT registration (TRN)", type: "text", group: "Legal & Registration" },
  { key: "corporate_tax_trn", label: "Corporate tax registration", type: "text", group: "Legal & Registration" },
  { key: "financial_year_start_month", label: "Financial year starts", type: "month", group: "Legal & Registration" },

  { key: "registered_capital", label: "Registered capital (reported)", type: "money", group: "Capital & Ownership", hint: "Not the same as valuation, cash or paid-up capital" },
  { key: "paid_up_capital", label: "Paid-up capital", type: "money", group: "Capital & Ownership" },
  { key: "ownership_summary", label: "Ownership", type: "text", group: "Capital & Ownership" },
  { key: "shareholders_summary", label: "Shareholders", type: "text", group: "Capital & Ownership", hint: "Names and % shares" },

  { key: "annual_rent", label: "Annual rent", type: "money", group: "Financial Position" },
  { key: "total_assets", label: "Total assets", type: "money", group: "Financial Position" },
  { key: "total_liabilities", label: "Total liabilities", type: "money", group: "Financial Position" },
  { key: "outstanding_loans", label: "Outstanding loans", type: "money", group: "Financial Position" },
  { key: "financing_requirement", label: "Financing requirement", type: "money", group: "Financial Position" },
]

export const PROFILE_GROUPS = ["Identity", "Legal & Registration", "Capital & Ownership", "Financial Position"] as const

export const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
]

export type CorporateProfile = Record<string, string | number | null> & {
  verified_fields: string[]
  updated_at: string | null
}
