import type { Confidence, PartQuality, Provenance } from "./types"
import { QUOTES, REQUESTS, state } from "./demo-store"

/**
 * Demonstration catalog standing in for licensed VIN-decode and EPC catalog
 * providers. Every response carries provenance; in production these functions
 * are replaced by the licensed provider adapters and nothing here is used.
 */
const DEMO_SOURCE = (label: string, confidence: Confidence = "medium"): Provenance => ({ kind: "demo", label: `Demo dataset — ${label}`, confidence, checkedAt: null })

const VEHICLES: Record<string, { make: string; model: string; year: number; engine: string; body: string }> = {
  JTMHV05J804: { make: "Toyota", model: "Land Cruiser 200", year: 2019, engine: "1VD-FTV", body: "SUV" },
  WDD2050401F: { make: "Mercedes-Benz", model: "C 200 (W205)", year: 2018, engine: "M274.920", body: "Saloon" },
  JN1TANZ62U0: { make: "Nissan", model: "Patrol Y62", year: 2020, engine: "VK56VD", body: "SUV" },
}

interface CatalogPart {
  oem: string
  description: string
  brand: string
  fits: { make: string; models: string[]; engines: string[]; years: [number, number] }
  supersededBy: string | null
  alternatives: { partNumber: string; brand: string; quality: PartQuality }[]
}

const PARTS: CatalogPart[] = [
  { oem: "04465-60320", description: "Front brake pad set", brand: "Toyota", fits: { make: "Toyota", models: ["Land Cruiser 200"], engines: ["1VD-FTV", "1UR-FE"], years: [2016, 2021] }, supersededBy: "04465-60330", alternatives: [{ partNumber: "0 986 494 xxx", brand: "Bosch", quality: "oem_supplier" }, { partNumber: "GDB3459", brand: "TRW", quality: "aftermarket" }] },
  { oem: "04465-60330", description: "Front brake pad set (revised compound)", brand: "Toyota", fits: { make: "Toyota", models: ["Land Cruiser 200"], engines: ["1VD-FTV", "1UR-FE"], years: [2016, 2021] }, supersededBy: null, alternatives: [] },
  { oem: "A2742000800", description: "Water pump", brand: "Mercedes-Benz", fits: { make: "Mercedes-Benz", models: ["C 200 (W205)", "E 200 (W213)"], engines: ["M274.920"], years: [2015, 2020] }, supersededBy: null, alternatives: [{ partNumber: "WP-274", brand: "Pierburg", quality: "oem_supplier" }] },
  { oem: "15208-65F0E", description: "Oil filter", brand: "Nissan", fits: { make: "Nissan", models: ["Patrol Y62"], engines: ["VK56VD"], years: [2010, 2024] }, supersededBy: null, alternatives: [{ partNumber: "W 67/1", brand: "MANN", quality: "aftermarket" }] },
]

export function decodeVin(vin: string) {
  const clean = vin.trim().toUpperCase()
  if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(clean)) return { ok: false as const, error: "A VIN has 17 characters and never contains I, O or Q." }
  const v = VEHICLES[clean.slice(0, 11)]
  if (!v) return { ok: false as const, error: "Not found in the demonstration dataset. A licensed VIN provider is required for real decoding.", source: DEMO_SOURCE("VIN prefix table", "none") }
  return { ok: true as const, vehicle: v, source: DEMO_SOURCE("VIN prefix table") }
}

export function lookupPart(oem: string) {
  const norm = oem.replace(/\s/g, "").toUpperCase()
  const p = PARTS.find((x) => x.oem.replace(/\s/g, "").toUpperCase() === norm)
  if (!p) return { found: false as const, note: "Part number not in the catalog. Do not assume it exists — confirm with an authorized catalog.", source: DEMO_SOURCE("catalog", "none") }
  const chain: string[] = [p.oem]
  let cur = p
  while (cur.supersededBy) {
    const next = PARTS.find((x) => x.oem === cur.supersededBy)
    chain.push(cur.supersededBy)
    if (!next || chain.length > 6) break
    cur = next
  }
  return { found: true as const, part: { oem: p.oem, description: p.description, brand: p.brand, fits: p.fits }, supersessionChain: chain, current: chain[chain.length - 1], source: DEMO_SOURCE("catalog") }
}

export function checkCompatibility(oem: string, vin: string) {
  const part = PARTS.find((x) => x.oem === oem.trim())
  const veh = decodeVin(vin)
  if (!part || !veh.ok) return { verdict: "unknown" as const, reason: !part ? "Part not in catalog" : "Vehicle could not be decoded", confidence: "none" as Confidence }
  const v = veh.vehicle
  const issues: string[] = []
  if (part.fits.make !== v.make) issues.push(`Make mismatch (part for ${part.fits.make})`)
  if (!part.fits.models.includes(v.model)) issues.push(`Model ${v.model} not listed`)
  if (!part.fits.engines.includes(v.engine)) issues.push(`Engine ${v.engine} not listed`)
  if (v.year < part.fits.years[0] || v.year > part.fits.years[1]) issues.push(`Year ${v.year} outside ${part.fits.years[0]}–${part.fits.years[1]}`)
  return {
    verdict: issues.length ? ("likely_incorrect" as const) : ("listed_compatible" as const),
    issues,
    confidence: issues.length ? ("high" as Confidence) : ("medium" as Confidence),
    note: "Catalog listing only. Physical fitment must be confirmed by a technician before installation.",
    source: DEMO_SOURCE("catalog fitment table"),
  }
}

export function findAlternatives(oem: string) {
  const part = PARTS.find((x) => x.oem === oem.trim())
  if (!part) return { found: false as const }
  const quotes = QUOTES.filter((q) => q.partNumber === oem || part.alternatives.some((a) => a.partNumber === q.partNumber))
  return {
    found: true as const,
    genuine: { partNumber: part.oem, brand: part.brand },
    alternatives: part.alternatives,
    liveQuotes: quotes.length,
    note: "Alternatives are cross-references, not guaranteed equivalents. Confirm specification before ordering.",
    source: DEMO_SOURCE("cross-reference table"),
  }
}

export function priceHistory(partNumber: string) {
  const txns = state().transactions.filter((t) => t.partNumber === partNumber)
  const quotes = QUOTES.filter((q) => q.partNumber === partNumber)
  const prices = [...txns.map((t) => t.cost), ...quotes.map((q) => q.price)].filter((n) => n > 0).sort((a, b) => a - b)
  if (prices.length === 0) return { found: false as const, note: "No purchase history for this part." }
  const median = prices[Math.floor(prices.length / 2)]
  return {
    found: true as const,
    samples: prices.length,
    min: prices[0],
    median,
    max: prices[prices.length - 1],
    suggestedTargetOffer: Math.round(median * 0.95),
    confidence: (prices.length >= 5 ? "medium" : "low") as Confidence,
    source: DEMO_SOURCE("historical purchases"),
  }
}

export function predictParts(vin: string) {
  const reqs = REQUESTS.filter((r) => r.vin === vin.trim().toUpperCase())
  const veh = decodeVin(vin)
  const base = veh.ok ? PARTS.filter((p) => p.fits.make === veh.vehicle.make && p.fits.models.includes(veh.vehicle.model) && !p.supersededBy) : []
  return {
    serviceHistoryRequests: reqs.map((r) => r.description),
    likelyNext: base.map((p) => ({ oem: p.oem, description: p.description })),
    confidence: "low" as Confidence,
    note: "Prediction from demo service history. Production uses CRM job history for this VIN.",
    source: DEMO_SOURCE("service history"),
  }
}
