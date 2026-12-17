// node --test bulk/test/*.test.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { gzipSync, inflateRawSync } from 'node:zlib';
import { keyOf, loadType, parseCsvLine, readDbf, split } from '../split.mjs';
import { crc32, zipFiles } from '../zip.mjs';

function unzip(buf) {
  const files = {};
  for (let p = 0; buf.readUInt32LE(p) === 0x04034b50;) {
    const csize = buf.readUInt32LE(p + 18); const nlen = buf.readUInt16LE(p + 26); const xlen = buf.readUInt16LE(p + 28);
    const name = buf.toString('utf8', p + 30, p + 30 + nlen);
    const data = inflateRawSync(buf.subarray(p + 30 + nlen + xlen, p + 30 + nlen + xlen + csize));
    assert.equal(crc32(data), buf.readUInt32LE(p + 14));
    files[name] = data.toString('utf8');
    p += 30 + nlen + xlen + csize;
  }
  return files;
}
const sha = (b) => createHash('sha256').update(b).digest('hex');
function receipt(dir, source, files) {
  writeFileSync(path.join(dir, 'receipt.json'), JSON.stringify({ state: 'fl', county: 'test', source, kind: 'bulk', captureId: 'c1', capturedAt: '2026-11-26T00:00:00.000Z',
    request: { method: 'GET', url: `https://example.test/${source}?language=en` },
    files: files.map((name) => ({ name, sha256: sha(readFileSync(path.join(dir, name))) })) }));
}
function zipSource(dir, member, text) {
  mkdirSync(dir, { recursive: true });
  const name = member.replace(/ /g, '-').replace(/\.txt$/, '.zip');
  writeFileSync(path.join(dir, name), zipFiles([[member, Buffer.from(text, 'latin1')]]));
  receipt(dir, 'bulk', [name]);
}
function pagesSource(dir, pages) {
  mkdirSync(path.join(dir, 'pages'), { recursive: true });
  const manifest = pages.map((features, i) => {
    const file = `pages/oid_${i}.json.gz`;
    writeFileSync(path.join(dir, file), gzipSync(JSON.stringify({ features })));
    return { oid_start: i * 10, file, source_http_request: { method: 'GET', url: 'https://example.test/query', multiValueQueryString: { where: [`page ${i}`] } } };
  });
  writeFileSync(path.join(dir, 'manifest.jsonl'), manifest.map((m) => JSON.stringify(m)).join('\n'));
  receipt(dir, 'fl-statewide-parcels', ['manifest.jsonl', ...manifest.map((m) => m.file)]);
}

const pad = (s, n) => String(s).padEnd(n).slice(0, n);
const sale = (pid, seq) => `00003${pad(pid, 12)}${pad(seq, 5)}${pad('BUYER', 50)}${pad('1', 8)}${pad('2', 8)}11VWDCD${pad('01/02/2003', 25)}${pad('', 25)}100`;
const feature = (pid, oid, co = 26) => ({ attributes: { OBJECTID: oid, CO_NO: co, PARCEL_ID: pid, ASMNT_YR: 2026, DOR_UC: '001', JV: 1, PHY_ADDR1: `${oid} MAIN ST` }, geometry: null });

