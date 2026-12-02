// v3: decide parcel links for permits that carry no PIN, from Track D's report-only match results (read-only input:
// track-d/check1/permit_link_results.csv.gz; normalized address keys from track-d/scripts/addrkey.py, point-in-polygon
// with the smallest containing polygon, both against the county superset keys track-d/work/county_keys.csv).
// Approved rule (2026-11-26), STRICT, Apex in:
//   point sources (wake_county, raleigh_trade, apex_co): link only when address match and point-in-polygon give the
//     same PIN (verdict "agree"); reject point-only, address-only, conflicts, multi-PIN address matches, no match.
//   address-only sources (holly_springs monthly no-PIN, hs_solar): accept only an address match to exactly one property,
//     or to one PIN shared by several properties (condo), linked at parcel level.
//   The linked PIN must be a parcel of the PUBLISHED county group; otherwise counted and skipped.
// Output: work/links-v3.json { source: { permitKey: { pin, method } } } and work/links-v3-summary.json
import { readFileSync, writeFileSync, createReadStream } from 'node:fs';
import { createGunzip } from 'node:zlib'; import { createInterface } from 'node:readline';
const TB = `${import.meta.dirname}/..`, TD = `${TB}/../track-d`;
const published = new Set(readFileSync(`${TB}/work/published/county-tables/parcel.ndjson`, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).parcel_identifier));
const POINT = new Set(['wake_county', 'raleigh_trade', 'apex_co']), ADDR = new Set(['holly_springs', 'hs_solar']);
const links = {}, sum = {}; let hdr = null;
const t = (src, k) => { const s = (sum[src] ??= { candidates: 0, linked: 0, rejected: {} }); if (k) s.rejected[k] = (s.rejected[k] ?? 0) + 1; return s; };
// parse the CSV properly (one permit key holds a quoted newline)
const rows = []; { const txt = await new Promise((res) => { const ch = []; createReadStream(`${TD}/check1/permit_link_results.csv.gz`).pipe(createGunzip()).on('data', (c) => ch.push(c)).on('end', () => res(Buffer.concat(ch).toString('utf8'))); });
  let row = [], cur = '', q = false; for (let i = 0; i < txt.length; i++) { const c = txt[i]; if (q) { if (c === '"') { if (txt[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; } else if (c === '"') q = true; else if (c === ',') { row.push(cur); cur = ''; } else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; } else if (c !== '\r') cur += c; }
  if (cur || row.length) { row.push(cur); rows.push(row); } }
hdr = Object.fromEntries(rows[0].map((k, i) => [k, i]));
for (const f of rows.slice(1)) {
  const g = (k) => f[hdr[k]]; const permit = g('permit').trim(); const src = g('source'), cohort = g('cohort'); if (cohort !== 'nopin') continue;
  const verdict = g('verdict'), addrCls = g('addr_cls'), addrPin = g('addr_pin'), pipCls = g('pip_cls');
  const s = t(src); s.candidates++;
  let pin = null, method = null, reason = null;
  if (POINT.has(src)) {
    if (verdict === 'agree') { pin = addrPin; method = `address+point agree (address ${addrCls}, polygon ${pipCls})`; }
    else reason = verdict === 'pip_only' ? `point_only (address ${addrCls})` : verdict === 'addr_only' ? `address_only (${pipCls})` : verdict === 'conflict' ? 'address_point_conflict' : `no_match (address ${addrCls}, ${pipCls})`;
  } else if (ADDR.has(src)) {
    if (verdict === 'addr_only' && (addrCls === 'unique' || addrCls === 'one_pin_multi_property')) { pin = addrPin; method = `address only (${addrCls})`; }
    else reason = `no_single_address_match (${addrCls})`;
  } else continue;
  if (pin && !published.has(pin)) { reason = 'linked_pin_not_in_published_county_group (Track A superset only)'; pin = null; }
  if (!pin) { t(src, reason); continue; }
  s.linked++; (links[src] ??= {})[permit] = { pin, method };
}
writeFileSync(`${TB}/work/links-v3.json`, JSON.stringify(links));
writeFileSync(`${TB}/work/links-v3-summary.json`, JSON.stringify(sum, null, 1));
console.log(JSON.stringify(sum, null, 1));
