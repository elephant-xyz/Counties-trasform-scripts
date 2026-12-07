// node --test clark/bulk/test/*.test.mjs  (synthetic fixtures only: no real owners or addresses)
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gzipSync, inflateRawSync } from 'node:zlib';
import os from 'node:os';
import path from 'node:path';
import { apnOf, situsLine, seedFiles, requestOf, pointInRings, ringCentroid, split, CC, ASSESSOR, CITIES, RECORDER } from '../split.mjs';

const sha = (b) => createHash('sha256').update(b).digest('hex');
const row = (o) => ({ OBJECTID_1: 1, PARCEL: '99999999001', PARCELTYPE: 0, STRNO: 0, STRFRAC: ' ', STRDIR: ' ', STRNAME: ' ', STRTYPE: ' ', STRUNIT: ' ', STRCITY: ' ', ZIPCODE: 0, ...o });

test('apnOf: 11 digits, recorder dashes removed, anything else null', () => {
  assert.equal(apnOf('999-01-234-567'), '99901234567');
  assert.equal(apnOf('99901234567'), '99901234567');
  assert.equal(apnOf('9990123456'), null);
  assert.equal(apnOf(null), null);
});

test('situsLine and provisional Seed', () => {
  assert.equal(situsLine(row({ STRNO: 100, STRDIR: 'W', STRNAME: 'EXAMPLE', STRTYPE: 'AVE', STRUNIT: '2B' })), '100 W EXAMPLE AVE 2B');
  assert.equal(situsLine(row({ STRNO: 0, STRNAME: 'EXAMPLE' })), null, 'no house number: no line');
  const req = requestOf({ method: 'GET', url: 'https://example.test/q?where=1%3D1&f=json' });
  assert.deepEqual(req, { method: 'GET', url: 'https://example.test/q', multiValueQueryString: { f: ['json'], where: ['1=1'] } });
  const s = seedFiles(row({ STRNO: 5, STRNAME: 'SAMPLE', STRTYPE: 'ST', STRCITY: 'HEND', ZIPCODE: 202600000 }), req);
  assert.equal(s.parcel.parcel_identifier, '99999999001');
  assert.equal(s.address.unnormalized_address, '5 SAMPLE ST, HENDERSON, NV');
  assert.equal(s.address.postal_code, undefined, 'the CC ZIPCODE field is not a ZIP and is never used');
  const u = seedFiles(row({ STRNO: 5, STRNAME: 'SAMPLE', STRCITY: 'SUN' }), req);
  assert.equal(u.address.unnormalized_address, '5 SAMPLE, NV', 'unincorporated town codes get no city');
  assert.equal(u.address.city_name, undefined);
  assert.equal(seedFiles(row({}), req).address.unnormalized_address, null, 'vacant land without situs');
});

test('geometry helpers', () => {
  const sq = [[0, 0], [0, 10], [10, 10], [10, 0], [0, 0]];
  assert.deepEqual(ringCentroid(sq), [5, 5]);
  assert.equal(pointInRings(5, 5, [sq]), true);
  assert.equal(pointInRings(15, 5, [sq]), false);
  assert.equal(pointInRings(5, 5, [sq, [[4, 4], [4, 6], [6, 6], [6, 4], [4, 4]]]), false, 'hole');
});

function receipt(dir, source, files, extra = {}) {
  writeFileSync(path.join(dir, 'receipt.json'), JSON.stringify({ schema: 'oracle.prepare-receipt.v1', state: 'nv', county: 'clark', source, kind: 'bulk', captureId: path.basename(dir), capturedAt: '2026-01-01T00:00:00Z', archivedAt: '2026-01-02T00:00:00Z', tool: 'test', request: null,
    files: files.map((f) => ({ name: f, sha256: sha(readFileSync(path.join(dir, f))) })), ...extra }));
}

/** Unzips the stored/deflated entries of a zip written by zip.mjs. */
function unzip(buf) {
  const out = {}; let o = 0;
  while (buf.readUInt32LE(o) === 0x04034b50) {
    const method = buf.readUInt16LE(o + 8), csize = buf.readUInt32LE(o + 18), nlen = buf.readUInt16LE(o + 26), xlen = buf.readUInt16LE(o + 28);
    const name = buf.toString('utf8', o + 30, o + 30 + nlen);
    const data = buf.subarray(o + 30 + nlen + xlen, o + 30 + nlen + xlen + csize);
    out[name] = (method === 8 ? inflateRawSync(data) : data).toString('utf8');
    o += 30 + nlen + xlen + csize;
  }
  return out;
}

