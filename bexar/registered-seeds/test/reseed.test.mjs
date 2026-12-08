import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import os from 'node:os';
import path from 'node:path';
import { seedCid, cidOf, FILE } from '../seeds.mjs';
import { main, readZip, writeZip, addKey } from '../reseed.mjs';

const QP = (id) => ({ url: 'https://qpublic.schneidercorp.com/Application.aspx', method: 'GET',
  multiValueQueryString: { AppID: ['1051'], LayerID: ['23951'], PageTypeID: ['4'], PageID: ['9969'], KeyValue: [id] } });
// A Cobb Seed as published in Atlas (counties/GA/cobb.json, group county) and as `elephant-cli prepare` writes it now.
const REGISTERED = {
  parcel_identifier: '01000100010', request_identifier: '01000100010', property_cid: 'baguqeera3bswg3um5pxssxonotwu7qe2n55awav7lml3r2og5rnzjbg2v7xa',
  parcel: { parcel_identifier: '01000100010', request_identifier: '01000100010', source_http_request: QP('01000100010') },
  address: { country_code: 'US', request_identifier: '01000100010', source_http_request: QP('01000100010'), state_code: 'GA', unnormalized_address: 'COLUMNS DR', municipality_name: null },
};
const prepared = (id) => [
  ['address.json', JSON.stringify({ source_http_request: QP(id), request_identifier: id, county_name: 'Cobb', unnormalized_address: 'COLUMNS DR', longitude: null, latitude: null })],
  ['parcel.json', JSON.stringify({ source_http_request: QP(id), request_identifier: id, parcel_identifier: id })],
  ['captures.json', '{"captures":[{"name":"page","path":"captures/page.json"}]}'],
  ['captures/page.json', '{\n  "detail_2026": {"response": {"PropertyId": 1, "x": 1.50}}\n}\n'],
];
const GEOMETRY = { polygon: [{ latitude: 29.5, longitude: -98.4 }], request_identifier: '01000100010', source_http_request: { method: 'GET', url: 'https://maps.example/query' } };

function fixture({ geometry = false } = {}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'reseed-'));
  const parcels = path.join(dir, 'parcels'); const seeds = path.join(dir, 'seeds');
  mkdirSync(parcels); mkdirSync(seeds);
  for (const id of ['01000100010', '09999999999']) writeFileSync(path.join(parcels, `${id}.zip`), writeZip(prepared(id)));
  const lines = [{ ...REGISTERED, ...(geometry ? { geometry: [GEOMETRY] } : {}) }, { ...REGISTERED, parcel_identifier: '01000100005' }];
  lines.sort((a, b) => (a.parcel_identifier < b.parcel_identifier ? -1 : 1));
  const gz = gzipSync(lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
  writeFileSync(path.join(seeds, FILE), gz);
  writeFileSync(path.join(seeds, 'receipt.json'), JSON.stringify({ kind: 'registered-seeds', source: { atlas_file: 'counties/GA/cobb.json', cid: 'bagu-test' },
    with_geometry: geometry ? 1 : null, files: [{ name: FILE, sha256: createHash('sha256').update(gz).digest('hex') }] }));
  return { dir, parcels, seeds, out: path.join(dir, 'out') };
}
const member = (zip, name) => readZip(readFileSync(zip)).find(([n]) => n === name)[1].toString('utf8');

test('a published parcel gets its registered Seed verbatim; a new parcel keeps the prepared one', async () => {
  const f = fixture();
  const s = await main(['--source', `parcels=${f.parcels}`, '--source', `registered-seeds=${f.seeds}`, '--out', f.out]);
  assert.equal(seedCid(REGISTERED.parcel, REGISTERED.address), REGISTERED.property_cid);
  const z = path.join(f.out, '01000100010.zip');
  assert.equal(seedCid(JSON.parse(member(z, 'parcel.json')), JSON.parse(member(z, 'address.json'))), REGISTERED.property_cid);
  const captures = JSON.parse(member(z, 'captures.json'));
  assert.deepEqual(captures.seed, { registered: true, property_cid: REGISTERED.property_cid, source: { atlas_file: 'counties/GA/cobb.json', cid: 'bagu-test', sha256: captures.seed.source.sha256 } });
  assert.equal(member(z, 'captures/page.json'), prepared('01000100010')[3][1]); // the page is untouched
  const n = path.join(f.out, '09999999999.zip');
  for (const name of ['parcel.json', 'address.json']) assert.equal(member(n, name), Object.fromEntries(prepared('09999999999'))[name]);
  assert.equal(JSON.parse(member(n, 'captures.json')).seed.registered, false);
  assert.deepEqual({ zips: s.zips, seed_registered: s.seed_registered, seed_new: s.seed_new, registered_not_in_prepared: s.registered_not_in_prepared },
    { zips: 2, seed_registered: 1, seed_new: 1, registered_not_in_prepared: 1 });
  assert.equal(readFileSync(path.join(f.out, 'registered-not-in-prepared.txt'), 'utf8'), '01000100005\n');
  // same inputs, same bytes
  await main(['--source', `parcels=${f.parcels}`, '--source', `registered-seeds=${f.seeds}`, '--out', `${f.out}2`]);
  for (const name of readdirSync(f.out)) assert.deepEqual(readFileSync(path.join(f.out, name)), readFileSync(path.join(`${f.out}2`, name)));
});

test('--geometry adds the published geometry to the JSON page, the page text kept', async () => {
  const f = fixture({ geometry: true });
  const s = await main(['--source', `parcels=${f.parcels}`, '--source', `registered-seeds=${f.seeds}`, '--out', f.out, '--geometry', 'registered_geometry']);
  const page = member(path.join(f.out, '01000100010.zip'), 'captures/page.json');
  assert.ok(page.startsWith('{\n  "detail_2026": {"response": {"PropertyId": 1, "x": 1.50}},\n  "registered_geometry": '));
  const g = JSON.parse(page).registered_geometry;
  assert.equal(cidOf(g.geometry[0]), cidOf(GEOMETRY));
  assert.equal(g.source.atlas_file, 'counties/GA/cobb.json');
  assert.equal(member(path.join(f.out, '09999999999.zip'), 'captures/page.json'), prepared('09999999999')[3][1]);
  assert.deepEqual([s.geometry_parcels, s.geometry_objects], [1, 1]);
  assert.throws(() => addKey('{"registered_geometry": 1}', 'registered_geometry', {}), /already has/);
});

test('refuses to run without the lookup (every parcel would get a new property ID)', async () => {
  const f = fixture();
  await assert.rejects(main(['--source', `parcels=${f.parcels}`, '--out', f.out]), /registered-seeds=<dir> is required/);
  const s = await main(['--source', `parcels=${f.parcels}`, '--out', f.out, '--new-seeds']);
  assert.equal(s.seed_new, 2);
});
