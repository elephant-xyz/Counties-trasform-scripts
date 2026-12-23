#!/usr/bin/env node
// v7 link check helper: replay the exact public GET requests already recorded on published Harris permit records
// (source_http_request), one at a time, to read each permit's own address text again. Raw bodies + receipts only.
// Usage: node replay-published-requests.mjs <candidates.ndjson> <out-dir> [--delay-ms 3000]
import { readFileSync, writeFileSync, appendFileSync, mkdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
const [cand, out, ...rest] = process.argv.slice(2); const delay = rest.includes('--delay-ms') ? Number(rest[rest.indexOf('--delay-ms') + 1]) : 3000;
mkdirSync(`${out}/raw`, { recursive: true }); const sha = (b) => createHash('sha256').update(b).digest('hex');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const log = (...a) => console.log(new Date().toISOString(), ...a);
const reqs = new Map();
for (const l of readFileSync(cand, 'utf8').split('\n')) { if (!l) continue; const c = JSON.parse(l); if (!/^https:\/\/(services\.arcgis\.com|cohtora\.houstontx\.gov|web\.archive\.org|www\.houstonpermittingcenter\.org)\//.test(c.url)) continue;
  const u = new URL(c.url); for (const [k, v] of Object.entries(c.q ?? {})) for (const x of v) u.searchParams.append(k, x); reqs.set(u.toString(), 1); }
let n = 0, strikes = 0; const stopped = new Set();
for (const u of reqs.keys()) { n++; const key = sha(u).slice(0, 24); const f = `${out}/raw/${key}.bin`; if (existsSync(f)) continue; const host = new URL(u).host; if (stopped.has(host)) continue;
  let r; try { r = await fetch(u, { headers: { 'User-Agent': 'permit-research/1.0' } }); } catch (e) { log('ERR', u.slice(0, 120), String(e).slice(0, 100)); await sleep(delay * 2); continue; }
  const buf = Buffer.from(await r.arrayBuffer());
  if ([401, 403, 429].includes(r.status)) { log('STOP host', host, r.status); stopped.add(host); if (++strikes > 3) process.exit(3); await sleep(delay * 4); continue; }
  if (!r.ok) { log('FAIL', r.status, u.slice(0, 140)); await sleep(delay); continue; }
  writeFileSync(f, buf); appendFileSync(`${out}/raw/receipts.ndjson`, JSON.stringify({ method: 'GET', url: u, file: `${key}.bin`, fetched_at: new Date().toISOString(), http_status: r.status, bytes: buf.length, sha256: sha(buf) }) + '\n');
  if (n % 20 === 1) log('request', n, 'of', reqs.size); await sleep(delay);
}
log('done', reqs.size, 'requests', 'stopped hosts', [...stopped].join(',') || 'none');
