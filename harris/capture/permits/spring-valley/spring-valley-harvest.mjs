#!/usr/bin/env node
// City of Spring Valley Village monthly "Permit Report" files (PDF through 2024, Excel from 2025-01) (https://www.springvalleytx.com/401/Monthly-Building-Reports).
// Public CivicPlus DocumentCenter files, no login. robots.txt (read 2026-12-01): /DocumentCenter is not disallowed,
// Crawl-delay 10 -> one request at a time, >= 10 s apart. Stops for good on the second 403/429 (source marked blocked).
//   node spring-valley-harvest.mjs [--from 2025-01]     listing page, then every month >= --from without a 200 receipt
// Writes raw/listing.html (+ receipt), reports/<YYYY-MM>.pdf|xlsx + .receipt.json, raw/receipts.ndjson under the source dir.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync, readFileSync, appendFileSync } from 'node:fs';
import path from 'node:path';
const KEY = 'harris-spring-valley-reports';
const DATA_DIR = process.env.DATA_DIR ?? path.resolve(import.meta.dirname, '../../../data');
const OUT = `${DATA_DIR}/artifacts/permits/harris/sources/${KEY}`;
const ORIGIN = 'https://www.springvalleytx.com', LIST = `${ORIGIN}/401/Monthly-Building-Reports`;
const UA = 'oracle-permit-harvest/1 (permit mining; one request at a time)';
const a = process.argv.slice(2); const FROM = a.includes('--from') ? a[a.indexOf('--from') + 1] : '2025-01';
const DELAY = 10_000; const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(`${OUT}/raw`, { recursive: true }); mkdirSync(`${OUT}/reports`, { recursive: true });
let last = 0, requests = 0, refused = 0;
async function get(url, file) {
  const wait = last + DELAY - Date.now(); if (wait > 0) await sleep(wait);
  last = Date.now(); requests++;
  let status, buf = Buffer.alloc(0), ct = null;
  try { const res = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(180_000) }); status = res.status; ct = res.headers.get('content-type'); buf = Buffer.from(await res.arrayBuffer()); }
  catch (e) { status = String(e.message ?? e); }
  const rec = { url, file, fetched_at: new Date().toISOString(), http_status: status, content_type: ct, bytes: buf.length, sha256: createHash('sha256').update(buf).digest('hex'), user_agent: UA };
  appendFileSync(`${OUT}/raw/receipts.ndjson`, JSON.stringify(rec) + '\n');
  if (status === 403 || status === 429) { refused++; if (refused >= 2) { console.error(`BLOCKED: second HTTP ${status} at ${url}; stopping`); writeFileSync(`${OUT}/raw/BLOCKED`, JSON.stringify(rec) + '\n'); process.exit(3); } }
  return { rec, buf };
}
export function links(html) {
  const m = new Map();
  for (const x of html.matchAll(/href="(\/DocumentCenter\/View\/\d+\/[^"]*)"[^>]*>\s*(\d{2})-(\d{4})\s+Permit Report/g)) m.set(`${x[3]}-${x[2]}`, ORIGIN + x[1]);
  return m;
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const { rec, buf } = await get(LIST, 'raw/listing.html');
  if (rec.http_status !== 200) { console.error('listing', rec.http_status); process.exit(1); }
  writeFileSync(`${OUT}/raw/listing.html`, buf); writeFileSync(`${OUT}/raw/listing.html.receipt.json`, JSON.stringify(rec, null, 1));
  const all = links(buf.toString('utf8')); const months = [...all.keys()].sort();
  console.log(`listed ${months.length} months ${months[0]}..${months.at(-1)}`);
  let got = 0, had = 0, bad = 0;
  for (const ym of months.filter((m) => m >= FROM)) {
    // the city posts PDFs through 2024 and Excel workbooks from 2025-01: the file type is read from the body
    const held = ['pdf', 'xlsx'].some((x) => { const rp = `${OUT}/reports/${ym}.${x}.receipt.json`; return existsSync(rp) && JSON.parse(readFileSync(rp, 'utf8')).http_status === 200 && existsSync(`${OUT}/reports/${ym}.${x}`); });
    if (held) { had++; continue; }
    const { rec, buf } = await get(all.get(ym), `reports/${ym}`);
    const ext = buf.subarray(0, 5).toString() === '%PDF-' ? 'pdf' : buf.subarray(0, 2).toString() === 'PK' ? 'xlsx' : null;
    if (rec.http_status === 200 && ext) { writeFileSync(`${OUT}/reports/${ym}.${ext}`, buf); writeFileSync(`${OUT}/reports/${ym}.${ext}.receipt.json`, JSON.stringify({ ...rec, file: `reports/${ym}.${ext}`, month: ym }, null, 1)); got++; }
    else { writeFileSync(`${OUT}/reports/${ym}.failed.receipt.json`, JSON.stringify({ ...rec, month: ym }, null, 1)); bad++; }
    console.log(rec.http_status, buf.length, ym, ext ?? 'UNKNOWN TYPE');
  }
  console.log(JSON.stringify({ listed: months.length, from: FROM, fetched: got, already_held: had, failed: bad, requests }));
}
