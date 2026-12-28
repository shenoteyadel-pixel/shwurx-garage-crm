import type { PartQuality } from "../types"
import { market, nextId } from "./store"
import { normalisePart } from "./engine"
import type { InventoryItem } from "./types"

export const IMPORT_COLUMNS = ["part_number", "brand", "description", "quality", "unit_price", "quantity", "warranty_months", "lead_time_days", "makes"] as const
export const MAX_IMPORT_ROWS = 5000
const QUALITIES: PartQuality[] = ["genuine", "oem_supplier", "aftermarket", "used"]

/** Minimal RFC 4180 CSV parser (quoted fields, escaped quotes, CRLF). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ""
  let quoted = false
  const src = text.replace(/^\uFEFF/, "")
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++ }
      else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"') quoted = true
    else if (c === ",") { row.push(cell); cell = "" }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++
      row.push(cell); cell = ""
      if (row.some((x) => x.trim())) rows.push(row)
      row = []
    } else cell += c
  }
  row.push(cell)
  if (row.some((x) => x.trim())) rows.push(row)
  return rows
}

export interface ImportReport {
  created: number
  updated: number
  unchanged: number
  errors: { row: number; message: string }[]
}

/** Spreadsheet cells starting with these can execute as formulas when re-exported. */
const FORMULA = /^[=+\-@\t\r]/

export function importInventory(table: string[][], supplierId: string, now = new Date().toISOString(), dryRun = false): ImportReport {
  const report: ImportReport = { created: 0, updated: 0, unchanged: 0, errors: [] }
  if (!table.length) return { ...report, errors: [{ row: 0, message: "The file is empty." }] }
  const header = table[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"))
  const missing = ["part_number", "brand", "quality", "unit_price", "quantity"].filter((c) => !header.includes(c))
  if (missing.length) return { ...report, errors: [{ row: 1, message: `Missing columns: ${missing.join(", ")}` }] }
  const body = table.slice(1)
  if (body.length > MAX_IMPORT_ROWS) return { ...report, errors: [{ row: 0, message: `Too many rows (max ${MAX_IMPORT_ROWS}).` }] }
  const col = (r: string[], name: string) => (r[header.indexOf(name)] ?? "").toString().trim()

  const s = market()
  const seen = new Set<string>()
  const staged: { key: string; item: Omit<InventoryItem, "id" | "reserved" | "updatedAt"> }[] = []
  body.forEach((r, i) => {
    const rowNo = i + 2
    const raw = IMPORT_COLUMNS.map((c) => col(r, c))
    if (raw.some((v) => FORMULA.test(v) && !/^-?\d/.test(v))) return report.errors.push({ row: rowNo, message: "Cells cannot start with = + - @ (formula injection)." })
    const partNumber = normalisePart(col(r, "part_number"))
    const brand = col(r, "brand")
    const quality = col(r, "quality").toLowerCase().replace(/[\s-]/g, "_") as PartQuality
    const unitPrice = Number(col(r, "unit_price"))
    const quantity = Number(col(r, "quantity"))
    const warrantyMonths = Number(col(r, "warranty_months") || 0)
    const leadTimeDays = Number(col(r, "lead_time_days") || 0)
    if (!/^[A-Z0-9][A-Z0-9.\-/]{1,39}$/.test(partNumber)) return report.errors.push({ row: rowNo, message: "Invalid part number." })
    if (!brand || brand.length > 60) return report.errors.push({ row: rowNo, message: "Brand is required (max 60 characters)." })
    if (!QUALITIES.includes(quality)) return report.errors.push({ row: rowNo, message: `Quality must be one of ${QUALITIES.join(", ")}.` })
    if (!(unitPrice > 0 && unitPrice <= 1_000_000)) return report.errors.push({ row: rowNo, message: "Unit price must be between 0 and 1,000,000." })
    if (!Number.isInteger(quantity) || quantity < 0 || quantity > 100_000) return report.errors.push({ row: rowNo, message: "Quantity must be a whole number 0–100,000." })
    if (!Number.isInteger(warrantyMonths) || warrantyMonths < 0 || warrantyMonths > 120) return report.errors.push({ row: rowNo, message: "Warranty months must be 0–120." })
    if (!Number.isInteger(leadTimeDays) || leadTimeDays < 0 || leadTimeDays > 120) return report.errors.push({ row: rowNo, message: "Lead time must be 0–120 days." })
    const key = `${partNumber}|${brand.toLowerCase()}|${quality}`
    if (seen.has(key)) return report.errors.push({ row: rowNo, message: "Duplicate of an earlier row in this file." })
    seen.add(key)
    staged.push({ key, item: { supplierId, partNumber, brand, description: col(r, "description").slice(0, 200), quality, unitPrice: Math.round(unitPrice * 100) / 100, quantity, warrantyMonths, leadTimeDays, makes: col(r, "makes").split(/[;|]/).map((m) => m.trim()).filter(Boolean).slice(0, 20) } })
  })
  for (const { key, item } of staged) {
    const existing = s.inventory.find((i) => i.supplierId === supplierId && `${i.partNumber}|${i.brand.toLowerCase()}|${i.quality}` === key)
    if (existing) {
      const changed = existing.unitPrice !== item.unitPrice || existing.quantity !== item.quantity || existing.warrantyMonths !== item.warrantyMonths || existing.leadTimeDays !== item.leadTimeDays || existing.description !== item.description
      if (!changed) { report.unchanged++; continue }
      report.updated++
      if (!dryRun) Object.assign(existing, item, { quantity: Math.max(item.quantity, existing.reserved), updatedAt: now })
    } else {
      report.created++
      if (!dryRun) s.inventory.push({ ...item, id: nextId("INV", 100), reserved: 0, updatedAt: now })
    }
  }
  return report
}

export function upsertInventoryItem(supplierId: string, input: Omit<InventoryItem, "id" | "supplierId" | "reserved" | "updatedAt">, now = new Date().toISOString()) {
  const header = [...IMPORT_COLUMNS]
  const row = [input.partNumber, input.brand, input.description, input.quality, String(input.unitPrice), String(input.quantity), String(input.warrantyMonths), String(input.leadTimeDays), input.makes.join(";")]
  return importInventory([header, row], supplierId, now)
}
