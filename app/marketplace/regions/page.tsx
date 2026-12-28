import { requireMarketplacePage } from "@/lib/parts-network/crm-admin"
import { crmUpdateRegionConfig } from "@/lib/actions-marketplace-admin"
import { loadRegionConfig } from "@/lib/regions/store"
import { SectionTitle, fmtDate } from "@/components/parts-network/bits"
import { RegionConfigForm } from "@/components/marketplace/region-form"

export default async function RegionsPage() {
  await requireMarketplacePage(["marketplace.settings"])
  const { config, version, tableReady } = await loadRegionConfig()
  const sub = version === 0
    ? "Choose where SWURX operates. Showing the default settings: nothing saved yet."
    : `Choose where SWURX operates. Last changed ${fmtDate(config.updatedAt)} by ${config.updatedBy}.`
  return (
    <div className="flex flex-col gap-6">
      <SectionTitle title="Countries, currencies & languages" sub={sub} />
      {!tableReady && (
        <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm leading-relaxed text-foreground">
          The countries table isn&apos;t in the database yet, so saving is off. Apply <code className="font-mono">scripts/095_region_settings.sql</code> first.
        </p>
      )}
      <section className="rounded-xl border border-border bg-card p-4">
        <RegionConfigForm key={version} config={config} version={version} disabled={!tableReady} save={crmUpdateRegionConfig} />
      </section>
    </div>
  )
}
