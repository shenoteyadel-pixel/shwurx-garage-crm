/**
 * Public-website event bus. One typed envelope for every event, gated by the
 * website master switch (`__shwurxTrack`) and visitor consent.
 *
 *  - First-party events (own database) require analytics consent.
 *  - Google delivery goes to exactly one configured owner: the GTM
 *    dataLayer (`event: 'shwurx_event'`) or the direct gtag fallback.
 *  - Confirmed website leads may also go to the configured Meta pixel with
 *    advertising consent and an opaque server-issued deduplication token.
 *  - Attribution touches are stored only with advertising consent and expire
 *    after the configured retention window.
 *
 * Payloads never contain names, phones, emails, free text, plates, VINs, raw
 * URLs, customer identifiers or CRM tokens: only controlled enums and slugs.
 */
import { effectiveConsent, type ConsentState } from "@/lib/consent"
import { looksLikeContactData } from "@/lib/website/contact-shape"
import { isPublicSitePath } from "@/lib/website/paths"
import { googleAcquisitionIds } from "@/lib/website/google-acquisition-ids"

import { CONVERSION_EVENT_KEYS, EVENT_KEY_SET, safeConversionToken, telemetryToken } from "@/lib/website/tracking-contract"
import { sanitizeAnalytics, type ConversionKey } from "@/lib/website/analytics"

export interface TagMapping {
  events: Record<ConversionKey, string>
  ga4Id: string | null
  adsId: string | null
  metaPixelId?: string | null
  adsLabels: Record<ConversionKey, string>
  retentionDays?: number
  publicSlugs?: { brands: string[]; services: string[] }
}

declare global {
  interface Window {
    __shwurxTrack?: boolean
    __shwurxThirdParty?: boolean
    __shwurxTagMode?: "gtm" | "ga4" | "none"
    __shwurxTags?: TagMapping
    __shwurxTagsLoaded?: boolean
    /** test/diagnostic trace of what this page queued and dispatched (no PII) */
    __shwurxDelivery?: DeliveryRecord[]
    dataLayer?: unknown[]
    gtag?: (...args: unknown[]) => void
    fbq?: (...args: unknown[]) => void
    /** Pixel initialized by our consent-gated bootstrap, not another script. */
    __shwurxMetaPixelId?: string
  }
}

function routing() {
  return sanitizeAnalytics({ ...window.__shwurxTags, owner: window.__shwurxTagMode === "gtm" ? "gtm" : "gtag" })
}
function conversionKey(key: string): ConversionKey | undefined {
  return (Object.keys(CONVERSION_EVENT_KEYS) as ConversionKey[]).find((k) => CONVERSION_EVENT_KEYS[k] === key)
}
function adsTarget(k: ConversionKey): string | null {
  const t = routing()
  const label = t.adsLabels[k]
  return t.adsId && label ? `${t.adsId}/${label}` : null
}

/* ---------------------------------------------------------------- sanitizers */

/** Telemetry-only identifiers: never use to validate business form values. */
export const token = telemetryToken

/** Contact-shaped values (email, phone run, URL) are never forwarded. */
function campaignValue(v: string | null): string | null {
  if (!v) return null
  const s = v.trim().slice(0, 100)
  if (!s || looksLikeContactData(s)) return null
  return s.replace(/[^\p{L}\p{N} _.+:|/-]/gu, "") || null
}
const CLICK_ID_RE = /^[A-Za-z0-9_-]{8,200}$/
const clickId = (v: string | null) => (v && CLICK_ID_RE.test(v) ? v : null)

/** Reserved GA4 campaign settings, separate from retained CRM first/latest touch. */
const CAMPAIGN_FIELDS = ["campaign_source", "campaign_medium", "campaign_name", "campaign_content", "campaign_term"] as const
type ProviderCampaign = Record<typeof CAMPAIGN_FIELDS[number] | "external_referrer_origin", string | null>
let documentCampaign: ProviderCampaign | null = null

function safeReferrerOrigin(): string | null {
  try {
    if (!document.referrer) return null
    const u = new URL(document.referrer)
    if (u.protocol !== "https:" && u.protocol !== "http:" || u.username || u.password) return null
    if (u.origin === window.location.origin || looksLikeContactData(u.hostname.replace(/^www\./i, ""))) return null
    return u.origin
  } catch { return null }
}

