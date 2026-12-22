import "server-only"
import { decodeVin } from "@/lib/actions-vin"
import type { VinDecoderProvider } from "./types"

/** Adapter over the CRM's existing CarsXE VIN decoder (uses paid credits per call). */
export const carsxeVinDecoder: VinDecoderProvider = {
  id: "carsxe",
  isConfigured: () => !!process.env.CARSXE_API_KEY,
  async decode(vin) {
    const res = await decodeVin(vin)
    if (!res.ok) return { ok: false, provider: "carsxe", code: res.code, message: res.error }
    const d = res.data
    return {
      ok: true,
      provider: "carsxe",
      fetchedAt: new Date().toISOString(),
      data: { vin: d.vin, make: d.make, model: d.model, year: d.year, engine: d.engine, trim: d.trim },
    }
  },
}
