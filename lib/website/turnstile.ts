import { createHash } from "node:crypto"

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify"
const MAX_TOKEN = 2048

export type TurnstileResult = "ok" | "missing_token" | "failed" | "unconfigured" | "unreachable"

/** Both halves are required: the public site key renders the widget, the secret verifies it. */
export function turnstileConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return !!env.TURNSTILE_SECRET_KEY?.trim() && !!env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim()
}

/** First address in the proxy chain; Vercel sets x-forwarded-for / x-real-ip. */
export function clientIp(request: Request): string | null {
  const fwd = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
  const ip = fwd || request.headers.get("x-real-ip")?.trim() || ""
  return ip && ip.length <= 64 ? ip : null
}

/** One-way, salted so raw addresses never reach the CRM. */
export function hashIp(ip: string | null): string | null {
  if (!ip) return null
  return createHash("sha256").update(`swurx-intake:${ip}`).digest("hex").slice(0, 32)
}

/**
 * Server-side Turnstile check. Fails closed: a missing secret, a missing token,
 * a Cloudflare error or a network failure never counts as a pass.
 */
export async function verifyTurnstile(
  token: unknown,
  ip: string | null,
  opts: { action?: string; env?: NodeJS.ProcessEnv; fetchImpl?: typeof fetch } = {},
): Promise<TurnstileResult> {
  const env = opts.env ?? process.env
  const secret = env.TURNSTILE_SECRET_KEY?.trim()
  if (!secret || !env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim()) return "unconfigured"
  if (typeof token !== "string" || !token || token.length > MAX_TOKEN) return "missing_token"

  const body = new URLSearchParams({ secret, response: token })
  if (ip) body.set("remoteip", ip)
  try {
    const res = await (opts.fetchImpl ?? fetch)(VERIFY_URL, {
      method: "POST",
      body,
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) return "unreachable"
    const json = (await res.json()) as { success?: boolean; action?: string }
    if (json.success !== true) return "failed"
    if (opts.action && json.action && json.action !== opts.action) return "failed"
    return "ok"
  } catch {
    return "unreachable"
  }
}
