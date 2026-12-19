"use server"

import { randomUUID } from "node:crypto"
import { revalidatePath } from "next/cache"
import { put } from "@vercel/blob"
import { createServiceClient } from "@/lib/supabase/server"
import { stripe } from "@/lib/stripe"
import { ensurePaymentMethodDomainsOnce } from "@/lib/stripe-domains"
import { appBaseUrl } from "@/lib/account-links"
import { notifyActivity } from "@/lib/activity"
import { requirePermission } from "@/lib/rbac/context"
import { getPortalCustomerId, loadPortalPayOptions, portalCanPay, validateAllocations } from "@/lib/portal-payments"

const MAX_PROOF_BYTES = 10 * 1024 * 1024
const MAX_PENDING_PROOFS = 10
const PROOF_TYPES: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
}

/** Start one Stripe Checkout for one or more of the customer's own invoices. */
export async function createPortalCheckout(input: unknown): Promise<{ clientSecret: string | null; error?: string }> {
  const who = await getPortalCustomerId()
  if (!who) return { clientSecret: null, error: "Please sign in again." }
  if (!portalCanPay(who.role)) return { clientSecret: null, error: "Your account can view invoices but not pay them." }

  const options = await loadPortalPayOptions()
  if (!options.cardEnabled) return { clientSecret: null, error: "Card payment is not available right now." }

  const check = await validateAllocations(who.customerId, input)
  if (!check.ok) return { clientSecret: null, error: check.error }

  const svc = createServiceClient()
  const { data: checkout, error } = await svc
    .from("portal_checkouts")
    .insert({ customer_id: who.customerId, created_by: who.userId, amount: check.total, allocations: check.allocations })
    .select("id")
    .single()
  if (error || !checkout) return { clientSecret: null, error: "Could not start the payment. Please try again." }

  await ensurePaymentMethodDomainsOnce()
  const name =
    check.labels.length === 1 ? `Invoice ${check.labels[0]}` : `${check.labels.length} invoices: ${check.labels.join(", ")}`

  const session = await stripe.checkout.sessions.create(
    {
      mode: "payment",
      ui_mode: "embedded_page",
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "aed",
            unit_amount: Math.round(check.total * 100),
            product_data: { name: name.slice(0, 250) },
          },
        },
      ],
      metadata: { portal_checkout_id: checkout.id, customer_id: who.customerId },
      return_url: `${appBaseUrl()}/portal?session_id={CHECKOUT_SESSION_ID}`,
    },
    { idempotencyKey: `portal-checkout-${checkout.id}` },
  )

  await svc.from("portal_checkouts").update({ stripe_session_id: session.id }).eq("id", checkout.id)
  return { clientSecret: session.client_secret ?? null }
}

/** Customer uploads bank-transfer proof. Finance approves it before any invoice changes. */
export async function submitPaymentProof(formData: FormData): Promise<{ ok: boolean; error?: string }> {
  const who = await getPortalCustomerId()
  if (!who) return { ok: false, error: "Please sign in again." }
  if (!portalCanPay(who.role)) return { ok: false, error: "Your account can view invoices but not pay them." }

  let parsed: unknown
  try {
    parsed = JSON.parse(String(formData.get("allocations") ?? ""))
  } catch {
    return { ok: false, error: "Invalid invoice selection." }
  }
  const check = await validateAllocations(who.customerId, parsed)
  if (!check.ok) return { ok: false, error: check.error }

  const file = formData.get("file")
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Attach your transfer receipt." }
  const ext = PROOF_TYPES[file.type]
  if (!ext) return { ok: false, error: "Receipt must be a PDF, JPG, PNG or WEBP file." }
  if (file.size > MAX_PROOF_BYTES) return { ok: false, error: "Receipt must be 10 MB or smaller." }

  const reference = String(formData.get("reference") ?? "").trim().slice(0, 100) || null
  const rawDate = String(formData.get("transfer_date") ?? "").trim()
  let transferDate: string | null = null
  if (rawDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate) || Number.isNaN(Date.parse(rawDate))) {
      return { ok: false, error: "Invalid transfer date." }
    }
    if (new Date(`${rawDate}T00:00:00Z`).getTime() > Date.now() + 86_400_000) {
      return { ok: false, error: "Transfer date can't be in the future." }
    }
    transferDate = rawDate
  }

  const svc = createServiceClient()
  const { count } = await svc
    .from("payment_proofs")
    .select("id", { count: "exact", head: true })
    .eq("customer_id", who.customerId)
    .eq("status", "pending")
  if ((count ?? 0) >= MAX_PENDING_PROOFS) {
    return { ok: false, error: "You have several receipts waiting for review. Please wait for our team to check them." }
  }

  const pathname = `payment-proofs/${who.customerId}/${randomUUID()}.${ext}`
  await put(pathname, file, { access: "private", contentType: file.type, addRandomSuffix: false })

  const { error } = await svc.from("payment_proofs").insert({
    customer_id: who.customerId,
    submitted_by: who.userId,
    amount: check.total,
    allocations: check.allocations,
    bank_reference: reference,
    transfer_date: transferDate,
    file_path: pathname,
    file_name: file.name.slice(0, 200),
    content_type: file.type,
  })
  if (error) return { ok: false, error: "Could not save your receipt. Please try again." }

  await notifyActivity({
    title: "Bank transfer proof to review",
    body: `AED ${check.total.toFixed(2)} for ${check.labels.join(", ")}`,
    link: "/finance/payment-proofs",
    actor: null,
    permission: "invoices.edit",
  })
  revalidatePath("/portal")
  return { ok: true }
}

/** Finance approves (records payments) or rejects a customer's bank proof. */
export async function reviewPaymentProof(
  proofId: string,
  approve: boolean,
  note: string,
): Promise<{ ok: boolean; error?: string }> {
  const ctx = await requirePermission("invoices.edit")
  if (!/^[0-9a-f-]{36}$/i.test(proofId)) return { ok: false, error: "Invalid proof." }
  const cleanNote = note.trim().slice(0, 500) || null
  if (!approve && !cleanNote) return { ok: false, error: "Add a reason so the customer knows what to fix." }

  const { data, error } = await createServiceClient().rpc("review_payment_proof", {
    p_proof_id: proofId,
    p_reviewer: ctx.userId,
    p_approve: approve,
    p_note: cleanNote,
  })
  if (error) {
    if (error.message.includes("exceeds_balance")) {
      return { ok: false, error: "An invoice balance changed and is now lower than this proof. Reject it and ask for a new one." }
    }
    if (error.message.includes("invoice_unavailable")) return { ok: false, error: "One of the invoices was cancelled." }
    return { ok: false, error: "Could not save the review." }
  }
  if (data === "already_reviewed") return { ok: false, error: "This proof was already reviewed." }
  if (data === "not_found") return { ok: false, error: "Proof not found." }

  revalidatePath("/finance/payment-proofs")
  revalidatePath("/invoices")
  revalidatePath("/portal")
  return { ok: true }
}
