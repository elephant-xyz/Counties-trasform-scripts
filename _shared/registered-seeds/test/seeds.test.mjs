import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import os from 'node:os';
import path from 'node:path';
import { canonical, cidOf, seedCid, chooseSeed, openRegisteredSeeds, registeredSeeds, FILE } from '../seeds.mjs';
import { COUNTIES, copyText } from '../sync.mjs';

const TAD = { method: 'GET', url: 'https://www.tad.org/content/data-download/PropertyData%28Delimited%29.ZIP' };
// Two published Tarrant Seeds (Atlas counties/TX/tarrant.json, group county) with the property CIDs Atlas lists.
const PUBLISHED = [
  {
    parcel_identifier: '00000051', property_cid: 'baguqeeraevzgxhfne2hj7mkeo55kj6grpohck4rtparfx5kvogdktco3mt4a',
    parcel: { parcel_identifier: '00000051', request_identifier: '00000051', source_http_request: TAD },
    address: { city_name: 'FORT WORTH', country_code: 'US', municipality_name: 'Fort Worth', postal_code: '76102', request_identifier: '00000051',
      source_http_request: { method: 'GET', url: 'https://www.tad.org/content/data-download/000_Tarrant_All_Taxing_Units.zip' }, state_code: 'TX', unnormalized_address: '117 E BELKNAP ST, FORT WORTH, TX 76102' },
  },
  {
    // an explicit null is part of the Seed: leaving it out gives another property CID
    parcel_identifier: '05664756', property_cid: 'baguqeera5jwz5336tm43fuo5fi6xio6oa5nthx2w3o6bhh2k2m4wf5mna4dq',
    parcel: { parcel_identifier: '05664756', request_identifier: '05664756', source_http_request: TAD },
    address: { request_identifier: '05664756', source_http_request: TAD, unnormalized_address: null },
  },
];

test('seedCid gives the published property CID of a registered Seed', () => {
  for (const s of PUBLISHED) assert.equal(seedCid(s.parcel, s.address), s.property_cid);
  const { unnormalized_address, ...absent } = PUBLISHED[1].address;
  assert.notEqual(seedCid(PUBLISHED[1].parcel, absent), PUBLISHED[1].property_cid);
});

test('the CID does not depend on key order; canonical prints numbers and keys as elephant-cli does', () => {
  const p = PUBLISHED[0];
  const reordered = Object.fromEntries(Object.entries(p.address).reverse());
  assert.equal(seedCid(p.parcel, reordered), p.property_cid);
  assert.equal(canonical({ b: 1.0, a: -81.87231, A: [2, { '/': 'bx' }, { '/': 'ba' }] }), '{"A":[{"/":"ba"},{"/":"bx"},2],"a":-81.87231,"b":1}');
  assert.match(cidOf({}), /^baguqeera[a-z2-7]+$/);
});

test('chooseSeed keeps the registered Seed verbatim, builds a Seed only for a new parcel', () => {
  const built = { parcel: { ...PUBLISHED[0].parcel, source_http_request: { method: 'GET', url: 'https://example.test/newer-read' } }, address: { ...PUBLISHED[0].address, unnormalized_address: '117 E BELKNAP ST FORT WORTH TX' } };
  const kept = chooseSeed(PUBLISHED[0], built);
  assert.equal(kept.registered, PUBLISHED[0]);
  assert.deepEqual([kept.parcel, kept.address], [PUBLISHED[0].parcel, PUBLISHED[0].address]);
  assert.equal(seedCid(kept.parcel, kept.address), PUBLISHED[0].property_cid);
  const fresh = chooseSeed(undefined, built);
  assert.equal(fresh.registered, null);
  assert.deepEqual([fresh.parcel, fresh.address], [built.parcel, built.address]);
  assert.throws(() => chooseSeed({ ...PUBLISHED[0], address: built.address }, built), /does not give its property CID/);
});

function lookupDir(lines, sha) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'registered-seeds-'));
  const gz = gzipSync(lines.map((l) => `${JSON.stringify(l)}\n`).join(''));
  writeFileSync(path.join(dir, FILE), gz);
  writeFileSync(path.join(dir, 'receipt.json'), JSON.stringify({ kind: 'registered-seeds', files: [{ name: FILE, sha256: sha ?? createHash('sha256').update(gz).digest('hex') }] }));
  return dir;
}

test('openRegisteredSeeds checks the receipt sha256; registeredSeeds streams every line', async () => {
  const { file, receipt } = openRegisteredSeeds(lookupDir(PUBLISHED));
  assert.equal(receipt.kind, 'registered-seeds');
  const got = [];
  for await (const l of registeredSeeds(file)) got.push(l);
  assert.deepEqual(got, PUBLISHED);
  assert.throws(() => openRegisteredSeeds(lookupDir(PUBLISHED, '0'.repeat(64))), /is not the receipt's/);
  assert.throws(() => openRegisteredSeeds(mkdtempSync(path.join(os.tmpdir(), 'none-'))), /no receipt.json/);
});

test('openRegisteredSeeds checks county and group; registeredSeeds checks the line count and the gzip', async () => {
  const dir = lookupDir(PUBLISHED);
  const receiptFile = path.join(dir, 'receipt.json');
  const r = JSON.parse(readFileSync(receiptFile, 'utf8'));
  writeFileSync(receiptFile, JSON.stringify({ ...r, county: 'tarrant-tx', source: { cid: 'bgroup' }, properties: 2 }));
  assert.equal(openRegisteredSeeds(dir, { county: 'tarrant-tx', groupCid: 'bgroup' }).receipt.properties, 2);
  assert.throws(() => openRegisteredSeeds(dir, { county: 'wake-nc' }), /county tarrant-tx, expected wake-nc/);
  assert.throws(() => openRegisteredSeeds(dir, { groupCid: 'bother' }), /built from group bgroup, expected bother/);
  const { file } = openRegisteredSeeds(dir);
  const all = async (lines) => { const got = []; for await (const l of registeredSeeds(file, lines)) got.push(l); return got; };
  assert.equal((await all(2)).length, 2);
  await assert.rejects(all(3), /2 lines, the receipt lists 3/);
  const gz = readFileSync(file);
  writeFileSync(file, gz.subarray(0, gz.length - 12)); // truncated
  await assert.rejects(all(null));
});

test('every county copy equals the master (node _shared/registered-seeds/sync.mjs)', () => {
  const root = path.resolve(import.meta.dirname, '..', '..', '..');
  for (const c of COUNTIES) assert.equal(readFileSync(path.join(root, c, 'bulk', 'registered-seeds.mjs'), 'utf8'), copyText(), c);
});
