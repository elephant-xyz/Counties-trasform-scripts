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
import { buildEmbedded } from '../../../_shared/address-repair/sync.mjs';
import { PD_HEADER, pdLine, tpLine, square, PAGE_URL } from './fixtures.mjs';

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

function fixtureSources() {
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
  const tpZip = zipFiles([['2026-11-30_2026_APPRAISAL_ENTITY.TXT', 'x'], ['2026-11-30_2026_APPRAISAL_INFO.TXT', tp]]);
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
  const s = await split({ sources: { cama: path.join(root, 'cama'), 'gis-parcels': path.join(root, 'gis-parcels') }, out, buckets: 3 });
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
  await split({ sources: { cama: path.join(root, 'cama'), 'gis-parcels': path.join(root, 'gis-parcels') }, out: out2, buckets: 1 });
  assert.ok(readFileSync(z).equals(readFileSync(path.join(out2, '00001111.zip'))));
});

test('split: --parcels and --limit', async () => {
  const root = fixtureSources();
  const src = { cama: path.join(root, 'cama'), 'gis-parcels': path.join(root, 'gis-parcels') };
  writeFileSync(path.join(root, 'list.txt'), '2222\n00005555\n');
  const a = await split({ sources: src, out: path.join(root, 'a'), buckets: 2, parcels: path.join(root, 'list.txt') });
  assert.equal(a.zips, 1);
  assert.deepEqual(a.missing_from_allowlist, ['00005555']);
  const b = await split({ sources: src, out: path.join(root, 'b'), buckets: 2, limit: 1 });
  assert.equal(b.zips, 1);
  assert.ok(readdirSync(path.join(root, 'b')).includes('00001111.zip'));
});

test('split: a file that does not match its receipt is refused', async () => {
  const root = fixtureSources();
  writeFileSync(path.join(root, 'cama', 'bulk', 'aaa', 'PropertyData.zip'), 'tampered');
  await assert.rejects(split({ sources: { cama: path.join(root, 'cama'), 'gis-parcels': path.join(root, 'gis-parcels') }, out: path.join(root, 'o'), buckets: 2 }), /sha256/);
});
