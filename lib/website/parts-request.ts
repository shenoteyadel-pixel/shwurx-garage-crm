import { randomInt } from "node:crypto"
import type { LeadStatus } from "@/lib/lead-status"

export const PART_QUALITIES = ["genuine", "oe", "aftermarket", "used", "any"] as const
export type PartQuality = (typeof PART_QUALITIES)[number]

export const MAX_PHOTOS = 5
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024
/** Whole multipart body: all photos plus a small allowance for text fields. */
export const MAX_PARTS_REQUEST_BYTES = MAX_PHOTOS * MAX_PHOTO_BYTES + 64 * 1024

export type PhotoType = { mime: "image/jpeg" | "image/png" | "image/webp"; ext: "jpg" | "png" | "webp" }

/**
 * Identifies an image by its leading bytes. The browser-declared type and the
 * file name are never trusted, so a renamed script or SVG is rejected.
 */
export function sniffImage(bytes: Uint8Array): PhotoType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) {
    return { mime: "image/png", ext: "png" }
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return { mime: "image/webp", ext: "webp" }
  }
  return null
}

/**
 * Chassis numbers: standard VINs are 17 characters without I, O or Q, but UAE
 * imports and older cars carry shorter frame numbers, so 6–20 alphanumerics are
 * accepted. A 17-character value must follow the ISO 3779 alphabet.
 */
export function validateVin(raw: unknown): { ok: true; value: string | null } | { ok: false; error: "invalid" } {
  if (raw === undefined || raw === null || raw === "") return { ok: true, value: null }
  if (typeof raw !== "string" || raw.length > 40) return { ok: false, error: "invalid" }
  const v = raw.toUpperCase().replace(/[\s-]/g, "")
  if (!v) return { ok: true, value: null }
  if (!/^[A-Z0-9]{6,20}$/.test(v)) return { ok: false, error: "invalid" }
  if (v.length === 17 && /[IOQ]/.test(v)) return { ok: false, error: "invalid" }
  return { ok: true, value: v }
}

/** OEM part numbers: letters, digits, spaces, dots, dashes and slashes. */
export function validatePartNumber(raw: unknown): { ok: true; value: string | null } | { ok: false; error: "invalid" } {
  if (raw === undefined || raw === null || raw === "") return { ok: true, value: null }
  if (typeof raw !== "string" || raw.length > 60) return { ok: false, error: "invalid" }
  const v = raw.trim().toUpperCase().replace(/\s+/g, " ")
  if (!v) return { ok: true, value: null }
  if (!/^[A-Z0-9][A-Z0-9 ./-]{1,39}$/.test(v)) return { ok: false, error: "invalid" }
  return { ok: true, value: v }
}

