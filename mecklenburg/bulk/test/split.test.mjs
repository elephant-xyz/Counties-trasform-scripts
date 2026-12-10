// node --test mecklenburg/bulk/test/*.test.mjs
// split.mjs with the registered Seeds lookup, on synthetic capture folders (invented parcels and addresses).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { split, checkSeedSource } from '../split.mjs';
import { seedCid } from '../registered-seeds.mjs';

const sha = (b) => createHash('sha256').update(b).digest('hex');
const LAYER_URL = { 'gis-parcels': 'TaxParcel_camadata/FeatureServer/0', cama: 'CamaDataTables/FeatureServer/3' };

/** One ArcGIS page capture folder: receipt.json, manifest.ndjson, pages/00001.json.gz. */
function layer(root, name, rows) {
  const dir = path.join(root, name, 'c1'); mkdirSync(path.join(dir, 'pages'), { recursive: true });
  const gz = gzipSync(Buffer.from(JSON.stringify({ features: rows.map((attributes) => ({ attributes })) })));
  writeFileSync(path.join(dir, 'pages', '00001.json.gz'), gz);
  const url = `https://meckgis.mecklenburgcountync.gov/server/rest/services/${LAYER_URL[name]}/query?where=objectid%3E%3D1&outFields=*&f=json`;
  const manifest = Buffer.from(`${JSON.stringify({ page: '00001', url, status: 200, time: '2026-11-26T08:00:00Z' })}\n`);
  writeFileSync(path.join(dir, 'manifest.ndjson'), manifest);
  writeFileSync(path.join(dir, 'receipt.json'), JSON.stringify({ source: name, state: 'nc', county: 'mecklenburg', kind: 'bulk', captureId: 'c1', capturedAt: '2026-11-26T08:00:00Z',
    files: [{ name: 'manifest.ndjson', sha256: sha(manifest) }, { name: 'pages/00001.json.gz', sha256: sha(gz) }] }));
  return path.join(root, name);
}

const gis = (pid, address) => ({ objectid_1: Number(pid), parcelid: pid, landuse_description: 'SINGLE FAMILY RESIDENTIAL', condo_town_flag: 0, address, loccity: 'CHARLOTTE', xcoord: '35.2', ycoord: '-80.8' });
const cama = (pid, address) => ({ objectid: Number(pid), parcelid: pid, landuse_description: 'SINGLE FAMILY RESIDENTIAL', location_address: address, locationcity: 'CHARLOTTE' });

// 10000001 is published with an older address text and one geometry; 10000009 is published but no longer read.
function fixture({ lines: given, receipt: extra = {} } = {}) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'meck-split-test-'));
  const sources = {
    'gis-parcels': layer(root, 'gis-parcels', [gis('10000001', '1 NEW ST CHARLOTTE NC'), gis('10000002', '2 NEW ST CHARLOTTE NC')]),
    cama: layer(root, 'cama', [cama('10000001', '1 NEW ST CHARLOTTE NC'), cama('10000002', '2 NEW ST CHARLOTTE NC')]),
  };
  const dir = path.join(root, 'registered-seeds'); mkdirSync(dir);
  const req = { method: 'GET', url: 'https://example.invalid/q' };
  const entry = (pid, text, geometry) => {
    const parcel = { parcel_identifier: pid, request_identifier: pid, source_http_request: req };
    const address = { country_code: 'US', request_identifier: pid, source_http_request: req, state_code: 'NC', unnormalized_address: text, city_name: 'CHARLOTTE' };
    return { parcel_identifier: pid, request_identifier: pid, property_cid: seedCid(parcel, address), parcel, address, ...(geometry ? { geometry } : {}) };
  };
  const geometry = [{ polygon: [{ latitude: 35.2, longitude: -80.8 }, { latitude: 35.3, longitude: -80.8 }, { latitude: 35.2, longitude: -80.8 }], request_identifier: '10000001', source_http_request: req }];
  const lines = given ? given(entry, geometry) : [entry('10000001', '1 OLD ST CHARLOTTE NC', geometry), entry('10000009', '9 GONE ST CHARLOTTE NC')];
  const gz = gzipSync(Buffer.from(lines.map((l) => `${JSON.stringify(l)}\n`).join('')));
  writeFileSync(path.join(dir, 'registered-seeds.ndjson.gz'), gz);
  writeFileSync(path.join(dir, 'receipt.json'), JSON.stringify({ kind: 'registered-seeds', county: 'mecklenburg-nc', source: { atlas_file: 'counties/NC/mecklenburg.json', cid: 'bxyz' }, properties: lines.length, with_geometry: lines.filter((l) => l.geometry).length || 1, ...extra, files: [{ name: 'registered-seeds.ndjson.gz', sha256: sha(gz), bytes: gz.length }] }));
  return { root, sources, dir, lines };
}
const unzip = (z, name) => execFileSync('unzip', ['-p', z, name]).toString('utf8');

