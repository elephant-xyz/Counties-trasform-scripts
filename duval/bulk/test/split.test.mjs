// node --test duval/bulk/test/*.test.mjs
// Builds tiny synthetic raw inputs laid out like the Oracle prepare captures (receipt.json + the DCPAO zip) in a temp
// dir and runs split() over them. Synthetic values only.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { split, parseArgs, zipEntries, canon } from '../split.mjs';
import { zipFiles } from '../zip.mjs';
import { requestOf, saleRecords, saleField, ROLL, SALES, ANCHOR } from '../handler.js';
import { URLS, r00001, r00002, r00003, r00004, r00005, r00012, s00001, s00003, s00004 } from './fixtures.mjs';

const ROOT = mkdtempSync(path.join(tmpdir(), 'duval-split-test-'));
after(() => rmSync(ROOT, { recursive: true, force: true }));
let dirN = 0;
const fresh = (name) => { const d = path.join(ROOT, `${name}-${++dirN}`); mkdirSync(d, { recursive: true }); return d; };

const NAMES = {
  roll_2026: 'DCPAO-REAL-ESTATE-PIPE-DELIMITED-TEXT-CERTIFIED-AS-OF-10-13-26.zip',
  roll_2025: 'DCPAO-REAL-ESTATE-PIPE-DELIMITED-TEXT-CERTIFIED-AS-OF-10-13-25.zip',
  sales: 'DCPAO-REAL-ESTATE-SALES-FIXED-FORMAT-TEXT-FILE-11-02-2026.zip',
};
const CAPTURE_ID = { roll_2026: 'c26'.padEnd(64, '0'), roll_2025: 'c25'.padEnd(64, '0'), sales: 'c5a'.padEnd(64, '0') };

const A = '9990000010R', X = '9990000015R', B = '9990000020R', C = '9990000030R', Y = '9990000035R', D = '9990000040R';

/** One capture folder: <dir>/<captureId>/{receipt.json, <name>} with the text member zipped. */
function capture(parent, source, key, lines, { sha = null, member = null, pad = 0 } = {}) {
  const dir = path.join(parent, CAPTURE_ID[key]);
  mkdirSync(dir, { recursive: true });
  const text = `${`${' '.repeat(1023)}\n`.repeat(Math.ceil(pad / 1024))}${lines.join('\r\n')}\r\n`;
  const zip = zipFiles([[member ?? NAMES[key].replace(/\.zip$/, '.txt'), Buffer.from(text, 'latin1')]]);
  writeFileSync(path.join(dir, NAMES[key]), zip);
  const real = createHash('sha256').update(zip).digest('hex');
  writeFileSync(path.join(dir, 'receipt.json'), JSON.stringify({
    captureId: CAPTURE_ID[key], state: 'fl', county: 'duval', source, kind: 'bulk', capturedAt: '2026-11-26T00:00:00.000Z',
    request: { method: 'GET', url: URLS[key] }, files: [{ name: NAMES[key], sha256: sha ?? real }],
  }));
  return real;
}

const roll26 = () => [
  r00001(A, { use: '0100', landSqft: '10000' }), r00002(A, 1, 'LOT 1 SAMPLE ACRES'), r00003(A, 1, 'SAMPLETON ALEX QUINN'),
  r00004(A, { number: '1234', name: 'TESTWOOD', type: 'DR', zip: '32210-    ', bldg: '1' }), r00005(A, { heated: '1500' }), r00012(A, { value: '30000' }),
  r00001(B, { use: '0414', section: '07', township: '3S' }), r00004(B, { number: '500', name: 'SAMPLE HARBOR', type: 'BLVD', unit: '204', zip: '32211-    ' }),
  r00001(C, { use: '0000' }), r00004(C, { number: '0', name: 'TESTWOOD', type: 'RD' }),
  r00001(D, { use: '1700' }), r00003(D, 1, 'EXAMPLE HOLDINGS LLC'),
];
const roll25 = () => [r00001(A, { use: '0100' }), r00001(X, { use: '0100' }), r00004(X, { number: '1', name: 'GONE', type: 'ST' }), r00001(B, { use: '0414' })];
const WRAPPED = s00003(A, { seq: '2', grantor: 'SAMPLE BUYER ONE AND SAMPLE BUYER TWO', book: '16000', page: '00200', instrument: 'WD', date: '01/01/2012', price: '200000' });
const CUT = 22 + 'SAMPLE BUYER ONE AND'.length;
const sales = () => [
  s00001(A, 'SAMPLETON ALEX QUINN'),
  s00003(A, { seq: '1', book: '15000', page: '00100', instrument: 'WD', date: '03/15/2010', price: '180000' }),
  WRAPPED.slice(0, CUT), WRAPPED.slice(CUT),
  s00004(A, '1234', 'TESTWOOD', 'DR'),
  s00003(C, { seq: '1', book: '17000', page: '00300', instrument: 'QC', date: '02/02/2015', price: '100' }),
  s00003(Y, { seq: '1', book: '18000', page: '00400', instrument: 'WD', date: '04/04/2018', price: '5000' }),
];