const COUNTY = {
  county: 'test-fl', anchor: 'state',
  sources: {
    state: { type: 'fl-statewide-parcels', where: { attribute_equals: { CO_NO: 26 } } },
    sales: { type: 'dcpao-sales-fixed' },
    roll26: { type: 'dcpao-roll-pipe' },
  },
  handler: { base: { step: 'fl-statewide-parcels', source: 'state', county_name: 'Duval' }, overlays: [] },
};
function fixture() {
  const dir = mkdtempSync(path.join(tmpdir(), 'bulk-split-'));
  // B1 on two rows in two pages (one polygon each), C2 once, X9 of another county, a polygon with no roll record
  pagesSource(path.join(dir, 'state'), [[feature('B1', 1), feature('X9', 2, 12), feature('', 3, 0)], [feature('C2', 11), feature('B1', 12)]]);
  zipSource(path.join(dir, 'sales'), 'DCPAO REAL ESTATE SALES FIXED FORMAT TEXT FILE 11-02-2026.txt',
    [`00001${pad('A0', 12)}header`, sale('A0', 1), sale('C2', 1), sale('B1', 1), `00002${pad('B1', 12)}legal`, sale('B1', 2), '  11  '].join('\r\n') + '\r\n');
  zipSource(path.join(dir, 'roll26'), 'DCPAO REAL ESTATE PIPE DELIMITED TEXT CERTIFIED AS OF 10-13-26.txt', ['00001|B1|x', '00012|B1|y', '00001|C2|x'].join('\r\n'));
  return { dir, sources: { state: path.join(dir, 'state'), sales: path.join(dir, 'sales'), roll26: path.join(dir, 'roll26') } };
}

test('source types: the parcel ID of a record, or null when it is not a parcel record', () => {
  assert.equal(keyOf(loadType('dcpao-sales-fixed'), sale('B1', 1)), 'B1');
  assert.equal(keyOf(loadType('dcpao-sales-fixed'), '  11  '), null);
  assert.equal(keyOf(loadType('dcpao-roll-pipe'), '00012|B1|y'), 'B1');
  assert.equal(keyOf(loadType('dcpao-roll-pipe'), 'not|a record'), null);
  const sw = loadType('fl-statewide-parcels');
  assert.equal(keyOf(sw, feature(' B1 ', 1)), 'B1');
  assert.equal(keyOf(sw, feature('', 3)), 'OID3');
  assert.equal(keyOf(sw, feature('Z', 4, 0)), null); // no roll record joined (CO_NO 0)
  assert.equal(keyOf(loadType('atlas-county-group'), { parcel_identifier: 'B1' }), 'B1');
});

test('split: one zip per anchor parcel with that parcel\'s records of every source, the Seed from the anchor', async () => {
  const { dir, sources } = fixture();
  const out = path.join(dir, 'out');
  const s = await split({ county: COUNTY, sources, out, buckets: 3 });
  assert.equal(s.stats.parcels_written, 2);
  assert.equal(s.stats.records.state.not_this_county, 1);
  assert.equal(s.stats.records.state.not_a_parcel_record, 1);
  assert.equal(s.stats.parcels_of_other_sources_not_in_anchor, 1); // A0 in the sales file
  const z = unzip(readFileSync(path.join(out, 'B1.zip')));
  assert.deepEqual(Object.keys(z), ['parcel.json', 'address.json', 'source_http_request.json', 'captures.json', 'captures/recipe.json', 'captures/state.json', 'captures/sales.json', 'captures/roll26.json']);
  const state = JSON.parse(z['captures/state.json']);
  assert.deepEqual(state.records.map((r) => [r.attributes.OBJECTID, r.request.multiValueQueryString.where[0]]), [[1, 'page 0'], [12, 'page 1']]);
  assert.equal(JSON.parse(z['parcel.json']).parcel_identifier, 'B1');
  // lexicon #225: the Seed carries neither request field; its request is source_http_request.json
  assert.equal('source_http_request' in JSON.parse(z['parcel.json']) || 'request_identifier' in JSON.parse(z['parcel.json']), false);
  assert.equal('source_http_request' in JSON.parse(z['address.json']) || 'request_identifier' in JSON.parse(z['address.json']), false);
  assert.deepEqual(JSON.parse(z['source_http_request.json']).multiValueQueryString.where, ['page 0']);
  assert.equal(JSON.parse(z['address.json']).unnormalized_address, '1 MAIN ST, FL');
  const sales = JSON.parse(z['captures/sales.json']);
  assert.deepEqual(sales.records, [sale('B1', 1), `00002${pad('B1', 12)}legal`, sale('B1', 2)]);
  assert.equal(sales.source.file_date, '2026-11-02');
  assert.equal(JSON.parse(z['captures/roll26.json']).source.tax_year, 2026);
  assert.deepEqual(JSON.parse(z['captures/roll26.json']).records, ['00001|B1|x', '00012|B1|y']);
  const recipe = JSON.parse(z['captures/recipe.json']);
  assert.equal(recipe.sources.sales.fields.sale.record, '00003');
  assert.equal(recipe.handler.base.county_name, 'Duval');
  // same inputs, same bytes, whatever the bucket count
  await split({ county: COUNTY, sources, out: path.join(dir, 'again'), buckets: 7 });
  assert.ok(readFileSync(path.join(out, 'C2.zip')).equals(readFileSync(path.join(dir, 'again', 'C2.zip'))));
});

