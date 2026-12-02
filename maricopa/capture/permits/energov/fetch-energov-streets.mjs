#!/usr/bin/env node
// Harvest a Tyler EnerGov Citizen Self Service tenant's permits through its public search API
// (POST <base>/api/energov/search/search, no login) one street-name keyword at a time.
//
// Why keywords: the API serves at most the first 10,000 hits of a query (PageNumber * PageSize <= 10000,
// Elasticsearch result window) and ignores the PermitCriteria filters (type / dates) in the "All" search
// module; the "Permit" module returns 0 rows to anonymous callers. A keyword query (the CSS search box)
// does narrow: each street name from the HCAD roll for the city is searched; a keyword with more than
// 10,000 hits is read from both ends (IssueDate ascending and descending, up to 20,000); a keyword with
// more than 20,000 hits is logged as truncated. Permits are deduplicated by CaseNumber in the transform.
// Permits without a site address, or on a street not in the list, are not reached (they could not be
// joined to an HCAD account by address anyway; MainParcel-only rows are the exception and are reported).
//
// Output <out>/kw/<n>-<keyword>-<sort>-<page>.json.gz (exact response body) and <out>/kw-receipts.ndjson
// (one line per request: keyword, sort, page, request body, its sha256, time, status, bytes, sha256, rows,
// total). Resumable: requests already in kw-receipts.ndjson are not repeated. One connection, --delay-ms.
// Usage: node fetch-energov-streets.mjs <base> <tenantName> <tenantUrl> <out> <streets.txt> [--delay-ms 1500]
//   ENERGOV_UA=none sends Node's default user agent (tylerhost.net answers 403 to a custom one).
import { readFileSync, writeFileSync, existsSync, appendFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
const [base, tenant, tenantUrl, out, streetsFile, ...rest] = process.argv.slice(2);
const delay = rest.includes('--delay-ms') ? Number(rest[rest.indexOf('--delay-ms') + 1]) : 1500;
mkdirSync(`${out}/kw`, { recursive: true });
const template = JSON.parse(readFileSync(new URL('./energov-search-body.json', import.meta.url), 'utf8'));
const url = `${base}/api/energov/search/search`;
const sha = (b) => createHash('sha256').update(b).digest('hex');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SIZE = 5000;
const done = new Set();
if (existsSync(`${out}/kw-refused.ndjson`)) for (const l of readFileSync(`${out}/kw-refused.ndjson`, 'utf8').split('\n')) if (l) { const r = JSON.parse(l); done.add(`${r.keyword}|${r.sort}|${r.page}`); }
if (existsSync(`${out}/kw-receipts.ndjson`)) for (const l of readFileSync(`${out}/kw-receipts.ndjson`, 'utf8').split('\n')) if (l) { const r = JSON.parse(l); done.add(`${r.keyword}|${r.sort}|${r.page}`); }
const headers = { 'Content-Type': 'application/json;charset=UTF-8', tenantId: '1', tenantName: tenant, 'Tyler-TenantUrl': tenantUrl, 'Tyler-Tenant-Culture': 'en-US', ...(process.env.ENERGOV_UA === 'none' ? {} : { 'User-Agent': 'county-repair-job/1 (permit mining; one request at a time)' }) };
async function req(keyword, asc, page, n) {
  const key = `${keyword}|${asc ? 'asc' : 'desc'}|${page}`;
  const file = `${out}/kw/${String(n).padStart(5, '0')}-${keyword.replace(/[^A-Z0-9]+/gi, '_')}-${asc ? 'asc' : 'desc'}-${page}.json.gz`;
  if (done.has(key)) { if (!existsSync(file)) return 0; const j = JSON.parse(require_gunzip(file)); return j.Result.TotalFound; }
  const body = { ...template, Keyword: keyword, PageNumber: page, PageSize: SIZE, SortBy: 'IssueDate', SortAscending: asc };
  const b = JSON.stringify(body);
  let ok = false, text = '', status = null, j = null;
  let refused = 0;
  for (let a = 0; a < 6 && !ok; a++) {
    status = null;
    try { const r = await fetch(url, { method: 'POST', body: b, headers }); status = r.status; text = await r.text(); j = JSON.parse(text); ok = r.ok && j.Success && Array.isArray(j.Result?.EntityResults); }
    catch (e) { status = status ?? String(e); }
    if (!ok) {
      if (status === 403) { console.log('HTTP 403: stopping'); process.exit(2); }
      // HTTP 200 with Success false: the search refuses this keyword (e.g. a stop word); skip it after one retry
      if (status === 200 && ++refused >= 2) { appendFileSync(`${out}/kw-refused.ndjson`, JSON.stringify({ keyword, sort: asc ? 'asc' : 'desc', page, at: new Date().toISOString(), body: text.slice(0, 300) }) + '\n'); done.add(key); await sleep(delay); return 0; }
      await sleep(5000 * 2 ** a);
    }
  }
  if (!ok) { console.log('FAIL', key, status); process.exit(1); }
  writeFileSync(file, gzipSync(text));
  appendFileSync(`${out}/kw-receipts.ndjson`, JSON.stringify({ method: 'POST', url, keyword, sort: asc ? 'asc' : 'desc', page, body, body_sha256: sha(b), fetched_at: new Date().toISOString(), http_status: status, bytes: Buffer.byteLength(text), sha256: sha(text), rows: j.Result.EntityResults.length, total_found: j.Result.TotalFound, file: file.split('/').pop() }) + '\n');
  done.add(key);
  await sleep(delay);
  return j.Result.TotalFound;
}
import { gunzipSync } from 'node:zlib';
function require_gunzip(f) { return gunzipSync(readFileSync(f)).toString('utf8'); }
const streets = readFileSync(streetsFile, 'utf8').split('\n').map((s) => s.trim()).filter(Boolean);
let n = 0; const truncated = [];
for (const kw of streets) {
  n++;
  const total = await req(kw, true, 1, n);
  if (total > SIZE) await req(kw, true, 2, n);
  if (total > 2 * SIZE) { await req(kw, false, 1, n); if (total > 3 * SIZE) await req(kw, false, 2, n); }
  if (total > 4 * SIZE) truncated.push({ keyword: kw, total });
  if (n % 50 === 0) console.log(new Date().toISOString(), 'keyword', n, 'of', streets.length);
}
writeFileSync(`${out}/kw-summary.json`, JSON.stringify({ base, tenant, streets: streets.length, truncated, finished_at: new Date().toISOString() }, null, 1));
console.log('done', streets.length, 'keywords; truncated', truncated.length);
