#!/usr/bin/env node
// Strict copy of fetch-layer.mjs: stops on the first throttle or server error (no retries). Resumable pager for one public ArcGIS layer of the Mecklenburg County GIS server.
// One request at a time, fixed delay, objectid ranges of 2000, raw bodies kept with request URL,
// time, status, bytes and sha256. Stops on a non-JSON body, an error body or a truncated page.
// Usage: node fetch-layer.mjs <service path, e.g. TaxParcelSales/FeatureServer/0> <out-dir> [--max-pages N] [--delay-ms 1500]
import { mkdirSync, existsSync, writeFileSync, appendFileSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
const [svc, out, ...rest] = process.argv.slice(2);
const opt = (k, d) => (rest.includes(k) ? rest[rest.indexOf(k) + 1] : d);
const OID = opt('--oid-field', 'objectid');
const MAXP = Number(opt('--max-pages', 1e9)), DELAY = Number(opt('--delay-ms', 1500)), STEP = 2000;
const BASE = `https://meckgis.mecklenburgcountync.gov/server/rest/services/${svc}`;
const UA = 'Mozilla/5.0 (compatible; public-data-research)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (o) => console.log(JSON.stringify({ t: new Date().toISOString(), ...o }));
async function get(url) {
  for (let a = 1; ; a++) {
    let res, body;
    try { res = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(120000) }); body = Buffer.from(await res.arrayBuffer()); }
    catch (e) { if (a >= 2) throw e; log({ retry: a, url, error: String(e) }); await sleep(15000 * a); continue; }
    if (res.status === 429 || res.status >= 500) { if (a >= 1) throw new Error(`HTTP ${res.status} ${url}`); const ra = Number(res.headers.get('retry-after')) || 30 * a; log({ retry: a, status: res.status, wait_s: ra }); await sleep(ra * 1000); continue; }
    const text = body.toString('utf8');
    if (res.status !== 200 || !text.trimStart().startsWith('{')) throw new Error(`STOP: HTTP ${res.status}, non-JSON body (block or challenge page?) ${url}`);
    const json = JSON.parse(text);
    if (json.error) throw new Error(`STOP: error body ${JSON.stringify(json.error)} ${url}`);
    return { status: res.status, body, json };
  }
}
const stats = async () => {
  const c = (await get(`${BASE}/query?where=1%3D1&returnCountOnly=true&f=json`)).json.count;
  await sleep(DELAY);
  const s = (await get(`${BASE}/query?where=1%3D1&outStatistics=${encodeURIComponent(JSON.stringify([{ statisticType: 'min', onStatisticField: OID, outStatisticFieldName: 'lo' }, { statisticType: 'max', onStatisticField: OID, outStatisticFieldName: 'hi' }]))}&f=json`)).json.features[0].attributes;
  return { count: c, lo: s.lo ?? s.LO, hi: s.hi ?? s.HI };
};
mkdirSync(`${out}/pages`, { recursive: true });
const before = await stats(); log({ layer: svc, before });
writeFileSync(`${out}/before.json`, JSON.stringify({ t: new Date().toISOString(), ...before }));
const done = new Set(existsSync(`${out}/manifest.ndjson`) ? readFileSync(`${out}/manifest.ndjson`, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).page) : []);
let rows = 0, pages = 0;
for (let lo = before.lo, p = 0; lo <= before.hi && pages < MAXP; lo += STEP, p++) {
  const page = String(p).padStart(5, '0');
  if (done.has(page)) continue;
  const where = `${OID} >= ${lo} AND ${OID} < ${lo + STEP}`;
  const url = `${BASE}/query?where=${encodeURIComponent(where)}&outFields=*&returnGeometry=false&orderByFields=${OID}&f=json`;
  await sleep(DELAY);
  const r = await get(url);
  if (r.json.exceededTransferLimit) throw new Error(`STOP: truncated page ${page}`);
  const n = r.json.features.length;
  writeFileSync(`${out}/pages/${page}.json.gz`, gzipSync(r.body));
  appendFileSync(`${out}/manifest.ndjson`, JSON.stringify({ page, url, method: 'GET', time: new Date().toISOString(), status: r.status, bytes: r.body.length, sha256: createHash('sha256').update(r.body).digest('hex'), rows: n, oid_lo: lo, oid_hi: lo + STEP - 1 }) + '\n');
  rows += n; pages++;
  if (pages % 20 === 0) log({ pages, rows, page });
}
const total = readFileSync(`${out}/manifest.ndjson`, 'utf8').split('\n').filter(Boolean).reduce((s, l) => s + JSON.parse(l).rows, 0);
if (pages < MAXP) {
  await sleep(DELAY); const after = await stats();
  writeFileSync(`${out}/after.json`, JSON.stringify({ t: new Date().toISOString(), ...after, captured_rows: total }));
  log({ layer: svc, DONE: true, captured_rows: total, after, unchanged: after.count === before.count && after.hi === before.hi, complete: total === after.count });
} else log({ layer: svc, partial: true, pages, rows });
