#!/usr/bin/env node
// Mine one ArcGIS feature layer / table of permits with per-row request provenance. Generic form of
// repair/mecklenburg-nc-permits/fetch.mjs (same paging, politeness and output layout).
//
//   node repair/permits/fetch-arcgis.mjs <slug> <layer url> [--name <sub-folder>] [--where "<sql>"]
//        [--delay-ms 2500] [--limit-pages N] [--page 2000] [--geometry] [--rebuild-only]
//
// Paging: by OBJECTID range (oid >= a AND oid < a+page), ordered by the OID field, so no page can be
// truncated and a range is stable if rows are added elsewhere. The OID field and maxRecordCount are
// read from the layer's own metadata. --where restricts every page (and the counts) to a filter.
//
// Politeness: one request at a time, --delay-ms between requests, retries with exponential backoff,
// Retry-After honoured, and a hard stop on an HTML / challenge page or any non-JSON body.
//
// Output under repair/<slug>/source[/<name>]/:
//   layer.json                      the layer metadata as returned (fields, editingInfo, terms text)
//   pages/page-<oidStart>.json.gz   exact response body of each request
//   pages/page-<oidStart>.meta.json { request_url, fetched_at, http_status, bytes, sha256, rows, exceededTransferLimit }
//   rows.ndjson.gz                  one line per feature: { request_url, request_method, fetched_at,
//                                   page_oid_start, row_in_page, attributes[, geometry] }; request_url is
//                                   the very string passed to fetch() for that page
//   fetch.json                      run summary: count, OID range and last edit date before and after
// Re-running resumes: pages already on disk (same request) are not requested again.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, appendFileSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import path from 'node:path';