test('split: refuses a file that is not the one its receipt names', async () => {
  const { dir, sources } = fixture();
  const r = path.join(sources.sales, 'receipt.json');
  const j = JSON.parse(readFileSync(r, 'utf8')); j.files[0].sha256 = '0'.repeat(64); writeFileSync(r, JSON.stringify(j));
  await assert.rejects(split({ county: COUNTY, sources, out: path.join(dir, 'o') }), /sha256/);
});

test('split: only the parcels asked for, and every source must be given', async () => {
  const { dir, sources } = fixture();
  const s = await split({ county: COUNTY, sources, out: path.join(dir, 'o'), parcels: new Set(['C2', 'Z9']) });
  assert.equal(s.stats.parcels_written, 1);
  assert.deepEqual(s.stats.parcels_requested_not_in_anchor, ['Z9']);
  await assert.rejects(split({ county: COUNTY, sources: { state: sources.state }, out: path.join(dir, 'p') }), /no --source given for sales/);
});

test('split: a county-wide setting asked as "measure" is measured over every anchor parcel and written in the recipe', async () => {
  const { dir, sources } = fixture();
  const county = { ...COUNTY, handler: { ...COUNTY.handler, base: { ...COUNTY.handler.base, owner_name_style: 'measure' } } };
  const s = await split({ county, sources, out: path.join(dir, 'm'), parcels: new Set(['C2']) });
  assert.deepEqual(s.handler.base.owner_name_style, { comma: false, order: 'LAST FIRST' });
  assert.ok(s.handler.base.owner_name_style_evidence);
  const z = unzip(readFileSync(path.join(dir, 'm', 'C2.zip')));
  assert.deepEqual(JSON.parse(z['captures/recipe.json']).handler.base.owner_name_style, { comma: false, order: 'LAST FIRST' });
});

test('readDbf and parseCsvLine parse Hillsborough DBF records and Miami-Dade NAL CSV rows', () => {
  // Minimal 2-record DBF with 2 fields (FOLIO 10 chars, S_AMT 6 chars), second record deleted ('*').
  const hdr = Buffer.alloc(32);
  hdr.writeUInt32LE(2, 4); hdr.writeUInt16LE(32 + 64 + 1, 8); hdr.writeUInt16LE(1 + 10 + 6, 10);
  const fld = (name, len) => { const b = Buffer.alloc(32); b.write(name, 0, 'latin1'); b[11] = 0x43; b[16] = len; return b; };
  const rec1 = Buffer.from(' 0000010000250000', 'latin1');
  const rec2 = Buffer.from('*0000020000999999', 'latin1');
  const buf = Buffer.concat([hdr, fld('FOLIO', 10), fld('S_AMT', 6), Buffer.from([0x0d]), rec1, rec2]);
  assert.deepEqual([...readDbf(buf)], [{ FOLIO: '0000010000', S_AMT: '250000' }]);
  assert.deepEqual(parseCsvLine('23,"01-2345-001","100 OCEAN DR, APT ""5""",MIAMI'), ['23', '01-2345-001', '100 OCEAN DR, APT "5"', 'MIAMI']);
});
