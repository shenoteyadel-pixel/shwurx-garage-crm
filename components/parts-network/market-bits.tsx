import { cn } from "@/lib/utils"

const TONE: Record<string, string> = {
  approved: "bg-emerald-600 text-primary-foreground",
  completed: "bg-emerald-600 text-primary-foreground",
  delivered: "bg-emerald-600 text-primary-foreground",
  awarded: "bg-emerald-600 text-primary-foreground",
  accepted: "bg-emerald-600 text-primary-foreground",
  pending: "bg-amber-500 text-foreground",
  pending_customer_approval: "bg-amber-500 text-foreground",
  partially_awarded: "bg-amber-500 text-foreground",
  open: "bg-primary text-primary-foreground",
  placed: "bg-primary text-primary-foreground",
  confirmed: "bg-primary text-primary-foreground",
  shipped: "bg-primary text-primary-foreground",
  active: "bg-primary text-primary-foreground",
  rejected: "bg-destructive text-destructive-foreground",
  declined: "bg-destructive text-destructive-foreground",
  cancelled: "bg-muted text-muted-foreground",
  withdrawn: "bg-muted text-muted-foreground",
  not_selected: "bg-muted text-muted-foreground",
  expired: "bg-muted text-muted-foreground",
}

export function StatusPill({ status }: { status: string }) {
  return <span className={cn("inline-flex whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-semibold capitalize", TONE[status] ?? "bg-muted text-muted-foreground")}>{status.replace(/_/g, " ")}</span>
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{children}</p>
}

export const QUALITY_LABEL: Record<string, string> = { genuine: "Genuine", oem_supplier: "OEM supplier", aftermarket: "Aftermarket", used: "Used" }
