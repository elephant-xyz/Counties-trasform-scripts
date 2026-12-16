#!/usr/bin/env node
// Osceola County, FL: build the elephant-cli seed.csv for a list of parcels.
// Usage: node build-seed.mjs <parcel-id> [<parcel-id> ...] > seed.csv
// For each parcel it sends one read-only request to the Osceola Property Appraiser's
// public parcel API (the same request the seed records as its source) and takes the
// situs address from the answer. One request at a time, one second apart.
const API = 'https://search.property-appraiser.org/api/v1/ParcelMarket'
const ID = /^[0-9A-Z]{18}$/

const csv = (v) => {
  const s = v == null ? '' : String(v)
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const ids = process.argv.slice(2)
if (!ids.length) {
  console.error('usage: node build-seed.mjs <parcel-id> ...')
  process.exit(2)
}
const header = ['parcel_id', 'source_identifier', 'method', 'url', 'multiValueQueryString', 'address', 'city', 'state', 'zip', 'county', 'county_fips', 'latitude', 'longitude']
const rows = [header.join(',')]
for (const [i, id] of ids.entries()) {
  if (!ID.test(id)) throw new Error('Unexpected parcel id ' + id)
  if (i) await sleep(1000)
  const mvqs = { $filter: [`strap eq '${id}'`] }
  const url = API + '?' + new URLSearchParams({ $filter: mvqs.$filter[0] })
  const res = await fetch(url, { headers: { accept: 'application/json' } })
  if (res.status !== 200) throw new Error(`${id}: HTTP ${res.status}`)
  const rec = (await res.json())?.value?.[0]
  if (!rec || String(rec.strap).trim() !== id) throw new Error(`${id}: parcel not found`)
  const street = String(rec.SitusAll ?? '').replace(/\s+/g, ' ').trim()
  const city = String(rec.situsCity ?? '').trim()
  const zip = String(rec.situsZip ?? '').trim()
  if (!street) throw new Error(`${id}: no situs address`)
  rows.push([id, id, 'GET', API, JSON.stringify(mvqs), `${street}, ${city} FL ${zip}`.trim(), city, 'FL', zip, 'Osceola', '12097', rec.lat ?? '', rec.lon ?? ''].map(csv).join(','))
}
process.stdout.write(rows.join('\n') + '\n')
