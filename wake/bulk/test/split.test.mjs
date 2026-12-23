// node --test wake/bulk/test/*.test.mjs
// The registered-Seeds path of split.mjs. Synthetic identifiers only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { parseArgs, loadAddressPoints, lexiconRequest, registeredKey, zipSeed, ownKeys, scanRegistered, checkRegistered, split, openLookup, checkNotInRaw, needsGroupCid, registeredWithoutRecords, zipParcel } from '../split.mjs';
import { seedFiles, layerPageRequest } from '../handler.js';
import { seedCid, openRegisteredSeeds } from '../registered-seeds.mjs';

const EXTRACT = { method: 'GET', url: 'https://services.wake.gov/realdata_extracts/RealEstData11252026.zip' };
const gisDesc = (pin, offset) => ({ kind: 'gis', parcel_identifier: pin, request_identifier: pin, request: layerPageRequest(offset), site: { unnormalized_address: '1 SAMPLE LN, CARY, NC 27511', city_name: 'CARY' } });
// A registered (published, pre-lexicon #225) Seed: request_identifier and source_http_request on parcel and address
const entryOf = (desc) => {
  const s = seedFiles(desc); const ids = { request_identifier: desc.request_identifier, source_http_request: s.request };
  const parcel = { ...s.parcel, ...ids }; const address = { ...ids, ...s.address };
  return { parcel_identifier: parcel.parcel_identifier, request_identifier: parcel.request_identifier, property_cid: seedCid(parcel, address), parcel, address };
};
const bare = ({ source_http_request, request_identifier, ...fields }) => fields;

test('registered Seed is written without the request fields (published page offset kept), and the handler sees it', () => {
  const entry = entryOf(gisDesc('0000000001', 2000));
  const desc = gisDesc('0000000001', 4000); // the raw read reconstructs another page offset
  const stats = {};
  const { parcel, address, request } = zipSeed(desc, entry, stats);
  // lexicon #225: the published Seed's fields but request_identifier and source_http_request, so a new property CID
  assert.deepEqual({ parcel, address }, { parcel: bare(entry.parcel), address: bare(entry.address) });
  assert.deepEqual(parcel, { parcel_identifier: '0000000001' });
  assert.notEqual(seedCid(parcel, address), entry.property_cid);
  assert.deepEqual(request, entry.parcel.source_http_request);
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
  assert.throws(() => parseArgs([...base, '--new-seeds']), /--new-seeds needs --limit or --parcels/);
  assert.equal(parseArgs([...base, '--new-seeds', '--limit', '5']).newSeeds, true);
  assert.equal(parseArgs([...base, '--new-seeds', '--parcels', 'p.txt']).newSeeds, true);
  assert.equal(parseArgs([...base, '--source', 'registered-seeds=r', '--expect-group-cid', 'bxyz']).expectGroupCid, 'bxyz');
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

test('split() itself refuses --new-seeds without --limit or --parcels', async () => {
  await assert.rejects(split({ sources: { 'gis-parcels': 'g', cama: 'c' }, out: 'o', newSeeds: true }), /--new-seeds needs --limit or --parcels/);
  // a full run (no --limit / --parcels) must name the Atlas group the lookup was built from
  await assert.rejects(split({ sources: { 'gis-parcels': 'g', cama: 'c', 'registered-seeds': 'r' }, out: 'o' }), /a full run \(or --limit \/ --parcels over 1,000\) needs --expect-group-cid/);
  await assert.rejects(split({ sources: { 'gis-parcels': 'g', cama: 'c', 'registered-seeds': 'r' }, out: 'o', expectGroupCid: 'bxyz', maxNotInRaw: -1 }), /--max-not-in-raw must be a whole number/);
});

// A lookup folder as _shared/registered-seeds/build.py writes it.
function lookupDir(lines, extra = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'wake-reg-'));
  const gz = gzipSync(Buffer.from(lines.map((l) => `${JSON.stringify(l)}\n`).join('')));
  writeFileSync(path.join(dir, 'registered-seeds.ndjson.gz'), gz);
  writeFileSync(path.join(dir, 'receipt.json'), JSON.stringify({ kind: 'registered-seeds', county: 'wake-nc', source: { cid: 'bxyz' }, properties: lines.length, with_geometry: 1, ...extra, files: [{ name: 'registered-seeds.ndjson.gz', sha256: createHash('sha256').update(gz).digest('hex') }] }));
  return dir;
}