test('split: the registered Seed is written (without its request fields) with its geometry, a new parcel gets a built Seed', async () => {
  const { root, sources, dir, lines } = fixture();
  const out = path.join(root, 'out');
  const { stats, sources: provenance } = await split({ sources: { ...sources, 'registered-seeds': dir }, out, buckets: 2, minLookupInRaw: 0.5, expectGroupCid: 'bxyz' });
  assert.deepEqual([stats.seed_registered, stats.seed_new, stats.registered_not_in_raw, stats.geometry_parcels, stats.geometry_objects], [1, 1, 1, 1, 1]);
  assert.deepEqual([stats.lookup_entries, stats.lookup_in_raw], [2, 1]);
  assert.equal(readFileSync(path.join(out, 'registered-not-in-raw.txt'), 'utf8'), '10000009\n');
  assert.equal(provenance['registered-seeds'].cid, 'bxyz');
  const z = path.join(out, '10000001.zip');
  // lexicon #225: the registered Seed without request_identifier and source_http_request; its request is a file
  const bare = ({ source_http_request, request_identifier, ...f }) => f;
  assert.equal(unzip(z, 'parcel.json'), JSON.stringify(bare(lines[0].parcel)));
  assert.equal(unzip(z, 'address.json'), JSON.stringify(bare(lines[0].address)));
  assert.deepEqual(JSON.parse(unzip(z, 'source_http_request.json')), lines[0].parcel.source_http_request);
  const reg = JSON.parse(unzip(z, 'captures/registered-seeds.json'));
  assert.deepEqual([reg.property_cid, reg.geometry, reg.source.cid], [lines[0].property_cid, lines[0].geometry, 'bxyz']);
  assert.equal(JSON.parse(unzip(z, 'captures.json')).provenance['registered-seeds'].cid, 'bxyz');
  // not in the lookup: the Seed seedFiles() builds from the parcel's rows, no registered-seeds capture
  const n = path.join(out, '10000002.zip');
  assert.match(JSON.parse(unzip(n, 'address.json')).unnormalized_address, /^2 NEW ST/);
  assert.deepEqual(JSON.parse(unzip(n, 'parcel.json')), { parcel_identifier: '10000002' });
  assert.match(JSON.parse(unzip(n, 'source_http_request.json')).url, /^https:/);
  assert.ok(!JSON.parse(unzip(n, 'captures.json')).captures.some((c) => c.name === 'registered-seeds'));
  assert.deepEqual(readdirSync(out).filter((f) => f.endsWith('.zip')).sort(), ['10000001.zip', '10000002.zip']);
});

test('split: no registered Seeds lookup -> refused (unless --new-seeds); a tampered lookup -> refused', async () => {
  const { root, sources, dir } = fixture();
  await assert.rejects(split({ sources, out: path.join(root, 'a'), buckets: 2 }), /registered-seeds=<dir> is required/);
  assert.throws(() => checkSeedSource({ sources: { ...sources, 'registered-seeds': dir }, newSeeds: true }), /exclude each other/);
  await assert.rejects(split({ sources, out: path.join(root, 'b'), buckets: 2, newSeeds: true }), /--new-seeds needs --limit or --parcels/);
  const s = await split({ sources, out: path.join(root, 'b'), buckets: 2, limit: 10, newSeeds: true });
  assert.deepEqual([s.stats.seed_registered, s.stats.seed_new], [0, 2]);
  writeFileSync(path.join(dir, 'registered-seeds.ndjson.gz'), 'tampered');
  await assert.rejects(split({ sources: { ...sources, 'registered-seeds': dir }, out: path.join(root, 'c'), buckets: 2, expectGroupCid: 'bxyz' }), /sha256/);
});

