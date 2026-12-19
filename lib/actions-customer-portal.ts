"use server"

import { randomBytes } from "crypto"
import { createServiceClient } from "@/lib/supabase/server"
import { requirePermission, logAction, getSessionContext, ctxCan } from "@/lib/rbac/context"
import {
  generateActionLink,
  createManagedAuthUser,
  deleteAuthUser,
  getAuthUserState,
  appBaseUrl,
} from "@/lib/account-links"
import { sendEmail, customerWelcomeEmail, customerCheckInEmail } from "@/lib/email"
import type { CredentialLinkResult } from "@/lib/actions-users"
import { revalidatePath } from "next/cache"

export type CustomerAccessResult = {
  portalStatus: "created" | "existing" | "failed"
  emailStatus: "sent" | "failed" | "skipped"
  emailError?: string
  passwordStatus: "pending" | "completed"
  setPasswordLink: string | null
  hasEmail: boolean
}

/**
 * Staff and customers share one auth user per email. If a customer record uses
 * a staff member's email, provisioning a portal login must NOT overwrite that
 * staff profile with role=customer (it would lock them out of the CRM).
 */
async function isStaffAccount(userId: string, alreadyExisted: boolean): Promise<boolean> {
  // A login we just created is never staff, even if the signup trigger gave it a default role.
  if (!alreadyExisted) return false
  const svc = createServiceClient()
  const { data } = await svc.from("profiles").select("role").eq("id", userId).maybeSingle()
  return !!data?.role && data.role !== "customer"
}

/** The email the linked auth account actually signs in with (never the editable customers.email). */
async function loginEmailFor(userId: string): Promise<string | null> {
  const svc = createServiceClient()
  const { data } = await svc.auth.admin.getUserById(userId)
  return data?.user?.email?.trim().toLowerCase() ?? null
}

/**
 * Idempotently ensure a customer has a portal login when their job card is
 * created, then email them the rich check-in message (vehicle, plate, job,
 * portal, tracking, set-password). Returns an honest status object so the UI
 * can show Created/Existing/Failed and Sent/Failed without ever faking success.
 * Never throws — job creation must not be blocked by portal/email issues.
 */
