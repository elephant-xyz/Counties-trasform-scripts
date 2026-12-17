#!/usr/bin/env node
// Live provenance check for permits mined from an ArcGIS layer with repair/permits/fetch-arcgis.mjs:
// N random captured rows are fetched again by their key field (one request each, one at a time) and
// must come back as exactly one row equal to the captured attributes; for the first few, the
// recorded page request itself is replayed and must hold that row unchanged.
//   node repair/permits/live-check-arcgis.mjs <slug> <source sub-folder> <key field> [--n 25] [--replay 3] [--delay-ms 2500]
import { createReadStream, writeFileSync, readFileSync } from 'node:fs';
import { createGunzip } from 'node:zlib';
import { createInterface } from 'node:readline';
import { isDeepStrictEqual } from 'node:util';
import path from 'node:path';

const a = process.argv.slice(2);
const [slug, sub, KEY] = a;
const opt = (k, d) => (a.includes(k) ? Number(a[a.indexOf(k) + 1]) : d);
const N = opt('--n', 25), REPLAY = opt('--replay', 3), DELAY = opt('--delay-ms', 2500), SEED = 20261115;
const DIR = path.resolve(import.meta.dirname, '..', slug);
const LAYER = JSON.parse(readFileSync(`${DIR}/source/${sub}/fetch.json`, 'utf8')).layer;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let s = SEED >>> 0;
const rnd = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = []; let seen = 0;
for await (const l of createInterface({ input: createReadStream(`${DIR}/source/${sub}/rows.ndjson.gz`).pipe(createGunzip()), crlfDelay: Infinity })) {
  if (!l) continue; seen++;
  if (pick.length < N) pick.push(l); else { const j = Math.floor(rnd() * seen); if (j < N) pick[j] = l; }
}
async function get(url) {
  const res = await fetch(url, { headers: { 'user-agent': 'county-repair-job/1 (permit provenance check; one request at a time)', accept: 'application/json' }, signal: AbortSignal.timeout(300_000) });
  const body = await res.text();
  if (/text\/html/i.test(res.headers.get('content-type') ?? '') || /^\s*</.test(body.slice(0, 2048))) throw new Error(`HTML/challenge body (HTTP ${res.status}) at ${url}: stopped`);
  if (res.status !== 200) throw new Error(`HTTP ${res.status} at ${url}`);
  const j = JSON.parse(body); if (j.error) throw new Error(`service error ${JSON.stringify(j.error)}`); return j;
}
const checks = [];
for (const [i, line] of pick.entries()) {
  const r = JSON.parse(line); const v = r.attributes[KEY];
  const where = typeof v === 'number' ? `${KEY}=${v}` : `${KEY}='${String(v).replace(/'/g, "''")}'`;
  const url = `${LAYER}/query?where=${encodeURIComponent(where)}&outFields=*&returnGeometry=false&f=json`;
  await sleep(DELAY);
  const j = await get(url);
  const same = j.features.filter((f) => isDeepStrictEqual(f.attributes, r.attributes));
  const c = { key: v, rows: j.features.length, equal_row_found: same.length === 1 };
  if (j.features.length && !same.length) c.changed_fields = Object.keys(r.attributes).filter((k) => !isDeepStrictEqual(j.features[0].attributes[k], r.attributes[k]));
  if (i < REPLAY) { await sleep(DELAY); const p = await get(r.request_url); const hits = p.features.filter((f) => isDeepStrictEqual(f.attributes, r.attributes)); c.recorded_request = { rows_in_page: p.features.length, equal_rows: hits.length }; }
  checks.push(c);
}
const out = { layer: LAYER, key: KEY, checked_at: new Date().toISOString(), seed: SEED, sampled_from_rows: seen, n: checks.length,
  exactly_one_row: checks.filter((c) => c.rows === 1).length, equal_to_captured: checks.filter((c) => c.equal_row_found).length,
  recorded_request_replayed: checks.filter((c) => c.recorded_request).length, recorded_request_equal: checks.filter((c) => c.recorded_request?.equal_rows === 1).length, checks };
out.ok = out.equal_to_captured === out.n && out.recorded_request_equal === out.recorded_request_replayed;
writeFileSync(`${DIR}/live-check-${sub}.json`, JSON.stringify(out, null, 2) + '\n');
console.log(JSON.stringify({ ok: out.ok, n: out.n, exactly_one_row: out.exactly_one_row, equal_to_captured: out.equal_to_captured, recorded_request_replayed: out.recorded_request_replayed, recorded_request_equal: out.recorded_request_equal }));
process.exit(out.ok ? 0 : 1);
