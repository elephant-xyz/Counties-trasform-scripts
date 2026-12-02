#!/usr/bin/env node
// One GET of a Wake Tax Administration real estate extract by direct URL, with a receipt in the
// shape assessor.mjs reads (<zip>.receipt.json: request.url, headers, fetched_at, status, bytes, sha256).
// usage: node fetch-extract.mjs <MMDDYYYY> <out-dir>
import { createHash } from 'node:crypto';
import { writeFileSync, mkdirSync, existsSync } from 'node:fs';

const [day, out] = process.argv.slice(2);
const url = `https://services.wake.gov/realdata_extracts/RealEstData${day}.zip`;
mkdirSync(out, { recursive: true });
const file = `${out}/RealEstData${day}.zip`;
if (existsSync(file)) throw new Error(`${file} exists; never overwrite a received file`);
const fetched_at = new Date().toISOString();
const res = await fetch(url, { headers: { 'User-Agent': 'county-data-client/1.0' }, signal: AbortSignal.timeout(600_000) });
const headers = Object.fromEntries(res.headers);
const body = Buffer.from(await res.arrayBuffer());
const sha256 = createHash('sha256').update(body).digest('hex');
const receipt = { request: { method: 'GET', url }, fetched_at, completed_at: new Date().toISOString(), status: res.status, headers, bytes: body.length, sha256 };
const ok = res.status === 200 && body.subarray(0, 2).toString() === 'PK';
if (ok) { writeFileSync(file, body); writeFileSync(`${file}.receipt.json`, JSON.stringify(receipt, null, 2) + '\n'); }
else writeFileSync(`${out}/failed-${day}-${Date.now()}.receipt.json`, JSON.stringify({ ...receipt, body_head: body.subarray(0, 300).toString('latin1') }, null, 2) + '\n');
console.log(JSON.stringify({ ok, ...receipt }));
process.exit(ok ? 0 : 1);