test('split: the lookup must be Mecklenburg\'s, of the expected group, keyed as the split keys, mostly in the roll', async () => {
  const run = (f, extra = {}) => split({ sources: { ...f.sources, 'registered-seeds': f.dir }, out: path.join(f.root, 'o'), buckets: 2, expectGroupCid: 'bxyz', ...extra });
  // a full run must name the Atlas group; a lookup without geometry is refused
  await assert.rejects(run(fixture(), { expectGroupCid: undefined }), /a full run \(or --limit \/ --parcels over 1,000\) needs --expect-group-cid/);
  await assert.rejects(run(fixture({ receipt: { with_geometry: 0 } }), { minLookupInRaw: 0.5 }), /built without --geometry/);
  await assert.rejects(run(fixture({ receipt: { with_geometry: null } }), { minLookupInRaw: 0.5 }), /built without --geometry/);
  await assert.rejects(run(fixture({ receipt: { county: 'wake-nc' } })), /county wake-nc, expected mecklenburg-nc/);
  await assert.rejects(run(fixture(), { expectGroupCid: 'bother', minLookupInRaw: 0.5 }), /built from group bxyz, expected bother/);
  // 1 of 2 published parcels in the roll is under 95%
  await assert.rejects(run(fixture(), { expectGroupCid: 'bxyz' }), /only 1 of 2 parcels are in gis-parcels or cama/);
  // the whole roll counts, also with --parcels / --limit
  await assert.rejects(run(fixture(), { limit: 1, expectGroupCid: undefined }), /only 1 of 2 parcels/);
  // published parcels missing from the roll: at most --max-not-in-raw (default 100)
  await assert.rejects(run(fixture(), { minLookupInRaw: 0.5, maxNotInRaw: 0 }), /1 published parcels are not in gis-parcels or cama \(over --max-not-in-raw 0\)/);
  await run(fixture(), { minLookupInRaw: 0.5, maxNotInRaw: 1 });
  // --parcels listing more than 1,000 IDs needs --expect-group-cid; up to 1,000 does not
  const f0 = fixture();
  const big = path.join(f0.root, 'big.txt'); writeFileSync(big, Array.from({ length: 1001 }, (_, i) => String(10000001 + i)).join('\n'));
  await assert.rejects(run(f0, { parcels: big, expectGroupCid: undefined, minLookupInRaw: 0.5 }), /--parcels over 1,000\) needs --expect-group-cid/);
  await run(f0, { parcels: big, minLookupInRaw: 0.5 });
  const small = path.join(f0.root, 'small.txt'); writeFileSync(small, '10000001\n');
  // --limit over 1,000 needs it too; up to 1,000 does not
  await assert.rejects(run(fixture(), { limit: 1001, expectGroupCid: undefined, minLookupInRaw: 0.5 }), /--limit \/ --parcels over 1,000\) needs --expect-group-cid/);
  await run(fixture(), { limit: 1001, minLookupInRaw: 0.5 });
  await run(fixture(), { limit: 1000, expectGroupCid: undefined, minLookupInRaw: 0.5 });
  await run(f0, { parcels: small, expectGroupCid: undefined, minLookupInRaw: 0.5 });
  const one = (pid) => (entry) => [{ ...entry('10000001', '1 OLD ST CHARLOTTE NC'), parcel_identifier: pid }];
  await assert.rejects(run(fixture({ lines: one(null) })), /parcel_identifier null is not a Mecklenburg parcel ID/);
  await assert.rejects(run(fixture({ lines: one(' 10000001') })), /parcel_identifier " 10000001" is not a Mecklenburg parcel ID/);
  await assert.rejects(run(fixture({ lines: one(10000001) })), /parcel_identifier 10000001 is not a Mecklenburg parcel ID/);
  await assert.rejects(run(fixture({ receipt: { properties: 3 } }), { minLookupInRaw: 0.5 }), /2 lines, the receipt lists 3/);
  const s = await run(fixture({ lines: (entry) => [entry('10000001', '1 OLD ST CHARLOTTE NC')] }), { expectGroupCid: 'bxyz' });
  assert.deepEqual([s.stats.lookup_entries, s.stats.lookup_in_raw, s.stats.seed_registered], [1, 1, 1]);
});
