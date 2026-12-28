import "server-only"
import { Resend } from "resend"

const FROM_DOMAIN = process.env.RESEND_EMAIL_DOMAIN
const FROM = FROM_DOMAIN ? `SHWURX Auto Service Center <no-reply@${FROM_DOMAIN}>` : "SHWURX Auto Service Center <onboarding@resend.dev>"
const BRAND = "SHWURX Auto Service Center"

const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null

type SendResult = { sent: boolean; error?: string }

/**
 * Sends a transactional email through Resend.
 * Never throws — returns { sent } so callers can fall back to the copy/share link.
 * The Resend Node SDK returns { data, error } rather than throwing.
 */
export async function sendEmail(opts: {
  to: string
  subject: string
  html: string
  idempotencyKey?: string
  headers?: Record<string, string>
}): Promise<SendResult> {
  if (!resend) {
    return { sent: false, error: "email_not_configured" }
  }
  const { error } = await resend.emails.send(
    { from: FROM, to: [opts.to], subject: opts.subject, html: opts.html, ...(opts.headers ? { headers: opts.headers } : {}) },
    opts.idempotencyKey ? { idempotencyKey: opts.idempotencyKey } : undefined,
  )
  if (error) {
    console.log("[v0] Resend send failed:", error.message)
    return { sent: false, error: error.message }
  }
  return { sent: true }
}

const LINK_FOOTNOTE = "This link will expire for your security. If you didn't expect this email, you can ignore it."

export function shell(title: string, bodyHtml: string, cta: { label: string; url: string }, footnote: string | null = LINK_FOOTNOTE) {
  return `<!doctype html><html><body style="margin:0;background:#0f1115;font-family:Arial,Helvetica,sans-serif;color:#e5e7eb;padding:32px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
    <table role="presentation" width="480" cellpadding="0" cellspacing="0" style="background:#171a21;border:1px solid #262b36;border-radius:14px;overflow:hidden">
      <tr><td style="padding:28px 32px 8px">
        <div style="font-size:13px;letter-spacing:2px;text-transform:uppercase;color:#f59e0b;font-weight:700">${BRAND}</div>
        <h1 style="margin:12px 0 0;font-size:20px;color:#ffffff">${title}</h1>
      </td></tr>
      <tr><td style="padding:8px 32px 4px;font-size:14px;line-height:1.6;color:#c4c9d4">${bodyHtml}</td></tr>
      <tr><td style="padding:20px 32px 28px">
        <a href="${cta.url}" style="display:inline-block;background:#f59e0b;color:#111827;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:10px">${cta.label}</a>
        <p style="margin:18px 0 0;font-size:12px;color:#8b93a1">If the button doesn't work, copy and paste this link:<br/>
          <span style="color:#93c5fd;word-break:break-all">${cta.url}</span></p>
      </td></tr>
    </table>
    ${footnote ? `<p style="margin:16px 0 0;font-size:11px;color:#6b7280">${footnote}</p>` : ""}
  </td></tr></table></body></html>`
}

export function esc(v: string | null | undefined): string {
  return String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!)
}

export function portalTeamInviteEmail(opts: { name: string; companyName: string; roleLabel: string; invitedBy: string; url: string }) {
  return shell(
    "You've been added to a company account",
    `<p>Hi ${esc(opts.name) || "there"},</p>
     <p>${esc(opts.invitedBy)} added you to the <strong>${esc(opts.companyName)}</strong> account on the ${BRAND} customer portal as <strong>${esc(opts.roleLabel)}</strong>.</p>
     <p>Click below to open the portal. You can also sign in any time with a one-time code sent to this email.</p>`,
    { label: "Open the portal", url: opts.url },
  )
}

export function portalLoginCodeEmail(opts: { code: string; url: string }) {
  return shell(
    "Your sign-in code",
    `<p>Use this code to sign in to the ${BRAND} customer portal:</p>
     <p style="margin:16px 0;font-size:30px;font-weight:700;letter-spacing:8px;color:#ffffff">${esc(opts.code)}</p>
     <p>The code works once and expires in 10 minutes. Never share it with anyone, including our staff.</p>`,
    { label: "Go to sign in", url: opts.url },
    "If you didn't try to sign in, you can ignore this email.",
  )
}

