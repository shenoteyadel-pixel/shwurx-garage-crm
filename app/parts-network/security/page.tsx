import { requireNetworkActor, scopedData } from "@/lib/parts-network/server"
import { state } from "@/lib/parts-network/demo-store"
import { allSuppliers } from "@/lib/parts-network/market/store"
import { AuditChain } from "@/lib/parts-network/security"
import { authorize } from "@/lib/parts-network/access"
import { paymentProvider, reconcile } from "@/lib/parts-network/integrations"
import { SectionTitle, aed, fmtDate, Denied } from "@/components/parts-network/bits"
import { ApprovalButtons } from "@/components/parts-network/approval-buttons"

const CONTROLS: { name: string; status: "active" | "demo" | "production" ; note: string }[] = [
  { name: "Role + organisation access control", status: "active", note: "Every read and mutation is checked server-side against role and organisation (lib/parts-network/access.ts)." },
  { name: "Multi-factor authentication", status: "active", note: "Sensitive actions (approvals, payouts, weight changes) require an MFA-verified session." },
  { name: "Passkeys", status: "production", note: "Enable WebAuthn passkeys in the auth provider before release." },
  { name: "Signed, expiring document URLs", status: "active", note: "HMAC-signed, 5-minute links bound to the viewer's organisation." },
  { name: "API request signing + replay protection", status: "active", note: "HMAC signature, timestamp window and single-use nonce." },
  { name: "Rate limiting", status: "active", note: "Per-actor limits on AI assistant and public passport lookups." },
  { name: "Tamper-evident audit log", status: "active", note: "SHA-256 hash chain; any edit breaks verification below." },
  { name: "Upload screening", status: "demo", note: "Type allow-list + magic-byte checks. Connect an antivirus scanning service before release." },
  { name: "Encryption", status: "production", note: "TLS in transit. Enable column encryption for VINs and customer data in the production database." },
  { name: "Backups + recovery drill", status: "production", note: "Schedule point-in-time backups and run a documented restore test before release." },
]

export default async function SecurityPage() {
  const { actor } = await requireNetworkActor()
  if (!authorize(actor, "audit.view", null).ok) return <Denied what="the security centre" />
  const s = state()
  const { transactions } = scopedData(actor)
  const records = s.audit.all()
  const broken = AuditChain.verify(records)
  const provider = paymentProvider()
  const recon = reconcile(transactions)

  return (
    <div className="flex flex-col gap-6">
      <SectionTitle title="Security, Payments & Compliance" sub="Controls, supplier onboarding, sensitive-operation approvals, payment readiness and the tamper-evident audit trail." />

      <section className="flex flex-col gap-2" aria-label="Controls">
        <h2 className="font-semibold">Security controls</h2>
        <ul className="grid gap-2 md:grid-cols-2">
          {CONTROLS.map((c) => (
            <li key={c.name} className="rounded-lg border border-border bg-card p-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium">{c.name}</span>
                <span className={c.status === "active" ? "rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary" : c.status === "demo" ? "rounded-full bg-accent px-2 py-0.5 text-xs text-accent-foreground" : "rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground"}>
                  {c.status === "active" ? "Active in preview" : c.status === "demo" ? "Partial" : "Needed for production"}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">{c.note}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-2" aria-label="Supplier onboarding">
        <h2 className="font-semibold">Verified supplier onboarding</h2>
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full text-sm">
            <thead className="bg-muted text-left text-xs uppercase text-muted-foreground">
              <tr><th className="px-3 py-2">Supplier</th><th className="px-3 py-2">Trade licence</th><th className="px-3 py-2">Expiry</th><th className="px-3 py-2">Brand authorisations</th></tr>
            </thead>
            <tbody>
              {allSuppliers().map((sp) => (
                <tr key={sp.id} className="border-t border-border">
                  <td className="px-3 py-2">{sp.name}</td>
                  <td className="px-3 py-2 capitalize">{sp.tradeLicence.status} · {sp.tradeLicence.number}</td>
                  <td className="px-3 py-2">{fmtDate(sp.tradeLicence.expiresAt)}</td>
                  <td className="px-3 py-2">{sp.authorizedBrands.map((a) => `${a.brand} (${a.documentVerified ? "document verified" : "declared"})`).join(", ") || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="flex flex-col gap-2" aria-label="Approvals">
        <h2 className="font-semibold">Sensitive operations awaiting approval</h2>
        <p className="text-xs text-muted-foreground">Requires a SWURX administrator with MFA. The requester cannot approve their own request.</p>
        <ul className="flex flex-col gap-2">
          {s.pendingApprovals.map((a) => (
            <li key={a.id} className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3 text-sm md:flex-row md:items-center md:justify-between">
              <div>
                <p className="font-medium">{a.detail}</p>
                <p className="text-xs text-muted-foreground">{a.action} · requested by {a.requestedBy} · {fmtDate(a.at)}{a.decidedBy ? ` · ${a.status} by ${a.decidedBy}` : ""}</p>
              </div>
              {a.status === "pending" ? <ApprovalButtons id={a.id} /> : <span className="text-xs capitalize">{a.status}</span>}
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-2" aria-label="Payments">
        <h2 className="font-semibold">Marketplace payments</h2>
        <p className="rounded-lg border border-border bg-card p-3 text-sm">
          {provider
            ? `Connected provider: ${provider.id}.`
            : "No licensed marketplace payment provider is connected. Customer payments, delayed supplier settlement, refunds and disputes are prepared behind a provider adapter and stay disabled. SWURX never holds funds in its own escrow and never stores card data."}
        </p>
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full text-sm">
            <thead className="bg-muted text-left text-xs uppercase text-muted-foreground">
              <tr><th className="px-3 py-2">Transaction</th><th className="px-3 py-2">Amount</th><th className="px-3 py-2">Commission</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Reconciliation</th></tr>
            </thead>
            <tbody>
              {recon.map((r) => (
                <tr key={r.txId} className="border-t border-border">
                  <td className="px-3 py-2 font-mono">{r.txId}</td>
                  <td className="px-3 py-2">{aed(r.expected)}</td>
                  <td className="px-3 py-2">{aed(r.commission)}</td>
                  <td className="px-3 py-2 capitalize">{r.status}</td>
                  <td className={r.issue ? "px-3 py-2 text-destructive" : "px-3 py-2 text-primary"}>{r.issue ?? "Matched"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="flex flex-col gap-2" aria-label="Audit log">
        <div className="flex items-center gap-2">
          <h2 className="font-semibold">Audit trail</h2>
          <span role="status" className={broken === null ? "rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary" : "rounded-full bg-destructive/10 px-2 py-0.5 text-xs text-destructive"}>
            {broken === null ? `Chain intact · ${records.length} records` : `Tampering detected at record ${broken}`}
          </span>
        </div>
        <ol className="flex max-h-96 flex-col gap-1 overflow-y-auto rounded-xl border border-border bg-card p-3 font-mono text-xs">
          {[...records].reverse().slice(0, 100).map((r) => (
            <li key={r.seq}>#{r.seq} {r.at.slice(0, 19)}Z {r.actor} [{r.orgId}] {r.action} {r.target} {r.detail} <span className="text-muted-foreground">{r.hash.slice(0, 10)}</span></li>
          ))}
        </ol>
      </section>
    </div>
  )
}
