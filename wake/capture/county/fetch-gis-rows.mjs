#!/usr/bin/env node
// One query of Wake GIS Property/Parcels/MapServer/0 for a list of PINs, in the request shape the published
// fetch used (f=geojson, outFields=*, outSR=4326, returnGeometry=true, ordered by OBJECTID).
// Writes rows.ndjson (feature + source_url, as transform.mjs reads) and a receipt.
// usage: node fetch-gis-rows.mjs <pins.txt> <out-dir>
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const [pinsFile, out] = process.argv.slice(2);
const pins = readFileSync(pinsFile, 'utf8').split('\n').map((s) => s.trim()).filter(Boolean);
if (!pins.every((p) => /^\d{10}$/.test(p))) throw new Error('bad PIN');
mkdirSync(out, { recursive: true });
const u = new URL('https://maps.wakegov.com/arcgis/rest/services/Property/Parcels/MapServer/0/query');
Object.entries({ where: `PIN_NUM IN (${pins.map((p) => `'${p}'`).join(',')})`, outFields: '*', returnGeometry: 'true', outSR: '4326', orderByFields: 'OBJECTID', f: 'geojson' })
  .forEach(([k, v]) => u.searchParams.set(k, v));
const fetched_at = new Date().toISOString();
const res = await fetch(u, { headers: { 'User-Agent': 'county-data-client/1.0' }, signal: AbortSignal.timeout(120_000) });
const body = Buffer.from(await res.arrayBuffer());
const sha256 = createHash('sha256').update(body).digest('hex');
const receipt = { request: { method: 'GET', url: u.toString() }, layer: 'https://maps.wakegov.com/arcgis/rest/services/Property/Parcels/MapServer/0', fetched_at, completed_at: new Date().toISOString(), status: res.status, headers: Object.fromEntries(res.headers), bytes: body.length, sha256,
  network_note: 'Fetched through the user-enabled US VPN; the Wake hosts time out from non-US egress.' };
writeFileSync(`${out}/response.geojson`, body);
writeFileSync(`${out}/response.geojson.receipt.json`, JSON.stringify(receipt, null, 2) + '\n');
if (res.status !== 200 || /^\s*</.test(body.subarray(0, 50).toString())) { console.log(JSON.stringify({ ok: false, status: res.status })); process.exit(1); }
const j = JSON.parse(body);
if (j.error) { console.log(JSON.stringify({ ok: false, error: j.error })); process.exit(1); }
writeFileSync(`${out}/rows.ndjson`, j.features.map((feature) => JSON.stringify({ feature, source_url: u.toString() })).join('\n') + '\n');
console.log(JSON.stringify({ ok: true, status: res.status, bytes: body.length, sha256, features: j.features.length, exceededTransferLimit: j.exceededTransferLimit ?? j.properties?.exceededTransferLimit ?? false }));
