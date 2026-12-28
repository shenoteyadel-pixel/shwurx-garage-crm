import { test } from "node:test"
import assert from "node:assert/strict"
import { checkMarketAccess, defaultMarkets, validateMarket, type MarketConfig, type ShippingMethod } from "../lib/global-commerce/markets"
import { convertMinor, margin, priceQuote } from "../lib/global-commerce/pricing"
import { addTrackingEvent, trackingView } from "../lib/global-commerce/shipping"
import { assessFitment, normaliseOem, normaliseVin } from "../lib/global-commerce/fitment"
import { approveLine, compareLine, orderReadiness, type ComparableQuote } from "../lib/global-commerce/comparison"
import { canOpenCase, maxRefundMinor, moveCase } from "../lib/global-commerce/aftersales"
import { assessOrderRisk } from "../lib/global-commerce/fraud"

const NOW = new Date("2026-12-28T10:00:00Z")
const ORG = "11111111-1111-4111-8111-111111111111"
const market = (code: string) => defaultMarkets().find((m) => m.code === code) as MarketConfig
const courier: ShippingMethod = { id: "std", label: "Standard", carrier: "Synthetic Courier", feeMinor: 2500, currency: "AED", etaDaysMin: 1, etaDaysMax: 3, trackingProvider: null, crossBorder: false }

test("defaults: UAE live, UK pilot, every other GCC market disabled", () => {
  const m = defaultMarkets()
  assert.equal(m.find((x) => x.code === "AE")?.phase, "live")
  assert.equal(m.find((x) => x.code === "GB")?.phase, "pilot")
  for (const c of ["SA", "QA", "KW", "OM", "BH"]) assert.equal(m.find((x) => x.code === c)?.phase, "disabled")
})

test("a market can't be switched on without a recorded owner approval", () => {
  assert.throws(() => validateMarket({ ...market("SA"), phase: "live", accountTypes: ["garage"] }), /owner approval/)
  const ok = validateMarket({ ...market("SA"), phase: "live", accountTypes: ["garage"], approval: { approvedBy: "Owner", approvedAt: NOW.toISOString(), note: "" } })
  assert.equal(ok.phase, "live")
})

test("UK pilot admits only allowlisted, verified accounts under the order cap", () => {
  const gb = { ...market("GB"), approval: { approvedBy: "Owner", approvedAt: NOW.toISOString(), note: "" }, pilot: { allowlistOrgIds: [ORG], maxOpenOrdersPerAccount: 2 } }
  const acct = { orgId: ORG, type: "distributor" as const, verified: true, openOrders: 0 }
  assert.equal(checkMarketAccess(gb, acct).reason, "ok")
  assert.equal(checkMarketAccess(gb, { ...acct, orgId: "22222222-2222-4222-8222-222222222222" }).reason, "not_on_pilot")
  assert.equal(checkMarketAccess(gb, { ...acct, openOrders: 2 }).reason, "pilot_cap_reached")
  assert.equal(checkMarketAccess(gb, { ...acct, verified: false }).reason, "account_unverified")
  assert.equal(checkMarketAccess(gb, { ...acct, type: "garage" }).reason, "account_type_not_allowed")
  assert.equal(checkMarketAccess(market("QA"), acct).reason, "market_disabled")
})

test("FX uses only owner-entered rates and refuses when one is missing", () => {
  assert.throws(() => convertMinor(10000, "GBP", "AED", {}), /No owner-entered exchange rate for GBP/)
  const r = convertMinor(10000, "GBP", "AED", { GBP: 4.6 }, NOW)
  assert.equal(r.amountMinor, 46000)
  assert.equal(r.snapshot.rate, 4.6)
  assert.equal(convertMinor(1000, "AED", "KWD", { KWD: 12 }).amountMinor, 833)
})

