#!/usr/bin/env node
// TWDB water-well reports (twdb-harris.ndjson.gz, from twdb-extract.py) -> HCAD account by point in parcel.
// A well links when its CoordDDLat/CoordDDLong falls inside the polygons of exactly one HCAD account
// (repair/harris-tx/source/full/parcels.ndjson.gz, EPSG:4326) AND is at least 5 m from that polygon's edge,
// and the account is on real_acct.txt. Wells marked KnownLocationError = Yes and wells whose datum is NAD27
// (not shifted; ~20-40 m off in Harris) are not linked. Inside none / several accounts -> left out.
// Output: <out.ndjson.gz> lines { tracking, acct | null, reason, edge_m }
// Usage: node twdb-link.mjs <parcels.ndjson.gz> <real_acct.txt> <twdb-harris.ndjson.gz> <out.ndjson.gz>
import { createReadStream, readFileSync, writeFileSync } from 'node:fs';
import { createGunzip, gunzipSync, gzipSync } from 'node:zlib';
import { createInterface } from 'node:readline';
const [parcels, realAcct, wells, out] = process.argv.slice(2);
const MIN_EDGE_M = 5; const CELL = 0.002; const ck = (x, y) => `${Math.floor(x / CELL)}|${Math.floor(y / CELL)}`;
const live = new Set();
{ const rl = createInterface({ input: createReadStream(realAcct, { encoding: 'latin1' }), crlfDelay: Infinity }); let h = true;
  for await (const l of rl) { if (h) { h = false; continue; } const a = l.split('\t')[0]?.trim(); if (/^\d{13}$/.test(a)) live.add(a); } }
const pts = []; const grid = new Map();
for (const l of gunzipSync(readFileSync(wells)).toString('utf8').split('\n')) {
  if (!l) continue; const r = JSON.parse(l);
  const p = { tracking: r.WellReportTrackingNumber, y: Number(r.CoordDDLat), x: Number(r.CoordDDLong), hits: new Map() };
  if (r.KnownLocationError === 'Yes') p.reason = 'known_location_error';
  else if (r.HorizontalDatumType === 'NAD27') p.reason = 'datum_nad27';
  else if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || p.x === 0 || p.y === 0) p.reason = 'no_coordinates';
  else if (p.x > 0) p.x = -p.x; // a few reports print west longitude unsigned
  pts.push(p); if (p.reason) continue;
  if (p.x < -96.2 || p.x > -94.8 || p.y < 29.4 || p.y > 30.3) { p.reason = 'outside_harris_extent'; continue; }
  const k = ck(p.x, p.y); (grid.get(k) ?? grid.set(k, []).get(k)).push(p);
}
function inRing(x, y, ring) {
  let ins = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) ins = !ins;
  }
  return ins;
}
// distance in metres from (x,y) to the ring's edges (local equirectangular projection)
function edgeM(x, y, ring) {
  const ky = 111320, kx = 111320 * Math.cos((y * Math.PI) / 180); let best = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const ax = (ring[j][0] - x) * kx, ay = (ring[j][1] - y) * ky, bx = (ring[i][0] - x) * kx, by = (ring[i][1] - y) * ky;
    const dx = bx - ax, dy = by - ay; const L = dx * dx + dy * dy;
    let t = L ? -(ax * dx + ay * dy) / L : 0; t = Math.max(0, Math.min(1, t));
    const d = Math.hypot(ax + t * dx, ay + t * dy); if (d < best) best = d;
  }
  return best;
}
const rl = createInterface({ input: createReadStream(parcels).pipe(createGunzip()), crlfDelay: Infinity });
for await (const l of rl) {
  if (!l) continue; const r = JSON.parse(l); const acct = r.hcad_num; if (!acct) continue;
  for (const poly of r.polygons ?? []) {
    let minx = 1e9, miny = 1e9, maxx = -1e9, maxy = -1e9;
    for (const [x, y] of poly) { if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y; }
    for (let cx = Math.floor(minx / CELL); cx <= Math.floor(maxx / CELL); cx++) for (let cy = Math.floor(miny / CELL); cy <= Math.floor(maxy / CELL); cy++) {
      const c = grid.get(`${cx}|${cy}`); if (!c) continue;
      for (const p of c) if (p.x >= minx && p.x <= maxx && p.y >= miny && p.y <= maxy && inRing(p.x, p.y, poly)) {
        const d = edgeM(p.x, p.y, poly); p.hits.set(acct, Math.max(p.hits.get(acct) ?? 0, d));
      }
    }
  }
}
const tally = {}; const lines = [];
for (const p of pts) {
  let acct = null, reason = p.reason, edge = null;
  if (!reason) {
    if (!p.hits.size) reason = 'no_parcel';
    else if (p.hits.size > 1) reason = 'several_accounts';
    else { const [[a, d]] = [...p.hits]; edge = Math.round(d * 10) / 10;
      if (d < MIN_EDGE_M) reason = 'within_5m_of_edge'; else if (!live.has(a)) reason = 'account_not_in_real_acct'; else { acct = a; reason = 'one_parcel'; } }
  }
  tally[reason] = (tally[reason] ?? 0) + 1;
  lines.push(JSON.stringify({ tracking: p.tracking, acct, reason, edge_m: edge }));
}
writeFileSync(out, gzipSync(lines.join('\n') + '\n'));
console.log(JSON.stringify({ wells: pts.length, tally }));
