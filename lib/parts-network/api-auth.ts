import "server-only"
import { createHmac, timingSafeEqual } from "node:crypto"

const MAX_SKEW_MS = 5 * 60_000
const seen = new Map<string, number>()

/**
 * Server-to-server auth for a separately deployed website or CRM.
 * Caller sends x-swurx-timestamp (ms), x-swurx-nonce, and
 * x-swurx-signature = hex(HMAC-SHA256(secret, `${ts}.${nonce}.${METHOD}.${path}.${body}`)).
 * Fails closed when MARKETPLACE_API_SECRET is not set.
 */
export function verifySignedRequest(req: Request, body: string): { ok: true } | { ok: false; status: number; error: string } {
  const secret = process.env.MARKETPLACE_API_SECRET
  if (!secret || secret.length < 32) return { ok: false, status: 503, error: "Marketplace API is not configured." }
  const ts = req.headers.get("x-swurx-timestamp") ?? ""
  const nonce = req.headers.get("x-swurx-nonce") ?? ""
  const sig = req.headers.get("x-swurx-signature") ?? ""
  const t = Number(ts)
  if (!Number.isFinite(t) || Math.abs(Date.now() - t) > MAX_SKEW_MS) return { ok: false, status: 401, error: "Stale or missing timestamp." }
  if (!/^[A-Za-z0-9-]{16,64}$/.test(nonce)) return { ok: false, status: 401, error: "Invalid nonce." }
  const path = new URL(req.url).pathname
  const expected = createHmac("sha256", secret).update(`${ts}.${nonce}.${req.method}.${path}.${body}`).digest()
  let given: Buffer
  try { given = Buffer.from(sig, "hex") } catch { return { ok: false, status: 401, error: "Bad signature." } }
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return { ok: false, status: 401, error: "Bad signature." }
  const now = Date.now()
  for (const [k, exp] of seen) if (exp < now) seen.delete(k)
  if (seen.has(nonce)) return { ok: false, status: 409, error: "Replayed request." }
  seen.set(nonce, now + MAX_SKEW_MS * 2)
  return { ok: true }
}
