// node --test hillsborough/bulk/test/*.test.mjs — split() over synthetic capture folders laid out like Oracle prepare.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { split, parseArgs, lexiconRequest } from '../split.mjs';
import { SALES_REQUEST } from '../handler.js';
import { seedCid } from '../registered-seeds.mjs';
import { parcelRow, saleRecord, pageRequest, arcgisCapture, salesCapture, lookup, rollCapture, rollRecord, rollRequest, rollReceiptRequest, earlyRollRecord, EARLY_ROLL_FIELDS, rollHistoryCapture } from './fixtures.mjs';

const ROOT = mkdtempSync(path.join(tmpdir(), 'hillsborough-split-test-'));
after(() => rmSync(ROOT, { recursive: true, force: true }));
let n = 0;
const fresh = (name) => { const d = path.join(ROOT, `${name}-${++n}`); mkdirSync(d, { recursive: true }); return d; };

/** Members of a zip written by zip.mjs (deflate, no zip64). */
function unzip(file) {
  const b = readFileSync(file); const out = {};
  for (let p = 0; b.readUInt32LE(p) === 0x04034b50;) {
    const csize = b.readUInt32LE(p + 18); const nl = b.readUInt16LE(p + 26); const xl = b.readUInt16LE(p + 28);
    const name = b.toString('utf8', p + 30, p + 30 + nl); const start = p + 30 + nl + xl;
    out[name] = JSON.parse(inflateRawSync(b.subarray(start, start + csize)).toString('utf8'));
    p = start + csize;
  }
  return out;
}

const A = '153323ZZZ000000000200A'; const B = '153323ZZZ000000000400A'; const C = '172701001000000000010U';
function sources({ withLookup = true, lookupOpts = {} } = {}) {
  const s = {};
  s['hcpa-parcels'] = arcgisCapture(fresh('parcels'), 'hcpa-parcels', 0, [
    [1, 3, [parcelRow({ OBJECTID: 1 }), parcelRow({ OBJECTID: 2, FOLIO: '0000050000', STRAP: B, SITE_ADDR: '123 OAK AVE', SALE1_DATE: null, SALE2_DATE: null })]],
    [3, 5, [parcelRow({ OBJECTID: 3, FOLIO: '0000080000', STRAP: C, SITE_ADDR: '9 ELM ST' }), parcelRow({ OBJECTID: 4, FOLIO: '0014200200', STRAP: ' ', OWNER: '** CONFIDENTIAL **' })]],
  ]);
  s['hcpa-owners'] = arcgisCapture(fresh('owners'), 'hcpa-owners', 5, [
    [1, 3, [{ OBJECTID: 1, FOLIO: '0000010000', OWNER_NUM: 1, OWNER_NAME: 'DOE JOHN Q' }, { OBJECTID: 2, FOLIO: '9999999999', OWNER_NUM: 1, OWNER_NAME: 'REFERENCE PLATE' }]],
    [3, 4, [{ OBJECTID: 3, FOLIO: '0000010000', OWNER_NUM: 2, OWNER_NAME: 'DOE JANE' }]],
  ]);
  s['hcpa-exemptions'] = arcgisCapture(fresh('exemptions'), 'hcpa-exemptions', 3, [[1, 3, [{ OBJECTID: 1, FOLIO: '0000010000', STRAP: A, EX_CODE: 'HX', EX_VALUE: 25000 }, { OBJECTID: 2, STRAP: 'GONE', EX_CODE: 'HX' }]]], { fields: 'OBJECTID,FOLIO,STRAP,EX_CODE,EX_DSC,EX_YEAR,EX_VALUE' });
  s['hcpa-sales'] = salesCapture(fresh('sales'), [saleRecord(), saleRecord({ FOLIO: '0000080000', S_DATE: '20190916' }), saleRecord({ FOLIO: '1234567890' })], { deleted: [saleRecord({ S_DATE: '20000101' })] });
  if (withLookup) {
    const geom = [{ polygon: [{ latitude: 27.5, longitude: -82.7 }, { latitude: 27.6, longitude: -82.7 }, { latitude: 27.6, longitude: -82.8 }, { latitude: 27.5, longitude: -82.7 }] }];
    s['registered-seeds'] = lookup(fresh('reg'), [
      { parcel_identifier: A, parcel: { parcel_identifier: A }, address: { unnormalized_address: 'EGMONT KEY, ST PETERSBURG, FL 33715', county_name: 'Hillsborough', country_code: 'US', state_code: 'FL' }, geometry: geom, requests: { parcel: null, address: null, geometry: [{ method: 'GET', url: 'https://example.test/statewide' }] } },
      { parcel_identifier: 'RETIRED', parcel: { parcel_identifier: 'RETIRED' }, address: { country_code: 'US' }, requests: { parcel: null, address: null } },
    ], lookupOpts).dir;
  }
  return s;
}