/** Snapshot once per document, before the loader; SPA changes are not new entries. */
function currentDocumentCampaign(): ProviderCampaign {
  if (!documentCampaign) {
    const q = new URLSearchParams(window.location.search)
    documentCampaign = {
      campaign_source: campaignValue(q.get("utm_source")),
      campaign_medium: campaignValue(q.get("utm_medium")),
      campaign_name: campaignValue(q.get("utm_campaign")),
      campaign_content: campaignValue(q.get("utm_content")),
      campaign_term: campaignValue(q.get("utm_term")),
      external_referrer_origin: safeReferrerOrigin(),
    }
  }
  return documentCampaign
}

/** Freeze only the currently permitted projection; never export stored CRM touches. */
function providerCampaign(allowed: boolean): ProviderCampaign {
  const entry = currentDocumentCampaign()
  const out = {} as ProviderCampaign
  for (const k of CAMPAIGN_FIELDS) out[k] = allowed ? campaignValue(entry[k]) : null
  // Empty is an explicit safe referrer override, so Google cannot fall back to a raw referrer.
  out.external_referrer_origin = allowed ? entry.external_referrer_origin ?? "" : null
  return out
}

export interface PageContext {
  page_path: string
  page_type: string
  locale: "en" | "ar"
  brand_slug: string | null
  service_slug: string | null
}

const SECTION_TYPES: Record<string, [index: string, detail: string]> = {
  brands: ["brand_index", "brand_detail"],
  services: ["service_index", "service_detail"],
  blog: ["blog_index", "blog_post"],
}

