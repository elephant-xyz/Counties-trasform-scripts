#!/usr/bin/env node
// Fetch Gwinnett County's weekly "Permits Issued" building PDFs (bld*.pdf, 2010-2021) from the
// Internet Archive. The county's own URLs (gwinnettcounty.com/static/departments/planning/pdf/<year>_activity/)
// now return 404; the archived capture is the county's own document byte-for-byte (id_ raw mode).
// Writes <out>/<file>, <out>/manifest.json (parse-pdfs.mjs format plus receipts). 1.5 s between requests.
// Usage: node fetch-wayback-bld.mjs <cdx.json> <out-dir>
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
const [cdxPath, out] = process.argv.slice(2);
const rows = JSON.parse(readFileSync(cdxPath, 'utf8')).slice(1)
  .filter(([u]) => /_activity\/bld\d+[^/]*\.pdf$/i.test(u));
const mPath = `${out}/manifest.json`;
const manifest = existsSync(mPath) ? JSON.parse(readFileSync(mPath, 'utf8')) : [];
const done = new Set(manifest.filter((m) => m.present).map((m) => m.original_url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const [orig, ts, , , digest] of rows) {
  if (done.has(orig)) continue;
  const file = orig.split('/').pop();
  const url = `https://web.archive.org/web/${ts}id_/${orig}`;
  let ok = false, buf = null, status = null;
  for (let a = 0; a < 4 && !ok; a++) {
    try { const r = await fetch(url, { headers: { 'User-Agent': 'county-permit-research/1.0' } }); status = r.status; buf = Buffer.from(await r.arrayBuffer()); ok = r.ok && buf.subarray(0, 5).toString() === '%PDF-'; } catch (e) { status = String(e); }
    if (!ok) await sleep(5000 * (a + 1));
  }
  const rec = { url, original_url: orig, wayback_timestamp: ts, cdx_digest: digest, file, present: ok, http_status: status, fetched_at: new Date().toISOString() };
  if (ok) { writeFileSync(`${out}/${file}`, buf); rec.bytes = buf.length; rec.sha256 = createHash('sha256').update(buf).digest('hex'); }
  const i = manifest.findIndex((m) => m.original_url === orig); if (i >= 0) manifest[i] = rec; else manifest.push(rec);
  writeFileSync(mPath, JSON.stringify(manifest, null, 1));
  console.log(ok ? 'ok' : 'FAIL', file, status, rec.bytes ?? '');
  await sleep(1500);
}
console.log('done', manifest.filter((m) => m.present).length, '/', rows.length);
