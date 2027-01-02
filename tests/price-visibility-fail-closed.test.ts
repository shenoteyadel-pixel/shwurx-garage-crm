import { test } from "node:test"
import assert from "node:assert/strict"
import { canViewPrices } from "../lib/constants"

test("workshop roles never see prices via the role fallback", () => {
  for (const role of ["technician", "master_technician", "ep_manager", "workshop_engineer", "qc", "washing", "security", "marketing"]) {
    assert.equal(canViewPrices(role), false, role)
  }
})

test("unknown, empty or misspelled roles fail closed", () => {
  for (const role of [null, undefined, "", "Workshop_Engineer", "engineer", "super_admin", "customer"]) {
    assert.equal(canViewPrices(role as string | null | undefined), false, String(role))
  }
})

test("front-office, management and finance roles keep price access", () => {
  for (const role of ["owner", "general_manager", "workshop_manager", "service_advisor", "reception", "finance", "admin", "advisor", "accounts"]) {
    assert.equal(canViewPrices(role), true, role)
  }
})
