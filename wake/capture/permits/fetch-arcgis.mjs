#!/usr/bin/env node
// Polite ArcGIS FeatureServer layer fetch by OBJECTID keyset pages.
// Each page request: where=OBJECTID>last, orderByFields=OBJECTID, resultRecordCount=N, outFields=*, returnGeometry=false.
// Writes <out>/rows.ndjson.gz (one {attributes, request_url} per row), <out>/pages/NNNNN.json.gz raw page bodies,
// and <out>/receipts.ndjson (url, fetched_at, status, content_type, bytes, sha256, rows, first/last OBJECTID).
// Retries: 15, 30, 60 minutes, then stop (exit 3). Stops at once on HTML, 401/403 or a challenge.
// Usage: node fetch-arcgis.mjs <layer url> <out dir> [--max-pages N] [--page 2000] [--delay-ms 700]
import { mkdirSync, createWriteStream, writeFileSync, appendFileSync } from 'node:fs';
import { createGzip, gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';

const [layer, out, ...rest] = process.argv.slice(2);
const opt = (k, d) => (rest.includes(k) ? Number(rest[rest.indexOf(k) + 1]) : d);
const maxPages = opt('--max-pages', Infinity), size = opt('--page', 2000), delay = opt('--delay-ms', 700);
mkdirSync(`${out}/pages`, { recursive: true });
const gz = createGzip(); const rowsOut = createWriteStream(`${out}/rows.ndjson.gz`); gz.pipe(rowsOut);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const RETRY_MIN = [15, 30, 60];

async function get(url) {
  for (let attempt = 0; ; attempt++) {
    let why;
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'open-data-mining/1.0 (polite; one request at a time)' }, signal: AbortSignal.timeout(120000) });
      const ct = res.headers.get('content-type') ?? ''; const buf = Buffer.from(await res.arrayBuffer());
      if (res.status === 401 || res.status === 403 || /text\/html/i.test(ct)) { console.error(`STOP: ${res.status} ${ct} at ${url}`); process.exit(4); }
      if (res.ok) {
        const body = JSON.parse(buf.toString('utf8'));
        if (!body.error) return { res, ct, buf, body };
        why = `arcgis error ${JSON.stringify(body.error)}`;
      } else why = `HTTP ${res.status}`;
    } catch (e) { why = String(e.message ?? e); }
    if (attempt >= RETRY_MIN.length) { console.error(`STOP after retries at 15/30/60 min: ${why} at ${url}`); process.exit(3); }
    console.error(`retry in ${RETRY_MIN[attempt]} min: ${why}`);
    await sleep(RETRY_MIN[attempt] * 60000);
  }
}

let last = -1, pages = 0, rows = 0;
while (pages < maxPages) {
  const u = new URL(`${layer}/query`);
  u.searchParams.set('where', `OBJECTID>${last}`); u.searchParams.set('outFields', '*'); u.searchParams.set('returnGeometry', 'false');
  u.searchParams.set('orderByFields', 'OBJECTID'); u.searchParams.set('resultRecordCount', String(size)); u.searchParams.set('f', 'json');
  const url = u.toString(); const at = new Date().toISOString();
  const { res, ct, buf, body } = await get(url);
  const feats = body.features ?? [];
  const n = String(pages).padStart(5, '0');
  writeFileSync(`${out}/pages/${n}.json.gz`, gzipSync(buf));
  appendFileSync(`${out}/receipts.ndjson`, JSON.stringify({ page: pages, url, fetched_at: at, status: res.status, content_type: ct, bytes: buf.length, sha256: createHash('sha256').update(buf).digest('hex'), rows: feats.length, first_oid: feats[0]?.attributes.OBJECTID ?? null, last_oid: feats.at(-1)?.attributes.OBJECTID ?? null, exceeded: !!body.exceededTransferLimit }) + '\n');
  for (const f of feats) gz.write(JSON.stringify({ attributes: f.attributes, request_url: url }) + '\n');
  rows += feats.length; pages++;
  if (!feats.length) break;
  last = feats.at(-1).attributes.OBJECTID;
  if (pages % 25 === 0) console.error(`${pages} pages, ${rows} rows, last OBJECTID ${last}`);
  await sleep(delay);
}
gz.end(); await new Promise((r) => rowsOut.on('close', r));
console.log(JSON.stringify({ layer, pages, rows, last_oid: last, finished_at: new Date().toISOString() }));
