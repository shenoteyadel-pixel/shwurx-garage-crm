import { test } from "node:test"
import assert from "node:assert/strict"
import { COUNTRIES } from "../lib/regions/catalog"
import { RegionConfigError, countryAvailability, defaultRegionConfig, displayPrice, validateRegionConfig } from "../lib/regions/config"

const input = () => {
  const c = defaultRegionConfig()
  return { countries: structuredClone(c.countries), currencies: [...c.currencies], languages: [...c.languages], fxRates: {} as Record<string, number | null> }
}

test("only the UAE is operational by default", () => {
  const c = defaultRegionConfig()
  const open = COUNTRIES.filter((i) => c.countries[i.code].status !== "off").map((i) => i.code)
  assert.deepEqual(open, ["AE"])
})

test("enquiry countries never promise delivery", () => {
  const raw = input()
  raw.countries.GB = { ...raw.countries.GB, status: "enquiry", currency: "AED", services: { parts: true, service: true, warranty: true }, deliveryDays: 5 }
  const c = validateRegionConfig(raw, "owner")
  const a = countryAvailability(c, "gb")!
  assert.equal(a.confirmedDelivery, false)
  assert.equal(a.acceptsEnquiries, true)
  assert.equal(a.deliveryDays, null)
  assert.deepEqual(a.services, { parts: true, service: false, warranty: false })
})

test("off countries accept nothing and lose their services", () => {
  const raw = input()
  raw.countries.SA = { ...raw.countries.SA, status: "off", services: { parts: true, service: true, warranty: true } }
  const c = validateRegionConfig(raw, "owner")
  assert.equal(countryAvailability(c, "SA")!.acceptsEnquiries, false)
  assert.deepEqual(c.countries.SA.services, { parts: false, service: false, warranty: false })
})

test("a country can't show a currency that is switched off", () => {
  const raw = input()
  raw.countries.SA = { ...raw.countries.SA, status: "enquiry", currency: "SAR" }
  assert.throws(() => validateRegionConfig(raw, "owner"), RegionConfigError)
})

test("a non-AED currency needs an owner-entered rate", () => {
  const raw = input()
  raw.countries.SA = { ...raw.countries.SA, status: "enquiry", currency: "SAR" }
  raw.currencies.push("SAR")
  assert.throws(() => validateRegionConfig(raw, "owner"), /exchange rate/)
  raw.fxRates.SAR = 0.98
  assert.equal(validateRegionConfig(raw, "owner").countries.SA.currency, "SAR")
})

test("operational needs at least one service", () => {
  const raw = input()
  raw.countries.AE = { ...raw.countries.AE, services: { parts: false, service: false, warranty: false } }
  assert.throws(() => validateRegionConfig(raw, "owner"), /no services/)
})

test("untranslated languages can't be switched on", () => {
  const raw = input()
  raw.languages.push("de")
  assert.throws(() => validateRegionConfig(raw, "owner"), /translation/)
})

test("AED is always kept as the base currency", () => {
  const raw = input()
  raw.currencies = ["GBP"]
  assert.ok(validateRegionConfig(raw, "owner").currencies.includes("AED"))
})

test("unknown countries are rejected", () => {
  const raw = input() as ReturnType<typeof input> & { countries: Record<string, unknown> }
  raw.countries.ZZ = raw.countries.AE
  assert.throws(() => validateRegionConfig(raw, "owner"), /Unknown country/)
})

test("prices fall back to AED without a rate and are flagged when converted", () => {
  const c = defaultRegionConfig()
  const plain = displayPrice(c, 100, "GBP")
  assert.equal(plain.currency, "AED")
  assert.equal(plain.converted, false)
  const withRate = { ...c, currencies: [...c.currencies, "GBP" as const], fxRates: { GBP: 4.5 } }
  const conv = displayPrice(withRate, 450, "GBP")
  assert.equal(conv.currency, "GBP")
  assert.equal(conv.converted, true)
  assert.match(conv.text, /100\.00/)
})
