/**
 * Knowledge centre tags for articles. Pure, so the editor, public pages and
 * tests share one set of rules. Stored inside the article's `content` JSON
 * (as `content.knowledge`) because the publish function copies `content`
 * whole, which avoids a schema and RPC change.
 */

export type KnowledgeKind = "guide" | "case_study"

export const TAG_FIELDS = ["models", "engines", "transmissions", "symptoms", "faultCodes", "repairs", "maintenance", "systems"] as const
export type TagField = (typeof TAG_FIELDS)[number]

export interface ArticleKnowledge {
  kind: KnowledgeKind
  /** Drafted with AI help. Shown publicly; publishing still needs a named technical review. */
  aiAssisted: boolean
  models: string[]
  engines: string[]
  transmissions: string[]
  symptoms: string[]
  faultCodes: string[]
  repairs: string[]
  maintenance: string[]
  systems: string[]
  videoUrl: string
}

/** URL query parameter for each tag field on /knowledge. */
export const TAG_PARAM: Record<TagField, string> = {
  models: "model",
  engines: "engine",
  transmissions: "transmission",
  symptoms: "symptom",
  faultCodes: "code",
  repairs: "repair",
  maintenance: "maintenance",
  systems: "system",
}

export const TAG_LABEL: Record<"en" | "ar", Record<TagField, string>> = {
  en: {
    models: "Model and generation",
    engines: "Engine",
    transmissions: "Transmission",
    symptoms: "Symptoms",
    faultCodes: "Fault codes",
    repairs: "Repairs",
    maintenance: "Maintenance",
    systems: "Parts and systems",
  },
  ar: {
    models: "الموديل والجيل",
    engines: "المحرك",
    transmissions: "ناقل الحركة",
    symptoms: "الأعراض",
    faultCodes: "رموز الأعطال",
    repairs: "الإصلاحات",
    maintenance: "الصيانة",
    systems: "القطع والأنظمة",
  },
}

export const MAX_TAGS = 20
export const MAX_TAG_CHARS = 60
const FAULT_CODE = /^[PCBU][0-9A-F]{4}$/

export const emptyKnowledge = (): ArticleKnowledge => ({
  kind: "guide",
  aiAssisted: false,
  models: [],
  engines: [],
  transmissions: [],
  symptoms: [],
  faultCodes: [],
  repairs: [],
  maintenance: [],
  systems: [],
  videoUrl: "",
})

export const isFaultCode = (v: string) => FAULT_CODE.test(v)

/** Trims, caps length/count and removes case-insensitive duplicates. Fault codes keep only valid OBD-II codes. */
export function cleanTags(values: unknown, field: TagField): string[] {
  if (!Array.isArray(values)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const v of values) {
    if (typeof v !== "string") continue
    let t = v.replace(/\s+/g, " ").trim().slice(0, MAX_TAG_CHARS)
    if (field === "faultCodes") {
      t = t.toUpperCase()
      if (!isFaultCode(t)) continue
    }
    const key = t.toLowerCase()
    if (!t || seen.has(key)) continue
    seen.add(key)
    out.push(t)
    if (out.length >= MAX_TAGS) break
  }
  return out
}

/** "B58, N55\nS58" -> ["B58", "N55", "S58"] */
export const parseTagInput = (text: string, field: TagField) => cleanTags(text.split(/[,\n]/), field)

export function knowledgeFrom(raw: unknown): ArticleKnowledge {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
  const k = emptyKnowledge()
  k.kind = r.kind === "case_study" ? "case_study" : "guide"
  k.aiAssisted = r.aiAssisted === true
  for (const f of TAG_FIELDS) k[f] = cleanTags(r[f], f)
  k.videoUrl = typeof r.videoUrl === "string" ? r.videoUrl.trim().slice(0, 300) : ""
  return k
}

export const hasTags = (k: ArticleKnowledge) => TAG_FIELDS.some((f) => k[f].length > 0)

