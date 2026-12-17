// Rebuild Seed (address, parcel) and the property entity for properties not yet in v4
// from the county group's CLI-exported tables, and prove each against published CIDs:
// the Seed root must hash to the property CID, the property entity to the county's cid.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { jsonCid } from './cidlib.mjs';
const [W] = process.argv.slice(2);
const linked = JSON.parse(fs.readFileSync(`${W}/work/linked.json`));
const v4 = new Set(fs.readFileSync(`${W}/work/v4.jsonl`, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l).property_cid));
const relinked = JSON.parse(fs.readFileSync(`${W}/work/relinked.json`));
const need = [...new Set([...linked, ...relinked].map(r => r.property_cid))].filter(c => !v4.has(c));
console.error('v4 props', v4.size, 'new props needed', need.length);
fs.writeFileSync(`${W}/work/need.csv`, 'property_cid\n' + need.join('\n') + '\n');
const q = (sql) => JSON.parse(execFileSync('duckdb', ['-json', '-c', sql], { maxBuffer: 1 << 30 }).toString() || '[]');
const N = `read_csv('${W}/work/need.csv')`;
const addr = q(`select a.* exclude (data_group_cid) from '${W}/ct/address.parquet' a join ${N} n using (property_cid)`);
const parc = q(`select a.* exclude (data_group_cid) from '${W}/ct/parcel.parquet' a join ${N} n using (property_cid)`);
const prop = q(`select a.* exclude (data_group_cid) from '${W}/ct/property.parquet' a join ${N} n using (property_cid)`);
const ALWAYS = new Set(['number_of_units', 'property_usage_type', 'property_legal_description_text', 'subdivision', 'parcel_identifier', 'property_type', 'request_identifier', 'source_http_request']);
const clean = (row, always = new Set()) => {
  const o = {};
  for (const [k, v] of Object.entries(row)) {
    if (k === 'cid' || k === 'property_cid') continue;
    if (v === null && !always.has(k)) continue;
    o[k] = (k === 'source_http_request' && typeof v === 'string') ? JSON.parse(v) : v;
  }
  return o;
};
const out = {}; let bad = 0;
const by = (rows) => Object.fromEntries(rows.map(r => [r.property_cid, r]));
const A = by(addr), P = by(parc), R = by(prop);
const SEED_ADDR_KEYS = ['country_code', 'request_identifier', 'source_http_request', 'state_code', 'unnormalized_address'];
for (const pc of need) {
  const a0 = clean(A[pc]); const a = {}; for (const k of SEED_ADDR_KEYS) if (a0[k] !== undefined) a[k] = a0[k];
  const p = clean(P[pc]);
  const relCid = jsonCid({ from: { '/': jsonCid(a) }, to: { '/': jsonCid(p) } });
  const seedCid = jsonCid({ label: 'Seed', relationships: { address_has_parcel: { '/': relCid } } });
  const pe = clean(R[pc], ALWAYS);
  const ok1 = seedCid === pc, ok2 = jsonCid(pe) === R[pc].cid;
  if (!ok1 || !ok2) { bad++; if (bad < 5) console.error('mismatch', pc, ok1, ok2, JSON.stringify(a0)); continue; }
  out[pc] = { address: a, parcel: p, property: pe };
}
fs.writeFileSync(`${W}/work/county_new.json`, JSON.stringify(out));
console.error('rebuilt', Object.keys(out).length, 'mismatches', bad);
