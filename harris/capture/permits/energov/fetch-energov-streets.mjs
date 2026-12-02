#!/usr/bin/env node
// Tyler EnerGov public search, one street-name keyword at a time (the method of archive-scripts/v2/fetch-energov-streets.mjs,
// used for the published Harris EnerGov cities). Needed because the search serves only the first 10,000 hits of a query.
// For a city that straddles counties, the street list is the HCAD roll's streets in the ZIPs the city shares with Harris.
// Raw: <out>/raw/kw/<n>-<keyword>-<sort>-<page>.json.gz, receipts <out>/raw/kw-receipts.ndjson. Resumable.
// Stops for good on 401/403 or a challenge/login answer, doubles the gap on 429 and stops after three. Writes progress.json.
// Usage: node fetch-energov-streets.mjs <base> <tenantName> <tenantUrl> <source_key> <out> <streets.txt> [--delay-ms 2500] [--max N]
import { readFileSync, writeFileSync, existsSync, appendFileSync, mkdirSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
const [base, tenant, tenantUrl, sourceKey, out, streetsFile, ...rest] = process.argv.slice(2);
const opt = (k, d) => (rest.includes(k) ? Number(rest[rest.indexOf(k) + 1]) : d);
let delay = opt('--delay-ms', 2500); const max = opt('--max', Infinity);
const raw = `${out}/raw`; mkdirSync(`${raw}/kw`, { recursive: true });
const template = JSON.parse(readFileSync(new URL('./energov-search-body.json', import.meta.url), 'utf8'));
const url = `${base}/api/energov/search/search`;
const sha = (b) => createHash('sha256').update(b).digest('hex');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString(), ...a);
const SIZE = 5000;
const seen = new Set(); let min = null, max_ = null, portalTotal = null;
const see = (j) => { for (const e of j.Result.EntityResults) { seen.add(e.CaseNumber); const d = (e.IssueDate ?? e.ApplyDate ?? '').slice(0, 10); if (/^(19|20)\d\d-/.test(d)) { if (!min || d < min) min = d; if (!max_ || d > max_) max_ = d; } } };
for (const f of readdirSync(raw).filter((x) => /^page-\d+\.json$/.test(x))) { const j = JSON.parse(readFileSync(`${raw}/${f}`, 'utf8')); portalTotal = j.Result.TotalFound; see(j); }
for (const f of readdirSync(`${raw}/kw`)) see(JSON.parse(gunzipSync(readFileSync(`${raw}/kw/${f}`)).toString('utf8')));
const progress = (status, note) => writeFileSync(`${out}/progress.json`, JSON.stringify({ source_key: sourceKey, state: 'TX', status, records: seen.size, ...(min ? { min_date: min, max_date: max_ } : {}), note, updated_at: new Date().toISOString().replace(/\.\d+Z$/, 'Z') }, null, 2) + '\n');
const done = new Map();
for (const f of ['kw-refused.ndjson', 'kw-receipts.ndjson']) if (existsSync(`${raw}/${f}`)) for (const l of readFileSync(`${raw}/${f}`, 'utf8').split('\n')) if (l) { const r = JSON.parse(l); done.set(`${r.keyword}|${r.sort}|${r.page}`, r.total_found ?? 0); }
const headers = { 'Content-Type': 'application/json;charset=UTF-8', Accept: 'application/json, text/plain, */*', tenantId: '1', tenantName: tenant, 'Tyler-TenantUrl': tenantUrl, 'Tyler-Tenant-Culture': 'en-US', ...(process.env.ENERGOV_UA === 'none' ? {} : { 'User-Agent': 'permit-research/1.0' }) }; // ENERGOV_UA=none: Node's own default user agent (tylerhost.net answers 403 to a custom one)
let hit429 = 0;
async function req(keyword, asc, page, n) {
  const key = `${keyword}|${asc ? 'asc' : 'desc'}|${page}`;
  if (done.has(key)) return done.get(key);
  const file = `${raw}/kw/${String(n).padStart(5, '0')}-${keyword.replace(/[^A-Z0-9]+/gi, '_')}-${asc ? 'asc' : 'desc'}-${page}.json.gz`;
  const body = { ...template, Keyword: keyword, PageNumber: page, PageSize: SIZE, SortBy: 'IssueDate', SortAscending: asc };
  const b = JSON.stringify(body);
  let ok = false, text = '', status = null, j = null, refused = 0;
  for (let a = 0; a < 6 && !ok; a++) {
    status = null;
    try {
      const r = await fetch(url, { method: 'POST', body: b, headers }); status = r.status; text = await r.text();
      if (status === 401 || status === 403 || /captcha|challenge-required/i.test(text.slice(0, 300))) { log('STOP blocked', status, text.slice(0, 200)); progress('blocked', `Stopped at keyword ${n} - HTTP ${status}`); process.exit(3); }
      if (status === 429) { hit429++; delay *= 2; log('429 number', hit429, 'gap now', delay); if (hit429 >= 3) { progress('blocked', `Stopped at keyword ${n} after three HTTP 429 answers`); process.exit(3); } await sleep(Math.max((Number(r.headers.get('retry-after')) || 0) * 1000, 60000)); continue; }
      j = JSON.parse(text); ok = r.ok && j.Success && Array.isArray(j.Result?.EntityResults);
    } catch (e) { status = status ?? String(e); }
    if (!ok) {
      // HTTP 200 with Success false: the search refuses this keyword (a stop word, for example): skip it after one retry
      if (status === 200 && ++refused >= 2) { appendFileSync(`${raw}/kw-refused.ndjson`, JSON.stringify({ keyword, sort: asc ? 'asc' : 'desc', page, at: new Date().toISOString(), body: text.slice(0, 300) }) + '\n'); done.set(key, 0); await sleep(delay); return 0; }
      await sleep(5000 * 2 ** a);
    }
  }
  if (!ok) { log('FAIL', key, status); progress('in_progress', `Street search stopped on an error at keyword ${n} - resumable`); process.exit(1); }
  writeFileSync(file, gzipSync(text)); see(j);
  appendFileSync(`${raw}/kw-receipts.ndjson`, JSON.stringify({ method: 'POST', url, keyword, sort: asc ? 'asc' : 'desc', page, body, body_sha256: sha(b), fetched_at: new Date().toISOString(), http_status: status, bytes: Buffer.byteLength(text), sha256: sha(text), rows: j.Result.EntityResults.length, total_found: j.Result.TotalFound, file: file.split('/').pop() }) + '\n');
  done.set(key, j.Result.TotalFound);
  await sleep(delay);
  return j.Result.TotalFound;
}
const streets = readFileSync(streetsFile, 'utf8').split('\n').map((s) => s.trim()).filter(Boolean);
let n = 0; const truncated = [];
for (const kw of streets) {
  if (++n > max) break;
  const total = await req(kw, true, 1, n);
  if (total > SIZE) await req(kw, true, 2, n);
  if (total > 2 * SIZE) { await req(kw, false, 1, n); if (total > 3 * SIZE) await req(kw, false, 2, n); }
  if (total > 4 * SIZE) truncated.push({ keyword: kw, total });
  if (n % 25 === 0) { log('keyword', n, 'of', streets.length, 'distinct permits', seen.size); progress('in_progress', `EnerGov search by Harris street name - ${n} of ${streets.length} streets (portal holds ${portalTotal ?? 'unknown'} permits city-wide and serves 10000 per query)`); }
}
const all = n > streets.length || n === streets.length;
writeFileSync(`${raw}/kw-summary.json`, JSON.stringify({ base, tenant, streets: streets.length, searched: Math.min(n, streets.length), truncated, finished_at: new Date().toISOString() }, null, 1));
progress(all ? 'mined' : 'in_progress', all ? `Harris part collected by street search (${streets.length} HCAD streets in the ZIPs shared with League City) plus the first 10000 of ${portalTotal ?? 'unknown'} city-wide permits - most of the city is in Galveston County` : `Pilot - ${Math.min(n, streets.length)} of ${streets.length} streets`);
log(all ? 'done' : 'partial', 'keywords', Math.min(n, streets.length), 'distinct permits', seen.size, 'truncated', truncated.length);
