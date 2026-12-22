import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { zipFiles } from '../zip.mjs';
import { split } from '../split.mjs';
import { seedCid } from '../registered-seeds.mjs';
import { buildEmbedded } from '../../../_shared/address-repair/sync.mjs';
import { PD_HEADER, pdLine, tpLine, impLine, detLine, attrLine, square, PAGE_URL } from './fixtures.mjs';

const HERE = import.meta.dirname;
const sha = (b) => createHash('sha256').update(b).digest('hex');
const receipt = (source, captureId, files, url) => ({
  schema: 'oracle.prepare-receipt.v1', state: 'tx', county: 'tarrant', source, kind: 'bulk', captureId, capturedAt: '2026-12-03T00:00:00.000Z',
  request: { method: 'GET', url }, files: files.map(([name, body]) => ({ name, bytes: body.length, sha256: sha(body) })),
});
function capture(dir, source, id, files, url) {
  const d = path.join(dir, id); mkdirSync(d, { recursive: true });
  for (const [n, b] of files) { mkdirSync(path.dirname(path.join(d, n)), { recursive: true }); writeFileSync(path.join(d, n), b); }
  writeFileSync(path.join(d, 'receipt.json'), JSON.stringify(receipt(source, id, files, url)));
}
const RES = { RP: 'R', Account_Num: '1111', Property_Class: 'A', Owner_Name: 'SAMPLE ALEX', Situs_Address: '1 TEST ST', Land_Value: '1', Improvement_Value: '2', Total_Value: '3', Appraised_Value: '3', GIS_Link: 'G-1' };

