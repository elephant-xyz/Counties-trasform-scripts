import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import os from 'node:os';
import path from 'node:path';
import { seedCid, cidOf, FILE } from '../seeds.mjs';
import { main, readZip, writeZip, addKey, sameRequest } from '../reseed.mjs';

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
  const allow = path.join(dir, 'allow.txt'); writeFileSync(allow, '01000100005\n');
  return { dir, parcels, seeds, allow, out: path.join(dir, 'out') };
}
const member = (zip, name) => readZip(readFileSync(zip)).find(([n]) => n === name)[1].toString('utf8');

test('a published parcel gets its registered Seed; a new parcel keeps the prepared one; both without the request fields', async () => {
  const f = fixture();
  const args = ['--source', `parcels=${f.parcels}`, '--source', `registered-seeds=${f.seeds}`, '--allow-missing', f.allow, '--max-new', '1'];
  const s = await main([...args, '--out', f.out]);
  assert.equal(seedCid(REGISTERED.parcel, REGISTERED.address), REGISTERED.property_cid);
  const z = path.join(f.out, '01000100010.zip');
  // lexicon #225: the Seed without request_identifier and source_http_request (a new property CID); its request is a file
  const bare = ({ source_http_request, request_identifier, ...x }) => x;
  assert.deepEqual(JSON.parse(member(z, 'parcel.json')), bare(REGISTERED.parcel));
  assert.deepEqual(JSON.parse(member(z, 'address.json')), bare(REGISTERED.address));
  assert.deepEqual(JSON.parse(member(z, 'source_http_request.json')), REGISTERED.parcel.source_http_request);
  const cid = seedCid(bare(REGISTERED.parcel), bare(REGISTERED.address));
  assert.notEqual(cid, REGISTERED.property_cid);
  const captures = JSON.parse(member(z, 'captures.json'));
  assert.deepEqual(captures.seed, { registered: true, property_cid: cid, source: { atlas_file: 'counties/GA/cobb.json', cid: 'bagu-test', sha256: captures.seed.source.sha256 } });
  assert.equal(member(z, 'captures/page.json'), prepared('01000100010')[3][1]); // the page is untouched
  const n = path.join(f.out, '09999999999.zip');
  for (const name of ['parcel.json', 'address.json']) assert.deepEqual(JSON.parse(member(n, name)), bare(JSON.parse(Object.fromEntries(prepared('09999999999'))[name])));
  assert.deepEqual(JSON.parse(member(n, 'source_http_request.json')), QP('09999999999'));
  assert.equal(JSON.parse(member(n, 'captures.json')).seed.registered, false);
  assert.deepEqual({ zips: s.zips, seed_registered: s.seed_registered, seed_new: s.seed_new, registered_not_in_prepared: s.registered_not_in_prepared },
    { zips: 2, seed_registered: 1, seed_new: 1, registered_not_in_prepared: 1 });
  assert.equal(readFileSync(path.join(f.out, 'registered-not-in-prepared.txt'), 'utf8'), '01000100005\n');
  // same inputs, same bytes
  await main([...args, '--out', `${f.out}2`]);
  for (const name of readdirSync(f.out)) assert.deepEqual(readFileSync(path.join(f.out, name)), readFileSync(path.join(`${f.out}2`, name)));
});

