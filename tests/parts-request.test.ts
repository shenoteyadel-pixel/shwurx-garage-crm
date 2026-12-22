import { test } from "node:test"
import assert from "node:assert/strict"
import {
  MAX_PHOTOS,
  newTrackingCode,
  normalizeTrackingCode,
  parseQuality,
  phoneKey,
  publicStage,
  sniffImage,
  TRACKING_CODE_RE,
  validateEmail,
  validatePartNumber,
  validateVin,
} from "../lib/website/parts-request"
import { activeCatalogProvider, decodeVinWithProvider, integrationStatus, searchCatalog } from "../lib/parts-integration/registry"

test("sniffImage accepts real JPEG/PNG/WebP signatures only", () => {
  assert.equal(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]))?.mime, "image/jpeg")
  assert.equal(sniffImage(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]))?.mime, "image/png")
  const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50])
  assert.equal(sniffImage(webp)?.mime, "image/webp")
  // SVG / HTML / PDF disguised as images are rejected.
  assert.equal(sniffImage(new TextEncoder().encode("<svg onload=alert(1)>")), null)
  assert.equal(sniffImage(new TextEncoder().encode("%PDF-1.7 aaaaa")), null)
  assert.equal(sniffImage(new Uint8Array([])), null)
  assert.equal(MAX_PHOTOS, 5)
})

test("validateVin: 17-char VIN without I/O/Q, or 6-20 char chassis number; optional", () => {
  assert.deepEqual(validateVin(""), { ok: true, value: null })
  assert.deepEqual(validateVin(" wvwzzz1jzxw000001 "), { ok: true, value: "WVWZZZ1JZXW000001" })
  assert.deepEqual(validateVin("JZX100-0012345"), { ok: true, value: "JZX1000012345" })
  assert.equal(validateVin("ABC12").ok, false)
  assert.equal(validateVin("A".repeat(21)).ok, false)
  assert.equal(validateVin("WVWZZZ1JZXW00000O").ok, false)
  assert.equal(validateVin("<script>alert(1)</s").ok, false)
})

test("validatePartNumber and email", () => {
  assert.deepEqual(validatePartNumber(""), { ok: true, value: null })
  assert.equal(validatePartNumber("A 000 420 30 20").ok, true)
  assert.equal(validatePartNumber("<b>x</b>").ok, false)
  assert.equal(validatePartNumber("x".repeat(60)).ok, false)
  assert.deepEqual(validateEmail(""), { ok: true, value: null })
  assert.equal(validateEmail("a@b.ae").ok, true)
  assert.equal(validateEmail("not-an-email").ok, false)
})

test("parseQuality falls back to any", () => {
  assert.equal(parseQuality("genuine"), "genuine")
  assert.equal(parseQuality("premium-fake"), "any")
  assert.equal(parseQuality(undefined), "any")
})

test("tracking codes are unguessable-format and normalised", () => {
  const codes = new Set(Array.from({ length: 500 }, newTrackingCode))
  assert.equal(codes.size, 500)
  for (const c of codes) assert.match(c, TRACKING_CODE_RE)
  assert.equal(normalizeTrackingCode(" sw-abcd2345 "), "SW-ABCD2345")
  assert.equal(normalizeTrackingCode("swabcd2345"), "SW-ABCD2345")
  assert.equal(normalizeTrackingCode("SW-ABCD"), null)
  assert.equal(normalizeTrackingCode("SW-ABCD234O"), null)
  assert.equal(normalizeTrackingCode(42), null)
})

test("publicStage never leaks internal statuses", () => {
  assert.equal(publicStage("new"), "received")
  assert.equal(publicStage("contacted"), "in_review")
  assert.equal(publicStage("qualified"), "quoted")
  assert.equal(publicStage("converted"), "completed")
  assert.equal(publicStage("lost"), "closed")
  assert.equal(publicStage("anything-else"), "received")
})

test("phoneKey matches local and international formats", () => {
  assert.equal(phoneKey("+971 50 123 4567"), phoneKey("050 123 4567"))
  assert.equal(phoneKey(null), "")
})

test("integration layer is off by default and never returns fake data", async () => {
  const saved = { ...process.env }
  delete process.env.CARSXE_API_KEY
  delete process.env.PARTS_CATALOG_PROVIDER
  delete process.env.VIN_DECODER_PROVIDER
  try {
    assert.equal(activeCatalogProvider(), null)
    const cat = await searchCatalog({ vin: "WVWZZZ1JZXW000001" } as Parameters<typeof searchCatalog>[0])
    assert.equal(cat.ok, false)
    const vin = await decodeVinWithProvider("WVWZZZ1JZXW000001")
    assert.equal(vin.ok, false)
    const status = integrationStatus()
    assert.ok(status)
  } finally {
    process.env = saved
  }
})
