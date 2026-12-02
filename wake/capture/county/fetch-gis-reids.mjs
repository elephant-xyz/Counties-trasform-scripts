#!/usr/bin/env node
// PIN_NUM -> REID of every polygon in Wake GIS Property/Parcels/MapServer/0 (attributes only, no
// geometry), so the assessor additions are decided against the polygons' REIDs as the earlier county build did.
// One request at a time, 1.5 s apart, ordered by OBJECTID; stops on 403, HTML or a challenge.
// usage: node fetch-gis-reids.mjs <out-dir>
import { createHash } from 'node:crypto';
import { writeFileSync, mkdirSync, appendFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const out = process.argv[2];
mkdirSync(`${out}/pages`, { recursive: true });
const base = 'https://maps.wakegov.com/arcgis/rest/services/Property/Parcels/MapServer/0/query';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const size = 2000; let offset = 0; let rows = 0; let page = 0;
const tsv = `${out}/pin-reid.tsv`; writeFileSync(tsv, '');
for (;;) {
  const u = new URL(base);
  Object.entries({ where: '1=1', outFields: 'OBJECTID,PIN_NUM,REID', returnGeometry: 'false', orderByFields: 'OBJECTID', resultOffset: String(offset), resultRecordCount: String(size), f: 'json' })
    .forEach(([k, v]) => u.searchParams.set(k, v));
  let res, body, tries = 0;
  for (;;) {
    const at = new Date().toISOString();
    try { res = await fetch(u, { headers: { 'User-Agent': 'county-data-client/1.0' }, signal: AbortSignal.timeout(120_000) }); body = Buffer.from(await res.arrayBuffer()); }
    catch (e) { res = { status: 0, headers: new Map() }; body = Buffer.from(String(e)); }
    const rec = { url: u.toString(), fetched_at: at, status: res.status, content_type: res.headers.get?.('content-type') ?? null, bytes: body.length, sha256: createHash('sha256').update(body).digest('hex') };
    appendFileSync(`${out}/requests.ndjson`, JSON.stringify(rec) + '\n');
    if (res.status === 403 || /^\s*</.test(body.subarray(0, 50).toString())) throw new Error(`stop: ${res.status} / HTML at offset ${offset}`);
    if (res.status === 200) break;
    if (++tries > 3) throw new Error(`stop: ${res.status} at offset ${offset} after retries`);
    await sleep(30_000 * tries);
  }
  const j = JSON.parse(body);
  if (j.error) throw new Error(`stop: ArcGIS error ${JSON.stringify(j.error)}`);
  writeFileSync(`${out}/pages/${String(page).padStart(4, '0')}.json.gz`, gzipSync(body));
  appendFileSync(tsv, j.features.map((f) => `${f.attributes.OBJECTID}\t${f.attributes.PIN_NUM ?? ''}\t${f.attributes.REID ?? ''}`).join('\n') + (j.features.length ? '\n' : ''));
  rows += j.features.length; page++; offset += j.features.length;
  if (!j.features.length || (!j.exceededTransferLimit && j.features.length < size)) break;
  await sleep(1500);
}
console.log(JSON.stringify({ pages: page, rows }));