function fixtureSources({ improvements = false } = {}) {
  const root = mkdtempSync(path.join(tmpdir(), 'tarrant-split-'));
  const pdText = [PD_HEADER, pdLine(RES), pdLine({ ...RES, Account_Num: '2222', GIS_Link: 'G-2' }), pdLine({ ...RES, Account_Num: '1111', Instrument_No: 'D200000001' }),
    pdLine({ ...RES, RP: 'P', Account_Num: '3333' }), pdLine({ ...RES, RP: 'C', Account_Num: '4444', GIS_Link: 'G-1' })].join('\r\n') + '\r\n';
  const pdZip = zipFiles([['PropertyData(Delimited).txt', pdText]]);
  const dl = (url) => Buffer.from(JSON.stringify({ request: { method: 'GET', url }, status: 200, last_modified: 'x', fetched_at: '2026-12-03T00:00:00.000Z' }));
  const PD_URL = 'https://www.tad.org/content/data-download/PropertyData%28Delimited%29.ZIP';
  const TP_URL = 'https://www.tad.org/content/data-download/000_Tarrant_All_Taxing_Units.zip';
  capture(path.join(root, 'cama', 'bulk'), 'cama', 'aaa', [['PropertyData.zip', pdZip], ['PropertyData.zip.receipt.json', dl(PD_URL)]], PD_URL);
  const tp = [tpLine({ prop_id: 1111, prop_type_cd: 'R', situs_num: '1', situs_street: 'TEST', situs_street_suffix: 'ST', situs_city: 'FORT WORTH', situs_zip: '76100', entities: '026' }),
    tpLine({ prop_id: 9999, prop_type_cd: 'R', situs_num: '9', situs_street: 'OTHER', situs_city: 'FORT WORTH' })].join('\r\n') + '\r\n';
  const imp = improvements ? [
    ['2026-11-30_2026_APPRAISAL_IMPROVEMENT_INFO.TXT', [impLine({ prop_id: 1111, prop_val_yr: 2026, imprv_id: 1, imprv_type_cd: 'ResSingFam' }), impLine({ prop_id: 9999, prop_val_yr: 2026, imprv_id: 2, imprv_type_cd: 'ResSingFam' })].join('\r\n') + '\r\n'],
    ['2026-11-30_2026_APPRAISAL_IMPROVEMENT_DETAIL.TXT', [detLine({ prop_id: 1111, prop_val_yr: 2026, imprv_id: 1, imprv_det_id: 3, imprv_det_type_cd: 'ResMain', yr_built: 1990, imprv_det_area: 1000 }), detLine({ prop_id: 1111, prop_val_yr: 2026, imprv_id: 1, imprv_det_id: 4, imprv_det_type_cd: 'ResG', imprv_det_area: 400 })].join('\r\n') + '\r\n'],
    ['2026-11-30_2026_APPRAISAL_IMPROVEMENT_DETAIL_ATTR.TXT', attrLine({ prop_id: 1111, prop_val_yr: 2026, imprv_id: 1, imprv_det_id: 3, imprv_attr_id: 5, imprv_attr_desc: 'CentralHeatAir', imprv_attr_cd: 'CentralAir' }) + '\r\n'],
  ] : [];
  const tpZip = zipFiles([['2026-11-30_2026_APPRAISAL_ENTITY.TXT', 'x'], ['2026-11-30_2026_APPRAISAL_INFO.TXT', tp], ...imp]);
  capture(path.join(root, 'cama', 'bulk'), 'cama', 'bbb', [['TP_All_Taxing_Units.zip', tpZip], ['TP_All_Taxing_Units.zip.receipt.json', dl(TP_URL)]], TP_URL);
  const body = Buffer.from(JSON.stringify({ features: [{ attributes: { OBJECTID: 1, TAXPIN: 'G-1' }, geometry: { rings: [square(-97.3, 32.7)] } }, { attributes: { OBJECTID: 2, TAXPIN: 'G-9' }, geometry: { rings: [square(-97, 32)] } }] }));
  const page = gzipSync(body);
  const pageReceipt = Buffer.from(JSON.stringify({ request: { method: 'GET', url: PAGE_URL }, status: 200, fetched_at: 'x', sha256: sha(body) }));
  const ids = gzipSync(Buffer.from('{"objectIds":[1,2]}'));
  capture(path.join(root, 'gis-parcels', 'bulk'), 'gis-parcels', 'ccc', [['ids.json.gz', ids], ['pages/page-0000.json.gz', page], ['pages/page-0000.receipt.json', pageReceipt]], 'https://tad.newedgeservices.com/arcgis/rest/services/OD_TAD/OD_Parcels/MapServer/0');
  return root;
}
const read = (zip, entry) => JSON.parse(execFileSync('unzip', ['-p', zip, entry]).toString('utf8'));

test('the handler carries the current _shared/address-repair block', () => {
  const text = readFileSync(path.join(HERE, '..', 'handler.js'), 'utf8');
  assert.ok(text.includes(buildEmbedded()), 'stale address-repair block: copy buildEmbedded() of _shared/address-repair/sync.mjs into tarrant/bulk/handler.js');
});