export function staffInviteEmail(opts: { fullName: string; roleLabel: string; url: string }) {
  return shell(
    "Set up your workshop account",
    `<p>Hi ${opts.fullName || "there"},</p>
     <p>An administrator has created a <strong>${BRAND}</strong> account for you with the role of <strong>${opts.roleLabel}</strong>.</p>
     <p>Click below to set your password and sign in.</p>`,
    { label: "Set my password", url: opts.url },
  )
}

export function resetPasswordEmail(opts: { fullName: string; url: string }) {
  return shell(
    "Reset your password",
    `<p>Hi ${opts.fullName || "there"},</p>
     <p>We received a request to reset the password for your <strong>${BRAND}</strong> account.</p>
     <p>Click below to choose a new password. If you didn't request this, no action is needed.</p>`,
    { label: "Reset my password", url: opts.url },
  )
}

/**
 * Booking confirmation sent to the customer immediately after submitting the
 * public appointment form. For pickup / pickup+delivery bookings it echoes the
 * logistics they entered and tells them a driver will be arranged.
 */
export async function sendAppointmentConfirmationEmail(opts: {
  to: string
  name: string
  serviceInterest: string | null
  logisticsType: string
  logistics: Record<string, unknown> | null
}): Promise<SendResult> {
  const isPickup = opts.logisticsType === "pickup" || opts.logisticsType === "pickup_delivery"
  const isDelivery = opts.logisticsType === "pickup_delivery"
  const typeLabel = isDelivery ? "Pickup & Delivery" : isPickup ? "Pickup" : "Drop-off at garage"

  const pickup = (opts.logistics?.pickup ?? null) as Record<string, unknown> | null
  const delivery = (opts.logistics?.delivery ?? null) as Record<string, unknown> | null

  const row = (label: string, value: string) =>
    value
      ? `<tr><td style="padding:4px 0;color:#8b93a1;font-size:12px;text-transform:uppercase;letter-spacing:1px;width:120px">${label}</td>
          <td style="padding:4px 0;color:#ffffff;font-size:14px;font-weight:600">${esc(value)}</td></tr>`
      : ""

  const pickupBlock =
    isPickup && pickup
      ? `<p style="margin:16px 0 4px;font-size:13px;font-weight:700;color:#ffffff">Pickup details</p>
         <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 4px">
           ${row("Address", String(pickup.address ?? ""))}
           ${row("Area", String(pickup.area ?? ""))}
           ${row("Emirate", String(pickup.emirate ?? ""))}
           ${row("Preferred", [pickup.date, pickup.time].filter(Boolean).join(" "))}
         </table>`
      : ""

  const deliveryBlock =
    isDelivery && delivery
      ? `<p style="margin:16px 0 4px;font-size:13px;font-weight:700;color:#ffffff">Delivery details</p>
         <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 4px">
           ${row("Return to", delivery.sameAsPickup ? "Same as pickup address" : String(delivery.address ?? ""))}
           ${row("Preferred", [delivery.date, delivery.time].filter(Boolean).join(" "))}
         </table>`
      : ""

  const nextStep = isPickup
    ? "Our team will call you shortly to confirm the details and arrange a driver to collect your vehicle."
    : "Our team will call you shortly to confirm your appointment time."

  const body = `
    <p>Hi ${esc(opts.name) || "there"},</p>
    <p>Thanks for booking with <strong>${BRAND}</strong>. We've received your request and it's now with our team.</p>
    <table role="presentation" cellpadding="0" cellspacing="0" style="margin:14px 0 4px">
      ${row("Service type", typeLabel)}
      ${row("Service", opts.serviceInterest ?? "")}
    </table>
    ${pickupBlock}
    ${deliveryBlock}
    <p style="margin-top:14px">${nextStep}</p>`

  const domain = process.env.RESEND_EMAIL_DOMAIN
  const siteUrl = domain ? `https://${domain}` : "https://shwurxgarage.ae"
  return sendEmail({
    to: opts.to,
    subject: `We received your ${typeLabel} request — ${BRAND}`,
    html: shell("Your booking is confirmed", body, { label: "Visit our website", url: siteUrl }),
  })
}

/**
 * The complete written answer promised by the public AI service advisor.
 * The write-up is model output, so it is escaped and rendered as plain paragraphs.
 */
