import "server-only"
import type { PartsCatalogProvider, PartsQuery, ProviderResult, CatalogPart, VinDecodeData, VinDecoderProvider } from "./types"
import { carsxeVinDecoder } from "./carsxe"

/**
 * Server-only registry. Add a licensed catalog provider by implementing
 * `PartsCatalogProvider` in its own file and listing it here; select it with
 * `PARTS_CATALOG_PROVIDER=<id>`. With no provider selected, every search
 * returns `unconfigured` so no parts data is ever invented.
 */
const CATALOG_PROVIDERS: PartsCatalogProvider[] = []
const VIN_PROVIDERS: VinDecoderProvider[] = [carsxeVinDecoder]

export function activeCatalogProvider(): PartsCatalogProvider | null {
  const id = process.env.PARTS_CATALOG_PROVIDER?.trim()
  if (!id) return null
  const p = CATALOG_PROVIDERS.find((x) => x.id === id)
  return p && p.isConfigured() ? p : null
}

export function activeVinDecoder(): VinDecoderProvider | null {
  const id = process.env.VIN_DECODER_PROVIDER?.trim() || "carsxe"
  const p = VIN_PROVIDERS.find((x) => x.id === id)
  return p && p.isConfigured() ? p : null
}

export async function searchCatalog(query: PartsQuery): Promise<ProviderResult<CatalogPart[]>> {
  const p = activeCatalogProvider()
  if (!p) return { ok: false, provider: null, code: "unconfigured", message: "No licensed parts catalog is connected." }
  return p.search(query)
}

export async function decodeVinWithProvider(vin: string): Promise<ProviderResult<VinDecodeData>> {
  const p = activeVinDecoder()
  if (!p) return { ok: false, provider: null, code: "unconfigured", message: "No VIN decoding provider is connected." }
  return p.decode(vin)
}

export function integrationStatus() {
  return {
    catalog: activeCatalogProvider()?.id ?? null,
    vin: activeVinDecoder()?.id ?? null,
  }
}
