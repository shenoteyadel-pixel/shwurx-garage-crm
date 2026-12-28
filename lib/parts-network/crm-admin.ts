import "server-only"
import { createClient } from "@/lib/supabase/server"
import { requirePageAccess, requirePermission, type SessionContext } from "@/lib/rbac/context"
import type { Permission } from "@/lib/rbac/roles"
import type { NetworkActor } from "./types"

export const SWURX_ORG_ID = "org-swurx"

/**
 * The CRM control centre never uses the partner-portal persona cookie. The
 * marketplace identity is derived only from the signed-in CRM staff session,
 * so a supplier or garage login can never be promoted into SWURX admin.
 */
async function mfaSatisfied(): Promise<boolean> {
  const supabase = await createClient()
  const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
  if (data?.currentLevel === "aal2") return true
  if (data?.nextLevel === "aal2") return false
  // No second factor enrolled: allowed in preview only, fails closed in production.
  return process.env.VERCEL_ENV !== "production"
}

export async function crmActor(ctx: SessionContext): Promise<NetworkActor> {
  return {
    userId: `crm:${ctx.userId}`,
    name: `${ctx.name} (CRM)`,
    orgId: SWURX_ORG_ID,
    role: "swurx_admin",
    mfaVerified: await mfaSatisfied(),
  }
}

export async function requireMarketplacePage(anyOf: Permission[] = ["marketplace.view"]) {
  const ctx = await requirePageAccess(anyOf, "Parts Marketplace")
  return { ctx, actor: await crmActor(ctx) }
}

export async function requireMarketplaceAction(perm: Permission) {
  const ctx = await requirePermission(perm)
  if (!ctx.isStaff) throw new Error("Staff only")
  return { ctx, actor: await crmActor(ctx) }
}

export function can(ctx: SessionContext, perm: Permission) {
  return ctx.role === "owner" || ctx.permissions.has(perm)
}
