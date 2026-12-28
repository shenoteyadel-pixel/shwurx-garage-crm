export function money(amount: number, currency: string) {
  return `${amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`
}

export function when(iso: string | null) {
  return iso ? new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "—"
}

export const QUALITY: Record<string, string> = {
  genuine: "Genuine",
  oem_supplier: "OEM supplier",
  aftermarket: "Aftermarket",
  used: "Used",
  refurbished: "Refurbished",
}

export const AVAILABILITY: Record<string, string> = { in_stock: "In stock", to_order: "To order", backorder: "Backorder" }

export const ACTION_LABEL: Record<string, string> = {
  customer_approve: "Approve order",
  customer_decline: "Decline order",
  confirm: "Confirm order",
  ship: "Mark shipped",
  receive: "Record delivery",
  complete: "Mark completed",
  cancel: "Cancel order",
  created: "Order created",
}