test("quotes add shipping and tax in minor units and stay estimates until tax is confirmed", () => {
  const ae = { ...market("AE"), shipping: [courier] }
  const p = priceQuote({ unitPriceMinor: 10000, quantity: 2, currency: "AED" }, ae, {}, courier, NOW)
  assert.equal(p.goodsMinor, 20000)
  assert.equal(p.shippingMinor, 2500)
  assert.equal(p.taxes[0].amountMinor, 1125)
  assert.equal(p.totalMinor, 23625)
  assert.equal(p.final, false)
  const confirmed = { ...ae, taxRules: ae.taxRules.map((t) => ({ ...t, confirmed: true })) }
  assert.equal(priceQuote({ unitPriceMinor: 10000, quantity: 2, currency: "AED" }, confirmed, {}, courier).final, true)
  assert.throws(() => priceQuote({ unitPriceMinor: 100, quantity: 0, currency: "AED" }, ae, {}, null), /Quantity/)
  assert.throws(() => priceQuote({ unitPriceMinor: 100, quantity: 1, currency: "AED" }, market("AE"), {}, courier), /isn't offered/)
})

test("margin and commission", () => {
  assert.deepEqual(margin(12000, 10000, 5), { commissionMinor: 500, grossMinor: 2000, marginPct: 16.67 })
  assert.throws(() => margin(1, 1, 30))
})

test("tracking: no carrier feed means 'not_connected' and only staff can add events", () => {
  assert.equal(trackingView([], courier).feed, "not_connected")
  assert.throws(() => addTrackingEvent([], courier, { status: "dispatched", note: "", source: "dhl" }), /staff or the connected carrier/)
  assert.throws(() => addTrackingEvent([], courier, { status: "delivered", note: "", source: "staff" }), /Can't move/)
  const ev = addTrackingEvent([], courier, { status: "dispatched", note: "Handed over", source: "staff" }, NOW)
  assert.equal(trackingView(ev, courier).status, "dispatched")
})

test("fitment: CarsXE VIN decode alone never counts as verified fitment", () => {
  assert.equal(normaliseVin(" wvwzzz1kzaw000001 "), "WVWZZZ1KZAW000001")
  assert.equal(normaliseVin("WVWZZZ1KZAW00000I"), null)
  assert.equal(normaliseOem(" 04e 115 561h "), "04E 115 561H")
  const vinDecode = { provider: "carsxe" as const, vin: "WVWZZZ1KZAW000001", make: "Volkswagen", model: "Golf", year: 2010, engine: null, fetchedAt: NOW.toISOString() }
  const base = { vinDecode, catalog: null, inspection: null, supplierDeclaresFit: true, declaredVehicle: { make: "volkswagen", model: "Golf", year: 2010 } }
  const r = assessFitment(base)
  assert.equal(r.level, "vin_decoded_supplier_declared")
  assert.equal(r.verified, false)
  assert.equal(assessFitment({ ...base, declaredVehicle: { make: "Toyota", model: "Camry", year: 2010 } }).level, "mismatch")
  assert.equal(assessFitment({ ...base, catalog: { provider: "Licensed catalogue", fits: true, checkedAt: "" } }).verified, true)
  assert.equal(assessFitment({ ...base, vinDecode: null, supplierDeclaresFit: false }).level, "unverified")
})

const q = (over: Partial<ComparableQuote>): ComparableQuote => ({
  quoteId: "q1", lineId: "l1", supplierId: "s1", supplierVerified: true, quality: "genuine", warrantyMonths: 12, leadTimeDays: 2,
  fitment: "verified_catalog", version: 1,
  priced: { currency: "AED", goodsMinor: 10000, shippingMinor: 0, taxes: [], totalMinor: 10000, fx: null, shippingMethodId: null, final: true },
  ...over,
})

test("comparison ranks eligible quotes and blocks unverified suppliers, mismatches and estimates", () => {
  const rows = compareLine([
    q({ quoteId: "cheap-unverified", supplierVerified: false, priced: { ...q({}).priced, totalMinor: 5000 } }),
    q({ quoteId: "ok-expensive", priced: { ...q({}).priced, totalMinor: 12000 } }),
    q({ quoteId: "ok-cheap" }),
    q({ quoteId: "estimate", priced: { ...q({}).priced, final: false } }),
  ])
  assert.deepEqual(rows.map((r) => r.quoteId).slice(0, 2), ["ok-cheap", "ok-expensive"])
  assert.equal(rows[0].cheapest, true)
  assert.equal(rows.find((r) => r.quoteId === "cheap-unverified")?.eligible, false)
  assert.throws(() => approveLine(rows.find((r) => r.quoteId === "estimate")!, "c1"), /estimate/)
})

test("every part line needs its own approval, and editing a quote invalidates it", () => {
  const rows = compareLine([q({}), q({ quoteId: "q2", lineId: "l2" })])
  const a1 = approveLine(rows[0], "c1", NOW)
  assert.deepEqual(orderReadiness(["l1", "l2"], [a1], [q({}), q({ quoteId: "q2", lineId: "l2" })]).missing, ["l2"])
  const a2 = approveLine(rows.find((r) => r.lineId === "l2")!, "c1", NOW)
  assert.equal(orderReadiness(["l1", "l2"], [a1, a2], [q({}), q({ quoteId: "q2", lineId: "l2" })]).ready, true)
  const edited = [q({ version: 2, priced: { ...q({}).priced, totalMinor: 11000 } }), q({ quoteId: "q2", lineId: "l2" })]
  assert.deepEqual(orderReadiness(["l1", "l2"], [a1, a2], edited).stale, ["l1"])
  assert.equal(orderReadiness([], [], []).ready, false)
})

test("returns respect the window, warranty extends it for defects, duplicates are refused", () => {
  const base = { kind: "return" as const, reason: "damaged" as const, deliveredAt: "2026-12-01T00:00:00Z", warrantyExpiresAt: null, returnWindowDays: 14, alreadyOpen: false }
  assert.equal(canOpenCase(base, NOW).ok, false)
  assert.equal(canOpenCase({ ...base, deliveredAt: "2026-12-20T00:00:00Z" }, NOW).ok, true)
  assert.equal(canOpenCase({ ...base, kind: "replacement", reason: "defective", warrantyExpiresAt: "2027-12-01T00:00:00Z" }, NOW).ok, true)
  assert.equal(canOpenCase({ ...base, alreadyOpen: true, deliveredAt: "2026-12-20T00:00:00Z" }, NOW).ok, false)
  assert.equal(canOpenCase({ ...base, deliveredAt: null }, NOW).ok, false)
  assert.equal(canOpenCase({ ...base, kind: "dispute", reason: "billing", deliveredAt: null }, NOW).ok, true)
})

test("only staff decide cases; parties can escalate only after a decision", () => {
  assert.throws(() => moveCase("under_review", "approved", { isStaff: false, isParty: true }), /Only SWURX staff/)
  assert.throws(() => moveCase("under_review", "escalated", { isStaff: false, isParty: true }), /after a decision/)
  assert.doesNotThrow(() => moveCase("rejected", "escalated", { isStaff: false, isParty: true }))
  assert.throws(() => moveCase("open", "awaiting_evidence", { isStaff: false, isParty: false }), /not part/)
  assert.throws(() => moveCase("closed", "open", { isStaff: true, isParty: false }))
  assert.equal(maxRefundMinor(10000, 12000), 0)
})

test("fraud rules allow normal orders, hold risky ones and block unverified or duplicate invoices", () => {
  const base = { orderTotalAed: 800, accountAgeDays: 200, accountVerified: true, buyerCountry: "AE", shipToCountry: "AE", ordersLast24h: 1, priorChargebacks: 0, priceVsMedian: 1, duplicateInvoiceHash: false }
  assert.equal(assessOrderRisk(base).action, "allow")
  assert.equal(assessOrderRisk({ ...base, accountAgeDays: 1, orderTotalAed: 9000 }).action, "review")
  assert.equal(assessOrderRisk({ ...base, priceVsMedian: 0.3 }).action, "review")
  assert.equal(assessOrderRisk({ ...base, accountVerified: false }).action, "block")
  assert.equal(assessOrderRisk({ ...base, duplicateInvoiceHash: true }).action, "block")
})
