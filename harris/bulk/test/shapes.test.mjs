// node --test harris/bulk/test/*.test.mjs
// Parcel shapes (hcad-parcels capture: HCAD GIS Parcels.zip prepared to WGS84). Synthetic fixtures only.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { gzipSync } from 'node:zlib';
import { buildGroup, geometriesOf, handler, PARCELS, SOURCE } from '../handler.js';
import { split } from '../split.mjs';

const REQ = { method: 'GET', url: 'https://download.hcad.org/data/CAMA/2026/Real_acct_owner.zip' };
const GIS = { method: 'GET', url: 'https://download.hcad.org/data/GIS/Parcels.zip' };
const ID = '0999990000001';
const HEAD = 'acct yr mailto str_num str str_sfx str_unit site_addr_1 site_addr_2 site_addr_3 state_class yr_impr bld_ar land_ar acreage land_val bld_val ag_val assessed_val tot_mkt_val tot_rcn_val prior_land_val prior_bld_val prior_ag_val prior_tot_mkt_val lgl_1 lgl_2 lgl_3 lgl_4 jurs'.split(' ');
const acct = (over = {}) => Object.assign(Object.fromEntries(HEAD.map((h) => [h, ' '])), {
  acct: `${ID}            `, yr: '2026', str_num: '100', str: 'SAMPLE', str_sfx: 'ST', site_addr_1: '100 SAMPLE ST',
  site_addr_2: 'HOUSTON', site_addr_3: '77002', state_class: 'A1', land_ar: '6000', acreage: '0.1377', land_val: '50000',
  bld_val: '150000', assessed_val: '190000', tot_mkt_val: '200000', lgl_1: 'LT 1 BLK 2', jurs: '061',
}, over);
const cap = () => ({ parcel_identifier: ID, source: { request: REQ, captured_at: '2026-12-18T07:11:25.000Z' },
  records: { real_acct: [acct()], permits: [], parcel_tieback: [], jurisdictions: [{ Code: '061', Description: 'CITY OF HOUSTON' }] } });
// a square ring near downtown Houston, closed, [lon, lat]
const ring = (x = 0, y = 0, d = 0.0002) => [[-95.36 + x, 29.76 + y], [-95.36 + x + d, 29.76 + y], [-95.36 + x + d, 29.76 + y + d], [-95.36 + x, 29.76 + y + d], [-95.36 + x, 29.76 + y]];
const feature = (fid, polygons, num = ID) => ({ fid, hcad_num: num, polygons });
const pcap = (parcels, id = ID) => ({ parcel_identifier: id, source: { request: GIS, captured_at: '2026-12-18T07:24:28.000Z' }, records: { parcels } });
const byName = (g) => Object.fromEntries(g.entities.map((e) => [e.name, e.obj]));
const rels = (g, type) => g.relationships.filter((r) => r.type === type).map((r) => [r.from, r.to]);

test('geometriesOf: one geometry per outer ring, fid then ring order; short, bad and repeated rings not written', () => {
  const stats = {};
  const g = geometriesOf(pcap([
    feature(20, [ring(0.01), ring(0.02)]),           // a multipolygon feature: two outer rings
    feature(10, [ring()]),                            // lower fid: first
    feature(30, [ring().slice(0, 3)]),               // 3 points: no polygon
    feature(40, [[[-95.36, 29.76], [-95.36, 99], [-95.35, 29.76], [-95.36, 29.76]]]), // latitude out of range
    feature(50, [ring()]),                            // the same ring as fid 10
    feature(60, []),                                  // a feature with no shape
  ]), ID, stats);
  assert.equal(g.length, 3);
  assert.deepEqual(g[0].polygon[0], { latitude: 29.76, longitude: -95.36 });
  assert.equal(g[0].polygon.length, 5); // closed ring kept as written
  assert.deepEqual(g[1].polygon[0], { latitude: 29.76, longitude: -95.35 });
  assert.deepEqual(stats, { geometry_not_written_short_ring: 1, geometry_not_written_bad_coordinate: 1, geometry_not_written_duplicate: 1,
    geometry_multi_feature_account: 1, geometry_written: 3 });
  const none = {};
  assert.deepEqual(geometriesOf(pcap([]), ID, none), []);
  assert.deepEqual(none, { geometry_none: 1 });
  assert.deepEqual(geometriesOf(null, ID), []);
  assert.throws(() => geometriesOf(pcap([feature(1, [ring()], '0999990000002')]), ID), /is for account/);
  assert.throws(() => geometriesOf(pcap([], '0999990000002'), ID), /not 0999990000001/);
});

