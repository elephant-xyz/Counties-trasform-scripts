import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { split, parseArgs } from '../split.mjs';
import { zipFiles } from '../zip.mjs';
import { POLY_LAYER, ROLL_LAYER, pageUrl, detailUrl, polygonRow, rollRow, detailPage } from './fixtures.mjs';

const sha = (b) => createHash('sha256').update(b).digest('hex');

/** An arcgis-layer collector folder: page files + receipts.ndjson. */
function layerDir(dir, layer, features) {
  mkdirSync(dir, { recursive: true });
  const body = Buffer.from(JSON.stringify({ features }));
  writeFileSync(path.join(dir, 'page-0000000.json'), body);
  writeFileSync(path.join(dir, 'receipts.ndjson'), `${JSON.stringify({ url: pageUrl(layer, 0), status: 200, bytes: body.length, sha256: sha(body), file: 'page-0000000.json', rows: features.length })}\n`);
}

/** Reads the members of a zip written by zip.mjs. */
function unzip(file) {
  const b = readFileSync(file); const out = {};
  for (let p = 0; b.readUInt32LE(p) === 0x04034b50;) {
    const method = b.readUInt16LE(p + 8), cs = b.readUInt32LE(p + 18), nl = b.readUInt16LE(p + 26), xl = b.readUInt16LE(p + 28);
    const name = b.toString('utf8', p + 30, p + 30 + nl); const data = b.subarray(p + 30 + nl + xl, p + 30 + nl + xl + cs);
    out[name] = (method === 8 ? inflateRawSync(data) : data).toString('utf8');
    p += 30 + nl + xl + cs;
  }
  return out;
}

function fixture() {
  const root = mkdtempSync(path.join(tmpdir(), 'clark-split-'));
  layerDir(path.join(root, 'parcels'), POLY_LAYER, [polygonRow('99900000001', 1), polygonRow('99900000002', 2), polygonRow('99900000003', 3)]);
  layerDir(path.join(root, 'roll'), ROLL_LAYER, [rollRow('99900000001', 11), rollRow('99900000001', 12, { primaryParcelFlag: 'N' }), rollRow('99900000004', 13)]);
  const pages = path.join(root, 'pages'); mkdirSync(pages);
  const html = Buffer.from(detailPage());
  writeFileSync(path.join(pages, 'p1.html'), html);
  writeFileSync(path.join(pages, 'manifest.json'), JSON.stringify([{ url: detailUrl('99900000001'), file: 'p1.html', present: true, sha256: sha(html), fetchedAt: '2026-12-11T00:00:00.000Z' }]));
  const anchor = path.join(root, 'anchor'); mkdirSync(anchor);
  const req = { method: 'GET', url: `${POLY_LAYER}/query`, multiValueQueryString: { f: ['geojson'] } };
  writeFileSync(path.join(anchor, '99900000001.zip'), zipFiles([
    ['parcel.json', JSON.stringify({ parcel_identifier: '99900000001', request_identifier: '99900000001', source_http_request: req })],
    ['address.json', JSON.stringify({ unnormalized_address: '1 PUBLISHED ST, LAS VEGAS, NV 89101', request_identifier: '99900000001', source_http_request: { ...req, url: `${ROLL_LAYER}/query` } })],
  ]));
  writeFileSync(path.join(anchor, '99900000009.zip'), zipFiles([['parcel.json', '{"parcel_identifier":"99900000009"}'], ['address.json', '{}']]));
  return { root, sources: { 'assessor-parcels': path.join(root, 'parcels'), 'assessor-roll': path.join(root, 'roll'), 'assessor-parcel-page': pages, 'seed-anchor': anchor } };
}

test('split: one zip per polygon parcel, one capture per row / page, published Seed kept', async () => {
  const { root, sources } = fixture();
  const out = path.join(root, 'out');
  const { stats } = await split({ sources, out, parcels: null, limit: null, shard: null, buckets: 3, tmp: null });
  assert.equal(stats.parcels_written, 3);
  assert.equal(stats.roll_apns_without_polygon, 1);
  assert.equal(stats.seed_anchor_used, 1);
  assert.equal(stats.seed_raw, 2);
  assert.equal(stats.published_not_in_parcel_layer, 1);
  assert.equal(readFileSync(path.join(out, 'published-not-in-parcel-layer.txt'), 'utf8'), '99900000009\n');
  const z = unzip(path.join(out, '99900000001.zip'));
  assert.deepEqual(JSON.parse(z['parcel.json']), { parcel_identifier: '99900000001' });
  assert.equal(JSON.parse(z['address.json']).unnormalized_address, '1 PUBLISHED ST, LAS VEGAS, NV 89101');
  assert.equal(JSON.parse(z['source_http_request.json']).multiValueQueryString.f[0], 'geojson');
  const meta = JSON.parse(z['captures.json']);
  assert.deepEqual(meta.captures.map((c) => c.name), ['assessor-parcels-1', 'assessor-roll-11', 'assessor-roll-12', 'assessor-parcel-page']);
  assert.equal(meta.property.seed.address_request.url, `${ROLL_LAYER}/query`);
  assert.equal(meta.provenance['assessor-parcel-page'].request_url, detailUrl('99900000001'));
  assert.equal(JSON.parse(z['captures/assessor-roll-12.json']).attributes.primaryParcelFlag, 'N');
  assert.equal(z['captures/assessor-parcel-page.html'], detailPage());
  const raw = unzip(path.join(out, '99900000002.zip'));
  assert.equal(JSON.parse(raw['address.json']).unnormalized_address, null);
  assert.equal(JSON.parse(raw['source_http_request.json']).url, `${POLY_LAYER}/query`);
  rmSync(root, { recursive: true, force: true });
});

test('split: allowlist, limit, and a page that does not match its recorded sha256', async () => {
  const { root, sources } = fixture();
  const list = path.join(root, 'list.txt'); writeFileSync(list, '99900000002\n99900000003\n');
  const { stats } = await split({ sources, out: path.join(root, 'o1'), parcels: list, limit: 1, shard: null, buckets: 2, tmp: null });
  assert.equal(stats.parcels_written, 1);
  writeFileSync(path.join(sources['assessor-parcels'], 'page-0000000.json'), '{"features":[]}');
  await assert.rejects(split({ sources, out: path.join(root, 'o2'), parcels: null, limit: null, shard: null, buckets: 2, tmp: null }), /sha256/);
  rmSync(root, { recursive: true, force: true });
});

test('parseArgs: sources required, unknown source refused', () => {
  assert.throws(() => parseArgs(['--out', 'x']), /usage/);
  assert.throws(() => parseArgs(['--source', 'assessor-parcels=a', '--source', 'assessor-roll=b', '--source', 'other=c', '--out', 'x']), /unknown source other/);
  assert.equal(parseArgs(['--source', 'assessor-parcels=a', '--source', 'assessor-roll=b', '--out', 'x', '--buckets', '8', '--tmp', '/t']).buckets, 8);
});
