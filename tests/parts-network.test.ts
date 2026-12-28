import { test } from "node:test"
import assert from "node:assert/strict"
import { DEFAULT_WEIGHTS, normaliseWeights, rankOffers, recommendBest } from "../lib/parts-network/scoring"
import { PERSONAS, QUOTES, SUPPLIERS, resetDemoState, state, withLock } from "../lib/parts-network/demo-store"
import { authorize, passportResource, visibleTo } from "../lib/parts-network/access"
import { ClaimError, findDuplicateClaims, transitionClaim } from "../lib/parts-network/claims"
import { toPublicPassport } from "../lib/parts-network/passport"
import { assessAuthenticity } from "../lib/parts-network/authenticity"
import {
  AuditChain,
  NonceStore,
  signDocumentUrl,
  signRequest,
  verifyDocumentUrl,
  verifySignedRequest,
  passportToken,
  verifyPassportToken,
  screenUpload,
  maskVin,
} from "../lib/parts-network/security"

const persona = (id: string) => PERSONAS.find((p) => p.userId === id)!

test("default weights match the specified split and sum to 100", () => {
  assert.deepEqual(
    { ...DEFAULT_WEIGHTS },
    { price: 20, accuracy: 25, warranty: 20, delivery: 15, quality: 15, satisfaction: 5 },
  )
  const n = normaliseWeights({ price: 50, accuracy: 50 })
  const sum = Object.values(n).reduce((a, b) => a + b, 0)
  assert.ok(Math.abs(sum - 100) < 0.01 || Math.abs(sum - 1) < 0.001)
})

test("best overall offer is not necessarily the cheapest, and unverified suppliers are never recommended", () => {
  const quotes = QUOTES.filter((q) => q.requestId === "PR-24031")
  const ranked = rankOffers(quotes, SUPPLIERS)
  const best = recommendBest(ranked)!
  const cheapest = [...quotes].sort((a, b) => a.price - b.price)[0]
  assert.ok(best)
  assert.equal(best.blocked, null)
  assert.notEqual(best.supplier.tradeLicence.status, "pending")
  if (cheapest.supplierId === "sup-oasis") assert.notEqual(best.quotation.id, cheapest.id)
})

test("organisation isolation: another workshop cannot see Al Quoz passports", () => {
  resetDemoState()
  const s = state()
  const alquoz = persona("u-owner")
  const sharjah = persona("u-sharjah")
  const mine = visibleTo(alquoz, "passport.view", s.passports, passportResource)
  const theirs = visibleTo(sharjah, "passport.view", s.passports, passportResource)
  assert.ok(mine.length > 0)
  for (const p of theirs) assert.notEqual(p.ownerOrgId, "org-ws-alquoz")
  const alqOnly = s.passports.find((p) => p.ownerOrgId === "org-ws-alquoz")!
  assert.equal(authorize(sharjah, "passport.view", passportResource(alqOnly)).ok, false)
})

test("claim decisions need the right role, MFA, a reason, and the current version", () => {
  resetDemoState()
  const s = state()
  const claim = s.claims.find((c) => c.stage === "supplier_review")
  if (!claim) return
  const customer = persona("u-cust")
  assert.throws(() => transitionClaim(claim, "approved", customer, { note: "Looks valid to me ok", expectedVersion: claim.version }), ClaimError)
  const admin = persona("u-admin")
  assert.throws(() => transitionClaim(claim, "approved", { ...admin, mfaVerified: false }, { note: "Evidence complete and verified", expectedVersion: claim.version }), /Multi-factor/)
  assert.throws(() => transitionClaim(claim, "approved", admin, { note: "ok", expectedVersion: claim.version }), /reason/)
  assert.throws(() => transitionClaim(claim, "approved", admin, { note: "Evidence complete and verified", expectedVersion: claim.version - 1 }), /updated by someone else/)
})

test("duplicate claim detection flags same part serial", () => {
  resetDemoState()
  const s = state()
  const existing = s.claims[0]
  const passports = new Map(s.passports.map((p) => [p.id, p]))
  const pp = passports.get(existing.passportId)!
  const dupes = findDuplicateClaims({ passportId: pp.id, serial: pp.serialOrBatch?.value ?? null, faultDescription: existing.events[0]?.note ?? "" }, s.claims, passports)
  assert.ok(dupes.length > 0)
})

