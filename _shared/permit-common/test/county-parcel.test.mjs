// A permit's own parcel number is kept only in the county's format (cfg.parcelPattern = county.js idPattern).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { countyParcel } from '../pipeline.mjs'

test('a parcel in the county format is kept', () => {
  assert.deepEqual(countyParcel('4666982165', '^[0-9]{10}$'), { parcel: '4666982165' })
  assert.deepEqual(countyParcel('03-10-478-009', '^[0-9-]{13,15}$'), { parcel: '03-10-478-009' })
})

test("a city's own parcel key is dropped with the reason", () => {
  const c = countyParcel('039836', '^[0-9]{10}$')
  assert.equal(c.parcel, null)
  assert.equal(c.dropped, '039836')
  assert.match(c.reason, /not in the county format/)
  assert.equal(countyParcel('15 02 025 100', '^[FM]_[0-9]{4,7}_[0-9]{5,8}$').parcel, null)
})

test('no pattern keeps the number as printed; no number stays none', () => {
  assert.deepEqual(countyParcel(12345, undefined), { parcel: '12345' })
  assert.deepEqual(countyParcel('', '^x$'), { parcel: null })
  assert.deepEqual(countyParcel(null, '^x$'), { parcel: null })
})

test('the same number printed with separators is kept in the county format', () => {
  assert.deepEqual(countyParcel('502-201-11-00', '^\\d{10}$'), { parcel: '5022011100', reformatted: '502-201-11-00' })
  assert.deepEqual(countyParcel('34-1S-24-0597-000B-0300', '^[0-9A-Z]{18}$'), { parcel: '341S240597000B0300', reformatted: '34-1S-24-0597-000B-0300' })
  // a longer number is not cut down to fit: Naperville's 14-digit PIN against a 10-12 digit county id is dropped
  assert.equal(countyParcel('08183240270000', '^[0-9]{10,12}$').parcel, null)
})
