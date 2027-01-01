import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"
import { deploymentMode } from "@/lib/website/env"
import { isSitePath } from "@/lib/website/paths"

// Routes that must be reachable WITHOUT staff authentication.
//
// These are the customer-facing surfaces. A customer must NEVER be bounced to
// the staff sign-in page from any of them. Two distinct kinds live here:
//   1. Tokenized links (NO login of any kind): /track, /approve, /approval,
//      /customer-access, and their API endpoints. Security is the opaque token,
//      validated server-side — not a session.
//   2. The customer portal (/portal), which manages its own customer login at
//      /portal/login and renders its own landing when signed out. It must not
//      be intercepted by the staff-login redirect.
function isPublicPath(path: string): boolean {
  // Tokenized, no-login customer surfaces.
  const tokenizedPrefixes = [
    "/track", // secure vehicle tracking link
    "/approve", // customer quotation approval (per-item + legacy)
    "/approval", // spec alias for approval links
    "/customer-access", // spec alias for customer access links
    "/pay", // tokenized customer invoice pay page (card checkout)
    "/api/approve", // legacy approval submit/decision API
    "/api/approvals", // per-item approval submit API (customer, no login)
    "/api/approval", // approval API alias
    "/api/track", // tracking open-event beacon
    "/api/public", // website ingestion: /track, /appointments, /leads (anon RPC only)
    "/api/stripe", // Stripe checkout session + webhook for invoice payments
    "/api/webhooks", // inbound provider webhooks (Meta, Google Ads); each route verifies its own secret
    "/api/cron", // Vercel Cron + backup heartbeat; each route requires Bearer CRON_SECRET
    "/api/health", // uptime probe for external monitors; returns no data
    "/api/marketplace/v1", // server-to-server marketplace API; every request needs an HMAC signature
    "/loyalty/join", // customer loyalty enrollment via opaque QR token; verified by mobile digits
    "/passport", // public parts passport via signed QR token; shows warranty info only
    "/unsubscribe", // alert email unsubscribe page; HMAC-signed token, confirm click required
    "/api/unsubscribe", // RFC 8058 one-click unsubscribe POST; HMAC-signed token
  ]
  for (const prefix of tokenizedPrefixes) {
    if (path === prefix || path.startsWith(prefix + "/")) return true
  }

  // Public marketing website (SHWURX.com). These live at the root and must be
  // reachable by anyone — logged out OR logged in — without ever redirecting to
  // the staff dashboard. The CRM now lives under /crm (still protected).
  const publicSitePrefixes = [
    "/services",
    "/about",
    "/team",
    "/appointment",
    "/contact",
    "/blog",
  ]
  if (path === "/" || path === "/sw.js" || path === "/manifest.webmanifest") return true
  for (const prefix of publicSitePrefixes) {
    if (path === prefix || path.startsWith(prefix + "/")) return true
  }

  return (
    path === "/auth" ||
    path.startsWith("/auth/") || // staff login, set-password, callback, error
    path === "/portal" ||
    path.startsWith("/portal/") || // customer portal + /portal/login + /portal/t/<token>
    path === "/manifest.webmanifest" ||
    path === "/favicon.ico"
  )
}

// Next.js 16 Proxy (formerly Middleware). Runs on the Node.js runtime by
// default, so Node globals and heavier deps (@supabase/ssr) are fully supported.
// Public website pages that exist in both languages. English is unprefixed;
// Arabic lives under /ar and is rewritten to the same page with a locale header.
/** CRM requests: language comes from the saved cookie, never from client-sent site headers. */
function crmNext(request: NextRequest) {
  const headers = new Headers(request.headers)
  // Next's request override does not drop removed keys, so overwrite with inert values.
  for (const h of ["x-site-locale", "x-site-path"]) headers.set(h, "")
  return noindex(NextResponse.next({ request: { headers } }))
}

/**
 * Everything outside the public website (CRM, portal, token links, login, API)
 * must never be indexed. robots.txt alone does not stop Google listing a URL
 * that is linked from elsewhere, so send an explicit header as well.
 */
function noindex<T extends NextResponse>(res: T): T {
  res.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive")
  return res
}

/** The URL alone decides the site locale; client-sent locale headers are always overwritten. */
function withLocale(request: NextRequest, locale: "en" | "ar", originalPath = request.nextUrl.pathname) {
  const headers = new Headers(request.headers)
  headers.set("x-site-locale", locale)
  headers.set("x-site-path", originalPath)
  return headers
}

// Draft/revision previews are never cached or indexed; neither is any
// non-production deployment (robots.txt alone does not stop indexing).
function siteHeaders(request: NextRequest, res: NextResponse) {
  const previewing = !!request.cookies.get("shwurx_site_preview")?.value
  if (previewing) res.headers.set("Cache-Control", "private, no-store, max-age=0")
  if (previewing || deploymentMode() !== "production") res.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive")
  return res
}

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname

  if (path === "/robots.txt" || path === "/sitemap.xml") return NextResponse.next()

  if (path === "/ar" || path.startsWith("/ar/")) {
    const rest = path.slice(3) || "/"
    const url = request.nextUrl.clone()
    // Unknown /ar/* paths must 404 rather than expose CRM routes under /ar.
    url.pathname = isSitePath(rest) ? rest : "/pages/__not-found"
    return siteHeaders(request, NextResponse.rewrite(url, { request: { headers: withLocale(request, "ar", path) } }))
  }
  if (isSitePath(path)) {
    return siteHeaders(request, NextResponse.next({ request: { headers: withLocale(request, "en") } }))
  }

  const isPublic = isPublicPath(path)

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  // If Supabase env is somehow unavailable, never crash the request.
  // Allow public routes through and send everything else to login.
  if (!supabaseUrl || !supabaseKey) {
    if (isPublic) return crmNext(request)
    const url = request.nextUrl.clone()
    url.pathname = "/auth/login"
    return noindex(NextResponse.redirect(url))
  }

  let supabaseResponse = crmNext(request)

  try {
    const supabase = createServerClient(supabaseUrl, supabaseKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = crmNext(request)
          cookiesToSet.forEach(({ name, value, options }) => supabaseResponse.cookies.set(name, value, options))
        },
      },
    })

    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user && !isPublic) {
      const url = request.nextUrl.clone()
      // Public visitors who follow a marketplace link land on the public marketplace, not the staff login.
      const marketplaceEntry = ["/marketplace", "/parts-network"].some((p) => path === p || path.startsWith(p + "/"))
      url.pathname = marketplaceEntry ? "/spare-parts" : "/auth/login"
      url.search = path === "/trade" || path.startsWith("/trade/") ? `?next=${encodeURIComponent(path)}` : ""
      if (marketplaceEntry) url.hash = "portals"
      return noindex(NextResponse.redirect(url))
    }

    return supabaseResponse
  } catch (error) {
    // A transient auth/network error must never produce a 500 in production.
    console.log("[v0] proxy auth check failed:", (error as Error)?.message)
    if (isPublic) return supabaseResponse
    const url = request.nextUrl.clone()
    url.pathname = "/auth/login"
    return noindex(NextResponse.redirect(url))
  }
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|mp4|webm)$).*)"],
}
