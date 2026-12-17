#!/usr/bin/env node
// Tarrant County, TX: mine the Tarrant Appraisal District (TAD) public data downloads plus the TAD
// parcel polygon service, with exact source-request provenance.
//
// Sources (see tarrant-tx-sources.yaml for counts, terms and evidence):
//  1. APPRAISAL  https://www.tad.org/content/data-download/PropertyData%28Delimited%29.ZIP
//     TAD "Property Data 2026" standard distribution (pipe-delimited, one row per account and deed
//     instrument; layout: https://www.tad.org/content/forms/PropertyData&PropertyLocationLayouts.pdf).
//     Primary record: real-property accounts (RP = R or C). Rebuilt by TAD daily.
//  2. SITUS      https://www.tad.org/content/data-download/000_Tarrant_All_Taxing_Units.zip
//     TAD "True Prodigy Data Extract 2026" (Legacy 8.0.33 appraisal export, fixed width, revised weekly).
//     Only the situs fields of 2026_APPRAISAL_INFO.TXT are used (situs number/prefix/street/suffix/unit,
//     city and ZIP), because the PropertyData file has the situs as one free-text line and no ZIP.
//  3. GEOMETRY   https://tad.newedgeservices.com/arcgis/rest/services/OD_TAD/OD_Parcels/MapServer/0
//     TAD parcel polygons (ArcGIS item cdc99318001f4ce484d3534d0bd37f9c, owner TADAdmin). TAXPIN joins
//     the appraisal GIS_Link column (layout: "Link for GIS to ESRI Shape file TAXPIN column").
//
// Each bulk file is one GET whose exact URL (percent-encoded, so it matches the lexicon url pattern) is
// built once, passed to fetch(), and recorded with the HTTP status, Last-Modified, ETag, byte count and
// sha256 of the body. Parcel pages: the full OBJECTID list is fetched once (returnIdsOnly), then pages
// of 2,000 consecutive ids are requested as "OBJECTID >= a AND OBJECTID <= b"; each page's exact URL is
// recorded next to its gzipped body. `pack` writes one row per account carrying those recorded URLs;
// it never rebuilds a URL.
//
// Polite: one request at a time, a pause between parcel pages, retries with backoff, Retry-After
// honoured, hard stop on HTML / challenge responses. Generic User-Agent.
//
// Usage:
//   node fetch.mjs download                   bulk files -> source/full/raw/ (+ .receipt.json)
//   node fetch.mjs parcels [--pages 0,100]    parcel polygons -> source/full/parcels/ (all pages by default)
//   node fetch.mjs pack                       -> source/full/rows.ndjson.gz (+ pack.json)
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync, createWriteStream, createReadStream, renameSync } from 'node:fs';
import { gzipSync, gunzipSync, createGzip } from 'node:zlib';
import { createInterface } from 'node:readline';
import { pipeline } from 'node:stream/promises';

const HERE = import.meta.dirname;
const OUT = `${HERE}/source/full`;
export const APPRAISAL_URL = 'https://www.tad.org/content/data-download/PropertyData%28Delimited%29.ZIP';
export const SITUS_URL = 'https://www.tad.org/content/data-download/000_Tarrant_All_Taxing_Units.zip';
export const LAYER = 'https://tad.newedgeservices.com/arcgis/rest/services/OD_TAD/OD_Parcels/MapServer/0';
const PAGE = 2000; // layer maxRecordCount
const PAUSE_MS = Number(process.env.TARRANT_PAUSE_MS ?? 1500);
const UA = 'county-repair-job/1.0 (public parcel data; one request at a time)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha256 = (b) => createHash('sha256').update(b).digest('hex');

class Fatal extends Error {}

async function getJson(url, { tries = 6 } = {}) {
  for (let attempt = 1; ; attempt++) {
    const started = new Date().toISOString();
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(180_000) });
      const body = Buffer.from(await res.arrayBuffer());
      const text = body.toString('utf8');
      const ctype = res.headers.get('content-type') ?? '';
      if (/text\/html/i.test(ctype) || /^\s*</.test(text) || /captcha|Incapsula|cf-chl|Access Denied/i.test(text.slice(0, 2000))) {
        throw new Fatal(`non-JSON (HTML/challenge) response, HTTP ${res.status}; stopping`);
      }
      if (res.status === 429 || res.status >= 500) {
        const ra = Number(res.headers.get('retry-after'));
        throw Object.assign(new Error(`HTTP ${res.status}`), { wait: Number.isFinite(ra) && ra > 0 ? ra * 1000 : null });
      }
      if (!res.ok) throw new Fatal(`HTTP ${res.status}`);
      const json = JSON.parse(text);
      if (json.error) throw new Error(`ArcGIS error ${JSON.stringify(json.error)}`);
      return { status: res.status, ctype, started, finished: new Date().toISOString(), body, json, attempts: attempt };
    } catch (e) {
      if (e instanceof Fatal || attempt >= tries) throw e;
      const wait = e.wait ?? Math.min(180_000, 5_000 * 2 ** (attempt - 1));
      console.error(`  retry ${attempt} in ${Math.round(wait / 1000)}s: ${e.message}`);
      await sleep(wait);
    }
  }
}

