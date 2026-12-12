import { CheckCircle2, Circle } from "lucide-react"
import { createClient } from "@/lib/supabase/server"
import { Card } from "@/components/ui"
import { FinEntryForm, DeleteFinRowButton } from "@/components/business-center/fin-entry-form"
import {
  addAsset,
  addBankAccount,
  addEquityEntry,
  addLoan,
  saveFinSettings,
} from "@/lib/actions-fin-setup"
import {
  ACCOUNT_KINDS,
  ASSET_CATEGORIES,
  ASSET_FUNDING,
  EQUITY_KINDS,
  LOAN_KINDS,
  assetBookValue,
  labelOf,
  type FieldSpec,
  type FinTable,
} from "@/lib/business-center/fin-setup"
import { cn } from "@/lib/utils"

export const metadata = { title: "Financial Setup · Business Center · SHWURX" }

const aed = new Intl.NumberFormat("en-AE", { style: "currency", currency: "AED", maximumFractionDigits: 2 })
const dubaiToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai" }).format(new Date())
const str = (v: unknown) => (v === null || v === undefined ? undefined : String(v))

type Row = { id: string; label: string; meta: string; amount: number }

function Section({
  title,
  description,
  children,
}: {
  title: string
  description: string
  children: React.ReactNode
}) {
  return (
    <Card className="flex flex-col gap-4 p-5">
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-semibold text-foreground">{title}</h2>
        <p className="text-pretty text-sm leading-relaxed text-muted-foreground">{description}</p>
      </div>
      {children}
    </Card>
  )
}

function EntryList({ table, rows, empty, totalLabel }: { table: FinTable; rows: Row[]; empty: string; totalLabel: string }) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>
  const total = rows.reduce((s, r) => s + r.amount, 0)
  return (
    <ul className="flex flex-col divide-y divide-border rounded-md border border-border">
      {rows.map((r) => (
        <li key={r.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
          <div className="min-w-0">
            <p className="truncate text-foreground">{r.label}</p>
            <p className="truncate text-xs text-muted-foreground">{r.meta}</p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <span className={cn("font-mono", r.amount < 0 ? "text-destructive" : "text-foreground")}>
              {aed.format(r.amount)}
            </span>
            <DeleteFinRowButton table={table} id={r.id} label={r.label} />
          </div>
        </li>
      ))}
      <li className="flex items-center justify-between gap-3 bg-muted/40 px-3 py-2 text-sm font-medium">
        <span className="text-muted-foreground">{totalLabel}</span>
        <span className="pr-9 font-mono text-foreground">{aed.format(total)}</span>
      </li>
    </ul>
  )
}

