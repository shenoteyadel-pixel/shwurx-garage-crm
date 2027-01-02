/** A CRM lead row with the attribution fields the public intake routes store in `metadata`. */
export interface LeadAttributionRow {
  source: string | null
  kind: string | null
  utm_source: string | null
  landing: string | null
  from_path: string | null
  submit_path: string | null
}

export function leadKindLabel(kind: string | null): string {
  return kind === "parts_request" ? "parts request" : "enquiry"
}

export function leadSourceLabel(row: Pick<LeadAttributionRow, "source" | "kind">): string {
  return `${(row.source || "unknown").replace(/_/g, " ")} · ${leadKindLabel(row.kind)}`
}

export function leadCampaign(row: Pick<LeadAttributionRow, "utm_source">): string {
  const s = row.utm_source?.trim().toLowerCase()
  return s ? s.slice(0, 60) : "no campaign tag"
}

/** First page the visitor landed on, falling back to the page before the form, then the form page. */
export function leadEntryPath(row: Pick<LeadAttributionRow, "landing" | "from_path" | "submit_path">): string | null {
  for (const p of [row.landing, row.from_path, row.submit_path]) {
    if (typeof p === "string" && p.startsWith("/")) return p
  }
  return null
}

export function entryPageGroup(path: string | null): string {
  if (!path) return "Unknown"
  const p = path.split(/[?#]/)[0].replace(/^\/ar(?=\/|$)/, "") || "/"
  if (p === "/") return "Home"
  if (/^\/faults(\/|$)/.test(p)) return "Fault guides"
  if (/^\/brands\/[^/]+\/models\/[^/]+/.test(p)) return "Model guides"
  if (/^\/brands(\/|$)/.test(p)) return "Brand pages"
  if (/^\/services(\/|$)/.test(p)) return "Service pages"
  if (/^\/spare-parts(\/|$)/.test(p)) return "Spare parts"
  if (/^\/(book|appointment)(\/|$)/.test(p)) return "Booking"
  return "Other pages"
}
