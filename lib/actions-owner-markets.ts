"use server"

import { revalidatePath } from "next/cache"
import { ZodError } from "zod"
import { requirePermission } from "@/lib/rbac/context"
import { crmActor } from "@/lib/parts-network/crm-admin"
import { audit } from "@/lib/parts-network/server"
import { RateLimiter } from "@/lib/parts-network/security"
import { OwnerMarketError, OwnerMarketInput, setOwnerMarket } from "@/lib/global-commerce/owner-markets"

type Result = { ok: true; message: string } | { ok: false; error: string }

const limiter = new RateLimiter(20, 60_000)

const PHASE_WORD = { live: "live", pilot: "a pilot", disabled: "off" } as const

export async function ownerSetMarket(raw: unknown): Promise<Result> {
  try {
    const ctx = await requirePermission("marketplace.settings")
    if (!ctx.isStaff || ctx.role !== "owner") return { ok: false, error: "Only the owner can change markets." }
    const actor = await crmActor(ctx)
    if (!actor.mfaVerified) return { ok: false, error: "Turn on two-step sign-in for your CRM account to do this." }
    if (!limiter.check(ctx.userId).allowed) return { ok: false, error: "Too many changes. Wait a minute and try again." }

    const input = OwnerMarketInput.parse(raw)
    const name = (ctx.name?.trim() || "Owner").padEnd(2, ".").slice(0, 120)
    await setOwnerMarket(input, { ref: `crm:${ctx.userId}`.slice(0, 80), name })
    audit(actor, "market.owner_change", input.code, `${input.phase}${input.phase === "pilot" ? ` cap ${input.pilotCap}` : ""} · ${input.note}`)
    revalidatePath("/marketplace/markets")
    return { ok: true, message: `${input.code} is now ${PHASE_WORD[input.phase]}.` }
  } catch (e) {
    if (e instanceof ZodError) return { ok: false, error: e.issues[0]?.message ?? "Check the form." }
    if (e instanceof OwnerMarketError) return { ok: false, error: e.message }
    if (e instanceof Error && /permission|sign in|unauth/i.test(e.message)) return { ok: false, error: "You don't have permission for this." }
    console.error("[markets] owner change failed:", e)
    return { ok: false, error: "Something went wrong." }
  }
}