export default async function FinancialSetupPage() {
  const today = dubaiToday()
  const supabase = await createClient()
  const [settingsRes, accountsRes, loansRes, assetsRes, equityRes, stockRes] = await Promise.all([
    supabase.from("fin_settings").select("*").eq("id", 1).maybeSingle(),
    supabase.from("fin_bank_accounts").select("*").is("deleted_at", null).order("created_at"),
    supabase.from("fin_loans").select("*").is("deleted_at", null).order("start_date"),
    supabase.from("fin_assets").select("*").is("deleted_at", null).order("purchase_date"),
    supabase.from("fin_equity").select("*").is("deleted_at", null).order("entry_date"),
    supabase.from("inventory_items").select("cost_price, quantity").is("deleted_at", null),
  ])

  const error = [settingsRes, accountsRes, loansRes, assetsRes, equityRes].find((r) => r.error)?.error
  if (error) {
    return (
      <Card className="p-6">
        <p className="text-sm text-destructive">Could not load financial setup: {error.message}</p>
      </Card>
    )
  }

  const s = settingsRes.data
  const accounts = accountsRes.data ?? []
  const loans = loansRes.data ?? []
  const assets = assetsRes.data ?? []
  const equity = equityRes.data ?? []
  const liveStock = (stockRes.data ?? []).reduce(
    (sum, i) => sum + Math.max(0, Number(i.quantity) || 0) * (Number(i.cost_price) || 0),
    0,
  )

  const hasCapital = equity.some((e) => e.kind === "share_capital") || s?.registered_capital != null
  const checklist = [
    { done: !!s?.opening_date, label: "Opening date chosen" },
    { done: s?.opening_inventory != null, label: "Opening stock value entered" },
    { done: accounts.length > 0, label: "Bank and cash accounts added" },
    { done: loans.length > 0 || !!s?.no_loans_confirmed, label: "Loans added (or confirmed none)" },
    { done: assets.length > 0 || !!s?.no_assets_confirmed, label: "Company assets added (or confirmed none)" },
    { done: hasCapital, label: "Share capital entered" },
  ]
  const doneCount = checklist.filter((c) => c.done).length

  const settingsFields: FieldSpec[] = [
    {
      name: "opening_date",
      label: "Opening date",
      type: "date",
      required: true,
      defaultValue: str(s?.opening_date) ?? `${today.slice(0, 4)}-01-01`,
      hint: "The day your books start. All balances below are as of this date.",
    },
    {
      name: "opening_inventory",
      label: "Stock value on opening date (AED, at cost)",
      type: "number",
      min: "0",
      defaultValue: str(s?.opening_inventory),
      hint: `Stock list value today is ${aed.format(liveStock)}. Use that only if the opening date is today.`,
    },
    {
      name: "registered_capital",
      label: "Registered share capital (AED)",
      type: "number",
      min: "0",
      defaultValue: str(s?.registered_capital),
      hint: "As written on the trade licence / MOA.",
    },
    {
      name: "opening_vat_payable",
      label: "VAT owed to FTA on opening date (AED)",
      type: "number",
      defaultValue: str(s?.opening_vat_payable),
      hint: "Use a minus number if FTA owes you a refund.",
    },
    {
      name: "opening_other_assets",
      label: "Other assets on opening date (AED)",
      type: "number",
      min: "0",
      defaultValue: str(s?.opening_other_assets),
      hint: "Deposits, prepaid rent, etc.",
    },
    {
      name: "opening_other_liabilities",
      label: "Other amounts owed on opening date (AED)",
      type: "number",
      min: "0",
      defaultValue: str(s?.opening_other_liabilities),
      hint: "Unpaid rent, gratuity provision, etc.",
    },
    {
      name: "no_loans_confirmed",
      label: "The company has no loans or financing.",
      type: "checkbox",
      defaultChecked: !!s?.no_loans_confirmed,
    },
    {
      name: "no_assets_confirmed",
      label: "The company owns no equipment, vehicles or other fixed assets worth recording.",
      type: "checkbox",
      defaultChecked: !!s?.no_assets_confirmed,
    },
  ]

  const accountRows: Row[] = accounts.map((a) => ({
    id: a.id,
    label: a.name,
    meta: [labelOf(ACCOUNT_KINDS, a.kind), a.bank_name, a.account_ref].filter(Boolean).join(" · "),
    amount: Number(a.opening_balance),
  }))
  const loanRows: Row[] = loans.map((l) => ({
    id: l.id,
    label: l.lender,
    meta: [
      labelOf(LOAN_KINDS, l.kind),
      `from ${l.start_date}`,
      l.interest_rate != null ? `${Number(l.interest_rate)}%` : null,
      l.term_months ? `${l.term_months} months` : null,
    ]
      .filter(Boolean)
      .join(" · "),
    amount: Number(l.principal),
  }))
  const assetRows: Row[] = assets.map((a) => {
    const { bookValue } = assetBookValue(
      {
        cost: Number(a.cost),
        salvage_value: Number(a.salvage_value),
        useful_life_months: a.useful_life_months,
        purchase_date: a.purchase_date,
      },
      today,
    )
    return {
      id: a.id,
      label: a.name,
      meta: `${labelOf(ASSET_CATEGORIES, a.category)} · cost ${aed.format(Number(a.cost))} · ${a.useful_life_months} months life · value today`,
      amount: bookValue,
    }
  })
  const equityRows: Row[] = equity.map((e) => ({
    id: e.id,
    label: labelOf(EQUITY_KINDS, e.kind),
    meta: [e.entry_date, e.shareholder, e.note].filter(Boolean).join(" · "),
    amount: e.kind === "drawing" ? -Number(e.amount) : Number(e.amount),
  }))

  return (
    <div className="flex flex-col gap-5">
      <Card className="flex flex-col gap-4 p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2 className="text-base font-semibold text-foreground">Financial setup</h2>
            <p className="text-pretty text-sm leading-relaxed text-muted-foreground">
              The CRM already knows your invoices, payments, supplier bills, expenses and salaries. To build a correct
              Balance Sheet it also needs what the company had and owed on day one.
            </p>
          </div>
          <p className="font-mono text-sm text-foreground">
            {doneCount} / {checklist.length} done
          </p>
        </div>
        <div
          className="h-1.5 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={checklist.length}
          aria-valuenow={doneCount}
          aria-label="Setup progress"
        >
          <div className="h-full bg-primary transition-all" style={{ width: `${(doneCount / checklist.length) * 100}%` }} />
        </div>
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {checklist.map((c) => (
            <li key={c.label} className="flex items-center gap-2 text-sm">
              {c.done ? (
                <CheckCircle2 className="size-4 shrink-0 text-primary" aria-hidden="true" />
              ) : (
                <Circle className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              )}
              <span className={c.done ? "text-foreground" : "text-muted-foreground"}>{c.label}</span>
              <span className="sr-only">{c.done ? "(done)" : "(not done)"}</span>
            </li>
          ))}
        </ul>
      </Card>

      <Section
        title="1. Opening balances"
        description="Pick the start date for your books and enter the values on that day."
      >
        <FinEntryForm
          id="settings"
          fields={settingsFields}
          action={saveFinSettings}
          submitLabel="Save opening balances"
          successText="Opening balances saved."
          resetOnSuccess={false}
        />
      </Section>

      <Section
        title="2. Bank and cash accounts"
        description="Add every bank account and cash box with its balance on the opening date. Use a minus number for an overdrawn account."
      >
        <EntryList table="fin_bank_accounts" rows={accountRows} empty="No accounts yet." totalLabel="Total cash on opening date" />
        <FinEntryForm
          id="account"
          action={addBankAccount}
          submitLabel="Add account"
          successText="Account added."
          fields={[
            { name: "name", label: "Account name", type: "text", required: true, placeholder: "e.g. ENBD current account" },
            { name: "kind", label: "Type", type: "select", required: true, options: ACCOUNT_KINDS },
            { name: "bank_name", label: "Bank", type: "text", placeholder: "e.g. Emirates NBD" },
            { name: "account_ref", label: "Last 4 digits", type: "text", placeholder: "e.g. 4821" },
            { name: "opening_balance", label: "Balance on opening date (AED)", type: "number", required: true },
          ]}
        />
      </Section>

      <Section
        title="3. Loans and financing"
        description="Enter each loan with the full amount borrowed. Repayments will be added in the next step."
      >
        <EntryList table="fin_loans" rows={loanRows} empty="No loans recorded." totalLabel="Total borrowed" />
        <FinEntryForm
          id="loan"
          action={addLoan}
          submitLabel="Add loan"
          successText="Loan added."
          fields={[
            { name: "lender", label: "Lender", type: "text", required: true, placeholder: "e.g. Mashreq Bank" },
            { name: "kind", label: "Type", type: "select", required: true, options: LOAN_KINDS },
            { name: "start_date", label: "Start date", type: "date", required: true },
            { name: "principal", label: "Amount borrowed (AED)", type: "number", required: true, min: "0.01" },
            { name: "interest_rate", label: "Interest rate (% per year)", type: "number", min: "0" },
            { name: "term_months", label: "Term (months)", type: "number", step: "1", min: "1" },
            { name: "notes", label: "Notes", type: "textarea" },
          ]}
        />
      </Section>

      <Section
        title="4. Company assets"
        description="Equipment, lifts, tools, vehicles and fit-out. Value drops evenly each month over the useful life."
      >
        <EntryList table="fin_assets" rows={assetRows} empty="No assets recorded." totalLabel="Total value today" />
        <FinEntryForm
          id="asset"
          action={addAsset}
          submitLabel="Add asset"
          successText="Asset added."
          fields={[
            { name: "name", label: "Asset", type: "text", required: true, placeholder: "e.g. 2-post car lift" },
            { name: "category", label: "Category", type: "select", required: true, options: ASSET_CATEGORIES },
            { name: "purchase_date", label: "Purchase date", type: "date", required: true },
            { name: "cost", label: "Cost (AED)", type: "number", required: true, min: "0.01" },
            {
              name: "useful_life_months",
              label: "Useful life (months)",
              type: "number",
              step: "1",
              min: "1",
              required: true,
              defaultValue: "60",
              hint: "60 = 5 years. Vehicles usually 48-60, IT 36.",
            },
            { name: "salvage_value", label: "Value at end of life (AED)", type: "number", min: "0", defaultValue: "0" },
            { name: "funding", label: "Who paid", type: "select", required: true, options: ASSET_FUNDING },
            { name: "notes", label: "Notes", type: "textarea" },
          ]}
        />
      </Section>

      <Section
        title="5. Capital and owner money"
        description="Share capital paid in, extra money the owner put in, and money the owner took out."
      >
        <EntryList table="fin_equity" rows={equityRows} empty="No capital entries yet." totalLabel="Net owner money" />
        <FinEntryForm
          id="equity"
          action={addEquityEntry}
          submitLabel="Add entry"
          successText="Entry added."
          fields={[
            { name: "kind", label: "Type", type: "select", required: true, options: EQUITY_KINDS },
            { name: "entry_date", label: "Date", type: "date", required: true, defaultValue: today },
            { name: "amount", label: "Amount (AED)", type: "number", required: true, min: "0.01" },
            { name: "shareholder", label: "Shareholder", type: "text" },
            { name: "note", label: "Note", type: "textarea" },
          ]}
        />
      </Section>
    </div>
  )
}
