export const STORE_STATUSES = [
  { value: "pending", label: "Pending", chip: "border-yellow-500/40 bg-yellow-500/10 text-yellow-300" },
  { value: "preparing", label: "Preparing", chip: "border-sky-500/40 bg-sky-500/10 text-sky-300" },
  { value: "issued", label: "Issued", chip: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300" },
  { value: "rejected", label: "Rejected", chip: "border-red-500/40 bg-red-500/10 text-red-300" },
  { value: "cancelled", label: "Cancelled", chip: "border-border text-muted-foreground" },
] as const

export const STORE_DEPARTMENTS: Record<string, string> = {
  workshop: "Workshop",
  parts_sales: "Spare Parts Sales",
  purchasing: "Purchasing",
  store: "Store",
}

export const STORE_KINDS: Record<string, string> = {
  job_card: "Job card",
  direct_sale: "Direct sale",
  customer_order: "Customer order",
  transfer: "Transfer",
  return: "Return",
}

export function storeStatus(value: string) {
  return STORE_STATUSES.find((s) => s.value === value) ?? STORE_STATUSES[0]
}