test('buildGroup: geometry linked from the Seed parcel, citing Parcels.zip; nothing without the capture', () => {
  const seedLink = { names: ['parcel'], request: REQ };
  const plain = buildGroup(cap(), ID, {}, seedLink);
  assert.ok(!plain.entities.some((e) => e.name.startsWith('geometry')));
  const g = buildGroup(cap(), ID, {}, seedLink, null, pcap([feature(1, [ring(), ring(0.01)])]));
  const e = byName(g);
  assert.deepEqual(Object.keys(e.geometry_1), ['polygon']); // no request fields, no point latitude/longitude
  assert.equal(e.geometry_2.polygon.length, 5);
  assert.deepEqual(rels(g, 'parcel_has_geometry'), [['parcel', 'geometry_1'], ['parcel', 'geometry_2']]);
  const reqs = g.entities.filter((x) => x.name.startsWith('source_http_request_'));
  const gis = reqs.find((x) => x.obj.url === GIS.url).name;
  const acctReq = reqs.find((x) => x.obj.url === REQ.url).name;
  assert.notEqual(gis, acctReq);
  assert.deepEqual(rels(g, 'geometry_has_source_http_request'), [['geometry_1', gis], ['geometry_2', gis]]);
  assert.deepEqual(rels(g, 'parcel_has_source_http_request'), [['parcel', acctReq]]);
  // everything else is unchanged by the shapes
  const strip = (x) => ({ entities: x.entities.filter((v) => !v.name.startsWith('geometry') && !v.name.startsWith('source_http_request')),
    relationships: x.relationships.filter((r) => !/geometry/.test(r.type) && !/source_http_request/.test(r.type)) });
  assert.deepEqual(strip(g), strip(plain));
});

test('mapped work: each polygon is recorded from its ring in the hcad-parcels capture', () => {
  const p = pcap([feature(7, [ring(), ring(0.01)])]);
  const calls = [];
  buildGroup(cap(), ID, {}, null, (capture, keys, o) => calls.push({ capture, keys: keys.join('.'), ...o }), p);
  const shapes = calls.filter((c) => c.capture === PARCELS);
  assert.deepEqual(shapes.map((c) => `${c.entity}.${c.field} <- ${c.keys}`),
    ['geometry_1.polygon <- records.parcels.0.polygons.0', 'geometry_2.polygon <- records.parcels.0.polygons.1']);
  assert.ok(shapes.every((c) => c.class === 'geometry'));
  assert.ok(calls.filter((c) => c.capture !== PARCELS).every((c) => c.capture === SOURCE));
});

test('handler: reads hcad-parcels when captures.json lists it', async () => {
  const run = async (listed, shapes) => {
    const written = []; const rs = [];
    await handler({
      input: { parcel: { parcel_identifier: ID }, source_http_request: REQ, captures: { captures: listed.map((name) => ({ name, path: `captures/${name}.json` })) } },
      readCapture: async (n) => JSON.stringify(n === PARCELS ? shapes : cap()),
      writeJson: async (n) => { written.push(n); }, writeRelationship: async (r) => { rs.push(r); },
    });
    return { written, rs };
  };
  const a = await run([SOURCE, PARCELS], pcap([feature(1, [ring()])]));
  assert.ok(a.written.includes('geometry_1'));
  assert.ok(a.rs.some((r) => r.type === 'parcel_has_geometry' && r.from === 'parcel' && r.to === 'geometry_1'));
  const b = await run([SOURCE]);
  assert.ok(!b.written.some((n) => n.startsWith('geometry')));
  await assert.rejects(run([SOURCE, PARCELS], pcap([feature(1, [ring()])], '0999990000002')), /hcad-parcels is for/);
});

