import Link from "next/link"
import { notFound } from "next/navigation"
import { createClient, createServiceClient } from "@/lib/supabase/server"
import { getShellUser } from "@/lib/shell-user"
import { AppShell } from "@/components/app-shell"
import { StoreIssuePanel, type IssueLine } from "@/components/store/store-issue-panel"
import { STORE_DEPARTMENTS, STORE_KINDS, storeStatus } from "@/lib/store-labels"
import { cn } from "@/lib/utils"
import { ArrowLeft, ExternalLink } from "lucide-react"

export default async function StoreRequestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound()
  const user = await getShellUser()
  const supabase = await createClient()

  const { data: req } = await supabase
    .from("store_requests")
    .select(
      "id, request_number, department, kind, reference, status, job_id, sales_order_id, requested_by, issued_by, issued_at, reject_reason, created_at, store_request_items(id, item_id, quantity, issued_qty, inventory_items(name, sku, oem_part_number, crm_part_id, supplier_part_number))",
    )
    .eq("id", id)
    .maybeSingle()
  if (!req) notFound()

  const items = (req.store_request_items ?? []) as unknown as {
    id: string
    item_id: string
    quantity: number
    issued_qty: number
    inventory_items: { name: string; sku: string | null; oem_part_number: string | null; crm_part_id: string | null; supplier_part_number: string | null } | null
  }[]

  const svc = createServiceClient()
  const people = [req.requested_by, req.issued_by].filter(Boolean) as string[]
  const [{ data: levels }, { data: profiles }] = await Promise.all([
    supabase.from("stock_levels").select("id, physical, available").in("id", items.map((i) => i.item_id)),
    people.length ? svc.from("profiles").select("id, full_name").in("id", people) : Promise.resolve({ data: [] as { id: string; full_name: string | null }[] }),
  ])
  const level = new Map((levels ?? []).map((l) => [l.id, { physical: Number(l.physical) || 0, available: Number(l.available) || 0 }]))
  const name = (uid: string | null) => (uid ? (profiles ?? []).find((p) => p.id === uid)?.full_name ?? "Staff" : "System")

  const lines: IssueLine[] = items.map((i) => {
    const it = i.inventory_items
    const codes = [it?.sku, it?.oem_part_number, it?.crm_part_id, it?.supplier_part_number]
      .map((c) => (c ?? "").trim().toUpperCase())
      .filter(Boolean)
    return {
      id: i.id,
      name: it?.name ?? "Part",
      primaryCode: it?.sku || it?.oem_part_number || it?.crm_part_id || null,
      codes: [...new Set(codes)],
      quantity: Number(i.quantity),
      issued: Number(i.issued_qty),
      onHand: level.get(i.item_id)?.physical ?? 0,
    }
  })

  const st = storeStatus(req.status)
  const canManage = user.permissions.includes("parts.manage")

  return (
    <AppShell user={user}>
      <Link href="/store" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" aria-hidden /> Store Requests
      </Link>

      <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-mono text-2xl font-bold tracking-tight">{req.request_number}</h1>
            <span className={cn("rounded-full border px-2.5 py-0.5 text-xs", st.chip)}>{st.label}</span>
          </div>
          <p className="text-sm text-muted-foreground">
            {STORE_DEPARTMENTS[req.department] ?? req.department} · {STORE_KINDS[req.kind] ?? req.kind} · requested by{" "}
            {name(req.requested_by)} on {new Date(req.created_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}
          </p>
          {req.status === "issued" && req.issued_at && (
            <p className="text-sm text-emerald-300">
              Issued by {name(req.issued_by)} on {new Date(req.issued_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}
            </p>
          )}
          {req.status === "rejected" && req.reject_reason && <p className="text-sm text-red-300">Rejected: {req.reject_reason}</p>}
        </div>
        {req.job_id && (
          <Link
            href={`/jobs/${req.job_id}`}
            className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-2 text-sm font-medium hover:border-primary/40"
          >
            Open job card {req.reference ? req.reference : ""} <ExternalLink className="h-3.5 w-3.5" aria-hidden />
          </Link>
        )}
      </header>

      <StoreIssuePanel requestId={req.id} status={req.status} lines={lines} canManage={canManage} />
    </AppShell>
  )
}
