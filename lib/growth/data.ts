import { createServiceClient } from "@/lib/supabase/server"
import { getSessionContext } from "@/lib/rbac/context"
import { getPublishedDocumentStrict } from "@/lib/website/store"
import { effectiveAnalytics } from "@/lib/website/analytics-server"
import { entryPageGroup, leadCampaign, leadEntryPath, leadSourceLabel, type LeadAttributionRow } from "@/lib/growth/attribution"

/** Owners and admins (General Manager). Everyone else is denied. */
export const GROWTH_ROLES = ["owner", "general_manager"] as const

export function canViewGrowth(role: string | null | undefined, isActive = true): boolean {
  return isActive && !!role && (GROWTH_ROLES as readonly string[]).includes(role)
}

export const GROWTH_PERIODS = [7, 30, 90] as const
export type GrowthPeriod = (typeof GROWTH_PERIODS)[number]

export function parsePeriod(raw: unknown): GrowthPeriod {
  const n = Number(Array.isArray(raw) ? raw[0] : raw)
  return (GROWTH_PERIODS as readonly number[]).includes(n) ? (n as GrowthPeriod) : 30
}

interface EventRow {
  event_type: string
  session_id: string | null
  page_path: string | null
  referrer: string | null
  source: string | null
  device: string | null
  metadata: Record<string, unknown> | null
  created_at: string
}

export interface Ranked {
  label: string
  count: number
}

export type IntegrationState = "connected" | "ready" | "action" | "postponed"

export interface Integration {
  key: string
  name: string
  state: IntegrationState
  status: string
  steps: string[]
}

export interface GrowthData {
  days: GrowthPeriod
  since: string
  totalEvents: number
  truncated: boolean
  firstEventAt: string | null
  pageViews: number
  sessions: number
  formStarts: number
  /** Saved-form events from consenting visitors only. */
  leads: number
  /** All CRM enquiries and bookings created in the period, regardless of cookie consent. */
  crmLeads: number
  crmBookings: number
  crmBySource: Ranked[]
  /** Spare-parts requests; already included in crmLeads. */
  crmParts: number
  /** CRM enquiries by first-touch utm_source. */
  crmByCampaign: Ranked[]
  /** CRM enquiries by the page group the visitor first landed on. */
  crmByEntryPage: Ranked[]
  phoneClicks: number
  whatsappClicks: number
  ctaClicks: number
  daily: { date: string; views: number; leads: number }[]
  topPages: Ranked[]
  sources: Ranked[]
  devices: Ranked[]
  leadsByForm: Ranked[]
  integrations: Integration[]
}

const MAX_ROWS = 50_000
const PAGE = 1000

const SEARCH_HOSTS: [RegExp, string][] = [
  [/google\./, "Google"],
  [/bing\./, "Bing"],
  [/(facebook|fb)\./, "Facebook"],
  [/instagram\./, "Instagram"],
  [/(t\.co|twitter|x\.com)/, "X / Twitter"],
  [/tiktok\./, "TikTok"],
  [/(whatsapp|wa\.me)/, "WhatsApp"],
  [/yahoo\./, "Yahoo"],
  [/duckduckgo\./, "DuckDuckGo"],
  [/(chatgpt|openai)\./, "ChatGPT"],
]

function sourceOf(r: EventRow): string {
  if (r.source) return r.source.toLowerCase()
  if (!r.referrer) return "direct"
  try {
    const host = new URL(r.referrer).hostname.replace(/^www\./, "")
    if (/swurxauto\.com$|vercel\.app$|localhost/.test(host)) return "direct"
    for (const [re, name] of SEARCH_HOSTS) if (re.test(host)) return name
    return host
  } catch {
    return "direct"
  }
}

function rank(map: Map<string, number>, limit: number): Ranked[] {
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([label, count]) => ({ label, count }))
}

function bump(map: Map<string, number>, key: string) {
  map.set(key, (map.get(key) ?? 0) + 1)
}

const isLead = (t: string) => t.endsWith("_persisted")

