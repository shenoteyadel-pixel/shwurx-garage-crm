import { test } from "node:test"
import assert from "node:assert/strict"
import { convert } from "../lib/tools/units"
import { readTyreSize } from "../lib/tools/tyre"
import { TOOLS, liveTool } from "../lib/tools/catalog"
import { decodeVinOffline } from "../lib/vin-wmi"

const near = (a: number | null, b: number, eps = 0.01) => assert.ok(a != null && Math.abs(a - b) < eps, `${a} ≈ ${b}`)

test("unit conversions use standard factors", () => {
  near(convert("torque", 100, "nm", "lbft"), 73.756)
  near(convert("pressure", 2.4, "bar", "psi"), 34.809)
  near(convert("power", 100, "kw", "hp"), 134.102)
  near(convert("temperature", 90, "c", "f"), 194)
  near(convert("speed", 100, "mph", "kmh"), 160.934)
  near(convert("economy", 8, "l100", "kml"), 12.5)
  near(convert("economy", 30, "mpgus", "l100"), 7.84)
})

test("unit conversions reject bad input", () => {
  assert.equal(convert("torque", Number.NaN, "nm", "lbft"), null)
  assert.equal(convert("economy", 0, "kml", "l100"), null)
  assert.equal(convert("torque", 1, "nm", "psi"), null)
})

test("tyre size is read from the standard code", () => {
  const r = readTyreSize("225/45 R17 94W")!
  assert.equal(r.widthMm, 225)
  assert.equal(r.aspectPct, 45)
  assert.equal(r.rimIn, 17)
  assert.equal(r.construction, "radial")
  assert.equal(r.loadKg, 670)
  assert.equal(r.speedKmh, 270)
  assert.equal(r.diameterMm, 634)
})

test("tyre extras: ZR, XL and run-flat", () => {
  const r = readTyreSize("255/35zr19 96y xl rft")!
  assert.equal(r.speedSymbol, "Y")
  assert.equal(r.reinforced, true)
  assert.equal(r.runFlat, true)
  const z = readTyreSize("245/40ZR18")!
  assert.equal(z.speedOver240, true)
  assert.equal(z.speedKmh, null)
})

test("tyre reader refuses what it can't read instead of guessing", () => {
  assert.equal(readTyreSize("hello"), null)
  assert.equal(readTyreSize("999/45 R17"), null)
  assert.equal(readTyreSize("225/45 R17 150W")!.loadKg, null)
})

test("VIN decoder only reads maker and year", () => {
  const r = decodeVinOffline("WBA8E9C50JA123456")
  assert.equal(r.make, "BMW")
  assert.equal(r.year, 2018)
  assert.deepEqual(decodeVinOffline("SHORT"), { make: null, year: null })
})

test("planned tools are never reachable as pages", () => {
  for (const t of TOOLS.filter((x) => x.status !== "live")) assert.equal(liveTool(t.slug), undefined)
  assert.equal(TOOLS.length, 11)
})