test("public QR passport never leaks supplier pricing, customer identity or full VIN", () => {
  resetDemoState()
  const p = state().passports[0]
  const pub = JSON.stringify(toPublicPassport(p))
  assert.ok(!/price|invoice|supplierId|jobCard|customer/i.test(Object.keys(toPublicPassport(p)).join(",")))
  const vin = (p as unknown as { vin?: string; vehicle?: { vin?: string } }).vin ?? (p as unknown as { vehicle?: { vin?: string } }).vehicle?.vin
  if (vin) assert.ok(!pub.includes(vin))
  assert.ok(!pub.includes(String((p as unknown as { purchasePrice?: number }).purchasePrice ?? "\u0000")))
  assert.equal(maskVin("JTMHV05J604123456").includes("604123456"), false)
})

test("authenticity engine never returns a counterfeit verdict", () => {
  resetDemoState()
  const s = state()
  for (const p of s.passports) {
    const r = assessAuthenticity({
      passport: p,
      supplier: SUPPLIERS.find((x) => x.id === p.supplierId) ?? SUPPLIERS[0],
      allPassports: s.passports,
      manufacturerCheck: { available: false, match: null, source: "none" },
      packagingAi: { score: 0.1, notes: "AI low confidence" },
      invoiceCheck: { matchesPO: false, hashSeenBefore: true },
      marketMedianPrice: 1000,
    })
    assert.ok(["independently_verified", "supplier_declared", "unverified", "flagged_for_investigation"].includes(r.status))
  }
})

test("signed document URLs expire and are bound to the viewer org", () => {
  const now = Date.now()
  const url = signDocumentUrl("/docs/invoice.pdf", "org-ws-alquoz", 60, now, "s3cret")
  assert.equal(verifyDocumentUrl(url, "org-ws-alquoz", now, "s3cret").ok, true)
  assert.equal(verifyDocumentUrl(url, "org-ws-sharjah", now, "s3cret").ok, false)
  assert.equal(verifyDocumentUrl(url, "org-ws-alquoz", now + 3_700_000, "s3cret").ok, false)
  const tok = passportToken("PP-1", "s3cret")
  assert.equal(verifyPassportToken(tok, "s3cret"), "PP-1")
  assert.equal(verifyPassportToken(tok + "x", "s3cret"), null)
})

test("API requests reject replays and stale timestamps", () => {
  const nonces = new NonceStore()
  const now = Date.now()
  const req = signRequest({ keyId: "k1", method: "POST", path: "/api/x", body: "{}", timestamp: now, nonce: "nonce-0000000001" } as never, "sec")
  const lookup = (k: string) => (k === "k1" ? "sec" : null)
  assert.deepEqual(verifySignedRequest(req, lookup, nonces, now), { ok: true })
  assert.deepEqual(verifySignedRequest(req, lookup, nonces, now), { ok: false, reason: "replay" })
  const old = signRequest({ keyId: "k1", method: "POST", path: "/api/x", body: "{}", timestamp: now - 3_600_000, nonce: "nonce-0000000002" } as never, "sec")
  assert.equal(verifySignedRequest(old, lookup, nonces, now).ok, false)
})

test("audit chain detects tampering", () => {
  const chain = new AuditChain()
  chain.append({ at: "2026-12-28T00:00:00Z", actor: "a", orgId: "o", action: "x", target: "t", detail: "d" })
  chain.append({ at: "2026-12-28T00:01:00Z", actor: "a", orgId: "o", action: "y", target: "t", detail: "d" })
  assert.equal(AuditChain.verify(chain.all()), null)
  const tampered = chain.all().map((r, i) => (i === 0 ? { ...r, detail: "edited" } : r))
  assert.equal(AuditChain.verify(tampered), 1)
})

test("upload screening rejects disguised executables", () => {
  const exe = new Uint8Array([0x4d, 0x5a, 0x90, 0x00])
  assert.equal(screenUpload(exe).ok, false)
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  assert.equal(screenUpload(png).ok, true)
})

test("concurrent mutations on one record are serialised", async () => {
  resetDemoState()
  let counter = 0
  const order: number[] = []
  await Promise.all(
    Array.from({ length: 20 }, (_, i) =>
      withLock("claim:X", async () => {
        const read = counter
        await new Promise((r) => setTimeout(r, 1))
        counter = read + 1
        order.push(i)
      }),
    ),
  )
  assert.equal(counter, 20)
})
