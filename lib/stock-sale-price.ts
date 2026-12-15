import type { SupabaseClient } from "@supabase/supabase-js"

type PartLine = { part_name: string | null; cost: number | null; supplier?: string | null; oem_number?: string | null }

/**
 * Customer price for each job part. Parts taken from garage stock carry the
 * purchase cost on the job card, so the quote must use the stock sale price
 * instead. Other parts keep their entered price.
 */
export async function customerUnitPrices(svc: SupabaseClient, parts: PartLine[]): Promise<number[]> {
  const fromStock = parts.filter((p) => (p.supplier ?? "").trim().toLowerCase() === "garage stock")
  if (!fromStock.length) return parts.map((p) => Number(p.cost) || 0)

  const names = [...new Set(fromStock.map((p) => String(p.part_name ?? "").trim()).filter(Boolean))]
  const { data: items } = names.length
    ? await svc
        .from("inventory_items")
        .select("name, sku, oem_part_number, sale_price")
        .in("name", names)
        .is("deleted_at", null)
    : { data: [] as { name: string | null; sku: string | null; oem_part_number: string | null; sale_price: number | null }[] }

  return parts.map((p) => {
    const cost = Number(p.cost) || 0
    if ((p.supplier ?? "").trim().toLowerCase() !== "garage stock") return cost
    const name = String(p.part_name ?? "").trim().toLowerCase()
    const partNo = String(p.oem_number ?? "").trim().toLowerCase()
    const sameName = (items ?? []).filter((i) => String(i.name ?? "").trim().toLowerCase() === name)
    const match =
      (partNo &&
        sameName.find(
          (i) =>
            String(i.oem_part_number ?? "").trim().toLowerCase() === partNo ||
            String(i.sku ?? "").trim().toLowerCase() === partNo,
        )) ||
      sameName[0]
    const sale = Number(match?.sale_price) || 0
    return sale > 0 ? sale : cost
  })
}