test('split: one zip per real-property account, verbatim rows, Seed and provenance', async () => {
  const root = fixtureSources();
  const out = path.join(root, 'out');
  const s = await split({ sources: { cama: path.join(root, 'cama'), 'gis-parcels': path.join(root, 'gis-parcels') }, out, buckets: 3, limit: 10, newSeeds: true });
  assert.equal(s.accounts, 3);
  assert.deepEqual(readdirSync(out).filter((f) => f.endsWith('.zip')).sort(), ['00001111.zip', '00002222.zip', '00004444.zip']);
  const z = path.join(out, '00001111.zip');
  assert.equal(read(z, 'parcel.json').parcel_identifier, '00001111');
  assert.equal(read(z, 'address.json').unnormalized_address, '1 TEST ST, FORT WORTH, TX 76100');
  const cama = read(z, 'captures/cama.json');
  assert.equal(cama.records.property_data.header, PD_HEADER);
  assert.equal(cama.records.property_data.rows.length, 2);
  assert.equal(cama.records.appraisal_info.rows.length, 1);
  assert.equal(cama.records.appraisal_info.rows[0].length, 9923);
  assert.equal(cama.source.property_data.prepare_key, 'prepare/tx/tarrant/cama/bulk/aaa/PropertyData.zip');
  assert.equal(cama.source.appraisal_info.member, '2026-11-30_2026_APPRAISAL_INFO.TXT');
  const gis = read(z, 'captures/gis-parcels.json');
  assert.equal(gis.records.length, 1);
  assert.equal(gis.records[0].request.url, PAGE_URL);
  assert.equal(read(path.join(out, '00004444.zip'), 'captures/gis-parcels.json').records.length, 1); // shared GIS_Link
  assert.equal(read(path.join(out, '00002222.zip'), 'captures/gis-parcels.json').records.length, 0);
  const caps = read(z, 'captures.json').captures;
  assert.deepEqual(caps.map((c) => c.name), ['cama', 'gis-parcels']);
  // same inputs, same bytes, whatever the bucket count
  const out2 = path.join(root, 'out2');
  await split({ sources: { cama: path.join(root, 'cama'), 'gis-parcels': path.join(root, 'gis-parcels') }, out: out2, buckets: 1, limit: 10, newSeeds: true });
  assert.ok(readFileSync(z).equals(readFileSync(path.join(out2, '00001111.zip'))));
});

test('split: the True Prodigy improvement files go into the account\'s cama capture, verbatim', async () => {
  const root = fixtureSources({ improvements: true });
  const out = path.join(root, 'out');
  const s = await split({ sources: { cama: path.join(root, 'cama'), 'gis-parcels': path.join(root, 'gis-parcels') }, out, buckets: 2, limit: 10, newSeeds: true });
  assert.deepEqual(s.improvement_members_missing, []);
  assert.deepEqual([s.improvement_info_rows_read, s.improvement_info_rows_kept, s.improvement_detail_rows_kept, s.improvement_detail_attr_rows_kept], [2, 1, 2, 1]);
  const cama = read(path.join(out, '00001111.zip'), 'captures/cama.json');
  assert.equal(cama.records.improvement_detail.rows.length, 2);
  assert.equal(cama.records.improvement_detail.rows[0].length, 622);
  assert.equal(cama.records.improvement_detail_attr.rows.length, 1);
  assert.equal(cama.source.improvement_detail.member, '2026-11-30_2026_APPRAISAL_IMPROVEMENT_DETAIL.TXT');
  assert.equal(read(path.join(out, '00001111.zip'), 'captures.json').captures[0].provenance.length, 5);
  assert.equal(read(path.join(out, '00002222.zip'), 'captures/cama.json').records.improvement_detail.rows.length, 0);
  // without the members (an older export): empty records are not written and the summary names them
  const s2 = await split({ sources: { cama: path.join(fixtureSources(), 'cama'), 'gis-parcels': path.join(root, 'gis-parcels') }, out: path.join(root, 'o2'), buckets: 2, limit: 10, newSeeds: true });
  assert.deepEqual(s2.improvement_members_missing, ['improvement_info', 'improvement_detail', 'improvement_detail_attr']);
});

test('split: --parcels and --limit', async () => {
  const root = fixtureSources();
  const src = { cama: path.join(root, 'cama'), 'gis-parcels': path.join(root, 'gis-parcels') };
  writeFileSync(path.join(root, 'list.txt'), '2222\n00005555\n');
  const a = await split({ sources: src, out: path.join(root, 'a'), buckets: 2, parcels: path.join(root, 'list.txt'), newSeeds: true });
  assert.equal(a.zips, 1);
  assert.deepEqual(a.missing_from_allowlist, ['00005555']);
  const b = await split({ sources: src, out: path.join(root, 'b'), buckets: 2, limit: 1, newSeeds: true });
  assert.equal(b.zips, 1);
  assert.ok(readdirSync(path.join(root, 'b')).includes('00001111.zip'));
});

