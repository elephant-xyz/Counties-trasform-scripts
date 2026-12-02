#!/usr/bin/env node
// Maricopa County Assessor live Parcel_Data_View layer (ParcelValuationYear 2026 values) -> raw pages + parquet.
// (2026-11-30, user: add 2026 values alongside the Secured Master's 2027 roll.)
//
// Layer: https://services.arcgis.com/ykpntM6e3tHvzKRJ/ArcGIS/rest/services/Parcel_Data_View/FeatureServer/0
// (ArcGIS Online org of MaricopaAssessorGIS, public, maxRecordCount 2000, OBJECTID 1..N contiguous).
// One GET per OBJECTID range of PAGE rows, attributes only (no geometry). Each response body is kept
// byte-for-byte (gzipped) with a receipt (url, status, bytes, sha256, fetched_at, layer edit date).
// Resumable: a page with a receipt and body is skipped. Sequential (concurrency 1) with a pause; backs off
// on HTTP errors, ArcGIS error bodies, or when the org's request-unit usage passes half its per-minute max.
// Measured 2026-11-30: ~0.6-0.8 s per 2,000-row page (~0.94 MB), org usage 421 of 28,800 units/min.
//
// --prepare: read every page into source/pdv2026/pdv2026.parquet (one row per APN plus the page request URL).
//
// Usage: node counties/maricopa-az/scripts/county/fetch-pdv2026.mjs [--pages A-B] [--pause-ms 300] [--prepare]
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import path from 'node:path';

const LAYER = 'https://services.arcgis.com/ykpntM6e3tHvzKRJ/ArcGIS/rest/services/Parcel_Data_View/FeatureServer/0';
export const FIELDS = ['OBJECTID', 'APN', 'ParcelValuationYear', 'FullCashValue', 'LimitedPropertyValue', 'AssessmentRatio_Pct',
  'AssessedFullCashValue', 'AssessedLimitedPropertyValue', 'LandFullCashValue', 'ImprovementFullCashValue', 'AssessedLandFullCashValue',
  'AssessedImprovementFullCashValu', 'TaxingDistrictCode', 'ExemptStatus', 'LandLegalClassCode', 'ImprovementLegalClassCode'];
