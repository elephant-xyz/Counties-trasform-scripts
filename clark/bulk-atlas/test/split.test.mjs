// node --test clark/bulk-atlas/test/*.test.mjs
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { gzipSync } from 'node:zlib';
import { lexiconRequest, main, readZip, writeZip } from '../split.mjs';

const APN = '13816517156';
const SEED_REQ = { method: 'GET', url: 'https://maps.clarkcountynv.gov/arcgis/rest/services/GISMO/AssessorMapv2/FeatureServer/1/query', multiValueQueryString: { f: ['geojson'] } };
const recipe = { county: 'clark-nv', handler: { base: { step: 'atlas-county-group', source: 'atlas-county-group' }, overlays: [] }, sources: { 'atlas-county-group': { type: 'atlas-county-group', fields: null } } };
const group = { parcel_identifier: APN, records: [{ seed: {}, relationships: {}, entities: {} }] };

function layer(dir, key, rows) {
  mkdirSync(path.join(dir, 'raw'), { recursive: true });
  writeFileSync(path.join(dir, 'raw', '00000.json.gz'), gzipSync(JSON.stringify({ features: rows.map((attributes) => ({ attributes })) })));
  writeFileSync(path.join(dir, 'receipts.ndjson'), `${JSON.stringify({ page: 0, request: { method: 'GET', url: 'https://example.test/MapServer/0/query', params: { where: 'OBJECTID > 0', f: 'json' } }, status: 200 })}\n`);
}

test('lexiconRequest: receipt params become multiValueQueryString', () => {
  assert.deepEqual(lexiconRequest({ method: 'GET', url: 'https://x.test/q', params: { where: 'OBJECTID > 0', resultRecordCount: 1000 } }),
    { method: 'GET', url: 'https://x.test/q', multiValueQueryString: { where: ['OBJECTID > 0'], resultRecordCount: ['1000'] } });
});

test('split: the trial input form with the page captures and the parcel\'s layer rows', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'clark-split-'));
  const d = (n) => { const p = path.join(root, n); mkdirSync(p, { recursive: true }); return p; };
  const split = d('split'); const pages = d('pages'); const out = path.join(root, 'out');
  writeFileSync(path.join(split, `${APN}.zip`), writeZip([
    ['address.json', '{"unnormalized_address":"3125 N BUFFALO DR, LAS VEGAS, NV 89128"}'], ['parcel.json', `{"parcel_identifier":"${APN}"}`],
    ['source_http_request.json', JSON.stringify(SEED_REQ)], ['captures/recipe.json', JSON.stringify(recipe)], ['captures/atlas-county-group.json', JSON.stringify(group)],
    ['captures.json', JSON.stringify({ captures: [{ name: 'recipe', path: 'captures/recipe.json' }, { name: 'atlas-county-group', path: 'captures/atlas-county-group.json' }], seed: { registered: false, property_cid: 'bafy' } })],
  ]));
  writeFileSync(path.join(split, '00000000001.zip'), readFileSync(path.join(split, `${APN}.zip`)));
  mkdirSync(path.join(pages, APN, 'aaa'), { recursive: true }); mkdirSync(path.join(pages, APN, 'bbb'), { recursive: true });
  writeFileSync(path.join(pages, APN, 'aaa', 'capture.zip'), writeZip([['captures/gis.html', '{"old":true}']]));
  writeFileSync(path.join(pages, APN, 'bbb', 'capture.zip'), writeZip([['captures/gis.html', '{"feature":{}}'], ['captures/accela.html', '[]']]));
  layer(d('xapo'), 'parcel', [{ parcel: APN, unitStart: 'UT 2138' }, { parcel: '99999999999', unitStart: '1' }]);
  layer(d('assessor'), 'APN', [{ APN, strunit: 'UT 2138' }]);
  await main(['--source', `split=${split}`, '--source', `pages=${pages}`, '--source', `xapo=${root}/xapo`, '--source', `assessor=${root}/assessor`, '--out', out]);
  const files = Object.fromEntries(readZip(readFileSync(path.join(out, `${APN}.zip`))).map(([n, b]) => [n, b.toString('utf8')]));
  const caps = JSON.parse(files['captures.json']);
  assert.deepEqual(caps.captures.map((c) => c.name), ['gis', 'accela', 'xapo', 'assessor']);
  assert.deepEqual(caps.inline, { recipe, 'atlas-county-group': group });
  assert.deepEqual(caps.seed, { registered: false, property_cid: 'bafy' });
  assert.equal(files['captures/gis.html'], '{"feature":{}}'); // the last capture id
  assert.equal(files['source_http_request.json'], JSON.stringify(SEED_REQ));
  const xapo = JSON.parse(files['captures/xapo.html']);
  assert.deepEqual(xapo, [{ attributes: { parcel: APN, unitStart: 'UT 2138' }, request: { method: 'GET', url: 'https://example.test/MapServer/0/query', multiValueQueryString: { where: ['OBJECTID > 0'], f: ['json'] } } }]);
  assert.equal(JSON.parse(files['captures/assessor.html'])[0].attributes.strunit, 'UT 2138');
  // a parcel with no pages and no rows: the Seed and the inline group only
  const other = Object.fromEntries(readZip(readFileSync(path.join(out, '00000000001.zip'))).map(([n, b]) => [n, b.toString('utf8')]));
  assert.deepEqual(JSON.parse(other['captures.json']).captures, []);
  const summary = JSON.parse(readFileSync(path.join(out, 'split-summary.json'), 'utf8'));
  assert.deepEqual({ zips: summary.zips, pages: summary.pages, with_layer: summary.with_layer }, { zips: 2, pages: 1, with_layer: { xapo: 1, assessor: 1 } });
});
