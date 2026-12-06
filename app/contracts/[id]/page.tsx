import Link from "next/link"
import { notFound } from "next/navigation"
import { getShellUser } from "@/lib/shell-user"
import { AppShell } from "@/components/app-shell"
import { createClient } from "@/lib/supabase/server"
import { ctxCan, getSessionContext } from "@/lib/rbac/context"
import { Card } from "@/components/ui"
import { ContractsHeader } from "@/components/contracts/contracts-header"
import { ContractActions } from "@/components/contracts/contract-actions"
import { ScanUpload } from "@/components/contracts/scan-upload"
import { KIND_LABEL, STATUS_LABEL, STATUS_TONE, effectiveStatus, maxMileage, signLink, type ContractKind } from "@/lib/contracts"
import { formatCurrency, formatDate } from "@/lib/utils"

export const metadata = { title: "Contract · SHWURX Auto Service Center" }

type Claim = {
  id: string
  amount_covered: number
  excess_charged: number
  mileage: number | null
  note: string | null
  created_at: string
  job: { id: string; job_number: string | null } | null
  invoice: { id: string; invoice_number: string | null } | null
}

function Stat({ label, value, sub }: { label: string; value: React.ReactNode; sub?: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="font-semibold tabular-nums">{value}</span>
      {sub && <span className="text-xs text-muted-foreground">{sub}</span>}
    </div>
  )
}