test('the lookup must be Wake\'s, of the expected group, keyed by PIN / REID, and mostly in the raw read', async () => {
  assert.throws(() => openRegisteredSeeds(lookupDir([], { county: 'tarrant-tx' }), { county: 'wake-nc' }), /county tarrant-tx, expected wake-nc/);
  assert.throws(() => openRegisteredSeeds(lookupDir([]), { county: 'wake-nc', groupCid: 'bother' }), /built from group bxyz, expected bother/);
  assert.throws(() => openLookup(lookupDir([], { county: 'tarrant-tx' })), /county tarrant-tx, expected wake-nc/);
  assert.throws(() => openLookup(lookupDir([]), 'bother'), /built from group bxyz, expected bother/);
  assert.throws(() => openLookup(lookupDir([], { with_geometry: 0 })), /built without --geometry/);
  assert.throws(() => openLookup(lookupDir([], { with_geometry: null })), /built without --geometry/);
  assert.equal(openLookup(lookupDir([]), 'bxyz').receipt.source.cid, 'bxyz');
  const a = entryOf(gisDesc('0000000011', 0));
  const b = entryOf({ kind: 'account', parcel_identifier: '0000000012', request_identifier: '0000012', request: EXTRACT, site: {} });
  const keys = new Map([['0000000011', { key: '0000000011', reids: [] }], ['0000012', { key: '0000012', reids: ['0000012'] }]]);
  const reidKey = new Map([['0000012', '0000012']]);
  const scan = async (lines, extra, min, max) => scanRegistered(openLookup(lookupDir(lines, extra)), keys, reidKey, { lookup_entries: 0, lookup_in_raw: 0 }, min, max);
  const ok = await scan([a, b]);
  assert.deepEqual([[...ok.layerPub], ok.reidPub], [['0000000011'], ['0000012']]);
  // 1 of 2 published properties with raw records is under 95%
  const gone = entryOf(gisDesc('0000000099', 0));
  await assert.rejects(scan([a, gone]), /only 1 of 2 published properties have raw records/);
  await scan([a, gone], {}, 0.5);
  // more published properties without raw records than --max-not-in-raw (default 100)
  await assert.rejects(scan([a, gone], {}, 0.5, 0), /1 published properties have no raw records \(over --max-not-in-raw 0\)/);
  const many = Array.from({ length: 101 }, (_, i) => entryOf(gisDesc(String(9000000000 + i), 0)));
  await assert.rejects(scan([a, b, ...many], {}, 0), /101 published properties have no raw records \(over --max-not-in-raw 100\)/);
  await scan([a, b, ...many.slice(0, 100)], {}, 0);
  await assert.rejects(scan([a, b], { properties: 3 }), /2 lines, the receipt lists 3/);
  await assert.rejects(scan([{ ...a, parcel_identifier: null }]), /parcel_identifier null is not a 10-digit PIN/);
  await assert.rejects(scan([{ ...a, parcel_identifier: '11' }]), /parcel_identifier "11" is not a 10-digit PIN/);
  assert.throws(() => checkRegistered({ ...a, parcel_identifier: 11 }), /parcel_identifier 11 is not/);
  assert.throws(() => checkRegistered({ ...b, request_identifier: ' 0000012' }), /request_identifier " 0000012" is not a 10-digit PIN or 7-digit REID/);
});

