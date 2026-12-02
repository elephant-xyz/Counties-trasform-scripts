// Measure parcels reached by new sources vs the v2 parcel set. Usage: node measure-new.mjs
// (reads source/snellville/permits-raw.ndjson, county permits-raw parcel_not_on_roll rows, roll; prints JSON)
import { readFileSync, existsSync } from 'node:fs';
import { addrKey } from '../gwinnett-ga-permits-v3/transform.mjs';
const REPAIR = process.env.GWINNETT_REPAIR_DIR, SRC = `${REPAIR}/gwinnett-ga-permits-v3/source`;
const v2 = new Set(readFileSync(`${SRC}/v2-parcels.txt`, 'utf8').split('\n').filter(Boolean));
const lines = readFileSync(`${REPAIR}/gwinnett-ga/source/xlsx/2026 Property Ownership.tsv`, 'utf8').split('\n');
const H = lines[0].split('\t'); const iPin = H.indexOf('PIN'), iSt = H.indexOf('PROPERTYSTREET'), iD = H.indexOf('DISTNUM');
const roll = new Set(); const idx = {}; const add = (c, k, pin) => { idx[c] ??= new Map(); (idx[c].get(k) ?? idx[c].set(k, new Set()).get(k)).add(pin); };
const CITY = (d) => (/^10[ES]?$/.test(d) ? 'snellville' : null);
for (const l of lines.slice(1)) { const f = l.split('\t'); const pin = f[iPin]?.trim(); if (!pin) continue; roll.add(pin); const k = addrKey(f[iSt]); if (!k) continue; add('county', k, pin); const c = CITY((f[iD] ?? '').trim()); if (c) add(c, k, pin); }
const res = {};
const measure = (name, rows, city, getAddr) => {
  const pins = new Set(); const why = {};
  for (const r of rows) { const k = addrKey(getAddr(r)); const h = k ? idx[city]?.get(k) : null; const w = !k ? 'unparsable' : !h ? 'not_on_roll' : h.size > 1 ? 'several' : 'ok'; why[w] = (why[w] ?? 0) + 1; if (w === 'ok') pins.add([...h][0]); }
  res[name] = { rows: rows.length, why, parcels: pins.size, new_vs_v2: [...pins].filter((p) => !v2.has(p)).length };
  return pins;
};
const snv = existsSync(`${SRC}/snellville/permits-raw.ndjson`) ? readFileSync(`${SRC}/snellville/permits-raw.ndjson`, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
measure('snellville', snv.filter((r) => !/^SIGN|^ZONING|^SAFETY|^TEMP USE|^ADM VAR|^BOA|^SUP|^OPEN REC|^MENU/.test(r.type_code ?? '')), 'snellville', (r) => r.address);
const county = [];
for (const f of ['unincorporated-archive/permits-raw.ndjson', 'unincorporated-2022/permits-raw.ndjson']) for (const l of readFileSync(`${SRC}/${f}`, 'utf8').split('\n')) if (l) { const p = JSON.parse(l); if (p.parcel && !roll.has(`R${p.parcel}`)) county.push(p); }
measure('county_parcel_not_on_roll_address_fallback', county, 'county', (r) => r.address_city);
console.log(JSON.stringify(res, null, 1));
