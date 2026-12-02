// Point-in-parcel lookup for the v4 coordinate sources (Mesa permit submittals, Phoenix planning permits layer).
// {"lat,lon": FolioKey} only where exactly one Secured Master parcel polygon (prepared/geom.parquet) contains the point and
// the coordinate is not shared by more than 3 distinct addresses. Keys are JS String(Number(lat)) + ',' + String(Number(lon)),
// the transform's ll() form. Usage: node spatial-join-v4.mjs <out-dir>
import { createRequire } from 'node:module';
import { createReadStream, writeFileSync } from 'node:fs';
import { createGunzip } from 'node:zlib';
import { createInterface } from 'node:readline';
const R = process.env.COUNTY_REPAIR_JOB_DIR;
const require = createRequire(import.meta.url);
const { DuckDBInstance } = await import(require.resolve('@duckdb/node-api'));
const out = process.argv[2];
const V4 = `${R}/repair/maricopa-az-permits-v4/source`;
const pts = new Map(); const addrs = new Map();
async function* rows(f) { for await (const l of createInterface({ input: createReadStream(f).pipe(createGunzip()), crlfDelay: Infinity })) if (l) yield JSON.parse(l); }
const put = (lat, lon, addr) => { const a = Number(lat), b = Number(lon); if (!Number.isFinite(a) || !Number.isFinite(b) || !a || !b) return; const k = `${a},${b}`; pts.set(k, [a, b]); (addrs.get(k) ?? addrs.set(k, new Set()).get(k)).add(String(addr ?? '').toUpperCase().trim()); };
for await (const r of rows(`${V4}/mesa-submittals-kg7m/rows.ndjson.gz`)) put(r.attributes.latitiude, r.attributes.longitude, r.attributes.permit_address);
for await (const r of rows(`${V4}/phoenix-planning-permit-layer/rows.ndjson.gz`)) put(r.geometry?.y, r.geometry?.x, r.attributes.STREET_FULL_NAME);
const keep = [...pts].filter(([k]) => addrs.get(k).size <= 3);
const tmp = `${out}/points.json`; writeFileSync(tmp, JSON.stringify(keep.map(([k, [a, b]]) => ({ k, lat: a, lon: b }))));
const c = await (await DuckDBInstance.create(':memory:')).connect();
await c.run('load spatial');
await c.run(`create table pg as select replace(APN,'-','') apn, ST_GeomFromGeoJSON(gj) g from read_parquet('${R}/repair/maricopa-az/source/prepared/geom.parquet') where replace(APN,'-','') in (select FolioKey from read_parquet('${R}/repair/maricopa-az/source/prepared/secured.parquet'))`);
await c.run(`create table p as select k, ST_Point(lon, lat) g from read_json('${tmp}')`);
const res = (await c.runAndReadAll(`select k, list(distinct apn) a from p join pg on ST_Contains(pg.g, p.g) group by k`)).getRowObjectsJS();
const lookup = {}; let multi = 0;
for (const r of res) { if (r.a.length === 1) lookup[r.k] = r.a[0]; else multi++; }
writeFileSync(`${out}/spatial-lookup.json`, JSON.stringify(lookup));
console.log(JSON.stringify({ coords: pts.size, kept_after_shared_address_guard: keep.length, in_one_parcel: Object.keys(lookup).length, in_several: multi }));