/** Canonical public context from the path alone; query and hash are dropped. */
export function pageContext(pathname: string): PageContext {
  const clean = pathname.split(/[?#]/)[0] || "/"
  const segs = clean.split("/").filter(Boolean)
  const locale = segs[0] === "ar" ? "ar" : "en"
  if (locale === "ar") segs.shift()
  const safe = segs.map((s) => telemetryToken(s, 200) ?? "_")
  if ((safe[0] === "brands" || safe[0] === "services") && safe.length > 1) {
    const known = typeof window === "undefined" ? undefined : window.__shwurxTags?.publicSlugs?.[safe[0]]
    if (known && !known.includes(safe[1])) safe[1] = "_"
    // Detail pages have exactly one slug; arbitrary path tails are not telemetry.
    for (let n = 2; n < safe.length; n++) safe[n] = "_"
  }
  const page_path = "/" + (locale === "ar" ? ["ar", ...safe] : safe).join("/")
  let page_type = "page"
  let brand_slug: string | null = null
  let service_slug: string | null = null
  if (safe.length === 0) page_type = "home"
  else if (SECTION_TYPES[safe[0]]) {
    const [index, detail] = SECTION_TYPES[safe[0]]
    page_type = safe.length > 1 ? detail : index
    if (safe[0] === "brands" && safe[1]) brand_slug = token(safe[1])
    if (safe[0] === "services" && safe[1]) service_slug = token(safe[1])
  } else if (["about", "contact", "privacy", "book"].includes(safe[0])) page_type = safe[0]
  return { page_path: page_path === "/" ? "/" : page_path.replace(/\/$/, ""), page_type, locale, brand_slug, service_slug }
}
/* -------------------------------------------------------------- gating */

function siteActive(): boolean {
  return typeof window !== "undefined" && window.__shwurxTrack === true && isPublicSitePath(window.location.pathname)
}
function providersActive(): boolean {
  return siteActive() && window.__shwurxThirdParty === true && (window.__shwurxTagMode ?? "none") !== "none"
}

/* -------------------------------------------------------------- envelope */

export interface EventFields {
  placement?: string | null
  form_key?: string | null
  form_context?: string | null
  interaction_id?: string | null
  destination?: string | null
  platform?: string | null
  error_code?: string | null
  brand_slug?: string | null
  service_slug?: string | null
  conversion_token?: string | null
  module_id?: string | null
  component_id?: string | null
  fault_id?: string | null
}

const ENVELOPE_FIELDS = [
  "placement",
  "form_key",
  "form_context",
  "interaction_id",
  "destination",
  "platform",
  "error_code",
  "module_id",
  "component_id",
  "fault_id",
] as const

function rid(): string {
  try {
    return crypto.randomUUID()
  } catch {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
  }
}

function contextSlug(value: unknown, section: "brands" | "services"): string | null {
  const clean = token(value)
  const known = window.__shwurxTags?.publicSlugs?.[section]
  return clean && (!known || known.includes(clean)) ? clean : null
}

/** Every field present, absent ones explicitly null, so GTM never reuses stale values. */
export function envelope(key: string, f: EventFields = {}) {
  const pc = pageContext(window.location.pathname)
  const cfg = routing()
  const kind = conversionKey(key)
  const c = effectiveConsent()
  const conversionToken = safeConversionToken(f.conversion_token)
  const needsToken = kind === "lead" || kind === "appointment"
  const routed = providersActive()
  const e: Record<string, string | number | null> = {
    event: "shwurx_event",
    schema_version: 2,
    event_key: EVENT_KEY_SET.has(key) ? key : null,
    event_name: kind ? cfg.events[kind] : token(key),
    event_id: rid(),
    page_path: pc.page_path,
    page_type: pc.page_type,
    locale: pc.locale,
    brand_slug: contextSlug(f.brand_slug, "brands") ?? pc.brand_slug,
    service_slug: contextSlug(f.service_slug, "services") ?? pc.service_slug,
    // Freeze each purpose's routing at emission: later grants cannot replay it.
    ga4_id: routed && c.analytics ? cfg.ga4Id || null : null,
    ads_conversion_id: routed && c.ads ? cfg.adsId.replace(/^AW-/, "") || null : null,
    ads_conversion_label: routed && c.ads && kind && (!needsToken || conversionToken) ? cfg.adsLabels[kind] || null : null,
    conversion_token: conversionToken,
    ...providerCampaign(routed && c.analytics),
  }
  for (const k of ENVELOPE_FIELDS) e[k] = token(f[k])
  return e
}

/** Native Consent Mode bridge. Installed before the Google loader can run. */
export function installGtmConsentBridge() {
  if (typeof window === "undefined") return
  currentDocumentCampaign()
  // TrackingGate installs this bridge before the loader in both owner modes.
  // Reinstall on render because TrackingGate also refreshes the page-settings callback.
  window.__shwurxSafePageSettings = () => {
    const pc = pageContext(window.location.pathname)
    const { external_referrer_origin, ...campaign } = providerCampaign(providersActive() && effectiveConsent().analytics)
    return {
      page_location: "https://www.swurxauto.com" + pc.page_path,
      page_referrer: external_referrer_origin ?? "",
      page_title: `SHWURX | ${pc.page_type}`,
      ...campaign,
    }
  }
  if (window.__shwurxRegisterGtmConsentListener) return
  let listener: ((choice: ConsentState) => unknown) | null = null
  let acknowledgements = 0
  const eligible = () => providersActive() && window.__shwurxTagMode === "gtm"
  window.__shwurxGtmConsentApplied = (choice) => {
    try {
      const c = effectiveConsent()
      if (!eligible() || !choice || typeof choice.analytics !== "boolean" || typeof choice.ads !== "boolean"
        || choice.analytics !== c.analytics || choice.ads !== c.ads || !Array.isArray(window.dataLayer)) return false
      const control = envelope("page_view")
      const cfg = routing()
      for (const k of ["event_key", "event_name", "event_id", "conversion_token", "ads_conversion_label", ...ENVELOPE_FIELDS]) control[k] = null
      Object.assign(control, { event: "shwurx_consent_applied", ga4_id: cfg.ga4Id || null, ads_conversion_id: cfg.adsId.replace(/^AW-/, "") || null })
      window.dataLayer.push(control)
      acknowledgements += 1
      return true
    } catch { return false }
  }
  window.__shwurxNotifyGtmConsent = () => {
    window.__shwurxGtmConsentReady = false
    try {
      if (!eligible() || !listener) return false
      const c = effectiveConsent()
      const before = acknowledgements
      const result = listener({ analytics: c.analytics === true, ads: c.ads === true }) === true && acknowledgements === before + 1
      window.__shwurxGtmConsentReady = result
      return result
    } catch { return false }
  }
  window.__shwurxRegisterGtmConsentListener = (callback) => {
    try {
      listener = typeof callback === "function" ? callback : null
      return window.__shwurxNotifyGtmConsent?.() === true
    } catch { window.__shwurxGtmConsentReady = false; return false }
  }
}

/**
 * Google destinations, each gated by its own consent:
 *  - "gtm": the container owns consent mode and Ads tags; needs analytics OR ads.
 *  - "ga4": direct GA4 event; needs analytics.
 *  - "ads": direct Ads conversion (only when a send_to label exists); needs ads.
 */
export type Destination = "gtm" | "ga4" | "ads"

/** Destinations allowed RIGHT NOW. Computed at emit time and never widened later. */
function allowedDestinations(withAds: boolean): Destination[] {
  const mode = window.__shwurxTagMode ?? "none"
  const c = effectiveConsent()
  if (mode === "gtm") return c.analytics || c.ads ? ["gtm"] : []
  if (mode !== "ga4") return []
  const out: Destination[] = []
  if (c.analytics && routing().ga4Id) out.push("ga4")
  if (withAds && c.ads) out.push("ads")
  return out
}

function destinationReady(d: Destination): boolean {
  return d === "gtm" ? Array.isArray(window.dataLayer) && window.__shwurxGtmConsentReady === true : typeof window.gtag === "function"
}

/**
 * Hands the envelope to one destination. False when consent for it was
 * withdrawn or the tag is not loaded yet; the caller decides whether to retry.
 */
function pushTo(d: Destination, env: Record<string, unknown>, ads?: { sendTo: string; transactionId: string | null }): boolean {
  if (!allowedDestinations(!!ads).includes(d) || !destinationReady(d)) return false
  if (d === "gtm") {
    if (!EVENT_KEY_SET.has(String(env.event_key))) return false
    const c = effectiveConsent()
    // Withdrawal narrows an already queued envelope; a grant never widens it.
    window.dataLayer!.push({ ...env,
      ga4_id: c.analytics ? env.ga4_id : null,
      ads_conversion_id: c.ads ? env.ads_conversion_id : null,
      ads_conversion_label: c.ads ? env.ads_conversion_label : null,
      ...Object.fromEntries([...CAMPAIGN_FIELDS, "external_referrer_origin"].map((k) => [k, c.analytics ? env[k] : null])),
    })
    return true
  }
  if (d === "ads") {
    if (!ads || ((env.event_key === "generate_lead" || env.event_key === "appointment_request_received") && !safeConversionToken(ads.transactionId))) return false
    window.gtag!("event", "conversion", { send_to: ads.sendTo, ...(ads.transactionId ? { transaction_id: ads.transactionId } : {}) })
    return true
  }
  // Explicit provider allowlist excludes identity/destination/control fields.
  if (typeof env.ga4_id !== "string" || !/^G-[A-Z0-9]{4,16}$/.test(env.ga4_id)) return false
  const params: Record<string, unknown> = { send_to: env.ga4_id }
  for (const k of ["event_id", "schema_version", "page_path", "page_type", "locale", "brand_slug", "service_slug", ...ENVELOPE_FIELDS]) params[k] = env[k]
  for (const k of CAMPAIGN_FIELDS) params[k] = env[k]
  Object.assign(params, { page_location: "https://www.swurxauto.com" + String(env.page_path), page_referrer: env.external_referrer_origin ?? "", page_title: `SHWURX | ${env.page_type}` })
  window.gtag!("event", String(env.event_name), params)
  return true
}

/** Non-conversion delivery: each destination allowed at emit time, retried briefly while its tag loads. */
function deliver(env: Record<string, unknown>, ads?: { sendTo: string; transactionId: string | null }) {
  for (const d of allowedDestinations(!!ads)) {
    if (!pushTo(d, env, ads)) queueUntilReady(d, env, ads)
  }
}

/* -------------------------------------------------------------- attribution */

export interface Touch {
  at: string
  landingPath: string | null
  referrer: string | null
  utm_source: string | null
  utm_medium: string | null
  utm_campaign: string | null
  utm_content: string | null
  utm_term: string | null
  gclid: string | null
  gbraid: string | null
  wbraid: string | null
  /** CRM attribution only: not included in any provider telemetry envelope. */
  campaign_id?: string | null
  adgroup_id?: string | null
}
/** Kept for callers that predate touch timestamps. */
export type Attribution = Touch
export interface TouchAttribution {
  version: 4
  first: Touch
  latest: Touch
}

export const TOUCH_KEY = "shwurx_touch_v4"
const OLD_TOUCH_KEYS = ["shwurx_touch_first_v3", "shwurx_touch_latest_v3", "shwurx_attr", "shwurx_attribution"]
const UTM = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"] as const

function retentionMs(): number {
  const d = window.__shwurxTags?.retentionDays
  return (Number.isInteger(d) && d! >= 1 && d! <= 395 ? d! : 90) * 86_400_000
}

function externalReferrer(): string | null {
  return safeReferrerOrigin()
}

function currentTouch(): { touch: Touch; meaningful: boolean } {
  const q = new URLSearchParams(window.location.search)
  const acquisitionIds = googleAcquisitionIds(Object.fromEntries(q.entries()))
  const t: Touch = {
    at: new Date().toISOString(),
    landingPath: pageContext(window.location.pathname).page_path,
    referrer: externalReferrer(),
    utm_source: campaignValue(q.get("utm_source")),
    utm_medium: campaignValue(q.get("utm_medium")),
    utm_campaign: campaignValue(q.get("utm_campaign")),
    utm_content: campaignValue(q.get("utm_content")),
    utm_term: campaignValue(q.get("utm_term")),
    gclid: clickId(q.get("gclid")),
    gbraid: clickId(q.get("gbraid")),
    wbraid: clickId(q.get("wbraid")),
    ...acquisitionIds,
  }
  const campaign = UTM.some((k) => t[k]) || !!(t.gclid || t.gbraid || t.wbraid)
  return { touch: t, meaningful: campaign || !!t.referrer }
}

function validTouch(v: unknown): v is Touch {
  return !!v && typeof v === "object" && typeof (v as Touch).at === "string" && !Number.isNaN(Date.parse((v as Touch).at))
}

/** Memory copy: the only store when advertising consent is not granted. */
let memory: TouchAttribution | null = null
/** A page load is one entry; client-side navigations and language switches are not. */
let entryEvaluated = false

/** Tests: simulate a fresh document load. */
export function beginPageLoad() {
  entryEvaluated = false
  memory = null
  documentCampaign = null
}

function readStored(): TouchAttribution | null {
  try {
    const raw = window.localStorage.getItem(TOUCH_KEY)
    if (!raw) return null
    const s = JSON.parse(raw) as Partial<TouchAttribution>
    if (s.version !== 4 || !validTouch(s.first) || !validTouch(s.latest)) return null
    const now = Date.now()
    const keep = retentionMs()
    // Expired touches are removed, never silently merged into a newer one.
    if (now - Date.parse(s.first.at) > keep) {
      window.localStorage.removeItem(TOUCH_KEY)
      return null
    }
    return s as TouchAttribution
  } catch {
    return null
  }
}

function persist(a: TouchAttribution) {
  memory = a
  if (!effectiveConsent().ads) return
  try {
    window.localStorage.setItem(TOUCH_KEY, JSON.stringify(a))
  } catch {
    /* storage blocked: memory only */
  }
}

function dropLegacyKeys() {
  for (const k of OLD_TOUCH_KEYS) {
    try {
      window.localStorage.removeItem(k)
      window.sessionStorage.removeItem(k)
    } catch {
      /* ignore */
    }
  }
}

/**
 * Records this page load's entry. First touch is immutable within retention;
 * latest moves only on a new external or campaign entry. Old unversioned
 * values are discarded (they had no timestamp to prove they are in retention).
 */
export function captureAttribution(): TouchAttribution {
  const stored = memory ?? readStored()
  if (entryEvaluated && stored) return stored
  const firstEval = !entryEvaluated
  entryEvaluated = true
  dropLegacyKeys()
  const { touch, meaningful } = currentTouch()
  let next: TouchAttribution
  if (!stored) next = { version: 4, first: touch, latest: touch }
  else if (firstEval && meaningful) next = { version: 4, first: stored.first, latest: touch }
  else next = stored
  persist(next)
  return next
}

export function getAttribution(): TouchAttribution {
  return memory ?? readStored() ?? captureAttribution()
}

/** Called when advertising consent is granted mid-visit, so the entry is kept. */
export function persistAttributionAfterConsent() {
  if (memory) persist(memory)
}

/* -------------------------------------------------------------- first-party */

function device(): string {
  if (typeof navigator === "undefined") return "unknown"
  const ua = navigator.userAgent
  if (/tablet|ipad/i.test(ua)) return "tablet"
  if (/mobi|android|iphone/i.test(ua)) return "mobile"
  return "desktop"
}

function sessionId(): string {
  try {
    let id = window.sessionStorage.getItem("shwurx_sid")
    if (!id) {
      id = rid()
      window.sessionStorage.setItem("shwurx_sid", id)
    }
    return id
  } catch {
    return "nostore"
  }
}

export type SendResult = "sent" | "skipped"

/** "skipped" when analytics consent is not granted: nothing is sent or stored. */
function sendFirstParty(name: string, env: Record<string, unknown>): SendResult {
  if (!effectiveConsent().analytics) return "skipped"
  const attr = getAttribution().latest
  const pc = pageContext(window.location.pathname)
  const metadata: Record<string, unknown> = {}
  for (const k of ["placement", "form_key", "form_context", "destination", "platform", "error_code", "brand_slug", "service_slug", "locale", "page_type", "module_id", "component_id", "fault_id"]) {
    if (env[k] !== null && env[k] !== undefined) metadata[k] = env[k]
  }
  const body = JSON.stringify({
    eventType: name,
    sessionId: sessionId(),
    pagePath: pc.page_path,
    referrer: attr.referrer,
    source: attr.utm_source,
    medium: attr.utm_medium,
    campaign: attr.utm_campaign,
    device: device(),
    metadata,
  })
  if (navigator.sendBeacon) {
    navigator.sendBeacon("/api/public/track", new Blob([body], { type: "application/json" }))
  } else {
    void fetch("/api/public/track", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true })
  }
  return "sent"
}

/* -------------------------------------------------------------- page views */

/**
 * One page_view per page instance. A page instance starts when the public
 * pathname changes (initial load, SPA navigation, back/forward); repeated calls
 * for the same instance (StrictMode double effects, re-renders) are ignored.
 * Without analytics consent the instance stays pending, and only the CURRENT
 * instance is sent once consent is granted — earlier pages are never replayed.
 */
let pageInstance: { path: string; sent: boolean } | null = null

export function notePageView(pathname: string) {
  if (!pageInstance || pageInstance.path !== pathname) pageInstance = { path: pathname, sent: false }
  flushPageView()
}

/** Sends the current page instance if it is still pending and now allowed. */
export function flushPageView(): boolean {
  try {
    if (!pageInstance || pageInstance.sent || !siteActive()) return false
    if (window.location.pathname !== pageInstance.path) return false
    if (!effectiveConsent().analytics) return false
    pageInstance.sent = true
    track("page_view")
    return true
  } catch {
    return false
  }
}

/** Test hook: forget the current page instance. */
export function resetPageViewState() {
  pageInstance = null
}

/**
 * One event to both sinks. Silently does nothing when the site is switched off,
 * previewed or on a non-public route. Legacy metadata keys are mapped onto
 * controlled envelope fields; anything else is dropped.
 */
export function track(eventType: string, metadata: Record<string, unknown> = {}) {
  try {
    if (!siteActive()) return
    const name = token(eventType)?.replace(/-/g, "_")
    if (!name) return
    const fields: EventFields = {
      placement: (metadata.placement ?? metadata.location ?? metadata.context) as string | null,
      form_key: (metadata.form_key ?? metadata.form) as string | null,
      form_context: metadata.form_context as string | null,
      interaction_id: metadata.interaction_id as string | null,
      destination: (metadata.destination ?? metadata.target) as string | null,
      platform: metadata.platform as string | null,
      error_code: metadata.error_code as string | null,
      brand_slug: (metadata.brand_slug ?? metadata.brand) as string | null,
      service_slug: (metadata.service_slug ?? metadata.service) as string | null,
      module_id: (metadata.module_id ?? metadata.module) as string | null,
      component_id: (metadata.component_id ?? metadata.component) as string | null,
      fault_id: (metadata.fault_id ?? metadata.fault) as string | null,
    }
    const env = envelope(name, fields)
    sendFirstParty(name, env)
    if (providersActive() && EVENT_KEY_SET.has(name)) deliver(env)
  } catch {
    /* tracking is best-effort */
  }
}

/**
 * Non-conversion events wait briefly for the destination's tag, then are
 * dropped. Retries only target a destination that was allowed at emit time,
 * so a later consent grant never replays an earlier event.
 */
function queueUntilReady(d: Destination, env: Record<string, unknown>, ads?: { sendTo: string; transactionId: string | null }, attempt = 0, epoch = window.__shwurxConsentEpoch ?? 0) {
  if (attempt >= 10) return
  window.setTimeout(() => {
    if (!providersActive() || epoch !== (window.__shwurxConsentEpoch ?? 0)) return
    if (!pushTo(d, env, ads)) queueUntilReady(d, env, ads, attempt + 1, epoch)
  }, 500)
}

export function emitClick(kind: "phone_click" | "whatsapp_click", placement: string, extra: EventFields = {}) {
  try {
    if (!siteActive()) return
    const env = envelope(kind, { ...extra, placement })
    sendFirstParty(kind, env)
    if (!providersActive()) return
    const sendTo = adsTarget(kind)
    deliver(env, sendTo ? { sendTo, transactionId: null } : undefined)
  } catch {
    /* best-effort */
  }
}

/* -------------------------------------------------------------- conversions */

export type DeliveryState = "queued" | "dispatched" | "skipped" | "abandoned"
type ConversionDestination = Destination | "meta"
export interface DeliveryRecord {
  key: string
  outcome: "lead" | "appointment"
  state: DeliveryState
  at: string
  destination?: ConversionDestination
  reason?: string
}

function record(key: string, outcome: "lead" | "appointment", state: DeliveryState, reason?: string, destination?: ConversionDestination) {
  const log = (window.__shwurxDelivery ??= [])
  log.push({ key, outcome, state, at: new Date().toISOString(), ...(destination ? { destination } : {}), ...(reason ? { reason } : {}) })
  if (log.length > 50) log.splice(0, log.length - 50)
}

const MARKER_TTL_MS = 400 * 86_400_000
function markerKey(dest: ConversionDestination, outcome: "lead" | "appointment", id: string) {
  return `shwurx_conv4_${dest}_${outcome}_${id}`
}
/**
 * Per-destination marker. The pre-split shared marker (`shwurx_conv4_<outcome>_<id>`)
 * proves a GTM push or a GA4 event, but never that a direct Ads conversion was sent.
 */
const metaDispatched = new Set<string>()
function hasDestMarker(dest: ConversionDestination, outcome: "lead" | "appointment", id: string): boolean {
  if (dest === "meta" && metaDispatched.has(markerKey(dest, outcome, id))) return true
  if (hasMarker(markerKey(dest, outcome, id))) return true
  return dest !== "ads" && dest !== "meta" && hasMarker(`shwurx_conv4_${outcome}_${id}`)
}
function hasMarker(key: string): boolean {
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return false
    const at = Number(raw)
    if (Number.isFinite(at) && Date.now() - at > MARKER_TTL_MS) {
      window.localStorage.removeItem(key)
      return false
    }
    return true
  } catch {
    return false
  }
}
function setMarker(key: string) {
  try {
    window.localStorage.setItem(key, String(Date.now()))
  } catch {
    /* a later retry may dispatch again; Ads dedupes on transaction_id */
  }
}

