#!/usr/bin/env node
// Re-request each harvested Houston eReport capture by its schemeless Wayback URL (the form written to
// source_http_request.url) and check the bytes equal the stored file's sha256. Stores no files; writes
// <dir>/schemeless-verify.json. One request at a time, >= 3 s apart, backoff on 429/5xx.
// Usage: node verify-wayback-schemeless.mjs <source/houston-wayback>
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
const dir = process.argv[2]; const out = `${dir}/schemeless-verify.json`;
const UA = 'county-permit-research/1.0 (public-records research; one request at a time)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const res = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : {};
for (const m of JSON.parse(readFileSync(`${dir}/manifest.json`, 'utf8')).filter((x) => x.present && !/\.pdf$/i.test(x.file))) {
  if (res[m.file]?.equal) continue;
  const url = m.url.replace(/(id_\/)https?:\/\//, '$1'); let st = null, sha = null;
  for (let a = 0; a < 5; a++) {
    try { const r = await fetch(url, { headers: { 'User-Agent': UA } }); st = r.status; const b = Buffer.from(await r.arrayBuffer()); if (r.ok) { sha = createHash('sha256').update(b).digest('hex'); break; } } catch (e) { st = String(e); }
    if (st === 404) break; await sleep(st === 429 ? 60e3 : 10e3 * 2 ** a);
  }
  res[m.file] = { url, http_status: st, sha256: sha, equal: sha === m.sha256, checked_at: new Date().toISOString() };
  writeFileSync(out, JSON.stringify(res, null, 1));
  console.log(res[m.file].equal ? 'equal' : 'DIFF', st, m.file);
  await sleep(3000);
}
const v = Object.values(res); console.log('done', v.filter((x) => x.equal).length, '/', v.length);
