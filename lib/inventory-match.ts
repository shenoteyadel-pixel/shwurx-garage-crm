import type { SupabaseClient } from "@supabase/supabase-js"

export const normPartNo = (v: unknown) => String(v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "")
export const normPartName = (v: unknown) => String(v ?? "").trim().toLowerCase().replace(/\s+/g, " ")

// Brand codes like "BRY" or "SCH" get typed into the number field; only treat
// a value as a real part number when it is long enough and contains a digit.
export const isRealPartNo = (n: string) => n.length >= 5 && /\d/.test(n)

type Candidate = {
  id: string
  name: string | null
  sku: string | null
  oem_part_number: string | null
  supplier_part_number: string | null
  created_at: string
}

const numbersOf = (c: Candidate) =>
  [c.oem_part_number, c.supplier_part_number, c.sku].map(normPartNo).filter(isRealPartNo)

/**
 * Finds the stock row a new part should merge into, so the same part is never
 * stored twice. Same real part number wins; with no number, the same name wins.
 */
export async function findExistingInventoryItem(
  supabase: SupabaseClient,
  input: { name?: string | null; numbers?: Array<string | null | undefined> },
): Promise<string | null> {
  const name = normPartName(input.name)
  const numbers = [...new Set((input.numbers ?? []).map(normPartNo).filter(isRealPartNo))]
  const select = "id, name, sku, oem_part_number, supplier_part_number, created_at"

  if (numbers.length) {
    const raw = (input.numbers ?? [])
      .map((v) => String(v ?? "").trim().replace(/[^A-Za-z0-9\-./ ]/g, ""))
      .filter(Boolean)
    const terms = [...new Set([...raw, ...numbers])]
    const or = terms
      .flatMap((t) => [`oem_part_number.ilike.${t}`, `sku.ilike.${t}`, `supplier_part_number.ilike.${t}`])
      .join(",")
    const { data } = await supabase
      .from("inventory_items")
      .select(select)
      .is("deleted_at", null)
      .or(or)
      .order("created_at")
      .limit(50)
    const hits = ((data ?? []) as Candidate[]).filter((c) => numbersOf(c).some((n) => numbers.includes(n)))
    const sameName = hits.find((c) => normPartName(c.name) === name)
    if (sameName) return sameName.id
    // One number shared by several different parts is unreliable; fall back to the name.
    if (hits.length && new Set(hits.map((c) => normPartName(c.name))).size === 1) return hits[0].id
  }

  if (!name) return null
  const { data } = await supabase
    .from("inventory_items")
    .select(select)
    .is("deleted_at", null)
    .ilike("name", name.replace(/[\\%_]/g, (m) => `\\${m}`))
    .order("created_at")
    .limit(50)
  const byName = ((data ?? []) as Candidate[]).filter((c) => {
    if (normPartName(c.name) !== name) return false
    const theirs = numbersOf(c)
    // Same name but a different real part number is a different part.
    return !numbers.length || !theirs.length || theirs.some((n) => numbers.includes(n))
  })
  return byName[0]?.id ?? null
}
