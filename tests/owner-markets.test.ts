import { test } from "node:test"
import assert from "node:assert/strict"
import { OwnerMarketInput } from "../lib/global-commerce/owner-markets"

const base = { code: "GB", phase: "live", pilotCap: null, note: "Tax adviser signed off", expected: "2026-12-28T10:00:00.123456+00:00" }

test("accepts a valid live change", () => {
  assert.equal(OwnerMarketInput.parse(base).phase, "live")
})

test("pilot needs an order cap", () => {
  assert.throws(() => OwnerMarketInput.parse({ ...base, phase: "pilot" }), /order cap/)
  assert.equal(OwnerMarketInput.parse({ ...base, phase: "pilot", pilotCap: 5 }).pilotCap, 5)
})

test("rejects unknown markets, bad caps and short reasons", () => {
  assert.throws(() => OwnerMarketInput.parse({ ...base, code: "US" }))
  assert.throws(() => OwnerMarketInput.parse({ ...base, phase: "pilot", pilotCap: 0 }))
  assert.throws(() => OwnerMarketInput.parse({ ...base, phase: "pilot", pilotCap: 1.5 }))
  assert.throws(() => OwnerMarketInput.parse({ ...base, note: "  ok " }))
})
