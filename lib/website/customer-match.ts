import "server-only"
import { createServiceClient } from "@/lib/supabase/server"
import { phoneKey } from "@/lib/website/parts-request"

/**
 * Finds the single existing CRM customer with this phone (last-9-digit key, the
 * same rule the CRM's convert dialog uses). Returns null when there is no match
 * or more than one, so an ambiguous phone is never auto-linked. Website intake
 * only records the match as a hint; it never creates or edits customers.
 */
export async function matchExistingCustomer(phone: string): Promise<string | null> {
  const key = phoneKey(phone)
  if (key.length < 9) return null
  try {
    const { data } = await createServiceClient()
      .from("customers")
      .select("id, mobile")
      .ilike("mobile", `%${key}%`)
      .limit(5)
    const exact = (data ?? []).filter((c: { mobile: string | null }) => phoneKey(c.mobile) === key)
    return exact.length === 1 ? (exact[0] as { id: string }).id : null
  } catch {
    return null
  }
}