export function validateEmail(raw: unknown): { ok: true; value: string | null } | { ok: false; error: "invalid" } {
  if (raw === undefined || raw === null || raw === "") return { ok: true, value: null }
  if (typeof raw !== "string" || raw.length > 160) return { ok: false, error: "invalid" }
  const v = raw.trim().toLowerCase()
  if (!v) return { ok: true, value: null }
  if (!/^[^\s@<>"']+@[^\s@<>"']+\.[a-z]{2,}$/.test(v)) return { ok: false, error: "invalid" }
  return { ok: true, value: v }
}

export function parseQuality(raw: unknown): PartQuality {
  return typeof raw === "string" && (PART_QUALITIES as readonly string[]).includes(raw) ? (raw as PartQuality) : "any"
}

/** Unambiguous alphabet: no 0/O, 1/I/L, so codes read cleanly over the phone. */
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
export const MAX_PART_ITEMS = 10
export const MAX_PART_QTY = 99

export type PartItem = { description: string; partNumber: string | null; quantity: number; quality: PartQuality }

/**
 * Parses the JSON list of requested parts. Rows with neither a description nor
 * a part number are ignored; any other malformed row rejects the whole list.
 */
export function parsePartItems(raw: unknown): { ok: true; items: PartItem[] } | { ok: false; error: "invalid" | "too_many" } {
  if (raw === undefined || raw === null || raw === "") return { ok: true, items: [] }
  if (typeof raw !== "string" || raw.length > 20000) return { ok: false, error: "invalid" }
  let list: unknown
  try {
    list = JSON.parse(raw)
  } catch {
    return { ok: false, error: "invalid" }
  }
  if (!Array.isArray(list)) return { ok: false, error: "invalid" }
  if (list.length > MAX_PART_ITEMS) return { ok: false, error: "too_many" }
  const items: PartItem[] = []
  for (const row of list) {
    if (!row || typeof row !== "object") return { ok: false, error: "invalid" }
    const r = row as Record<string, unknown>
    if (r.description !== undefined && typeof r.description !== "string") return { ok: false, error: "invalid" }
    // eslint-disable-next-line no-control-regex
    const description = String(r.description ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 300)
    const pn = validatePartNumber(r.partNumber ?? null)
    if (!pn.ok) return { ok: false, error: "invalid" }
    if (!description && !pn.value) continue
    const quantity = Number(r.quantity ?? 1)
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_PART_QTY) return { ok: false, error: "invalid" }
    items.push({ description, partNumber: pn.value, quantity, quality: parseQuality(r.quality) })
  }
  return { ok: true, items }
}

export const TRACKING_CODE_RE = /^SW-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/

export function newTrackingCode(): string {
  let s = ""
  for (let i = 0; i < 8; i++) s += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]
  return `SW-${s}`
}

export function normalizeTrackingCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null
  const v = raw.toUpperCase().replace(/[\s_]/g, "").replace(/^SW-?/, "SW-")
  return TRACKING_CODE_RE.test(v) ? v : null
}

/** The customer-facing stage for each CRM lead status. Internal notes never leave the CRM. */
export type PublicStage = "received" | "in_review" | "quoted" | "completed" | "closed"

export function publicStage(status: LeadStatus | string): PublicStage {
  switch (status) {
    case "contacted":
      return "in_review"
    case "qualified":
      return "quoted"
    case "converted":
      return "completed"
    case "lost":
      return "closed"
    default:
      return "received"
  }
}

export const STAGE_LABELS: Record<PublicStage, { en: string; ar: string; bodyEn: string; bodyAr: string }> = {
  received: {
    en: "Received",
    ar: "تم الاستلام",
    bodyEn: "We have your request. Our team will review it shortly.",
    bodyAr: "استلمنا طلبك وسيراجعه فريقنا قريباً.",
  },
  in_review: {
    en: "In review",
    ar: "قيد المراجعة",
    bodyEn: "Our team is checking availability and price.",
    bodyAr: "يتحقق فريقنا من التوفر والسعر.",
  },
  quoted: {
    en: "Quotation ready",
    ar: "عرض السعر جاهز",
    bodyEn: "Your quotation is ready. We will contact you with the details.",
    bodyAr: "عرض السعر جاهز وسنتواصل معك بالتفاصيل.",
  },
  completed: {
    en: "Completed",
    ar: "مكتمل",
    bodyEn: "This request is complete. Thank you for choosing us.",
    bodyAr: "اكتمل هذا الطلب. شكراً لاختيارك لنا.",
  },
  closed: {
    en: "Closed",
    ar: "مغلق",
    bodyEn: "This request is closed. Contact us if you still need help.",
    bodyAr: "تم إغلاق هذا الطلب. تواصل معنا إذا كنت لا تزال بحاجة للمساعدة.",
  },
}

/** Lead kinds created from the public website that carry a tracking code. */
export const TRACKABLE_KINDS = new Set(["parts_request", "website_enquiry"])

/** Comparable phone key used across the CRM: the last 9 digits. */
export function phoneKey(phone: string | null | undefined): string {
  return (phone ?? "").replace(/\D/g, "").slice(-9)
}