test('split: hcad-parcels joins each account\'s GIS features; checks the receipt and the prepared summary', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'harris-split-shapes-'));
  const tsv = (head, objs) => `${[head.join('\t'), ...objs.map((o) => head.map((h) => o[h]).join('\t'))].join('\n')}\n`;
  const second = '0999990000002', third = '0999990000003';
  const sha = (b) => createHash('sha256').update(b).digest('hex');
  const writeCapture = (d, files, receipt) => {
    mkdirSync(d, { recursive: true });
    for (const [n, b] of Object.entries(files)) { mkdirSync(path.dirname(path.join(d, n)), { recursive: true }); writeFileSync(path.join(d, n), b); }
    writeFileSync(path.join(d, 'receipt.json'), JSON.stringify(receipt));
  };
  const acctFiles = {
    'real_acct.txt.gz': gzipSync(tsv(HEAD, [acct(), acct({ acct: second }), acct({ acct: third })])),
    'hcad-permits.txt.gz': gzipSync('acct\tid\tagency_id\tpermit_type\tissue_date\n'),
    'parcel_tieback.txt.gz': gzipSync('acct\ttp\tdscr\trelated_acct\tpct\n'),
    'desc_r_12_real_jurisdictions.txt': Buffer.from('Code\tDescription\r\n061\tCITY OF HOUSTON\r\n', 'latin1'),
  };
  const acctDir = path.join(dir, 'acct');
  writeCapture(acctDir, acctFiles, { source: SOURCE, state: 'tx', county: 'harris', kind: 'bulk', captureId: 'a', capturedAt: '2026-12-18T07:11:25.000Z', request: REQ,
    files: Object.entries(acctFiles).map(([name, b]) => ({ name, bytes: b.length, sha256: sha(b) })) });

  const zipBytes = Buffer.from('not really a zip');
  const feats = [feature(3, [ring(0.01)]), feature(1, [ring()]), feature(2, [ring()], second), feature(4, [ring()], ''), feature(5, [ring()], '0999990000009')];
  const shapes = (summary = {}) => ({
    'Parcels.zip': zipBytes,
    'derived/parcels.ndjson.gz': gzipSync(feats.map((f) => JSON.stringify(f)).join('\n') + '\n'),
    'derived/parcels.summary.json': Buffer.from(JSON.stringify({ source: 'Parcels.zip', source_sha256: sha(zipBytes), layer: 'Parcels', crs_in: 'EPSG:2278', crs_out: 'EPSG:4326', features: feats.length, ...summary })),
  });
  const shapeReceipt = { source: PARCELS, state: 'tx', county: 'harris', kind: 'bulk', captureId: sha(zipBytes), capturedAt: '2026-12-18T07:24:28.000Z',
    archivedAt: '2026-12-18T07:24:42.013Z', request: GIS, files: [{ name: 'Parcels.zip', bytes: zipBytes.length, sha256: sha(zipBytes) }] };
  const shapeDir = path.join(dir, 'shapes');
  writeCapture(shapeDir, shapes(), shapeReceipt);

  const out = path.join(dir, 'o1');
  const r = await split({ sources: { [SOURCE]: acctDir, [PARCELS]: shapeDir }, out, buckets: 4 });
  assert.equal(r.stats.parcels_written, 3);
  assert.deepEqual([r.stats.gis_features, r.stats.gis_features_without_account, r.stats.gis_features_kept, r.stats.orphan_parcels_accounts, r.stats.accounts_with_shape], [5, 1, 4, 1, 2]);
  assert.equal(r.shapes.prepare_key, `prepare/tx/harris/hcad-parcels/bulk/${sha(zipBytes)}/`);
  const unz = (z, f) => JSON.parse(execFileSync('unzip', ['-p', path.join(out, z), f]).toString());
  const list = (z) => execFileSync('unzip', ['-Z1', path.join(out, z)]).toString().trim().split('\n');
  const c = unz(`${ID}.zip`, `captures/${PARCELS}.json`);
  assert.deepEqual(c.records.parcels.map((f) => f.fid), [1, 3]); // fid order, verbatim lines
  assert.deepEqual(c.records.parcels[0], feats[1]);
  assert.equal(c.source.request.url, GIS.url);
  assert.equal(c.source.prepared.file, 'derived/parcels.ndjson.gz');
  assert.deepEqual(unz(`${ID}.zip`, 'captures.json').captures, [ // each capture names its own request
    { name: SOURCE, path: `captures/${SOURCE}.json`, request: REQ }, { name: PARCELS, path: `captures/${PARCELS}.json`, request: GIS }]);
  // an account with no GIS feature gets no hcad-parcels capture
  assert.ok(!list(`${third}.zip`).includes(`captures/${PARCELS}.json`));
  assert.deepEqual(unz(`${third}.zip`, 'captures.json').captures.map((x) => x.name), [SOURCE]);
  // the zip's captures go through the handler: two geometries for the first account
  const g = buildGroup(unz(`${ID}.zip`, `captures/${SOURCE}.json`), ID, {}, null, null, c);
  assert.deepEqual(rels(g, 'parcel_has_geometry'), [['parcel', 'geometry_1'], ['parcel', 'geometry_2']]);
  // --parcels keeps only the selected accounts' features
  const allow = path.join(dir, 'allow.txt'); writeFileSync(allow, `${second}\n`);
  const r2 = await split({ sources: { [SOURCE]: acctDir, [PARCELS]: shapeDir }, out: path.join(dir, 'o2'), parcels: allow, buckets: 4 });
  assert.deepEqual([r2.stats.gis_features_kept, r2.stats.accounts_with_shape], [1, 1]);
  assert.deepEqual(readdirSync(path.join(dir, 'o2')), [`${second}.zip`]);

  // prepared from another Parcels.zip, or a feature count that is not the summary's: refused
  const bad = path.join(dir, 'bad');
  writeCapture(bad, shapes({ source_sha256: 'f'.repeat(64) }), shapeReceipt);
  await assert.rejects(split({ sources: { [SOURCE]: acctDir, [PARCELS]: bad }, out: path.join(dir, 'o3'), buckets: 4 }), /not prepared from the receipt's Parcels\.zip/);
  const short = path.join(dir, 'short');
  writeCapture(short, shapes({ features: 6 }), shapeReceipt);
  await assert.rejects(split({ sources: { [SOURCE]: acctDir, [PARCELS]: short }, out: path.join(dir, 'o4'), buckets: 4 }), /5 features, the summary says 6/);
  const wrong = path.join(dir, 'wrong');
  writeCapture(wrong, { ...shapes(), 'Parcels.zip': Buffer.from('changed') }, shapeReceipt);
  await assert.rejects(split({ sources: { [SOURCE]: acctDir, [PARCELS]: wrong }, out: path.join(dir, 'o5'), buckets: 4 }), /sha256/);
});
