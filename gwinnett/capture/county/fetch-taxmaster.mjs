#!/usr/bin/env node
// Resumable pager for the Gwinnett GIS Tax Master table (MapServer/9). One file per 2,000-row
// page under <out>/page-<offset>.json, each holding { request, response }: the exact request
// (method, url, multiValueQueryString) that fetched it. Existing complete pages are skipped.
// Sequential, one request at a time, with a pause between pages.
// Usage: node fetch-taxmaster.mjs <out-dir>
import { existsSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
const URL_BASE = 'https://gis3.gwinnettcounty.com/mapvis/rest/services/GISDataBrowser/GC_Parcel/MapServer/9/query';
const out = process.argv[2]; mkdirSync(out, { recursive: true });
const PAGE = 2000;
const countRes = await (await fetch(`${URL_BASE}?where=1%3D1&returnCountOnly=true&f=json`)).json();
const total = countRes.count; console.log(`total ${total}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (let off = 0; off < total; off += PAGE) {
  const f = `${out}/page-${String(off).padStart(7, '0')}.json`;
  if (existsSync(f)) { try { const j = JSON.parse(readFileSync(f, 'utf8')); if (j.response?.features?.length) continue; } catch {} }
  const mv = { where: ['1=1'], outFields: ['*'], orderByFields: ['OBJECTID ASC'], resultOffset: [String(off)], resultRecordCount: [String(PAGE)], returnGeometry: ['false'], f: ['json'] };
  const qs = new URLSearchParams(Object.entries(mv).map(([k, v]) => [k, v[0]])).toString();
  let body, tries = 0;
  for (;;) {
    try {
      const r = await fetch(`${URL_BASE}?${qs}`);
      if (r.status === 403 || r.status === 429) { console.log(`HTTP ${r.status} at ${off}; stopping`); process.exit(2); }
      const ct = r.headers.get('content-type') || '';
      const txt = await r.text();
      if (!ct.includes('json') && !txt.startsWith('{')) { console.log(`non-JSON at ${off} (possible challenge); stopping`); process.exit(2); }
      body = JSON.parse(txt);
      if (body.error) throw new Error(JSON.stringify(body.error));
      break;
    } catch (e) { if (++tries > 6) { console.log(`failed at ${off}: ${e.message}`); process.exit(1); } await sleep(5000 * tries); }
  }
  writeFileSync(f, JSON.stringify({ request: { method: 'GET', url: URL_BASE, multiValueQueryString: mv }, fetched_at: new Date().toISOString(), response: body }));
  console.log(`page ${off} rows ${body.features.length} exceeded=${body.exceededTransferLimit ?? false}`);
  await sleep(1000);
}
console.log('done');