test('--geometry adds the published geometry to the JSON page, the page text kept', async () => {
  const f = fixture({ geometry: true });
  const s = await main(['--source', `parcels=${f.parcels}`, '--source', `registered-seeds=${f.seeds}`, '--allow-missing', f.allow, '--max-new', '1', '--out', f.out, '--geometry', 'registered_geometry']);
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

test('stops on a published parcel with no zip, on too many new parcels, and on a geometry lookup without a choice', async () => {
  const f = fixture({ geometry: true });
  const base = ['--source', `parcels=${f.parcels}`, '--source', `registered-seeds=${f.seeds}`, '--out', f.out];
  await assert.rejects(main([...base, '--geometry', 'g', '--max-new', '1']), /1 published parcels have no prepared zip and are not in --allow-missing \(first: 01000100005/);
  await assert.rejects(main([...base, '--geometry', 'g', '--allow-missing', f.allow]), /1 prepared parcels have no published Seed \(--max-new 0\)/);
  await assert.rejects(main([...base, '--allow-missing', f.allow, '--max-new', '1']), /carries published geometry: pass --geometry/);
  await assert.rejects(main([...base, '--geometry', 'g', '--no-geometry']), /together/);
  const s = await main([...base, '--no-geometry', '--allow-missing', f.allow, '--max-new', '1']);
  assert.equal(s.geometry_parcels, 0);
  assert.equal(JSON.parse(readFileSync(path.join(f.out, 'split-summary.json'), 'utf8')).allowed_missing, 1);
});

test('stops on a zip whose parcel.json names another parcel or another request than the published Seed', async () => {
  const f = fixture();
  const base = ['--source', `parcels=${f.parcels}`, '--source', `registered-seeds=${f.seeds}`, '--out', f.out, '--allow-missing', f.allow, '--max-new', '1'];
  const swap = (id, parcel) => writeFileSync(path.join(f.parcels, `${id}.zip`), writeZip(prepared(id).map(([n, b]) => [n, n === 'parcel.json' ? JSON.stringify(parcel) : b])));
  swap('01000100010', { source_http_request: QP('01000100010'), request_identifier: '01000100010', parcel_identifier: '01000100020' });
  await assert.rejects(main(base), /01000100010.zip: parcel.json is parcel 01000100020/);
  swap('01000100010', { source_http_request: QP('01000100010'), request_identifier: '1000100010', parcel_identifier: '01000100010' });
  await assert.rejects(main(base), /01000100010.zip: request_identifier 1000100010 is not the published 01000100010/);
});

test('the one known request_identifier difference: a Bexar GIS Seed BCAD<account>-OID<n>', () => {
  assert.ok(sameRequest('1383590', { request_identifier: '1383590' }, { request_identifier: 'BCAD1383590-OID699523' }));
  assert.ok(!sameRequest('1383590', { request_identifier: '1383590' }, { request_identifier: 'BCAD1383591-OID699523' }));
  assert.ok(!sameRequest('1383590', { request_identifier: '1383590' }, { request_identifier: 'BCAD1383590' }));
});

// An arcgis-layer capture (receipt.json + raw/NNNNN.json.gz as served) with rows for 01000100010 (two pieces) only.
function layerCapture(dir, { tamper = false } = {}) {
  const cap = path.join(dir, 'layer'); mkdirSync(path.join(cap, 'raw'), { recursive: true });
  const pages = [
    { features: [{ attributes: { OBJECTID: 1, PIN: '01000100010', PARID: '01000100010', LOTNUM: '12', BLOCK: 'A', ACRES: 0.3 } }, { attributes: { OBJECTID: 2, PIN: '00000000001', PARID: '00000000001', LOTNUM: '1' } }] },
    { features: [{ attributes: { OBJECTID: 3, PIN: '01000109010', PARID: '01000100010 ', LOTNUM: '12', BLOCK: 'A', ACRES: 0.3 } }, { attributes: { OBJECTID: 4, PIN: '01000100099', PARID: null } }] },
  ];
  const files = pages.map((p, i) => {
    const name = `raw/${String(i).padStart(5, '0')}.json.gz`;
    const gz = gzipSync(JSON.stringify(p));
    writeFileSync(path.join(cap, name), gz);
    return { name, bytes: gz.length, sha256: createHash('sha256').update(tamper && i ? Buffer.from('x') : gz).digest('hex') };
  });
  writeFileSync(path.join(cap, 'receipt.json'), JSON.stringify({ schema: 'oracle.prepare-receipt.v1', state: 'ga', county: 'cobb', source: 'gis-taxassessorsdaily',
    kind: 'bulk', captureId: 'cap-test', capturedAt: '2026-12-22T00:00:00.000Z', request: { method: 'GET', url: 'https://gis.example/query' }, records: 4, files }));
  return cap;
}

test('--source gis-taxassessorsdaily adds the parcel\'s layer rows as a capture of their own; the page is untouched', async () => {
  const f = fixture();
  const cap = layerCapture(f.dir);
  const s = await main(['--source', `parcels=${f.parcels}`, '--source', `registered-seeds=${f.seeds}`, '--source', `gis-taxassessorsdaily=${cap}`,
    '--allow-missing', f.allow, '--max-new', '1', '--out', f.out]);
  const z = path.join(f.out, '01000100010.zip');
  const captures = JSON.parse(member(z, 'captures.json'));
  assert.deepEqual(captures.captures, [{ name: 'page', path: 'captures/page.json' }, { name: 'gis-taxassessorsdaily', path: 'captures/gis-taxassessorsdaily.json' }]);
  const rows = JSON.parse(member(z, 'captures/gis-taxassessorsdaily.json'));
  assert.deepEqual(rows.features.map((r) => [r.page, r.attributes.OBJECTID]), [[0, 1], [1, 3]]);
  assert.equal(rows.source.capture_id, 'cap-test');
  assert.equal(member(z, 'captures/page.json'), prepared('01000100010')[3][1]);
  // a parcel the layer has no row for: same zip as without the layer
  const plain = path.join(f.dir, 'plain');
  await main(['--source', `parcels=${f.parcels}`, '--source', `registered-seeds=${f.seeds}`, '--allow-missing', f.allow, '--max-new', '1', '--out', plain]);
  assert.deepEqual(readFileSync(path.join(f.out, '09999999999.zip')), readFileSync(path.join(plain, '09999999999.zip')));
  assert.deepEqual(readZip(readFileSync(z)).slice(0, -1).filter(([n]) => n !== 'captures.json'), readZip(readFileSync(path.join(plain, '01000100010.zip'))).filter(([n]) => n !== 'captures.json'));
  assert.deepEqual(s.layers['gis-taxassessorsdaily'].zips_with_rows, 1);
  assert.deepEqual([s.layers['gis-taxassessorsdaily'].features, s.layers['gis-taxassessorsdaily'].parcels_in_layer], [4, 2]);
  assert.equal(JSON.parse(readFileSync(path.join(plain, 'split-summary.json'), 'utf8')).layers, undefined);
});

test('a layer capture whose file does not match its receipt, or an unknown source name, stops the split', async () => {
  const f = fixture();
  const base = ['--source', `parcels=${f.parcels}`, '--source', `registered-seeds=${f.seeds}`, '--allow-missing', f.allow, '--max-new', '1', '--out', f.out];
  await assert.rejects(main([...base, '--source', `gis-taxassessorsdaily=${layerCapture(f.dir, { tamper: true })}`]), /raw\/00001\.json\.gz: sha256 .* is not the receipt's/);
  await assert.rejects(main([...base, '--source', `other-layer=${f.dir}`]), /--source other-layer: not a layer this split knows/);
});
