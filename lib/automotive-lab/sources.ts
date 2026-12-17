export const LAB_LEAD_SOURCE = "SWURX Automotive Lab"
export const LAB_PARTS_SOURCE = "SWURX Automotive Lab Parts"

export function isLabSource(source: unknown): boolean {
  return source === LAB_LEAD_SOURCE || source === LAB_PARTS_SOURCE
}