export function advisorAnswerEmail(opts: { name: string; vehicle: string | null; writeUp: string; bookUrl: string; lang: "en" | "ar" }) {
  const ar = opts.lang === "ar"
  const paragraphs = opts.writeUp
    .split(/\n{2,}/)
    .map((block) => {
      const lines = block.split("\n").map((l) => l.trim()).filter(Boolean)
      if (lines.length && lines.every((l) => l.startsWith("- "))) {
        return `<ul style="margin:0 0 12px;padding-inline-start:18px">${lines.map((l) => `<li style="margin:0 0 4px">${esc(l.slice(2))}</li>`).join("")}</ul>`
      }
      return `<p style="margin:0 0 12px">${lines.map(esc).join("<br/>")}</p>`
    })
    .join("")
  const body = `
    <div dir="${ar ? "rtl" : "ltr"}">
    <p>${ar ? "مرحباً" : "Hi"} ${esc(opts.name) || (ar ? "" : "there")},</p>
    <p>${ar ? "إليك الإجابة الكاملة من مستشار الخدمة الذكي" : "Here is the complete answer from our AI service advisor"}${opts.vehicle ? ` ${ar ? "بخصوص" : "about your"} <strong>${esc(opts.vehicle)}</strong>` : ""}. ${ar ? "سيتواصل معك أحد مستشاري الخدمة لدينا قريباً." : "One of our service advisors will follow up with you shortly."}</p>
    <div style="margin:16px 0;padding:16px 18px;background:#0f1115;border:1px solid #262b36;border-radius:10px;color:#e5e7eb">${paragraphs}</div>
    <p style="font-size:12px;color:#8b93a1">${ar ? "هذه إرشادات أولية مبنية على وصفك. يتم تأكيد التشخيص والتكلفة بعد فحص السيارة في الورشة." : "This is initial guidance based on your description. Diagnosis and cost are confirmed after the car is inspected at the workshop."}</p>
    </div>`
  return shell(ar ? "إجابتك الكاملة" : "Your complete answer", body, { label: ar ? "احجز موعداً" : "Book an appointment", url: opts.bookUrl }, null)
}

export function customerWelcomeEmail(opts: { name: string; url: string }) {
  return shell(
    "Track your vehicle online",
    `<p>Hi ${opts.name || "there"},</p>
     <p><strong>${BRAND}</strong> has set up a customer account for you. You can track your vehicle's repair progress and view invoices online.</p>
     <p>Click below to set your password and access your portal.</p>`,
    { label: "Activate my account", url: opts.url },
  )
}

/**
 * Invoice email sent to the customer — opens the secure invoice page where they
 * can review the bill and pay securely by card.
 */
export function invoiceLinkEmail(opts: {
  name: string
  vehicle: string
  invoiceNumber: string
  total: string
  balance: string
  url: string
}) {
  const body = `
    <p>Hi ${esc(opts.name) || "there"},</p>
    <p>Your invoice from <strong>${BRAND}</strong> for the <strong>${esc(opts.vehicle)}</strong> is ready.</p>
    <table role="presentation" cellpadding="0" cellspacing="0" style="margin:14px 0 4px">
      <tr><td style="padding:4px 0;color:#8b93a1;font-size:12px;text-transform:uppercase;letter-spacing:1px;width:130px">Invoice</td>
        <td style="padding:4px 0;color:#ffffff;font-size:14px;font-weight:600">${esc(opts.invoiceNumber)}</td></tr>
      <tr><td style="padding:4px 0;color:#8b93a1;font-size:12px;text-transform:uppercase;letter-spacing:1px">Total</td>
        <td style="padding:4px 0;color:#ffffff;font-size:14px;font-weight:600">${esc(opts.total)}</td></tr>
      <tr><td style="padding:4px 0;color:#8b93a1;font-size:12px;text-transform:uppercase;letter-spacing:1px">Amount due</td>
        <td style="padding:4px 0;color:#ffffff;font-size:14px;font-weight:600">${esc(opts.balance)}</td></tr>
    </table>
    <p style="margin-top:14px">Review your full invoice and choose how to pay (online or bank transfer) using the button below.</p>`
  return shell("Your invoice is ready", body, { label: "View & pay invoice", url: opts.url })
}

