import { test } from "node:test"
import assert from "node:assert/strict"
import { guideIntegrityProblems, guideSeo, isReviewed, publishedGuidePaths, allFaults } from "../lib/website/guides"
import { seedDocument } from "../lib/website/seed"

const doc = seedDocument()
const brands = new Set(doc.brands.map((b) => b.slug))
const services = new Set(doc.services.map((s) => s.slug))

test("guides link only to real brands, services and faults, with no duplicate URLs or titles", () => {
  assert.deepEqual(guideIntegrityProblems(brands, services), [])
})

test("unreviewed guides are noindex and excluded from the sitemap", () => {
  assert.deepEqual(publishedGuidePaths(brands), [])
  const f = allFaults()[0]
  assert.equal(guideSeo(f.seo, null).noindex, true)
})

test("a review needs a name and a valid, non-future date", () => {
  const today = new Date("2027-01-02T12:00:00Z")
  assert.equal(isReviewed({ by: "", date: "2026-12-01" }, today), false)
  assert.equal(isReviewed({ by: "Lead technician", date: "2026-13-40" }, today), false)
  assert.equal(isReviewed({ by: "Lead technician", date: "2027-02-01" }, today), false)
  assert.equal(isReviewed({ by: "Lead technician", date: "2026-12-01" }, today), true)
  const f = allFaults()[0]
  assert.equal(guideSeo(f.seo, { by: "Lead technician", date: "2026-12-01" }).noindex, false)
})

test("guide text contains no prices", () => {
  const text = JSON.stringify(allFaults())
  assert.doesNotMatch(text, /\b(AED|Dhs?|درهم)\b/i)
})
