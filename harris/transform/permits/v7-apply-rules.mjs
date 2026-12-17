#!/usr/bin/env node
// Harris permits v7: apply harris-link-rules-v7.mjs to every published row linked by the no-ZIP rule (Katy excluded:
// its rows were settled in v6b). Evidence = each permit's own address re-read from its source on 2026-12-01:
//   Harris County: checks/harris-county-nozip-full/raw (+ the sample pages)   Pasadena: checks/pasadena-nozip*/raw/kw
//   Baytown: checks/baytown-nozip/raw/kw   Houston sources: runs/harris/permits-v7/houston-evidence.tsv
// A row with no evidence for a rule is kept and counted. Output in data/runs/harris/permits-v7/:
//   decisions.tsv (every row), v7-drops.tsv (acct<TAB>request_identifier), apply-summary.json
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import path from 'node:path';
import { addressParts } from './harris-published-rules.mjs';
import { firstWordOnly, sameZip, cityOk, distanceOk, FAR_KM } from './harris-link-rules-v7.mjs';
const DATA = process.env.DATA_DIR ?? path.resolve(import.meta.dirname, '../../../data');
const C = `${DATA}/artifacts/permits/harris/checks`, V = `${DATA}/runs/harris/${process.env.VER ?? 'permits-v7b'}`; // v7 = first-word rule applied literally; v7b (owner decision 2026-12-01) keeps same-ZIP rows
const SAME_ZIP_KEEPS = (process.env.VER ?? 'permits-v7b') !== 'permits-v7';
const str = (v) => (v == null ? null : String(v).replace(/\s+/g, ' ').trim() || null);
const tsv = (f) => { const [h, ...ls] = readFileSync(f, 'utf8').split('\n').filter(Boolean); const k = h.split('\t'); return ls.map((l) => Object.fromEntries(l.split('\t').map((v, i) => [k[i], v]))); };
const rows = tsv(`${V}/nozip-rows.tsv`).filter((r) => r.source !== 'City of Katy');
// ---- evidence ----
const ev = new Map(); // `${source}|${id}` -> { line, zip, pt, dup }
const county = 'Harris County (unincorporated)';
for (const d of ['harris-county-nozip-full', 'harris-county-nozip']) { if (!existsSync(`${C}/${d}/raw`)) continue;
  for (const f of readdirSync(`${C}/${d}/raw`).filter((x) => /^page-\d+\.json$/.test(x))) for (const ft of JSON.parse(readFileSync(`${C}/${d}/raw/${f}`, 'utf8')).features) {
    const x = ft.attributes; const k = `${county}|HC:${str(x.PERMITNUMBER)}`; const oid = x.OBJECTID; const prev = ev.get(k);
    if (prev) { if (prev.oid !== oid) prev.dup = true; continue; }
    const addr = str(x.FULLADDRESS); const zip = addr?.match(/\b(\d{5})(?:-\d{4})?\s*$/)?.[1] ?? null;
    const line = x.STREETNUMBER && x.STREETNAME ? `${Math.trunc(x.STREETNUMBER)} ${x.STREETNAME}` : addr?.replace(/\s+TX\s+\d{5}.*$/i, '');
    ev.set(k, { oid, line, zip, pt: ft.geometry && Number.isFinite(ft.geometry.x) ? [ft.geometry.x, ft.geometry.y] : null });
  } }
const energov = (source, dirs) => { for (const d of dirs) { if (!existsSync(`${C}/${d}/raw/kw`)) continue; for (const f of readdirSync(`${C}/${d}/raw/kw`)) for (const r of JSON.parse(gunzipSync(readFileSync(`${C}/${d}/raw/kw/${f}`)).toString('utf8')).Result.EntityResults) {
  const k = `${source}|${r.CaseNumber}`; if (ev.has(k)) continue; const a = r.Address ?? {};
  ev.set(k, { line: [a.AddressLine1, a.PreDirection, a.AddressLine2, a.StreetTypeName, a.PostDirection].map(str).filter(Boolean).join(' '), zip: str(a.PostalCode)?.slice(0, 5) ?? null, pt: null }); } } };
