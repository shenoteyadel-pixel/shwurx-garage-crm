import { defaultRegionConfig, type RegionConfig } from "./config"

/**
 * Preview-only store, held in server memory like the marketplace store.
 * It never writes to the CRM database; a database table is required before
 * production (see the release checklist).
 */
const g = globalThis as unknown as { __swurxRegions?: RegionConfig }

export function regionConfig(): RegionConfig {
  if (!g.__swurxRegions) g.__swurxRegions = defaultRegionConfig()
  return g.__swurxRegions
}

export function setRegionConfig(next: RegionConfig) {
  g.__swurxRegions = next
}
