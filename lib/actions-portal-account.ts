"use server"

import { createHmac, randomInt, timingSafeEqual } from "crypto"
import { revalidatePath } from "next/cache"
import { createClient, createServiceClient } from "@/lib/supabase/server"
import { requirePermission, logAction } from "@/lib/rbac/context"
import { createManagedAuthUser, generateActionLink, appBaseUrl } from "@/lib/account-links"
import { sendEmail, portalTeamInviteEmail, portalLoginCodeEmail } from "@/lib/email"
import { getPortalCustomerId, portalCanPay, type PortalRole } from "@/lib/portal-payments"

type Result = { ok: true } | { ok: false; error: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/
const ROLES: PortalRole[] = ["owner", "finance", "viewer"]
const ROLE_LABEL: Record<PortalRole, string> = { owner: "Owner", finance: "Finance", viewer: "Viewer" }
const MAX_TEAM = 25
const MAX_BRANCHES = 50

function text(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null
  const t = v.trim().replace(/\s+/g, " ")
  return t ? t.slice(0, max) : null
}

// ---------- Staff: company terms ----------

export async function updateCustomerAccountTerms(customerId: string, input: unknown): Promise<Result> {
  const ctx = await requirePermission("customers.edit")
  if (!UUID.test(customerId)) return { ok: false, error: "Customer not found." }
  const i = (input ?? {}) as Record<string, unknown>

  let creditLimit: number | null = null
  if (i.creditLimit !== null && i.creditLimit !== "" && i.creditLimit !== undefined) {
    const n = Number(i.creditLimit)
    if (!Number.isFinite(n) || n < 0 || n > 10_000_000) return { ok: false, error: "Credit limit must be between 0 and 10,000,000." }
    creditLimit = Math.round(n * 100) / 100
  }
  const terms = Number(i.paymentTermsDays ?? 0)
  if (!Number.isInteger(terms) || terms < 0 || terms > 365) return { ok: false, error: "Payment terms must be 0 to 365 days." }
  const poRequired = i.poRequired === true

  const { error } = await createServiceClient()
    .from("customers")
    .update({ credit_limit: creditLimit, payment_terms_days: terms, po_required: poRequired })
    .eq("id", customerId)
  if (error) return { ok: false, error: "Could not save the account terms." }

  await logAction(ctx, "customer.account_terms", "customer", customerId, { creditLimit, terms, poRequired })
  revalidatePath(`/customers/${customerId}`)
  return { ok: true }
}

// ---------- Portal: PO number ----------

const PO_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 ._/#-]{0,59}$/

export async function setInvoicePoNumber(invoiceId: string, poNumber: string): Promise<Result> {
  const who = await getPortalCustomerId()
  if (!who) return { ok: false, error: "Please sign in again." }
  if (!portalCanPay(who.role)) return { ok: false, error: "Only owner or finance users can add a PO number." }
  if (!UUID.test(invoiceId)) return { ok: false, error: "Invoice not found." }
  const po = poNumber.trim()
  if (!PO_PATTERN.test(po)) return { ok: false, error: "Use up to 60 letters, numbers, spaces or - _ / . #" }

  const svc = createServiceClient()
  const { data: inv } = await svc
    .from("invoices")
    .select("id, status, total, amount_paid, job_id, jobs!inner(customer_id)")
    .eq("id", invoiceId)
    .maybeSingle()
  const owner = (inv?.jobs as unknown as { customer_id: string } | null)?.customer_id
  if (!inv || owner !== who.customerId || inv.status === "cancelled") return { ok: false, error: "Invoice not found." }
  if (Number(inv.amount_paid) >= Number(inv.total) - 0.01) return { ok: false, error: "This invoice is already paid." }

  const { error } = await svc.from("invoices").update({ po_number: po }).eq("id", invoiceId)
  if (error) return { ok: false, error: "Could not save the PO number." }
  revalidatePath("/portal")
  return { ok: true }
}

// ---------- Portal: team ----------

async function requireOwner() {
  const who = await getPortalCustomerId()
  if (!who) return { error: "Please sign in again." } as const
  if (who.role !== "owner") return { error: "Only an account owner can do this." } as const
  return { who } as const
}

export async function invitePortalTeamMember(input: unknown): Promise<Result & { emailSent?: boolean }> {
  const auth = await requireOwner()
  if ("error" in auth) return { ok: false, error: auth.error! }
  const { who } = auth
  const i = (input ?? {}) as Record<string, unknown>
  const email = typeof i.email === "string" ? i.email.trim().toLowerCase() : ""
  const fullName = text(i.fullName, 120)
  const role = i.role as PortalRole
  if (!EMAIL.test(email) || email.length > 254) return { ok: false, error: "Enter a valid email address." }
  if (!fullName) return { ok: false, error: "Enter the person's name." }
  if (!ROLES.includes(role)) return { ok: false, error: "Choose a role." }

  const svc = createServiceClient()
  const [{ count }, { data: customer }, { data: inviter }] = await Promise.all([
    svc.from("profiles").select("id", { count: "exact", head: true }).eq("customer_id", who.customerId).eq("role", "customer"),
    svc.from("customers").select("full_name, company_name").eq("id", who.customerId).maybeSingle(),
    svc.from("profiles").select("full_name").eq("id", who.userId).maybeSingle(),
  ])
  if ((count ?? 0) >= MAX_TEAM) return { ok: false, error: `A company account can have up to ${MAX_TEAM} logins.` }

  let created: { userId: string; alreadyExisted: boolean }
  try {
    created = await createManagedAuthUser({
      email,
      metadata: { full_name: fullName, must_set_password: true, is_customer: true, role: "customer" },
    })
  } catch {
    return { ok: false, error: "Could not create the login. Try again." }
  }

  if (created.alreadyExisted) {
    const { data: existing } = await svc.from("profiles").select("role, customer_id").eq("id", created.userId).maybeSingle()
    if (existing?.role && existing.role !== "customer") return { ok: false, error: "This email can't be added. Use a different email." }
    if (existing?.customer_id === who.customerId) return { ok: false, error: "This person is already on your team." }
    if (existing?.customer_id) return { ok: false, error: "This email is already linked to another customer account." }
  }

  const { error: pErr } = await svc.from("profiles").upsert(
    {
      id: created.userId,
      email,
      full_name: fullName,
      role: "customer",
      is_active: true,
      customer_id: who.customerId,
      portal_role: role,
      must_set_password: !created.alreadyExisted,
      invited_at: new Date().toISOString(),
      invite_status: "invited",
    },
    { onConflict: "id" },
  )
  if (pErr) return { ok: false, error: "Could not add this person. Try again." }

  const link = await generateActionLink({
    email,
    type: created.alreadyExisted ? "recovery" : "invite",
    redirectPath: "/portal",
  }).catch(() => `${appBaseUrl()}/portal/login`)

  const send = await sendEmail({
    to: email,
    subject: "You've been added to a company account · SHWURX Auto Service Center",
    html: portalTeamInviteEmail({
      name: fullName,
      companyName: (customer?.company_name as string) || (customer?.full_name as string) || "your company",
      roleLabel: ROLE_LABEL[role],
      invitedBy: (inviter?.full_name as string) || "Your account owner",
      url: link,
    }),
    idempotencyKey: `portal-team-invite/${who.customerId}/${created.userId}`,
  })

  revalidatePath("/portal/team")
  return { ok: true, emailSent: send.sent }
}

async function activeOwnerCount(customerId: string, excludeUserId: string) {
  const { count } = await createServiceClient()
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .eq("customer_id", customerId)
    .eq("role", "customer")
    .eq("is_active", true)
    .or("portal_role.is.null,portal_role.eq.owner")
    .neq("id", excludeUserId)
  return count ?? 0
}

async function loadMember(customerId: string, userId: string) {
  if (!UUID.test(userId)) return null
  const { data } = await createServiceClient()
    .from("profiles")
    .select("id, role, customer_id, portal_role, is_active")
    .eq("id", userId)
    .maybeSingle()
  if (!data || data.role !== "customer" || data.customer_id !== customerId) return null
  return data
}

export async function updatePortalMember(userId: string, input: unknown): Promise<Result> {
  const auth = await requireOwner()
  if ("error" in auth) return { ok: false, error: auth.error! }
  const { who } = auth
  if (userId === who.userId) return { ok: false, error: "You can't change your own access." }
  const member = await loadMember(who.customerId, userId)
  if (!member) return { ok: false, error: "Team member not found." }

  const i = (input ?? {}) as Record<string, unknown>
  const patch: { portal_role?: PortalRole; is_active?: boolean } = {}
  if (i.role !== undefined) {
    if (!ROLES.includes(i.role as PortalRole)) return { ok: false, error: "Choose a role." }
    patch.portal_role = i.role as PortalRole
  }
  if (i.active !== undefined) patch.is_active = i.active === true
  if (!Object.keys(patch).length) return { ok: true }

  const wasActiveOwner = member.is_active !== false && (member.portal_role ?? "owner") === "owner"
  const staysActiveOwner = (patch.is_active ?? member.is_active !== false) && (patch.portal_role ?? member.portal_role ?? "owner") === "owner"
  if (wasActiveOwner && !staysActiveOwner && (await activeOwnerCount(who.customerId, userId)) === 0) {
    return { ok: false, error: "The account needs at least one active owner." }
  }

  const { error } = await createServiceClient().from("profiles").update(patch).eq("id", userId).eq("customer_id", who.customerId)
  if (error) return { ok: false, error: "Could not update this person." }
  revalidatePath("/portal/team")
  return { ok: true }
}

// ---------- Portal: branches ----------

export async function addCustomerBranch(input: unknown): Promise<Result> {
  const auth = await requireOwner()
  if ("error" in auth) return { ok: false, error: auth.error! }
  const { who } = auth
  const i = (input ?? {}) as Record<string, unknown>
  const name = text(i.name, 120)
  if (!name) return { ok: false, error: "Enter a branch name." }

  const svc = createServiceClient()
  const { count } = await svc.from("customer_branches").select("id", { count: "exact", head: true }).eq("customer_id", who.customerId)
  if ((count ?? 0) >= MAX_BRANCHES) return { ok: false, error: `You can add up to ${MAX_BRANCHES} branches.` }

  const { error } = await svc.from("customer_branches").insert({
    customer_id: who.customerId,
    name,
    address: text(i.address, 300),
    contact_name: text(i.contactName, 120),
    contact_phone: text(i.contactPhone, 40),
    created_by: who.userId,
  })
  if (error) return { ok: false, error: "Could not add the branch." }
  revalidatePath("/portal/team")
  return { ok: true }
}

export async function removeCustomerBranch(branchId: string): Promise<Result> {
  const auth = await requireOwner()
  if ("error" in auth) return { ok: false, error: auth.error! }
  if (!UUID.test(branchId)) return { ok: false, error: "Branch not found." }
  const { error } = await createServiceClient()
    .from("customer_branches")
    .delete()
    .eq("id", branchId)
    .eq("customer_id", auth.who.customerId)
  if (error) return { ok: false, error: "Could not remove the branch." }
  revalidatePath("/portal/team")
  return { ok: true }
}

// ---------- Portal: email code login ----------

const CODE_TTL_MS = 10 * 60_000
const CODE_WINDOW_MS = 15 * 60_000
const MAX_CODES_PER_WINDOW = 3
const MAX_ATTEMPTS = 5
const GENERIC_SENT = "If this email has a portal account, we've sent a 6-digit code. Check your inbox."

function hashCode(email: string, code: string): string | null {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!key) return null
  return createHmac("sha256", key).update(`portal-login:${email}:${code}`).digest("hex")
}

