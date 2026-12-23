#!/usr/bin/env node
// Fetch a list of documents byte-for-byte from the issuer's own site with receipts.
// Input: one URL per line. Writes <out>/<file>, <out>/manifest.json (url, http_status, content_type,
// last_modified, bytes, sha256, fetched_at). One request at a time, >= 1.5 s apart; honest UA.
// Usage: node fetch-live-list.mjs <urls.txt> <out-dir>
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
const [listPath, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const urls = readFileSync(listPath, 'utf8').split('\n').map((s) => s.trim()).filter(Boolean);
const mPath = `${out}/manifest.json`;
const manifest = existsSync(mPath) ? JSON.parse(readFileSync(mPath, 'utf8')) : [];
const done = new Set(manifest.filter((m) => m.present).map((m) => m.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const UA = 'county-permit-research/1.0 (public records research)';
for (const url of urls) {
  if (done.has(url)) continue;
  let ok = false, buf = null, status = null, ct = null, lm = null;
  for (let a = 0; a < 3 && !ok; a++) {
    try { const r = await fetch(url, { headers: { 'User-Agent': UA } }); status = r.status; ct = r.headers.get('content-type'); lm = r.headers.get('last-modified'); buf = Buffer.from(await r.arrayBuffer()); ok = r.ok; } catch (e) { status = String(e); }
    if (!ok) { if (status === 404 || status === 403) break; await sleep(10000 * (a + 1)); }
  }
  const file = decodeURIComponent(url.split('/').pop()).replace(/[^A-Za-z0-9._-]+/g, '_');
  const rec = { url, file, present: ok, http_status: status, content_type: ct, last_modified: lm, fetched_at: new Date().toISOString() };
  if (ok) { writeFileSync(`${out}/${file}`, buf); rec.bytes = buf.length; rec.sha256 = createHash('sha256').update(buf).digest('hex'); }
  const i = manifest.findIndex((m) => m.url === url); if (i >= 0) manifest[i] = rec; else manifest.push(rec);
  writeFileSync(mPath, JSON.stringify(manifest, null, 1));
  console.log(new Date().toISOString(), ok ? 'ok' : 'FAIL', status, rec.bytes ?? '', file);
  await sleep(1500);
}
