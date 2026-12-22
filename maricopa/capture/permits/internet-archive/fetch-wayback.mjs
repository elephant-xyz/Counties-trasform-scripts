#!/usr/bin/env node
// Fetch Internet Archive captures (id_ raw mode = the issuer's own file byte-for-byte) listed in a CDX JSON file
// (fields original,timestamp,...; first row = header) whose original URL matches <regex>, into <out-dir>, with
// <out-dir>/manifest.json receipts (url, original_url, wayback_timestamp, cdx_digest, sha256, bytes, http_status,
// fetched_at). One connection, >= 2.5 s between requests; backs off on 429/5xx. Resumable.
// Usage: node fetch-wayback.mjs <cdx.json> <out-dir> <regex>
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
const [cdxPath, out, re] = process.argv.slice(2);
const data = JSON.parse(readFileSync(cdxPath, 'utf8')); const head = data[0];
const I = (k) => head.indexOf(k);
const rows = data.slice(1).filter((r) => new RegExp(re, 'i').test(r[I('original')]) && (I('statuscode') < 0 || r[I('statuscode')] === '200'));
const mPath = `${out}/manifest.json`;
const manifest = existsSync(mPath) ? JSON.parse(readFileSync(mPath, 'utf8')) : [];
const done = new Set(manifest.filter((m) => m.present).map((m) => m.url)); // one entry per capture (several versions of one URL allowed)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const UA = 'county-permit-research/1.0 (public records research)';
for (const r of rows) {
  const orig = r[I('original')], ts = r[I('timestamp')], digest = I('digest') >= 0 ? r[I('digest')] : null;
  const file = `${ts}_${decodeURIComponent(orig.split('?')[0].split('/').pop() || 'index').replace(/[^\w.-]/g, '_')}`;
  const url = `https://web.archive.org/web/${ts}id_/${orig}`;
  if (done.has(url)) continue;
  let ok = false, buf = null, status = null, ctype = null;
  for (let a = 0; a < 5 && !ok; a++) {
    try { const res = await fetch(url, { headers: { 'User-Agent': UA } }); status = res.status; ctype = res.headers.get('content-type'); buf = Buffer.from(await res.arrayBuffer()); ok = res.ok; } catch (e) { status = String(e); }
    if (!ok) await sleep(status === 429 || status >= 500 || typeof status === 'string' ? 60000 * (a + 1) : 5000);
    if (status === 404) break;
  }
  const rec = { url, original_url: orig, wayback_timestamp: ts, cdx_digest: digest, file, present: ok, http_status: status, content_type: ctype, fetched_at: new Date().toISOString() };
  if (ok) { writeFileSync(`${out}/${file}`, buf); rec.bytes = buf.length; rec.sha256 = createHash('sha256').update(buf).digest('hex'); }
  const i = manifest.findIndex((m) => m.url === url); if (i >= 0) manifest[i] = rec; else manifest.push(rec);
  writeFileSync(mPath, JSON.stringify(manifest, null, 1));
  console.log(ok ? 'ok' : 'FAIL', file, status, rec.bytes ?? '');
  await sleep(2500);
}
console.log('done', manifest.filter((m) => m.present).length, '/', rows.length);
