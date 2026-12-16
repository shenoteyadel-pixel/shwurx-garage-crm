import Link from "next/link"
import { createClient, createServiceClient } from "@/lib/supabase/server"
import { getShellUser } from "@/lib/shell-user"
import { AppShell } from "@/components/app-shell"
import { Card } from "@/components/ui"
import { STORE_DEPARTMENTS, STORE_KINDS, STORE_STATUSES, storeStatus } from "@/lib/store-labels"
import { cn } from "@/lib/utils"
import { PackageCheck, ChevronRight, AlertTriangle } from "lucide-react"

type Row = {
  id: string
  request_number: string
  department: string
  kind: string
  reference: string | null
  status: string
  requested_by: string | null
  created_at: string
  store_request_items: { item_id: string; quantity: number; issued_qty: number; inventory_items: { name: string; sku: string | null } | null }[]
}

const OPEN = ["pending", "preparing"]

export default async function StorePage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; dept?: string }>
}) {
  const { status, dept } = await searchParams
  const user = await getShellUser()
  const supabase = await createClient()

  const href = (next: { status?: string | null; dept?: string | null }) => {
    const p = new URLSearchParams()
    const s = next.status === undefined ? status : next.status
    const d = next.dept === undefined ? dept : next.dept
    if (s) p.set("status", s)
    if (d) p.set("dept", d)
    const qs = p.toString()
    return qs ? `/store?${qs}` : "/store"
  }

  let query = supabase
    .from("store_requests")
    .select(
      "id, request_number, department, kind, reference, status, requested_by, created_at, store_request_items(item_id, quantity, issued_qty, inventory_items(name, sku))",
    )
    .order("created_at", { ascending: status && !OPEN.includes(status) ? false : true })
    .limit(200)
  query = status ? query.eq("status", status) : query.in("status", OPEN)
  if (dept) query = query.eq("department", dept)
  const { data } = await query
  const rows = (data ?? []) as unknown as Row[]

  const { data: countRows } = await supabase.from("store_requests").select("status").in("status", OPEN)
  const counts = { pending: 0, preparing: 0 } as Record<string, number>
  for (const r of countRows ?? []) counts[r.status] = (counts[r.status] ?? 0) + 1

  const itemIds = [...new Set(rows.flatMap((r) => r.store_request_items.map((i) => i.item_id)))]
  const userIds = [...new Set(rows.map((r) => r.requested_by).filter(Boolean))] as string[]
  const svc = createServiceClient()
  const [{ data: levels }, { data: people }] = await Promise.all([
    itemIds.length
      ? supabase.from("stock_levels").select("id, physical").in("id", itemIds)
      : Promise.resolve({ data: [] as { id: string; physical: number }[] }),
    userIds.length
      ? svc.from("profiles").select("id, full_name").in("id", userIds)
      : Promise.resolve({ data: [] as { id: string; full_name: string | null }[] }),
  ])
  const onHand = new Map((levels ?? []).map((l) => [l.id, Number(l.physical) || 0]))
  const names = new Map((people ?? []).map((p) => [p.id, p.full_name ?? "Staff"]))

  const tabs = [
    { value: null, label: "Open", count: counts.pending + counts.preparing },
    { value: "pending", label: "Pending", count: counts.pending },
    { value: "preparing", label: "Preparing", count: counts.preparing },
    { value: "issued", label: "Issued" },
    { value: "rejected", label: "Rejected" },
  ]

  return (
    <AppShell user={user}>
      <div className="mb-6 flex flex-col gap-1">
        <h1 className="text-balance text-2xl font-bold tracking-tight">Store Requests</h1>
        <p className="text-pretty text-sm text-muted-foreground">
          Every part leaving the store starts here. Open a request, scan each part, and stock goes down only when you issue it.
        </p>
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Status" className="flex flex-wrap rounded-lg border border-border p-1 text-xs font-medium">
          {tabs.map((t) => {
            const active = (status ?? null) === t.value
            return (
              <Link
                key={t.label}
                href={href({ status: t.value })}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-1.5 rounded-md px-3 py-1.5",
                  active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {t.label}
                {t.count !== undefined && <span className="tabular-nums opacity-80">{t.count}</span>}
              </Link>
            )
          })}
        </nav>
        <nav aria-label="Department" className="flex flex-wrap gap-2 text-xs">
          {[null, ...Object.keys(STORE_DEPARTMENTS)].map((d) => (
            <Link
              key={d ?? "all"}
              href={href({ dept: d })}
              className={cn(
                "rounded-full border px-3 py-1",
                (dept ?? null) === d ? "border-primary bg-primary/10 text-foreground" : "border-border text-muted-foreground hover:text-foreground",
              )}
            >
              {d ? STORE_DEPARTMENTS[d] : "All departments"}
            </Link>
          ))}
        </nav>
      </div>

      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <div className="flex flex-col items-center gap-2 p-12 text-center text-muted-foreground">
            <PackageCheck className="h-8 w-8" aria-hidden />
            <p className="text-sm">{status ? "No requests with this status." : "Nothing waiting. The store queue is clear."}</p>
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((r) => {
              const st = storeStatus(r.status)
              const lines = r.store_request_items
              const totalQty = lines.reduce((a, l) => a + Number(l.quantity), 0)
              const issuedQty = lines.reduce((a, l) => a + Number(l.issued_qty), 0)
              const short = OPEN.includes(r.status) && lines.some((l) => (onHand.get(l.item_id) ?? 0) < Number(l.quantity) - Number(l.issued_qty))
              return (
                <li key={r.id}>
                  <Link href={`/store/${r.id}`} className="flex flex-wrap items-center gap-4 p-4 transition hover:bg-muted/40">
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-semibold">{r.request_number}</span>
                        <span className="rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground">
                          {STORE_DEPARTMENTS[r.department] ?? r.department} · {STORE_KINDS[r.kind] ?? r.kind}
                        </span>
                        {r.reference && <span className="text-xs text-muted-foreground">{r.reference}</span>}
                        {short && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-red-500/40 bg-red-500/10 px-2 py-0.5 text-[11px] text-red-300">
                            <AlertTriangle className="h-3 w-3" aria-hidden /> Not enough on shelf
                          </span>
                        )}
                      </div>
                      <p className="truncate text-sm">
                        {lines
                          .slice(0, 3)
                          .map((l) => `${l.inventory_items?.name ?? "Part"} × ${Number(l.quantity)}`)
                          .join(", ")}
                        {lines.length > 3 ? ` +${lines.length - 3} more` : ""}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {r.requested_by ? names.get(r.requested_by) ?? "Staff" : "System"} ·{" "}
                        {new Date(r.created_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-xs tabular-nums text-muted-foreground">
                        {issuedQty}/{totalQty} issued
                      </span>
                      <span className={cn("rounded-full border px-2.5 py-0.5 text-xs", st.chip)}>{st.label}</span>
                      <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden />
                    </div>
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
      </Card>
      <p className="sr-only">Statuses: {STORE_STATUSES.map((s) => s.label).join(", ")}</p>
    </AppShell>
  )
}