test('split: a file that does not match its receipt is refused', async () => {
  const root = fixtureSources();
  writeFileSync(path.join(root, 'cama', 'bulk', 'aaa', 'PropertyData.zip'), 'tampered');
  await assert.rejects(split({ sources: { cama: path.join(root, 'cama'), 'gis-parcels': path.join(root, 'gis-parcels') }, out: path.join(root, 'o'), buckets: 2, limit: 10, newSeeds: true }), /sha256/);
});

// A lookup as _shared/registered-seeds/build.py --geometry writes it: 00001111 published with an older address text
// and a published boundary, 00007777 published but no longer in PropertyData.
const PD_URL = 'https://www.tad.org/content/data-download/PropertyData%28Delimited%29.ZIP';
const PUBLISHED_GEOMETRY = { latitude: null, longitude: null, request_identifier: '00001111', source_http_request: { method: 'GET', url: PAGE_URL }, polygon: [{ latitude: 32.7, longitude: -97.3 }, { latitude: 32.71, longitude: -97.3 }, { latitude: 32.71, longitude: -97.29 }, { latitude: 32.7, longitude: -97.3 }] };
function lookupDir(root, { lines: given, receipt: extra = {} } = {}) {
  const dir = path.join(root, 'registered-seeds'); mkdirSync(dir, { recursive: true });
  const entry = (pid, unnormalized) => {
    const parcel = { parcel_identifier: pid, request_identifier: pid, source_http_request: { method: 'GET', url: PD_URL } };
    const address = { request_identifier: pid, source_http_request: { method: 'GET', url: PD_URL }, unnormalized_address: unnormalized, ...(unnormalized ? { state_code: 'TX', country_code: 'US' } : {}) };
    return { parcel_identifier: pid, request_identifier: pid, property_cid: seedCid(parcel, address), parcel, address };
  };
  const lines = given || [{ ...entry('00001111', '1 TEST ST, TX'), geometry: [PUBLISHED_GEOMETRY] }, entry('00007777', null)];
  const gz = gzipSync(Buffer.from(lines.map((l) => JSON.stringify(l) + '\n').join('')));
  writeFileSync(path.join(dir, 'registered-seeds.ndjson.gz'), gz);
  writeFileSync(path.join(dir, 'receipt.json'), JSON.stringify({ kind: 'registered-seeds', county: 'tarrant-tx', source: { atlas_file: 'counties/TX/tarrant.json', cid: 'bxyz' }, properties: lines.length, with_geometry: 1, ...extra, files: [{ name: 'registered-seeds.ndjson.gz', sha256: sha(gz), bytes: gz.length }] }));
  return { dir, lines };
}

