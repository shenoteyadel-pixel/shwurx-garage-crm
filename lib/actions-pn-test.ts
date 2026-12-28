"use server"

import { revalidatePath } from "next/cache"
import { ForbiddenError, logAction, requirePermission } from "@/lib/rbac/context"
import { RateLimiter } from "@/lib/parts-network/security"
import { declineTestInvitation, supplierIdSchema } from "@/lib/parts-network/test-db"

type Result = { ok: true; message?: string } | { ok: false; error: string }

const limiter = new RateLimiter(20, 60_000)

export async function declineTestInvitationAction(requestId: unknown, supplierId: unknown): Promise<Result> {
  try {
    const ctx = await requirePermission("parts.manage")
    if (!ctx.isStaff) return { ok: false, error: "Staff only." }
    const rl = limiter.check(ctx.userId)
    if (!rl.allowed) return { ok: false, error: `Too many requests. Try again in ${Math.ceil(rl.retryAfterMs / 1000)}s.` }

    const req = supplierIdSchema.safeParse(requestId)
    const sup = supplierIdSchema.safeParse(supplierId)
    if (!req.success || !sup.success) return { ok: false, error: "Invalid invitation." }

    await declineTestInvitation(req.data, sup.data, ctx.userId)
    await logAction(ctx, "pn_test.invitation_declined", "pn_request_invitations", req.data, { supplier: sup.data })
    revalidatePath("/parts-network/inbox/test")
    return { ok: true, message: "Invitation declined." }
  } catch (e) {
    if (e instanceof ForbiddenError) return { ok: false, error: "Your role can't do this." }
    return { ok: false, error: e instanceof Error ? e.message : "Something went wrong." }
  }
}