// Optional leading blank lines per file (skipped by split); none by default.
const PAD = { roll_2026: 0, roll_2025: 0, sales: 0 };

/** Lays out the three raw sources (+ an anchor folder) and returns split() options. */
function inputs({ r26 = roll26(), r25 = roll25(), s = sales(), sha = {}, anchor = true, pad = PAD } = {}) {
  const root = fresh('in');
  const rollDir = path.join(root, 'appraiser-roll'), salesDir = path.join(root, 'appraiser-sales');
  capture(rollDir, 'appraiser-roll', 'roll_2026', r26, { sha: sha.roll_2026, pad: pad.roll_2026 });
  capture(rollDir, 'appraiser-roll', 'roll_2025', r25, { sha: sha.roll_2025, pad: pad.roll_2025 });
  capture(salesDir, 'appraiser-sales', 'sales', s, { sha: sha.sales, pad: pad.sales });
  // an unrelated capture folder is ignored
  mkdirSync(path.join(rollDir, 'not-a-capture'), { recursive: true });
  const sources = { [ROLL]: rollDir, [SALES]: salesDir };
  if (anchor) {
    const anchorDir = path.join(root, 'parcels');
    mkdirSync(anchorDir, { recursive: true });
    const statewide = { method: 'GET', url: 'https://gis.example.test/arcgis/rest/services/Sample/FeatureServer/0/query', multiValueQueryString: { f: ['json'], where: ['OBJECTID>=1 AND OBJECTID<2001'] } };
    const seed = (id, pid) => [
      ['parcel.json', JSON.stringify({ parcel_identifier: pid, request_identifier: pid, source_http_request: statewide })],
      ['address.json', JSON.stringify({ request_identifier: pid, source_http_request: statewide, unnormalized_address: '1234 TESTWOOD DR, JACKSONVILLE, FL 32210', county_name: 'Duval', state_code: 'FL', country_code: 'US' })],
    ];
    writeFileSync(path.join(anchorDir, `${A}.zip`), zipFiles(seed(A, A)));
    writeFileSync(path.join(anchorDir, `${B}.zip`), zipFiles(seed(B, '9990000777R'))); // names another parcel: not used
    sources[ANCHOR] = anchorDir;
  }
  return { sources, out: fresh('out'), parcels: null, limit: null, shard: null };
}

/** Reads every member of a zip written by zipFiles. */
function unzip(file) {
  const buf = readFileSync(file);
  return Object.fromEntries(zipEntries(file).map((e) => [e.name, (e.method === 8 ? inflateRawSync(buf.subarray(e.start, e.start + e.csize)) : buf.subarray(e.start, e.start + e.csize)).toString('utf8')]));
}
const zipsIn = (dir) => readdirSync(dir).filter((n) => n.endsWith('.zip')).map((n) => n.slice(0, -4)).sort();
const json = (files, name) => JSON.parse(files[name]);

test('split: one zip per 2026-roll parcel; parcels only in the 2025 roll or only in sales are counted, not written', async () => {
  const o = inputs();
  const { county, stats } = await split(o);
  assert.equal(county, 'duval-fl');
  assert.deepEqual(zipsIn(o.out), [A, B, C, D]);
  assert.equal(stats.parcels_written, 4);
  assert.equal(stats.roll_2026_parcels, 4);
  assert.equal(stats.roll_2025_parcels, 3);
  assert.equal(stats.sales_parcels, 3);
  assert.equal(stats.not_in_roll_2026_not_written, 2);
  assert.deepEqual(stats.not_in_roll_2026_examples, [X, Y]);

  const a = unzip(path.join(o.out, `${A}.zip`));
  assert.deepEqual(Object.keys(a), ['parcel.json', 'address.json', 'source_http_request.json', 'captures.json', `captures/${ROLL}.json`, `captures/${SALES}.json`]);
  const roll = json(a, `captures/${ROLL}.json`);
  assert.equal(roll.parcel_identifier, A);
  assert.deepEqual(roll.roll_2026, roll26().slice(0, 6)); // lines exactly as archived, CR removed
  assert.deepEqual(roll.roll_2025, [r00001(A, { use: '0100' })]);
  const d = unzip(path.join(o.out, `${D}.zip`));
  assert.deepEqual(json(d, `captures/${ROLL}.json`).roll_2025, []);
  assert.deepEqual(json(d, `captures/${SALES}.json`).sales, []);
});

