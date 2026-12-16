export const SALES_STATUSES = [
  { value: "draft", label: "Draft", hint: "Not sent to the store yet", chip: "border-border text-muted-foreground" },
  { value: "confirmed", label: "Waiting for stock", hint: "Some parts are short", chip: "border-amber-500/40 bg-amber-500/10 text-amber-300" },
  { value: "reserved", label: "At the store", hint: "Store is preparing the parts", chip: "border-sky-500/40 bg-sky-500/10 text-sky-300" },
  { value: "issued", label: "Ready to invoice", hint: "Store issued all parts", chip: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300" },
  { value: "invoiced", label: "Invoiced", hint: "Invoice created", chip: "border-primary/40 bg-primary/10 text-foreground" },
  { value: "returned", label: "Returned", hint: "All parts returned", chip: "border-border text-muted-foreground" },
  { value: "cancelled", label: "Cancelled", hint: "Order cancelled", chip: "border-red-500/40 bg-red-500/10 text-red-300" },
] as const

export function salesStatus(value: string) {
  return SALES_STATUSES.find((s) => s.value === value) ?? { value, label: value, hint: "", chip: "border-border text-muted-foreground" }
}

export const aed = (n: number | string | null | undefined) =>
  `AED ${(Number(n) || 0).toLocaleString("en-AE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
