#!/usr/bin/env node
// City of Piney Point Village, TX (Harris County) published inspection results. Source key
// harris-piney-point-village-reports. No login, no robots.txt on cityofpineypoint.com (404); the ArcGIS
// hosts' robots.txt disallow nothing.
//
// Two public parts:
//   live   "Live Inspection Results" (https://www.cityofpineypoint.com/page/city.inspection_results - 2024)
//          embeds a public ArcGIS dashboard whose data is the public feature layer LAYER below (one row per
//          inspection request, with the project permit number and property address). Only the non-personal
//          fields in FIELDS are requested: requester names, phones, emails and comments are never asked for.
//   pages  "Historical Inspection Results 2021-2024": one page per month (June 2021 .. March 2024), each a
//          list of links to one scanned PDF per inspection (file name = trade + street address).
//   docs   those PDFs, byte for byte (scans with no text layer: reading them needs text recognition, which
//          this script does not do).
// Raw responses: <out>/raw/{live,pages,docs}/..., one receipt line per request in <out>/raw/receipts.ndjson.
// Resumable: a file already on disk is not requested again. One request at a time, --delay-ms (default 2500)
// between requests; a 429/403 doubles the gap, the third one stops the run for good (progress.json blocked).
// Usage: node piney-point-harvest.mjs <live|pages|docs|all> [--delay-ms 2500] [--limit N]
import { readFileSync, writeFileSync, existsSync, appendFileSync, mkdirSync, renameSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';

const KEY = 'harris-piney-point-village-reports';
const DATA_DIR = process.env.DATA_DIR ?? path.resolve(import.meta.dirname, '../../../data');
const OUT = `${DATA_DIR}/artifacts/permits/harris/sources/${KEY}`;
const RAW = `${OUT}/raw`;
const SITE = 'https://www.cityofpineypoint.com';
const INDEX = `${SITE}/page/city.inspection_results`;
const LIVE_PAGE = `${SITE}/page/city.inspection_results%20-%202024`;
const LAYER = 'https://services7.arcgis.com/1rl8b6wQnJH0nIKj/arcgis/rest/services/service_ee11dfa2c89b406ab70ffdf82421ef0f/FeatureServer/0';
export const FIELDS = ['objectid', 'globalid', 'CallTime', 'surveyAddress', 'PermitNumber', 'InspectionType', 'InspectionType_Combined',
  'Inspect_Struc', 'Inspect_Elect', 'Inspect_Drain', 'Inspect_FireSprinkler', 'Inspect_Mechanical', 'Inspect_Plumbing', 'InspectionOther',
  'InspectNonRes', 'Inspect_Demolition', 'Inspect_DDFS', 'Inspect_Fence', 'Insepct_FoundationRepair', 'Inspect_Generator', 'Inspect_Irrigation',
  'Inspect_Pool', 'Inspect_Roof', 'Inspect_Tree', 'passfail', 'inspectDate', 'CreationDate', 'longitude', 'latitude'];
const UA = 'permit-research-bot/1.0';
const args = process.argv.slice(2); const phase = args[0] ?? 'all';
const opt = (k, d) => (args.includes(k) ? Number(args[args.indexOf(k) + 1]) : d);
let delay = opt('--delay-ms', 2500); const limit = opt('--limit', Infinity);
const sha = (b) => createHash('sha256').update(b).digest('hex');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const d of ['live', 'pages', 'docs']) mkdirSync(`${RAW}/${d}`, { recursive: true });

