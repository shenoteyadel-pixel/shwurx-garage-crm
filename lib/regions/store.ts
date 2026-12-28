import "server-only"
import { cache } from "react"
import { createServiceClient } from "@/lib/supabase/server"
import { RegionConfigError, defaultRegionConfig, validateRegionConfig, type RegionConfig } from "./config"

export interface StoredRegionConfig {
  config: RegionConfig
  /** 0 = nothing saved yet. Sent back on save to detect someone else's newer save. */
  version: number
  /** false when scripts/095_region_settings.sql hasn't been applied. */
  tableReady: boolean
}

interface Row {
  config: unknown
  version: number
  updated_at: string
  updated_by_name: string | null
}

function isMissingTable(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false
  return err.code === "42P01" || err.code === "PGRST205" || /does not exist|could not find the table/i.test(err.message ?? "")
}

/** Re-checks stored JSON against today's rules, so an old or edited row can't break the site. */
function fromRow(row: Row): RegionConfig {
  try {
    return validateRegionConfig(row.config, row.updated_by_name ?? "unknown", new Date(row.updated_at))
  } catch (e) {
    console.error("[regions] stored settings are invalid, using defaults:", (e as Error).message)
    return defaultRegionConfig()
  }
}

export const loadRegionConfig = cache(async (): Promise<StoredRegionConfig> => {
  try {
    const { data, error } = await createServiceClient()
      .from("region_settings")
      .select("config, version, updated_at, updated_by_name")
      .eq("id", 1)
      .maybeSingle()
    if (error) {
      if (!isMissingTable(error)) console.error("[regions] read failed:", error.message)
      return { config: defaultRegionConfig(), version: 0, tableReady: !isMissingTable(error) }
    }
    if (!data) return { config: defaultRegionConfig(), version: 0, tableReady: true }
    return { config: fromRow(data as Row), version: (data as Row).version, tableReady: true }
  } catch (e) {
    console.error("[regions] read failed:", (e as Error).message)
    return { config: defaultRegionConfig(), version: 0, tableReady: false }
  }
})

export async function regionConfig(): Promise<RegionConfig> {
  return (await loadRegionConfig()).config
}

const CONFLICT = "Someone else saved the countries just now. Reload the page and try again."

/** Saves only if the stored version still equals `expectedVersion`. Returns the new version. */
export async function saveRegionConfig(
  next: RegionConfig,
  expectedVersion: number,
  actor: { userId: string; name: string },
): Promise<number> {
  const svc = createServiceClient()
  const { updatedAt, updatedBy, ...config } = next
  const fields = { config, updated_at: updatedAt, updated_by: actor.userId, updated_by_name: updatedBy }

  if (expectedVersion === 0) {
    const { error } = await svc.from("region_settings").insert({ id: 1, version: 1, ...fields })
    if (error) {
      if (isMissingTable(error)) throw new RegionConfigError("The countries table isn't set up in the database yet.")
      if (error.code === "23505") throw new RegionConfigError(CONFLICT)
      throw new Error(error.message)
    }
    return 1
  }

  const { data, error } = await svc
    .from("region_settings")
    .update({ version: expectedVersion + 1, ...fields })
    .eq("id", 1)
    .eq("version", expectedVersion)
    .select("version")
  if (error) {
    if (isMissingTable(error)) throw new RegionConfigError("The countries table isn't set up in the database yet.")
    throw new Error(error.message)
  }
  if (!data?.length) throw new RegionConfigError(CONFLICT)
  return expectedVersion + 1
}