test('parseArgs', () => {
  const a = parseArgs(['--source', 'hcpa-parcels=p', '--source', 'hcpa-owners=o', '--source', 'hcpa-exemptions=e', '--source', 'hcpa-sales=s', '--out', 'z', '--shard', '1/4', '--buckets', '8', '--tmp', 't']);
  assert.deepEqual([a.shard, a.buckets, a.tmp, a.taxYear], [[1, 4], 8, 't', 2026]);
  assert.throws(() => parseArgs(['--source', 'hcpa-parcels=p', '--out', 'z']), /usage/);
  assert.throws(() => parseArgs(['--source', 'hcpa-parcels=p', '--source', 'hcpa-owners=o', '--source', 'hcpa-exemptions=e', '--source', 'hcpa-sales=s', '--source', 'x=y', '--out', 'z']), /unknown source/);
  assert.throws(() => parseArgs(['--nope']), /unknown option/);
  const base = ['--source', 'hcpa-parcels=p', '--source', 'hcpa-owners=o', '--source', 'hcpa-exemptions=e', '--source', 'hcpa-sales=s', '--out', 'z'];
  assert.equal(parseArgs([...base, '--source', 'hcpa-roll-2025=r']).sources['hcpa-roll-2025'], 'r');
  assert.throws(() => parseArgs([...base, '--source', 'hcpa-roll-2026=r']), /year before/);
  assert.deepEqual(lexiconRequest({ method: 'POST', url: 'https://downloads.hcpafl.org/?subfolder=_shapefile_archives', body: 'b' }), { method: 'POST', url: 'https://downloads.hcpafl.org', multiValueQueryString: { subfolder: ['_shapefile_archives'] }, body: 'b' });
  assert.deepEqual(lexiconRequest({ method: 'GET', url: 'https://downloads.hcpafl.org/a/b/' }), { method: 'GET', url: 'https://downloads.hcpafl.org/a/b' });
});

