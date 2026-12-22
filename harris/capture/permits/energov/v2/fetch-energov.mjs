#!/usr/bin/env node
// Harvest every permit from a Tyler EnerGov Citizen Self Service tenant through its public search API
// (POST <base>/api/energov/search/search, the call the CSS "Search" page makes; no login).
// Body: scripts/energov-search-body.json (SearchModule 1, FilterModule 2 = permits), sorted by IssueDate
// ascending, PageSize N. Each page is written raw to <out>/page-NNNNN.json; <out>/receipts.ndjson holds
// one line per request (url, body sha256, time, http status, bytes, response sha256, rows).
// Resumable: pages already on disk are skipped. One connection, --delay-ms between requests.
// Copied from repair/gwinnett-ga-permits-v2/scripts/fetch-energov.mjs; tenantName and Tyler-TenantUrl are separate args.
// ENERGOV_UA=none sends Node's own default user agent (tylerhost.net answers 403 to the custom one).
// Usage: node fetch-energov.mjs <base-url> <tenant-name> <out-dir> --tenant-url <url-name> [--page-size 100] [--delay-ms 1500]
import { readFileSync, writeFileSync, existsSync, appendFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
const [base, tenant, out, ...rest] = process.argv.slice(2);
const tenantUrl = rest.includes('--tenant-url') ? rest[rest.indexOf('--tenant-url') + 1] : tenant;
mkdirSync(out, { recursive: true });
const opt = (k, d) => (rest.includes(k) ? Number(rest[rest.indexOf(k) + 1]) : d);
const size = opt('--page-size', 100), delay = opt('--delay-ms', 1500);
const body = JSON.parse(readFileSync(new URL('../energov-search-body.json', import.meta.url), 'utf8'));
const url = `${base}/api/energov/search/search`;
const sha = (b) => createHash('sha256').update(b).digest('hex');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let total = Infinity;
for (let page = 1; (page - 1) * size < total; page++) {
  const f = `${out}/page-${String(page).padStart(5, '0')}.json`;
  if (existsSync(f)) { const j = JSON.parse(readFileSync(f, 'utf8')); total = j.Result.TotalFound ?? j.Result.PermitsFound; continue; }
  const b = JSON.stringify({ ...body, PageNumber: page, PageSize: size, SortBy: 'IssueDate', SortAscending: true });
  let ok = false, text = '', status = null, j = null;
  for (let a = 0; a < 5 && !ok; a++) {
    try {
      const r = await fetch(url, { method: 'POST', body: b, headers: { 'Content-Type': 'application/json;charset=UTF-8', tenantId: '1', tenantName: tenant, 'Tyler-TenantUrl': tenantUrl, 'Tyler-Tenant-Culture': 'en-US', ...(process.env.ENERGOV_UA === 'none' ? {} : { 'User-Agent': 'county-permit-research/1.0' }) } });
      status = r.status; text = await r.text(); j = JSON.parse(text); ok = r.ok && j.Success && Array.isArray(j.Result?.EntityResults);
    } catch (e) { status = status ?? String(e); }
    if (!ok) await sleep(5000 * (a + 1));
  }
  if (!ok) { console.log('FAIL page', page, status); process.exit(1); }
  total = j.Result.TotalFound ?? j.Result.PermitsFound;
  writeFileSync(f, text);
  appendFileSync(`${out}/receipts.ndjson`, JSON.stringify({ method: 'POST', url, body_sha256: sha(b), page, page_size: size, fetched_at: new Date().toISOString(), http_status: status, bytes: Buffer.byteLength(text), sha256: sha(text), rows: j.Result.EntityResults.length, total_found: total, file: f.split('/').pop() }) + '\n');
  if (page % 10 === 1) console.log('page', page, 'of', Math.ceil(total / size), 'rows', j.Result.EntityResults.length);
  await sleep(delay);
}
writeFileSync(`${out}/request-body.json`, JSON.stringify({ ...body, PageSize: size, SortBy: 'IssueDate', SortAscending: true }, null, 1));
console.log('done total', total);