/** Conversions waiting for a provider to become ready, keyed by outcome + record id. */
const inFlight = new Map<string, number>()

/** Cancels queued conversions (consent withdrawn, switch off, private route). */
export function cancelPendingConversions(reason: string) {
  for (const [key, timer] of inFlight) {
    window.clearTimeout(timer)
    record(key, key.includes("_appointment_") ? "appointment" : "lead", "abandoned", reason)
  }
  inFlight.clear()
}

export interface ConversionContext {
  form: string
  formContext?: string | null
  brand?: string | null
  service?: string | null
  /** opaque server-issued token; used as the Ads transaction_id */
  token?: string | null
  outcome?: "lead" | "appointment"
}

/** Meta is independent of the Google owner; an absent pixel never gets a fallback ID. */
function metaLeadTarget(): string | null {
  const pixel = window.__shwurxTags?.metaPixelId
  return siteActive() && window.__shwurxThirdParty === true && effectiveConsent().ads
    && typeof pixel === "string" && /^\d{6,20}$/.test(pixel) ? pixel : null
}

function allowedConversionDestinations(outcome: "lead" | "appointment", conversionToken: unknown): ConversionDestination[] {
  const out: ConversionDestination[] = providersActive()
    ? allowedDestinations(!!adsTarget(outcome) && !!safeConversionToken(conversionToken)) : []
  if (outcome === "lead" && safeConversionToken(conversionToken) && metaLeadTarget()) out.push("meta")
  return out
}

