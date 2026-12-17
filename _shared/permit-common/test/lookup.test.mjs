// Exact-address lookup over one site-address field or a list of address parts; form-body ids without URLSearchParams.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import { matchingParcels } from '../pipeline.mjs'

const feat = (a) => ({ attributes: a })

test('one site-address field: exact street line only', () => {
  const L = { idField: 'parno', situs: 'SITEADD' }
  const f = [feat({ parno: '1', SITEADD: '12 OAK  ST' }), feat({ parno: '2', SITEADD: '12 OAK ST APT 3' })]
  assert.deepEqual(matchingParcels(f, L, '12 Oak St'), ['1'])
})

test('address parts are joined, empty parts skipped', () => {
  const L = { idField: 'prop_id', situs: ['situs_num', 'situs_street_prefx', 'situs_street', 'situs_street_suffix'] }
  const f = [
    feat({ prop_id: 10, situs_num: '450', situs_street_prefx: '', situs_street: 'LANDA', situs_street_suffix: 'ST' }),
    feat({ prop_id: 11, situs_num: '450', situs_street_prefx: 'W', situs_street: 'LANDA', situs_street_suffix: 'ST' }),
  ]
  assert.deepEqual(matchingParcels(f, L, '450 LANDA ST'), ['10'])
  assert.deepEqual(matchingParcels(f, L, '450 W LANDA ST'), ['11'])
  assert.deepEqual(matchingParcels(f, L, '450 LANDA AVE'), [])
})

test('requestedId reads a form-body field in a sandbox without URLSearchParams', () => {
  const src = fs.readFileSync(new URL('../common.js', import.meta.url), 'utf8')
  const ctx = vm.createContext({ module: { exports: {} }, exports: {}, console })
  vm.runInContext(src + '\n;globalThis.__rid = requestedId;', ctx)
  assert.equal(typeof ctx.URLSearchParams, 'undefined')
  const rid = ctx.__rid
  assert.equal(rid({ body: 'a=1&PermitNo=BLD%2D2026+001&b=2' }, { idParam: 'PermitNo' }), 'BLD-2026 001')
  assert.equal(rid({ body: 'a=1' }, { idParam: 'PermitNo', fields: {} }), null)
})

test('a numeric id field compared unquoted is the requested id, before a scoping literal', () => {
  const src = fs.readFileSync(new URL('../common.js', import.meta.url), 'utf8')
  const ctx = vm.createContext({ module: { exports: {} }, exports: {}, console })
  vm.runInContext(src + '\n;globalThis.__rid = requestedId;', ctx)
  const req = { multiValueQueryString: { where: ["(COUNTY = 'Kent County') AND (OBJECTID=175)"] } }
  assert.equal(ctx.__rid(req, { fields: { permit_number: 'OBJECTID' } }), '175')
  const q = { multiValueQueryString: { where: ["(COUNTY = 'Kent County') AND (PERMIT='B-1')"] } }
  assert.equal(ctx.__rid(q, { fields: { permit_number: 'PERMIT' } }), 'B-1')
})

import { addressFromFeatures } from '../pipeline.mjs'

test('parcel -> its one site address (parts, city, zip); repeats count once', () => {
  const L = { idField: 'PIN', situs: ['HouseNumber', 'StreetName'], city: 'CommunityName', zip: 'Zip' }
  const a = { PIN: '1', HouseNumber: '30648', StreetName: 'IRON BRANCH RD', CommunityName: 'Dagsboro', Zip: 19939 }
  assert.deepEqual(addressFromFeatures([feat(a), feat(a)], L, 'DE'), { address: '30648 IRON BRANCH RD, DAGSBORO, DE 19939' })
})

test('two different addresses, or none with a house number, give no address', () => {
  const L = { idField: 'PIN', situs: 'SITE' }
  assert.match(addressFromFeatures([feat({ SITE: '1 A ST' }), feat({ SITE: '3 A ST' })], L, 'WA').reason, /2 different/)
  assert.match(addressFromFeatures([feat({ SITE: 'A ST' })], L, 'WA').reason, /no site address/)
  assert.deepEqual(addressFromFeatures([feat({ SITE: '12  oak st' })], L, 'WA'), { address: '12 OAK ST, WA' })
})
