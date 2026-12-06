import Link from "next/link"
import { getShellUser } from "@/lib/shell-user"
import { AppShell } from "@/components/app-shell"
import { createClient } from "@/lib/supabase/server"
import { Card } from "@/components/ui"
import { ContractsHeader } from "@/components/contracts/contracts-header"
import { STATUS_LABEL, STATUS_TONE, effectiveStatus, todayISO } from "@/lib/contracts"
import { formatCurrency, formatDate } from "@/lib/utils"

export const metadata = { title: "Warranty & Service Contracts · SHWURX Auto Service Center" }

type Row = {
  id: string
  contract_number: string
  kind: string
  plan_name: string
  customer_name: string
  vehicle_desc: string | null
  plate: string | null
  start_date: string
  end_date: string
  price: number
  max_total: number | null
  status: string
  source: string
  claims: { amount_covered: number }[]
}

const FILTERS = [
  { key: "all", label: "All" },
  { key: "active", label: "Active" },
  { key: "awaiting_signature", label: "Waiting for signature" },
  { key: "expiring", label: "Expiring in 30 days" },
  { key: "expired", label: "Expired" },
  { key: "draft", label: "Draft" },
  { key: "cancelled", label: "Cancelled" },
]

export default async function ContractsPage({ searchParams }: { searchParams: Promise<{ f?: string; kind?: string; q?: string }> }) {
  const sp = await searchParams
  const f = sp.f ?? "all"
  const kind = sp.kind === "warranty" || sp.kind === "service" ? sp.kind : ""
  const q = (sp.q ?? "").trim().slice(0, 60)
  const [user, sb] = await Promise.all([getShellUser(), createClient()])

  const { data } = await sb
    .from("contracts")
    .select("id, contract_number, kind, plan_name, customer_name, vehicle_desc, plate, start_date, end_date, price, max_total, status, source, claims:contract_claims(amount_covered)")
    .order("created_at", { ascending: false })
    .limit(500)
  const all = (data ?? []) as unknown as Row[]

  const today = todayISO()
  const in30 = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10)
  const isExpiring = (r: Row) => r.status === "active" && r.end_date >= today && r.end_date <= in30

  const counts = {
    active: all.filter((r) => effectiveStatus(r) === "active").length,
    awaiting: all.filter((r) => r.status === "awaiting_signature").length,
    expiring: all.filter(isExpiring).length,
    covered: all.reduce((s, r) => s + r.claims.reduce((a, c) => a + Number(c.amount_covered), 0), 0),
  }

  const needle = q.toLowerCase()
  const rows = all.filter((r) => {
    if (kind && r.kind !== kind) return false
    if (needle && !`${r.contract_number} ${r.customer_name} ${r.plate ?? ""} ${r.vehicle_desc ?? ""}`.toLowerCase().includes(needle)) return false
    if (f === "all") return true
    if (f === "expiring") return isExpiring(r)
    return effectiveStatus(r) === f
  })

  const qs = (patch: Record<string, string>) => {
    const p = new URLSearchParams({ ...(f !== "all" && { f }), ...(kind && { kind }), ...(q && { q }), ...patch })
    for (const [k, v] of [...p.entries()]) if (!v || (k === "f" && v === "all")) p.delete(k)
    const s = p.toString()
    return s ? `/contracts?${s}` : "/contracts"
  }

  return (
    <AppShell user={user}>
      <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-4 md:p-6">
        <ContractsHeader
          title="Warranty & service contracts"
          description="Sell plans, collect online signatures, and track every claim against its limits."
          actions={
            <Link href="/contracts/new" className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90">
              New contract
            </Link>
          }
        />

        <section aria-label="Summary" className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[
            { label: "Active contracts", value: counts.active },
            { label: "Waiting for signature", value: counts.awaiting },
            { label: "Expiring in 30 days", value: counts.expiring },
            { label: "Total covered by contracts", value: formatCurrency(counts.covered) },
          ].map((s) => (
            <Card key={s.label} className="flex flex-col gap-1 p-4">
              <span className="text-xs text-muted-foreground">{s.label}</span>
              <span className="text-xl font-semibold tabular-nums">{s.value}</span>
            </Card>
          ))}
        </section>

        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            {FILTERS.map((x) => (
              <Link
                key={x.key}
                href={qs({ f: x.key })}
                aria-current={f === x.key ? "page" : undefined}
                className={`rounded-full border px-3 py-1 text-xs font-medium ${f === x.key ? "border-primary bg-primary/15 text-primary" : "border-border text-muted-foreground hover:text-foreground"}`}
              >
                {x.label}
              </Link>
            ))}
          </div>
          <form className="flex flex-wrap gap-2" action="/contracts">
            {f !== "all" && <input type="hidden" name="f" value={f} />}
            <label className="sr-only" htmlFor="q">
              Search contracts
            </label>
            <input
              id="q"
              name="q"
              defaultValue={q}
              placeholder="Search number, customer, plate…"
              className="h-9 min-w-56 flex-1 rounded-md border border-input bg-background px-3 text-sm"
            />
            <label className="sr-only" htmlFor="kind">
              Type
            </label>
            <select id="kind" name="kind" defaultValue={kind} className="h-9 rounded-md border border-input bg-background px-2 text-sm">
              <option value="">All types</option>
              <option value="warranty">Warranty</option>
              <option value="service">Service</option>
            </select>
            <button className="h-9 rounded-md border border-border px-3 text-sm font-medium hover:bg-accent">Filter</button>
          </form>
        </div>

        <Card className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="border-b border-border text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium">Contract</th>
                <th className="px-4 py-2 font-medium">Customer &amp; car</th>
                <th className="px-4 py-2 font-medium">Valid</th>
                <th className="px-4 py-2 text-right font-medium">Cover used</th>
                <th className="px-4 py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">
                    No contracts found.{" "}
                    <Link href="/contracts/new" className="text-primary underline-offset-4 hover:underline">
                      Create one
                    </Link>
                  </td>
                </tr>
              )}
              {rows.map((r) => {
                const st = effectiveStatus(r)
                const used = r.claims.reduce((a, c) => a + Number(c.amount_covered), 0)
                return (
                  <tr key={r.id} className="border-b border-border last:border-0 hover:bg-accent/40">
                    <td className="px-4 py-3">
                      <Link href={`/contracts/${r.id}`} className="font-medium hover:underline">
                        {r.contract_number}
                      </Link>
                      <div className="text-xs text-muted-foreground">
                        {r.kind === "warranty" ? "Warranty" : "Service"} · {r.plan_name}
                        {r.source === "legacy" && " · Old (paper)"}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div>{r.customer_name}</div>
                      <div className="text-xs text-muted-foreground">
                        {r.vehicle_desc} {r.plate && `· ${r.plate}`}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {formatDate(r.start_date)} – {formatDate(r.end_date)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {formatCurrency(used)}
                      {r.max_total != null && <div className="text-xs text-muted-foreground">of {formatCurrency(Number(r.max_total))}</div>}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-medium ${STATUS_TONE[st]}`}>{STATUS_LABEL[st]}</span>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </Card>
      </main>
    </AppShell>
  )
}