export async function ensureCustomerPortalForJob(input: {
  customerId: string
  jobId: string
  jobNumber: string
  vehicleLabel: string
  plate: string | null
  trackingUrl: string
  portalUrl: string
  forceResend?: boolean
}): Promise<CustomerAccessResult> {
  const fail = (extra?: Partial<CustomerAccessResult>): CustomerAccessResult => ({
    portalStatus: "failed",
    emailStatus: "skipped",
    passwordStatus: "pending",
    setPasswordLink: null,
    hasEmail: false,
    ...extra,
  })
  const ctx = await getSessionContext()
  if (!ctx?.isStaff || !(ctxCan(ctx, "jobs.create") || ctxCan(ctx, "customers.edit"))) return fail()
  const canShareLink = ctxCan(ctx, "customers.edit")
  try {
    const svc = createServiceClient()
    const { data: customer } = await svc
      .from("customers")
      .select("id, full_name, email, mobile")
      .eq("id", input.customerId)
      .maybeSingle()
    if (!customer) return fail()
    if (!customer.email) return fail({ hasEmail: false })

    let email = customer.email.trim().toLowerCase()

    // Reuse an existing linked portal account, else create one.
    const { data: existingProfile } = await svc
      .from("profiles")
      .select("id")
      .eq("customer_id", input.customerId)
      .or("portal_role.is.null,portal_role.eq.owner")
      .limit(1)
      .maybeSingle()

    let userId = existingProfile?.id ?? null
    let portalStatus: CustomerAccessResult["portalStatus"] = existingProfile ? "existing" : "created"

    if (userId) {
      if (await isStaffAccount(userId, true)) return fail({ hasEmail: true })
      const loginEmail = await loginEmailFor(userId)
      if (!loginEmail) return fail({ hasEmail: true })
      email = loginEmail
    }

    if (!userId) {
      try {
        const created = await createManagedAuthUser({
          email,
          metadata: { full_name: customer.full_name, must_set_password: true, is_customer: true, role: "customer" },
        })
        userId = created.userId
        if (await isStaffAccount(userId, created.alreadyExisted)) return fail({ hasEmail: true })
        const { error: pErr } = await svc.from("profiles").upsert(
          {
            id: userId,
            email,
            full_name: customer.full_name || email,
            phone: customer.mobile || null,
            role: "customer",
            is_active: true,
            customer_id: input.customerId,
            portal_role: "owner",
            must_set_password: true,
            invited_at: new Date().toISOString(),
            invite_status: "invited",
          },
          { onConflict: "id" },
        )
        if (pErr) {
          if (!created.alreadyExisted) await deleteAuthUser(userId).catch(() => {})
          return fail({ hasEmail: true })
        }
      } catch {
        return fail({ hasEmail: true })
      }
    }

    // Determine whether the customer has already set a password.
    const authState = userId ? await getAuthUserState(userId).catch(() => null) : null
    const passwordStatus: CustomerAccessResult["passwordStatus"] = authState?.hasPassword ? "completed" : "pending"

    // Only generate a set-password link when they still need one.
    let setPasswordLink: string | null = null
    if (passwordStatus === "pending") {
      setPasswordLink = await generateActionLink({
        email,
        type: portalStatus === "created" ? "invite" : "recovery",
        redirectPath: "/auth/set-password",
      }).catch(() => null)
    }

    const send = await sendEmail({
      to: email,
      subject: "Your vehicle has been checked in · SHWURX Auto Service Center",
      html: customerCheckInEmail({
        name: customer.full_name ?? "",
        vehicle: input.vehicleLabel,
        plate: input.plate,
        jobNumber: input.jobNumber,
        portalUrl: input.portalUrl,
        trackingUrl: input.trackingUrl,
        setPasswordUrl: setPasswordLink ?? input.portalUrl,
        showSetPassword: !!setPasswordLink,
      }),
      idempotencyKey: input.forceResend ? `job-checkin/${input.jobId}/${Date.now()}` : `job-checkin/${input.jobId}`,
    })

    // Persist email status on the customer's profile for later display.
    if (userId) {
      await svc
        .from("profiles")
        .update({
          invite_status: send.sent ? "invited" : "email_failed",
          invite_sent_at: new Date().toISOString(),
          invite_error: send.error ?? null,
        })
        .eq("id", userId)
    }

    return {
      portalStatus,
      emailStatus: send.sent ? "sent" : "failed",
      emailError: send.error,
      passwordStatus,
      setPasswordLink: canShareLink ? setPasswordLink : null,
      hasEmail: true,
    }
  } catch (e) {
    console.log("[v0] ensureCustomerPortalForJob failed:", (e as Error).message)
    return fail()
  }
}

/**
 * Provision (or re-invite) a real customer login account for a customer record.
 * - Creates a confirmed auth user with role=customer, linked to the customer via profiles.customer_id
 * - No plain-text password: the customer sets their own via the welcome link
 * - Emails the welcome link automatically and returns it for manual copy / WhatsApp / email share
 * The tokenized magic-link portal remains available as a fallback.
 */
export async function inviteCustomerToPortal(customerId: string): Promise<CredentialLinkResult> {
  const ctx = await requirePermission("customers.edit")
  const svc = createServiceClient()

  const { data: customer, error } = await svc
    .from("customers")
    .select("id, full_name, email, mobile, whatsapp")
    .eq("id", customerId)
    .maybeSingle()
  if (error || !customer) throw new Error("Customer not found.")
  if (!customer.email) throw new Error("Add an email to this customer before inviting them to the portal.")

  let email = customer.email.trim().toLowerCase()

  // Reuse an existing profile already linked to this customer, else create the account.
  const { data: existingProfile } = await svc
    .from("profiles")
    .select("id, customer_id")
    .eq("customer_id", customerId)
    .or("portal_role.is.null,portal_role.eq.owner")
    .limit(1)
    .maybeSingle()

  let userId = existingProfile?.id ?? null
  let alreadyExisted = !!userId

  if (userId) {
    if (await isStaffAccount(userId, true)) {
      throw new Error("This customer is linked to a staff account. Contact the Owner.")
    }
    const loginEmail = await loginEmailFor(userId)
    if (!loginEmail) throw new Error("Could not load the customer's portal login.")
    email = loginEmail
  }

  if (!userId) {
    const created = await createManagedAuthUser({
      email,
      metadata: { full_name: customer.full_name, must_set_password: true, is_customer: true, role: "customer" },
    })
    userId = created.userId
    alreadyExisted = created.alreadyExisted
    if (await isStaffAccount(userId, alreadyExisted)) {
      throw new Error("This email belongs to a staff account. Use a different email for the customer portal.")
    }

    const { error: pErr } = await svc.from("profiles").upsert(
      {
        id: userId,
        email,
        full_name: customer.full_name || email,
        phone: customer.mobile || null,
        role: "customer",
        is_active: true,
        customer_id: customerId,
        portal_role: "owner",
        must_set_password: true,
        invited_at: new Date().toISOString(),
        invited_by: ctx.userId,
      },
      { onConflict: "id" },
    )
    if (pErr) {
      if (!alreadyExisted) await deleteAuthUser(userId).catch(() => {})
      throw new Error(pErr.message)
    }
  }

  const link = await generateActionLink({
    email,
    type: alreadyExisted ? "recovery" : "invite",
    redirectPath: "/portal",
  })

  const send = await sendEmail({
    to: email,
    subject: "Track your vehicle with SHWURX Auto Service Center",
    html: customerWelcomeEmail({ name: customer.full_name ?? "", url: link }),
    idempotencyKey: `customer-invite/${userId}`,
  })

  await logAction(ctx, "customer.portal_invite", "customer", customerId, { email, emailSent: send.sent })
  revalidatePath(`/customers/${customerId}`)
  return { ok: true, userId: userId!, email, link, emailSent: send.sent, emailError: send.error }
}

