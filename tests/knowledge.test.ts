import { test } from "node:test"
import assert from "node:assert/strict"
import {
  cleanTags,
  emptyKnowledge,
  facetCounts,
  knowledgeFrom,
  knowledgeHref,
  knowledgeIssues,
  matchesKnowledge,
  parseTagInput,
  readKnowledgeFilters,
  videoEmbedUrl,
} from "../lib/knowledge"

test("tags are trimmed, de-duplicated and fault codes validated", () => {
  assert.deepEqual(parseTagInput(" B58 , b58,\nN63 ,, ", "engines"), ["B58", "N63"])
  assert.deepEqual(parseTagInput("p0300, P0171, 12345, P03", "faultCodes"), ["P0300", "P0171"])
  assert.deepEqual(cleanTags("not an array", "models"), [])
  assert.equal(cleanTags(Array.from({ length: 50 }, (_, i) => `t${i}`), "systems").length, 20)
})

test("knowledgeFrom fills defaults for old articles and ignores bad values", () => {
  assert.deepEqual(knowledgeFrom(undefined), emptyKnowledge())
  const k = knowledgeFrom({ kind: "case_study", aiAssisted: "yes", engines: ["S58", 4], videoUrl: "  x  " })
  assert.equal(k.kind, "case_study")
  assert.equal(k.aiAssisted, false)
  assert.deepEqual(k.engines, ["S58"])
  assert.equal(k.videoUrl, "x")
})

test("only https YouTube and Vimeo links embed", () => {
  assert.equal(videoEmbedUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ"), "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ")
  assert.equal(videoEmbedUrl("https://youtu.be/dQw4w9WgXcQ"), "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ")
  assert.equal(videoEmbedUrl("https://vimeo.com/123456789"), "https://player.vimeo.com/video/123456789")
  assert.equal(videoEmbedUrl("http://youtu.be/dQw4w9WgXcQ"), null)
  assert.equal(videoEmbedUrl("https://evil.example/watch?v=dQw4w9WgXcQ"), null)
  assert.equal(videoEmbedUrl("javascript:alert(1)"), null)
})

test("case studies need a real cover and a recorded symptom, code or repair", () => {
  const k = { ...emptyKnowledge(), kind: "case_study" as const }
  assert.equal(knowledgeIssues({ knowledge: k, coverUrl: "/c.jpg", coverIllustrative: true }).length, 2)
  assert.deepEqual(knowledgeIssues({ knowledge: { ...k, faultCodes: ["P0300"] }, coverUrl: "/c.jpg", coverIllustrative: false }), [])
  assert.deepEqual(knowledgeIssues({ knowledge: emptyKnowledge(), coverUrl: null, coverIllustrative: false }), [])
  assert.equal(knowledgeIssues({ knowledge: { ...emptyKnowledge(), videoUrl: "https://x.com/v" }, coverUrl: null, coverIllustrative: false }).length, 1)
})

test("filters match tags case-insensitively and facets count usage", () => {
  const a = { brandSlug: "bmw", knowledge: { ...emptyKnowledge(), engines: ["B58"], faultCodes: ["P0300"] } }
  const b = { brandSlug: "porsche", knowledge: { ...emptyKnowledge(), kind: "case_study" as const, engines: ["b58", "MA1"] } }
  const f = readKnowledgeFilters({ engine: "b58", code: "p0300" })
  assert.equal(f.tags.faultCodes, "P0300")
  assert.equal(matchesKnowledge(a, f), true)
  assert.equal(matchesKnowledge(b, f), false)
  assert.equal(matchesKnowledge(b, readKnowledgeFilters({ type: "case_study", brand: "porsche" })), true)
  assert.equal(readKnowledgeFilters({ type: "bogus" }).kind, undefined)
  assert.deepEqual(facetCounts([a, b], "engines"), [{ value: "B58", count: 2 }, { value: "MA1", count: 1 }])
  assert.equal(knowledgeHref("ar", { engine: "B58", brand: undefined }), "/ar/knowledge?engine=B58")
})
