import { notFound, redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import { PrintButton } from "@/components/print-button"
import { DocHeader, DocWatermark, DocBrandStrip } from "@/components/doc-header"
import { getSettings } from "@/lib/settings"
import { formatCurrency, formatDate } from "@/lib/utils"
import { conditionLabel } from "@/lib/part-condition"

export default async function QuotationPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect("/auth/login")

  const { data: job } = await supabase.from("jobs").select("*").eq("id", id).maybeSingle()
  if (!job) notFound()

  const settings = await getSettings()

  const { data: quotation } = await supabase
    .from("quotations")
    .select(
      "id, vat_rate, description, parts_total, labor_total, discount_total, subtotal, vat_amount, total, created_at, quotation_items(kind, name, part_number, detail, description, quantity, unit_price, labour_hours, labour_rate, labor, discount, vat, line_total, part_condition, warranty_days, addon_type)",
    )
    .eq("job_id", id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle()

  if (!quotation) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-neutral-100 p-6">
        <div className="flex max-w-sm flex-col items-center gap-3 rounded-xl border border-neutral-200 bg-white p-6 text-center">
          <h1 className="text-lg font-semibold text-neutral-900 text-balance">No quotation for this job yet</h1>
          <p className="text-sm leading-relaxed text-neutral-600 text-pretty">
            Job {job.job_number ?? ""} has no saved quotation, so there is no PDF to download. Open the job, add the
            parts and labour in the Quotation section, and save it. The PDF will then be ready.
          </p>
          <a
            href={`/jobs/${id}`}
            className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-neutral-50 hover:bg-neutral-700"
          >
            Back to job
          </a>
        </div>
      </main>
    )
  }

  const { data: approvals } = await supabase
    .from("approval_requests")
    .select("quotation_id, version, status, signer_name, signer_signature, decided_at, certificate_number")
    .eq("job_id", id)
    .eq("kind", "quotation")
    .in("status", ["approved", "partial"])
    .not("signer_signature", "is", null)
    .order("decided_at", { ascending: false })
    .limit(5)
  const approval =
    (approvals ?? []).find((a) => a.quotation_id === quotation.id) ?? (approvals ?? [])[0] ?? null

  // Wash / pickup / delivery add-ons are billed on the final invoice only, so
  // they are left off the quotation and taken out of its totals.
  const allItems = (quotation.quotation_items ?? []) as any[]
  const addonItems = allItems.filter((it) => it.addon_type)
  const items = allItems.filter((it) => !it.addon_type)
  const addonVat = addonItems.reduce((s, it) => s + (Number(it.vat) || 0), 0)
  const addonGross = addonItems.reduce((s, it) => s + (Number(it.line_total) || 0), 0)
  const addonNet = addonGross - addonVat
  const totals = {
    parts: Number(quotation.parts_total) || 0,
    labour: Math.max(0, (Number(quotation.labor_total) || 0) - addonNet),
    discount: Number(quotation.discount_total) || 0,
    subtotal: Math.max(0, (Number(quotation.subtotal) || 0) - addonNet),
    vat: Math.max(0, (Number(quotation.vat_amount) || 0) - addonVat),
    total: Math.max(0, (Number(quotation.total) || 0) - addonGross),
  }
  const partItems = items.filter((it) => it.kind === "part")
  const labourItems = items.filter((it) => it.kind !== "part")
  const vehicle = [job.vehicle_year, job.vehicle_make, job.vehicle_model].filter(Boolean).join(" ") || "Vehicle"

  // Company customers show their Trade License and TRN on the bill.
  let company: { company_name: string | null; trade_license: string | null; trn: string | null } | null = null
  if (job.customer_id) {
    const { data: cust } = await supabase
      .from("customers")
      .select("customer_type, company_name, trade_license, trn")
      .eq("id", job.customer_id)
      .maybeSingle()
    if (cust && (cust.customer_type === "company" || cust.company_name)) {
      company = { company_name: cust.company_name, trade_license: cust.trade_license, trn: cust.trn }
    }
  }

  return (
    <main className="min-h-screen bg-neutral-200 py-8 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[820px] items-center justify-between px-4 print:hidden">
        <a href={`/jobs/${id}`} className="text-sm text-neutral-600 hover:text-neutral-900">
          ← Back to job
        </a>
        <PrintButton />
      </div>

      {/* Document */}
      <div className="relative isolate mx-auto max-w-[820px] bg-white px-10 py-10 text-neutral-900 shadow-lg print:max-w-none print:px-8 print:shadow-none">
        <DocWatermark settings={settings} />
        {/* Header */}
        <DocHeader
          settings={settings}
          title="Quotation"
          number={job.job_number}
          date={formatDate(quotation.created_at)}
        />

        {/* Parties */}
        <div className="grid grid-cols-2 gap-6 py-5 text-sm">
          <div>
            <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-neutral-400">
              Billed to
            </div>
            {company?.company_name && <div className="font-semibold">{company.company_name}</div>}
            <div className={company?.company_name ? "text-neutral-600" : "font-semibold"}>{job.customer_name}</div>
            <div className="text-neutral-600">{job.customer_mobile}</div>
            {company?.trade_license && <div className="text-neutral-600">Trade License {company.trade_license}</div>}
            {company?.trn && <div className="text-neutral-600">TRN {company.trn}</div>}
          </div>
          <div>
            <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-neutral-400">Vehicle</div>
            <div className="font-semibold">{vehicle}</div>
            {(job.variant || job.color) && (
              <div className="text-neutral-600">{[job.variant, job.color].filter(Boolean).join(" · ")}</div>
            )}
            <div className="text-neutral-600">
              {job.plate_number ? `Plate ${job.plate_number}` : ""}
              {job.mileage ? ` · ${job.mileage.toLocaleString()} km` : ""}
            </div>
            {job.vin && <div className="font-mono text-xs text-neutral-500">VIN {job.vin}</div>}
          </div>
        </div>

        {/* Description */}
        {quotation.description && (
          <div className="mb-5 rounded-md bg-neutral-50 p-4 text-sm">
            <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-neutral-400">
              Work description
            </div>
            <p className="whitespace-pre-wrap leading-relaxed text-neutral-800">{quotation.description}</p>
          </div>
        )}

        {/* Parts table */}
        {partItems.length > 0 && <PartsTable items={partItems} />}

        {/* Labour table */}
        {labourItems.length > 0 && <LabourTable items={labourItems} />}

        {/* Totals */}
        <div className="mt-6 flex justify-end">
          <div className="w-full max-w-xs space-y-1.5 text-sm">
            <TotalRow label="Parts subtotal" value={formatCurrency(totals.parts)} />
            <TotalRow label="Labour subtotal" value={formatCurrency(totals.labour)} />
            {totals.discount > 0 && <TotalRow label="Discount" value={`− ${formatCurrency(totals.discount)}`} />}
            <TotalRow label="Subtotal" value={formatCurrency(totals.subtotal)} />
            <TotalRow label={`VAT (${quotation.vat_rate}%)`} value={formatCurrency(totals.vat)} />
            <div className="flex items-center justify-between border-t-2 border-neutral-800 pt-2 text-base font-bold">
              <span>Grand total</span>
              <span className="tabular-nums">{formatCurrency(totals.total)}</span>
            </div>
          </div>
        </div>

        <ApprovalBlock quoteNumber={job.job_number} approval={approval} />

        {/* Brands */}
        <DocBrandStrip />

        {/* Footer */}
        <div className="mt-6 border-t border-neutral-200 pt-4 text-center text-xs text-neutral-400">
          This quotation is valid for 14 days from the date of issue. Prices are inclusive of VAT where applicable.
          <br />
          Thank you for choosing SHWURX Auto Service Center.
        </div>
      </div>
    </main>
  )
}

