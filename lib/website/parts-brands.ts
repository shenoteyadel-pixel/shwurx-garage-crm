import { MODEL_SUGGESTIONS } from "@/lib/vehicle"

type LocalizedName = { en: string; ar: string }
type SiteBrand = { slug: string; visible: boolean; name: LocalizedName; models: { name: string }[] }

export type PartsBrandOption = { slug: string; name: string; models: string[] }

/**
 * Brands customers can request parts for even when the website has no brand
 * page for them. Website brands always win when the same slug exists, so the
 * owner's edited content is never overridden.
 */
const EXTRA_PART_BRANDS: { slug: string; name: LocalizedName; models: string[] }[] = [
  { slug: "bmw", name: { en: "BMW", ar: "بي إم دبليو" }, models: MODEL_SUGGESTIONS.BMW },
  { slug: "volkswagen", name: { en: "Volkswagen", ar: "فولكس فاجن" }, models: ["Touareg", "Tiguan", "Teramont", "Golf", "Golf R", "Passat", "Arteon", "ID.4"] },
  { slug: "land-rover", name: { en: "Land Rover", ar: "لاند روفر" }, models: MODEL_SUGGESTIONS["Land Rover"] },
  { slug: "mini", name: { en: "MINI", ar: "ميني" }, models: ["Cooper", "Countryman", "Clubman", "John Cooper Works"] },
  { slug: "jaguar", name: { en: "Jaguar", ar: "جاكوار" }, models: ["F-Pace", "E-Pace", "XF", "XJ", "F-Type", "I-Pace"] },
  { slug: "toyota", name: { en: "Toyota", ar: "تويوتا" }, models: MODEL_SUGGESTIONS.Toyota },
  { slug: "lexus", name: { en: "Lexus", ar: "لكزس" }, models: MODEL_SUGGESTIONS.Lexus },
  { slug: "nissan", name: { en: "Nissan", ar: "نيسان" }, models: MODEL_SUGGESTIONS.Nissan },
]

function extras(siteBrands: SiteBrand[]) {
  // Only visible site brands replace an extra; hiding a brand page must not remove it from parts requests.
  const taken = new Set(siteBrands.filter((b) => b.visible).map((b) => b.slug))
  return EXTRA_PART_BRANDS.filter((b) => !taken.has(b.slug))
}

export function partsBrandOptions(siteBrands: SiteBrand[], lang: "en" | "ar"): PartsBrandOption[] {
  const site = siteBrands
    .filter((b) => b.visible)
    .map((b) => ({ slug: b.slug, name: b.name[lang] || b.name.en, models: b.models.map((m) => m.name) }))
  const more = extras(siteBrands).map((b) => ({ slug: b.slug, name: b.name[lang], models: b.models }))
  return [...site, ...more].sort((a, b) => a.name.localeCompare(b.name, lang))
}

/** Server-side lookup: only visible website brands or the fixed list above are accepted. */
export function findPartsBrand(siteBrands: SiteBrand[], slug: string): { slug: string; nameEn: string } | null {
  const site = siteBrands.find((b) => b.slug === slug && b.visible)
  if (site) return { slug: site.slug, nameEn: site.name.en }
  const extra = extras(siteBrands).find((b) => b.slug === slug)
  return extra ? { slug: extra.slug, nameEn: extra.name.en } : null
}
