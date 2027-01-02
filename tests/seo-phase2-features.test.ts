import { test } from "node:test"
import assert from "node:assert/strict"
import { entryPageGroup, leadCampaign, leadEntryPath, leadKindLabel, leadSourceLabel } from "../lib/growth/attribution"
import {
  canApproveGuides,
  findGuideEntry,
  guideCatalog,
  guideIntegrityProblems,
  linkableModels,
  modelKey,
  publishedGuidePaths,
  resolveReview,
  validateApproval,
} from "../lib/website/guides"
import { normalizeDocument } from "../lib/website/normalize"
import { BMW_BRAND_SEED, seedDocument } from "../lib/website/seed"

const today = new Date("2027-01-02T12:00:00Z")
const approval = { by: "Adel Shenotey", date: "2026-12-20" }

test("growth: lead kind, source and campaign labels", () => {
  assert.equal(leadKindLabel("parts_request"), "parts request")
  assert.equal(leadKindLabel(null), "enquiry")
  assert.equal(leadSourceLabel({ source: "website_parts", kind: "parts_request" }), "website parts · parts request")
  assert.equal(leadSourceLabel({ source: null, kind: null }), "unknown · enquiry")
  assert.equal(leadCampaign({ utm_source: "  Google " }), "google")
  assert.equal(leadCampaign({ utm_source: null }), "no campaign tag")
  assert.equal(leadCampaign({ utm_source: "x".repeat(200) }).length, 60)
})

test("growth: entry page falls back and ignores non-site URLs", () => {
  assert.equal(leadEntryPath({ landing: "/faults/battery-drain", from_path: "/", submit_path: "/spare-parts" }), "/faults/battery-drain")
  assert.equal(leadEntryPath({ landing: "https://evil.example", from_path: null, submit_path: "/spare-parts" }), "/spare-parts")
  assert.equal(leadEntryPath({ landing: null, from_path: null, submit_path: null }), null)
})

test("growth: entry pages group by section, including Arabic paths", () => {
  assert.equal(entryPageGroup("/"), "Home")
  assert.equal(entryPageGroup("/ar"), "Home")
  assert.equal(entryPageGroup("/ar/faults/battery-drain?utm_source=x"), "Fault guides")
  assert.equal(entryPageGroup("/brands/bmw/models/x5"), "Model guides")
  assert.equal(entryPageGroup("/brands/bmw"), "Brand pages")
  assert.equal(entryPageGroup("/spare-parts"), "Spare parts")
  assert.equal(entryPageGroup(null), "Unknown")
  assert.equal(entryPageGroup("/contact"), "Other pages")
})

test("approvals: only active Owner and General Manager may approve", () => {
  assert.equal(canApproveGuides("owner"), true)
  assert.equal(canApproveGuides("general_manager"), true)
  assert.equal(canApproveGuides("owner", false), false)
  for (const role of ["service_advisor", "technician", "admin", "", null, undefined]) assert.equal(canApproveGuides(role), false, String(role))
})

test("approvals: code sign-off wins over stored approval", () => {
  const code = { by: "Code", date: "2026-11-01" }
  const stored = new Map([["fault:x", approval]])
  assert.equal(resolveReview(code, stored, "fault:x"), code)
  assert.equal(resolveReview(null, stored, "fault:x"), approval)
  assert.equal(resolveReview(null, stored, "fault:y"), null)
})

test("approvals: reviewer name and date are validated", () => {
  assert.deepEqual(validateApproval("  Adel   Shenotey ", "2026-12-20", today), { ok: true, review: approval })
  assert.deepEqual(validateApproval("A", "2026-12-20", today), { ok: false, error: "name" })
  assert.deepEqual(validateApproval("<script>", "2026-12-20", today), { ok: false, error: "name" })
  assert.deepEqual(validateApproval(42, "2026-12-20", today), { ok: false, error: "name" })
  assert.deepEqual(validateApproval("Adel", "2027-02-01", today), { ok: false, error: "date" })
  assert.deepEqual(validateApproval("Adel", "not-a-date", today), { ok: false, error: "date" })
})

test("approvals: only catalog guides can be approved", () => {
  assert.ok(findGuideEntry("model:bmw/x5"))
  assert.equal(findGuideEntry("model:bmw/../../admin"), undefined)
  assert.equal(findGuideEntry({ key: "fault:battery-drain" }), undefined)
  const keys = guideCatalog().map((g) => g.key)
  assert.equal(new Set(keys).size, keys.length)
})

test("links: BMW drafts stay unlinked and out of the sitemap until approved", () => {
  const live = new Set(["bmw"])
  const none = new Map()
  assert.deepEqual(linkableModels("bmw", none, false, today), [])
  assert.equal(linkableModels("bmw", none, true, today).length, 2)
  assert.ok(!publishedGuidePaths(live, today, none).some((p) => p.startsWith("/brands/bmw/")))

  const approved = new Map([[modelKey("bmw", "x5"), approval]])
  assert.deepEqual(linkableModels("bmw", approved, false, today).map((m) => m.slug), ["x5"])
  assert.ok(publishedGuidePaths(live, today, approved).includes("/brands/bmw/models/x5"))
  assert.ok(!publishedGuidePaths(new Set(), today, approved).includes("/brands/bmw/models/x5"))
})

test("BMW: guides link only to real brands, services and faults", () => {
  const doc = seedDocument()
  const problems = guideIntegrityProblems(new Set(doc.brands.map((b) => b.slug)), new Set(doc.services.map((s) => s.slug)))
  assert.deepEqual(problems, [])
})

test("BMW: fresh seed has a visible brand with its logo and no missing hero", () => {
  const doc = normalizeDocument(seedDocument())
  const bmw = doc.brands.find((b) => b.slug === "bmw")
  assert.ok(bmw?.visible)
  assert.equal(bmw.heroImageId, null)
  assert.ok(doc.media.some((m) => m.id === bmw.logoId))
  assert.ok(doc.appliedSeeds.includes(BMW_BRAND_SEED))
})

test("BMW: saved content gets BMW hidden, once, and a deletion sticks", () => {
  const saved = seedDocument()
  saved.brands = saved.brands.filter((b) => b.slug !== "bmw")
  saved.media = saved.media.filter((m) => m.id !== "logo-bmw")
  saved.appliedSeeds = saved.appliedSeeds.filter((s) => s !== BMW_BRAND_SEED)
  const before = saved.brands.map((b) => ({ slug: b.slug, visible: b.visible }))

  const doc = normalizeDocument(JSON.parse(JSON.stringify(saved)))
  const bmw = doc.brands.find((b) => b.slug === "bmw")
  assert.equal(bmw?.visible, false)
  assert.ok(doc.media.some((m) => m.id === "logo-bmw"))
  assert.deepEqual(doc.brands.filter((b) => b.slug !== "bmw").map((b) => ({ slug: b.slug, visible: b.visible })), before)

  doc.brands = doc.brands.filter((b) => b.slug !== "bmw")
  const again = normalizeDocument(JSON.parse(JSON.stringify(doc)))
  assert.equal(again.brands.some((b) => b.slug === "bmw"), false)
})
