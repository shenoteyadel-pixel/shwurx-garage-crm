import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto"

/**
 * Security primitives for the Parts Network. The secret comes from
 * PARTS_NETWORK_SIGNING_SECRET. In preview without one, an ephemeral random
 * secret is generated per process (signatures simply stop validating after a
 * restart) — never a hard-coded fallback.
 */
let ephemeral: string | null = null
export function signingSecret(): string {
  const s = process.env.PARTS_NETWORK_SIGNING_SECRET
  if (s && s.length >= 32) return s
  if (process.env.VERCEL_ENV === "production") throw new Error("PARTS_NETWORK_SIGNING_SECRET is required in production")
  ephemeral ??= randomBytes(32).toString("hex")
  return ephemeral
}

export function hmac(payload: string, secret = signingSecret()): string {
  return createHmac("sha256", secret).update(payload).digest("base64url")
}

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a)
  const bb = Buffer.from(b)
  return ab.length === bb.length && timingSafeEqual(ab, bb)
}

export const signer = { sign: (payload: string) => hmac(`cert:${payload}`) }

/* ---------- Signed, expiring document URLs ---------- */

export function signDocumentUrl(path: string, viewerOrgId: string, ttlSeconds = 300, now = Date.now(), secret?: string): string {
  if (!path.startsWith("/")) throw new Error("Document path must be absolute")
  const exp = Math.floor(now / 1000) + Math.min(Math.max(ttlSeconds, 30), 3600)
  const sig = hmac(`doc:${path}:${viewerOrgId}:${exp}`, secret)
  const qs = new URLSearchParams({ org: viewerOrgId, exp: String(exp), sig })
  return `${path}?${qs.toString()}`
}

export function verifyDocumentUrl(url: string, viewerOrgId: string, now = Date.now(), secret?: string): { ok: boolean; reason?: string } {
  const u = new URL(url, "http://local")
  const org = u.searchParams.get("org")
  const exp = Number(u.searchParams.get("exp"))
  const sig = u.searchParams.get("sig") ?? ""
  if (org !== viewerOrgId) return { ok: false, reason: "wrong_viewer" }
  if (!Number.isFinite(exp) || exp * 1000 < now) return { ok: false, reason: "expired" }
  if (!safeEqual(sig, hmac(`doc:${u.pathname}:${org}:${exp}`, secret))) return { ok: false, reason: "bad_signature" }
  return { ok: true }
}

/* ---------- Public passport tokens (QR) ---------- */

export function passportToken(passportId: string, secret?: string): string {
  return `${passportId}.${hmac(`passport:${passportId}`, secret).slice(0, 22)}`
}

export function verifyPassportToken(token: string, secret?: string): string | null {
  const [id, sig] = token.split(".")
  if (!id || !sig || !/^[A-Z0-9-]{4,40}$/.test(id)) return null
  return safeEqual(sig, hmac(`passport:${id}`, secret).slice(0, 22)) ? id : null
}

/* ---------- API request authentication + replay protection ---------- */

export interface SignedRequest {
  keyId: string
  timestamp: number
  nonce: string
  method: string
  path: string
  body: string
  signature: string
}

export function canonicalRequest(r: Omit<SignedRequest, "signature">) {
  const bodyHash = createHash("sha256").update(r.body).digest("hex")
  return [r.keyId, r.timestamp, r.nonce, r.method.toUpperCase(), r.path, bodyHash].join("\n")
}

export function signRequest(r: Omit<SignedRequest, "signature">, secret: string): SignedRequest {
  return { ...r, signature: hmac(canonicalRequest(r), secret) }
}

export class NonceStore {
  private seen = new Map<string, number>()
  constructor(private ttlMs = 5 * 60_000) {}
  /** Returns false if the nonce was already used within the window. */
  claim(key: string, now = Date.now()): boolean {
    for (const [k, t] of this.seen) if (now - t > this.ttlMs) this.seen.delete(k)
    if (this.seen.has(key)) return false
    this.seen.set(key, now)
    return true
  }
}

