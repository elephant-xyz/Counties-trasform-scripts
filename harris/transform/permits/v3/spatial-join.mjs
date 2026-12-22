#!/usr/bin/env node
// Point-in-polygon join of issuer permit points (ArcGIS rows.ndjson.gz with geometry in EPSG:4326) to HCAD
// parcel polygons (repair/harris-tx/source/full/parcels.ndjson.gz, from HCAD Parcels.zip, already reprojected
// to EPSG:4326 by the County group). A point joins when it falls inside the polygons of exactly one HCAD
// account (hcad_num); inside none -> no_parcel; inside several accounts (stacked / overlapping) -> ambiguous.
// Streaming: points are gridded in memory; polygons are streamed once (even-odd ray test, holes already dropped
// by the County extract, so a point in a hole would count as inside: rare, reported as-is).
// Output: <out> ndjson.gz lines { src, oid, acct | null, reason }  (src = the folder name, oid = OBJECTID).
// Usage: node spatial-join.mjs <parcels.ndjson.gz> <out.ndjson.gz> <src-name>=<rows.ndjson.gz> [...]
import { createReadStream, writeFileSync, readFileSync } from 'node:fs';
import { createGunzip, gzipSync, gunzipSync } from 'node:zlib';
import { createInterface } from 'node:readline';
const [parcels, out, ...srcs] = process.argv.slice(2);
const CELL = 0.002; const ck = (x, y) => `${Math.floor(x / CELL)}|${Math.floor(y / CELL)}`;
const grid = new Map(); const pts = []; // {src, oid, x, y, hits:Set}
for (const s of srcs) {
  const [name, file] = s.split('=');
  const buf = gunzipSync(readFileSync(file), { maxOutputLength: 2 ** 32 - 1 });
  let n = 0;
  for (let i = 0; i < buf.length;) {
    let e = buf.indexOf(10, i); if (e < 0) e = buf.length; const l = buf.toString('utf8', i, e); i = e + 1; if (!l) continue;
    const r = JSON.parse(l); const g = r.geometry; const a = r.attributes;
    const oid = a.OBJECTID ?? a.OBJECTID_1;
    if (!g || !Number.isFinite(g.x) || !Number.isFinite(g.y) || g.x > -90 || g.x < -100) { pts.push({ src: name, oid, none: true }); continue; }
    const p = { src: name, oid, x: g.x, y: g.y, hits: null }; pts.push(p); n++;
    const k = ck(g.x, g.y); (grid.get(k) ?? grid.set(k, []).get(k)).push(p);
  }
  console.error(name, 'points with geometry', n);
}
function inRing(x, y, ring) {
  let ins = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) ins = !ins;
  }
  return ins;
}
let np = 0;
const rl = createInterface({ input: createReadStream(parcels).pipe(createGunzip()), crlfDelay: Infinity });
for await (const l of rl) {
  if (!l) continue; const r = JSON.parse(l); const acct = r.hcad_num; if (!acct) continue; np++;
  for (const poly of r.polygons ?? []) {
    let minx = 1e9, miny = 1e9, maxx = -1e9, maxy = -1e9;
    for (const [x, y] of poly) { if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y; }
    for (let cx = Math.floor(minx / CELL); cx <= Math.floor(maxx / CELL); cx++) for (let cy = Math.floor(miny / CELL); cy <= Math.floor(maxy / CELL); cy++) {
      const c = grid.get(`${cx}|${cy}`); if (!c) continue;
      for (const p of c) if (p.x >= minx && p.x <= maxx && p.y >= miny && p.y <= maxy && inRing(p.x, p.y, poly)) (p.hits ??= new Set()).add(acct);
    }
  }
  if (np % 200000 === 0) console.error('parcels', np);
}
const tally = {}; const lines = [];
for (const p of pts) {
  let acct = null, reason;
  if (p.none) reason = 'no_geometry'; else if (!p.hits) reason = 'no_parcel'; else if (p.hits.size > 1) reason = 'ambiguous'; else { acct = [...p.hits][0]; reason = 'one_parcel'; }
  tally[`${p.src}:${reason}`] = (tally[`${p.src}:${reason}`] ?? 0) + 1;
  lines.push(JSON.stringify({ src: p.src, oid: p.oid, acct, reason, ...(reason === 'ambiguous' ? { n: p.hits.size } : {}) }));
}
writeFileSync(out, gzipSync(lines.join('\n') + '\n'));
console.log(JSON.stringify({ parcels: np, points: pts.length, tally }, null, 1));