test('split: the registered Seed is written without the request fields, a new account gets a built Seed', async () => {
  const root = fixtureSources();
  const { dir, lines } = lookupDir(root);
  const out = path.join(root, 'out');
  const s = await split({ sources: { cama: path.join(root, 'cama'), 'gis-parcels': path.join(root, 'gis-parcels'), 'registered-seeds': dir }, out, buckets: 2, minLookupInRaw: 0.5 });
  assert.deepEqual([s.seed_registered, s.seed_new, s.registered_not_in_raw, s.lookup_entries, s.lookup_in_raw], [1, 2, 1, 2, 1]);
  // 00001111: published boundary; 00004444: OD_Parcels (no published geometry); 00002222: none
  assert.deepEqual([s.geometry_registered, s.geometry_from_gis, s.geometry_none], [1, 1, 1]);
  // 00001111's registered address ('1 TEST ST, TX') is not the roll's ('1 TEST ST, FORT WORTH, TX 76100')
  assert.equal(readFileSync(path.join(out, 'seed-address-not-current-roll.txt'), 'utf8'), '00001111\n');
  assert.equal(readFileSync(path.join(out, 'registered-not-in-raw.txt'), 'utf8'), '00007777\n');
  const z = path.join(out, '00001111.zip');
  // lexicon #225: the registered Seed loses request_identifier and source_http_request (a new property CID); its
  // request is source_http_request.json
  const bare = ({ request_identifier, source_http_request, ...rest }) => rest;
  assert.equal(execFileSync('unzip', ['-p', z, 'parcel.json']).toString('utf8'), JSON.stringify(bare(lines[0].parcel)));
  assert.equal(execFileSync('unzip', ['-p', z, 'address.json']).toString('utf8'), JSON.stringify(bare(lines[0].address)));
  assert.deepEqual(read(z, 'source_http_request.json'), { method: 'GET', url: PD_URL });
  assert.notEqual(seedCid(read(z, 'parcel.json'), read(z, 'address.json')), lines[0].property_cid);
  const seed = read(z, 'captures.json').seed;
  assert.deepEqual([seed.registered, seed.property_cid, seed.source.cid], [true, lines[0].property_cid, 'bxyz']);
  assert.deepEqual(read(z, 'captures.json').captures.map((c) => c.name), ['cama', 'gis-parcels', 'registered-geometry']);
  assert.deepEqual(read(z, 'captures/registered-geometry.json').geometry, [PUBLISHED_GEOMETRY]);
  assert.deepEqual(read(path.join(out, '00004444.zip'), 'captures.json').captures.map((c) => c.name), ['cama', 'gis-parcels']);
  // not in the lookup: the Seed seedFor() builds
  const n = path.join(out, '00002222.zip');
  assert.equal(read(n, 'address.json').unnormalized_address, '1 TEST ST, TX');
  assert.deepEqual(read(n, 'parcel.json'), { parcel_identifier: '00002222' });
  assert.deepEqual(read(n, 'source_http_request.json'), { method: 'GET', url: PD_URL });
  // its address cites the situs file when the situs comes from it, else no address_request (the parcel's request)
  const ar = read(n, 'captures.json').seed.address_request;
  assert.ok(ar === undefined || ar.url !== PD_URL);
  assert.equal(read(n, 'captures.json').seed.registered, false);
});

test('split: no registered Seeds lookup -> refused (unless --new-seeds); a tampered lookup -> refused', async () => {
  const root = fixtureSources();
  const src = { cama: path.join(root, 'cama'), 'gis-parcels': path.join(root, 'gis-parcels') };
  await assert.rejects(split({ sources: src, out: path.join(root, 'o'), buckets: 2 }), /registered-seeds=<dir> is required/);
  const { dir } = lookupDir(root);
  await assert.rejects(split({ sources: { ...src, 'registered-seeds': dir }, out: path.join(root, 'o'), buckets: 2, newSeeds: true }), /exclude each other/);
  await assert.rejects(split({ sources: src, out: path.join(root, 'o'), buckets: 2, newSeeds: true }), /--new-seeds needs --limit or --parcels/);
  writeFileSync(path.join(dir, 'registered-seeds.ndjson.gz'), gzipSync(Buffer.from('{}\n')));
  await assert.rejects(split({ sources: { ...src, 'registered-seeds': dir }, out: path.join(root, 'o'), buckets: 2 }), /sha256/);
});