export type JobAccessInfo = {
  hasCustomer: boolean
  customerId: string | null
  email: string | null
  mobile: string | null
  whatsapp: string | null
  altMobile: string | null
  address: string | null
  customerName: string
  vehicleLabel: string
  portalStatus: "created" | "none"
  passwordStatus: "pending" | "completed"
  emailStatus: "sent" | "failed" | "unknown"
  trackingUrl: string | null
  portalUrl: string
  // Tracking-link open auditing (from the live token row).
  trackingViews: number
  trackingFirstOpenedAt: string | null
  trackingLastOpenedAt: string | null
}

/**
 * Read the live customer-access state for a job and ensure a tracking link
 * exists, for the Job Card "Customer access" panel. Creates a token if none is
 * live so staff always have a link to share. Never throws.
 */
export async function getJobCustomerAccess(jobId: string): Promise<JobAccessInfo> {
  const base = appBaseUrl()
  const empty: JobAccessInfo = {
    hasCustomer: false,
    customerId: null,
    email: null,
    mobile: null,
    whatsapp: null,
    altMobile: null,
    address: null,
    customerName: "",
    vehicleLabel: "Vehicle",
    portalStatus: "none",
    passwordStatus: "pending",
    emailStatus: "unknown",
    trackingUrl: null,
    portalUrl: `${base}/portal`,
    trackingViews: 0,
    trackingFirstOpenedAt: null,
    trackingLastOpenedAt: null,
  }
  try {
    await requirePermission("customers.view")
    const svc = createServiceClient()
    const { data: job } = await svc
      .from("jobs")
      .select("id, customer_id, vehicle_make, vehicle_model, vehicle_year, created_by")
      .eq("id", jobId)
      .maybeSingle()
    if (!job?.customer_id) return empty

    const { data: customer } = await svc
      .from("customers")
      .select("full_name, email, mobile, whatsapp, alt_mobile, address")
      .eq("id", job.customer_id)
      .maybeSingle()

    const { data: profile } = await svc
      .from("profiles")
      .select("id, invite_status")
      .eq("customer_id", job.customer_id)
      .or("portal_role.is.null,portal_role.eq.owner")
      .limit(1)
      .maybeSingle()

    let passwordStatus: JobAccessInfo["passwordStatus"] = "pending"
    if (profile?.id) {
      const st = await getAuthUserState(profile.id).catch(() => null)
      if (st?.hasPassword) passwordStatus = "completed"
    }

    // Ensure a live tracking token so staff always have a link to share.
    let trackingUrl: string | null = null
    const { data: live } = await svc
      .from("customer_portal_tokens")
      .select("token, expires_at, revoked, open_count, first_opened_at, last_opened_at")
      .eq("customer_id", job.customer_id)
      .eq("revoked", false)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle()
    const liveValid = !!live && !live.revoked && new Date(live.expires_at).getTime() > Date.now()
    let token = liveValid ? live!.token : null
    if (!token) {
      token = randomBytes(24).toString("base64url")
      const { error } = await svc.from("customer_portal_tokens").insert({
        customer_id: job.customer_id,
        token,
        expires_at: new Date(Date.now() + 90 * 86400_000).toISOString(),
        created_by: job.created_by ?? null,
      })
      if (error) token = null
    }
    if (token) trackingUrl = `${base}/track/${token}`

    return {
      hasCustomer: true,
      customerId: job.customer_id,
      email: customer?.email ?? null,
      mobile: customer?.mobile ?? null,
      whatsapp: customer?.whatsapp ?? null,
      altMobile: customer?.alt_mobile ?? null,
      address: customer?.address ?? null,
      customerName: customer?.full_name ?? "",
      vehicleLabel:
        [job.vehicle_year, job.vehicle_make, job.vehicle_model].filter(Boolean).join(" ") || "Vehicle",
      portalStatus: profile?.id ? "created" : "none",
      passwordStatus,
      emailStatus:
        profile?.invite_status === "invited"
          ? "sent"
          : profile?.invite_status === "email_failed"
            ? "failed"
            : "unknown",
      trackingUrl,
      portalUrl: `${base}/portal`,
      trackingViews: liveValid ? Number(live!.open_count ?? 0) : 0,
      trackingFirstOpenedAt: liveValid ? (live!.first_opened_at ?? null) : null,
      trackingLastOpenedAt: liveValid ? (live!.last_opened_at ?? null) : null,
    }
  } catch (e) {
    console.log("[v0] getJobCustomerAccess failed:", (e as Error).message)
    return empty
  }
}

