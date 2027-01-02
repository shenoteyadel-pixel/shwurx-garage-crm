import { createHash } from "node:crypto"

const MAX_ATTRIBUTION = 4096

type Item = { description?: string | null; partNumber?: string | null; quantity?: number }

const norm = (v: string | null | undefined) => (v ?? "").toLowerCase().replace(/\s+/g, " ").trim()

/** Stable key for "same phone asking for the same part" so repeats are not stored twice. */
export function partsFingerprint(input: {
  phoneDigits: string
  brand: string | null
  model: string
  partNumber: string | null
  items: Item[]
  details: string
}): string {
  const items = input.items
    .map((i) => `${norm(i.description)}#${norm(i.partNumber)}x${i.quantity ?? 1}`)
    .sort()
    .join("|")
  const key = [input.phoneDigits, norm(input.brand), norm(input.model), norm(input.partNumber), items, norm(input.details)].join("\n")
  return createHash("sha256").update(key).digest("hex").slice(0, 40)
}

/** The browser sends `{first, latest}` as a JSON string field; anything else becomes empty touches. */
export function parseAttributionField(v: FormDataEntryValue | null): { first: Record<string, unknown>; latest: Record<string, unknown> } {
  const empty = { first: {}, latest: {} }
  if (typeof v !== "string" || !v || v.length > MAX_ATTRIBUTION) return empty
  try {
    const o = JSON.parse(v) as unknown
    if (!o || typeof o !== "object" || Array.isArray(o)) return empty
    const rec = o as Record<string, unknown>
    const pick = (x: unknown) => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {})
    return { first: pick(rec.first), latest: pick(rec.latest) }
  } catch {
    return empty
  }
}