test('published properties with no zip (gone, or a layer PIN with no records) count against the cap and the floor', () => {
  checkNotInRaw(458159, 36);
  checkNotInRaw(458159, 100);
  assert.throws(() => checkNotInRaw(458159, 101), /101 published properties have no raw records \(over --max-not-in-raw 100\)/);
  assert.throws(() => checkNotInRaw(458159, 37, 0.95, 36), /over --max-not-in-raw 36/);
  assert.throws(() => checkNotInRaw(100, 6, 0.95, 1000), /only 94 of 100 published properties have raw records/);
});

test('--expect-group-cid: needed without --limit, and for --parcels listing more than 1,000 IDs', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'wake-parcels-'));
  const list = (n) => { const f = path.join(dir, `p${n}.txt`); writeFileSync(f, Array.from({ length: n }, (_, i) => String(1000000000 + i)).join('\n') + '\n'); return f; };
  assert.equal(needsGroupCid({}), true);
  assert.equal(needsGroupCid({ limit: 5 }), false);
  assert.equal(needsGroupCid({ limit: 1000 }), false);
  assert.equal(needsGroupCid({ limit: 1001 }), true);
  assert.equal(needsGroupCid({ limit: 500000 }), true);
  assert.equal(needsGroupCid({ parcels: list(1000) }), false);
  assert.equal(needsGroupCid({ parcels: list(1001) }), true);
  assert.equal(needsGroupCid({ parcels: list(1001), limit: 5 }), true);
  assert.equal(needsGroupCid({ parcels: list(5), limit: 5000 }), true);
  assert.equal(needsGroupCid({ parcels: list(5), limit: 5 }), false);
});

test('split() refuses --parcels over 1,000 IDs without --expect-group-cid', async () => {
  const f = path.join(mkdtempSync(path.join(tmpdir(), 'wake-parcels-')), 'p.txt');
  writeFileSync(f, Array.from({ length: 1001 }, (_, i) => String(1000000000 + i)).join('\n'));
  await assert.rejects(split({ sources: { 'gis-parcels': 'g', cama: 'c', 'registered-seeds': 'r' }, out: 'o', parcels: f }), /--parcels over 1,000\) needs --expect-group-cid/);
});

test('split() refuses --limit over 1,000 without --expect-group-cid', async () => {
  await assert.rejects(split({ sources: { 'gis-parcels': 'g', cama: 'c', 'registered-seeds': 'r' }, out: 'o', limit: 1001 }), /--limit \/ --parcels over 1,000\) needs --expect-group-cid/);
});

test('layer PINs with no records are counted over every key, whatever the shard', () => {
  // keys: 0000000021 (hub row), 0000000022 (captured feature), 0000000023 (card of REID 0000023 only),
  // 0000000024 (layer only: no records), 0000025 (account key; card), 0000000026 (layer only, not published)
  const keys = new Map([
    ['0000000021', { key: '0000000021', reids: [] }], ['0000000022', { key: '0000000022', reids: [] }],
    ['0000000023', { key: '0000000023', reids: ['0000023'] }], ['0000000024', { key: '0000000024', reids: ['0000024'] }],
    ['0000025', { key: '0000025', reids: ['0000025'] }], ['0000000026', { key: '0000000026', reids: [] }],
  ]);
  const reidKey = new Map([['0000023', '0000000023'], ['0000024', '0000000024'], ['0000025', '0000025']]);
  const hub = new Map([['0000000021', [0, null]]]);
  const added = new Map([['0000000022', {}]]);
  const accounts = new Set(['0000023', '0000025']); // REID 0000024 has no extract card
  const published = ['0000000021', '0000000022', '0000000023', '0000000024', '0000024', '0000025', '0000009'];
  // 0000000024 (published from the layer) and REID 0000024 (its records go to that PIN) both get no zip;
  // 0000009 is gone from the raw read (counted by scanRegistered, not here); 0000000026 is not published
  const none = registeredWithoutRecords(published, keys, reidKey, hub, added, accounts);
  assert.deepEqual([[...none.keys], none.entries], [['0000000024'], 2]);
  // the set is the county's: a shard sees the same total, so the cap applies to it
  assert.throws(() => checkNotInRaw(7, 1 + 2, 0, 2), /3 published properties have no raw records \(over --max-not-in-raw 2\)/);
});