test('split: the lookup must be Tarrant\'s, of the expected group, keyed by padded accounts, mostly in the roll', async () => {
  const src = (root, dir) => ({ cama: path.join(root, 'cama'), 'gis-parcels': path.join(root, 'gis-parcels'), 'registered-seeds': dir });
  let root = fixtureSources();
  await assert.rejects(split({ sources: src(root, lookupDir(root, { receipt: { county: 'wake-nc' } }).dir), out: path.join(root, 'o'), buckets: 2 }), /county wake-nc, expected tarrant-tx/);
  root = fixtureSources();
  await assert.rejects(split({ sources: src(root, lookupDir(root, { receipt: { with_geometry: null } }).dir), out: path.join(root, 'o'), buckets: 2 }), /without --geometry/);
  root = fixtureSources();
  const ok = lookupDir(root).dir;
  await assert.rejects(split({ sources: src(root, ok), out: path.join(root, 'o'), buckets: 2, expectGroupCid: 'bother', minLookupInRaw: 0.5 }), /built from group bxyz, expected bother/);
  // 1 of 2 published accounts in PropertyData is under 95%
  await assert.rejects(split({ sources: src(root, ok), out: path.join(root, 'o'), buckets: 2, expectGroupCid: 'bxyz' }), /only 1 of 2 accounts are in PropertyData/);
  root = fixtureSources();
  const { lines } = lookupDir(root);
  await assert.rejects(split({ sources: src(root, lookupDir(root, { lines: [{ ...lines[0], parcel_identifier: '1111' }] }).dir), out: path.join(root, 'o'), buckets: 2 }), /"1111" is not an 8-digit TAD account/);
  root = fixtureSources();
  await assert.rejects(split({ sources: src(root, lookupDir(root, { lines: [{ ...lines[0], parcel_identifier: null }] }).dir), out: path.join(root, 'o'), buckets: 2 }), /null is not an 8-digit TAD account/);
  root = fixtureSources();
  await assert.rejects(split({ sources: src(root, lookupDir(root, { receipt: { properties: 3 } }).dir), out: path.join(root, 'o'), buckets: 2, minLookupInRaw: 0.5 }), /2 lines, the receipt lists 3/);
});

test('split: earlier certified rolls (cama-history) go into captures/cama-history.json by year, verbatim', async () => {
  const root = fixtureSources();
  const URL = 'https://www.tad.org/content/data-download/PropertyData_2020%28Certified%29.ZIP';
  const txt = [PD_HEADER, pdLine({ ...RES, Appraisal_Year: '2020' }), pdLine({ ...RES, Appraisal_Year: '2020', Account_Num: '7777' }), pdLine({ ...RES, Appraisal_Year: '2020', RP: 'P' })].join('\r\n') + '\r\n';
  const z = zipFiles([['PropertyData_2020.txt', txt]]);
  const dl = Buffer.from(JSON.stringify({ request: { method: 'GET', url: URL }, status: 200 }));
  capture(path.join(root, 'cama-history', 'bulk'), 'cama-history', 'h2020', [['PropertyData_2020(Certified).ZIP', z], ['PropertyData_2020(Certified).ZIP.receipt.json', dl]], URL);
  // the 2025 supplemental files are UTF-16LE with a byte-order mark
  const supTxt = 'RP|AppraisalYear|AccountNumber|NumberofStories\r\nR|2025|00001111|2\r\nR|2025|00007777|1\r\n';
  const sz = zipFiles([['PropertyDataSupplemental_R_2025.txt', Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(supTxt, 'utf16le')])]]);
  capture(path.join(root, 'cama-history', 'bulk'), 'cama-history', 's2025', [['PropertyDataSupplemental_R_2025(Certified).ZIP', sz]], URL);
  const out = path.join(root, 'out');
  const s = await split({ sources: { cama: path.join(root, 'cama'), 'gis-parcels': path.join(root, 'gis-parcels'), 'cama-history': path.join(root, 'cama-history') }, out, buckets: 2, limit: 10, newSeeds: true });
  assert.deepEqual(s.history_years, ['2020']);
  assert.equal(s.history_2020_rows_kept, 1);
  const h = read(path.join(out, '00001111.zip'), 'captures/cama-history.json');
  assert.equal(h.records['2020'].header, PD_HEADER);
  assert.equal(h.records['2020'].rows.length, 1);
  assert.equal(h.source['2020'].request.url, URL);
  assert.deepEqual(read(path.join(out, '00001111.zip'), 'captures.json').captures.map((c) => c.name), ['cama', 'gis-parcels', 'cama-history']);
  assert.equal(read(path.join(out, '00002222.zip'), 'captures/cama-history.json').records['2020'].rows.length, 0);
  assert.deepEqual(h.supplemental['PropertyDataSupplemental_R_2025(Certified).ZIP'], { header: 'RP|AppraisalYear|AccountNumber|NumberofStories', rows: ['R|2025|00001111|2'] });
});
