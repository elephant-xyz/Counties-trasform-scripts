#!/usr/bin/env node
// Read-only link check helper: re-read sampled Harris County Engineer IssuedPermits rows by permit number from the
// public FeatureServer (100 numbers per request, one request at a time). Raw pages + receipts under <out>/raw.
// Usage: node fetch-harris-county-permits-by-number.mjs <permit-numbers.txt> <out-dir> [--delay-ms 3000]
import { readFileSync, writeFileSync, appendFileSync, mkdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
const [list, out, ...rest] = process.argv.slice(2); const delay = rest.includes('--delay-ms') ? Number(rest[rest.indexOf('--delay-ms') + 1]) : 3000;
const URL_ = 'https://www.gis.hctx.net/arcgishcpid/rest/services/Permits/IssuedPermits/FeatureServer/0/query';
mkdirSync(`${out}/raw`, { recursive: true });
const ids = readFileSync(list, 'utf8').split('\n').filter(Boolean).map((s) => s.replace(/^HC:/, '').split('#')[0]).filter((s) => !/^oid\d+$/.test(s));
const uniq = [...new Set(ids)]; const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const log = (...a) => console.log(new Date().toISOString(), ...a);
for (let i = 0, n = 1; i < uniq.length; i += 100, n++) {
  const f = `${out}/raw/page-${String(n).padStart(4, '0')}.json`; if (existsSync(f)) continue;
  const body = new URLSearchParams({ where: `PERMITNUMBER IN (${uniq.slice(i, i + 100).map((x) => `'${x.replace(/'/g, "''")}'`).join(',')})`, outFields: 'OBJECTID,PERMITNUMBER,FULLADDRESS,STREETNUMBER,STREETNAME,ISSUEDDATE', returnGeometry: 'true', outSR: '4326', f: 'json' }).toString();
  const r = await fetch(URL_, { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'permit-research/1.0' } });
  const text = await r.text();
  if (r.status === 401 || r.status === 403 || r.status === 429) { log('STOP', r.status, text.slice(0, 200)); process.exit(3); }
  const j = JSON.parse(text); if (!r.ok || j.error) { log('FAIL', r.status, text.slice(0, 300)); process.exit(1); }
  writeFileSync(f, text);
  appendFileSync(`${out}/raw/receipts.ndjson`, JSON.stringify({ method: 'POST', url: URL_, body, fetched_at: new Date().toISOString(), http_status: r.status, bytes: Buffer.byteLength(text), sha256: createHash('sha256').update(text).digest('hex'), rows: j.features.length, file: f.split('/').pop() }) + '\n');
  if (n % 10 === 1) log('page', n, 'of', Math.ceil(uniq.length / 100), 'rows', j.features.length);
  await sleep(delay);
}
log('done', uniq.length, 'permit numbers');
