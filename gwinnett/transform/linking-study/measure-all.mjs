#!/usr/bin/env node
// v4 research, final measurement: v3 published parcels + (1) rows the running ACA collector added since the publish, old rule;
// (2) loose / zip / edit1 rules on the roll; (3) county Site Address Point layer (address -> PIN) for addresses the roll
// does not carry; (4) unit links through address points; (5) ACA statuses Closed / Expired; (6) septic record parcels.
// Every link needs exactly one roll parcel. Prints JSON; writes work/final-*.txt. Nothing is published.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { addrKey, looseKey } from '../gwinnett-ga-permits-v3/transform.mjs';
import { link } from './measure-linking.mjs';
const REPAIR = process.env.GWINNETT_REPAIR_DIR, V3 = `${REPAIR}/gwinnett-ga-permits-v3/source`, WORK = `${REPAIR}/gwinnett-ga-permits-v4/work`, SRC = `${REPAIR}/gwinnett-ga-permits-v4/source`;
const have = new Set(readFileSync(`${WORK}/have-parcels.txt`, 'utf8').split('\n').filter(Boolean));
const lines = readFileSync(`${REPAIR}/gwinnett-ga/source/xlsx/2026 Property Ownership.tsv`, 'utf8').split('\n');
const H = lines[0].split('\t'); const iPin = H.indexOf('PIN'), iD = H.indexOf('DISTNUM');
const iZ = H.indexOf('PROPERTYZip'); const zipOf = new Map(lines.slice(1).map((l) => l.split('\t')).map((f) => [f[iPin]?.trim(), (f[iZ] ?? '').trim().slice(0, 5)]));
const roll = new Map(lines.slice(1).map((l) => l.split('\t')).filter((f) => f[iPin]?.trim()).map((f) => [f[iPin].trim(), (f[iD] ?? '').trim()]));
// address points
const AP = new Map(), APU = new Map(); let apRows = 0, apOnRoll = 0;
const add = (m, k, v) => (m.get(k) ?? m.set(k, new Set()).get(k)).add(v);
const unitOf = (s) => { const m = String(s ?? '').toUpperCase().match(/(?:\s|,)(?:APT|UNIT|STE|SUITE|#)\s*[:#]?\s*([A-Z0-9-]+)\s*$/); return m ? m[1].replace(/^0+/, '') : null; };
for (const f of readdirSync(`${SRC}/gwinnett-site-address-points`).filter((x) => /^page-\d+\.json$/.test(x)).sort()) {
  const d = JSON.parse(readFileSync(`${SRC}/gwinnett-site-address-points/${f}`, 'utf8')); if (!d.features) throw new Error(`bad page ${f}`);
  for (const { attributes: a } of d.features) { apRows++; const pin = a.PIN ? `R${String(a.PIN).trim()}` : null; if (!pin || !roll.has(pin)) continue; apOnRoll++;
    const lk = looseKey(`${a.ADDRNUM ?? ''} ${a.FULLNAME ?? ''}`); if (!lk) continue; add(AP, lk, pin); const u = unitOf(a.FULLADDR); if (u) add(APU, `${lk}|${u}`, pin); } }
const apLink = (addr) => { const street = String(addr ?? '').split(',')[0]; const lk = looseKey(street); if (!lk) return [null, null];
  const u = unitOf(street) ?? unitOf(String(addr ?? '').split(',').slice(0, 2).join(',')); if (u) { const h = APU.get(`${lk}|${u}`); if (h?.size === 1) return [[...h][0], 'ap_unit']; }
  const h = AP.get(lk); if (h?.size !== 1) return [null, null]; const zip = String(addr ?? '').match(/\b(3\d{4})\b\s*$/)?.[1] ?? null; const pin = [...h][0]; return [pin, zip && zipOf.get(pin) === zip ? 'ap' : 'ap_zip_differs_or_absent']; };
const full = (addr) => { const [pin, how] = link(addr); if (pin) return [pin, how]; const [p2, h2] = apLink(addr); return p2 ? [p2, h2] : [null, how]; };
// truth
const truth = new Map(); const weekly = [];
for (const f of ['unincorporated-archive/permits-raw.ndjson', 'unincorporated-2022/permits-raw.ndjson']) for (const l of readFileSync(`${V3}/${f}`, 'utf8').split('\n')) if (l) { const p = JSON.parse(l); weekly.push(p); const pin = p.parcel ? `R${String(p.parcel).trim()}` : null; if (p.case_number && pin && roll.has(pin)) truth.set(p.case_number, pin); }
const res = { address_points: { rows: apRows, with_pin_on_roll: apOnRoll, distinct_keys: AP.size }, truth_check: {}, aca_tally: {}, sets: {} };
const T = (how, ok) => { const t = (res.truth_check[how] ??= { n: 0, agree: 0 }); t.n++; if (ok) t.agree++; };
const sets = {}; const S = (n) => (sets[n] ??= new Set());
const statusClass = (s) => (/Issued|Final/i.test(s ?? '') ? 'issued' : /^Closed$/i.test(s ?? '') ? 'closed' : /^Expired$/i.test(s ?? '') ? 'expired' : /^(Renewed|Extended|Completed|Reopened|Fire Certificate.*|Fire Transfer CO|Pending Certificate Issuance)$/i.test(s ?? '') ? 'other_active' : 'not_a_permit');
const seen = new Set(); const byYear = {};
for (const y of readdirSync(`${V3}/aca/grid`).filter((x) => /^\d{4}$/.test(x)).sort()) for (const f of readdirSync(`${V3}/aca/grid/${y}`).filter((x) => x.endsWith('.ndjson.gz')).sort()) {
  let txt; try { txt = gunzipSync(readFileSync(`${V3}/aca/grid/${y}/${f}`)).toString('utf8'); } catch { continue; }
  for (const l of txt.split('\n')) { if (!l) continue; let r; try { r = JSON.parse(l); } catch { continue; } if (!r.case_number || seen.has(r.case_number)) continue; seen.add(r.case_number);
    const sc = /Registration/i.test(r.record_type ?? '') ? 'registration' : statusClass(r.status);
    const [pin, how] = full(r.address);
    if (truth.has(r.case_number)) { if (pin) T(how, pin === truth.get(r.case_number)); const [ap] = apLink(r.address); if (ap) T('ap_applied_to_all_truth_rows', ap === truth.get(r.case_number)); continue; }
    const k = `${sc}|${how}`; res.aca_tally[k] = (res.aca_tally[k] ?? 0) + 1;
    if (!pin || sc === 'not_a_permit' || sc === 'registration') continue;
    S(`aca_${sc}_${how}`).add(pin); if (sc === 'issued') (byYear[y] ??= new Set()).add(pin);
    if (how !== 'ap_unit') { const [up, uh] = apLink(r.address); if (uh === 'ap_unit' && up !== pin) S(`unitlink_${sc}`).add(up); } } }
// weekly-report rows: unit links, and rows whose printed PIN is off the roll
for (const p of weekly) { const pin = p.parcel ? `R${String(p.parcel).trim()}` : null; const [up, uh] = apLink(p.address_city);
  if (pin && roll.has(pin)) { if (uh === 'ap_unit' && up !== pin) S('unitlink_weekly').add(up); } else { const [q, qh] = full(p.address_city); if (q && qh !== 'ap_zip_differs_or_absent') S('weekly_offroll').add(q); } }
for (const l of gunzipSync(readFileSync(`${REPAIR}/gwinnett-ga-permits-v3/convert-full/unjoined.ndjson.gz`)).toString('utf8').split('\n')) { if (!l) continue; const r = JSON.parse(l); if (/^unincorporated/.test(r.jurisdiction)) continue; const [pin, ph] = full(r.address); if (pin && ph !== 'ap_zip_differs_or_absent') S(`city_${r.jurisdiction}`).add(pin); }
const septic = new Set(readFileSync(`${WORK}/septic-parcels.txt`, 'utf8').split('\n').filter(Boolean));
for (const [k, s] of Object.entries(sets)) res.sets[k] = { parcels: s.size, new_vs_published: [...s].filter((p) => !have.has(p)).length };
const cum = new Set(have); res.cumulative = []; const N = roll.size;
const step = (label, names, extra) => { const before = cum.size; for (const n of names) for (const p of sets[n] ?? []) cum.add(p); if (extra) for (const p of extra) cum.add(p); res.cumulative.push({ step: label, new_parcels: cum.size - before, total: cum.size, pct: +(100 * cum.size / N).toFixed(2), points: +(100 * (cum.size - before) / N).toFixed(2) }); };
step('A. rows the ACA collector added after the publish, v3 exact rule (comes anyway)', ['aca_issued_exact']);
step('B. ACA issued: loose key (quadrant suffix dropped) on the roll', ['aca_issued_loose']);
step('C. ACA issued: ZIP tie-break + street one edit away (same ZIP)', ['aca_issued_zip', 'aca_issued_edit1', 'aca_issued_unit']);
step('D. ACA issued: county Site Address Point layer (address or unit -> PIN)', ['aca_issued_ap', 'aca_issued_ap_unit']);
step('E. weekly-report rows with retired PIN + city unjoined rows, same rules', ['weekly_offroll', ...Object.keys(sets).filter((k) => k.startsWith('city_'))]);
step('F. unit links (permit address names a unit that has its own parcel)', Object.keys(sets).filter((k) => k.startsWith('unitlink_') && !/closed|expired/.test(k)));
step('G. ACA status Closed (needs a decision)', Object.keys(sets).filter((k) => /^aca_closed_|unitlink_closed/.test(k) && !/zip_differs/.test(k)));
step('H. ACA status Renewed / Extended / Completed / fire certificates', Object.keys(sets).filter((k) => /^aca_other_active_/.test(k) && !/zip_differs/.test(k)));
step('I. ACA status Expired (issued, later expired)', Object.keys(sets).filter((k) => /^aca_expired_|unitlink_expired/.test(k) && !/zip_differs/.test(k)));
const beforeSeptic = new Set(cum);
res.weak_address_point_links_not_counted = { parcels: (sets.aca_issued_ap_zip_differs_or_absent ?? new Set()).size, new_beyond_A_to_I: [...(sets.aca_issued_ap_zip_differs_or_absent ?? [])].filter((p) => !cum.has(p)).length };
step('J. septic construction permit records (county GIS layer, PIN keyed; needs a decision)', [], septic);
res.septic_alone_new_vs_published = [...septic].filter((p) => !have.has(p)).length;
// by district after A-F and after all
const dist = (set) => { const t = {}; for (const [p, d] of roll) { const k = /^0?1(?![0-9])/.test(d) ? '1 unincorporated' : d.replace(/[A-Z]+$/, '').replace(/^0/, ''); t[k] ??= [0, 0]; t[k][0]++; if (set.has(p)) t[k][1]++; } return Object.fromEntries(Object.entries(t).sort((a, b) => b[1][0] - a[1][0]).map(([k, [n, w]]) => [k, `${w}/${n} ${(100 * w / n).toFixed(1)}%`])); };
res.by_district_published = dist(have); res.by_district_after_A_to_I = dist(beforeSeptic); res.by_district_after_all = dist(cum);
// marginal parcels per ACA year (issued, all rules), to project the years still being collected
const others = (y) => { const s = new Set(have); for (const [yy, set] of Object.entries(byYear)) if (yy !== y) for (const p of set) s.add(p); return s; };
res.aca_year_marginal_new_parcels = Object.fromEntries(Object.keys(byYear).filter((y) => y <= '2009').map((y) => { const o = others(y); return [y, [...byYear[y]].filter((p) => !o.has(p)).length]; }));
writeFileSync(`${WORK}/final-new-parcels-A-to-F.txt`, ''); writeFileSync(`${WORK}/final-new-parcels-all.txt`, [...cum].filter((p) => !have.has(p)).join('\n') + '\n');
console.log(JSON.stringify(res, null, 1));