export function progress(status, note, extra = {}) {
  if (process.env.NO_PROGRESS) return; // capture-only reruns must not overwrite an uploaded status
  const f = `${OUT}/progress.json`; const prev = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {};
  const p = { source_key: KEY, state: 'TX', ...prev, status, note, ...extra, updated_at: new Date().toISOString().replace(/\.\d+Z$/, 'Z') };
  writeFileSync(f, JSON.stringify(p, null, 2) + '\n');
}
let refusals = 0, requests = 0;
// SKIP_URLS: newline-separated URLs the site refused before; they are not requested again and count as missing.
const SKIP_URLS = new Set((process.env.SKIP_URLS ?? '').split('\n').map((u) => u.trim()).filter(Boolean));
/** GET url into RAW/rel (skipped when present). Returns the body buffer, or null for a 404. */
async function get(url, rel) {
  const file = `${RAW}/${rel}`;
  if (existsSync(file)) return readFileSync(file);
  if (SKIP_URLS.has(url)) { console.log(new Date().toISOString(), 'skipped (refused earlier)', url); return null; }
  if (requests >= limit) return undefined;
  for (let attempt = 0; ; attempt++) {
    await sleep(delay); requests++;
    let status = null, buf = null, err = null, type = null;
    try { const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: '*/*' }, redirect: 'follow' }); status = r.status; type = r.headers.get('content-type'); buf = Buffer.from(await r.arrayBuffer()); } catch (e) { err = String(e.cause ?? e); }
    const rc = { url, method: 'GET', body: null, fetched_at: new Date().toISOString(), http_status: status, content_type: type, bytes: buf?.length ?? 0, sha256: buf ? sha(buf) : null, file: status === 200 ? `raw/${rel}` : null, error: err };
    appendFileSync(`${RAW}/receipts.ndjson`, JSON.stringify(rc) + '\n');
    const text = buf && buf.length < 400000 ? buf.toString('latin1') : '';
    if (status === 429 || status === 403 || /captcha|Just a moment|Access Denied/i.test(text.slice(0, 5000))) {
      refusals++; delay *= 2; console.log(new Date().toISOString(), 'refused', status, url, 'gap now', delay);
      if (refusals >= 3) { progress('blocked', `Stopped after three refusals (HTTP ${status}) - not retried`); console.log('STOP three refusals'); process.exit(3); }
      await sleep(60000); continue;
    }
    if (status === 200) { mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(`${file}.part`, buf); renameSync(`${file}.part`, file); return buf; }
    if (status === 404) return null;
    if (attempt >= 3) { console.log(new Date().toISOString(), 'give up', status ?? err, url); return undefined; }
    await sleep(15000 * (attempt + 1));
  }
}
const enc = (u) => { const abs = new URL(u.replace(/&amp;/g, '&').trim(), INDEX); abs.protocol = 'https:'; return abs.href; };
const slug = (u) => decodeURIComponent(new URL(u).pathname).replace(/^\/+/, '').replace(/[^A-Za-z0-9._ ()&,'-]+/g, '_');
export const monthLinks = (html) => [...new Set([...html.matchAll(/href="([^"]*\/page\/ir\.[^"]+)"/g)].map((m) => enc(m[1])))];
export const docLinks = (html) => [...new Set([...html.matchAll(/href="([^"]+\.pdf)"/gi)].map((m) => m[1]).filter((h) => /\/page\/open\/|\/upload\/page\/0(?!063\/)/.test(h) && !/Inspector Schedule|Landowners|Credit Card/i.test(h)).map(enc))];

async function pages() {
  const idx = await get(INDEX, 'pages/_index.html'); await get(LIVE_PAGE, 'pages/_live.html');
  if (!idx) throw new Error('index page not fetched');
  const months = monthLinks(idx.toString('utf8')); const out = [];
  for (const u of months) { const b = await get(u, `pages/${slug(u).replace(/^page_/, '')}.html`); if (b) out.push([u, b.toString('utf8')]); else console.log('month page missing', u, b); }
  console.log(new Date().toISOString(), 'month pages', out.length, 'of', months.length);
  return out;
}
async function live() {
  const meta = await get(`${LAYER}?f=json`, 'live/layer.json'); if (!meta) throw new Error('layer metadata not fetched');
  let n = 0;
  for (let off = 0, page = 1; ; off += 1000, page++) {
    const u = `${LAYER}/query?where=1%3D1&outFields=${FIELDS.join(',')}&returnGeometry=false&orderByFields=objectid&resultOffset=${off}&resultRecordCount=1000&f=json`;
    const b = await get(u, `live/page-${String(page).padStart(4, '0')}.json`); if (!b) break;
    const j = JSON.parse(b.toString('utf8')); if (j.error) throw new Error(JSON.stringify(j.error));
    n += j.features.length; if (!j.exceededTransferLimit || !j.features.length) break;
  }
  console.log(new Date().toISOString(), 'live inspection rows', n);
  return n;
}
async function docs(monthPages) {
  const all = []; for (const [u, html] of monthPages) for (const d of docLinks(html)) all.push([u, d]);
  const seen = new Set(); const list = all.filter(([, d]) => !seen.has(d) && seen.add(d));
  let have = 0, missing = 0; const t0 = Date.now(); const r0 = requests;
  for (const [, d] of list) {
    const b = await get(d, `docs/${slug(d)}`);
    if (b) have++; else if (b === null) missing++; else if (requests >= limit) break;
    if ((have + missing) % 50 === 0) {
      const rate = (requests - r0) / ((Date.now() - t0) / 3600000 || 1);
      console.log(new Date().toISOString(), 'docs', have, 'of', list.length, 'missing(404)', missing, Math.round(rate), 'req/h');
      progress('in_progress', `Live layer and month pages parsed. Scanned inspection PDFs captured ${have} of ${list.length}`);
    }
  }
  console.log(new Date().toISOString(), 'docs done', have, 'of', list.length, 'missing(404)', missing);
  return { have, total: list.length, missing };
}

if (import.meta.filename === process.argv[1]) {
  writeFileSync(`${DATA_DIR}/logs/harris/${KEY}.pid`, String(process.pid));
  let mp = null, d = null;
  if (phase === 'live' || phase === 'all') await live();
  if (phase !== 'live') mp = await pages();
  if (phase === 'docs' || phase === 'all') d = await docs(mp);
  console.log(new Date().toISOString(), 'DONE phase', phase, 'requests', requests, d ? JSON.stringify(d) : '');
  if (d && d.have + d.missing === d.total) {
    const { spawnSync } = await import('node:child_process');
    spawnSync(process.execPath, [path.join(import.meta.dirname, '../../../transform/permits/piney-point-rows.mjs'), '--final', String(d.have), String(d.total)], { stdio: 'inherit' });
  }
}