/**
 * Re-send the check-in email for an existing job (used by the success popup and
 * the Job Card customer-access panel). Rebuilds the customer-facing context from
 * the job + a live tracking token and forces a fresh send (bypasses idempotency).
 */
export async function resendCheckInForJob(jobId: string): Promise<CustomerAccessResult> {
  await requirePermission("jobs.create")
  const svc = createServiceClient()
  const { data: job } = await svc
    .from("jobs")
    .select(
      "id, job_number, customer_id, vehicle_make, vehicle_model, vehicle_year, plate_emirate, plate_code, plate_number",
    )
    .eq("id", jobId)
    .maybeSingle()
  if (!job?.customer_id) {
    return {
      portalStatus: "failed",
      emailStatus: "skipped",
      passwordStatus: "pending",
      setPasswordLink: null,
      hasEmail: false,
    }
  }

  const base = appBaseUrl()
  const { data: live } = await svc
    .from("customer_portal_tokens")
    .select("token, expires_at, revoked")
    .eq("customer_id", job.customer_id)
    .eq("revoked", false)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle()
  const trackingUrl =
    live && !live.revoked && new Date(live.expires_at).getTime() > Date.now()
      ? `${base}/track/${live.token}`
      : `${base}/portal`

  const vehicleLabel =
    [job.vehicle_year, job.vehicle_make, job.vehicle_model].filter(Boolean).join(" ") || "Vehicle"
  const plate = [job.plate_emirate, job.plate_code, job.plate_number].filter(Boolean).join(" ") || null

  return ensureCustomerPortalForJob({
    customerId: job.customer_id,
    jobId: job.id,
    jobNumber: job.job_number ?? "",
    vehicleLabel,
    plate,
    trackingUrl,
    portalUrl: `${base}/portal`,
    forceResend: true,
  })
}

/**
 * Revoke a job customer's existing tracking links and mint a fresh one. Use
 * when a link may have been shared with the wrong person. Returns the new
 * absolute tracking URL, or null when the job has no linked customer.
 */
export async function regenerateJobTrackingLink(jobId: string): Promise<{ trackingUrl: string | null }> {
  const ctx = await requirePermission("customers.edit")
  const svc = createServiceClient()
  const { data: job } = await svc.from("jobs").select("customer_id").eq("id", jobId).maybeSingle()
  if (!job?.customer_id) return { trackingUrl: null }

  // Revoke every currently-active link for this customer.
  await svc
    .from("customer_portal_tokens")
    .update({ revoked: true })
    .eq("customer_id", job.customer_id)
    .eq("revoked", false)

  const token = randomBytes(24).toString("base64url")
  const { error } = await svc.from("customer_portal_tokens").insert({
    customer_id: job.customer_id,
    token,
    // Placeholder deadline; ignored while a job is open, re-stamped on delivery.
    expires_at: new Date(Date.now() + 90 * 86400_000).toISOString(),
    expiry_mode: "while_open",
    created_by: ctx.userId,
  })
  if (error) throw new Error(error.message)

  await logAction(ctx, "portal.regenerate_tracking", "job", jobId)
  revalidatePath(`/jobs/${jobId}`)
  return { trackingUrl: `${appBaseUrl()}/track/${token}` }
}