test('split: residential, condo unit, vacant land, commercial multi-polygon, multi-document parcel', async () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'clark-split-test-'));
  // CC_PARCELS_SHP page
  const cc = path.join(root, 'cc', 'c1'); mkdirSync(cc, { recursive: true });
  const rows = [
    row({ OBJECTID_1: 1, PARCEL: '99901101001', STRNO: 10, STRNAME: 'TEST', STRTYPE: 'DR', STRCITY: 'LV' }),           // residential
    row({ OBJECTID_1: 2, PARCEL: '99901101002', STRNO: 20, STRNAME: 'TEST', STRTYPE: 'DR', STRUNIT: '101', STRCITY: 'LV' }), // condo unit
    row({ OBJECTID_1: 3, PARCEL: '99901101003', STRCITY: 'CNTY', ZIPCODE: 202600000 }),                                // vacant land
    row({ OBJECTID_1: 4, PARCEL: '99901101004', STRNO: 300, STRDIR: 'E', STRNAME: 'MAIN', STRTYPE: 'ST', STRCITY: 'NLV' }), // commercial
  ];
  const body = JSON.stringify({ features: rows.map((attributes) => ({ attributes })) });
  writeFileSync(path.join(cc, 'p0000001.json.gz'), gzipSync(JSON.stringify({ request: { method: 'GET', url: 'https://example.test/cc?where=OBJECTID_1+%3E%3D+1&f=json' }, response: { status: 200, sha256: sha(body) }, fetchedAt: '2026-01-01T00:00:00Z', bodyText: body })));
  receipt(cc, CC, ['p0000001.json.gz']);
  // assessor tiles: the commercial parcel has two polygons, one of them on two tiles; a discarded probe is skipped
  const as = path.join(root, 'as', 'a1'); mkdirSync(path.join(as, 'raw'), { recursive: true });
  const poly = (x) => ({ rings: [[[x, 0], [x, 10], [x + 10, 10], [x + 10, 0], [x, 0]]] });
  const tiles = {
    t1: [{ attributes: { OID: 1, APN: '99901101001', PARCELTYPE: 0 }, geometry: poly(0) }, { attributes: { OID: 4, APN: '99901101004', PARCELTYPE: 0 }, geometry: poly(100) }],
    t2: [{ attributes: { OID: 4, APN: '99901101004', PARCELTYPE: 0 }, geometry: poly(100) }, { attributes: { OID: 5, APN: '99901101004', PARCELTYPE: 0 }, geometry: poly(120) }],
  };
  const nd = [];
  for (const [tag, features] of Object.entries(tiles)) {
    const b = JSON.stringify({ spatialReference: { wkid: 102707 }, features });
    writeFileSync(path.join(as, 'raw', `${tag}.json.gz`), gzipSync(b));
    nd.push(JSON.stringify({ tag, request: { method: 'POST', url: 'https://example.test/assessor', form: { tag } }, sha256: sha(b), fetchedAt: '2026-01-01T00:00:00Z' }));
  }
  writeFileSync(path.join(as, 'receipts.ndjson'), nd.join('\n'));
  receipt(as, ASSESSOR, ['raw/t1.json.gz', 'raw/t2.json.gz', 'receipts.ndjson']);
  const probe = path.join(root, 'as', 'a0'); mkdirSync(probe, { recursive: true }); writeFileSync(path.join(probe, 'receipts.ndjson'), '');
  receipt(probe, ASSESSOR, ['receipts.ndjson'], { notes: 'folder _discarded-multipoint-probe' });
  // cities: one city covering x 0..50
  const ci = path.join(root, 'ci', 'k1'); mkdirSync(ci, { recursive: true });
  writeFileSync(path.join(ci, 'cities.json'), JSON.stringify({ spatialReference: { wkid: 102707 }, features: [{ attributes: { NAME: 'Test City', PLACE: 1 }, geometry: { rings: [[[0, -5], [0, 50], [50, 50], [50, -5], [0, -5]]] } }] }));
  receipt(ci, CITIES, ['cities.json']);
  // recorder: two snapshots, one row repeated in both; one row with an unreadable parcel number
  const doc = (inst, date, type, apn) => JSON.stringify({ instrument: inst, recordDate: date, docType: type, request: { searchId: 'x' }, row: { TransactionItemId: Number(inst.slice(-3)), InstrumentNumber: inst, ParcelNumber: apn, DocTypeDescription: type, Consideration: 0 } });
  for (const [id, lines] of [['r1', [doc('202001010000001', '2020-01-01', 'DEED OF TRUST', '999-01-101-004'), doc('202001010000002', '2020-01-01', 'TRUSTEE DEED', '999-01-101-004'), doc('202001010000003', '2020-01-02', 'DEED OF TRUST', 'UNKNOWN')]],
    ['r2', [doc('202001010000002', '2020-01-01', 'TRUSTEE DEED', '999-01-101-004'), doc('202101010000004', '2021-01-01', 'RECONVEYANCE', '999-01-101-001')]]]) {
    const d = path.join(root, 'rec', id); mkdirSync(path.join(d, 'docs'), { recursive: true });
    writeFileSync(path.join(d, 'docs', '2020-01.jsonl'), `${lines.join('\n')}\n`);
    writeFileSync(path.join(d, '_requests.jsonl'), '{}\n');
    receipt(d, RECORDER, ['docs/2020-01.jsonl', '_requests.jsonl']);
  }
  const out = path.join(root, 'out');
  const { stats } = await split({ sources: { [CC]: path.join(root, 'cc'), [ASSESSOR]: path.join(root, 'as'), [CITIES]: path.join(root, 'ci'), [RECORDER]: path.join(root, 'rec') }, out, parcels: null, limit: null, buckets: 4, tmp: null });
  assert.equal(stats.parcels_written, 4);
  assert.deepEqual(stats.assessor_captures_skipped, ['a0']);
  assert.equal(stats.recorder_rows, 5);
  assert.equal(stats.recorder_rows_bad_apn, 1);
  assert.equal(stats.recorder_rows_kept, 3, 'the row in both snapshots is kept once');
  assert.deepEqual(readdirSync(out).sort(), ['99901101001.zip', '99901101002.zip', '99901101003.zip', '99901101004.zip']);

  const z = unzip(readFileSync(path.join(out, '99901101004.zip')));
  assert.deepEqual(Object.keys(z), ['parcel.json', 'address.json', 'captures.json', `captures/${CC}.json`, `captures/${ASSESSOR}.json`, `captures/${CITIES}.json`, `captures/${RECORDER}.json`]);
  const a = JSON.parse(z[`captures/${ASSESSOR}.json`]);
  assert.deepEqual(a.records.map((r) => [r.feature.attributes.OID, r.tag, r.also_on_tiles]), [[4, 't1', ['t2']], [5, 't2', []]]);
  assert.deepEqual(JSON.parse(z[`captures/${CITIES}.json`]).records.map((r) => r.attributes.NAME), []);
  const r = JSON.parse(z[`captures/${RECORDER}.json`]);
  assert.deepEqual(r.records.map((x) => x.record.instrument), ['202001010000001', '202001010000002']);
  assert.equal(JSON.parse(z['address.json']).unnormalized_address, '300 E MAIN ST, NORTH LAS VEGAS, NV');

  const res = unzip(readFileSync(path.join(out, '99901101001.zip')));
  assert.deepEqual(JSON.parse(res[`captures/${CITIES}.json`]).records.map((x) => x.attributes.NAME), ['Test City']);
  assert.equal(JSON.parse(res[`captures/${RECORDER}.json`]).records.length, 1);
  const vac = unzip(readFileSync(path.join(out, '99901101003.zip')));
  assert.equal(JSON.parse(vac['address.json']).unnormalized_address, null);
  assert.equal(JSON.parse(vac[`captures/${ASSESSOR}.json`]).records.length, 0);

  // deterministic: a second run writes the same bytes
  const out2 = path.join(root, 'out2');
  await split({ sources: { [CC]: path.join(root, 'cc'), [ASSESSOR]: path.join(root, 'as'), [CITIES]: path.join(root, 'ci'), [RECORDER]: path.join(root, 'rec') }, out: out2, parcels: null, limit: null, buckets: 7, tmp: null });
  for (const f of readdirSync(out)) assert.equal(sha(readFileSync(path.join(out, f))), sha(readFileSync(path.join(out2, f))), f);
});