/** The empty custom-data object deliberately excludes all form/customer values. */
function pushMetaLead(pixel: string | undefined, conversionToken: unknown): boolean {
  const eventID = safeConversionToken(conversionToken)
  if (!pixel || !eventID || metaLeadTarget() !== pixel || window.__shwurxMetaPixelId !== pixel || typeof window.fbq !== "function") return false
  try {
    window.fbq("trackSingle", pixel, "Lead", {}, { eventID })
    return true // queued with the pixel, not a claim of provider receipt
  } catch { return false }
}

/**
 * Conversion for a VERIFIED persisted record. Keyed by outcome + durable record
 * id, so a lost response followed by a retry that returns "duplicate" with the
 * same id and token counts exactly once.
 */
export function emitConversion(recordId: string, ctx: ConversionContext) {
  try {
    if (!recordId || !siteActive()) return
    const outcome = ctx.outcome ?? "lead"
    const fpKey = `shwurx_conv1_${outcome}_${recordId}`
    if (!hasMarker(fpKey)) {
      const env = envelope(CONVERSION_EVENT_KEYS[outcome], {
        form_key: ctx.form,
        form_context: ctx.formContext,
        brand_slug: ctx.brand,
        service_slug: ctx.service,
      })
      // Only an actual send is remembered; a consent-skipped attempt leaves no
      // stored identifier and does not block a later eligible retry.
      if (sendFirstParty(outcome === "lead" ? "enquiry_persisted" : "appointment_persisted", env) === "sent") {
        setMarker(fpKey)
      }
    }
    // Each destination is gated and deduped on its own. Only destinations
    // allowed NOW are queued; an explicit later retry for the same record (for
    // example after an Ads grant) fills in the missing destination only.
    const metaPixel = metaLeadTarget() ?? undefined
    for (const dest of allowedConversionDestinations(outcome, ctx.token)) {
      // Scope Meta retries to this pixel and opaque event token, never a raw CRM id.
      const dedupeId = dest === "meta" ? `${metaPixel}_${ctx.token}` : recordId
      const key = markerKey(dest, outcome, dedupeId)
      if (hasDestMarker(dest, outcome, dedupeId) || inFlight.has(key)) continue
      record(key, outcome, "queued", undefined, dest)
      inFlight.set(key, 0)
      dispatch(key, dest, outcome, dedupeId, envelope(CONVERSION_EVENT_KEYS[outcome], {
        form_key: ctx.form, form_context: ctx.formContext, brand_slug: ctx.brand,
        service_slug: ctx.service, conversion_token: ctx.token,
      }), 0, window.__shwurxConsentEpoch ?? 0, metaPixel)
    }
  } catch {
    /* best-effort */
  }
}

