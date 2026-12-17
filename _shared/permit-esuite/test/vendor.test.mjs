// eSuite permit detail page reader: an empty field is no value, never the next label.
// Fixtures are trimmed copies of the layout of a Lawrence IN ContractorPermitDetails.aspx page (permit 2019-00000593).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'

// the generated handler inlines common.js before the vendor file; do the same here
const common = fs.readFileSync(new URL('../../permit-common/common.js', import.meta.url), 'utf8')
const src = fs.readFileSync(new URL('../vendor.js', import.meta.url), 'utf8')
const ctx = vm.createContext({ module: { exports: {} }, exports: {}, console })
vm.runInContext(common + '\n' + src + '\n;globalThis.__V = VENDOR;', ctx)
const V = ctx.__V
const page = (name) => fs.readFileSync(new URL('fixtures/' + name, import.meta.url), 'utf8')

test('an empty Parcel (and Description) gives no parcel, not the next label', () => {
  const [row] = V.rows(page('empty-parcel.html'))
  assert.equal(row.parcel, null)
  assert.equal(row.desc, null)
  const n = V.normalize(row)
  assert.equal(n.parcel, null)
  assert.equal(n.permit_number, '2019-00000593')
  assert.deepEqual(JSON.parse(JSON.stringify(n.address)), { line: '11725 FOX RD #C', city: 'INDIANAPOLIS', state: 'IN', zip: '46236' })
})

test('a filled Parcel is read as printed', () => {
  const [row] = V.rows(page('with-parcel.html'))
  assert.equal(row.parcel, '4908091110050004')
  assert.equal(row.desc, 'GARAGE')
})

test('an empty Application # is no value', () => {
  const [row] = V.rows(page('empty-parcel.html'))
  assert.equal(row.status, 'Permit Completed on 01/15/2021')
})
