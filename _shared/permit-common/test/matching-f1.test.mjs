// Street spelling, a unit on a one-parcel building, the narrower re-query word and the parcel-number field lookup.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { matchingParcels, splitUnit, nameWord, streetKey, parcelsByNumber } from '../pipeline.mjs'

const feat = (a) => ({ attributes: a })
const L = { idField: 'parno', situs: 'siteadd' }

test('street types and directions match in their USPS spelling only', () => {
  const f = [feat({ parno: '3124-41-3577.000', siteadd: '5346  SEACLUSION LP' }), feat({ parno: '9', siteadd: '5346  SEACLUSION CT' })]
  assert.deepEqual(matchingParcels(f, L, '5346 SEACLUSION LOOP'), ['3124-41-3577.000'])
  assert.deepEqual(matchingParcels([feat({ parno: '1', siteadd: '10 NORTH MAIN STREET' })], L, '10 N MAIN ST'), ['1'])
  assert.deepEqual(matchingParcels(f, L, '5346 SEACLUSION DR'), [])
  assert.equal(streetKey('617 ENCINO'), '617 ENCINO')
  assert.deepEqual(matchingParcels([feat({ parno: '1', siteadd: '617 ENCINO' })], L, '617 ENCINO DR'), [], 'a missing street type is not supplied')
})

test('a unit on a building that is one parcel links to that parcel', () => {
  const f = [feat({ parno: '49-01-21-125-006.000-407', siteadd: '11725 FOX RD' }), feat({ parno: '2', siteadd: '11725 HAMBLE DR' })]
  assert.deepEqual(matchingParcels(f, L, '11725 FOX RD #C'), ['49-01-21-125-006.000-407'])
  assert.deepEqual(matchingParcels(f, L, '11725 FOX RD UNIT C'), ['49-01-21-125-006.000-407'])
})

test('a unit is not dropped when the building is several parcels or the units are parcels', () => {
  const two = [feat({ parno: '3137-10-4786.000', siteadd: '3500  OLEANDER DR' }), feat({ parno: '3137-01-5351.000', siteadd: '3500  OLEANDER DR' })]
  assert.deepEqual(matchingParcels(two, L, '3500 OLEANDER DR UNIT E22'), [])
  const condo = [feat({ parno: '1', siteadd: '12 OAK ST' }), feat({ parno: '2', siteadd: '12 OAK ST UNIT 3' })]
  assert.deepEqual(matchingParcels(condo, L, '12 OAK ST UNIT 4'), [])
  assert.deepEqual(matchingParcels(condo, L, '12 OAK ST UNIT 3'), ['2'])
})

test('splitUnit and nameWord', () => {
  assert.deepEqual(splitUnit('11725 FOX RD #C'), { street: '11725 FOX RD', unit: 'C' })
  assert.deepEqual(splitUnit('2002 ENTERPRISE PKWY UNIT 110'), { street: '2002 ENTERPRISE PKWY', unit: '110' })
  assert.equal(splitUnit('12 OAK ST'), null)
  assert.equal(splitUnit('UNIT 4'), null)
  assert.equal(nameWord('60 S LEXINGTON AVE'), 'LEXINGTON')
  assert.equal(nameWord('3 FREEPORT LN'), 'FREEPORT')
  assert.equal(nameWord('15 OREGON AVE'), 'OREGON')
  assert.equal(nameWord('5 N ST'), null)
})

test('parcel-number field: the distinct county ids', () => {
  const Lb = { idField: 'parno', byParcel: 'altparno' }
  assert.deepEqual(parcelsByNumber([feat({ parno: '0926-00-30-1285.000', altparno: 'A71 297' })], Lb), ['0926-00-30-1285.000'])
  assert.deepEqual(parcelsByNumber([feat({ parno: 'a' }), feat({ parno: 'a' }), feat({ parno: 'b' })], Lb), ['a', 'b'])
})

test('a grid road name alone is no site address', async () => {
  const { addressFromFeatures } = await import('../pipeline.mjs')
  const L = { idField: 'parcel_id', situs: 'prop_add', city: 'prop_city', zip: 'prop_zip' }
  const r = addressFromFeatures([feat({ parcel_id: '41-04-14-034-013.000-037', prop_add: '600 N', prop_city: 'GREENWOOD', prop_zip: '46143' })], L, 'IN')
  assert.equal(r.address, undefined)
  assert.equal(addressFromFeatures([feat({ parcel_id: '1', prop_add: '5250 N 625 W', prop_city: 'BARGERSVILLE', prop_zip: '46106' })], L, 'IN').address, '5250 N 625 W, BARGERSVILLE, IN 46106')
})

test('the default list window ends yesterday (UTC), the last whole day', async () => {
  const { defaultEnd } = await import('../test-host.mjs')
  assert.equal(defaultEnd(new Date('2026-12-17T08:29:00Z')), '2026-12-16')
  assert.equal(defaultEnd(new Date('2027-01-01T00:00:00Z')), '2026-12-31')
})

test('parcel-number lookup in its own layer: one county id in the county format, else unlinked', async () => {
  const { byParcelLayer, pickByParcel } = await import('../pipeline.mjs')
  const L = byParcelLayer({ layer: 'https://x/state/query', idField: 'parcel_id', where: "county_fips='18141'",
    byParcel: { layer: 'https://x/Parcel25/query', field: 'PARCELID', idField: 'PARCELSTAT' } })
  assert.deepEqual(L, { layer: 'https://x/Parcel25/query', idField: 'PARCELSTAT', byParcel: 'PARCELID', where: undefined })
  assert.equal(byParcelLayer({ layer: 'https://n/q', idField: 'parno', where: "cntyname='Person'", byParcel: 'altparno' }).layer, 'https://n/q')
  const pat = '^71-\\d{2}-\\d{2}-\\d{3}-\\d{3}\\.\\d{3}-\\d{3}$'
  const one = [feat({ PARCELID: '018-1030-1340', PARCELSTAT: '71-08-02-460-009.000-026' }), feat({ PARCELID: '018-1030-1340', PARCELSTAT: '71-08-02-460-009.000-026' })]
  assert.deepEqual(pickByParcel(one, L, '018-1030-1340', pat), { parcel: '71-08-02-460-009.000-026' })
  const two = [one[0], feat({ PARCELID: '018-1030-1340', PARCELSTAT: '71-08-02-460-010.000-026' })]
  assert.match(pickByParcel(two, L, '018-1030-1340', pat).reason, /on 2 parcels/)
  assert.match(pickByParcel([], L, '018-1030-1340', pat).reason, /no parcel/)
  assert.match(pickByParcel([feat({ PARCELID: '018-1030-1340', PARCELSTAT: '0181030134' })], L, '018-1030-1340', pat).reason, /county format/)
  assert.throws(() => byParcelLayer({ byParcel: { layer: 'https://x' } }))
})