test('split: a continuation line (no record type) stays with its parcel, as archived', async () => {
  const o = inputs();
  await split(o);
  const s = json(unzip(path.join(o.out, `${A}.zip`)), `captures/${SALES}.json`);
  assert.equal(s.parcel_identifier, A);
  assert.equal(s.sales.length, 5);
  assert.equal(s.sales[2], WRAPPED.slice(0, CUT));
  assert.equal(s.sales[3], WRAPPED.slice(CUT));
  const recs = saleRecords(s.sales).filter((l) => l.startsWith('00003'));
  assert.equal(recs[1], WRAPPED);
  assert.equal(saleField(recs[1], 'price').trim(), '200000');
});

test('split: anchor Seed used (without its request fields) for the same parcel, raw Seed otherwise', async () => {
  const o = inputs();
  const { stats } = await split(o);
  assert.equal(stats.seed_anchor_used, 1);
  assert.equal(stats.seed_anchor_other_parcel, 1);
  assert.equal(stats.seed_anchor_missing, 2);
  assert.equal(stats.seed_raw, 3);
  assert.equal(stats.seed_anchor_differs_from_raw, 1);

  const a = unzip(path.join(o.out, `${A}.zip`));
  const anchored = unzip(path.join(o.sources[ANCHOR], `${A}.zip`));
  // lexicon #225: the published Seed's fields but request_identifier and source_http_request; its request is
  // source_http_request.json
  const bare = ({ source_http_request, request_identifier, ...f }) => f;
  assert.deepEqual(json(a, 'parcel.json'), { parcel_identifier: A });
  assert.equal(canon(json(a, 'address.json')), canon(bare(json(anchored, 'address.json'))));
  assert.deepEqual(json(a, 'source_http_request.json'), json(anchored, 'parcel.json').source_http_request);
  const ca = json(a, 'captures.json');
  assert.equal(ca.property.seed_from, 'anchor');
  assert.equal(ca.property.seed.request.url, 'https://gis.example.test/arcgis/rest/services/Sample/FeatureServer/0/query');

  const b = unzip(path.join(o.out, `${B}.zip`));
  const pb = json(b, 'parcel.json'), ab = json(b, 'address.json');
  assert.deepEqual(pb, { parcel_identifier: B });
  assert.deepEqual(json(b, 'source_http_request.json'), requestOf(URLS.roll_2026));
  assert.equal(ab.unnormalized_address, '500 SAMPLE HARBOR BLVD 204, JACKSONVILLE, FL 32211');
  assert.equal(ab.township, '03S');
  assert.equal(ab.section, '7');
  assert.equal(json(b, 'captures.json').property.seed_from, 'raw');

  // without an anchor folder every Seed is raw and there is no anchor provenance
  const o2 = inputs({ anchor: false });
  const s2 = (await split(o2)).stats;
  assert.equal(s2.seed_raw, 4);
  assert.equal(s2.seed_anchor_missing, 0);
  assert.ok(!(ANCHOR in json(unzip(path.join(o2.out, `${A}.zip`)), 'captures.json').provenance));
});

test('split: captures.json lists the captures and the provenance of each raw file', async () => {
  const o = inputs();
  await split(o);
  const c = json(unzip(path.join(o.out, `${C}.zip`)), 'captures.json');
  assert.deepEqual(c.captures, [{ name: ROLL, path: `captures/${ROLL}.json` }, { name: SALES, path: `captures/${SALES}.json` }]);
  assert.deepEqual(c.property, { key: C, seed_from: 'raw', homes_at_street_address: 1, seed: { parcel_identifier: C, request: requestOf(URLS.roll_2026) } });
  for (const [src, key] of [[ROLL, 'roll_2026'], [ROLL, 'roll_2025'], [SALES, 'sales']]) {
    const p = c.provenance[src][key];
    const file = path.join(o.sources[src], CAPTURE_ID[key], NAMES[key]);
    assert.equal(p.file, NAMES[key]);
    assert.equal(p.prepare_key, `prepare/fl/duval/${src}/bulk/${CAPTURE_ID[key]}/${NAMES[key]}`);
    assert.equal(p.sha256, createHash('sha256').update(readFileSync(file)).digest('hex'));
    assert.equal(p.request_url, URLS[key]);
    assert.equal(p.captured_at, '2026-11-26T00:00:00.000Z');
  }
  assert.ok(c.provenance[ANCHOR].note);
});

