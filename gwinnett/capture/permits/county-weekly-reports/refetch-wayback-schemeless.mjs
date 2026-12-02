#!/usr/bin/env node
// Re-fetch every archived county PDF through the scheme-less Internet Archive URL
// (https://web.archive.org/web/<ts>id_/www.gwinnettcounty.com/...), the form the lexicon URL pattern accepts,
// so that source_http_request is the URL actually fetched. Each body must be byte-identical (sha256) to the
// first fetch; the manifest then records: url (fetched, scheme-less), first_fetch_url, original_url (county URL,
// now 404), wayback_timestamp, sha256, bytes, fetched_at. 1.5 s between requests.
// Usage: node refetch-wayback-schemeless.mjs <archive-dir>
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const [dir] = process.argv.slice(2);
const mPath = `${dir}/manifest.json`;
const m = JSON.parse(readFileSync(mPath, 'utf8'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ok = 0, bad = 0;
for (const rec of m) {
  if (rec.refetched) { ok++; continue; }
  const url = `https://web.archive.org/web/${rec.wayback_timestamp}id_/${rec.original_url.replace(/^https?:\/\//, '')}`;
  let buf = null, status = null;
  for (let a = 0; a < 4; a++) {
    try { const r = await fetch(url, { headers: { 'User-Agent': 'county-permit-research/1.0' } }); status = r.status; buf = Buffer.from(await r.arrayBuffer()); if (r.ok) break; } catch (e) { status = String(e); }
    await sleep(5000 * (a + 1));
  }
  const sha = buf ? createHash('sha256').update(buf).digest('hex') : null;
  if (sha && sha === rec.sha256) {
    Object.assign(rec, { first_fetch_url: rec.first_fetch_url ?? rec.url, first_fetched_at: rec.first_fetched_at ?? rec.fetched_at, url, fetched_at: new Date().toISOString(), http_status: status, refetched: true });
    ok++;
  } else { rec.refetch_error = { url, status, sha256: sha }; bad++; console.log('MISMATCH', rec.file, status, sha); }
  writeFileSync(mPath, JSON.stringify(m, null, 1));
  await sleep(1500);
}
console.log('done ok', ok, 'mismatch', bad);
