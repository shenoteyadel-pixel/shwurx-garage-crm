import Link from "next/link"
import { createClient } from "@/lib/supabase/server"
import { getShellUser } from "@/lib/shell-user"
import { ctxCan, getSessionContext } from "@/lib/rbac/context"
import { AppShell } from "@/components/app-shell"
import { Card } from "@/components/ui"
import { SALES_STATUSES, aed, salesStatus } from "@/lib/parts-sales-labels"
import { cn } from "@/lib/utils"
import { ChevronRight, Plus, ShoppingBag } from "lucide-react"

type Row = {
  id: string
  order_number: string
  customer_name: string
  customer_mobile: string | null
  status: string
  total: number
  created_at: string
  parts_sales_order_items: { quantity: number }[]
}

const OPEN = ["draft", "confirmed", "reserved", "issued"]

export default async function PartsSalesPage({ searchParams }: { searchParams: Promise<{ status?: string; q?: string }> }) {
  const { status, q } = await searchParams
  const [user, ctx, supabase] = await Promise.all([getShellUser(), getSessionContext(), createClient()])
  const canManage = ctxCan(ctx, "parts_sales.manage")

  let query = supabase
    .from("parts_sales_orders")
    .select("id, order_number, customer_name, customer_mobile, status, total, created_at, parts_sales_order_items(quantity)")
    .order("created_at", { ascending: false })
    .limit(200)
  query = status ? query.eq("status", status) : query.in("status", OPEN)
  const term = String(q ?? "").trim().replace(/[%,()]/g, " ").slice(0, 60)
  if (term) query = query.or(`order_number.ilike.%${term}%,customer_name.ilike.%${term}%,customer_mobile.ilike.%${term}%`)
  const { data } = await query
  const rows = (data ?? []) as unknown as Row[]

  const { data: countRows } = await supabase.from("parts_sales_orders").select("status").in("status", OPEN)
  const counts: Record<string, number> = {}
  for (const r of countRows ?? []) counts[r.status] = (counts[r.status] ?? 0) + 1
  const openCount = OPEN.reduce((s, k) => s + (counts[k] ?? 0), 0)

  const href = (s: string | null) => {
    const p = new URLSearchParams()
    if (s) p.set("status", s)
    if (term) p.set("q", term)
    const qs = p.toString()
    return qs ? `/parts-sales?${qs}` : "/parts-sales"
  }

  const tabs: { value: string | null; label: string; count?: number }[] = [
    { value: null, label: "Open", count: openCount },
    ...SALES_STATUSES.map((s) => ({ value: s.value, label: s.label, count: OPEN.includes(s.value) ? counts[s.value] ?? 0 : undefined })),
  ]

  return (
    <AppShell user={user}>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-balance text-2xl font-bold tracking-tight">Spare Parts Sales</h1>
          <p className="text-pretty text-sm text-muted-foreground">
            Counter sales. Create an order, the store issues the parts, then invoice and take payment.
          </p>
        </div>
        {canManage && (
          <Link
            href="/parts-sales/new"
            className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
          >
            <Plus className="h-4 w-4" aria-hidden /> New sale
          </Link>
        )}
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Status" className="flex flex-wrap rounded-lg border border-border p-1 text-xs font-medium">
          {tabs.map((t) => {
            const active = (status ?? null) === t.value
            return (
              <Link
                key={t.label}
                href={href(t.value)}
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
        <form action="/parts-sales" className="flex items-center gap-2">
          {status && <input type="hidden" name="status" value={status} />}
          <label htmlFor="sales-q" className="sr-only">
            Search orders
          </label>
          <input
            id="sales-q"
            name="q"
            defaultValue={term}
            placeholder="Order no., customer or mobile"
            className="h-9 w-64 rounded-md border border-border bg-background px-3 text-sm"
          />
        </form>
      </div>

      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <div className="flex flex-col items-center gap-2 p-12 text-center text-muted-foreground">
            <ShoppingBag className="h-8 w-8" aria-hidden />
            <p className="text-sm">{status || term ? "No orders match." : "No open sales orders."}</p>
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((r) => {
              const st = salesStatus(r.status)
              const qty = r.parts_sales_order_items.reduce((s, l) => s + Number(l.quantity), 0)
              return (
                <li key={r.id}>
                  <Link href={`/parts-sales/${r.id}`} className="flex flex-wrap items-center gap-4 p-4 transition hover:bg-muted/40">
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-semibold">{r.order_number}</span>
                        <span className="truncate text-sm">{r.customer_name}</span>
                        {r.customer_mobile && <span className="text-xs text-muted-foreground">{r.customer_mobile}</span>}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {r.parts_sales_order_items.length} line{r.parts_sales_order_items.length === 1 ? "" : "s"} · {qty} unit
                        {qty === 1 ? "" : "s"} · {new Date(r.created_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-sm font-semibold tabular-nums">{aed(r.total)}</span>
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
    </AppShell>
  )
}
