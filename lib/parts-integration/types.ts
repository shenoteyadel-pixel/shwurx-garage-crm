/**
 * Contracts for licensed third-party parts data. Every provider result says
 * where the data came from, so nothing on the site can show parts, fitment or
 * prices that did not come from a configured, licensed source.
 */

export type ProviderErrorCode = "unconfigured" | "invalid" | "not_found" | "quota" | "network" | "unlicensed"

export type ProviderResult<T> =
  | { ok: true; provider: string; data: T; fetchedAt: string }
  | { ok: false; provider: string | null; code: ProviderErrorCode; message: string }

export interface VinDecodeData {
  vin: string
  make: string | null
  model: string | null
  year: number | null
  engine: string | null
  trim: string | null
}

export interface PartsQuery {
  vin?: string | null
  partNumber?: string | null
  make?: string | null
  model?: string | null
  year?: number | null
  text?: string | null
}

export interface CatalogPart {
  partNumber: string
  description: string
  brand: string | null
  quality: "genuine" | "oe" | "aftermarket" | "used" | null
  /** Supersessions or interchangeable numbers reported by the provider. */
  alternates: string[]
  /** Provider list price. Never shown to customers without an approved catalog price. */
  listPrice: { amount: number; currency: string } | null
}

export interface VinDecoderProvider {
  readonly id: string
  isConfigured(): boolean
  decode(vin: string): Promise<ProviderResult<VinDecodeData>>
}

export interface PartsCatalogProvider {
  readonly id: string
  isConfigured(): boolean
  search(query: PartsQuery): Promise<ProviderResult<CatalogPart[]>>
}