const a = process.argv.slice(2);
const [SLUG, LAYER] = a;
if (!SLUG || !/^https:\/\//.test(LAYER ?? '')) { console.error('usage: node repair/permits/fetch-arcgis.mjs <slug> <layer url> [--name n] [--where sql] [--delay-ms n] [--limit-pages n] [--page n] [--geometry] [--rebuild-only]'); process.exit(1); }
const sopt = (k, d) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
const NAME = sopt('--name', null);
const WHERE = sopt('--where', null);
const DELAY = Number(sopt('--delay-ms', 2500));
const LIMIT = Number(sopt('--limit-pages', Infinity));
const REBUILD = a.includes('--rebuild-only');
const GEOM = a.includes('--geometry');
if (!process.env.HARRIS_REPAIR_DIR) { console.error('set HARRIS_REPAIR_DIR (the work folder that holds repair/)'); process.exit(1); }
const OUT = path.resolve(process.env.HARRIS_REPAIR_DIR, 'repair', SLUG, 'source', NAME ?? '.');
const PAGES = `${OUT}/pages`;
const UA = 'county-repair-job/1 (permit mining; one request at a time)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Challenge extends Error {}
async function get(url, tries = 6) {
  for (let i = 1; ; i++) {
    let wait = DELAY * 2 ** i;
    try {
      const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/json' }, signal: AbortSignal.timeout(300_000) });
      const body = Buffer.from(await res.arrayBuffer());
      const ct = res.headers.get('content-type') ?? '';
      const head = body.subarray(0, 2048).toString('utf8');
      if (/text\/html/i.test(ct) || /^\s*</.test(head) || /cf-chl|challenge-platform|captcha|Attention Required/i.test(head)) {
        if (res.status === 429 || res.status === 503) { const ra = Number(res.headers.get('retry-after')); if (ra > 0) wait = Math.max(wait, ra * 1000); throw new Error(`HTTP ${res.status} (html)`); }
        throw new Challenge(`HTML/challenge body (HTTP ${res.status}, ${ct}) at ${url}`);
      }
      if (res.status === 200) {
        const j = JSON.parse(body.toString('utf8'));
        if (j.error) { if ([498, 499, 403].includes(j.error.code)) throw new Challenge(`service refuses anonymous access: ${JSON.stringify(j.error)}`); throw new Error(`service error ${JSON.stringify(j.error)}`); }
        return { res, body, json: j };
      }
      if (res.status === 429 || res.status === 503) { const ra = Number(res.headers.get('retry-after')); if (ra > 0) wait = Math.max(wait, ra * 1000); }
      throw new Error(`HTTP ${res.status}`);
    } catch (e) {
      if (e instanceof Challenge) throw e;
      if (i >= tries) throw e;
      console.error(`retry ${i} in ${wait} ms: ${e.message}`);
      await sleep(wait);
    }
  }
}

mkdirSync(PAGES, { recursive: true });
let meta;
if (REBUILD) meta = JSON.parse(readFileSync(`${OUT}/layer.json`, 'utf8'));
else { meta = (await get(`${LAYER}?f=json`)).json; writeFileSync(`${OUT}/layer.json`, JSON.stringify(meta, null, 2) + '\n'); await sleep(DELAY); }
const OID = meta.objectIdField ?? meta.fields?.find((f) => f.type === 'esriFieldTypeOID')?.name;
if (!OID) throw new Error('layer has no OID field');
const PAGE = Math.min(Number(sopt('--page', 2000)), meta.maxRecordCount ?? 1000);
const filter = (w) => (WHERE ? `(${WHERE}) AND ${w}` : w);
const lastEdit = () => meta.editingInfo?.dataLastEditDate ?? meta.editingInfo?.lastEditDate ?? null;

// Every page request is built here, once; the same string is passed to fetch() and recorded.
const pageUrl = (start) => `${LAYER}/query?where=${encodeURIComponent(filter(`${OID}>=${start} AND ${OID}<${start + PAGE}`))}`
  + `&outFields=*&returnGeometry=${GEOM ? 'true&outSR=4326' : 'false'}&orderByFields=${OID}&f=json`;
const countUrl = `${LAYER}/query?where=${encodeURIComponent(WHERE ?? '1=1')}&returnCountOnly=true&f=json`;
const rangeUrl = `${LAYER}/query?where=${encodeURIComponent(WHERE ?? '1=1')}&outStatistics=${encodeURIComponent(JSON.stringify([
  { statisticType: 'min', onStatisticField: OID, outStatisticFieldName: 'mn' },
  { statisticType: 'max', onStatisticField: OID, outStatisticFieldName: 'mx' }]))}&f=json`;
const layerState = async () => {
  const count = (await get(countUrl)).json.count;
  await sleep(DELAY);
  const s = (await get(rangeUrl)).json.features[0].attributes;
  await sleep(DELAY);
  const m = (await get(`${LAYER}?f=json`)).json;
  return { count, oid_min: s.mn ?? s.MN, oid_max: s.mx ?? s.MX, last_edit_date: m.editingInfo?.dataLastEditDate ?? m.editingInfo?.lastEditDate ?? null };
};

const before = REBUILD ? null : await layerState();
if (before) console.error(`layer ${JSON.stringify(before)} oid=${OID} page=${PAGE}`);
const started_at = new Date().toISOString();
let requested = 0;
const plan = [];
if (before && before.count > 0) for (let s = before.oid_min; s <= before.oid_max; s += PAGE) plan.push(s);
for (const [n, start] of plan.entries()) {
  if (n >= LIMIT) break;
  const tag = String(start).padStart(10, '0');
  if (existsSync(`${PAGES}/page-${tag}.meta.json`) && existsSync(`${PAGES}/page-${tag}.json.gz`)) {
    const prev = JSON.parse(readFileSync(`${PAGES}/page-${tag}.meta.json`, 'utf8')).request_url;
    if (prev !== pageUrl(start)) throw new Error(`page ${tag} on disk was fetched with a different request; move it aside first`);
    continue;
  }
  await sleep(DELAY);
  const request_url = pageUrl(start);
  const fetched_at = new Date().toISOString();
  const { res, body, json } = await get(request_url);
  requested++;
  writeFileSync(`${PAGES}/page-${tag}.json.gz`, gzipSync(body));
  writeFileSync(`${PAGES}/page-${tag}.meta.json`, JSON.stringify({
    request_url, request_method: 'GET', fetched_at, http_status: res.status, content_type: res.headers.get('content-type'),
    bytes: body.length, sha256: createHash('sha256').update(body).digest('hex'),
    rows: json.features.length, exceededTransferLimit: json.exceededTransferLimit ?? null,
  }, null, 2) + '\n');
  if ((n + 1) % 10 === 0 || n + 1 === plan.length) console.error(`page ${n + 1}/${plan.length} oid ${start}: ${json.features.length} rows`);
}
const after = REBUILD ? null : await layerState();

const metas = readdirSync(PAGES).filter((f) => f.endsWith('.meta.json')).sort();
writeFileSync(`${OUT}/rows.ndjson.gz`, '');
let rows = 0; const oids = new Set(); let dupOid = 0; let truncated = 0;
for (const m of metas) {
  const pm = JSON.parse(readFileSync(`${PAGES}/${m}`, 'utf8'));
  const body = gunzipSync(readFileSync(`${PAGES}/${m.replace('.meta.json', '.json.gz')}`));
  if (createHash('sha256').update(body).digest('hex') !== pm.sha256) throw new Error(`sha256 mismatch ${m}`);
  if (pm.exceededTransferLimit) truncated++;
  const page_oid_start = Number(m.match(/page-(\d+)/)[1]);
  const lines = [];
  JSON.parse(body.toString('utf8')).features.forEach((f, row_in_page) => {
    const oid = f.attributes[OID];
    if (oids.has(oid)) dupOid++; else oids.add(oid);
    lines.push(JSON.stringify({ request_url: pm.request_url, request_method: 'GET', fetched_at: pm.fetched_at, page_oid_start, row_in_page, attributes: f.attributes, ...(GEOM ? { geometry: f.geometry ?? null } : {}) }));
    rows++;
  });
  if (lines.length) appendFileSync(`${OUT}/rows.ndjson.gz`, gzipSync(lines.join('\n') + '\n'));
}
const prior = REBUILD && existsSync(`${OUT}/fetch.json`) ? JSON.parse(readFileSync(`${OUT}/fetch.json`, 'utf8')) : null;
const summary = {
  layer: LAYER, where: WHERE, oid_field: OID, page_size: PAGE, ...(REBUILD ? { rebuild_only: true, layer_last_seen: prior?.layer_after ?? prior?.layer_last_seen ?? null } : {}),
  started_at, finished_at: new Date().toISOString(), layer_before: before, layer_after: after,
  unchanged_during_fetch: before && after ? JSON.stringify(before) === JSON.stringify(after) : null,
  complete: before ? rows === before.count && requested + (metas.length - requested) >= plan.length && LIMIT === Infinity : null,
  pages: metas.length, pages_requested_this_run: requested, pages_exceeded_transfer_limit: truncated, rows, distinct_objectid: oids.size, duplicate_objectid_rows: dupOid,
  license_info: meta.licenseInfo ?? null, copyright_text: meta.copyrightText ?? null, service_item_id: meta.serviceItemId ?? null,
};
writeFileSync(`${OUT}/fetch.json`, JSON.stringify(summary, null, 2) + '\n');
console.log(JSON.stringify(summary));
