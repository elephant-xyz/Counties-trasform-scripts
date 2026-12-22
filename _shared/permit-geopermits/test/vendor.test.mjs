// GeoPermits anonymous answer reader: the site address comes from parcelAddress (+ parcelCity unless "UNINCORPORATED ...").
// Fixtures are trimmed copies (no names) of two Troup County GA answers of 2026-12-17 (applications 752782 and 752687).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'

// the generated handler inlines common.js before the vendor file; do the same here
const common = fs.readFileSync(new URL('../../permit-common/common.js', import.meta.url), 'utf8')
const src = fs.readFileSync(new URL('../vendor.js', import.meta.url), 'utf8')
const ctx = vm.createContext({ module: { exports: {} }, exports: {}, console })
vm.runInContext(common + '\n' + src + '\n;globalThis.__V = VENDOR; globalThis.__L = addressLine;', ctx)
const V = ctx.__V
const answer = (name) => fs.readFileSync(new URL('fixtures/' + name, import.meta.url), 'utf8')
const plain = (v) => JSON.parse(JSON.stringify(v))

test('a city parcel gives the street line and the city', () => {
  const [rec] = V.rows(answer('city.json'))
  const n = V.normalize(rec)
  assert.equal(n.permit_number, '752782')
  assert.equal(n.parcel, '0502C005040')
  assert.deepEqual(plain(n.address), { line: '426 NEW FRANKLIN RD', city: 'LAGRANGE' })
  assert.equal(ctx.__L(n.address, 'GA'), '426 NEW FRANKLIN RD, LAGRANGE, GA')
})

test('an UNINCORPORATED parcelCity is not written as a city', () => {
  const [rec] = V.rows(answer('unincorporated.json'))
  const n = V.normalize(rec)
  assert.equal(n.parcel, '0480 000031')
  assert.deepEqual(plain(n.address), { line: '153 LEONARD RD', city: null })
  assert.equal(ctx.__L(n.address, 'GA'), '153 LEONARD RD, GA')
})

test('no parcelAddress gives no address', () => {
  const n = V.normalize({ applicationNumber: 'X-1', parcelId: '0480 000031', parcelAddress: '  ', parcelCity: 'LAGRANGE' })
  assert.equal(n.address, null)
})
