// node relink-address-points.mjs : technique 7 test. v4 permits left unjoined (join-only/unjoined.ndjson.gz) are matched by normalised full
// address (transform fullAddrKey) to the county address point layer (GIO/PermittingSupport/MapServer/0) inside the issuer's postal cities;
// every matching point must fall inside the same single Secured Master parcel polygon. Counts NEW parcels vs v4.
import { createRequire } from 'node:module';
import { createReadStream, writeFileSync } from 'node:fs';
import { createGunzip, gzipSync } from 'node:zlib';
import { createInterface } from 'node:readline';
const R = process.env.COUNTY_REPAIR_JOB_DIR;
const require = createRequire(import.meta.url);
const { DuckDBInstance } = await import(require.resolve('@duckdb/node-api'));
const { fullAddrKey } = await import(new URL('../maricopa-az-permits-v4/transform.mjs', import.meta.url).href);
const SCR = process.env.MARICOPA_SCRATCH_DIR;
const V5 = R + '/repair/maricopa-az-permits-v5';
const lines = (f) => createInterface({ input: createReadStream(f).pipe(createGunzip()), crlfDelay: Infinity });
const CITIES = [[/^Phoenix/, ['PHOENIX', 'LAVEEN']], [/^Mesa/, ['MESA']], [/^Scottsdale/, ['SCOTTSDALE']], [/^Gilbert/, ['GILBERT']], [/^Peoria/, ['PEORIA']], [/^Chandler/, ['CHANDLER']], [/^Tempe/, ['TEMPE']],
  [/^Glendale/, ['GLENDALE', 'PEORIA', 'PHOENIX']], [/^Avondale/, ['AVONDALE', 'GOODYEAR', 'LITCHFIELD PARK', 'TOLLESON', 'PHOENIX', 'LAVEEN']], [/^Surprise/, ['SURPRISE']], [/^Buckeye/, ['BUCKEYE']], [/^Goodyear/, ['GOODYEAR']]];
const key = (s) => { try { return fullAddrKey(s); } catch { return null; } };
const idx = new Map(); let np = 0;
const { readdirSync, readFileSync } = await import('node:fs');
for (const f of readdirSync(`${V5}/source/county-address-points/pages`).sort()) for (const r of JSON.parse(readFileSync(`${V5}/source/county-address-points/pages/${f}`, 'utf8')).features) { const a = r.attributes, g = r.geometry; if (!g || !a.PropertyFullStreetAddress) continue; const k = key(a.PropertyFullStreetAddress); if (!k) continue; np++; (idx.get(k) ?? idx.set(k, []).get(k)).push([g.x, g.y, (a.PropertyCity ?? '').toUpperCase()]); }
console.error('address points indexed', np, 'keys', idx.size);
const clean = (city, s) => { let t = String(s ?? '').toUpperCase(); if (/^Chandler/.test(city)) t = t.split(',')[0]; t = t.replace(/\s+(PEORIA|GLENDALE|SUN CITY|PHOENIX|GOODYEAR|SURPRISE|TEMPE)\s+\d{5}.*$/, ''); const m = t.match(/^(\d+)\s+(.*)\s+\1$/); if (m) t = `${m[1]} ${m[2]}`; return t.replace(/\s+/g, ' ').trim(); };
const recs = []; const stat = {};
for await (const l of lines(`${R}/repair/maricopa-az-permits-v4/join-only/unjoined.ndjson.gz`)) { if (!l) continue; const r = JSON.parse(l); const s = (stat[r.city] ??= { unjoined: 0, with_address: 0, key_in_points: 0, linked: 0 }); s.unjoined++; if (!r.address) continue; s.with_address++;
  const k = key(clean(r.city, r.address)); const cand = k && idx.get(k); if (!cand) continue; const cs = CITIES.find(([re]) => re.test(r.city))?.[1]; const pts = cs ? cand.filter((c) => cs.includes(c[2])) : cand; if (!pts.length) continue; s.key_in_points++; recs.push({ i: recs.length, city: r.city, permit: r.permit, address: r.address, pts }); }
writeFileSync(`${SCR}/relink-pts.json`, JSON.stringify(recs.flatMap((r) => r.pts.map((p) => ({ i: r.i, lon: p[0], lat: p[1] })))));
const c = await (await DuckDBInstance.create(':memory:')).connect();
for (const q of ['load spatial', `create table pts as select i, ST_Point(lon, lat) g from read_json('${SCR}/relink-pts.json')`, `create table pg as select apn, wkb g from read_parquet('${SCR}/parcels-geom.parquet')`]) await c.run(q);
const hit = new Map((await c.runAndReadAll('select i, count(*) n, count(pg.apn) inp, list(distinct pg.apn) a from pts left join pg on ST_Contains(pg.g, pts.g) group by i')).getRowObjectsJS().map((x) => [Number(x.i), x]));
const have = new Set((await c.runAndReadAll(`select distinct parcel_identifier p from read_parquet('${R}/repair/maricopa-az-permits-v4/convert-full/tables/parcel/*.parquet')`)).getRowObjectsJS().map((r) => r.p));
const cityOf = new Map((await c.runAndReadAll(`select FolioKey, upper(coalesce(SitusCity,'(none)')) c from read_parquet('${R}/repair/maricopa-az/source/prepared/secured.parquet')`)).getRowObjectsJS().map((r) => [r.FolioKey, r.c]));
const out = []; const newP = new Set(); const allP = new Set(); const newBySrc = {}; const newByCity = {};
for (const r of recs) { const h = hit.get(r.i); if (!h || h.a.length !== 1 || Number(h.inp) < Number(h.n) || !cityOf.has(h.a[0])) continue; const p = h.a[0]; stat[r.city].linked++; allP.add(p); out.push({ city: r.city, permit: r.permit, address: r.address, parcel: p, new: !have.has(p) });
  if (!have.has(p) && !newP.has(p)) { newP.add(p); newBySrc[r.city] = (newBySrc[r.city] ?? 0) + 1; newByCity[cityOf.get(p)] = (newByCity[cityOf.get(p)] ?? 0) + 1; } }
const res = { method: 'unjoined v4 permit address == county address point(s) in issuer postal cities; all points in one Secured Master parcel', permits_linked: out.length, distinct_parcels: allP.size, new_parcels: newP.size, coverage_points_county: +(100 * newP.size / cityOf.size).toFixed(3), new_by_source: newBySrc, new_by_situs_city: newByCity, by_source: stat };
writeFileSync(`${V5}/join/relink-address-points.join-stats.json`, JSON.stringify(res, null, 1)); writeFileSync(`${V5}/join/relink-address-points.joined.ndjson.gz`, gzipSync(out.map((o) => JSON.stringify(o)).join('\n') + '\n'));
console.log(JSON.stringify(res, null, 1));
