import { notFound, redirect } from "next/navigation"
import { createClient, createServiceClient } from "@/lib/supabase/server"
import { getSettings } from "@/lib/settings"
import { loadInvoiceComments } from "@/lib/invoice-comments"
import { DocHeader, DocFooter, DocWatermark, DocBrandStrip } from "@/components/doc-header"
import { PrintButton } from "@/components/print-button"
import { formatCurrency, formatDate } from "@/lib/utils"
import { FREE_BADGE, isFree, warrantyLabel } from "@/lib/invoice-line"
import { getLoyaltyInvoiceSummary } from "@/lib/loyalty"
import { LoyaltyDocBlock } from "@/components/loyalty-doc-block"

export default async function InvoicePrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect("/auth/login")

  const [settings, { data: ownInv }, { data: salesOrder }] = await Promise.all([
    getSettings(),
    supabase.from("invoices").select("*, invoice_items(*)").eq("id", id).maybeSingle(),
    supabase.from("parts_sales_orders").select("id").eq("invoice_id", id).maybeSingle(),
  ])
  // Parts-sales staff may not have invoices.view; the sales order's own RLS
  // already proved they can see this sale, so load its invoice server-side.
  let inv = ownInv
  if (!inv && salesOrder) {
    const { data } = await createServiceClient().from("invoices").select("*, invoice_items(*)").eq("id", id).maybeSingle()
    inv = data
  }
  if (!inv) notFound()
  const backHref = salesOrder ? `/parts-sales/${salesOrder.id}` : `/invoices/${id}`
  const [comments, loyalty] = await Promise.all([
    loadInvoiceComments([id]),
    inv.status === "cancelled" ? Promise.resolve(null) : getLoyaltyInvoiceSummary(supabase, id),
  ])
  const items = ((inv.invoice_items ?? []) as any[]).sort((a, b) => a.sort_order - b.sort_order)

  // Pull the linked customer's company details (company customers show their
  // Trade License and TRN on the bill). Resolved via the invoice's job → customer.
  let company: { company_name: string | null; trade_license: string | null; trn: string | null } | null = null
  if (inv.job_id) {
    const { data: job } = await supabase.from("jobs").select("customer_id").eq("id", inv.job_id).maybeSingle()
    if (job?.customer_id) {
      const { data: cust } = await supabase
        .from("customers")
        .select("customer_type, company_name, trade_license, trn")
        .eq("id", job.customer_id)
        .maybeSingle()
      if (cust && (cust.customer_type === "company" || cust.company_name)) {
        company = { company_name: cust.company_name, trade_license: cust.trade_license, trn: cust.trn }
      }
    }
  }
  const billedTrn = company?.trn || inv.customer_trn
  const billedLicense = company?.trade_license || inv.customer_trade_license

  return (
    <main className="min-h-screen bg-neutral-200 py-8 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[820px] items-center justify-between px-4 print:hidden">
        <a href={backHref} className="text-sm text-neutral-600 hover:text-neutral-900">
          {salesOrder ? "← Back to sale" : "← Back to invoice"}
        </a>
        <PrintButton />
      </div>

      <div className="relative isolate mx-auto max-w-[820px] bg-white px-10 py-10 text-neutral-900 shadow-lg print:max-w-none print:px-8 print:shadow-none">
        <DocWatermark settings={settings} />
        <DocHeader
          settings={settings}
          title="Tax Invoice"
          number={inv.invoice_number}
          date={formatDate(inv.issue_date)}
        />

        <div className="grid grid-cols-2 gap-6 py-5 text-sm">
          <div>
            <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-neutral-400">Billed to</div>
            {company?.company_name && <div className="font-semibold">{company.company_name}</div>}
            <div className={company?.company_name ? "text-neutral-600" : "font-semibold"}>{inv.customer_name}</div>
            {inv.customer_mobile && <div className="text-neutral-600">{inv.customer_mobile}</div>}
            {inv.customer_email && <div className="text-neutral-600">{inv.customer_email}</div>}
            {billedLicense && <div className="text-neutral-600">Trade License {billedLicense}</div>}
            {billedTrn && <div className="text-neutral-600">TRN {billedTrn}</div>}
          </div>
          <div className="text-right">
            {(inv.vehicle_desc || inv.plate) && (
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-neutral-400">Vehicle</div>
            )}
            {inv.vehicle_desc && <div className="font-semibold">{inv.vehicle_desc}</div>}
            {inv.plate && <div className="text-neutral-600">Plate {inv.plate}</div>}
            {inv.due_date && <div className="text-neutral-600">Due {formatDate(inv.due_date)}</div>}
          </div>
        </div>

        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-neutral-300 text-left text-[11px] uppercase tracking-wide text-neutral-500">
              <th className="py-2 pr-2 font-semibold">Description</th>
              <th className="py-2 px-2 text-left font-semibold">Type</th>
              <th className="py-2 px-2 text-right font-semibold">Qty</th>
              <th className="py-2 px-2 text-right font-semibold">Unit</th>
              <th className="py-2 pl-2 text-right font-semibold">Total</th>
            </tr>
          </thead>
          <tbody>
            {items.map((it) => (
              <tr key={it.id} className="border-b border-neutral-200">
                <td className="py-3 pr-2">
                  <div className="font-medium">{it.description}</div>
                  {isFree(it.billing_type) && (
                    <div className="mt-0.5 text-xs text-neutral-600">
                      {FREE_BADGE[it.billing_type as "satisfaction" | "warranty"]}
                      {it.free_reason ? ` · ${it.free_reason}` : ""}
                    </div>
                  )}
                  {warrantyLabel(it.warranty_value, it.warranty_unit) && (
                    <div className="mt-0.5 text-xs text-neutral-600">
                      {warrantyLabel(it.warranty_value, it.warranty_unit)}
                    </div>
                  )}
                </td>
                <td className="py-3 px-2 capitalize text-neutral-500">{it.kind}</td>
                <td className="py-3 px-2 text-right tabular-nums">{Number(it.quantity)}</td>
                <td className="py-3 px-2 text-right tabular-nums">{formatCurrency(it.unit_price)}</td>
                <td className="py-3 pl-2 text-right font-medium tabular-nums">
                  {isFree(it.billing_type) ? "FREE" : formatCurrency(it.line_total)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-6 flex justify-end">
          <div className="w-full max-w-xs space-y-1.5 text-sm">
            <TotalRow label="Parts subtotal" value={formatCurrency(Number(inv.parts_total))} />
            <TotalRow label="Labour subtotal" value={formatCurrency(Number(inv.labour_total))} />
            {Number(inv.discount) > 0 && (
              <TotalRow label="Discount" value={`− ${formatCurrency(Number(inv.discount))}`} />
            )}
            <TotalRow label="Subtotal" value={formatCurrency(Number(inv.subtotal))} />
            <TotalRow label={`VAT (${inv.vat_rate}%)`} value={formatCurrency(Number(inv.vat_amount))} />
            <div className="flex items-center justify-between border-t-2 border-neutral-800 pt-2 text-base font-bold">
              <span>Grand total</span>
              <span className="tabular-nums">{formatCurrency(Number(inv.total))}</span>
            </div>
            {Number(inv.amount_paid) > 0 && (
              <>
                <TotalRow label="Paid" value={formatCurrency(Number(inv.amount_paid))} />
                <div className="flex items-center justify-between font-semibold">
                  <span>Balance due</span>
                  <span className="tabular-nums">
                    {formatCurrency(Number(inv.total) - Number(inv.amount_paid))}
                  </span>
                </div>
              </>
            )}
          </div>
        </div>

        {(() => {
          const balance = Number(inv.total) - Number(inv.amount_paid)
          const linkLive = !!inv.payment_link_enabled && !!inv.payment_link_url && balance > 0.01
          if (!linkLive) return null
          return (
            <div className="mt-6 flex justify-end print:hidden">
              <a
                href={inv.payment_link_url as string}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg bg-neutral-900 px-5 py-3 text-sm font-bold text-white transition hover:bg-neutral-700"
              >
                {(inv.payment_link_label as string) || "Pay Now"} · {formatCurrency(balance)}
              </a>
            </div>
          )
        })()}

        {inv.notes && <p className="mt-6 whitespace-pre-wrap text-sm text-neutral-600">{inv.notes}</p>}

        {comments.length > 0 && (
          <section className="mt-6 break-inside-avoid rounded-md border border-neutral-300 p-4">
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-neutral-700">Comments</h3>
            <ul className="flex flex-col gap-2">
              {comments.map((c) => (
                <li key={c.id} className="border-l-2 border-neutral-400 pl-3">
                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-neutral-900">{c.body}</p>
                  <p className="mt-0.5 text-xs text-neutral-500">
                    {c.author_name || "SHWURX"} · {formatDate(c.created_at)}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}

        <LoyaltyDocBlock summary={loyalty} />

        <DocBrandStrip />
        <DocFooter settings={settings} />
      </div>
    </main>
  )
}

function TotalRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between text-neutral-600">
      <span>{label}</span>
      <span className="tabular-nums text-neutral-900">{value}</span>
    </div>
  )
}
