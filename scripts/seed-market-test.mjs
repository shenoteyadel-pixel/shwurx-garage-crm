// Seeds synthetic marketplace businesses and test logins. Safe to re-run.
// Usage: node scripts/seed-market-test.mjs   (needs SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY)
import { createClient } from '@supabase/supabase-js'
import { randomBytes } from 'node:crypto'

const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !key) throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY')
const db = createClient(url, key, { auth: { persistSession: false } })

const DOMAIN = 'pn-test.swurx.app'
const password = process.env.PN_TEST_PASSWORD || `Pn-${randomBytes(6).toString('hex')}!`

const accounts = [
  { key: 'admin', email: `admin@${DOMAIN}`, name: 'SWURX Admin (Test)' },
  { key: 'workshop', email: `workshop@${DOMAIN}`, name: 'Al Quoz Auto Care (Test)' },
  { key: 'customer', email: `customer@${DOMAIN}`, name: 'Fleet Customer (Test)' },
  { key: 'sup1', email: `supplier1@${DOMAIN}`, name: 'Gulf Genuine Parts (Test)' },
  { key: 'sup2', email: `supplier2@${DOMAIN}`, name: 'Desert Aftermarket Trading (Test)' },
  { key: 'sup3', email: `supplier3@${DOMAIN}`, name: 'Riyadh OEM Supply (Test)' },
]

async function ensureUser(email) {
  for (let page = 1; page < 50; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 })
    if (error) throw error
    const found = data.users.find((u) => u.email === email)
    if (found) {
      await db.auth.admin.updateUserById(found.id, { password })
      return found.id
    }
    if (data.users.length < 200) break
  }
  const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw error
  return data.user.id
}

async function ensureOrg(name, type, country) {
  const { data: existing } = await db.from('pn_organizations').select('id').eq('name', name).eq('is_synthetic', true).maybeSingle()
  if (existing) return existing.id
  const { data, error } = await db.from('pn_organizations').insert({ name, type, country, verified: true, is_synthetic: true }).select('id').single()
  if (error) throw error
  return data.id
}

async function member(org_id, user_id, role) {
  const { error } = await db.from('pn_memberships').upsert({ org_id, user_id, role }, { onConflict: 'org_id,user_id', ignoreDuplicates: true })
  if (error) throw error
}

const users = {}
for (const a of accounts) users[a.key] = await ensureUser(a.email)

const swurxOrg = await ensureOrg('SWURX Operations (Test)', 'swurx', 'AE')
await member(swurxOrg, users.admin, 'swurx_admin')
const workshopOrg = await ensureOrg(accounts[1].name, 'workshop', 'AE')
await member(workshopOrg, users.workshop, 'workshop_owner')
const customerOrg = await ensureOrg(accounts[2].name, 'customer', 'AE')
await member(customerOrg, users.customer, 'customer')

const suppliers = [
  {
    acc: 'sup1', country: 'AE', licence: 'TEST-DXB-100231',
    coverage: [{ country: 'AE', city: null, min_days: 0, max_days: 1, delivery_fee: 25, currency: 'AED' }, { country: 'OM', city: null, min_days: 2, max_days: 4, delivery_fee: 8, currency: 'OMR' }],
    stock: [
      ['04465-0K290', 'Toyota', 'Front brake pad set', 'genuine', 420, 'AED', 12, 12, 1, ['Toyota', 'Lexus']],
      ['17801-0P051', 'Toyota', 'Air filter element', 'genuine', 95, 'AED', 30, 6, 0, ['Toyota']],
      ['90915-YZZE1', 'Toyota', 'Oil filter', 'genuine', 38, 'AED', 80, 6, 0, ['Toyota', 'Lexus']],
    ],
  },
  {
    acc: 'sup2', country: 'AE', licence: 'TEST-SHJ-552190',
    coverage: [{ country: 'AE', city: null, min_days: 1, max_days: 2, delivery_fee: 15, currency: 'AED' }, { country: 'SA', city: null, min_days: 3, max_days: 5, delivery_fee: 40, currency: 'SAR' }],
    stock: [
      ['04465-0K290', 'Brembo', 'Front brake pad set (P83 equivalent)', 'aftermarket', 240, 'AED', 20, 12, 1, ['Toyota']],
      ['MR-55A-NISSAN', 'Bosch', 'Alternator 12V 130A', 'aftermarket', 890, 'AED', 4, 12, 2, ['Nissan']],
      ['26300-35505', 'Mann', 'Oil filter', 'oem_supplier', 28, 'AED', 60, 6, 1, ['Hyundai', 'Kia']],
    ],
  },
  {
    acc: 'sup3', country: 'SA', licence: 'TEST-RUH-7781002',
    coverage: [{ country: 'SA', city: null, min_days: 0, max_days: 2, delivery_fee: 30, currency: 'SAR' }, { country: 'AE', city: null, min_days: 3, max_days: 6, delivery_fee: 60, currency: 'AED' }],
    stock: [
      ['04465-0K290', 'Aisin', 'Front brake pad set', 'oem_supplier', 310, 'AED', 15, 12, 3, ['Toyota']],
      ['48510-80431', 'KYB', 'Front shock absorber', 'oem_supplier', 520, 'AED', 8, 24, 3, ['Toyota']],
    ],
  },
]

for (const s of suppliers) {
  const acc = accounts.find((a) => a.key === s.acc)
  const orgId = await ensureOrg(acc.name, 'supplier', s.country)
  await member(orgId, users[s.acc], 'supplier_admin')

  let { data: sup } = await db.from('pn_suppliers').select('id').eq('org_id', orgId).maybeSingle()
  if (!sup) {
    const { data, error } = await db.from('pn_suppliers').insert({
      org_id: orgId, name: acc.name, trade_licence_number: s.licence, trade_licence_status: 'verified',
      trade_licence_expires_at: '2028-12-31', trade_licence_verified_by: users.admin, trade_licence_verified_at: new Date().toISOString(),
    }).select('id').single()
    if (error) throw error
    sup = data
  }

  await db.from('pn_supplier_coverage').delete().eq('supplier_id', sup.id)
  const { error: covErr } = await db.from('pn_supplier_coverage').insert(s.coverage.map((c) => ({ ...c, supplier_id: sup.id })))
  if (covErr) throw covErr

  await db.from('pn_market_inventory').delete().eq('supplier_id', sup.id)
  const { error: invErr } = await db.from('pn_market_inventory').insert(s.stock.map(([part_number, brand, description, quality, unit_price, currency, quantity, warranty_months, lead_time_days, makes]) => ({
    supplier_id: sup.id, part_number, brand, description, quality, unit_price, currency, quantity, reserved: 0, warranty_months, lead_time_days, makes,
  })))
  if (invErr) throw invErr
}

console.log('Seeded synthetic marketplace data.')
console.log(`Password for all test logins: ${password}`)
for (const a of accounts) console.log(`  ${a.key.padEnd(9)} ${a.email}`)
