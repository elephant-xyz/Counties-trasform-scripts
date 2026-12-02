#!/usr/bin/env node
// City of Phoenix issued building permits from the public PDD "Issued Permit Data Search" CSV export
// (https://apps-secure.phoenix.gov/PDD/Search/IssuedPermit, no login, no CAPTCHA, no robots.txt on the
// host). The form allows windows up to 365 days, so one GET per calendar year, one at a time.
//   node repair/maricopa-az-permits-v2/scripts/fetch-phoenix-pdd.mjs [firstYear] [lastYear]
// Writes source/phoenix/<year>.csv.gz and <year>.receipt.json (request URL, status, headers, sha256 of the
// raw body, data-row count). A year with a receipt is not fetched again, except the current year when
// --refresh-current is given.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import path from 'node:path';

const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const first = Number(args[0] ?? 1991), last = Number(args[1] ?? new Date().getFullYear());
const dir = path.resolve(process.env.PERMITS_WORK_DIR, 'source', 'phoenix');
mkdirSync(dir, { recursive: true });
const pad = (n) => String(n).padStart(2, '0');
const today = new Date();
// Windows: a whole year when it works; when the server answers "Search Returned no Results" for a
// window that has rows (it does for some years, e.g. 2002), the year is split into months, and a failing
// month into days. A day that still fails is listed in source/phoenix/failed-windows.json.
const failed = [];
const fmt = (d) => `${pad(d.getUTCMonth() + 1)}/${pad(d.getUTCDate())}/${d.getUTCFullYear()}`;
const iso = (d) => d.toISOString().slice(0, 10);
async function get(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'user-agent': 'county-repair-job/1 (permit mining; one request at a time)' }, signal: AbortSignal.timeout(900_000) });
      const body = Buffer.from(await res.arrayBuffer());
      if (res.status >= 500 && attempt < 4) throw new Error(`HTTP ${res.status}`);
      return { res, body };
    } catch (e) { if (attempt >= 4) throw e; console.log(`${e.message}, retry ${attempt}`); await new Promise((r) => setTimeout(r, 30_000 * attempt)); }
  }
}
// returns true when written, false on "no results"
async function window(name, a, b) {
  const receiptFile = `${dir}/${name}.receipt.json`;
  if (existsSync(receiptFile)) { console.log(`${name}: already fetched`); return true; }
  const url = `https://apps-secure.phoenix.gov/PDD/Search/IssuedPermit/ExportToCSV?PermitType=PERS&StructureClass=%25&StartDate=${fmt(a)}&EndDate=${fmt(b)}&SortBy=PER_NUM`;
  const started_at = new Date().toISOString();
  const { res, body } = await get(url);
  await new Promise((r) => setTimeout(r, 2000));
  const ct = res.headers.get('content-type') ?? '';
  if (res.status === 200 && /json/i.test(ct) && /no Results/i.test(body.toString('utf8'))) return false;
  if (res.status !== 200 || !/text\/csv/i.test(ct)) { console.error(`${name}: not fetched: HTTP ${res.status}, ${ct}`); process.exit(2); }
  const text = body.toString('utf8');
  if (!/^\uFEFF?"From:"/.test(text) || !text.includes('\nType,Number,Issue Date,')) { console.error(`${name}: unexpected CSV header`); process.exit(2); }
  writeFileSync(`${dir}/${name}.csv.gz`, gzipSync(body));
  const lines = text.split('\n').filter((l) => l.trim()).length;
  const headers = Object.fromEntries(['content-length', 'content-type', 'content-disposition', 'date'].map((h) => [h, res.headers.get(h)]).filter(([, v]) => v));
  writeFileSync(receiptFile, JSON.stringify({ request: { method: 'GET', url }, window: [iso(a), iso(b)], status: res.status, headers, started_at, fetched_at: new Date().toISOString(), bytes: body.length, sha256: createHash('sha256').update(body).digest('hex'), nonblank_lines: lines, data_lines_approx: Math.max(0, lines - 2) }, null, 2) + '\n');
  console.log(`${name}: ${body.length} bytes, ~${Math.max(0, lines - 2)} rows`);
  return true;
}
const D = (y, m, d) => new Date(Date.UTC(y, m, d));
const end = D(today.getFullYear(), today.getMonth(), today.getDate());
for (let y = first; y <= last; y++) {
  const yEnd = y === today.getFullYear() ? end : D(y, 11, 31);
  if (existsSync(`${dir}/${y}.receipt.json`) || await window(String(y), D(y, 0, 1), yEnd)) continue;
  for (let m = 0; m < 12; m++) {
    const a = D(y, m, 1); if (a > yEnd) break;
    let b = D(y, m + 1, 0); if (b > yEnd) b = yEnd;
    const mn = `${y}-${pad(m + 1)}`;
    if (await window(mn, a, b)) continue;
    for (let d = new Date(a); d <= b; d = new Date(d.getTime() + 86400000)) {
      if (!(await window(iso(d), d, d))) failed.push(iso(d));
    }
  }
}
writeFileSync(`${dir}/failed-windows.json`, JSON.stringify({ note: 'single days for which the export answered "Search Returned no Results" (no permits issued that day, or a server error on that window)', days: failed }, null, 2) + '\n');
console.log(`done; ${failed.length} days with no results`);