// Bulk file: stream to disk, hashing as it goes; record the request and response headers.
async function download(url, file) {
  mkdirSync(`${OUT}/raw`, { recursive: true });
  const started = new Date().toISOString();
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(3_600_000) });
  const ctype = res.headers.get('content-type') ?? '';
  if (!res.ok || /text\/html/i.test(ctype)) throw new Fatal(`${url}: HTTP ${res.status} ${ctype}`);
  const h = createHash('sha256'); let bytes = 0;
  const tmp = `${OUT}/raw/${file}.part`;
  const ws = createWriteStream(tmp);
  for await (const chunk of res.body) { h.update(chunk); bytes += chunk.length; if (!ws.write(chunk)) await new Promise((r) => ws.once('drain', r)); }
  ws.end(); await new Promise((r) => ws.on('finish', r));
  const expect = Number(res.headers.get('content-length'));
  if (Number.isFinite(expect) && expect !== bytes) throw new Error(`${url}: got ${bytes} bytes, content-length ${expect}`);
  renameSync(tmp, `${OUT}/raw/${file}`);
  const receipt = {
    request: { method: 'GET', url }, status: res.status, content_type: ctype, last_modified: res.headers.get('last-modified'),
    etag: res.headers.get('etag'), started_at: started, fetched_at: new Date().toISOString(), bytes, sha256: h.digest('hex'), file,
  };
  writeFileSync(`${OUT}/raw/${file}.receipt.json`, JSON.stringify(receipt, null, 2) + '\n');
  console.log(`${file}: ${(bytes / 1e6).toFixed(1)} MB, last-modified ${receipt.last_modified}`);
  return receipt;
}

export function idsUrl() {
  return `${LAYER}/query?${new URLSearchParams({ where: '1=1', returnIdsOnly: 'true', f: 'json' })}`;
}
// The one place a parcel page URL is built (fixed parameter order).
export function pageUrl(lo, hi) {
  const q = new URLSearchParams({
    where: `OBJECTID >= ${lo} AND OBJECTID <= ${hi}`,
    outFields: 'OBJECTID,TAXPIN,EXEMPTSTATUS,ACRES,CALCULATED_ACREAGE,PARCELTYPE',
    orderByFields: 'OBJECTID ASC',
    returnGeometry: 'true',
    outSR: '4326',
    geometryPrecision: '7',
    f: 'json',
  });
  return `${LAYER}/query?${q}`;
}

async function parcels(pagesWanted) {
  const dir = `${OUT}/parcels`;
  mkdirSync(`${dir}/pages`, { recursive: true });
  let ids;
  if (existsSync(`${dir}/ids.json.gz`)) {
    ids = JSON.parse(gunzipSync(readFileSync(`${dir}/ids.json.gz`))).objectIds;
  } else {
    const url = idsUrl();
    const r = await getJson(url);
    writeFileSync(`${dir}/ids.json.gz`, gzipSync(r.body));
    writeFileSync(`${dir}/ids.receipt.json`, JSON.stringify({ request: { method: 'GET', url }, status: r.status, fetched_at: r.finished, bytes: r.body.length, sha256: sha256(r.body), count: r.json.objectIds.length }, null, 2) + '\n');
    ids = r.json.objectIds;
    await sleep(PAUSE_MS);
  }
  ids = [...ids].sort((a, b) => a - b);
  const windows = [];
  for (let i = 0; i < ids.length; i += PAGE) windows.push([ids[i], ids[Math.min(i + PAGE, ids.length) - 1], Math.min(PAGE, ids.length - i)]);
  const todo = pagesWanted ?? windows.map((_, i) => i);
  let requested = 0, features = 0;
  for (const p of todo) {
    const [lo, hi, expected] = windows[p];
    const stem = `${dir}/pages/page-${String(p).padStart(4, '0')}`;
    if (existsSync(`${stem}.receipt.json`)) {
      if (JSON.parse(readFileSync(`${stem}.receipt.json`, 'utf8')).request.url !== pageUrl(lo, hi)) throw new Error(`${stem} was fetched with a different request; move it aside`);
      continue;
    }
    const url = pageUrl(lo, hi);
    const r = await getJson(url);
    const feats = r.json.features ?? [];
    if (r.json.exceededTransferLimit) throw new Error(`page ${p}: exceededTransferLimit`);
    writeFileSync(`${stem}.json.gz`, gzipSync(r.body));
    writeFileSync(`${stem}.receipt.json`, JSON.stringify({
      request: { method: 'GET', url }, status: r.status, content_type: r.ctype, started_at: r.started, fetched_at: r.finished, attempts: r.attempts,
      bytes: r.body.length, sha256: sha256(r.body), features: feats.length, ids_in_window: expected,
    }, null, 2) + '\n');
    requested++; features += feats.length;
    if (requested % 25 === 0 || pagesWanted) console.log(`page ${p}/${windows.length}: ${feats.length} features (window ${expected})`);
    await sleep(PAUSE_MS);
  }
  const run = { layer: LAYER, ids: ids.length, pages: windows.length, pages_requested_this_run: requested, features_this_run: features, finished_at: new Date().toISOString() };
  writeFileSync(`${dir}/run.json`, JSON.stringify(run, null, 2) + '\n');
  console.log(JSON.stringify(run));
}