test('one zip per layer 0 STRAP, a capture per page, registered Seeds and boundaries kept', async () => {
  const out = fresh('out'); const s = sources();
  const { stats } = await split({ sources: s, out, buckets: 3, taxYear: 2026 });
  assert.deepEqual(readdirSync(out).filter((f) => f.endsWith('.zip')).sort(), [`${A}.zip`, `${B}.zip`, `${C}.zip`]);
  assert.equal(existsSync(path.join(out, '.buckets')), false);
  assert.deepEqual([stats.layer0_rows, stats.layer0_parcels, stats.layer0_rows_without_strap, stats.owners_rows_without_parcel, stats.exemptions_rows_without_parcel, stats.sales_records, stats.sales_records_without_parcel],
    [4, 3, 1, 1, 1, 3, 1]);
  assert.deepEqual([stats.seed_registered, stats.seed_new, stats.registered_not_in_layer0, stats.with_geometry], [1, 2, 1, 1]);
  assert.equal(stats.street_addresses_with_several_homes, 1); // A and B are both homes at 123 OAK AVE

  const a = unzip(path.join(out, `${A}.zip`));
  const reg = JSON.parse((await import('node:zlib')).gunzipSync(readFileSync(path.join(s['registered-seeds'], 'registered-seeds.ndjson.gz'))).toString().split('\n')[0]);
  assert.deepEqual(a['parcel.json'], reg.parcel); assert.deepEqual(a['address.json'], reg.address);
  assert.equal(seedCid(a['parcel.json'], a['address.json']), reg.property_cid);
  assert.deepEqual(a['source_http_request.json'], pageRequest(0, 1, 3));
  const meta = a['captures.json'];
  assert.deepEqual(meta.captures.map((c) => c.name), ['hcpa-parcels-0000001', 'hcpa-owners-0000001', 'hcpa-owners-0000003', 'hcpa-exemptions-0000001', 'hcpa-sales']);
  assert.deepEqual(meta.property, { key: A, seed_from: 'registered', homes_at_street_address: 2, layer0_rows: 1 });
  assert.equal(meta.settings.tax_year, 2026); assert.deepEqual(meta.settings.owner_name_style, { comma: false, order: 'LAST FIRST' });
  assert.deepEqual(meta.registered.geometry, reg.geometry); assert.deepEqual(meta.registered.requests.geometry, reg.requests.geometry);
  assert.equal(meta.registered.property_cid, reg.property_cid);
  const p0 = a['captures/hcpa-parcels-0000001.json'];
  assert.deepEqual([p0.source, p0.rows.length, p0.rows[0].STRAP, p0.page.file, p0.page.oid_start], ['hcpa-parcels', 1, A, 'pages/oid_0000001_0000003.json.gz', 1]);
  assert.ok(p0.page.prepare_key.startsWith('prepare/fl/hillsborough/hcpa-parcels/bulk/'));
  assert.deepEqual(a['captures/hcpa-owners-0000003.json'].request, pageRequest(5, 3, 4));
  assert.deepEqual(a['captures/hcpa-owners-0000003.json'].rows.map((r) => r.OWNER_NAME), ['DOE JANE']);
  const sales = a['captures/hcpa-sales.json'];
  assert.deepEqual(sales.request, SALES_REQUEST); assert.deepEqual(sales.rows.map((r) => r.S_DATE), ['20150601']);
  assert.equal(sales.page.member, 'allsales.dbf');

  const c = unzip(path.join(out, `${C}.zip`));
  assert.equal(c['captures.json'].property.seed_from, 'layer0'); assert.equal(c['captures.json'].registered, null);
  assert.deepEqual(c['parcel.json'], { parcel_identifier: C });
  assert.equal(c['address.json'].unnormalized_address, '9 ELM ST, TAMPA, FL 33602');
  assert.deepEqual(c['captures/hcpa-sales.json'].rows.map((r) => r.S_DATE), ['20190916']);
  assert.deepEqual(c['source_http_request.json'], pageRequest(0, 3, 5));

  // same inputs, same bytes
  const out2 = fresh('out');
  await split({ sources: s, out: out2, buckets: 5, taxYear: 2026 });
  for (const f of [A, B, C]) assert.deepEqual(readFileSync(path.join(out2, `${f}.zip`)), readFileSync(path.join(out, `${f}.zip`)));
});

test('allowlist, shard and limit', async () => {
  const s = sources();
  const list = path.join(fresh('list'), 'p.txt'); writeFileSync(list, `${C}\nNOT-A-PARCEL\n`);
  const out = fresh('out');
  const { stats } = await split({ sources: s, out, parcels: list, buckets: 2, taxYear: 2026 });
  assert.deepEqual(readdirSync(out).filter((f) => f.endsWith('.zip')), [`${C}.zip`]);
  assert.deepEqual(stats.parcels_requested_not_written, ['NOT-A-PARCEL']);
  const shards = [];
  for (let i = 0; i < 3; i++) { const o = fresh('out'); await split({ sources: s, out: o, shard: [i, 3], buckets: 2, taxYear: 2026 }); shards.push(...readdirSync(o).filter((f) => f.endsWith('.zip'))); }
  assert.deepEqual(shards.sort(), [`${A}.zip`, `${B}.zip`, `${C}.zip`]);
  const lo = fresh('out');
  assert.equal((await split({ sources: s, out: lo, limit: 2, buckets: 1, taxYear: 2026 })).stats.parcels_written, 2);
});