export default async function ContractDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound()
  const [user, ctx, sb] = await Promise.all([getShellUser(), getSessionContext(), createClient()])
  const { data: c } = await sb.from("contracts").select("*").eq("id", id).maybeSingle()
  if (!c) notFound()
  const { data: claimRows } = await sb
    .from("contract_claims")
    .select("id, amount_covered, excess_charged, mileage, note, created_at, job:jobs(id, job_number), invoice:invoices(id, invoice_number)")
    .eq("contract_id", id)
    .order("created_at", { ascending: false })
  const claims = (claimRows ?? []) as unknown as Claim[]

  const canManage = ctxCan(ctx, "contracts.manage")
  const st = effectiveStatus(c)
  const used = claims.reduce((s, x) => s + Number(x.amount_covered), 0)
  const limitKm = maxMileage(c)
  const pct = c.max_total ? Math.min(100, (used / Number(c.max_total)) * 100) : null

  return (
    <AppShell user={user}>
      <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-4 md:p-6">
        <ContractsHeader
          title={c.contract_number}
          description={`${KIND_LABEL[c.kind as ContractKind]} · ${c.plan_name}${c.source === "legacy" ? " · Old paper contract" : ""}`}
          actions={<span className={`inline-flex rounded-full border px-3 py-1 text-sm font-medium ${STATUS_TONE[st]}`}>{STATUS_LABEL[st]}</span>}
        />

        <ContractActions
          id={c.id}
          status={c.status}
          existingLink={c.status === "awaiting_signature" ? signLink(c.sign_token) : null}
          mobile={c.customer_mobile}
          number={c.contract_number}
          canManage={canManage}
        />

        <div className="grid gap-4 md:grid-cols-3">
          <Card className="flex flex-col gap-3 p-5 md:col-span-2">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Cover</h2>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              <Stat label="Valid" value={`${formatDate(c.start_date)} – ${formatDate(c.end_date)}`} />
              <Stat label="Price" value={formatCurrency(Number(c.price))} />
              <Stat label="Excess per claim" value={formatCurrency(Number(c.excess_amount))} />
              <Stat label="Max per claim" value={c.max_per_claim != null ? formatCurrency(Number(c.max_per_claim)) : "No limit"} />
              <Stat
                label="Mileage"
                value={limitKm ? `Until ${limitKm.toLocaleString()} km` : "No limit"}
                sub={c.start_mileage != null ? `Started at ${c.start_mileage.toLocaleString()} km` : undefined}
              />
              {c.kind === "service" && <Stat label="Visits used" value={`${claims.length} / ${c.service_visits ?? "∞"}`} />}
            </div>
            <div className="flex flex-col gap-1.5 border-t border-border pt-3">
              <div className="flex justify-between text-sm">
                <span>Cover used</span>
                <span className="tabular-nums">
                  {formatCurrency(used)}
                  {c.max_total != null && ` of ${formatCurrency(Number(c.max_total))}`}
                </span>
              </div>
              {pct != null && (
                <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label="Cover used">
                  <div className={`h-full ${pct > 85 ? "bg-destructive" : "bg-primary"}`} style={{ width: `${pct}%` }} />
                </div>
              )}
            </div>
            {(c.covered_items?.length ?? 0) > 0 && (
              <div className="border-t border-border pt-3">
                <span className="text-xs text-muted-foreground">{c.kind === "service" ? "Included services" : "Covered parts & systems"}</span>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(c.covered_items as string[]).map((it) => (
                    <span key={it} className="rounded-md border border-border px-2 py-0.5 text-xs">
                      {it}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </Card>

          <Card className="flex flex-col gap-3 p-5">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Customer &amp; car</h2>
            <div className="flex flex-col gap-1 text-sm">
              {c.customer_id ? (
                <Link href={`/customers/${c.customer_id}`} className="font-medium hover:underline">
                  {c.customer_name}
                </Link>
              ) : (
                <span className="font-medium">{c.customer_name}</span>
              )}
              {c.customer_mobile && <span className="text-muted-foreground">{c.customer_mobile}</span>}
            </div>
            <div className="flex flex-col gap-1 border-t border-border pt-3 text-sm">
              <span>{c.vehicle_desc}</span>
              {c.plate && <span className="text-muted-foreground">Plate {c.plate}</span>}
              {c.vin && <span className="font-mono text-xs text-muted-foreground">{c.vin}</span>}
            </div>
            <div className="flex flex-col gap-1 border-t border-border pt-3 text-sm">
              <span className="text-xs text-muted-foreground">Signature</span>
              {c.signed_at ? (
                <span>
                  Signed by {c.signed_name} on {formatDate(c.signed_at)}
                </span>
              ) : c.source === "legacy" ? (
                <span>Signed on paper{c.legacy_reference && ` · Ref ${c.legacy_reference}`}</span>
              ) : (
                <span className="text-muted-foreground">Not signed yet</span>
              )}
            </div>
            <div className="flex flex-col gap-2 border-t border-border pt-3 text-sm">
              <span className="text-xs text-muted-foreground">Paper scan</span>
              {c.scan_url ? (
                <a href={`/api/contracts/${c.id}/scan`} target="_blank" rel="noreferrer" className="text-primary underline-offset-4 hover:underline">
                  View uploaded scan
                </a>
              ) : (
                <span className="text-muted-foreground">None</span>
              )}
              {canManage && <ScanUpload contractId={c.id} label={c.scan_url ? "Replace scan" : "Upload scan"} />}
            </div>
          </Card>
        </div>

        <Card className="overflow-x-auto">
          <div className="border-b border-border px-4 py-3">
            <h2 className="text-sm font-semibold">Claims history</h2>
            <p className="text-xs text-muted-foreground">Every invoice line billed to this contract appears here automatically.</p>
          </div>
          <table className="w-full min-w-[600px] text-sm">
            <thead className="border-b border-border text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium">Date</th>
                <th className="px-4 py-2 font-medium">Job / invoice</th>
                <th className="px-4 py-2 font-medium">Mileage</th>
                <th className="px-4 py-2 text-right font-medium">Covered</th>
                <th className="px-4 py-2 text-right font-medium">Excess paid</th>
              </tr>
            </thead>
            <tbody>
              {claims.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                    No claims yet.
                  </td>
                </tr>
              )}
              {claims.map((x) => (
                <tr key={x.id} className="border-b border-border last:border-0">
                  <td className="px-4 py-3">{formatDate(x.created_at)}</td>
                  <td className="px-4 py-3">
                    {x.job ? (
                      <Link href={`/jobs/${x.job.id}`} className="hover:underline">
                        {x.job.job_number ?? "Job"}
                      </Link>
                    ) : (
                      "—"
                    )}
                    {x.invoice && (
                      <>
                        {" · "}
                        <Link href={`/invoices/${x.invoice.id}`} className="text-muted-foreground hover:underline">
                          {x.invoice.invoice_number ?? "Invoice"}
                        </Link>
                      </>
                    )}
                  </td>
                  <td className="px-4 py-3 tabular-nums">{x.mileage != null ? `${x.mileage.toLocaleString()} km` : "—"}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(Number(x.amount_covered))}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatCurrency(Number(x.excess_charged))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        {(c.notes || c.cancel_reason) && (
          <Card className="flex flex-col gap-2 p-5 text-sm">
            {c.notes && (
              <p>
                <span className="text-muted-foreground">Notes: </span>
                {c.notes}
              </p>
            )}
            {c.cancel_reason && (
              <p>
                <span className="text-muted-foreground">Cancelled: </span>
                {c.cancel_reason}
              </p>
            )}
          </Card>
        )}
      </main>
    </AppShell>
  )
}