async function findPortalLogin(email: string) {
  const { data } = await createServiceClient()
    .from("profiles")
    .select("id, customer_id, is_active, role")
    .eq("email", email)
    .eq("role", "customer")
    .not("customer_id", "is", null)
    .limit(1)
    .maybeSingle()
  return data && data.is_active !== false ? data : null
}

export async function requestPortalLoginCode(rawEmail: string): Promise<{ ok: boolean; message: string }> {
  const email = typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : ""
  if (!EMAIL.test(email) || email.length > 254) return { ok: false, message: "Enter a valid email address." }

  const svc = createServiceClient()
  const since = new Date(Date.now() - CODE_WINDOW_MS).toISOString()
  const { count } = await svc.from("portal_login_codes").select("id", { count: "exact", head: true }).eq("email", email).gte("created_at", since)
  if ((count ?? 0) >= MAX_CODES_PER_WINDOW) {
    return { ok: false, message: "Too many codes requested. Wait 15 minutes and try again." }
  }

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0")
  const codeHash = hashCode(email, code)
  if (!codeHash) return { ok: false, message: "Code sign-in is not available right now. Use your password." }

  // Record every request (even for unknown emails) so the rate limit can't be used to find real accounts.
  const login = await findPortalLogin(email)
  await svc.from("portal_login_codes").insert({
    email,
    code_hash: login ? codeHash : "none",
    expires_at: new Date(Date.now() + CODE_TTL_MS).toISOString(),
    used_at: login ? null : new Date().toISOString(),
  })
  if (!login) return { ok: true, message: GENERIC_SENT }

  const send = await sendEmail({
    to: email,
    subject: `${code} is your SHWURX portal sign-in code`,
    html: portalLoginCodeEmail({ code, url: `${appBaseUrl()}/portal/login` }),
  })
  if (!send.sent) return { ok: false, message: "We couldn't send the email right now. Try again or use your password." }
  return { ok: true, message: GENERIC_SENT }
}