const PAGE = 2000;
const DIR = path.resolve(process.env.DATA_DIR ?? (() => { throw new Error('set DATA_DIR'); })(), 'artifacts/appraisal/maricopa-az/county/source/pdv2026'); // Oracle runtime DATA_DIR
const PAGES = `${DIR}/pages`;
const a = process.argv.slice(2);
const opt = (k, d) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
const PAUSE = Number(opt('--pause-ms', 300));
const log = (m) => console.error(`${new Date().toISOString()} ${m}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The exact GET for OBJECTID range [lo, hi]. */
export const pageUrl = (lo, hi) => `${LAYER}/query?${new URLSearchParams({
  where: `OBJECTID >= ${lo} AND OBJECTID <= ${hi}`, outFields: FIELDS.join(','), returnGeometry: 'false', orderByFields: 'OBJECTID', f: 'json',
})}`;
const name = (n) => `p-${String(n).padStart(5, '0')}`;

async function getJson(url) {
  for (let attempt = 1; ; attempt++) {
    let res, body, err;
    try { res = await fetch(url, { headers: { 'user-agent': 'county-data-client/1.0' } }); body = Buffer.from(await res.arrayBuffer()); }
    catch (e) { err = String(e); }
    if (!err && res.ok) {
      const j = JSON.parse(body.toString('utf8'));
      if (!j.error) return { res, body, j };
      err = `arcgis error ${JSON.stringify(j.error).slice(0, 200)}`;
    } else if (!err) err = `HTTP ${res.status}`;
    if (attempt >= 6) throw new Error(`${url}: ${err}`);
    const wait = Math.min(300e3, 15e3 * 2 ** (attempt - 1));
    log(`retry ${attempt} in ${wait / 1000} s: ${err}`); await sleep(wait);
  }
}

async function fetchAll() {
  mkdirSync(PAGES, { recursive: true });
  const meta = (await getJson(`${LAYER}?f=json`)).j;
  const stats = (await getJson(`${LAYER}/query?${new URLSearchParams({ where: '1=1', outStatistics: JSON.stringify([
    { statisticType: 'min', onStatisticField: 'OBJECTID', outStatisticFieldName: 'mn' }, { statisticType: 'max', onStatisticField: 'OBJECTID', outStatisticFieldName: 'mx' },
    { statisticType: 'count', onStatisticField: 'OBJECTID', outStatisticFieldName: 'n' }]), f: 'json' })}`)).j.features[0].attributes;
  const layerInfo = { layer: LAYER, name: meta.name, maxRecordCount: meta.maxRecordCount, editingInfo: meta.editingInfo, serviceItemId: meta.serviceItemId,
    objectid_min: stats.mn, objectid_max: stats.mx, count: stats.n, checked_at: new Date().toISOString() };
  writeFileSync(`${DIR}/layer.json`, JSON.stringify(layerInfo, null, 1) + '\n');
  const total = Math.ceil((stats.mx - stats.mn + 1) / PAGE);
  const [x, y] = (opt('--pages', `1-${total}`)).split('-').map(Number);
  log(`layer ${stats.n} rows, OBJECTID ${stats.mn}..${stats.mx}, ${total} pages; fetching ${x}-${y}`);
  let done = 0, skipped = 0; const t0 = Date.now();
  for (let n = x; n <= Math.min(y, total); n++) {
    const f = `${PAGES}/${name(n)}`;
    if (existsSync(`${f}.receipt.json`) && existsSync(`${f}.json.gz`)) { skipped++; continue; }
    const lo = stats.mn + (n - 1) * PAGE, hi = lo + PAGE - 1;
    const url = pageUrl(lo, hi);
    const { res, body, j } = await getJson(url);
    if (j.exceededTransferLimit) throw new Error(`page ${n}: exceededTransferLimit (page larger than maxRecordCount)`);
    writeFileSync(`${f}.json.gz`, gzipSync(body));
    writeFileSync(`${f}.receipt.json`, JSON.stringify({ method: 'GET', url, status: res.status, bytes: body.length,
      sha256: createHash('sha256').update(body).digest('hex'), rows: j.features.length, objectid_lo: lo, objectid_hi: hi,
      fetched_at: new Date().toISOString(), layer_data_last_edit: meta.editingInfo?.dataLastEditDate ?? null }) + '\n');
    done++;
    const use = res.headers.get('x-esri-org-request-units-per-min')?.match(/usage=(\d+);max=(\d+)/);
    if (use && Number(use[1]) > Number(use[2]) / 2) { log(`org request units ${use[1]}/${use[2]}: pausing 60 s`); await sleep(60e3); }
    if (done % 50 === 0) log(`page ${n}/${total} (${done} fetched, ${skipped} skipped, ${((Date.now() - t0) / done / 1000).toFixed(2)} s/page)`);
    await sleep(PAUSE);
  }
  log(`done: ${done} fetched, ${skipped} already present`);
}

async function prepare() {
  const { DuckDBInstance } = await import('@duckdb/node-api');
  const files = readdirSync(PAGES).filter((f) => f.endsWith('.receipt.json')).sort();
  const nd = `${DIR}/pdv2026.ndjson`;
  const { openSync, writeSync, closeSync } = await import('node:fs');
  const fd = openSync(nd, 'w');
  let rows = 0;
  for (const rf of files) {
    const r = JSON.parse(readFileSync(`${PAGES}/${rf}`, 'utf8'));
    const body = gunzipSync(readFileSync(`${PAGES}/${rf.replace('.receipt.json', '.json.gz')}`));
    if (createHash('sha256').update(body).digest('hex') !== r.sha256) throw new Error(`${rf}: sha256 mismatch`);
    const lines = JSON.parse(body.toString('utf8')).features.map((ft) => JSON.stringify({ ...ft.attributes, page_url: r.url }));
    writeSync(fd, lines.join('\n') + '\n'); rows += lines.length;
  }
  closeSync(fd);
  const db = await DuckDBInstance.create(':memory:'); const c = await db.connect();
  await c.run(`copy (select * from read_json('${nd}', format='newline_delimited', columns={${FIELDS.map((k) => `${k}: '${k === 'OBJECTID' || k === 'ParcelValuationYear' ? 'BIGINT' : /Value|Ratio|Valu$/.test(k) ? 'DOUBLE' : 'VARCHAR'}'`).join(', ')}, page_url: 'VARCHAR'})) to '${DIR}/pdv2026.parquet' (format parquet)`);
  const s = (await c.runAndReadAll(`select count(*) n, count(distinct APN) apns, count(*) filter (where ParcelValuationYear = 2026) y2026, count(*) filter (where FullCashValue is not null) fcv from '${DIR}/pdv2026.parquet'`)).getRowObjectsJS()[0];
  const { rmSync } = await import('node:fs'); rmSync(nd);
  const summary = { pages: files.length, rows, ...Object.fromEntries(Object.entries(s).map(([k, v]) => [k, Number(v)])), prepared_at: new Date().toISOString() };
  writeFileSync(`${DIR}/prepare.json`, JSON.stringify(summary, null, 1) + '\n');
  console.log(JSON.stringify(summary));
}

if (a.includes('--prepare')) await prepare(); else await fetchAll();
