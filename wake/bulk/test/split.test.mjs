// node --test wake/bulk/test/*.test.mjs
// The registered-Seeds path of split.mjs. Synthetic identifiers only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { parseArgs, registeredKey, zipSeed, ownKeys } from '../split.mjs';
import { seedFiles, layerPageRequest } from '../handler.js';
import { seedCid, openRegisteredSeeds } from '../registered-seeds.mjs';

const EXTRACT = { method: 'GET', url: 'https://services.wake.gov/realdata_extracts/RealEstData11252026.zip' };
const gisDesc = (pin, offset) => ({ kind: 'gis', parcel_identifier: pin, request_identifier: pin, request: layerPageRequest(offset), site: { unnormalized_address: '1 SAMPLE LN, CARY, NC 27511', city_name: 'CARY' } });
const entryOf = (desc) => { const { parcel, address } = seedFiles(desc); return { parcel_identifier: parcel.parcel_identifier, request_identifier: parcel.request_identifier, property_cid: seedCid(parcel, address), parcel, address }; };

test('registered Seed is written verbatim (published page offset kept), and the handler sees it', () => {
  const entry = entryOf(gisDesc('0000000001', 2000));
  const desc = gisDesc('0000000001', 4000); // the raw read reconstructs another page offset
  const stats = {};
  const { parcel, address } = zipSeed(desc, entry, stats);
  assert.deepEqual({ parcel, address }, { parcel: entry.parcel, address: entry.address });
  assert.equal(seedCid(parcel, address), entry.property_cid);
  assert.deepEqual(desc.request, entry.parcel.source_http_request);
  assert.deepEqual(stats, { seed_registered: 1, seed_registered_differs_from_raw: 1 });
});

test('a property published from the extract keeps its REID Seed and its handler kind follows the Seed', () => {
  const entry = entryOf({ kind: 'account', parcel_identifier: '0000000002', request_identifier: '0000002', request: EXTRACT, site: { unnormalized_address: '2 SAMPLE CT, NC' } });
  const desc = gisDesc('0000000002', 0);
  const stats = {};
  zipSeed(desc, entry, stats);
  assert.equal(desc.kind, 'account');
  assert.equal(desc.request_identifier, '0000002');
  assert.equal(stats.seed_registered_kind_differs, 1);
});

test('a parcel the published group does not have gets the Seed built from the raw rows', () => {
  const desc = gisDesc('0000000003', 6000);
  const stats = {};
  assert.deepEqual(zipSeed(desc, undefined, stats), seedFiles(gisDesc('0000000003', 6000)));
  assert.deepEqual(stats, { seed_new: 1 });
});

test('a registered Seed that does not give its property CID stops the run', () => {
  const entry = { ...entryOf(gisDesc('0000000004', 0)), property_cid: 'bafybad' };
  assert.throws(() => zipSeed(gisDesc('0000000004', 0), entry), /does not give its property CID/);
});

test('published (parcel_identifier, request_identifier) -> split key', () => {
  const reidKey = new Map([['0000005', '0000000005'], ['0000006', '0000006']]);
  assert.equal(registeredKey({ parcel_identifier: '0000000005', request_identifier: '0000000005' }, reidKey), '0000000005'); // layer Seed: PIN
  assert.equal(registeredKey({ parcel_identifier: '0000000005', request_identifier: '0000005' }, reidKey), '0000000005'); // extract Seed of a GIS PIN's REID
  assert.equal(registeredKey({ parcel_identifier: '0000000005', request_identifier: '0000006' }, reidKey), '0000006'); // account without a polygon (condo unit)
  assert.equal(registeredKey({ parcel_identifier: '0000000009', request_identifier: '0000009' }, reidKey), '0000009'); // REID the raw read no longer has
});

test('a REID published as its own property keeps its own zip when its records now go to a published layer PIN', () => {
  // PIN 0000000007 was published from the layer; REID 0000007 (now on that PIN) was published as its own account.
  const reidKey = new Map([['0000007', '0000000007'], ['0000008', '0000000008']]);
  const keys = new Map([['0000000007', { key: '0000000007', reids: ['0000007'] }], ['0000000008', { key: '0000000008', reids: ['0000008'] }]]);
  assert.deepEqual(ownKeys(reidKey, keys, new Set(['0000000007']), ['0000007', '0000008']), ['0000007']);
  assert.equal(registeredKey({ request_identifier: '0000007' }, reidKey), '0000007');
  assert.deepEqual(keys.get('0000000007').reids, []);
  assert.deepEqual(keys.get('0000007'), { key: '0000007', reids: ['0000007'] });
  assert.equal(registeredKey({ request_identifier: '0000008' }, reidKey), '0000000008'); // its PIN was not published on its own
});

test('the lookup is required for a run; --new-seeds only on request; the receipt sha256 is checked', () => {
  const base = ['--source', 'gis-parcels=g', '--source', 'cama=c', '--out', 'o'];
  assert.throws(() => parseArgs(base), /registered-seeds=<dir> is required/);
  assert.equal(parseArgs([...base, '--new-seeds']).newSeeds, true);
  assert.equal(parseArgs([...base, '--source', 'registered-seeds=r']).sources['registered-seeds'], 'r');
  const dir = mkdtempSync(path.join(tmpdir(), 'wake-reg-'));
  const body = gzipSync('{}\n');
  writeFileSync(path.join(dir, 'registered-seeds.ndjson.gz'), body);
  const receipt = (sha256) => JSON.stringify({ kind: 'registered-seeds', source: {}, files: [{ name: 'registered-seeds.ndjson.gz', sha256 }] });
  writeFileSync(path.join(dir, 'receipt.json'), receipt('0'.repeat(64)));
  assert.throws(() => openRegisteredSeeds(dir), /is not the receipt's/);
  writeFileSync(path.join(dir, 'receipt.json'), receipt(createHash('sha256').update(body).digest('hex')));
  assert.equal(openRegisteredSeeds(dir).file, path.join(dir, 'registered-seeds.ndjson.gz'));
});
