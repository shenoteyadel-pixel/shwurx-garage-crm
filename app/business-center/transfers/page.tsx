import Link from "next/link"
import { createClient } from "@/lib/supabase/server"
import { Card } from "@/components/ui"
import { TransferForm } from "@/components/business-center/transfer-form"
import { DeleteTransferButton } from "@/components/business-center/delete-transfer-button"
import { purposeLabel, type Option } from "@/lib/business-center/transfers"

const aed = new Intl.NumberFormat("en-AE", { style: "currency", currency: "AED", maximumFractionDigits: 2 })

function dubaiToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai" }).format(new Date())
}

function shiftMonth(month: string, delta: number) {
  const [y, m] = month.split("-").map(Number)
  const d = new Date(Date.UTC(y, m - 1 + delta, 1))
  return d.toISOString().slice(0, 7)
}

export default async function TransfersPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const today = dubaiToday()
  const { month: rawMonth } = await searchParams
  const month = rawMonth && /^\d{4}-(0[1-9]|1[0-2])$/.test(rawMonth) ? rawMonth : today.slice(0, 7)
  const start = `${month}-01`
  const end = `${shiftMonth(month, 1)}-01`

  const supabase = await createClient()
  const [transfersRes, staffRes, suppliersRes] = await Promise.all([
    supabase
      .from("bank_transfers")
      .select(
        "id, transfer_date, amount, recipient_type, payee_name, purpose, from_account, reference, notes, staff:profiles!bank_transfers_staff_id_fkey(full_name), supplier:suppliers(name)",
      )
      .is("deleted_at", null)
      .gte("transfer_date", start)
      .lt("transfer_date", end)
      .order("transfer_date", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase.from("profiles").select("id, full_name").eq("is_active", true).neq("role", "customer").order("full_name"),
    supabase.from("suppliers").select("id, name").is("deleted_at", null).order("name"),
  ])

  if (transfersRes.error) {
    return (
      <Card className="p-6">
        <p className="text-sm text-destructive">Could not load transfers: {transfersRes.error.message}</p>
      </Card>
    )
  }

  const one = <T,>(v: T | T[] | null): T | null => (Array.isArray(v) ? (v[0] ?? null) : v)
  const rows = (transfersRes.data ?? []).map((t) => ({
    ...t,
    amount: Number(t.amount),
    payee:
      t.recipient_type === "staff"
        ? (one(t.staff as unknown as { full_name: string | null } | null)?.full_name ?? "Staff")
        : t.recipient_type === "supplier"
          ? (one(t.supplier as unknown as { name: string } | null)?.name ?? "Supplier")
          : (t.payee_name ?? "Other"),
  }))

  const staff: Option[] = (staffRes.data ?? []).map((s) => ({ id: s.id, name: s.full_name || "Unnamed" }))
  const suppliers: Option[] = (suppliersRes.data ?? []).map((s) => ({ id: s.id, name: s.name }))

  const monthTotal = rows.reduce((s, r) => s + r.amount, 0)
  const todayTotal = rows.filter((r) => r.transfer_date === today).reduce((s, r) => s + r.amount, 0)
  const byPayee = Object.entries(
    rows.reduce<Record<string, number>>((acc, r) => {
      acc[r.payee] = (acc[r.payee] ?? 0) + r.amount
      return acc
    }, {}),
  ).sort((a, b) => b[1] - a[1])

  const monthLabel = new Date(`${start}T00:00:00Z`).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  })
  const isCurrent = month === today.slice(0, 7)

  return (
    <div className="flex flex-col gap-5">
      <TransferForm staff={staff} suppliers={suppliers} today={today} />

      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-foreground">{monthLabel}</h2>
        <div className="flex items-center gap-2 text-sm">
          <Link
            href={`/business-center/transfers?month=${shiftMonth(month, -1)}`}
            className="rounded border border-border px-2.5 py-1 text-muted-foreground hover:text-foreground"
          >
            Previous
          </Link>
          {!isCurrent && (
            <Link
              href={`/business-center/transfers?month=${shiftMonth(month, 1)}`}
              className="rounded border border-border px-2.5 py-1 text-muted-foreground hover:text-foreground"
            >
              Next
            </Link>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {isCurrent && (
          <Card className="p-4">
            <p className="text-xs text-muted-foreground">Sent today</p>
            <p className="mt-1 font-mono text-xl font-semibold text-foreground">{aed.format(todayTotal)}</p>
          </Card>
        )}
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Sent this month</p>
          <p className="mt-1 font-mono text-xl font-semibold text-foreground">{aed.format(monthTotal)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Transfers</p>
          <p className="mt-1 font-mono text-xl font-semibold text-foreground">{rows.length}</p>
        </Card>
      </div>

      {byPayee.length > 0 && (
        <Card className="p-4">
          <h3 className="text-sm font-semibold text-foreground">Total by person / supplier</h3>
          <ul className="mt-3 flex flex-col gap-2">
            {byPayee.map(([name, total]) => (
              <li key={name} className="flex items-center justify-between gap-3 text-sm">
                <span className="text-foreground">{name}</span>
                <span className="font-mono text-foreground">{aed.format(total)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card className="overflow-x-auto">
        {rows.length === 0 ? (
          <p className="p-6 text-sm text-muted-foreground">No transfers recorded for {monthLabel}.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-border text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium">Date</th>
                <th className="px-4 py-2 font-medium">Sent to</th>
                <th className="px-4 py-2 font-medium">Purpose</th>
                <th className="px-4 py-2 font-medium">Account / Ref</th>
                <th className="px-4 py-2 text-right font-medium">Amount</th>
                <th className="px-4 py-2">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-border last:border-0 align-top">
                  <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground">{r.transfer_date}</td>
                  <td className="px-4 py-2.5">
                    <p className="text-foreground">{r.payee}</p>
                    {r.notes && <p className="text-xs leading-relaxed text-muted-foreground">{r.notes}</p>}
                  </td>
                  <td className="px-4 py-2.5 text-foreground">{purposeLabel(r.purpose)}</td>
                  <td className="px-4 py-2.5 text-xs text-muted-foreground">
                    {[r.from_account, r.reference].filter(Boolean).join(" / ") || "—"}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono text-foreground">
                    {aed.format(r.amount)}
                  </td>
                  <td className="px-2 py-1.5 text-right">
                    <DeleteTransferButton id={r.id} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  )
}
