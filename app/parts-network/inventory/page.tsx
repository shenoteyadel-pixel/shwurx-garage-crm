import { requireNetworkActor } from "@/lib/parts-network/server"
import { authorize } from "@/lib/parts-network/access"
import { market, supplierForOrg } from "@/lib/parts-network/market/store"
import { Denied, SectionTitle, aed, fmtDate } from "@/components/parts-network/bits"
import { InventoryImport, StockEditor } from "@/components/parts-network/market-forms"
import { Empty, QUALITY_LABEL } from "@/components/parts-network/market-bits"

export default async function InventoryPage() {
  const { actor } = await requireNetworkActor()
  const sup = supplierForOrg(actor.orgId)
  if (!sup) return <Denied what="supplier inventory (switch to a supplier user)" />
  const canEdit = authorize(actor, "inventory.manage", null).ok
  const items = market().inventory.filter((i) => i.supplierId === sup.id).sort((a, b) => a.partNumber.localeCompare(b.partNumber))
  const value = items.reduce((s, i) => s + i.unitPrice * i.quantity, 0)

  return (
    <div className="flex flex-col gap-5">
      <SectionTitle title={`Inventory · ${sup.name}`} sub={`${items.length} SKUs · stock value ${aed(value)}. Stock you hold is used to match you to new requests and is reserved automatically when an order is confirmed.`} />
      {canEdit && <InventoryImport />}
      {items.length === 0 ? <Empty>No stock yet. Import a CSV or Excel sheet above.</Empty> : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr className="border-b border-border">
                <th className="p-3 text-start">Part</th><th className="p-3 text-start">Condition</th><th className="p-3 text-start">Fits</th>
                <th className="p-3 text-end">Reserved</th><th className="p-3 text-start">Qty · Price (AED)</th><th className="p-3 text-start">Warranty</th><th className="p-3 text-start">Updated</th>
              </tr>
            </thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.id} className="border-b border-border last:border-0">
                  <td className="p-3"><div className="font-mono text-xs">{i.partNumber}</div><div>{i.brand} · {i.description}</div></td>
                  <td className="p-3">{QUALITY_LABEL[i.quality]}</td>
                  <td className="p-3 text-xs">{i.makes.join(", ") || "—"}</td>
                  <td className="p-3 text-end">{i.reserved}</td>
                  <td className="p-3">{canEdit ? <StockEditor id={i.id} quantity={i.quantity} unitPrice={i.unitPrice} /> : `${i.quantity} · ${i.unitPrice}`}{i.quantity - i.reserved <= 2 && <div className="text-xs text-amber-600 dark:text-amber-400">Low stock</div>}</td>
                  <td className="p-3">{i.warrantyMonths} mo</td>
                  <td className="p-3 text-xs">{fmtDate(i.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
