// Rebuild the Seed address block of new PINs from Wake County's Parcels layer (ArcGIS Hub cached CSV of
// maps.wake.gov Property/Parcels/MapServer/0), exactly as transforms/wake-nc/transform.mjs composes it, and keep it
// only when its CID equals the address CID of the published county archive (address_has_parcel.from_cid).
// PINs whose rebuilt address does not match are written to <out mismatch file> for a gateway fetch.
// Usage: node seed-from-hub.mjs <pins file> <hub parcels.csv> <mismatch file>
import { readFileSync, writeFileSync, existsSync, mkdirSync, createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { createHash } from 'node:crypto';
import { base32 } from './carlib.mjs';
const HERE = import.meta.dirname, TB = `${HERE}/..`, CACHE = `${TB}/work/seed-cache`; mkdirSync(CACHE, { recursive: true });
const [pinsFile, csv, mismatchFile] = process.argv.slice(2);
const canon = (v) => (Array.isArray(v) ? '[' + v.map(canon).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}' : JSON.stringify(v));
const cidOf = (o) => 'b' + base32(Buffer.concat([Buffer.from([0x01, 0xa9, 0x02, 0x12, 0x20]), createHash('sha256').update(canon(o)).digest()]));
const str = (v) => (v == null ? null : String(v).replace(/\s+/g, ' ').trim() || null);
function parseLine(line) { const out = []; let cur = '', q = false; for (let i = 0; i < line.length; i++) { const c = line[i]; if (q) { if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; } else if (c === '"') q = true; else if (c === ',') { out.push(cur); cur = ''; } else cur += c; } out.push(cur); return out; }
const want = new Map(readFileSync(pinsFile, 'utf8').split('\n').filter(Boolean).map((l) => l.split(' ')).filter(([p]) => !existsSync(`${CACHE}/${p}.json`)));
const parcel = new Map(); for (const l of readFileSync(`${TB}/work/published/county-tables/parcel.ndjson`, 'utf8').split('\n')) if (l) { const r = JSON.parse(l); if (want.has(r.parcel_identifier)) parcel.set(r.parcel_identifier, r); }
const ahp = new Map(); for (const l of readFileSync(`${TB}/work/published/county-tables/address_has_parcel.ndjson`, 'utf8').split('\n')) if (l) { const r = JSON.parse(l); ahp.set(r.property_cid, r.from_cid); }
let hdr = null; const res = { wanted: want.size, matched: 0, mismatched: 0, not_in_hub: 0 }; const found = new Set(); const mism = [];
for await (const line0 of createInterface({ input: createReadStream(csv), crlfDelay: Infinity })) {
  const line = hdr ? line0 : line0.replace(/^﻿/, '');
  const f = parseLine(line); if (!hdr) { hdr = Object.fromEntries(f.map((k, i) => [k, i])); continue; }
  const pin = f[hdr.PIN_NUM]; if (!want.has(pin) || found.has(pin)) continue;
  const pr = parcel.get(pin); const base = { source_http_request: JSON.parse(pr.source_http_request), request_identifier: pr.request_identifier };
  const street = str(f[hdr.SITE_ADDRESS]), city = str(f[hdr.CITY_DECODE]), zip = str(f[hdr.ZIPNUM]);
  const address = { ...base,
    unnormalized_address: street ? [street, city, ['NC', zip].filter(Boolean).join(' ')].filter(Boolean).join(', ') : null,
    ...(street ? { state_code: 'NC', country_code: 'US' } : {}), ...(street && city && /^[A-Z\s\-']+$/.test(city) ? { city_name: city } : {}),
    ...(street && zip && /^\d{5}$/.test(zip) ? { postal_code: zip } : {}), ...(city ? { municipality_name: city } : {}) };
  const pcid = want.get(pin); const expect = ahp.get(pcid); const got = cidOf(address);
  if (got === expect) { found.add(pin); res.matched++; writeFileSync(`${CACHE}/${pin}.json`, JSON.stringify({ pin, property_cid: pcid, address_cid: got, address, rebuilt_from: 'hub parcels CSV (maps.wake.gov Property/Parcels/MapServer/0, Hub cache Last-Modified 2026-11-20)' })); }
  else { found.add(pin); res.mismatched++; mism.push(`${pin} ${pcid}`); }
}
for (const [p, c] of want) if (!found.has(p)) { res.not_in_hub++; mism.push(`${p} ${c}`); }
writeFileSync(mismatchFile, mism.join('\n') + (mism.length ? '\n' : ''));
console.log(JSON.stringify(res));