async function loadIntegrations(): Promise<Integration[]> {
  let searchConsole = ""
  let ga4 = ""
  let gtm = ""
  try {
    const cfg = await effectiveAnalytics(await getPublishedDocumentStrict())
    searchConsole = cfg.searchConsoleToken
    ga4 = cfg.ga4Id
    gtm = cfg.gtmId
  } catch {
    /* config unavailable: show everything as needing action */
  }
  const bing = process.env.BING_SITE_VERIFICATION?.trim()

  return [
    {
      key: "gsc",
      name: "Google Search Console",
      state: searchConsole ? "ready" : "action",
      status: searchConsole ? "Verification tag is live. Reporting access not authorized yet." : "No verification tag set.",
      steps: [
        "Open search.google.com/search-console and add the property https://www.swurxauto.com.",
        searchConsole ? "Choose HTML tag verification and press Verify (the tag is already on the site)." : "Choose HTML tag, copy the code, and paste it in Website Control Center > Analytics.",
        "Go to Sitemaps and submit https://www.swurxauto.com/sitemap.xml.",
        "Add the business owner account as a Full user so reports can be connected here.",
      ],
    },
    {
      key: "ga4",
      name: "Google Analytics 4",
      state: ga4 || gtm ? "ready" : "action",
      status: ga4 || gtm ? `Tag installed${gtm ? ` via ${gtm}` : ""}. Reporting access not authorized yet.` : "No GA4 or Tag Manager ID set.",
      steps: [
        "In analytics.google.com, open Admin > Property access management.",
        "Confirm the owner account has Administrator access to the SHWURX property.",
        "Mark generate_lead, appointment_request_received, phone_click and whatsapp_click as Key events.",
      ],
    },
    {
      key: "bing",
      name: "Bing Webmaster Tools",
      state: bing ? "ready" : "action",
      status: bing ? "Verification code is set. Confirm it in Bing." : "Verification code not added yet.",
      steps: [
        "Open bing.com/webmasters and sign in.",
        "Choose Import from Google Search Console (fastest), or add the site manually.",
        "If adding manually, pick the HTML meta tag option and send us the content value so it can be set as BING_SITE_VERIFICATION.",
        "Submit https://www.swurxauto.com/sitemap.xml under Sitemaps.",
      ],
    },
    {
      key: "gbp",
      name: "Google Business Profile",
      state: "action",
      status: "Managed in Google. Not linked to this dashboard.",
      steps: [
        "Open business.google.com and confirm the Al Quoz workshop profile is verified.",
        "Set the website link to https://www.swurxauto.com and the booking link to /book.",
        "Check hours, phone, services and categories match the website.",
      ],
    },
    {
      key: "gmc",
      name: "Google Merchant Center",
      state: "postponed",
      status: "Postponed until spare parts have fixed public prices and stock status.",
      steps: ["No action needed now. It will be revisited when product pricing and availability are published."],
    },
  ]
}

/** Aggregates first-party website events. Returns null when the caller is not allowed. */
export async function loadGrowthData(days: GrowthPeriod): Promise<GrowthData | null> {
  const ctx = await getSessionContext()
  if (!ctx || !canViewGrowth(ctx.role, ctx.isActive)) return null
  return buildGrowthData(days)
}

