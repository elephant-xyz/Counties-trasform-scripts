#!/usr/bin/env node
// v5 build preparation (no network). Writes repair/maricopa-az-permits-v5/derived/:
//   address-points-parcels.ndjson.gz  one line per county address point (GIO/PermittingSupport/MapServer/0, source/county-address-points/pages):
//                                     [PropertyFullStreetAddress, PropertyCity (upper), parcel] ; parcel = the single Secured Master parcel polygon that
//                                     contains the point, null when none, "*" when several
//   spatial-lookup.json               {"lat,lon": FolioKey} for the points of the v5 coordinate sources (Scottsdale My_Neighborhood permits, Mesa
//                                     inspections, County Permit History points): point inside exactly one Secured Master parcel polygon
//   spatial-shared-coords.json        ["lat,lon", ...] coordinates that more than 3 distinct addresses share (Scottsdale / Mesa; the county points have no address)
// Parcel polygons: repair/maricopa-az/source/prepared/geom.parquet (as v4 spatial-join-v4.mjs). Usage: node prep-v5.mjs
import { createRequire } from 'node:module';
import { createReadStream, createWriteStream, writeFileSync, readdirSync, readFileSync, mkdirSync, rmSync } from 'node:fs';
import { createGunzip, gzipSync } from 'node:zlib';
import { createInterface } from 'node:readline';
const R = process.env.COUNTY_REPAIR_JOB_DIR;
const require = createRequire(import.meta.url);
const { DuckDBInstance } = await import(require.resolve('@duckdb/node-api'));
const V5 = `${R}/repair/maricopa-az-permits-v5`, OUT = `${V5}/derived`, TMP = `${OUT}/tmp`;
mkdirSync(TMP, { recursive: true });
async function* rows(f) { for await (const l of createInterface({ input: createReadStream(f).pipe(createGunzip()), crlfDelay: Infinity })) if (l) yield JSON.parse(l); }
const log = (m) => console.error(new Date().toISOString(), m);
const c = await (await DuckDBInstance.create(':memory:')).connect();
await c.run('load spatial');
await c.run(`create table pg as select replace(APN,'-','') apn, ST_GeomFromGeoJSON(gj) g from read_parquet('${R}/repair/maricopa-az/source/prepared/geom.parquet') where replace(APN,'-','') in (select FolioKey from read_parquet('${R}/repair/maricopa-az/source/prepared/secured.parquet'))`);
log('parcel polygons loaded');

// ---- v5 coordinate sources
const pts = new Map(); const addrs = new Map();
const put = (lat, lon, addr) => { const a = Number(lat), b = Number(lon); if (!Number.isFinite(a) || !Number.isFinite(b) || !a || !b) return; const k = `${a},${b}`; pts.set(k, [a, b]); if (addr !== undefined) (addrs.get(k) ?? addrs.set(k, new Set()).get(k)).add(String(addr ?? '').toUpperCase().replace(/\s+/g, ' ').trim()); };
for await (const r of rows(`${V5}/source/scottsdale-my-neighborhood-permits/rows.ndjson.gz`)) put(r.geometry?.y, r.geometry?.x, r.attributes.address);
for await (const r of rows(`${V5}/source/mesa-inspections-cu25/rows.ndjson.gz`)) put(r.attributes.latitude, r.attributes.longitude, r.attributes.address_line1);
for await (const r of rows(`${V5}/source/county-permit-history-point/rows.ndjson.gz`)) put(r.geometry?.y, r.geometry?.x);
writeFileSync(`${TMP}/points.json`, JSON.stringify([...pts].map(([k, [a, b]]) => ({ k, lat: a, lon: b }))));
await c.run(`create table p as select k, ST_Point(lon, lat) g from read_json('${TMP}/points.json')`);
const res = (await c.runAndReadAll('select k, list(distinct apn) a from p join pg on ST_Contains(pg.g, p.g) group by k')).getRowObjectsJS();
const lookup = {}; let multi = 0;
for (const r of res) { if (r.a.length === 1) lookup[r.k] = r.a[0]; else multi++; }
const shared = [...addrs].filter(([, s]) => s.size > 3).map(([k]) => k);
writeFileSync(`${OUT}/spatial-lookup.json`, JSON.stringify(lookup)); writeFileSync(`${OUT}/spatial-shared-coords.json`, JSON.stringify(shared));
log(JSON.stringify({ coords: pts.size, in_one_parcel: Object.keys(lookup).length, in_several: multi, shared_by_more_than_3_addresses: shared.length }));

// ---- county address points
const w = createWriteStream(`${TMP}/ap.ndjson`); const ap = []; let n = 0;
for (const f of readdirSync(`${V5}/source/county-address-points/pages`).sort()) {
  let buf = '';
  for (const r of JSON.parse(readFileSync(`${V5}/source/county-address-points/pages/${f}`, 'utf8')).features) {
    const a = r.attributes, g = r.geometry; if (!g || !a.PropertyFullStreetAddress) continue;
    ap.push([a.PropertyFullStreetAddress, (a.PropertyCity ?? '').toUpperCase()]); buf += JSON.stringify({ i: n++, lon: g.x, lat: g.y }) + '\n';
  }
  if (!w.write(buf)) await new Promise((r) => w.once('drain', r));
}
await new Promise((r) => w.end(r));
log(`address points with address and geometry: ${n}`);
await c.run(`create table a as select i, ST_Point(lon, lat) g from read_json('${TMP}/ap.ndjson', format='newline_delimited', columns={i:'INTEGER', lon:'DOUBLE', lat:'DOUBLE'})`);
const hit = (await c.runAndReadAll('select i, list(distinct apn) a from a join pg on ST_Contains(pg.g, a.g) group by i')).getRowObjectsJS();
const par = new Array(n).fill(null); let one = 0, several = 0;
for (const r of hit) { if (r.a.length === 1) { par[Number(r.i)] = r.a[0]; one++; } else { par[Number(r.i)] = '*'; several++; } }
const chunks = []; let buf = [];
for (let i = 0; i < n; i++) { buf.push(JSON.stringify([ap[i][0], ap[i][1], par[i]])); if (buf.length === 100000) { chunks.push(gzipSync(buf.join('\n') + '\n')); buf = []; } }
if (buf.length) chunks.push(gzipSync(buf.join('\n') + '\n'));
writeFileSync(`${OUT}/address-points-parcels.ndjson.gz`, Buffer.concat(chunks));
rmSync(TMP, { recursive: true, force: true });
log(JSON.stringify({ address_points: n, in_one_parcel: one, in_several: several, in_none: n - one - several }));