test('address points: pages checked against the receipts, only points with a unit kept, keyed by PIN + number + street', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'wake-ap-'));
  const page = (features) => Buffer.from(JSON.stringify({ features }));
  const body = page([
    { attributes: { OBJECTID: 1, PIN_NUM: '0123678901', ST_NUM: 14, ST_NAME: 'SAMPLE', ST_MISC: 'B' } },
    { attributes: { OBJECTID: 2, PIN_NUM: '0123678901', ST_NUM: 14, ST_NAME: 'SAMPLE', ST_MISC: null } },
    { attributes: { OBJECTID: 3, PIN_NUM: '0123678901', ST_NUM: 16, ST_NAME: 'Sample', ST_MISC: 'C' } },
  ]);
  const sha = (b) => createHash('sha256').update(b).digest('hex');
  const gz = gzipSync(body);
  const req = { method: 'GET', url: 'https://maps.wakegov.com/arcgis/rest/services/EnerGov/portal/MapServer/0/query', params: { where: 'OBJECTID > -1', f: 'json' } };
  const receipts = JSON.stringify({ page: 0, request: req, sha256: sha(body), features: 3 }) + '\n';
  const { mkdirSync } = await import('node:fs');
  mkdirSync(path.join(dir, 'raw'));
  writeFileSync(path.join(dir, 'raw', '00000.json.gz'), gz);
  writeFileSync(path.join(dir, 'receipts.ndjson'), receipts);
  const receipt = (files) => JSON.stringify({ state: 'nc', county: 'wake', source: 'gis-address-points', kind: 'bulk', captureId: 'x', capturedAt: 't', files });
  writeFileSync(path.join(dir, 'receipt.json'), receipt([{ name: 'raw/00000.json.gz', sha256: sha(gz) }, { name: 'receipts.ndjson', sha256: sha(Buffer.from(receipts)) }]));
  const stats = {};
  const { points } = await loadAddressPoints([dir], stats);
  assert.deepEqual([stats.address_points, stats.address_points_with_unit], [3, 2]);
  assert.deepEqual([...points.keys()].sort(), ['0123678901|14|SAMPLE', '0123678901|16|SAMPLE']);
  assert.deepEqual(points.get('0123678901|14|SAMPLE')[0].request, lexiconRequest(req));
  assert.deepEqual(lexiconRequest(req).multiValueQueryString, { where: ['OBJECTID > -1'], f: ['json'] });
  // a page that is not the one the receipt lists is refused
  writeFileSync(path.join(dir, 'raw', '00000.json.gz'), gzipSync(page([])));
  await assert.rejects(loadAddressPoints([dir], {}), /sha256/);
});

test('Seedless County #240: each zip is identified by its key, so accounts sharing a land PIN stay unique', () => {
  const stats = {};
  // three extract accounts on one land PIN (condominium units): their Seeds all carry the PIN
  const zips = ['0007266', '0015318', '0017528'].map((reid) => zipParcel(reid, { parcel_identifier: '0795668894' }, stats));
  assert.deepEqual(zips.map((p) => p.parcel_identifier), ['0007266', '0015318', '0017528']);
  assert.equal(new Set(zips.map((p) => p.parcel_identifier)).size, 3);
  // a GIS parcel keeps its PIN
  assert.deepEqual(zipParcel('0795668894', { parcel_identifier: '0795668894' }, stats), { parcel_identifier: '0795668894' });
  assert.equal(stats.identity_key_not_seed_pin, 3);
});
