export type PartCondition = "new" | "used"

export const MAX_WARRANTY_DAYS = 3650

export function cleanCondition(value: unknown): PartCondition | null {
  return value === "new" || value === "used" ? value : null
}

export function cleanWarrantyDays(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null
  const days = Math.round(Number(value))
  return Number.isFinite(days) && days >= 0 && days <= MAX_WARRANTY_DAYS ? days : null
}

/**
 * Reads `part_condition` + `warranty_days` from a form. Used parts must say how
 * many days of warranty they carry; new parts never store a used-part warranty.
 */
export function readConditionFromForm(
  formData: FormData,
  { required }: { required: boolean },
): { ok: true; condition: PartCondition | null; warrantyDays: number | null } | { ok: false; error: string } {
  const condition = cleanCondition(formData.get("part_condition"))
  if (!condition) {
    return required ? { ok: false, error: "Choose if the part is New or Used." } : { ok: true, condition: null, warrantyDays: null }
  }
  if (condition === "new") return { ok: true, condition, warrantyDays: null }
  const warrantyDays = cleanWarrantyDays(formData.get("warranty_days"))
  if (warrantyDays === null) return { ok: false, error: "Enter the warranty days for the used part (0 if none)." }
  return { ok: true, condition, warrantyDays }
}

export function warrantyDaysText(days: number | null | undefined): string {
  const d = Number(days) || 0
  if (d <= 0) return "No warranty"
  return d === 1 ? "1 day warranty" : `${d} days warranty`
}

/** "New" or "Used · 30 days warranty" — empty when the condition was never recorded. */
export function conditionLabel(condition: string | null | undefined, warrantyDays?: number | null): string {
  if (condition === "new") return "New"
  if (condition === "used") return `Used · ${warrantyDaysText(warrantyDays)}`
  return ""
}
