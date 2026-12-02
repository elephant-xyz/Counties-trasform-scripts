#!/usr/bin/env node
// Mine one Socrata dataset of permits with per-row request provenance.
//   node repair/permits/fetch-socrata.mjs <slug> <https://host/resource/xxxx-xxxx.json> [--name n]
//        [--where "<soql>"] [--page 20000] [--delay-ms 3000] [--limit-pages N]
// Paging: $order=:id with $limit/$offset (the row order of :id is fixed while the dataset is not
// republished; rowsUpdatedAt and the count are recorded before and after and must be equal).
// $select=:*, * so each row carries its Socrata system fields (:id, :updated_at). One request at a time; hard stop on an
// HTML / challenge page; retries with backoff on 429/5xx.
// Output under repair/<slug>/source[/<name>]/: view.json (dataset metadata incl. licence),
// pages/page-<offset>.json.gz + .meta.json, rows.ndjson.gz ({ request_url, fetched_at, page_offset,
// row_in_page, attributes }), fetch.json. Re-running resumes.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, appendFileSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import path from 'node:path';

const a = process.argv.slice(2);
const [SLUG, RESOURCE] = a;
const m = (RESOURCE ?? '').match(/^(https:\/\/[^/]+)\/resource\/([a-z0-9]{4}-[a-z0-9]{4})\.json$/);
if (!SLUG || !m) { console.error('usage: node repair/permits/fetch-socrata.mjs <slug> <https://host/resource/xxxx-xxxx.json> [--name n] [--where soql] [--page n] [--delay-ms n] [--limit-pages n]'); process.exit(1); }
const [, HOST, ID] = m;
const sopt = (k, d) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
const NAME = sopt('--name', null), WHERE = sopt('--where', null);
const PAGE = Number(sopt('--page', 20000)), DELAY = Number(sopt('--delay-ms', 3000)), LIMIT = Number(sopt('--limit-pages', Infinity));
const OUT = path.resolve(process.env.COUNTY_REPAIR_JOB_DIR, 'repair', SLUG, 'source', NAME ?? '.');
const PAGES = `${OUT}/pages`;
const UA = 'county-repair-job/1 (permit mining; one request at a time)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class Challenge extends Error {}
async function get(url, tries = 6) {
  for (let i = 1; ; i++) {
    let wait = DELAY * 2 ** i;
    try {
      const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/json' }, signal: AbortSignal.timeout(600_000) });
      const body = Buffer.from(await res.arrayBuffer());
      const ct = res.headers.get('content-type') ?? '';
      if (/text\/html/i.test(ct) || /^\s*<(!doctype|html)/i.test(body.subarray(0, 512).toString('utf8'))) {
        if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status} (html)`);
        throw new Challenge(`HTML/challenge body (HTTP ${res.status}) at ${url}`);
      }
      if (res.status === 200) return { res, body, json: JSON.parse(body.toString('utf8')) };
      if (res.status === 429 || res.status >= 500) { const ra = Number(res.headers.get('retry-after')); if (ra > 0) wait = Math.max(wait, ra * 1000); throw new Error(`HTTP ${res.status}`); }
      throw new Challenge(`HTTP ${res.status} at ${url}: ${body.subarray(0, 300).toString('utf8')}`);
    } catch (e) {
      if (e instanceof Challenge || i >= tries) throw e;
      console.error(`retry ${i} in ${wait} ms: ${e.message}`); await sleep(wait);
    }
  }
}
const q = (params) => `${HOST}/resource/${ID}.json?${Object.entries(params).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&')}`;
const state = async () => {
  const count = Number((await get(q({ $select: 'count(*) as n', ...(WHERE ? { $where: WHERE } : {}) }))).json[0].n);
  await sleep(DELAY);
  const v = (await get(`${HOST}/api/views/${ID}.json`)).json;
  return { count, rows_updated_at: v.rowsUpdatedAt ?? null, view_last_modified: v.viewLastModified ?? null, view: v };
};
mkdirSync(PAGES, { recursive: true });
const before = await state();
writeFileSync(`${OUT}/view.json`, JSON.stringify(before.view, null, 2) + '\n');
console.error(`dataset ${ID}: ${before.count} rows, rowsUpdatedAt ${before.rows_updated_at}`);
const started_at = new Date().toISOString(); let requested = 0;
const pageUrl = (offset) => q({ $select: ':*, *', $order: ':id', $limit: PAGE, $offset: offset, ...(WHERE ? { $where: WHERE } : {}) });
const plan = []; for (let o = 0; o < before.count; o += PAGE) plan.push(o);
for (const [n, offset] of plan.entries()) {
  if (n >= LIMIT) break;
  const tag = String(offset).padStart(10, '0');
  if (existsSync(`${PAGES}/page-${tag}.meta.json`) && existsSync(`${PAGES}/page-${tag}.json.gz`)) {
    const prev = JSON.parse(readFileSync(`${PAGES}/page-${tag}.meta.json`, 'utf8'));
    if (prev.request_url !== pageUrl(offset)) throw new Error(`page ${tag} on disk was fetched with a different request`);
    if (prev.rows_updated_at !== before.rows_updated_at) throw new Error(`page ${tag} on disk is from another publication of the dataset (rowsUpdatedAt ${prev.rows_updated_at}); move the pages aside and fetch again`);
    continue;
  }
  await sleep(DELAY);
  const request_url = pageUrl(offset); const fetched_at = new Date().toISOString();
  const { res, body, json } = await get(request_url); requested++;
  writeFileSync(`${PAGES}/page-${tag}.json.gz`, gzipSync(body));
  writeFileSync(`${PAGES}/page-${tag}.meta.json`, JSON.stringify({ request_url, request_method: 'GET', fetched_at, http_status: res.status, bytes: body.length, sha256: createHash('sha256').update(body).digest('hex'), rows: json.length, rows_updated_at: before.rows_updated_at }, null, 2) + '\n');
  console.error(`page ${n + 1}/${plan.length} offset ${offset}: ${json.length} rows`);
}
await sleep(DELAY);
const after = await state();
const metas = readdirSync(PAGES).filter((f) => f.endsWith('.meta.json')).sort();
writeFileSync(`${OUT}/rows.ndjson.gz`, ''); let rows = 0; const ids = new Set(); let dup = 0;
for (const f of metas) {
  const pm = JSON.parse(readFileSync(`${PAGES}/${f}`, 'utf8'));
  const body = gunzipSync(readFileSync(`${PAGES}/${f.replace('.meta.json', '.json.gz')}`));
  if (createHash('sha256').update(body).digest('hex') !== pm.sha256) throw new Error(`sha256 mismatch ${f}`);
  const page_offset = Number(f.match(/page-(\d+)/)[1]); const lines = [];
  JSON.parse(body.toString('utf8')).forEach((r, row_in_page) => { if (ids.has(r[':id'])) dup++; else ids.add(r[':id']); lines.push(JSON.stringify({ request_url: pm.request_url, request_method: 'GET', fetched_at: pm.fetched_at, page_offset, row_in_page, attributes: r })); rows++; });
  if (lines.length) appendFileSync(`${OUT}/rows.ndjson.gz`, gzipSync(lines.join('\n') + '\n'));
}
const strip = ({ view, ...s }) => s;
const summary = { resource: RESOURCE, where: WHERE, page_size: PAGE, started_at, finished_at: new Date().toISOString(), dataset_before: strip(before), dataset_after: strip(after),
  unchanged_during_fetch: before.count === after.count && before.rows_updated_at === after.rows_updated_at, complete: rows === before.count && LIMIT === Infinity,
  pages: metas.length, pages_requested_this_run: requested, rows, distinct_row_ids: ids.size, duplicate_row_ids: dup,
  license: before.view.license?.name ?? before.view.licenseId ?? null, attribution: before.view.attribution ?? null };
writeFileSync(`${OUT}/fetch.json`, JSON.stringify(summary, null, 2) + '\n');
console.log(JSON.stringify(summary));