test('refuses tampered files, a lookup of another county or group, and one built without boundaries or requests', async () => {
  const s = sources();
  const page = path.join(s['hcpa-owners'], 'pages', 'oid_0000001_0000003.json.gz');
  writeFileSync(page, Buffer.concat([readFileSync(page), Buffer.from([0])]));
  await assert.rejects(split({ sources: s, out: fresh('out'), buckets: 1, taxYear: 2026 }), /is not the receipt's/);
  const t = sources();
  await assert.rejects(split({ sources: t, out: fresh('out'), buckets: 1, taxYear: 2026, expectGroupCid: 'baguqeeraother' }), /built from group/);
  await assert.rejects(split({ sources: { ...t, 'registered-seeds': sources({ lookupOpts: { county: 'duval-fl' } })['registered-seeds'] }, out: fresh('out'), buckets: 1, taxYear: 2026 }), /county duval-fl/);
  await assert.rejects(split({ sources: { ...t, 'registered-seeds': sources({ lookupOpts: { geometry: false } })['registered-seeds'] }, out: fresh('out'), buckets: 1, taxYear: 2026 }), /without --geometry/);
  await assert.rejects(split({ sources: { ...t, 'registered-seeds': sources({ lookupOpts: { requests: false } })['registered-seeds'] }, out: fresh('out'), buckets: 1, taxYear: 2026 }), /without --requests/);
  const parent = fresh('two'); salesCapture(parent, [saleRecord()]); salesCapture(parent, [saleRecord({ S_AMT: '1.00' })]);
  await assert.rejects(split({ sources: { ...t, 'hcpa-sales': parent }, out: fresh('out'), buckets: 1, taxYear: 2026 }), /expected one capture folder .* found 2/);
});

test('without a lookup every Seed is built from layer 0', async () => {
  const out = fresh('out');
  const { stats } = await split({ sources: sources({ withLookup: false }), out, buckets: 2, taxYear: 2026 });
  assert.deepEqual([stats.seed_registered, stats.seed_new, stats.with_geometry], [0, 3, 0]);
});

test('roll archives: one hcpa-roll-<YYYY> capture per parcel the archive has, citing the download postback', async () => {
  const s = sources();
  s['hcpa-roll-2025'] = rollCapture(fresh('roll'), 2025, [rollRecord(), rollRecord({ STRAP: 'RETIRED0000000000000U' }), rollRecord({ STRAP: C, JUST: '1.00000' })]);
  const out = fresh('out');
  const { stats } = await split({ ...parseArgs(['--out', out, ...Object.entries(s).flatMap(([k, v]) => ['--source', `${k}=${v}`])]) });
  assert.equal(stats['hcpa-roll-2025_records'], 3); assert.equal(stats['hcpa-roll-2025_records_without_parcel'], 1);
  const z = unzip(path.join(out, `${A}.zip`));
  const cap = z['captures/hcpa-roll-2025.json'];
  assert.deepEqual(cap.request, rollRequest('46'));
  assert.deepEqual([cap.page.file, cap.page.member], ['2025_10_parcels.zip', '2025_10_parcel.dbf']);
  assert.equal(cap.rows[0].JUST, '290000.00000');
  assert.equal(z['captures.json'].captures.at(-1).name, 'hcpa-roll-2025');
  assert.ok(z['captures.json'].provenance['hcpa-roll-2025'].prepare_prefix.startsWith('prepare/fl/hillsborough/hcpa-roll-2025/bulk/'));
  assert.ok(!unzip(path.join(out, `${B}.zip`))['captures/hcpa-roll-2025.json']);
  // a receipt whose request is not the postback is refused
  const bad = { ...sources(), 'hcpa-roll-2025': rollCapture(fresh('roll'), 2025, [rollRecord()], { request: { method: 'GET', url: 'https://downloads.hcpafl.org/' } }) };
  await assert.rejects(split({ ...parseArgs(['--out', fresh('out'), ...Object.entries(bad).flatMap(([k, v]) => ['--source', `${k}=${v}`])]) }), /postback/);
});

test('roll archives: the early layout (<YYYY>_10_parcel_4_public.dbf) is read; an unknown layout is refused', async () => {
  const s = sources();
  s['hcpa-roll-2004'] = rollCapture(fresh('roll'), 2004, [earlyRollRecord()], { fields: EARLY_ROLL_FIELDS, member: '2004_10_parcel_4_public.dbf', request: rollReceiptRequest('04') });
  const out = fresh('out');
  const { stats } = await split({ ...parseArgs(['--out', out, ...Object.entries(s).flatMap(([k, v]) => ['--source', `${k}=${v}`])]) });
  assert.equal(stats['hcpa-roll-2004_layout'], 'early'); assert.equal(stats['hcpa-roll-2004_records'], 1);
  const cap = unzip(path.join(out, `${A}.zip`))['captures/hcpa-roll-2004.json'];
  assert.deepEqual([cap.page.member, cap.rows[0].MARKET_VAL], ['2004_10_parcel_4_public.dbf', '2.47069000000e+005']);
  // 2022 names its table with a space: `2022_10 parcels_4_GOV.dbf`
  const s22 = sources();
  s22['hcpa-roll-2022'] = rollCapture(fresh('roll'), 2022, [rollRecord()], { member: '2022_10 parcels_4_GOV.dbf', request: rollReceiptRequest('40') });
  const out22 = fresh('out');
  const r22 = await split({ ...parseArgs(['--out', out22, ...Object.entries(s22).flatMap(([k, v]) => ['--source', `${k}=${v}`])]) });
  assert.equal(r22.stats['hcpa-roll-2022_layout'], 'current');
  assert.equal(unzip(path.join(out22, `${A}.zip`))['captures/hcpa-roll-2022.json'].page.member, '2022_10 parcels_4_GOV.dbf');
  const bad = { ...sources(), 'hcpa-roll-2004': rollCapture(fresh('roll'), 2004, [{ FOLIO: '0000010000', STRAP: A, VALUE: '1' }], { fields: [['FOLIO', 10], ['STRAP', 22], ['VALUE', 10]] }) };
  await assert.rejects(split({ ...parseArgs(['--out', fresh('out'), ...Object.entries(bad).flatMap(([k, v]) => ['--source', `${k}=${v}`])]) }), /unknown column layout/);
});

test('hcpa-roll-history: one source holding several roll captures, each read and checked as its own hcpa-roll-<YYYY>', async () => {
  const run = async (extra) => {
    const s = { ...sources(), ...extra };
    const out = fresh('out');
    const r = await split({ ...parseArgs(['--out', out, ...Object.entries(s).flatMap(([k, v]) => ['--source', `${k}=${v}`])]) });
    return { ...r, z: unzip(path.join(out, `${A}.zip`)) };
  };
  const years = () => [[2025, [rollRecord()]], [2004, [earlyRollRecord()], { fields: EARLY_ROLL_FIELDS, member: '2004_10_parcel_4_public.dbf', request: rollReceiptRequest('04') }]];
  const h = await run({ 'hcpa-roll-history': rollHistoryCapture(fresh('hist'), years()) });
  // same captures as the two years given as their own sources
  const own = await run({ 'hcpa-roll-2025': rollCapture(fresh('roll'), 2025, [rollRecord()]), 'hcpa-roll-2004': rollCapture(fresh('roll'), 2004, [earlyRollRecord()], { fields: EARLY_ROLL_FIELDS, member: '2004_10_parcel_4_public.dbf', request: rollReceiptRequest('04') }) });
  for (const y of [2004, 2025]) assert.deepEqual(h.z[`captures/hcpa-roll-${y}.json`], own.z[`captures/hcpa-roll-${y}.json`]);
  assert.deepEqual([h.stats['hcpa-roll-2004_layout'], h.stats['hcpa-roll-2025_layout']], ['early', 'current']);
  assert.deepEqual(h.z['captures.json'].provenance['hcpa-roll-history'].years, ['hcpa-roll-2004', 'hcpa-roll-2025']);
  assert.ok(h.z['captures.json'].provenance['hcpa-roll-2025'].prepare_prefix.startsWith('prepare/fl/hillsborough/hcpa-roll-2025/bulk/'));
  // a year folder whose receipt changed, a folder the receipt does not list, a year also given on its own: refused
  const bad = rollHistoryCapture(fresh('hist'), years());
  writeFileSync(path.join(bad, 'hcpa-roll-2025', 'receipt.json'), readFileSync(path.join(bad, 'hcpa-roll-2025', 'receipt.json'), 'utf8').replace('"tool":"test"', '"tool":"x"'));
  await assert.rejects(run({ 'hcpa-roll-history': bad }), /sha256/);
  await assert.rejects(run({ 'hcpa-roll-history': rollHistoryCapture(fresh('hist'), years(), { extraFolder: 'hcpa-roll-2010' }) }), /not in the receipt: hcpa-roll-2010/);
  await assert.rejects(run({ 'hcpa-roll-history': rollHistoryCapture(fresh('hist'), years()), 'hcpa-roll-2025': rollCapture(fresh('roll'), 2025, [rollRecord()]) }), /both on its own/);
  // a year folder with a broken zip is still caught by that year's own receipt
  const badZip = rollHistoryCapture(fresh('hist'), years());
  writeFileSync(path.join(badZip, 'hcpa-roll-2004', '2004_10_parcels.zip'), 'x');
  await assert.rejects(run({ 'hcpa-roll-history': badZip }), /sha256/);
});
