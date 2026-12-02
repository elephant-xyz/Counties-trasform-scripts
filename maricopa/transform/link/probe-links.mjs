// Probe extra link rules on Maricopa unjoined permits; counts permits and NEW parcels per rule. Read-only.
import { DuckDBInstance } from '@duckdb/node-api';
import { readFileSync, readdirSync } from 'node:fs'; import { gunzipSync } from 'node:zlib';
const R = process.env.COUNTY_REPAIR_JOB_DIR;
const { fullAddrKey } = await import(new URL('../maricopa-az-permits-v3/transform.mjs', import.meta.url).href);
const c = await (await DuckDBInstance.create(':memory:')).connect();
const sec = (await c.runAndReadAll(`select FolioKey, SitusAddress, SitusCity, SitusPostalCode from read_parquet('${R}/repair/maricopa-az/source/prepared/secured.parquet')`)).getRowObjectsJS();
const have = new Set((await c.runAndReadAll(`select distinct parcel_identifier p from read_parquet('${R}/repair/maricopa-az-permits-v3/convert-full/tables/parcel/*.parquet')`)).getRowObjectsJS().map((r) => r.p));
console.log('secured', sec.length, 'parcels with permits', have.size);
const add = (m, k, v) => (m.get(k) ?? m.set(k, new Set()).get(k)).add(v);
const DIRW = new Set(['N','S','E','W','NE','NW','SE','SW']);
const SUF = new Set(['ST','AVE','DR','RD','LN','BLVD','CT','CIR','PL','PKWY','TRL','HWY','WAY','LOOP','TER','PLZ','PASS','PATH','RUN','ROW','WALK','XING','SQ','CV']);
// bare key: house number + street words without directions, suffix and unit
function bare(line) { const k = fullAddrKey(line); if (!k) return null; let t = k.split(' '); const n = t.shift();
  if (t.length > 1 && /\d/.test(t.at(-1)) && SUF.has(t.at(-2))) t.pop(); // unit after suffix
  t = t.filter((w) => !DIRW.has(w)); if (t.length > 1 && SUF.has(t.at(-1))) t.pop(); return t.length ? `${n} ${t.join(' ')}` : null; }
const bareIdx = new Map(), baseIdx = new Map(), cityOf = new Map(), streets = new Map();
for (const r of sec) {
  cityOf.set(r.FolioKey, (r.SitusCity ?? '').toUpperCase());
  const b = bare(r.SitusAddress); if (b) { add(bareIdx, b, r.FolioKey); const [n, ...s] = b.split(' '); add(streets, n, s.join(' ')); }
  const m = String(r.FolioKey).match(/^(\d{8})/); if (m) add(baseIdx, m[1], r.FolioKey);
}
const lev1 = (a, b) => { if (a === b) return false; if (Math.abs(a.length - b.length) > 1) return false; let i = 0, j = 0, e = 0;
  while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; continue; } if (++e > 1) return false; if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; } }
  return e + (a.length - i) + (b.length - j) <= 1; };
const dir = `${R}/repair/maricopa-az-permits-v3/parts`; const seen = new Set(); const rows = [];
for (const p of readdirSync(dir)) { if (!p.startsWith('part-') || p.endsWith('.json')) continue;
  for (const l of gunzipSync(readFileSync(`${dir}/${p}/unjoined.ndjson.gz`)).toString().split('\n')) { if (!l) continue; const x = JSON.parse(l); if (seen.has(x.permit)) continue; seen.add(x.permit); rows.push(x); } }
console.log('unjoined unique', rows.length);
const stat = {}; const newP = {}; const T = (rule, city, f) => { const k = rule; stat[k] ??= { permits: 0, parcels: new Set(), newParcels: new Set() }; stat[k].permits++; stat[k].parcels.add(f); if (!have.has(f)) stat[k].newParcels.add(f); };
for (const x of rows) {
  const apn = String(x.parcel ?? '').toUpperCase().replace(/[\s-]/g, '');
  const b = bare(x.address);
  // R1 bare address (no directions / suffix / unit), unique county-wide
  if (b) { const s = bareIdx.get(b); if (s?.size === 1) { T('R1 bare address unique county-wide', x.city, [...s][0]); continue; } }
  // R2 retired APN: same book-map-parcel base, one current parcel; or several and the bare address picks one
  const m = apn.match(/^(\d{8})/);
  if (m && baseIdx.has(m[1])) { const s = baseIdx.get(m[1]);
    if (s.size === 1) { T('R2 retired APN, one parcel on same base', x.city, [...s][0]); continue; }
    if (b) { const hits = [...s].filter((f) => bareIdx.get(b)?.has(f)); if (hits.length === 1) { T('R2b retired APN base + address', x.city, hits[0]); continue; } } }
  // R3 street name off by one letter, same house number, unique
  if (b) { const [n, ...st] = b.split(' '); const sn = st.join(' '); const cands = [...(streets.get(n) ?? [])].filter((s2) => lev1(sn, s2));
    if (cands.length === 1) { const s = bareIdx.get(`${n} ${cands[0]}`); if (s?.size === 1) { T('R3 street edit distance 1', x.city, [...s][0]); continue; } } }
}
let tp = 0; const allNew = new Set();
for (const [k, v] of Object.entries(stat)) { console.log(k, 'permits', v.permits, 'parcels', v.parcels.size, 'NEW parcels', v.newParcels.size); tp += v.permits; v.newParcels.forEach((p) => allNew.add(p)); }
console.log('TOTAL permits', tp, 'NEW parcels', allNew.size, '=', (allNew.size / 1740734 * 100).toFixed(2), 'points');
