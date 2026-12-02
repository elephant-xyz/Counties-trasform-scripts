#!/usr/bin/env node
// Fetch a list of Internet Archive captures byte-for-byte (id_ raw mode) with receipts.
// Input: TSV lines "<original_url>\t<wayback_timestamp>[\t<cdx_digest>]" (from source/wayback-cdx/<domain>.json).
// The GET is made on the scheme-less id_ form (https://web.archive.org/web/<ts>id_/<host><path>), as in
// repair/gwinnett-ga-permits-v2 (the lexicon URL pattern refuses an "https:" inside the path).
// Writes <out>/<sanitised file>, <out>/manifest.json (url fetched, original_url, wayback_timestamp, cdx_digest,
// http_status, bytes, sha256, fetched_at). One request at a time, >= 2.5 s apart; backs off on 429/5xx.
// Usage: node fetch-wayback-list.mjs <list.tsv> <out-dir>
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
const [listPath, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const rows = readFileSync(listPath, 'utf8').split('\n').filter(Boolean).map((l) => l.split('\t'));
const mPath = `${out}/manifest.json`;
const manifest = existsSync(mPath) ? JSON.parse(readFileSync(mPath, 'utf8')) : [];
const done = new Set(manifest.filter((m) => m.present).map((m) => m.original_url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const UA = 'county-permit-research/1.0 (public records research)';
const schemeless = (u) => u.replace(/^https?:\/\//i, '').replace(/^([^/]+):(80|443)\//, '$1/');
const fname = (u) => decodeURIComponent(u.replace(/^https?:\/\/[^/]+\//i, '')).replace(/[^A-Za-z0-9._-]+/g, '_').slice(-150);
let n = 0;
for (const [orig, ts, digest] of rows) {
  if (done.has(orig)) continue;
  const url = `https://web.archive.org/web/${ts}id_/${schemeless(orig)}`;
  let ok = false, buf = null, status = null;
  for (let a = 0; a < 5 && !ok; a++) {
    try { const r = await fetch(url, { headers: { 'User-Agent': UA } }); status = r.status; buf = Buffer.from(await r.arrayBuffer()); ok = r.ok; } catch (e) { status = String(e); }
    if (!ok) await sleep(status === 404 ? 3000 : 15000 * (a + 1));
    if (status === 404) break;
  }
  const file = fname(orig);
  const rec = { url, original_url: orig, wayback_timestamp: ts, cdx_digest: digest ?? null, file, present: ok, http_status: status, fetched_at: new Date().toISOString() };
  if (ok) { writeFileSync(`${out}/${file}`, buf); rec.bytes = buf.length; rec.sha256 = createHash('sha256').update(buf).digest('hex'); rec.is_pdf = buf.subarray(0, 5).toString() === '%PDF-'; }
  const i = manifest.findIndex((m) => m.original_url === orig); if (i >= 0) manifest[i] = rec; else manifest.push(rec);
  writeFileSync(mPath, JSON.stringify(manifest, null, 1));
  console.log(new Date().toISOString(), ok ? 'ok' : 'FAIL', status, rec.bytes ?? '', file);
  n++; await sleep(2500);
}
console.log('done', manifest.filter((m) => m.present).length, '/', rows.length);