/**
 * Hands the conversion to the single configured owner. Every attempt rechecks
 * the durable marker and eligibility, so a parallel caller or another tab that
 * already sent it wins. "dispatched" means handed to the tag — not that a provider
 * received or counted it.
 */
function dispatch(
  key: string,
  dest: ConversionDestination,
  outcome: "lead" | "appointment",
  recordId: string,
  env: Record<string, string | number | null>,
  attempt: number,
  epoch: number,
  metaPixel?: string,
) {
  if (!inFlight.has(key)) return
  if (hasDestMarker(dest, outcome, recordId)) {
    inFlight.delete(key)
    record(key, outcome, "skipped", "already_sent", dest)
    return
  }
  if (epoch !== (window.__shwurxConsentEpoch ?? 0)
    || !allowedConversionDestinations(outcome, env.conversion_token).includes(dest)
    || (dest === "meta" && metaLeadTarget() !== metaPixel)) {
    inFlight.delete(key)
    record(key, outcome, "abandoned", "ineligible", dest)
    return
  }
  const sendTo = adsTarget(outcome)
  const ads = dest === "ads" && sendTo ? { sendTo, transactionId: env.conversion_token as string | null } : undefined
  if (dest === "meta" ? pushMetaLead(metaPixel, env.conversion_token) : pushTo(dest, env, ads)) {
    if (dest === "meta") metaDispatched.add(key)
    setMarker(key)
    inFlight.delete(key)
    record(key, outcome, "dispatched", undefined, dest)
    return
  }
  if (attempt < 20) {
    inFlight.set(key, window.setTimeout(() => dispatch(key, dest, outcome, recordId, env, attempt + 1, epoch, metaPixel), 500))
    return
  }
  inFlight.delete(key)
  record(key, outcome, "abandoned", "provider_not_ready", dest)
}

