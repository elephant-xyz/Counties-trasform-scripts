#!/usr/bin/env node
// Harvest every permit from a Tyler EnerGov Citizen Self Service tenant through its public search API
// (POST <base>/api/energov/search/search, the call the CSS "Search" page makes; no login, no CAPTCHA step).
// Adapted from archive-scripts/v2/fetch-energov.mjs (the collector of the published Pasadena, Baytown, Katy,
// Deer Park and La Porte harvests). Differences: writes progress.json (Console Permits by source), stops for good
// on 401/403 or a challenge/login answer (status blocked), doubles the gap on 429 and stops after three.
// Raw pages: <out>/raw/page-NNNNN.json, receipts: <out>/raw/receipts.ndjson. Resumable: pages on disk are skipped.
// Usage: node fetch-energov.mjs <base-url> <tenant-name> <tenant-url> <source_key> <out-dir> [--page-size 100] [--delay-ms 2000] [--max-pages N]
import { readFileSync, writeFileSync, existsSync, appendFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
const [base, tenant, tenantUrl, sourceKey, out, ...rest] = process.argv.slice(2);
const raw = `${out}/raw`; mkdirSync(raw, { recursive: true });
const opt = (k, d) => (rest.includes(k) ? Number(rest[rest.indexOf(k) + 1]) : d);
const size = opt('--page-size', 100), maxPages = opt('--max-pages', Infinity); let delay = opt('--delay-ms', 2000);
const body = JSON.parse(readFileSync(new URL('./energov-search-body.json', import.meta.url), 'utf8'));
const url = `${base}/api/energov/search/search`;
const sha = (b) => createHash('sha256').update(b).digest('hex');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString(), ...a);
let rows = 0, min = null, max = null;
const see = (j) => { for (const e of j.Result.EntityResults) { rows++; const d = (e.IssueDate ?? e.ApplyDate ?? '').slice(0, 10); if (/^(19|20)\d\d-/.test(d)) { if (!min || d < min) min = d; if (!max || d > max) max = d; } } };
const progress = (status, note) => writeFileSync(`${out}/progress.json`, JSON.stringify({ source_key: sourceKey, state: 'TX', status, records: rows, ...(min ? { min_date: min, max_date: max } : {}), note, updated_at: new Date().toISOString().replace(/\.\d+Z$/, 'Z') }, null, 2) + '\n');
let total = Infinity, hit429 = 0;
for (let page = 1; (page - 1) * size < total && page <= maxPages; page++) {
  const f = `${raw}/page-${String(page).padStart(5, '0')}.json`;
  if (existsSync(f)) { const j = JSON.parse(readFileSync(f, 'utf8')); total = j.Result.TotalFound ?? j.Result.PermitsFound; see(j); continue; }
  const b = JSON.stringify({ ...body, PageNumber: page, PageSize: size, SortBy: 'IssueDate', SortAscending: true });
  let ok = false, text = '', status = null, j = null;
  for (let a = 0; a < 5 && !ok; a++) {
    status = null;
    try {
      const r = await fetch(url, { method: 'POST', body: b, headers: { 'Content-Type': 'application/json;charset=UTF-8', Accept: 'application/json, text/plain, */*', tenantId: '1', tenantName: tenant, 'Tyler-TenantUrl': tenantUrl, 'Tyler-Tenant-Culture': 'en-US', 'User-Agent': 'permit-research/1.0' } });
      status = r.status; text = await r.text();
      if (status === 401 || status === 403 || /captcha|challenge-required|login/i.test(text.slice(0, 300))) { log('STOP blocked', status, text.slice(0, 200)); progress('blocked', `Stopped at page ${page} - HTTP ${status} ${text.slice(0, 80).replace(/[;|"]/g, ' ')}`); process.exit(3); }
      if (status === 429) { hit429++; delay *= 2; const ra = Number(r.headers.get('retry-after')) || 0; log('429 number', hit429, 'gap now', delay, 'retry-after', ra); if (hit429 >= 3) { progress('blocked', `Stopped at page ${page} after three HTTP 429 answers`); process.exit(3); } await sleep(Math.max(ra * 1000, 60000)); continue; }
      j = JSON.parse(text); ok = r.ok && j.Success && Array.isArray(j.Result?.EntityResults);
    } catch (e) { status = status ?? String(e); }
    if (!ok) { log('retry page', page, status); await sleep(10000 * (a + 1)); }
  }
  if (!ok) { log('FAIL page', page, status); progress('in_progress', `Harvest stopped on an error at page ${page} - resumable`); process.exit(1); }
  total = j.Result.TotalFound ?? j.Result.PermitsFound; see(j);
  writeFileSync(f, text);
  appendFileSync(`${raw}/receipts.ndjson`, JSON.stringify({ method: 'POST', url, body_sha256: sha(b), page, page_size: size, fetched_at: new Date().toISOString(), http_status: status, bytes: Buffer.byteLength(text), sha256: sha(text), rows: j.Result.EntityResults.length, total_found: total, file: f.split('/').pop() }) + '\n');
  if (page % 10 === 1) { log('page', page, 'of', Math.ceil(total / size), 'rows so far', rows); progress('in_progress', `EnerGov public search harvest - page ${page} of ${Math.ceil(total / size)} (${total} permits in the portal)`); }
  await sleep(delay);
}
writeFileSync(`${raw}/request-body.json`, JSON.stringify({ ...body, PageSize: size, SortBy: 'IssueDate', SortAscending: true }, null, 1));
const done = rows >= total;
progress(done ? 'mined' : 'in_progress', done ? `All ${total} permits of the EnerGov public search collected - whole city - Harris part not yet filtered` : `Pilot of ${rows} of ${total} permits collected`);
log(done ? 'done' : 'partial', 'rows', rows, 'total', total);
