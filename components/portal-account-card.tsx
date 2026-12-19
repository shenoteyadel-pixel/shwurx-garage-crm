import { Building2 } from "lucide-react"
import type { PortalAccountTerms } from "@/lib/portal-data"
import type { PortalRole } from "@/lib/portal-payments"
import { formatCurrency } from "@/lib/utils"

const ROLE_LABEL: Record<PortalRole, string> = { owner: "Owner", finance: "Finance", viewer: "Viewer" }

export function PortalAccountCard({ account, role }: { account: PortalAccountTerms; role?: PortalRole }) {
  const hasTerms = account.credit_limit != null || account.payment_terms_days > 0 || account.po_required
  if (!account.company_name && !hasTerms && !role) return null
  const overLimit = account.available_credit != null && account.available_credit < 0

  return (
    <section aria-label="Company account" className="mb-6 rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <Building2 className="h-4 w-4 text-primary" aria-hidden />
          {account.company_name || "Your account"}
        </h2>
        {role && (
          <span className="rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">
            You are signed in as {ROLE_LABEL[role]}
          </span>
        )}
      </div>
      {hasTerms && (
        <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <div className="flex flex-col gap-0.5">
            <dt className="text-xs text-muted-foreground">Payment terms</dt>
            <dd className="font-medium">{account.payment_terms_days > 0 ? `${account.payment_terms_days} days` : "Due on receipt"}</dd>
          </div>
          {account.credit_limit != null && (
            <>
              <div className="flex flex-col gap-0.5">
                <dt className="text-xs text-muted-foreground">Credit limit</dt>
                <dd className="font-medium tabular-nums">{formatCurrency(account.credit_limit)}</dd>
              </div>
              <div className="flex flex-col gap-0.5">
                <dt className="text-xs text-muted-foreground">Available credit</dt>
                <dd className={`font-medium tabular-nums ${overLimit ? "text-red-400" : "text-emerald-400"}`}>
                  {formatCurrency(account.available_credit ?? 0)}
                </dd>
              </div>
            </>
          )}
          <div className="flex flex-col gap-0.5">
            <dt className="text-xs text-muted-foreground">PO number</dt>
            <dd className="font-medium">{account.po_required ? "Required before paying" : "Optional"}</dd>
          </div>
        </dl>
      )}
      {overLimit && (
        <p role="status" className="mt-3 rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-300">
          Your balance is over your credit limit. Please pay the overdue invoices.
        </p>
      )}
    </section>
  )
}
