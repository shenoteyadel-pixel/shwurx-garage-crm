import { createServiceClient } from "@/lib/supabase/server"
import { getShellUser } from "@/lib/shell-user"
import { AppShell } from "@/components/app-shell"
import { requirePageAccess } from "@/lib/rbac/context"
import { PaymentProofReview, type StaffProof } from "@/components/payment-proof-review"

export const metadata = { title: "Bank transfer proofs · SHWURX Auto Service Center" }

export default async function PaymentProofsPage() {
  await requirePageAccess(["invoices.edit"], "Bank transfer proofs")
  const shellUser = await getShellUser()
  const svc = createServiceClient()

  const { data: rows } = await svc
    .from("payment_proofs")
    .select("id, customer_id, amount, allocations, bank_reference, transfer_date, file_name, status, review_note, created_at, reviewed_at")
    .order("created_at", { ascending: false })
    .limit(100)

  const proofs = rows ?? []
  const customerIds = [...new Set(proofs.map((p) => p.customer_id as string))]
  const invoiceIds = [
    ...new Set(proofs.flatMap((p) => ((p.allocations as { invoice_id: string }[]) ?? []).map((a) => a.invoice_id))),
  ]
  const [{ data: customers }, { data: invoices }] = await Promise.all([
    customerIds.length
      ? svc.from("customers").select("id, full_name, mobile").in("id", customerIds)
      : Promise.resolve({ data: [] as { id: string; full_name: string; mobile: string | null }[] }),
    invoiceIds.length
      ? svc.from("invoices").select("id, invoice_number, total, amount_paid").in("id", invoiceIds)
      : Promise.resolve({ data: [] as { id: string; invoice_number: string; total: number; amount_paid: number }[] }),
  ])
  const customerById = new Map((customers ?? []).map((c) => [c.id, c]))
  const invoiceById = new Map((invoices ?? []).map((i) => [i.id, i]))

  const items: StaffProof[] = proofs.map((p) => {
    const c = customerById.get(p.customer_id as string)
    return {
      id: p.id as string,
      customer: c?.full_name ?? "Unknown customer",
      mobile: c?.mobile ?? null,
      amount: Number(p.amount) || 0,
      reference: (p.bank_reference as string | null) ?? null,
      transfer_date: (p.transfer_date as string | null) ?? null,
      file_name: (p.file_name as string | null) ?? null,
      status: p.status as StaffProof["status"],
      review_note: (p.review_note as string | null) ?? null,
      created_at: p.created_at as string,
      lines: ((p.allocations as { invoice_id: string; amount: number }[]) ?? []).map((a) => {
        const inv = invoiceById.get(a.invoice_id)
        return {
          invoice_id: a.invoice_id,
          invoice_number: inv?.invoice_number ?? a.invoice_id.slice(0, 8),
          amount: Number(a.amount) || 0,
          balance: inv ? Math.max(0, (Number(inv.total) || 0) - (Number(inv.amount_paid) || 0)) : 0,
        }
      }),
    }
  })

  return (
    <AppShell user={shellUser}>
      <div className="mx-auto flex max-w-4xl flex-col gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Bank transfer proofs</h1>
          <p className="text-sm text-muted-foreground">
            Receipts customers uploaded in the portal. Approving records the payment on each invoice.
          </p>
        </div>
        <PaymentProofReview proofs={items} />
      </div>
    </AppShell>
  )
}
