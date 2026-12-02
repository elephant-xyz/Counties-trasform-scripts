// Fill work/seed-cache from a local county CAR instead of the gateway (same cache format as fetch-seeds.mjs).
// The county superset CAR (track-a/out3) keeps every published county record unchanged, so the published Seed address
// block of each PIN is in it under the same CID. Each block is re-hashed and must equal the address CID that the
// published county table address_has_parcel gives for that property.
// Usage: node seeds-from-car.mjs <pins file: "PIN property_cid" lines> <county.car> <car-root>
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { readCar, base32 } from './carlib.mjs';
const TB = `${import.meta.dirname}/..`, CACHE = `${TB}/work/seed-cache`;
const [file, car, root] = process.argv.slice(2);
const ahp = new Map(); for (const l of readFileSync(`${TB}/work/published/county-tables/address_has_parcel.ndjson`, 'utf8').split('\n')) if (l) { const x = JSON.parse(l); ahp.set(x.property_cid, x.from_cid); }
const want = new Map(); // address cid -> [[pin, pcid]]
for (const l of readFileSync(file, 'utf8').split('\n')) { if (!l) continue; const [pin, pcid] = l.split(' '); if (existsSync(`${CACHE}/${pin}.json`)) continue; const a = ahp.get(pcid); if (!a) throw new Error(`no address_has_parcel for ${pin}`); (want.get(a) ?? want.set(a, []).get(a)).push([pin, pcid]); }
console.error('to extract', [...want.values()].reduce((s, v) => s + v.length, 0));
const cidRaw = (buf) => 'b' + base32(Buffer.concat([Buffer.from([0x01, 0xa9, 0x02, 0x12, 0x20]), createHash('sha256').update(buf).digest()]));
let n = 0;
for (const b of readCar(car)) {
  const ps = want.get(b.cid); if (!ps) continue;
  if (cidRaw(b.data) !== b.cid) throw new Error(`block ${b.cid} hash mismatch`);
  for (const [pin, pcid] of ps) { writeFileSync(`${CACHE}/${pin}.json`, JSON.stringify({ pin, property_cid: pcid, address_cid: b.cid, address: JSON.parse(b.data.toString()), url: `car:${root}`, fetched_at: new Date().toISOString() })); n++; }
  want.delete(b.cid);
}
console.log(JSON.stringify({ extracted: n, not_found: [...want.values()].flat().length }));
