import { notFound, redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import { getSettings } from "@/lib/settings"
import { DocHeader, DocFooter, DocWatermark, DocBrandStrip } from "@/components/doc-header"
import { PrintButton } from "@/components/print-button"
import { formatCurrency, formatDate } from "@/lib/utils"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const VALID_DAYS = 7

export const metadata = { title: "Quotation" }

export default async function SalesQuotePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect("/auth/login")

  const [settings, { data: so }, { data: items }] = await Promise.all([
    getSettings(),
    supabase.from("parts_sales_orders").select("*").eq("id", id).maybeSingle(),
    supabase.from("parts_sales_order_items").select("*").eq("order_id", id).order("sort_order"),
  ])
  if (!so || so.status === "cancelled") notFound()

  const issued = new Date(so.updated_at ?? so.created_at)
  const validUntil = new Date(issued.getTime() + VALID_DAYS * 86_400_000)

  return (
    <main className="min-h-screen bg-neutral-200 py-8 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[820px] items-center justify-between px-4 print:hidden">
        <a href={`/parts-sales/${id}`} className="text-sm text-neutral-600 hover:text-neutral-900">
          ← Back to sale
        </a>
        <PrintButton />
      </div>

      <div className="relative isolate mx-auto max-w-[820px] bg-white px-10 py-10 text-neutral-900 shadow-lg print:max-w-none print:px-8 print:shadow-none">
        <DocWatermark settings={settings} />
        <DocHeader settings={settings} title="Quotation" number={so.order_number} date={formatDate(issued.toISOString())} />

        <div className="grid grid-cols-2 gap-6 py-5 text-sm">
          <div>
            <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-neutral-400">Quoted to</div>
            <div className="font-semibold">{so.customer_name}</div>
            {so.customer_mobile && <div className="text-neutral-600">{so.customer_mobile}</div>}
            {so.customer_email && <div className="text-neutral-600">{so.customer_email}</div>}
            {so.customer_trade_license && <div className="text-neutral-600">Trade License {so.customer_trade_license}</div>}
            {so.customer_trn && <div className="text-neutral-600">TRN {so.customer_trn}</div>}
          </div>
          <div className="text-right">
            <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-neutral-400">Valid until</div>
            <div className="font-semibold">{formatDate(validUntil.toISOString())}</div>
          </div>
        </div>

        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-neutral-300 text-left text-[11px] uppercase tracking-wide text-neutral-500">
              <th className="py-2 pr-2 font-semibold">Description</th>
              <th className="px-2 py-2 text-right font-semibold">Qty</th>
              <th className="px-2 py-2 text-right font-semibold">Unit</th>
              <th className="px-2 py-2 text-right font-semibold">Discount</th>
              <th className="py-2 pl-2 text-right font-semibold">Total</th>
            </tr>
          </thead>
          <tbody>
            {(items ?? []).map((it) => (
              <tr key={it.id} className="border-b border-neutral-200">
                <td className="py-3 pr-2 font-medium">{it.description}</td>
                <td className="px-2 py-3 text-right tabular-nums">{Number(it.quantity)}</td>
                <td className="px-2 py-3 text-right tabular-nums">{formatCurrency(Number(it.unit_price))}</td>
                <td className="px-2 py-3 text-right tabular-nums">
                  {Number(it.discount) > 0 ? `− ${formatCurrency(Number(it.discount))}` : "—"}
                </td>
                <td className="py-3 pl-2 text-right font-medium tabular-nums">{formatCurrency(Number(it.line_total))}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-6 flex justify-end">
          <div className="flex w-full max-w-xs flex-col gap-1.5 text-sm">
            <TotalRow label="Subtotal" value={formatCurrency(Number(so.subtotal))} />
            {Number(so.discount) > 0 && <TotalRow label="Discount" value={`− ${formatCurrency(Number(so.discount))}`} />}
            <TotalRow label={`VAT (${Number(so.vat_rate)}%)`} value={formatCurrency(Number(so.vat_amount))} />
            <div className="flex items-center justify-between border-t-2 border-neutral-800 pt-2 text-base font-bold">
              <span>Quoted total</span>
              <span className="tabular-nums">{formatCurrency(Number(so.total))}</span>
            </div>
          </div>
        </div>

        <p className="mt-6 text-xs leading-relaxed text-neutral-600">
          This is a quotation, not a tax invoice. Prices are valid for {VALID_DAYS} days and parts are subject to stock
          availability.
        </p>
        {so.notes && <p className="mt-3 whitespace-pre-wrap text-sm text-neutral-600">{so.notes}</p>}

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