export function verifySignedRequest(
  r: SignedRequest,
  lookupSecret: (keyId: string) => string | null,
  nonces: NonceStore,
  now = Date.now(),
  skewMs = 5 * 60_000,
): { ok: true } | { ok: false; reason: "unknown_key" | "stale" | "bad_signature" | "replay" } {
  const secret = lookupSecret(r.keyId)
  if (!secret) return { ok: false, reason: "unknown_key" }
  if (Math.abs(now - r.timestamp) > skewMs) return { ok: false, reason: "stale" }
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(r.nonce)) return { ok: false, reason: "bad_signature" }
  if (!safeEqual(r.signature, hmac(canonicalRequest(r), secret))) return { ok: false, reason: "bad_signature" }
  if (!nonces.claim(`${r.keyId}:${r.nonce}`, now)) return { ok: false, reason: "replay" }
  return { ok: true }
}

/* ---------- Rate limiting (sliding window, per key) ---------- */

export class RateLimiter {
  private hits = new Map<string, number[]>()
  constructor(private limit: number, private windowMs: number) {}
  check(key: string, now = Date.now()): { allowed: boolean; remaining: number; retryAfterMs: number } {
    const list = (this.hits.get(key) ?? []).filter((t) => now - t < this.windowMs)
    if (list.length >= this.limit) {
      this.hits.set(key, list)
      return { allowed: false, remaining: 0, retryAfterMs: this.windowMs - (now - list[0]) }
    }
    list.push(now)
    this.hits.set(key, list)
    return { allowed: true, remaining: this.limit - list.length, retryAfterMs: 0 }
  }
}

/* ---------- Tamper-evident audit log (hash chain) ---------- */

export interface AuditRecord {
  seq: number
  at: string
  actor: string
  orgId: string
  action: string
  target: string
  detail: string
  prevHash: string
  hash: string
}

const GENESIS = "0".repeat(64)

function recordHash(r: Omit<AuditRecord, "hash">) {
  return createHash("sha256").update(JSON.stringify([r.seq, r.at, r.actor, r.orgId, r.action, r.target, r.detail, r.prevHash])).digest("hex")
}

export class AuditChain {
  private records: AuditRecord[] = []
  append(entry: Omit<AuditRecord, "seq" | "prevHash" | "hash">): AuditRecord {
    const prev = this.records.at(-1)
    const base = { ...entry, seq: (prev?.seq ?? 0) + 1, prevHash: prev?.hash ?? GENESIS }
    const rec = Object.freeze({ ...base, hash: recordHash(base) })
    this.records.push(rec)
    return rec
  }
  all(): readonly AuditRecord[] {
    return this.records
  }
  /** Re-hash the chain; returns the first broken sequence number, or null. */
  static verify(records: readonly AuditRecord[]): number | null {
    let prev = GENESIS
    for (const r of records) {
      const { hash, ...rest } = r
      if (r.prevHash !== prev || recordHash(rest) !== hash) return r.seq
      prev = hash
    }
    return null
  }
}

/* ---------- Upload screening ---------- */

const ALLOWED_UPLOADS: { mime: string; magic: number[] }[] = [
  { mime: "image/jpeg", magic: [0xff, 0xd8, 0xff] },
  { mime: "image/png", magic: [0x89, 0x50, 0x4e, 0x47] },
  { mime: "application/pdf", magic: [0x25, 0x50, 0x44, 0x46] },
]

export type ScanVerdict = { ok: true; mime: string; sha256: string } | { ok: false; reason: string }

/**
 * First-line screening: magic-byte allowlist, size cap, and active-content
 * markers in PDFs. Production must additionally pass files through a
 * malware-scanning service before they become viewable (see docs).
 */
export function screenUpload(bytes: Uint8Array, maxBytes = 10 * 1024 * 1024): ScanVerdict {
  if (bytes.length === 0) return { ok: false, reason: "empty" }
  if (bytes.length > maxBytes) return { ok: false, reason: "too_large" }
  const type = ALLOWED_UPLOADS.find((t) => t.magic.every((b, i) => bytes[i] === b))
  if (!type) return { ok: false, reason: "unsupported_type" }
  if (type.mime === "application/pdf") {
    const text = Buffer.from(bytes).toString("latin1")
    if (/\/(JavaScript|JS|Launch|EmbeddedFile|OpenAction)\b/.test(text)) return { ok: false, reason: "active_content" }
  }
  return { ok: true, mime: type.mime, sha256: createHash("sha256").update(bytes).digest("hex") }
}

/* ---------- Data masking ---------- */

export function maskVin(vin: string): string {
  if (vin.length < 8) return "•".repeat(vin.length)
  return `${vin.slice(0, 3)}${"•".repeat(vin.length - 7)}${vin.slice(-4)}`
}
