import { z } from "zod"
import {
  BASE_CURRENCY,
  COUNTRIES,
  COUNTRY_CODES,
  CURRENCY_CODES,
  LANGUAGES,
  LANGUAGE_CODES,
  countryInfo,
  currencyInfo,
  type CountryInfo,
  type CurrencyCode,
  type LanguageCode,
} from "./catalog"

/**
 * off         – hidden; requests from this country are not accepted.
 * enquiry     – visitors may send an international enquiry; no delivery promise.
 * operational – SWURX has confirmed delivery/service coverage.
 */
export type CountryStatus = "off" | "enquiry" | "operational"
export type MarketService = "parts" | "service" | "warranty"
export const MARKET_SERVICES: MarketService[] = ["parts", "service", "warranty"]

export interface CountrySettings {
  status: CountryStatus
  currency: CurrencyCode
  services: Record<MarketService, boolean>
  /** Owner-entered delivery estimate in days. null = not configured. */
  deliveryDays: number | null
  /** Owner-entered delivery fee in AED. null = quoted per order. */
  deliveryFeeAed: number | null
}

export interface RegionConfig {
  countries: Record<string, CountrySettings>
  currencies: CurrencyCode[]
  languages: LanguageCode[]
  /** AED value of one unit of each currency, entered by the owner. Missing = do not convert. */
  fxRates: Partial<Record<CurrencyCode, number>>
  updatedAt: string
  updatedBy: string
}

const countrySchema = z.object({
  status: z.enum(["off", "enquiry", "operational"]),
  currency: z.enum(CURRENCY_CODES as [CurrencyCode, ...CurrencyCode[]]),
  services: z.object({ parts: z.boolean(), service: z.boolean(), warranty: z.boolean() }),
  deliveryDays: z.number().int().min(0).max(90).nullable(),
  deliveryFeeAed: z.number().min(0).max(100_000).nullable(),
})

export const RegionConfigSchema = z.object({
  countries: z.record(z.string(), countrySchema),
  currencies: z.array(z.enum(CURRENCY_CODES as [CurrencyCode, ...CurrencyCode[]])).min(1).max(CURRENCY_CODES.length),
  languages: z.array(z.enum(LANGUAGE_CODES as [LanguageCode, ...LanguageCode[]])).min(1).max(LANGUAGE_CODES.length),
  fxRates: z.record(z.string(), z.number().positive().max(100).nullable()),
})

export class RegionConfigError extends Error {}

function defaultCountry(c: CountryInfo): CountrySettings {
  const isHome = c.code === "AE"
  return {
    status: isHome ? "operational" : "off",
    currency: isHome ? "AED" : c.localCurrency,
    services: { parts: isHome, service: isHome, warranty: isHome },
    deliveryDays: null,
    deliveryFeeAed: null,
  }
}

export function defaultRegionConfig(): RegionConfig {
  return {
    countries: Object.fromEntries(COUNTRIES.map((c) => [c.code, defaultCountry(c)])),
    currencies: ["AED"],
    languages: ["en", "ar"],
    fxRates: {},
    updatedAt: "2026-12-01T00:00:00.000Z",
    updatedBy: "system",
  }
}

/** Validates owner input and returns the new config. Throws RegionConfigError with a plain message. */
export function validateRegionConfig(raw: unknown, actorName: string, now = new Date()): RegionConfig {
  const input = RegionConfigSchema.parse(raw)

  const unknownCountry = Object.keys(input.countries).find((code) => !COUNTRY_CODES.includes(code))
  if (unknownCountry) throw new RegionConfigError(`Unknown country: ${unknownCountry}.`)

  const currencies = Array.from(new Set<CurrencyCode>([BASE_CURRENCY, ...input.currencies]))
  const languages = Array.from(new Set(input.languages))
  for (const code of languages) {
    const lang = LANGUAGES.find((l) => l.code === code)
    if (!lang?.translated) throw new RegionConfigError(`${lang?.name ?? code} can't be switched on yet: the website has no translation for it.`)
  }

  const fxRates: Partial<Record<CurrencyCode, number>> = {}
  for (const [code, rate] of Object.entries(input.fxRates)) {
    if (!currencyInfo(code)) throw new RegionConfigError(`Unknown currency: ${code}.`)
    if (code !== BASE_CURRENCY && rate != null) fxRates[code as CurrencyCode] = rate
  }

  const countries: Record<string, CountrySettings> = {}
  for (const info of COUNTRIES) {
    const c = input.countries[info.code] ?? defaultCountry(info)
    if (c.status !== "off" && !currencies.includes(c.currency)) {
      throw new RegionConfigError(`${info.name.en} uses ${c.currency}, which is switched off. Turn the currency on first.`)
    }
    if (c.currency !== BASE_CURRENCY && c.status !== "off" && fxRates[c.currency] == null) {
      throw new RegionConfigError(`${info.name.en} shows prices in ${c.currency}. Enter an AED exchange rate for it, or show AED.`)
    }
    if (c.status === "operational" && !MARKET_SERVICES.some((s) => c.services[s])) {
      throw new RegionConfigError(`${info.name.en} is marked operational but has no services on.`)
    }
    countries[info.code] = c.status === "off"
      ? { ...c, services: { parts: false, service: false, warranty: false } }
      : c
  }

  return { countries, currencies, languages, fxRates, updatedAt: now.toISOString(), updatedBy: actorName }
}

export interface CountryAvailability {
  code: string
  status: CountryStatus
  /** True only when the owner has confirmed coverage. Enquiry countries never promise delivery. */
  confirmedDelivery: boolean
  acceptsEnquiries: boolean
  services: Record<MarketService, boolean>
  currency: CurrencyCode
  deliveryDays: number | null
}

export function countryAvailability(config: RegionConfig, code: string | null | undefined): CountryAvailability | null {
  if (!code) return null
  const info = countryInfo(code)
  const c = info ? config.countries[info.code] : undefined
  if (!info || !c) return null
  return {
    code: info.code,
    status: c.status,
    confirmedDelivery: c.status === "operational",
    acceptsEnquiries: c.status !== "off",
    services: c.status === "operational" ? c.services : { parts: c.services.parts, service: false, warranty: false },
    currency: c.currency,
    deliveryDays: c.status === "operational" ? c.deliveryDays : null,
  }
}

export interface DisplayPrice {
  text: string
  currency: CurrencyCode
  /** True when converted from AED with an owner-entered rate; must be labelled "approx.". */
  converted: boolean
}

/** Formats an AED amount for display. Falls back to AED when the currency is off or has no rate. */
export function displayPrice(config: RegionConfig, amountAed: number, currency: CurrencyCode, locale = "en"): DisplayPrice {
  const rate = config.fxRates[currency]
  const usable = currency !== BASE_CURRENCY && config.currencies.includes(currency) && rate != null && rate > 0
  const target = usable ? currency : BASE_CURRENCY
  const amount = usable ? amountAed / (rate as number) : amountAed
  const decimals = currencyInfo(target)?.decimals ?? 2
  const text = new Intl.NumberFormat(locale === "ar" ? "ar-AE" : "en-AE", {
    style: "currency",
    currency: target,
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(amount)
  return { text, currency: target, converted: usable }
}
