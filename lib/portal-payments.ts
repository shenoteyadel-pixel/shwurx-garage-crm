import "server-only"
import type Stripe from "stripe"
import { createClient, createServiceClient } from "@/lib/supabase/server"
import { stripe, stripeLiveMode } from "@/lib/stripe"
import { loadPortalDataByCustomer } from "@/lib/portal-data"
import { notifyActivity } from "@/lib/activity"

export type Allocation = { invoice_id: string; amount: number }

export type PortalPayOptions = {
  cardEnabled: boolean
  bank: {
    accountName: string | null
    bankName: string | null
    iban: string | null
    accountNumber: string | null
    swift: string | null
    note: string | null
  } | null
}

export type PortalProof = {
  id: string
  amount: number
  status: "pending" | "approved" | "rejected"
  bank_reference: string | null
  transfer_date: string | null
  review_note: string | null
  created_at: string
  invoice_numbers: string[]
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_ALLOCATIONS = 50
const round2 = (n: number) => Math.round(n * 100) / 100

export type PortalRole = "owner" | "finance" | "viewer"

/** The customer linked to the signed-in portal account, or null. */
export async function getPortalCustomerId(): Promise<{ userId: string; customerId: string; role: PortalRole } | null> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return null
  const { data: profile } = await createServiceClient()
    .from("profiles")
    .select("customer_id, portal_role, is_active")
    .eq("id", user.id)
    .maybeSingle()
  if (!profile?.customer_id || profile.is_active === false) return null
  const role = (["owner", "finance", "viewer"].includes(profile.portal_role) ? profile.portal_role : "owner") as PortalRole
  return { userId: user.id, customerId: profile.customer_id as string, role }
}

export const portalCanPay = (role: PortalRole) => role === "owner" || role === "finance"

/**
 * Check requested invoice amounts against the customer's own open invoices.
 * Prices and balances always come from the database, never from the browser.
 */
export async function validateAllocations(
  customerId: string,
  input: unknown,
): Promise<{ ok: true; allocations: Allocation[]; total: number; labels: string[] } | { ok: false; error: string }> {
  if (!Array.isArray(input) || input.length === 0) return { ok: false, error: "Choose at least one invoice to pay." }
  if (input.length > MAX_ALLOCATIONS) return { ok: false, error: "Too many invoices selected." }

  const data = await loadPortalDataByCustomer(customerId)
  if (!data) return { ok: false, error: "Account not found." }
  const open = new Map(data.invoices.filter((i) => i.balance > 0.01).map((i) => [i.id, i]))

  const seen = new Set<string>()
  const allocations: Allocation[] = []
  const labels: string[] = []
  for (const raw of input) {
    const id = typeof raw?.invoice_id === "string" ? raw.invoice_id : ""
    const amount = typeof raw?.amount === "number" ? round2(raw.amount) : Number.NaN
    if (!UUID.test(id) || seen.has(id)) return { ok: false, error: "Invalid invoice selection." }
    seen.add(id)
    const inv = open.get(id)
    if (!inv) return { ok: false, error: "One of the invoices is already paid or not on your account." }
    if (!Number.isFinite(amount) || amount < 1) return { ok: false, error: "Each amount must be at least AED 1.00." }
    if (amount > inv.balance + 0.001) {
      return { ok: false, error: `Amount for ${inv.invoice_number ?? "an invoice"} is more than its balance.` }
    }
    if (data.account.po_required && !inv.po_number) {
      return { ok: false, error: `Add your PO number to ${inv.invoice_number ?? "the invoice"} before paying.` }
    }
    allocations.push({ invoice_id: id, amount })
    labels.push(inv.invoice_number ?? id.slice(0, 8))
  }
  const total = round2(allocations.reduce((s, a) => s + a.amount, 0))
  if (total > 999_999) return { ok: false, error: "Amount is too large for one payment." }
  return { ok: true, allocations, total, labels }
}

export async function loadPortalPayOptions(): Promise<PortalPayOptions> {
  const { data: s } = await createServiceClient()
    .from("settings")
    .select("bank_account_name, bank_name, bank_iban, bank_account_number, bank_swift, bank_note, card_payments_enabled")
    .eq("id", 1)
    .maybeSingle()
  const hasBank = !!(s?.bank_iban || s?.bank_account_number)
  return {
    cardEnabled: stripeLiveMode && (s?.card_payments_enabled ?? true),
    bank: hasBank
      ? {
          accountName: s?.bank_account_name ?? null,
          bankName: s?.bank_name ?? null,
          iban: s?.bank_iban ?? null,
          accountNumber: s?.bank_account_number ?? null,
          swift: s?.bank_swift ?? null,
          note: s?.bank_note ?? null,
        }
      : null,
  }
}

export async function loadPortalProofs(customerId: string, invoiceNumbers: Map<string, string | null>): Promise<PortalProof[]> {
  const { data } = await createServiceClient()
    .from("payment_proofs")
    .select("id, amount, status, bank_reference, transfer_date, review_note, created_at, allocations")
    .eq("customer_id", customerId)
    .order("created_at", { ascending: false })
    .limit(20)
  return (data ?? []).map((p) => ({
    id: p.id as string,
    amount: Number(p.amount) || 0,
    status: p.status as PortalProof["status"],
    bank_reference: (p.bank_reference as string | null) ?? null,
    transfer_date: (p.transfer_date as string | null) ?? null,
    review_note: (p.review_note as string | null) ?? null,
    created_at: p.created_at as string,
    invoice_numbers: ((p.allocations as Allocation[]) ?? []).map(
      (a) => invoiceNumbers.get(a.invoice_id) ?? a.invoice_id.slice(0, 8),
    ),
  }))
}

/**
 * Record a paid portal Checkout session. The database function locks the
 * checkout row, checks the session id and amount, and inserts each invoice
 * payment once, so returns, refreshes and webhooks can all call this safely.
 */
export async function applyPortalCheckoutSession(
  session: Stripe.Checkout.Session,
  expectedCustomerId: string | null,
): Promise<"applied" | "already" | "pending" | "invalid"> {
  const checkoutId = session.metadata?.portal_checkout_id
  if (!checkoutId || !UUID.test(checkoutId)) return "invalid"
  if (session.payment_status !== "paid") return "pending"
  if ((session.currency ?? "").toLowerCase() !== "aed") return "invalid"

  const svc = createServiceClient()
  const { data: checkout } = await svc
    .from("portal_checkouts")
    .select("customer_id")
    .eq("id", checkoutId)
    .maybeSingle()
  if (!checkout) return "invalid"
  if (expectedCustomerId && checkout.customer_id !== expectedCustomerId) return "invalid"

  const { data: result, error } = await svc.rpc("apply_portal_checkout", {
    p_checkout_id: checkoutId,
    p_session_id: session.id,
    p_amount_total: (session.amount_total ?? 0) / 100,
  })
  if (error) throw new Error("Could not record the payment.")
  if (result === "already") return "already"
  if (result !== "applied") return "invalid"

  await notifyActivity({
    title: "Customer paid online (portal)",
    body: `AED ${((session.amount_total ?? 0) / 100).toFixed(2)} by card`,
    link: "/invoices",
    actor: null,
    permission: "invoices.view",
  })
  return "applied"
}

export async function retrieveCheckoutSession(sessionId: string): Promise<Stripe.Checkout.Session | null> {
  if (!/^cs_[A-Za-z0-9_]{10,200}$/.test(sessionId)) return null
  try {
    return await stripe.checkout.sessions.retrieve(sessionId)
  } catch {
    return null
  }
}