type Approval = {
  version: number | null
  status: string
  signer_name: string | null
  signer_signature: string | null
  decided_at: string | null
  certificate_number: string | null
}

function formatDubaiDateTime(d: string | null) {
  if (!d) return "—"
  return new Date(d).toLocaleString("en-GB", {
    timeZone: "Asia/Dubai",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  })
}

function ApprovalBlock({ quoteNumber, approval }: { quoteNumber: string | null; approval: Approval | null }) {
  const quoteRef = [quoteNumber, approval?.version && approval.version > 1 ? `v${approval.version}` : null]
    .filter(Boolean)
    .join(" · ")

  return (
    <section
      aria-label="Customer approval"
      className="mt-8 break-inside-avoid rounded-md border border-neutral-300 print:break-inside-avoid"
    >
      <div className="flex items-center justify-between border-b border-neutral-300 bg-neutral-50 px-4 py-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-700">Customer approval</span>
        {approval ? (
          <span className="rounded border border-[#3f9a0c] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#3f9a0c]">
            {approval.status === "partial" ? "Partially approved" : "Approved & signed"}
          </span>
        ) : (
          <span className="text-[10px] font-semibold uppercase tracking-wider text-neutral-400">Awaiting signature</span>
        )}
      </div>

      <div className="grid grid-cols-2 gap-6 p-4 text-sm">
        <dl className="flex flex-col gap-2">
          <ApprovalRow label="Quotation no." value={quoteRef || "—"} mono />
          <ApprovalRow label="Approved by" value={approval?.signer_name || ""} />
          <ApprovalRow
            label="Date & time"
            value={approval ? `${formatDubaiDateTime(approval.decided_at)} (GST)` : ""}
          />
          {approval?.certificate_number && (
            <ApprovalRow label="Certificate no." value={approval.certificate_number} mono />
          )}
        </dl>

        <div className="flex flex-col justify-end">
          <div className="flex h-24 items-end justify-center border-b border-neutral-800 pb-1">
            {approval?.signer_signature && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={approval.signer_signature || "/placeholder.svg"}
                alt={`Signature of ${approval.signer_name ?? "customer"}`}
                className="max-h-20 max-w-full object-contain"
              />
            )}
          </div>
          <div className="mt-1 flex justify-between text-[11px] text-neutral-500">
            <span>Customer signature</span>
            {approval?.signer_name && <span className="font-medium text-neutral-700">{approval.signer_name}</span>}
          </div>
        </div>
      </div>

      {approval && (
        <p className="border-t border-neutral-200 px-4 py-2 text-[10px] leading-relaxed text-neutral-500">
          Signed electronically by the customer through the SHWURX approval link. This signature confirms
          acceptance of the work and prices listed in this quotation.
        </p>
      )}
    </section>
  )
}

