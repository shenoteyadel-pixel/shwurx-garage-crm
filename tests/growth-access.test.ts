import { test } from "node:test"
import assert from "node:assert/strict"
import { canViewGrowth, parsePeriod } from "../lib/growth/data"

test("only active owners and general managers can view growth", () => {
  assert.equal(canViewGrowth("owner"), true)
  assert.equal(canViewGrowth("general_manager"), true)
  for (const role of ["marketing", "service_advisor", "technician", "accountant", "customer", "", null, undefined]) {
    assert.equal(canViewGrowth(role as string | null | undefined), false, `role ${role} must be denied`)
  }
})

test("inactive admins are denied", () => {
  assert.equal(canViewGrowth("general_manager", false), false)
  assert.equal(canViewGrowth("owner", false), false)
})

test("period falls back to 30 days for anything unexpected", () => {
  assert.equal(parsePeriod("7"), 7)
  assert.equal(parsePeriod("90"), 90)
  assert.equal(parsePeriod(["30", "7"]), 30)
  for (const bad of [undefined, "", "365", "-7", "abc", "30;drop"]) assert.equal(parsePeriod(bad), 30)
})