test('split: sha256 mismatch throws', async () => {
  await assert.rejects(split(inputs({ sha: { sales: '0'.repeat(64) } })), /sha256 .* is not the receipt's 0{64}/);
  await assert.rejects(split(inputs({ sha: { roll_2025: 'f'.repeat(64) } })), /is not the receipt's/);
});

test('split: an unsorted file throws', async () => {
  const r = roll26();
  const unsorted = [...r.slice(6, 8), ...r.slice(0, 6), ...r.slice(8)]; // B before A
  await assert.rejects(split(inputs({ r26: unsorted })), /parcel 9990000010R after 9990000020R; the file is not sorted by parcel/);
  const s = sales();
  await assert.rejects(split(inputs({ s: [s[5], ...s.slice(0, 5), s[6]] })), /not sorted by parcel/);
  await assert.rejects(split(inputs({ s: ['CONTINUATION FIRST', ...sales()] })), /continuation line before any record/);
});

test('split: --parcels allowlist, --limit, --shard', async () => {
  const o1 = inputs();
  const allow = path.join(ROOT, `allow-${++dirN}.txt`);
  writeFileSync(allow, `${D}\r\n${B}\n\n${X}\n`);
  const s1 = (await split({ ...o1, parcels: allow })).stats;
  assert.deepEqual(zipsIn(o1.out), [B, D]);
  assert.deepEqual(s1.parcels_requested_not_written, [X]);

  const o2 = inputs();
  const s2 = (await split({ ...o2, limit: 2 })).stats;
  assert.deepEqual(zipsIn(o2.out), [A, B]);
  assert.equal(s2.parcels_written, 2);

  const o3 = inputs();
  await split({ ...o3, shard: [1, 2] });
  assert.deepEqual(zipsIn(o3.out), [B, D]);

  const o4 = inputs();
  await split({ ...o4, shard: [0, 2], limit: 1 });
  assert.deepEqual(zipsIn(o4.out), [A]);

  const o5 = inputs();
  await split({ ...o5, parcels: allow, limit: 1 });
  assert.deepEqual(zipsIn(o5.out), [B]);
});

test('split: same inputs give identical zip bytes', async () => {
  const o = inputs();
  await split(o);
  const o2 = { ...o, out: fresh('out') };
  await split(o2);
  assert.deepEqual(zipsIn(o.out), zipsIn(o2.out));
  for (const id of zipsIn(o.out)) assert.ok(readFileSync(path.join(o.out, `${id}.zip`)).equals(readFileSync(path.join(o2.out, `${id}.zip`))), id);
});

test('parseArgs: sources, options and errors', () => {
  const a = parseArgs(['--source', `${ROLL}=/r`, '--source', `${SALES}=/s`, '--source', `${ANCHOR}=/a=b`, '--out', '/o', '--limit', '3', '--shard', '1/4', '--buckets', '64', '--tmp', '/t']);
  assert.deepEqual(a, { sources: { [ROLL]: '/r', [SALES]: '/s', [ANCHOR]: '/a=b' }, out: '/o', parcels: null, limit: 3, shard: [1, 4] });
  assert.throws(() => parseArgs(['--source', `${ROLL}=/r`, '--out', '/o']), /usage/);
  assert.throws(() => parseArgs(['--source', `${ROLL}=/r`, '--source', `${SALES}=/s`, '--source', 'other=/x', '--out', '/o']), /unknown source other/);
  assert.throws(() => parseArgs(['--source', `${ROLL}=/r`, '--source', `${SALES}=/s`, '--out', '/o', '--shard', '2/2']), /--shard/);
  assert.throws(() => parseArgs(['--source', `${ROLL}=/r`, '--source', `${SALES}=/s`, '--out', '/o', '--limit', '0']), /--limit/);
  assert.throws(() => parseArgs(['--nope']), /unknown option/);
});

// BUG (split.mjs): zipLines() creates all three readline interfaces up front (the streams start flowing at once), but
// each async line iterator is only attached when groups() first runs, i.e. when that Cursor's next() is first
// awaited, one cursor after the other. readline drops 'line' events emitted while no iterator is attached, and if
// 'close' is also missed the iterator never ends. Here the 2026 roll's first record is a long line (8 MB of trailing
// blanks), so the small 2025 roll and sales file are fully read before their iterators exist: their parcels vanish
// (roll_2025_parcels 0, sales 0) or split() hangs. On the real files the first chunk (~64 KiB) of the 2025 roll and
// sales file can be lost the same way, nondeterministically. Fix: attach the iterators at once (e.g. call
// lines[Symbol.asyncIterator]() inside zipLines, or create each interface lazily inside groups()).
test('split: the 2025 roll and sales lines are not lost when the 2026 roll is slow to its first line', { timeout: 20000 }, async () => {
  const r = roll26();
  r[0] = `${r[0]}${' '.repeat(8 << 20)}`;
  const o = inputs({ r26: r, pad: { roll_2026: 0, roll_2025: 0, sales: 0 } });
  const { stats } = await split(o);
  assert.equal(stats.roll_2025_parcels, 3);
  assert.equal(stats.sales_parcels, 3);
  assert.equal(json(unzip(path.join(o.out, `${A}.zip`)), `captures/${SALES}.json`).sales.length, 5);
});

test('split: registered-geometry is merged by parcel and copied verbatim; parcels without one get no capture', async () => {
  const { gzipSync } = await import('node:zlib');
  const { GEOMETRY, buildGroup } = await import('../handler.js');
  const o = inputs();
  const req = { method: 'GET', url: 'https://gis.example.test/arcgis/rest/services/Sample/FeatureServer/0/query', multiValueQueryString: { where: ['OBJECTID>=1 AND OBJECTID<2001'] } };
  const geo = (pid, n) => ({ cid: `bagcid${pid}${n}`, entity: { polygon: [{ latitude: 30.1, longitude: -81.1 }, { latitude: 30.2, longitude: -81.1 }, { latitude: 30.2, longitude: -81.2 }, { latitude: 30.1, longitude: -81.1 }], request_identifier: pid, source_http_request: req } });
  // A has two boundaries, C one; X (not on the 2026 roll) one; B and D none
  const lines = [[A, [geo(A, 1), geo(A, 2)]], [C, [geo(C, 1)]], [X, [geo(X, 1)]]].sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([pid, g]) => JSON.stringify({ parcel_identifier: pid, geometries: g })).join('\n') + '\n';
  const gz = gzipSync(Buffer.from(lines));
  const sha = createHash('sha256').update(gz).digest('hex');
  const dir = path.join(path.dirname(o.sources[ROLL]), 'registered-geometry', sha);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'duval-registered-geometry.ndjson.gz'), gz);
  writeFileSync(path.join(dir, 'receipt.json'), JSON.stringify({ state: 'fl', county: 'duval', source: 'registered-geometry', kind: 'bulk', captureId: sha, capturedAt: '2026-12-08T00:00:00.000Z', request: { method: 'GET', url: 'https://ipfs.example.test/ipfs/bafygeometrypart' }, files: [{ name: 'duval-registered-geometry.ndjson.gz', sha256: sha }] }));
  o.sources[GEOMETRY] = path.dirname(dir);
  const { stats } = await split(o);
  assert.equal(stats.parcels_with_registered_geometry, 2);
  assert.equal(stats.parcels_without_registered_geometry, 2);
  const fa = unzip(path.join(o.out, `${A}.zip`));
  assert.deepEqual(json(fa, `captures/${GEOMETRY}.json`), { parcel_identifier: A, geometries: [geo(A, 1), geo(A, 2)] });
  const meta = json(fa, 'captures.json');
  assert.ok(meta.captures.some((c) => c.name === GEOMETRY));
  assert.equal(meta.provenance[GEOMETRY].geometry.sha256, sha);
  assert.ok(!(`captures/${GEOMETRY}.json` in unzip(path.join(o.out, `${B}.zip`))));
  // the handler writes each published boundary unchanged but for the request fields (lexicon #225: request_identifier
  // dropped, source_http_request a link), linked from the Seed parcel
  const g = buildGroup(meta.property, json(fa, `captures/${ROLL}.json`), json(fa, `captures/${SALES}.json`), { roll_2026: URLS.roll_2026 }, {}, json(fa, `captures/${GEOMETRY}.json`));
  const geoms = g.entities.filter((e) => e.name.startsWith('geometry_'));
  const { polygon } = geo(A, 1).entity;
  assert.deepEqual(geoms.map((e) => e.obj), [{ polygon }, { polygon }]);
  const linked = g.relationships.filter((r) => r.type === 'geometry_has_source_http_request');
  assert.deepEqual(linked.map((r) => r.from), ['geometry_1', 'geometry_2']);
  for (const r of linked) assert.deepEqual(g.entities.find((e) => e.name === r.to).obj, req);
  assert.deepEqual(g.relationships.filter((r) => r.type === 'parcel_has_geometry').map((r) => [r.from, r.to]), [['parcel', 'geometry_1'], ['parcel', 'geometry_2']]);
});