function ApprovalRow({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-baseline gap-3">
      <dt className="w-28 shrink-0 text-[11px] uppercase tracking-wide text-neutral-400">{label}</dt>
      <dd
        className={`min-h-5 flex-1 border-b border-dotted border-neutral-300 font-medium text-neutral-900 ${mono ? "font-mono text-xs" : ""}`}
      >
        {value}
      </dd>
    </div>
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

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-2 mt-6 text-[11px] font-bold uppercase tracking-wider text-[#3f9a0c]">{children}</div>
  )
}

function ItemDetail({ name, detail }: { name: string; detail: string | null }) {
  return (
    <>
      <div className="font-medium">{name}</div>
      {detail && <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-neutral-500">{detail}</p>}
    </>
  )
}

function PartsTable({ items }: { items: any[] }) {
  return (
    <div>
      <SectionTitle>Parts</SectionTitle>
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-neutral-300 text-left text-[11px] uppercase tracking-wide text-neutral-500">
            <th className="py-2 pr-2 font-semibold">Part</th>
            <th className="py-2 px-2 text-left font-semibold">Part no.</th>
            <th className="py-2 px-2 text-right font-semibold">Qty</th>
            <th className="py-2 px-2 text-right font-semibold">Unit</th>
            <th className="py-2 px-2 text-right font-semibold">Disc.</th>
            <th className="py-2 px-2 text-right font-semibold">VAT</th>
            <th className="py-2 pl-2 text-right font-semibold">Total</th>
          </tr>
        </thead>
        <tbody>
          {items.map((it, i) => (
            <tr key={i} className="border-b border-neutral-200 align-top">
              <td className="py-3 pr-2">
                <ItemDetail name={it.name || it.description || "Part"} detail={it.detail} />
                {conditionLabel(it.part_condition, it.warranty_days) && (
                  <div className="mt-1 text-xs font-medium text-neutral-600">
                    {conditionLabel(it.part_condition, it.warranty_days)}
                  </div>
                )}
              </td>
              <td className="py-3 px-2 font-mono text-xs text-neutral-500">{it.part_number || "—"}</td>
              <td className="py-3 px-2 text-right tabular-nums">{Number(it.quantity)}</td>
              <td className="py-3 px-2 text-right tabular-nums">{formatCurrency(Number(it.unit_price))}</td>
              <td className="py-3 px-2 text-right tabular-nums">
                {Number(it.discount) > 0 ? `− ${formatCurrency(Number(it.discount))}` : "—"}
              </td>
              <td className="py-3 px-2 text-right tabular-nums">{formatCurrency(Number(it.vat))}</td>
              <td className="py-3 pl-2 text-right font-medium tabular-nums">{formatCurrency(Number(it.line_total))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function LabourTable({ items }: { items: any[] }) {
  return (
    <div>
      <SectionTitle>Labour &amp; Services</SectionTitle>
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-neutral-300 text-left text-[11px] uppercase tracking-wide text-neutral-500">
            <th className="py-2 pr-2 font-semibold">Service</th>
            <th className="py-2 px-2 text-right font-semibold">Hours</th>
            <th className="py-2 px-2 text-right font-semibold">Rate</th>
            <th className="py-2 px-2 text-right font-semibold">Disc.</th>
            <th className="py-2 px-2 text-right font-semibold">VAT</th>
            <th className="py-2 pl-2 text-right font-semibold">Total</th>
          </tr>
        </thead>
        <tbody>
          {items.map((it, i) => (
            <tr key={i} className="border-b border-neutral-200 align-top">
              <td className="py-3 pr-2">
                <ItemDetail name={it.name || it.description || "Service"} detail={it.detail} />
              </td>
              <td className="py-3 px-2 text-right tabular-nums">
                {Number(it.labour_hours) > 0 ? Number(it.labour_hours) : "—"}
              </td>
              <td className="py-3 px-2 text-right tabular-nums">{formatCurrency(Number(it.labour_rate))}</td>
              <td className="py-3 px-2 text-right tabular-nums">
                {Number(it.discount) > 0 ? `− ${formatCurrency(Number(it.discount))}` : "—"}
              </td>
              <td className="py-3 px-2 text-right tabular-nums">{formatCurrency(Number(it.vat))}</td>
              <td className="py-3 pl-2 text-right font-medium tabular-nums">{formatCurrency(Number(it.line_total))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