/** Unauthenticated aggregation. Only call after an access check (see loadGrowthData). */
export async function buildGrowthData(days: GrowthPeriod): Promise<GrowthData> {
  const since = new Date(Date.now() - days * 86_400_000)
  since.setUTCHours(0, 0, 0, 0)
  const db = createServiceClient()

  const rows: EventRow[] = []
  let truncated = false
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db
      .from("website_events")
      .select("event_type,session_id,page_path,referrer,source,device,metadata,created_at")
      .gte("created_at", since.toISOString())
      .order("created_at", { ascending: true })
      .range(from, from + PAGE - 1)
    if (error) throw new Error("Could not load website events")
    rows.push(...((data ?? []) as EventRow[]))
    if (!data || data.length < PAGE) break
    if (rows.length >= MAX_ROWS) {
      truncated = true
      break
    }
  }

  const { data: first } = await db.from("website_events").select("created_at").order("created_at", { ascending: true }).limit(1)

  const crmSources = new Map<string, number>()
  const crmCampaigns = new Map<string, number>()
  const crmEntryPages = new Map<string, number>()
  let crmLeads = 0
  let crmBookings = 0
  let crmParts = 0
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    const { data, error, count } = await db
      .from("leads")
      .select(
        "source, kind:metadata->>kind, utm_source:metadata->first_touch->utm->>source, landing:metadata->first_touch->>landing_path, from_path:metadata->>from_path, submit_path:metadata->>submit_path",
        from === 0 ? { count: "exact" } : undefined,
      )
      .gte("created_at", since.toISOString())
      .order("created_at", { ascending: true })
      .range(from, from + PAGE - 1)
    if (error) throw new Error("Could not load leads")
    if (from === 0) crmLeads = count ?? 0
    for (const r of (data ?? []) as unknown as LeadAttributionRow[]) {
      if (r.kind === "parts_request") crmParts++
      bump(crmSources, leadSourceLabel(r))
      bump(crmCampaigns, leadCampaign(r))
      bump(crmEntryPages, entryPageGroup(leadEntryPath(r)))
    }
    if (!data || data.length < PAGE) break
  }
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    const { data, error, count } = await db
      .from("appointments")
      .select("source", from === 0 ? { count: "exact" } : undefined)
      .gte("created_at", since.toISOString())
      .order("created_at", { ascending: true })
      .range(from, from + PAGE - 1)
    if (error) throw new Error("Could not load appointments")
    if (from === 0) crmBookings = count ?? 0
    for (const r of (data ?? []) as { source: string | null }[]) {
      bump(crmSources, `${(r.source || "unknown").replace(/_/g, " ")} · booking`)
    }
    if (!data || data.length < PAGE) break
  }

  const sessions = new Set<string>()
  const pages = new Map<string, number>()
  const sources = new Map<string, number>()
  const devices = new Map<string, number>()
  const leadForms = new Map<string, number>()
  const dayViews = new Map<string, number>()
  const dayLeads = new Map<string, number>()
  const counts = new Map<string, number>()

  for (const r of rows) {
    bump(counts, r.event_type)
    const day = r.created_at.slice(0, 10)
    if (r.session_id) sessions.add(r.session_id)
    if (r.event_type === "page_view") {
      bump(pages, r.page_path || "/")
      bump(dayViews, day)
      bump(devices, r.device || "unknown")
      bump(sources, sourceOf(r))
    }
    if (isLead(r.event_type)) {
      bump(dayLeads, day)
      const ctxLabel = typeof r.metadata?.form_context === "string" ? (r.metadata.form_context as string) : r.event_type.replace(/_persisted$/, "")
      bump(leadForms, ctxLabel)
    }
  }

  const daily: GrowthData["daily"] = []
  for (let d = new Date(since); d.getTime() <= Date.now(); d.setUTCDate(d.getUTCDate() + 1)) {
    const key = d.toISOString().slice(0, 10)
    daily.push({ date: key, views: dayViews.get(key) ?? 0, leads: dayLeads.get(key) ?? 0 })
  }

  const c = (k: string) => counts.get(k) ?? 0
  return {
    days,
    since: since.toISOString(),
    totalEvents: rows.length,
    truncated,
    firstEventAt: first?.[0]?.created_at ?? null,
    pageViews: c("page_view"),
    sessions: sessions.size,
    formStarts: c("form_start"),
    leads: [...counts.entries()].filter(([k]) => isLead(k)).reduce((s, [, v]) => s + v, 0),
    crmLeads,
    crmBookings,
    crmBySource: rank(crmSources, 10),
    crmParts,
    crmByCampaign: rank(crmCampaigns, 8),
    crmByEntryPage: rank(crmEntryPages, 8),
    phoneClicks: c("phone_click"),
    whatsappClicks: c("whatsapp_click"),
    ctaClicks: c("cta_click"),
    daily,
    topPages: rank(pages, 8),
    sources: rank(sources, 8),
    devices: rank(devices, 4),
    leadsByForm: rank(leadForms, 6),
    integrations: await loadIntegrations(),
  }
}
