import { test } from "node:test"
import assert from "node:assert/strict"
import { PERSONAS, resetDemoState, state } from "../lib/parts-network/demo-store"
import { market, resetMarketState } from "../lib/parts-network/market/store"
import {
  MarketError,
  acceptQuotes,
  applyOrderAction,
  canSeeOrder,
  checkVin,
  compareLine,
  createRequest,
  decideRegistration,
  recordInstallation,
  submitQuote,
  submitRegistration,
} from "../lib/parts-network/market/engine"
import { importInventory, parseCsv } from "../lib/parts-network/market/inventory"

const who = (id: string) => PERSONAS.find((p) => p.userId === id)!
const admin = who("u-admin")
const buyer = who("u-parts")
const otherGarage = who("u-sharjah")
const supplier = who("u-sup-gulf")

function fresh() {
  resetDemoState()
  resetMarketState()
}

const vehicle = { vin: null, make: "Toyota", model: "Land Cruiser", year: 2022, engine: null }

function newRequest(key = "k-1") {
  return createRequest(
    {
      idempotencyKey: key,
      jobCardId: "JC-TEST",
      customerOrgId: null,
      vehicle,
      lines: [
        { description: "Front brake pads", oemNumber: "04465-60320", quantity: 1, qualities: [], notes: "" },
        { description: "Oil filter", oemNumber: "90915-YZZD4", quantity: 2, qualities: ["genuine"], notes: "" },
      ],
      photos: [],
    },
    buyer,
  )
}

test("registration requires admin approval and is not duplicated", () => {
  fresh()
  const input = { kind: "supplier" as const, businessName: "Test Parts LLC", contactName: "T", email: "t@example.com", phone: "+971500000000", city: "Dubai", tradeLicence: "TL-1", licenceExpiry: "2028-01-01", brands: ["Toyota"], licenceDocument: null }
  const reg = submitRegistration(input, "self")
  assert.equal(reg.status, "pending")
  assert.throws(() => submitRegistration(input, "self"), MarketError)
  assert.throws(() => decideRegistration(reg.id, "approved", buyer, ""), MarketError)
  const ok = decideRegistration(reg.id, "approved", admin, "checked licence")
  assert.equal(ok.status, "approved")
  assert.ok(market().orgs.some((o) => o.name === "Test Parts LLC"))
})

test("VIN check flags a check-digit mismatch without inventing vehicle data", () => {
  const r = checkVin("1HGCM82643A004352")
  assert.match(r.note, /does not match/)
  assert.equal(r.source.kind, "demo")
  assert.equal(checkVin("1HGCM8263IA004352").valid, false)
})

test("multi-line request is idempotent and auto-matched", () => {
  fresh()
  const a = newRequest("same")
  const b = newRequest("same")
  assert.equal(a.request.id, b.request.id)
  assert.equal(b.reused, true)
  assert.equal(a.request.lines.length, 2)
  assert.ok(a.request.matches.length > 0)
})

test("full workflow: quote, compare, accept, invoice, ship, receive, passport, install, warranty", () => {
  fresh()
  const { request } = newRequest()
  const line = request.lines[0]
  const { quote } = submitQuote({ requestId: request.id, lineId: line.id, partNumber: "04465-60320", brand: "Toyota", quality: "genuine", unitPrice: 420, deliveryFee: 20, warrantyMonths: 12, availability: "to_order", leadTimeDays: 2, inventoryItemId: null, notes: "" }, supplier)
  const revised = submitQuote({ requestId: request.id, lineId: line.id, partNumber: "04465-60320", brand: "Toyota", quality: "genuine", unitPrice: 400, deliveryFee: 20, warrantyMonths: 12, availability: "to_order", leadTimeDays: 2, inventoryItemId: null, notes: "" }, supplier)
  assert.equal(revised.revised, true)
  assert.equal(revised.quote.id, quote.id)

  const compared = compareLine(market().requests.find((r) => r.id === request.id)!, line.id)
  assert.equal(compared.length, 1)

  assert.throws(() => acceptQuotes(request.id, [quote.id], otherGarage), MarketError)
  const [order] = acceptQuotes(request.id, [quote.id], buyer)
  assert.equal(order.status, "placed")
  assert.equal(canSeeOrder(order, otherGarage), false)

  let o = applyOrderAction(order.id, { type: "confirm" }, supplier, order.version)
  assert.throws(() => applyOrderAction(order.id, { type: "invoice" }, supplier, o.version - 1), MarketError)
  o = applyOrderAction(order.id, { type: "invoice" }, supplier, o.version)
  assert.ok(o.invoice)
  o = applyOrderAction(order.id, { type: "ship", carrier: "Test", trackingRef: "TRK1", eta: null }, supplier, o.version)
  const serials = Object.fromEntries(o.lines.map((l) => [l.lineId, Array.from({ length: l.quantity }, (_, i) => `SN-${l.lineId}-${i}`)]))
  o = applyOrderAction(order.id, { type: "receive", result: "correct", note: "", serials }, buyer, o.version)
  assert.equal(o.status, "delivered")
  assert.ok(o.passportIds.length > 0)

  const pp = state().passports.find((p) => p.id === o.passportIds[0])!
  assert.equal(pp.installedAt, null)
  const installed = recordInstallation(pp.id, { vin: "JTMHV05J604123456", mileageKm: 42000, technician: "Tech", at: "2026-12-28T10:00:00.000Z" }, buyer)
  assert.ok(installed.installedAt)
  assert.ok(installed.certificates.length > 0, "warranty certificate issued at installation")
  assert.ok(market().crmOutbox.length > 0, "CRM sync events queued")
})

test("CSV import validates rows and does not duplicate items", () => {
  fresh()
  const supplierId = market().suppliers.find((s) => s.orgId === supplier.orgId)!.id
  const csv = "part_number,brand,description,quality,unit_price,quantity,warranty_months,lead_time_days,makes\n04465-60320,Toyota,Pads,genuine,410,5,12,1,Toyota\nBAD,,x,new,-1,1,0,0,\n"
  const first = importInventory(parseCsv(csv), supplierId)
  assert.equal(first.errors.length, 1)
  const again = importInventory(parseCsv(csv), supplierId)
  assert.equal(again.created, 0)
})
