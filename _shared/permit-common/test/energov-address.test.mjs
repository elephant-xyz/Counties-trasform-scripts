// EnerGov: a street line whose AddressLine2 already ends with the street type does not get it twice.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'

const load = () => {
  const src = fs.readFileSync(new URL('../common.js', import.meta.url), 'utf8') + '\n' + fs.readFileSync(new URL('../../permit-energov/vendor.js', import.meta.url), 'utf8')
  const ctx = vm.createContext({ module: { exports: {} }, exports: {}, console })
  vm.runInContext(src + '\n;globalThis.__V = VENDOR;', ctx)
  return ctx.__V
}
const rec = (a) => ({ CaseNumber: 'DECK-000529', MainParcel: '063018M D 02500', Address: { PreDirection: ' ', PostDirection: '', City: 'CLARKSVILLE', StateName: 'TN', PostalCode: '37042', UnitOrSuite: '', ...a } })

test('AddressLine2 that already ends with the street type', () => {
  const V = load()
  assert.equal(V.normalize(rec({ AddressLine1: '1548', AddressLine2: 'CEDAR SPRINGS CIR', StreetTypeName: 'CIR' }), {}).address.line, '1548 CEDAR SPRINGS CIR')
  assert.equal(V.normalize(rec({ AddressLine1: '205', AddressLine2: 'CAVE ST', StreetTypeName: 'ST' }), {}).address.line, '205 CAVE ST')
})

test('AddressLine2 without the type still gets it; a one-line address is unchanged', () => {
  const V = load()
  assert.equal(V.normalize(rec({ AddressLine1: '205', AddressLine2: 'CAVE', StreetTypeName: 'ST' }), {}).address.line, '205 CAVE ST')
  assert.equal(V.normalize(rec({ AddressLine1: '205 CHESHIRE RD', AddressLine2: '', StreetTypeName: '' }), {}).address.line, '205 CHESHIRE RD')
  assert.equal(V.normalize(rec({ AddressLine1: '12', AddressLine2: 'ST CLAIR', StreetTypeName: 'AVE', PreDirection: 'N' }), {}).address.line, '12 N ST CLAIR AVE')
})
