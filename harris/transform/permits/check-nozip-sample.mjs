#!/usr/bin/env node
// Read-only check of a random sample of published Harris permits that the v2-v5 build linked with the no-ZIP address
// rule, for Pasadena (EnerGov, re-read by permit number) and Harris County unincorporated (County Engineer
// IssuedPermits layer, re-read by permit number with its map point). Compares each permit's own address with the
// situs of the HCAD account it is linked to. Changes nothing.
//   pasadena:       the parcel must be taxed by the City of Pasadena (HCAD jurs code 074).
//   harris-county:  the permit's map point must be near the parcel's ZIP (median point of sampled permits printing
//                   that ZIP): within NEAR_KM = same area, beyond FAR_KM = another part of the county.
// Usage: node check-nozip-sample.mjs pasadena|harris-county  -> JSON on stdout, result.json and rows.tsv in the check folder
import { readFileSync, readdirSync, writeFileSync, createReadStream } from 'node:fs';
import { createGunzip, gunzipSync } from 'node:zlib';
import { createInterface } from 'node:readline';
import path from 'node:path';
import { addressParts } from './harris-published-rules.mjs';
const which = process.argv[2];
const DATA = process.env.DATA_DIR ?? path.resolve(import.meta.dirname, '../../../data');
const C = `${DATA}/artifacts/permits/harris/checks/${which}-nozip`, IN = `${DATA}/artifacts/permits/harris/published-v5-inputs`;
const str = (v) => (v == null ? null : String(v).replace(/\s+/g, ' ').trim() || null);
const NEAR_KM = 10, FAR_KM = 20;
const PASADENA_ZIPS = new Set(['77501', '77502', '77503', '77504', '77505', '77506', '77507', '77508']);
const labels = readFileSync(`${C}/sample-labels.tsv`, 'utf8').split('\n').filter(Boolean).map((l) => l.split('\t')).map(([acct, , id]) => ({ acct, id }));
const population = readFileSync(`${C}/published-nozip-labels.tsv`, 'utf8').split('\n').filter(Boolean).length;
// permits as re-read: id -> { line, zip, city, parcel, pt }
const permit = new Map();
if (which === 'pasadena') {
  const want = new Set(labels.map((l) => l.id));
  for (const f of readdirSync(`${C}/raw/kw`)) for (const r of JSON.parse(gunzipSync(readFileSync(`${C}/raw/kw/${f}`)).toString('utf8')).Result.EntityResults) {
    if (!want.has(r.CaseNumber) || permit.has(r.CaseNumber)) continue; const a = r.Address ?? {};
    permit.set(r.CaseNumber, { line: [a.AddressLine1, a.PreDirection, a.AddressLine2, a.StreetTypeName, a.PostDirection, a.UnitOrSuite].map(str).filter(Boolean).join(' '), zip: str(a.PostalCode)?.slice(0, 5) ?? null, city: str(a.City), parcel: str(r.MainParcel), pt: null });
  }
} else {
  for (const f of readdirSync(`${C}/raw`).filter((x) => /^page-\d+\.json$/.test(x))) for (const ft of JSON.parse(readFileSync(`${C}/raw/${f}`, 'utf8')).features) {
    const x = ft.attributes; const id = `HC:${str(x.PERMITNUMBER)}`; if (permit.has(id)) { permit.get(id).dup = true; continue; } // a number used by several rows: the published build kept the first
    const addr = str(x.FULLADDRESS); const zip = addr?.match(/\b(\d{5})(?:-\d{4})?\s*$/)?.[1] ?? null;
    const line = x.STREETNUMBER && x.STREETNAME ? `${Math.trunc(x.STREETNUMBER)} ${x.STREETNAME}` : addr?.replace(/\s+TX\s+\d{5}.*$/i, '');
    permit.set(id, { line, zip, city: null, parcel: null, pt: ft.geometry && Number.isFinite(ft.geometry.x) ? [ft.geometry.x, ft.geometry.y] : null });
  }
}
// median permit point per printed ZIP (harris-county)
const zipPts = new Map(); for (const p of permit.values()) if (p.pt && p.zip) (zipPts.get(p.zip) ?? zipPts.set(p.zip, []).get(p.zip)).push(p.pt);
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
const centroid = new Map([...zipPts].filter(([, v]) => v.length >= 5).map(([z, v]) => [z, [med(v.map((p) => p[0])), med(v.map((p) => p[1]))]]));
const km = (a, b) => { const R = 6371, r = Math.PI / 180, dy = (b[1] - a[1]) * r, dx = (b[0] - a[0]) * r * Math.cos(((a[1] + b[1]) / 2) * r); return R * Math.hypot(dx, dy); };
const accts = new Set(labels.map((l) => l.acct)); const site = new Map(); let head = null;
for await (const l of createInterface({ input: createReadStream(`${IN}/real_acct.txt.gz`).pipe(createGunzip()).setEncoding('latin1'), crlfDelay: Infinity })) {
  const c = l.split('\t'); if (!head) { head = Object.fromEntries(c.map((h, i) => [h.trim(), i])); continue; }
  const a = c[head.acct].trim(); if (accts.has(a)) site.set(a, { line: str(c[head.site_addr_1]), city: str(c[head.site_addr_2]), zip: str(c[head.site_addr_3])?.slice(0, 5) ?? null, jurs: (c[head.jurs] ?? '').match(/\d{3}/g) ?? [], p: addressParts(c[head.site_addr_1], c[head.site_addr_3]) });
}
const res = { source: which, checked_at: new Date().toISOString(), published_rows_linked_by_the_rule: population, sample: labels.length, permit_found_again: 0, correct: 0, wrong: 0, uncertain: 0, reasons: {}, examples: { wrong: [], correct: [], uncertain: [] } }; const rows = [];
for (const { acct, id } of labels) {
  const r = permit.get(which === 'harris-county' ? id.split('#')[0] : id); const s = site.get(acct); let verdict, reason;
  const row = { id, acct, permit_address: r?.line ?? null, permit_city: r?.city ?? null, permit_zip: r?.zip ?? null, permit_parcel: r?.parcel ?? null, parcel_situs: s ? `${s.line}, ${s.city} ${s.zip}` : null, km_from_parcel_zip: null, point_note: null };
  if (!r || !s) { verdict = 'uncertain'; reason = !r ? 'permit_not_returned_by_the_source_again' : 'account_not_in_roll'; }
  else {
    res.permit_found_again++;
    const p = addressParts(r.line, r.zip);
    const sameStreet = p && s.p && p.num === s.p.num && p.base === s.p.base;
    const sameStem = p && s.p && p.num === s.p.num && (p.stem === s.p.stem || p.stem.replace(/ /g, '') === s.p.stem.replace(/ /g, ''));
    // the words after the shared street name (suffix-like words: PASS, RIDGE, DR ...): the same street when one side's
    // words are the start of the other's ('BUFFALO PASS' = 'BUFFALO PASS DR'), a different type otherwise (DR against LN)
    const extra = (x) => x.base.split(' ').slice(x.stem.split(' ').length); const ea = p && s.p ? extra(p) : [], eb = p && s.p ? extra(s.p) : [];
    const suffixOmitted = sameStem && ea.slice(0, Math.min(ea.length, eb.length)).join(' ') === eb.slice(0, Math.min(ea.length, eb.length)).join(' ');
    const street = sameStreet ? 'same_street' : suffixOmitted ? 'same_street_type_omitted_on_one_side' : sameStem ? 'street_type_differs' : 'address_text_differs';
    let place;
    if (which === 'pasadena') place = s.jurs.includes('074') ? 'near' : 'far'; // HCAD taxing unit 074 = CITY OF PASADENA (the city reaches into Houston and Seabrook ZIPs)
    else if (r.dup) place = 'unknown_permit_number_used_by_several_rows';
    else if (!r.zip || r.zip === s.zip) place = 'near';
    else { const c = centroid.get(s.zip); const own = centroid.get(r.zip);
      // two pieces of evidence for where the permit is: its map point and its printed ZIP (either can be bad: default
      // points, mistyped ZIPs such as 77777). The link is wrong only when every available one is far from the parcel's ZIP.
      const ds = c ? [r.pt ? km(r.pt, c) : null, own ? km(own, c) : null].filter((x) => x != null) : [];
      if (ds.length === 2 && Math.abs(ds[0] - ds[1]) > FAR_KM) row.point_note = 'map_point_and_printed_zip_disagree';
      const d = ds.length ? Math.min(...ds) : null; row.km_from_parcel_zip = d == null ? null : Math.round(d * 10) / 10; place = d == null ? 'unknown_no_point_for_the_parcel_zip' : d <= NEAR_KM ? 'near' : d > FAR_KM ? 'far' : 'between'; }
    if (street === 'address_text_differs') { verdict = 'uncertain'; reason = 'address_no_longer_matches_the_published_key'; }
    else if (place === 'far') { verdict = 'wrong'; reason = `${street}_but_parcel_is_${which === 'pasadena' ? 'not_taxed_by_city_of_pasadena' : `over_${FAR_KM}_km_away`}`; }
    else if (place === 'near' && street !== 'street_type_differs') { verdict = 'correct'; reason = `${street}_${which === 'pasadena' ? 'parcel_taxed_by_city_of_pasadena' : !r.zip ? 'permit_prints_no_zip' : `within_${NEAR_KM}_km`}`; }
    else if (place === 'near') { verdict = 'uncertain'; reason = 'street_type_differs_same_area'; }
    else { verdict = 'uncertain'; reason = `${street}_${place}`; }
  }
  res[verdict]++; res.reasons[`${verdict}: ${reason}`] = (res.reasons[`${verdict}: ${reason}`] ?? 0) + 1; row.verdict = verdict; row.reason = reason; rows.push(row);
  if (res.examples[verdict].length < 6) res.examples[verdict].push(row);
}
// 95% interval (Wilson) for a share of the sample
const wilson = (k, n) => { const z = 1.96, ph = k / n, d = 1 + z * z / n, c = ph + z * z / (2 * n), h = z * Math.sqrt(ph * (1 - ph) / n + z * z / (4 * n * n)); return [(c - h) / d, (c + h) / d].map((x) => Math.round(x * 1000) / 10); };
res.share_pct = Object.fromEntries(['correct', 'wrong', 'uncertain'].map((k) => [k, { pct: Math.round(res[k] / labels.length * 1000) / 10, ci95: wilson(res[k], labels.length), estimated_rows: Math.round(res[k] / labels.length * population) }]));
writeFileSync(`${C}/rows.tsv`, [Object.keys(rows[0]).join('\t'), ...rows.map((r) => Object.values(r).map((v) => v ?? '').join('\t'))].join('\n') + '\n');
writeFileSync(`${C}/result.json`, JSON.stringify(res, null, 1)); console.log(JSON.stringify(res, null, 1));
