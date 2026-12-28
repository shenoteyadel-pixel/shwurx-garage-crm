/**
 * Reference list of markets SWURX may serve. Being listed here does NOT mean
 * SWURX operates there: availability is decided only by the owner-controlled
 * region config (see ./config.ts), which defaults every country except the
 * UAE to "off".
 *
 * VAT figures are published standard rates kept for reference only. They are
 * never applied to an invoice automatically and must be confirmed with a tax
 * adviser before a country is switched to "operational".
 */

export type CurrencyCode = "AED" | "SAR" | "QAR" | "KWD" | "OMR" | "BHD" | "GBP" | "EUR" | "USD"
export type LanguageCode = "en" | "ar" | "de" | "fr"
export type RegionGroup = "gcc" | "europe" | "north_america"

export interface CountryInfo {
  code: string
  name: { en: string; ar: string }
  group: RegionGroup
  localCurrency: CurrencyCode
  languages: LanguageCode[]
  /** Published standard VAT / GST rate in percent. null = no single national rate (e.g. USA state sales tax). */
  standardVatPct: number | null
  /** Steering side of most vehicles sold locally; affects some part fitments. */
  driveSide: "left" | "right"
  /** Common vehicle specification label used by importers. */
  vehicleSpec: "GCC" | "UK" | "EU" | "US"
}

export const COUNTRIES: CountryInfo[] = [
  { code: "AE", name: { en: "United Arab Emirates", ar: "الإمارات العربية المتحدة" }, group: "gcc", localCurrency: "AED", languages: ["ar", "en"], standardVatPct: 5, driveSide: "left", vehicleSpec: "GCC" },
  { code: "SA", name: { en: "Saudi Arabia", ar: "المملكة العربية السعودية" }, group: "gcc", localCurrency: "SAR", languages: ["ar", "en"], standardVatPct: 15, driveSide: "left", vehicleSpec: "GCC" },
  { code: "QA", name: { en: "Qatar", ar: "قطر" }, group: "gcc", localCurrency: "QAR", languages: ["ar", "en"], standardVatPct: 0, driveSide: "left", vehicleSpec: "GCC" },
  { code: "KW", name: { en: "Kuwait", ar: "الكويت" }, group: "gcc", localCurrency: "KWD", languages: ["ar", "en"], standardVatPct: 0, driveSide: "left", vehicleSpec: "GCC" },
  { code: "OM", name: { en: "Oman", ar: "عُمان" }, group: "gcc", localCurrency: "OMR", languages: ["ar", "en"], standardVatPct: 5, driveSide: "left", vehicleSpec: "GCC" },
  { code: "BH", name: { en: "Bahrain", ar: "البحرين" }, group: "gcc", localCurrency: "BHD", languages: ["ar", "en"], standardVatPct: 10, driveSide: "left", vehicleSpec: "GCC" },
  { code: "GB", name: { en: "United Kingdom", ar: "المملكة المتحدة" }, group: "europe", localCurrency: "GBP", languages: ["en"], standardVatPct: 20, driveSide: "right", vehicleSpec: "UK" },
  { code: "DE", name: { en: "Germany", ar: "ألمانيا" }, group: "europe", localCurrency: "EUR", languages: ["de", "en"], standardVatPct: 19, driveSide: "left", vehicleSpec: "EU" },
  { code: "FR", name: { en: "France", ar: "فرنسا" }, group: "europe", localCurrency: "EUR", languages: ["fr", "en"], standardVatPct: 20, driveSide: "left", vehicleSpec: "EU" },
  { code: "NL", name: { en: "Netherlands", ar: "هولندا" }, group: "europe", localCurrency: "EUR", languages: ["en"], standardVatPct: 21, driveSide: "left", vehicleSpec: "EU" },
  { code: "US", name: { en: "United States", ar: "الولايات المتحدة" }, group: "north_america", localCurrency: "USD", languages: ["en"], standardVatPct: null, driveSide: "left", vehicleSpec: "US" },
]

export interface CurrencyInfo {
  code: CurrencyCode
  name: string
  decimals: number
}

export const CURRENCIES: CurrencyInfo[] = [
  { code: "AED", name: "UAE dirham", decimals: 2 },
  { code: "SAR", name: "Saudi riyal", decimals: 2 },
  { code: "QAR", name: "Qatari riyal", decimals: 2 },
  { code: "KWD", name: "Kuwaiti dinar", decimals: 3 },
  { code: "OMR", name: "Omani rial", decimals: 3 },
  { code: "BHD", name: "Bahraini dinar", decimals: 3 },
  { code: "GBP", name: "Pound sterling", decimals: 2 },
  { code: "EUR", name: "Euro", decimals: 2 },
  { code: "USD", name: "US dollar", decimals: 2 },
]

/** All prices are stored in AED; other currencies are display-only conversions. */
export const BASE_CURRENCY: CurrencyCode = "AED"

export interface LanguageInfo {
  code: LanguageCode
  name: string
  dir: "ltr" | "rtl"
  /** True only when a full website dictionary exists for this language. */
  translated: boolean
}

export const LANGUAGES: LanguageInfo[] = [
  { code: "en", name: "English", dir: "ltr", translated: true },
  { code: "ar", name: "العربية (Arabic)", dir: "rtl", translated: true },
  { code: "de", name: "Deutsch (German)", dir: "ltr", translated: false },
  { code: "fr", name: "Français (French)", dir: "ltr", translated: false },
]

export const COUNTRY_CODES = COUNTRIES.map((c) => c.code)
export const CURRENCY_CODES = CURRENCIES.map((c) => c.code)
export const LANGUAGE_CODES = LANGUAGES.map((l) => l.code)

export function countryInfo(code: string): CountryInfo | undefined {
  return COUNTRIES.find((c) => c.code === code.toUpperCase())
}

export function currencyInfo(code: string): CurrencyInfo | undefined {
  return CURRENCIES.find((c) => c.code === code)
}
