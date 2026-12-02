// v5 copy of v4 evaljoin.mjs: NEW is counted against repair/maricopa-az-permits-v4/convert-full/tables/parcel (739,295).
// node evaljoin.mjs <records.ndjson.gz> <out-prefix> [--no-spatial]
// record: {id, apn?, line?, unit?, zip?, cities?: [..]|null, lat?, lon?, date?}
// Join order as transform.mjs: exact APN in Secured Master; else full-line address (fullAddrKey, issuer postal cities, ZIP agreeing; address_building);
// else point inside exactly one Secured Master parcel polygon. Counts NEW parcels vs repair/maricopa-az-permits-v4/convert-full/tables/parcel.
import { createRequire } from 'node:module';
import { createReadStream, writeFileSync } from 'node:fs';
import { createGunzip, gzipSync } from 'node:zlib';
import { createInterface } from 'node:readline';
const R = process.env.COUNTY_REPAIR_JOB_DIR;
const require = createRequire(import.meta.url);
const { DuckDBInstance } = await import(require.resolve('@duckdb/node-api'));
const { fullAddrKey } = await import(new URL('../maricopa-az-permits-v4/transform.mjs', import.meta.url).href);
const [inFile, outPrefix, ...flags] = process.argv.slice(2);
const SCR = process.env.MARICOPA_SCRATCH_DIR;
const c = await (await DuckDBInstance.create(':memory:')).connect();
const sec = (await c.runAndReadAll(`select FolioKey, SitusAddress, upper(SitusCity) SitusCity, SitusPostalCode from read_parquet('${R}/repair/maricopa-az/source/prepared/secured.parquet')`)).getRowObjectsJS();
const cityOf = new Map(sec.map((r) => [r.FolioKey, r.SitusCity ?? '(none)']));
const have = new Set((await c.runAndReadAll(`select distinct parcel_identifier p from read_parquet('${R}/repair/maricopa-az-permits-v4/convert-full/tables/parcel/*.parquet')`)).getRowObjectsJS().map((r) => r.p));
const fullIdx = new Map();
for (const r of sec) { const a = r.SitusAddress?.trim(); if (!a || a === 'N/A') continue; const k = fullAddrKey(a); if (!k) continue; const z = String(r.SitusPostalCode ?? '').match(/^(\d{5})/)?.[1] ?? null; (fullIdx.get(k) ?? fullIdx.set(k, []).get(k)).push([r.FolioKey, r.SitusCity, z]); }
const SUFFIX_ABBR = new Set(['ST','AVE','DR','RD','LN','BLVD','CT','CIR','PL','PKWY','TRL','HWY','FWY','EXPY','TER','SQ','XING','CV','PT','RDG','MT','HOLW','GLN','HTS','VW','VIS','BND','CRK','MDW','MDWS','SPGS','PLZ','ALY','CTR','WAY','LOOP','RUN','PASS','PATH','ROW','WALK']);
const stripUnit = (k) => { const t = k.split(' '); return t.length > 3 && /\d/.test(t.at(-1)) && SUFFIX_ABBR.has(t.at(-2)) ? t.slice(0, -1).join(' ') : null; };
const pick = (cands, cities, zip) => new Set(cands.filter(([, ci, z]) => (!cities || cities.has(ci)) && (!zip || !z || z === zip)).map((x) => x[0]));
function addrJoin(line, unit, zip, cities) {
  const z = String(zip ?? '').match(/^\s*(\d{5})/)?.[1] ?? null;
  let k; try { k = fullAddrKey(line, unit); } catch { k = null; }
  if (!k) return [null, 'address_unparsable_or_blank'];
  const cand = fullIdx.get(k);
  if (cand) { const fs = pick(cand, cities, z); if (fs.size === 1) return [[...fs][0], 'address']; return [null, fs.size ? 'address_on_several_parcels' : 'address_only_in_other_city']; }
  const ul = stripUnit(k); if (ul) { const cb = fullIdx.get(ul); if (cb) { const fs = pick(cb, cities, z); if (fs.size === 1) return [[...fs][0], 'address_building']; } }
  return [null, 'address_not_in_secured_master'];
}
const recs = [];
for await (const l of createInterface({ input: createReadStream(inFile).pipe(createGunzip()), crlfDelay: Infinity })) if (l) recs.push(JSON.parse(l));
const out = []; const why = {}; const needPt = [];
for (const r of recs) {
  const a = r.apn ? String(r.apn).toUpperCase().replace(/[\s-]/g, '') : null;
  if (a && cityOf.has(a)) { out.push([r, a, 'apn']); continue; }
  const cities = r.cities ? new Set(r.cities) : null;
  const [p, how] = r.line ? addrJoin(r.line, r.unit, r.zip, cities) : [null, 'no_address'];
  if (p) { out.push([r, p, how]); continue; }
  if (!flags.includes('--no-spatial') && Number.isFinite(+r.lat) && Number.isFinite(+r.lon) && +r.lat && +r.lon) { needPt.push([r, how]); continue; }
  why[how] = (why[how] ?? 0) + 1; out.push([r, null, how]);
}
if (needPt.length) {
  const f = `${SCR}/pts-${process.pid}.json`;
  writeFileSync(f, JSON.stringify(needPt.map(([r], i) => ({ i, lat: +r.lat, lon: +r.lon }))));
  const q = `load spatial;
create table pts as select i, ST_Point(lon, lat) g from read_json('${f}');
create table pg as select apn, wkb g from read_parquet('${SCR}/parcels-geom.parquet');
select i, list(distinct apn) a from pts join pg on ST_Contains(pg.g, pts.g) group by i`;
  const stmts = q.split(';\n'); for (const s of stmts.slice(0, -1)) await c.run(s);
  const hit = new Map((await c.runAndReadAll(stmts.at(-1))).getRowObjectsJS().map((x) => [Number(x.i), x.a]));
  needPt.forEach(([r, how], i) => { const a = hit.get(i); if (a && a.length === 1) out.push([r, a[0], 'spatial']); else { const w = a ? 'point_in_several_parcels' : 'point_in_no_parcel'; why[w] = (why[w] ?? 0) + 1; out.push([r, null, `${how}/${w}`]); } });
}
const byHow = {}; const parcels = new Set(); const newP = new Set(); const newByCity = {};
for (const [, p, how] of out) { if (!p) continue; byHow[how] = (byHow[how] ?? 0) + 1; parcels.add(p); if (!have.has(p)) { if (!newP.has(p)) newByCity[cityOf.get(p)] = (newByCity[cityOf.get(p)] ?? 0) + 1; newP.add(p); } }
const stats = { input: inFile, records: recs.length, joined: out.filter((x) => x[1]).length, joined_by: byHow, unjoined_reasons: why, distinct_parcels: parcels.size, new_parcels: newP.size, new_parcels_by_situs_city: Object.fromEntries(Object.entries(newByCity).sort((a, b) => b[1] - a[1])), coverage_points_county: +(100 * newP.size / cityOf.size).toFixed(3), secured_master_parcels: cityOf.size };
writeFileSync(`${outPrefix}.join-stats.json`, JSON.stringify(stats, null, 1));
writeFileSync(`${outPrefix}.joined.ndjson.gz`, gzipSync(out.map(([r, p, how]) => JSON.stringify({ id: r.id, parcel: p, how, new: p ? !have.has(p) : null })).join('\n') + '\n'));
console.log(JSON.stringify(stats, null, 1));
