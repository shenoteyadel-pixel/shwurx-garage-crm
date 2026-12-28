import { z } from "zod"
import { MarketError } from "./engine"
import { market } from "./store"
import { audit } from "../server"
import type { NetworkActor } from "../types"

export const ConfigSchema = z.object({
  commissionsEnabled: z.boolean(),
  defaultCommissionPct: z.number().min(0).max(25),
  membershipsEnabled: z.boolean(),
  quoteWindowHours: z.number().int().min(1).max(168),
  plans: z.array(z.object({ id: z.string().regex(/^[a-z0-9-]{2,20}$/), name: z.string().trim().min(2).max(40), monthlyFee: z.number().min(0).max(100_000), commissionPct: z.number().min(0).max(25), maxActiveQuotes: z.number().int().min(1).max(100_000).nullable() })).max(6),
  supplierPlans: z.record(z.string().max(40), z.string().max(20)),
})

/** Single write path for marketplace settings, used by the partner admin screen and the CRM. */
export function applyMarketConfig(raw: unknown, actor: NetworkActor) {
  const input = ConfigSchema.parse(raw)
  const planIds = new Set(input.plans.map((p) => p.id))
  if (planIds.size !== input.plans.length) throw new MarketError("invalid", "Plan IDs must be unique.")
  const s = market()
  for (const [sid, pid] of Object.entries(input.supplierPlans)) {
    if (!s.suppliers.some((x) => x.id === sid)) throw new MarketError("invalid", "Unknown supplier.")
    if (pid && !planIds.has(pid)) throw new MarketError("invalid", "Unknown plan.")
  }
  const before = JSON.stringify({ c: s.config.commissionsEnabled, p: s.config.defaultCommissionPct, m: s.config.membershipsEnabled })
  s.config = { ...input, supplierPlans: Object.fromEntries(Object.entries(input.supplierPlans).filter(([, v]) => v)), updatedAt: new Date().toISOString(), updatedBy: actor.name }
  audit(actor, "market.config_updated", "config", `${before} → commissions ${input.commissionsEnabled ? "on" : "off"} ${input.defaultCommissionPct}% · memberships ${input.membershipsEnabled ? "on" : "off"}`)
}