// --- pack ----------------------------------------------------------------------------------------
// PropertyData columns are named by the file's header line. Situs fields come from the fixed-width
// Legacy 8.0.33 layout (1-based start, length) of 2026_APPRAISAL_INFO.TXT.
const TP_FIELDS = {
  prop_id: [1, 12], prop_type_cd: [13, 5], sup_num: [23, 12], geo_id: [547, 50], py_owner_id: [597, 12],
  situs_street_prefx: [1040, 10], situs_street: [1050, 50], situs_street_suffix: [1100, 10], situs_city: [1110, 30], situs_zip: [1140, 10],
  situs_num: [4460, 15], situs_unit: [4475, 5],
};
const tpCut = (line, [s, l]) => line.slice(s - 1, s - 1 + l).trim();

function unzipLines(zip, member) {
  const p = spawn('unzip', ['-p', zip, member], { stdio: ['ignore', 'pipe', 'inherit'] });
  return createInterface({ input: p.stdout, crlfDelay: Infinity });
}

async function pack() {
  const ar = JSON.parse(readFileSync(`${OUT}/raw/PropertyData.zip.receipt.json`, 'utf8'));
  const sr = JSON.parse(readFileSync(`${OUT}/raw/TP_All_Taxing_Units.zip.receipt.json`, 'utf8'));
  for (const r of [ar, sr]) if (sha256(readFileSync(`${OUT}/raw/${r.file}`)) !== r.sha256) throw new Error(`${r.file}: sha256 does not match its receipt`);

  // 1. Appraisal rows (R/C), grouped by account (one row per deed instrument; attributes otherwise equal).
  const accounts = new Map(); let header = null; let rows = 0; const rp = {};
  for await (const line of unzipLines(`${OUT}/raw/PropertyData.zip`, 'PropertyData(Delimited).txt')) {
    if (!line) continue;
    const f = line.split('|');
    if (!header) { header = f; continue; }
    rp[f[0]] = (rp[f[0]] ?? 0) + 1;
    if (f[0] !== 'R' && f[0] !== 'C') continue;
    rows++;
    const acct = f[2];
    const g = accounts.get(acct); if (g) g.push(line); else accounts.set(acct, [line]);
  }

  // 2. Situs from the True Prodigy property file, for real-property accounts we hold.
  const member = (await new Promise((res, rej) => {
    const p = spawn('unzip', ['-Z1', `${OUT}/raw/TP_All_Taxing_Units.zip`]); let o = '';
    p.stdout.on('data', (d) => (o += d)); p.on('close', (c) => (c ? rej(new Error('unzip -Z1 failed')) : res(o)));
  })).split('\n').find((n) => /_APPRAISAL_INFO\.TXT$/.test(n));
  const situs = new Map(); let tpRows = 0; let tpConflicts = 0; const tpTypes = {};
  for await (const line of unzipLines(`${OUT}/raw/TP_All_Taxing_Units.zip`, member)) {
    if (!line) continue;
    tpRows++;
    const id = String(Number(tpCut(line, TP_FIELDS.prop_id)));
    if (!accounts.has(id)) continue;
    const rec = Object.fromEntries(Object.entries(TP_FIELDS).map(([k, v]) => [k, tpCut(line, v)]));
    tpTypes[rec.prop_type_cd] = (tpTypes[rec.prop_type_cd] ?? 0) + 1;
    const prev = situs.get(id);
    const key = (r) => ['situs_num', 'situs_street_prefx', 'situs_street', 'situs_street_suffix', 'situs_unit', 'situs_city', 'situs_zip'].map((k) => r[k]).join('|');
    if (!prev) situs.set(id, rec);
    else if (key(prev) !== key(rec)) { tpConflicts++; if (Number(rec.sup_num) > Number(prev.sup_num)) situs.set(id, rec); }
  }

  // 3. Parcel polygons by TAXPIN (rings kept as JSON text to keep the heap small).
  const geo = new Map(); let polys = 0;
  const pdir = `${OUT}/parcels/pages`;
  const receipts = existsSync(pdir) ? readdirSync(pdir).filter((f) => f.endsWith('.receipt.json')).sort() : [];
  for (const f of receipts) {
    const rec = JSON.parse(readFileSync(`${pdir}/${f}`, 'utf8'));
    const body = gunzipSync(readFileSync(`${pdir}/${f.replace('.receipt.json', '.json.gz')}`));
    if (sha256(body) !== rec.sha256) throw new Error(`${f}: body sha256 does not match its receipt`);
    for (const ft of JSON.parse(body.toString('utf8')).features) {
      const pin = String(ft.attributes.TAXPIN ?? '').trim();
      if (!pin) continue;
      const v = { request_url: rec.request.url, http_status: rec.status, response_sha256: rec.sha256, fetched_at: rec.fetched_at, attributes: ft.attributes, rings: JSON.stringify(ft.geometry?.rings ?? []) };
      const g = geo.get(pin); if (g) g.push(v); else geo.set(pin, [v]);
      polys++;
    }
  }

  // 4. One row per account.
  const out = `${OUT}/rows.ndjson.gz`;
  const gz = createGzip(); const ws = createWriteStream(out); gz.pipe(ws);
  let n = 0, withSitus = 0, withGeom = 0, multiRow = 0;
  for (const [acct, lines] of accounts) {
    const recs = lines.map((l) => Object.fromEntries(l.split('|').map((v, i) => [header[i], v])));
    const s = situs.get(acct) ?? null;
    const gl = recs[0].GIS_Link?.trim();
    const geoms = gl ? (geo.get(gl) ?? []).map((g) => ({ ...g, rings: JSON.parse(g.rings) })) : [];
    if (s) withSitus++; if (geoms.length) withGeom++; if (lines.length > 1) multiRow++;
    gz.write(JSON.stringify({
      account: acct,
      appraisal: { request_url: ar.request.url, request_method: 'GET', http_status: ar.status, response_sha256: ar.sha256, last_modified: ar.last_modified, fetched_at: ar.fetched_at, rows: recs },
      situs: s ? { request_url: sr.request.url, request_method: 'GET', http_status: sr.status, response_sha256: sr.sha256, last_modified: sr.last_modified, fetched_at: sr.fetched_at, member, fields: s } : null,
      geometries: geoms,
    }) + '\n');
    n++;
  }
  gz.end(); await new Promise((r) => ws.on('finish', r));
  const summary = {
    out, appraisal_rows_by_rp: rp, real_property_rows: rows, accounts: n, accounts_with_several_rows: multiRow,
    tp_member: member, tp_rows_read: tpRows, accounts_with_situs: withSitus, tp_types_matched: tpTypes, tp_situs_conflicts: tpConflicts,
    parcel_pages: receipts.length, parcel_polygons: polys, distinct_taxpins: geo.size, accounts_with_geometry: withGeom,
  };
  writeFileSync(`${OUT}/pack.json`, JSON.stringify(summary, null, 2) + '\n');
  console.log(JSON.stringify(summary));
}

if (process.argv[1] === import.meta.filename) {
  const a = process.argv.slice(2);
  if (a[0] === 'download') {
    await download(APPRAISAL_URL, 'PropertyData.zip');
    await download(SITUS_URL, 'TP_All_Taxing_Units.zip');
  } else if (a[0] === 'parcels') {
    await parcels(a.includes('--pages') ? a[a.indexOf('--pages') + 1].split(',').map(Number) : null);
  } else if (a[0] === 'pack') {
    await pack();
  } else {
    console.error('usage: node fetch.mjs download | parcels [--pages a,b] | pack'); process.exit(1);
  }
}
