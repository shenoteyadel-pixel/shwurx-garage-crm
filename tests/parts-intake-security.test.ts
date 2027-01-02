import { test } from "node:test"
import assert from "node:assert/strict"
import { hashIp, turnstileConfigured, verifyTurnstile } from "../lib/website/turnstile"
import { parseAttributionField, partsFingerprint } from "../lib/website/parts-intake"

const env = { TURNSTILE_SECRET_KEY: "secret", NEXT_PUBLIC_TURNSTILE_SITE_KEY: "site" } as unknown as NodeJS.ProcessEnv
const reply = (body: unknown, ok = true) => (async () => new Response(JSON.stringify(body), { status: ok ? 200 : 500 })) as typeof fetch

test("turnstile fails closed without keys, token or a Cloudflare pass", async () => {
  assert.equal(turnstileConfigured({} as NodeJS.ProcessEnv), false)
  assert.equal(await verifyTurnstile("t", null, { env: {} as NodeJS.ProcessEnv }), "unconfigured")
  assert.equal(await verifyTurnstile("", null, { env }), "missing_token")
  assert.equal(await verifyTurnstile("t", null, { env, fetchImpl: reply({ success: false }) }), "failed")
  assert.equal(await verifyTurnstile("t", null, { env, fetchImpl: reply({}, false) }), "unreachable")
  const boom = (async () => {
    throw new Error("net")
  }) as typeof fetch
  assert.equal(await verifyTurnstile("t", null, { env, fetchImpl: boom }), "unreachable")
})

test("turnstile passes only a successful response for the expected action", async () => {
  assert.equal(await verifyTurnstile("t", "1.2.3.4", { env, action: "parts_request", fetchImpl: reply({ success: true, action: "parts_request" }) }), "ok")
  assert.equal(await verifyTurnstile("t", null, { env, action: "parts_request", fetchImpl: reply({ success: true, action: "login" }) }), "failed")
})

test("ip addresses are hashed, never stored raw", () => {
  const h = hashIp("1.2.3.4")
  assert.ok(h && !h.includes("1.2.3.4"))
  assert.equal(hashIp(null), null)
})

test("the same part request from the same phone gives the same fingerprint", () => {
  const base = { phoneDigits: "971500000000", brand: "porsche", model: "Cayenne", partNumber: null, details: "Front  air spring", items: [{ description: "Air spring", quantity: 1 }] }
  assert.equal(partsFingerprint(base), partsFingerprint({ ...base, model: " cayenne ", details: "front air spring" }))
  assert.notEqual(partsFingerprint(base), partsFingerprint({ ...base, phoneDigits: "971500000001" }))
})

test("bad attribution input is ignored safely", () => {
  assert.deepEqual(parseAttributionField("not json"), { first: {}, latest: {} })
  assert.deepEqual(parseAttributionField("x".repeat(5000)), { first: {}, latest: {} })
  assert.deepEqual(parseAttributionField(JSON.stringify({ first: { utm_source: "google" }, latest: [] })), { first: { utm_source: "google" }, latest: {} })
})