/* -------------------------------------------------------------- intake */

export type IntakeResult =
  | { outcome: "received" | "duplicate"; id: string; conversionToken: string | null }
  | { outcome: "dry_run"; id: null; conversionToken: null }

async function postJson(url: string, payload: Record<string, unknown>): Promise<IntakeResult> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  })
  const json = (await res.json().catch(() => ({ ok: false }))) as {
    ok?: boolean
    outcome?: string
    id?: unknown
    conversionToken?: unknown
    error?: string
  }
  if (res.ok && json.outcome === "dry_run") return { outcome: "dry_run", id: null, conversionToken: null }
  if (res.ok && (json.outcome === "received" || json.outcome === "duplicate") && typeof json.id === "string" && json.id) {
    return {
      outcome: json.outcome,
      id: json.id,
      conversionToken: safeConversionToken(json.conversionToken),
    }
  }
  throw new Error(json.error || "Something went wrong. Please try again.")
}

/** One UUID per form instance, reused by every retry so the server dedupes it. */
export function newSubmissionId(): string {
  const c = globalThis.crypto as Crypto
  if (typeof c.randomUUID === "function") return c.randomUUID()
  const b = new Uint8Array(16)
  c.getRandomValues(b)
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("")
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

/** Fields every website intake request carries besides the form's own data. */
export function intakeEnvelope(submissionId: string) {
  return {
    submissionId,
    submitPath: typeof window !== "undefined" ? window.location.pathname : null,
    attribution: getAttribution(),
  }
}

export function submitAppointment(payload: Record<string, unknown>) {
  return postJson("/api/public/appointments", payload)
}

export function submitLead(payload: Record<string, unknown>) {
  return postJson("/api/public/leads", payload)
}
