#!/usr/bin/env node
// v4 research: measure extra linking rules for permits already on disk (v3 sources), nothing is published.
// Rules, each accepted only on exactly one roll parcel:
//  exact   : addrKey county-wide (v3 rule)
//  loose   : looseKey (directionals dropped, text after suffix cut) county-wide
//  zip     : looseKey on several parcels, exactly one in the permit's ZIP
//  unit    : address names a unit and the roll has that house number + street + unit on one parcel
//  edit1   : same house number, loose street at edit distance 1, same ZIP when the permit prints one, one candidate
// Truth check: ACA rows whose case number is in the weekly reports with a printed PARCEL # on the roll.
// Usage: node measure-linking.mjs  -> JSON on stdout, new parcel lists under work/
import { readFileSync, readdirSync, existsSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { addrKey, looseKey } from '../gwinnett-ga-permits-v3/transform.mjs';
const REPAIR = process.env.GWINNETT_REPAIR_DIR, V3 = `${REPAIR}/gwinnett-ga-permits-v3/source`, WORK = `${REPAIR}/gwinnett-ga-permits-v4/work`;
const have = new Set(readFileSync(`${WORK}/have-parcels.txt`, 'utf8').split('\n').filter(Boolean));
const lines = readFileSync(`${REPAIR}/gwinnett-ga/source/xlsx/2026 Property Ownership.tsv`, 'utf8').split('\n');
const H = lines[0].split('\t'); const iPin = H.indexOf('PIN'), iSt = H.indexOf('PROPERTYSTREET'), iZ = H.indexOf('PROPERTYZip'), iD = H.indexOf('DISTNUM');
const roll = new Map(); const X = new Map(), L = new Map(), U = new Map(), N = new Map();
const add = (m, k, v) => (m.get(k) ?? m.set(k, new Set()).get(k)).add(v);
const unitOf = (s) => { const m = String(s).toUpperCase().match(/\s(?:APT|UNIT|STE|SUITE|#)\s*[:#]?\s*([A-Z0-9-]+)\s*$/); return m ? m[1].replace(/^0+/, '') : null; };
for (const l of lines.slice(1)) { const f = l.split('\t'); const pin = f[iPin]?.trim(); if (!pin) continue; const zip = (f[iZ] ?? '').trim().slice(0, 5); roll.set(pin, { zip, d: (f[iD] ?? '').trim() });
  const k = addrKey(f[iSt]); if (k) add(X, k, pin); const lk = looseKey(f[iSt]); if (lk) { add(L, lk, pin); const [n, st] = lk.split('|'); (N.get(n) ?? N.set(n, new Map()).get(n)).set(st, L.get(lk)); const u = unitOf(f[iSt]); if (u) add(U, `${lk}|${u}`, pin); } }
const lev1 = (a, b) => { if (a === b) return false; if (Math.abs(a.length - b.length) > 1) return false; let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++; return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i); };
export function link(addr) {
  const street = String(addr ?? '').split(',')[0]; const zip = String(addr ?? '').match(/\b(3\d{4})\b\s*$/)?.[1] ?? null;
  const k = addrKey(street); if (!k) return [null, 'unparsable'];
  const x = X.get(k); if (x?.size === 1) return [[...x][0], 'exact'];
  const lk = looseKey(street); if (!lk) return [null, 'unparsable'];
  const u = unitOf(street); if (u) { const h = U.get(`${lk}|${u}`); if (h?.size === 1) return [[...h][0], 'unit']; }
  const h = L.get(lk);
  if (h?.size === 1) return [[...h][0], 'loose'];
  if (h && zip) { const z = [...h].filter((p) => roll.get(p).zip === zip); if (z.length === 1) return [z[0], 'zip']; }
  if (h) return [null, 'several'];
  const [n, st] = lk.split('|'); const cands = []; for (const [s2, set] of N.get(n) ?? []) if (st.length >= 6 && lev1(st, s2)) for (const p of set) if (!zip || roll.get(p).zip === zip) cands.push(p);
  if (cands.length === 1) return [cands[0], 'edit1'];
  return [null, cands.length ? 'edit1_several' : 'not_on_roll'];
}
if (process.argv[1] === import.meta.filename) {
  // weekly reports: case -> printed parcel on roll (truth)
  const truth = new Map(); const countyRows = [];
  for (const f of ['unincorporated-archive/permits-raw.ndjson', 'unincorporated-2022/permits-raw.ndjson']) for (const l of readFileSync(`${V3}/${f}`, 'utf8').split('\n')) if (l) { const p = JSON.parse(l); const pin = p.parcel ? `R${String(p.parcel).trim()}` : null; if (p.case_number && pin && roll.has(pin)) truth.set(p.case_number, pin); else countyRows.push(p); }
  const res = { truth_check: {}, aca: {}, other: {} };
  const T = (how, ok) => { const t = (res.truth_check[how] ??= { n: 0, agree: 0 }); t.n++; if (ok) t.agree++; };
  const sets = {}; const S = (name) => (sets[name] ??= new Set());
  const statusClass = (s) => (/Issued|Final/i.test(s ?? '') ? 'issued' : /^Closed$/i.test(s ?? '') ? 'closed' : /^Expired$/i.test(s ?? '') ? 'expired' : /^(Renewed|Extended|Completed|Reopened|Fire Certificate.*|Fire Transfer CO|Pending Certificate Issuance)$/i.test(s ?? '') ? 'other_active' : 'not_a_permit');
  const seen = new Set(); const tally = {};
  for (const y of readdirSync(`${V3}/aca/grid`).filter((x) => /^\d{4}$/.test(x)).sort()) for (const f of readdirSync(`${V3}/aca/grid/${y}`).filter((x) => x.endsWith('.ndjson.gz')).sort()) {
    let txt; try { txt = gunzipSync(readFileSync(`${V3}/aca/grid/${y}/${f}`)).toString('utf8'); } catch { continue; } // file being written by the running collector
    for (const l of txt.split('\n')) { if (!l) continue; let r; try { r = JSON.parse(l); } catch { continue; } if (!r.case_number || seen.has(r.case_number)) continue; seen.add(r.case_number);
      const sc = statusClass(r.status); const reg = /Registration/i.test(r.record_type ?? '');
      const [pin, how] = link(r.address);
      if (truth.has(r.case_number)) { if (pin) T(how, pin === truth.get(r.case_number)); continue; }
      const key = `${reg ? 'registration' : sc}|${how}`; tally[key] = (tally[key] ?? 0) + 1;
      if (pin && !reg && sc !== 'not_a_permit') { S(`aca_${sc}_${how}`).add(pin); S(`aca_${sc}_all`).add(pin); }
    } }
  res.aca.rows = seen.size; res.aca.tally = Object.fromEntries(Object.entries(tally).sort());
  // other v3 unjoined rows (county reports, Lilburn, Peachtree Corners, Snellville) from the published run's unjoined file
  for (const l of gunzipSync(readFileSync(`${REPAIR}/gwinnett-ga-permits-v3/convert-full/unjoined.ndjson.gz`)).toString('utf8').split('\n')) { if (!l) continue; const r = JSON.parse(l); if (r.jurisdiction === 'unincorporated-aca') continue;
    const [pin, how] = link(r.address); const k = `${r.jurisdiction}|${how}`; res.other[k] = (res.other[k] ?? 0) + 1; if (pin) S(`other_${r.jurisdiction}`).add(pin); }
  const newOf = (set, base) => [...set].filter((p) => !base.has(p));
  res.sets = {}; for (const [k, s] of Object.entries(sets)) res.sets[k] = { parcels: s.size, new_vs_published: newOf(s, have).length };
  // cumulative, in the order they would be adopted
  const cum = new Set(have); res.cumulative = [];
  const step = (label, names) => { const before = cum.size; for (const n of names) for (const p of sets[n] ?? []) cum.add(p); res.cumulative.push({ step: label, new_parcels: cum.size - before, total: cum.size, pct: +(100 * cum.size / roll.size).toFixed(2) }); };
  step('ACA issued (CO/CC Issued, Issued): loose key', ['aca_issued_exact', 'aca_issued_loose']);
  step('ACA issued: unit + zip + edit1', ['aca_issued_unit', 'aca_issued_zip', 'aca_issued_edit1']);
  step('other v3 unjoined rows (county reports, Lilburn, PTC, Snellville) with the same rules', Object.keys(sets).filter((k) => k.startsWith('other_')));
  step('ACA status Closed (all rules)', ['aca_closed_all']);
  step('ACA status Renewed/Extended/Completed/fire certificates (all rules)', ['aca_other_active_all']);
  step('ACA status Expired (all rules)', ['aca_expired_all']);
  const byD = {}; for (const p of cum) if (!have.has(p)) { const d = roll.get(p)?.d ?? '?'; byD[d] = (byD[d] ?? 0) + 1; } res.new_by_district = Object.fromEntries(Object.entries(byD).sort((a, b) => b[1] - a[1]).slice(0, 15));
  writeFileSync(`${WORK}/linking-new-parcels.txt`, [...cum].filter((p) => !have.has(p)).join('\n') + '\n');
  console.log(JSON.stringify(res, null, 1));
}