/** Privacy-friendly embed URL for a YouTube or Vimeo link; null for anything else. */
export function videoEmbedUrl(url: string): string | null {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return null
  }
  if (u.protocol !== "https:") return null
  const host = u.hostname.replace(/^www\./, "").replace(/^m\./, "")
  const id = (v: string | null | undefined, re: RegExp) => (v && re.test(v) ? v : null)
  const yt = /^[A-Za-z0-9_-]{11}$/
  if (host === "youtube.com") {
    const v = u.pathname === "/watch" ? u.searchParams.get("v") : u.pathname.match(/^\/(?:shorts|embed)\/([^/]+)/)?.[1]
    const ok = id(v, yt)
    return ok ? `https://www.youtube-nocookie.com/embed/${ok}` : null
  }
  if (host === "youtu.be") {
    const ok = id(u.pathname.slice(1), yt)
    return ok ? `https://www.youtube-nocookie.com/embed/${ok}` : null
  }
  if (host === "vimeo.com") {
    const ok = id(u.pathname.slice(1), /^\d{6,12}$/)
    return ok ? `https://player.vimeo.com/video/${ok}` : null
  }
  return null
}

/** Extra publish rules for knowledge content. Case studies must be real workshop work, not illustrations. */
export function knowledgeIssues(a: { knowledge: ArticleKnowledge; coverUrl: string | null; coverIllustrative: boolean }): string[] {
  const k = a.knowledge
  const issues: string[] = []
  if (k.videoUrl && !videoEmbedUrl(k.videoUrl)) issues.push("Video must be an https YouTube or Vimeo link.")
  if (k.kind === "case_study") {
    if (!a.coverUrl || a.coverIllustrative) issues.push("Case studies need a real workshop photo as the cover, not an illustrative image.")
    if (k.symptoms.length + k.faultCodes.length + k.repairs.length === 0)
      issues.push("Case studies must record at least one symptom, fault code or repair from the actual job.")
  }
  return issues
}

export interface KnowledgeFilters {
  brand?: string
  kind?: KnowledgeKind
  tags: Partial<Record<TagField, string>>
}

export function readKnowledgeFilters(sp: Record<string, string | string[] | undefined>): KnowledgeFilters {
  const one = (v: string | string[] | undefined) => ((Array.isArray(v) ? v[0] : v) ?? "").trim().slice(0, MAX_TAG_CHARS)
  const tags: KnowledgeFilters["tags"] = {}
  for (const f of TAG_FIELDS) {
    const v = one(sp[TAG_PARAM[f]])
    if (v) tags[f] = f === "faultCodes" ? v.toUpperCase() : v
  }
  const kind = one(sp.type)
  return {
    brand: one(sp.brand) || undefined,
    kind: kind === "case_study" || kind === "guide" ? kind : undefined,
    tags,
  }
}

type Taggable = { brandSlug: string | null; knowledge: ArticleKnowledge }

export function matchesKnowledge(a: Taggable, f: KnowledgeFilters): boolean {
  if (f.brand && a.brandSlug !== f.brand) return false
  if (f.kind && a.knowledge.kind !== f.kind) return false
  for (const field of TAG_FIELDS) {
    const want = f.tags[field]?.toLowerCase()
    if (want && !a.knowledge[field].some((t) => t.toLowerCase() === want)) return false
  }
  return true
}

/** Tag values with how many articles use them, most used first. */
export function facetCounts<T extends Taggable>(items: T[], field: TagField, limit = 12): { value: string; count: number }[] {
  const counts = new Map<string, { value: string; count: number }>()
  for (const a of items) {
    for (const t of a.knowledge[field]) {
      const key = t.toLowerCase()
      const cur = counts.get(key)
      if (cur) cur.count += 1
      else counts.set(key, { value: t, count: 1 })
    }
  }
  return [...counts.values()].sort((x, y) => y.count - x.count || x.value.localeCompare(y.value)).slice(0, limit)
}

export function knowledgeHref(lang: "en" | "ar", params: Record<string, string | undefined>): string {
  const qs = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v) qs.set(k, v)
  const s = qs.toString()
  return `${lang === "ar" ? "/ar" : ""}/knowledge${s ? `?${s}` : ""}`
}
