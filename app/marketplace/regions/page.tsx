import { requireMarketplacePage } from "@/lib/parts-network/crm-admin"
import { crmUpdateRegionConfig } from "@/lib/actions-marketplace-admin"
import { regionConfig } from "@/lib/regions/store"
import { SectionTitle, fmtDate } from "@/components/parts-network/bits"
import { RegionConfigForm } from "@/components/marketplace/region-form"

export default async function RegionsPage() {
  await requireMarketplacePage(["marketplace.settings"])
  const config = regionConfig()
  return (
    <div className="flex flex-col gap-6">
      <SectionTitle title="Countries, currencies & languages" sub={`Choose where SWURX operates. Last changed ${fmtDate(config.updatedAt)} by ${config.updatedBy}.`} />
      <section className="rounded-xl border border-border bg-card p-4">
        <RegionConfigForm config={config} save={crmUpdateRegionConfig} />
      </section>
    </div>
  )
}