export async function verifyPortalLoginCode(rawEmail: string, rawCode: string): Promise<Result> {
  const email = typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : ""
  const code = typeof rawCode === "string" ? rawCode.replace(/\s/g, "") : ""
  const wrong: Result = { ok: false, error: "That code is wrong or has expired. Request a new one." }
  if (!EMAIL.test(email) || !/^\d{6}$/.test(code)) return wrong

  const svc = createServiceClient()
  const { data: row } = await svc
    .from("portal_login_codes")
    .select("id, code_hash, attempts")
    .eq("email", email)
    .is("used_at", null)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle()
  if (!row) return wrong

  const attempts = Number(row.attempts) + 1
  const { data: bumped } = await svc
    .from("portal_login_codes")
    .update({ attempts, used_at: attempts >= MAX_ATTEMPTS ? new Date().toISOString() : null })
    .eq("id", row.id)
    .eq("attempts", row.attempts)
    .is("used_at", null)
    .select("id")
  if (!bumped?.length) return wrong

  const expected = hashCode(email, code)
  const a = Buffer.from(expected ?? "", "hex")
  const b = Buffer.from(row.code_hash, "hex")
  if (!expected || a.length !== b.length || !timingSafeEqual(a, b)) return wrong

  const { data: claimed } = await svc
    .from("portal_login_codes")
    .update({ used_at: new Date().toISOString() })
    .eq("id", row.id)
    .is("used_at", null)
    .select("id")
  if (!claimed?.length) return wrong

  if (!(await findPortalLogin(email))) return wrong

  const { data: link, error: linkErr } = await svc.auth.admin.generateLink({ type: "magiclink", email })
  const tokenHash = link?.properties?.hashed_token
  if (linkErr || !tokenHash) return { ok: false, error: "Could not sign you in. Try again." }

  const supabase = await createClient()
  const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: "magiclink" })
  if (error) return { ok: false, error: "Could not sign you in. Try again." }
  return { ok: true }
}