/**
 * Approval request email — the customer opens the secure link to review each
 * recommended item and Approve/Reject before signing. Used for both the initial
 * quotation and mid-repair additional-work requests.
 */
export function approvalRequestEmail(opts: {
  name: string
  vehicle: string
  jobNumber: string
  itemCount: number
  total: string
  url: string
  isAdditional: boolean
}) {
  const title = opts.isAdditional ? "Additional work needs your approval" : "Your repair quotation is ready"
  const intro = opts.isAdditional
    ? `While working on your <strong>${esc(opts.vehicle)}</strong>, our technicians found additional items that need your go-ahead before we continue.`
    : `Your quotation for the <strong>${esc(opts.vehicle)}</strong> is ready for review.`
  const body = `
    <p>Hi ${esc(opts.name) || "there"},</p>
    <p>${intro}</p>
    <table role="presentation" cellpadding="0" cellspacing="0" style="margin:14px 0 4px">
      <tr><td style="padding:4px 0;color:#8b93a1;font-size:12px;text-transform:uppercase;letter-spacing:1px;width:130px">Job Card</td>
        <td style="padding:4px 0;color:#ffffff;font-size:14px;font-weight:600">${esc(opts.jobNumber)}</td></tr>
      <tr><td style="padding:4px 0;color:#8b93a1;font-size:12px;text-transform:uppercase;letter-spacing:1px">Items</td>
        <td style="padding:4px 0;color:#ffffff;font-size:14px;font-weight:600">${opts.itemCount}</td></tr>
      <tr><td style="padding:4px 0;color:#8b93a1;font-size:12px;text-transform:uppercase;letter-spacing:1px">Estimated total</td>
        <td style="padding:4px 0;color:#ffffff;font-size:14px;font-weight:600">${esc(opts.total)}</td></tr>
    </table>
    <p style="margin-top:14px">You can approve or decline each item individually, then sign to confirm. We only proceed with what you approve.</p>`
  return shell(title, body, { label: opts.isAdditional ? "Review additional work" : "Review & approve", url: opts.url })
}

/**
 * Vehicle check-in email sent when a customer's job card is created. Contains
 * the vehicle/plate/job details plus the secure set-password, portal and
 * tracking links. Never contains a plain-text password.
 */
export function customerCheckInEmail(opts: {
  name: string
  vehicle: string
  plate?: string | null
  jobNumber: string
  portalUrl: string
  trackingUrl: string
  setPasswordUrl: string
  showSetPassword: boolean
}) {
  const row = (label: string, value: string) =>
    `<tr><td style="padding:4px 0;color:#8b93a1;font-size:12px;text-transform:uppercase;letter-spacing:1px;width:120px">${label}</td>
      <td style="padding:4px 0;color:#ffffff;font-size:14px;font-weight:600">${esc(value)}</td></tr>`
  const linkRow = (label: string, url: string) =>
    `<p style="margin:10px 0 0;font-size:13px"><span style="color:#8b93a1">${label}:</span><br/>
      <a href="${url}" style="color:#93c5fd;word-break:break-all">${url}</a></p>`
  const body = `
    <p>Hi ${esc(opts.name) || "there"},</p>
    <p>Your vehicle has been checked in at <strong>${BRAND}</strong>. You can follow every step of the work online with the button below — this tracking link stays active for as long as your vehicle is with us.</p>
    <table role="presentation" cellpadding="0" cellspacing="0" style="margin:14px 0 4px">
      ${row("Vehicle", opts.vehicle || "Your vehicle")}
      ${opts.plate ? row("Plate", opts.plate) : ""}
      ${row("Job Card", opts.jobNumber)}
    </table>
    ${linkRow("Track your vehicle (always available)", opts.trackingUrl)}
    ${linkRow("Customer portal", opts.portalUrl)}
    ${
      opts.showSetPassword
        ? `<p style="margin:14px 0 0;font-size:13px;color:#8b93a1">Optional: <a href="${opts.setPasswordUrl}" style="color:#93c5fd">set a password</a> to sign in to your customer portal. You do not need this to track your vehicle.</p>`
        : ""
    }`
  // The primary button is ALWAYS the durable tracking link — never the
  // short-lived set-password link, which previously caused customers to think
  // "the tracking link expired" within hours.
  return shell("Your vehicle has been checked in", body, { label: "Track my vehicle", url: opts.trackingUrl })
}