export type JobCustomerDetailsInput = {
  fullName: string
  mobile: string
  whatsapp: string
  altMobile: string
  email: string
  address: string
}

export type JobCustomerDetailsResult = {
  ok: boolean
  error?: string
  loginEmailUpdated?: boolean
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function clean(v: string, max: number): string | null {
  const t = (v ?? "").trim().slice(0, max)
  return t || null
}

/**
 * Edit the customer's contact details from the Job Card (owner / service advisor).
 * Fills in missing details, syncs name/mobile onto the customer's job cards and,
 * when the customer already has a portal login, moves that login to the new email
 * so their access keeps working.
 */
export async function updateJobCustomerDetails(
  jobId: string,
  input: JobCustomerDetailsInput,
): Promise<JobCustomerDetailsResult> {
  const ctx = await requirePermission("customers.edit")
  const svc = createServiceClient()

  const fullName = clean(input.fullName, 120)
  const mobile = clean(input.mobile, 32)
  const email = clean(input.email, 254)?.toLowerCase() ?? null
  if (!fullName) return { ok: false, error: "Customer name is required." }
  if (!mobile) return { ok: false, error: "Mobile number is required." }
  if (mobile.replace(/[^\d]/g, "").length < 7) return { ok: false, error: "Mobile number looks too short." }
  if (email && !EMAIL_RE.test(email)) return { ok: false, error: "Enter a valid email address." }

  const { data: job } = await svc.from("jobs").select("customer_id").eq("id", jobId).maybeSingle()
  if (!job?.customer_id) return { ok: false, error: "This job card has no linked customer." }
  const customerId = job.customer_id as string

  const { data: before } = await svc.from("customers").select("email").eq("id", customerId).maybeSingle()

  const now = new Date().toISOString()
  const { error } = await svc
    .from("customers")
    .update({
      full_name: fullName,
      mobile,
      whatsapp: clean(input.whatsapp, 32),
      alt_mobile: clean(input.altMobile, 32),
      email,
      address: clean(input.address, 500),
      updated_at: now,
    })
    .eq("id", customerId)
  if (error) return { ok: false, error: "Could not save customer details." }

  await svc
    .from("jobs")
    .update({ customer_name: fullName, customer_mobile: mobile, updated_at: now })
    .eq("customer_id", customerId)

  let loginEmailUpdated = false
  const emailChanged = (before?.email ?? "").trim().toLowerCase() !== (email ?? "")
  if (emailChanged && email) {
    const { data: profile } = await svc
      .from("profiles")
      .select("id")
      .eq("customer_id", customerId)
      .or("portal_role.is.null,portal_role.eq.owner")
      .limit(1)
      .maybeSingle()
    if (profile?.id) {
      if (await isStaffAccount(profile.id, true)) {
        return { ok: false, error: "Details saved, but this login belongs to a staff account and was not changed." }
      }
      const oldLoginEmail = await loginEmailFor(profile.id)
      const { error: authErr } = await svc.auth.admin.updateUserById(profile.id, { email })
      if (!authErr && oldLoginEmail && oldLoginEmail !== email) {
        await sendEmail({
          to: oldLoginEmail,
          subject: "Your SHWURX portal login email was changed",
          html: `<p>The email used to sign in to your SHWURX customer portal was changed by our staff. If you did not ask for this, please contact the service center right away.</p>`,
          idempotencyKey: `portal-email-change/${profile.id}/${email}`,
        }).catch(() => {})
      }
      if (authErr) {
        return {
          ok: false,
          error: "Details saved, but the portal login email could not be changed (it may already be in use).",
        }
      }
      loginEmailUpdated = true
    }
  }

  await logAction(ctx, "customer.update", "customer", customerId, {
    source: "job_card",
    jobId,
    emailChanged,
    loginEmailUpdated,
  })
  revalidatePath(`/jobs/${jobId}`)
  revalidatePath(`/customers/${customerId}`)
  revalidatePath("/customers")
  revalidatePath("/jobs")
  return { ok: true, loginEmailUpdated }
}