energov('City of Pasadena', ['pasadena-nozip-streets', 'pasadena-nozip', 'pasadena-nozip-numbers']); energov('City of Baytown', ['baytown-nozip']); energov('City of Deer Park', ['deer-park-nozip']);
if (existsSync(`${V}/houston-evidence.tsv`)) for (const r of tsv(`${V}/houston-evidence.tsv`)) if (r.address) ev.set(`${r.source}|${r.id}`, { line: r.address.replace(/\s+\d{5}(-\d{4})?$/, ''), zip: r.zip || null, pt: null });
// ---- ZIP reference points: median map point of county permits printing that ZIP (5 or more) ----
const zp = new Map(); for (const [k, e] of ev) if (k.startsWith(county) && e.pt && e.zip && !e.dup) (zp.get(e.zip) ?? zp.set(e.zip, []).get(e.zip)).push(e.pt);
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
const centroid = new Map([...zp].filter(([, v]) => v.length >= 5).map(([z, v]) => [z, [med(v.map((p) => p[0])), med(v.map((p) => p[1]))]]));
// ---- decisions ----
const sum = {}; const out = ['acct\tid\tsource\tparcel_situs\tparcel_zip\tpermit_address\tpermit_zip\tkm\tdecision\treasons']; const drops = [];
for (const r of rows) {
  const b = (sum[r.source] ??= { rows: 0, kept: 0, dropped: 0, dropped_by: {}, dropped_by_first_rule: {}, kept_without_evidence: {} });
  b.rows++; const e = ev.get(`${r.source}|${r.id.split('#')[0]}`) ?? (r.source === county ? null : ev.get(`${r.source}|${r.id}`));
  const s = addressParts(r.situs, r.situs_zip); const p = e ? addressParts(e.line, e.zip) : null; const reasons = []; const noev = []; let d = null;
  const jurs = r.jurs.match(/\d{3}/g) ?? [];
  if (r.source === 'City of Pasadena' && !cityOk(r.source, jurs)) reasons.push('parcel_not_taxed_by_the_city');
  if (r.source === county) {
    if (!e) noev.push('distance:permit_not_returned_by_the_source');
    else if (e.dup) noev.push('distance:permit_number_used_by_several_rows');
    else if (e.zip !== r.situs_zip || !e.zip) { const x = distanceOk(e.pt, centroid.get(e.zip) ?? null, centroid.get(r.situs_zip) ?? null); d = x.km; if (x.ok === false) reasons.push(`over_${FAR_KM}_km_from_the_parcel_zip`); else if (x.ok === null) noev.push('distance:no_reference_point'); }
  }
  if (!e) { if (Number(r.parcel_extra_words) >= 2 || r.source === county) noev.push('first_word:permit_address_not_re_read'); }
  else if (e.dup) noev.push('first_word:permit_number_used_by_several_rows');
  else if (p && s && p.num === s.num && (p.stem === s.stem || p.stem.replace(/ /g, '') === s.stem.replace(/ /g, ''))) { if (firstWordOnly(p, s) && !(SAME_ZIP_KEEPS && sameZip(e.zip, r.situs_zip))) reasons.push('only_first_word_of_street_matched'); }
  else noev.push('first_word:address_re_read_no_longer_matches_the_key');
  if (reasons.length) { b.dropped++; for (const x of reasons) b.dropped_by[x] = (b.dropped_by[x] ?? 0) + 1; b.dropped_by_first_rule[reasons[0]] = (b.dropped_by_first_rule[reasons[0]] ?? 0) + 1; drops.push(`${r.acct}\t${r.id}`); }
  else { b.kept++; for (const x of noev) b.kept_without_evidence[x] = (b.kept_without_evidence[x] ?? 0) + 1; }
  out.push([r.acct, r.id, r.source, r.situs, r.situs_zip, e?.line ?? '', e?.zip ?? '', d ?? '', reasons.length ? 'drop' : 'keep', [...reasons, ...noev.map((x) => `noev:${x}`)].join(',')].join('\t'));
}
writeFileSync(`${V}/decisions.tsv`, out.join('\n') + '\n'); writeFileSync(`${V}/v7-drops.tsv`, drops.join('\n') + '\n');
const res = { applied_at: new Date().toISOString(), rows: rows.length, dropped: drops.length, properties_with_drops: new Set(drops.map((x) => x.split('\t')[0])).size, zip_reference_points: centroid.size, by_source: sum };
writeFileSync(`${V}/apply-summary.json`, JSON.stringify(res, null, 1)); console.log(JSON.stringify(res, null, 1));
