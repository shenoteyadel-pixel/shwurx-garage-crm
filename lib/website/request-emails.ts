import "server-only"
import { esc, sendEmail, shell } from "@/lib/email"
import { STAGE_LABELS, type PublicStage } from "@/lib/website/parts-request"

const SITE = (process.env.NEXT_PUBLIC_SITE_URL || "https://swurxauto.com").replace(/\/+$/, "")

export function statusUrl(lang: "en" | "ar", code: string) {
  return `${SITE}${lang === "ar" ? "/ar" : ""}/request-status?code=${encodeURIComponent(code)}`
}

/**
 * Customer email for a received request or a stage change. Best-effort: it
 * never throws, and the idempotency key stops a retry from sending twice.
 */
export async function sendRequestStageEmail(opts: {
  to: string
  name: string
  code: string
  stage: PublicStage
  lang: "en" | "ar"
  kind: "parts_request" | "website_enquiry"
  leadId: string
}) {
  const ar = opts.lang === "ar"
  const label = STAGE_LABELS[opts.stage]
  const what = opts.kind === "parts_request" ? (ar ? "طلب قطعة الغيار" : "spare parts request") : ar ? "طلب عرض السعر" : "quotation request"
  const title = ar ? `${what}: ${label.ar}` : `Your ${what}: ${label.en}`
  const body = `<div dir="${ar ? "rtl" : "ltr"}">
    <p>${ar ? "مرحباً" : "Hi"} ${esc(opts.name)},</p>
    <p>${esc(ar ? label.bodyAr : label.bodyEn)}</p>
    <p>${ar ? "رقم المتابعة" : "Tracking code"}: <strong style="color:#ffffff;letter-spacing:1px">${esc(opts.code)}</strong></p>
  </div>`
  const html = shell(esc(title), body, { label: ar ? "تتبع الطلب" : "Track request", url: statusUrl(opts.lang, opts.code) }, null)
  try {
    return await sendEmail({ to: opts.to, subject: title, html, idempotencyKey: `lead-stage/${opts.leadId}/${opts.stage}` })
  } catch {
    return { sent: false, error: "send_failed" }
  }
}
