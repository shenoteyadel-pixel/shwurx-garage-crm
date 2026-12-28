import "server-only"
import { z } from "zod"
import { testDb } from "@/lib/parts-network/test-db"
import { MARKET_CODES, type MarketCode, type MarketPhase } from "./markets"

export interface OwnerMarketApproval {
  toPhase: "live" | "pilot"
  note: string
  by: string
  at: string
  used: boolean
}

export interface OwnerMarket {
  code: MarketCode
  name: string
  phase: MarketPhase
  currency: string
  pilotCap: number | null
  /** Exact database value, sent back on save to detect someone else's newer change. */
  updatedAt: string
  updatedByName: string | null
  taxRules: { label: string; ratePct: number; confirmed: boolean }[]
  approvals: OwnerMarketApproval[]
}

export class OwnerMarketError extends Error {}

export const OwnerMarketInput = z
  .object({
    code: z.enum(MARKET_CODES),
    phase: z.enum(["live", "pilot", "disabled"]),
    pilotCap: z.number().int().min(1, "Order cap must be at least 1.").max(1000, "Order cap can be at most 1000.").nullable(),
    note: z.string().trim().min(5, "Give a reason (at least 5 characters).").max(1000),
    expected: z.string().min(10).max(40),
  })
  .superRefine((v, ctx) => {
    if (v.phase === "pilot" && v.pilotCap == null) {
      ctx.addIssue({ code: "custom", path: ["pilotCap"], message: "A pilot needs an order cap." })
    }
  })
export type OwnerMarketInput = z.infer<typeof OwnerMarketInput>

const order = (code: string) => MARKET_CODES.indexOf(code as MarketCode)

export async function loadOwnerMarkets(): Promise<{ markets: OwnerMarket[]; error: string | null }> {
  try {
    const db = testDb()
    const [m, t, a] = await Promise.all([
      db.from("gc_markets").select("code, name, phase, currency, pilot_order_cap, updated_at, updated_by_name"),
      db.from("gc_tax_rules").select("market, label, rate_pct, confirmed"),
      db
        .from("gc_market_approvals")
        .select("market, to_phase, note, approved_by_name, approved_by_ref, approved_at, used_at")
        .order("approved_at", { ascending: false })
        .limit(100),
    ])
    const err = m.error ?? t.error ?? a.error
    if (err) {
      console.error("[markets] read failed:", err.message)
      return { markets: [], error: "Could not load markets from the staging database." }
    }
    const markets = (m.data ?? [])
      .filter((r) => order(r.code) >= 0)
      .sort((x, y) => order(x.code) - order(y.code))
      .map<OwnerMarket>((r) => ({
        code: r.code as MarketCode,
        name: r.name,
        phase: r.phase as MarketPhase,
        currency: r.currency,
        pilotCap: r.pilot_order_cap,
        updatedAt: r.updated_at,
        updatedByName: r.updated_by_name,
        taxRules: (t.data ?? [])
          .filter((x) => x.market === r.code)
          .map((x) => ({ label: x.label, ratePct: Number(x.rate_pct), confirmed: x.confirmed })),
        approvals: (a.data ?? [])
          .filter((x) => x.market === r.code)
          .slice(0, 5)
          .map((x) => ({
            toPhase: x.to_phase,
            note: x.note,
            by: x.approved_by_name ?? x.approved_by_ref ?? "Owner",
            at: x.approved_at,
            used: x.used_at != null,
          })),
      }))
    return { markets, error: null }
  } catch (e) {
    console.error("[markets] read failed:", (e as Error).message)
    return { markets: [], error: "The staging database is not configured." }
  }
}

const SAFE_ERRORS = [
  "Someone else changed this market",
  "Owner approval required",
  "Pilot markets need an order cap",
  "Give a reason",
  "Unknown market",
  "Unknown phase",
]

export async function setOwnerMarket(input: OwnerMarketInput, actor: { ref: string; name: string }): Promise<void> {
  const { error } = await testDb().rpc("gc_owner_set_market", {
    p_code: input.code,
    p_phase: input.phase,
    p_cap: input.phase === "pilot" ? input.pilotCap : null,
    p_note: input.note,
    p_actor_ref: actor.ref,
    p_actor_name: actor.name,
    p_expected: input.expected,
  })
  if (error) {
    const safe = SAFE_ERRORS.find((s) => error.message.startsWith(s))
    if (safe) throw new OwnerMarketError(error.message)
    console.error("[markets] save failed:", error.message)
    throw new OwnerMarketError("Could not save the change.")
  }
}
