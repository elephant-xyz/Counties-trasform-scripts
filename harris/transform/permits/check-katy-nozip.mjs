#!/usr/bin/env node
// Read-only check of the 1,001 published Katy permits that the v2-v5 build linked with the no-ZIP address rule.
// Each permit was re-read from Katy's public EnerGov search by permit number (checks/katy-nozip/raw/kw). Compares the
// permit's own address, ZIP, city and parcel number with the situs of the HCAD account it was linked to.
// Usage: node check-katy-nozip.mjs  -> JSON on stdout and checks/katy-nozip/result.json + rows.tsv
import { readFileSync, readdirSync, writeFileSync, createReadStream } from 'node:fs';
import { createGunzip, gunzipSync } from 'node:zlib';
import { createInterface } from 'node:readline';
import path from 'node:path';
import { addressParts } from './harris-published-rules.mjs';
const DATA = process.env.DATA_DIR ?? path.resolve(import.meta.dirname, '../../../data');
const C = `${DATA}/artifacts/permits/harris/checks/katy-nozip`, IN = `${DATA}/artifacts/permits/harris/published-v5-inputs`;
const str = (v) => (v == null ? null : String(v).replace(/\s+/g, ' ').trim() || null);
const KATY_ZIPS = new Set(['77449', '77450', '77491', '77492', '77493', '77494']);
const labels = readFileSync(`${C}/published-nozip-labels.tsv`, 'utf8').split('\n').filter(Boolean).map((l) => l.split('\t')).map(([acct, , id]) => ({ acct, id }));
const want = new Set(labels.map((l) => l.id)); const permit = new Map();
for (const f of readdirSync(`${C}/raw/kw`)) for (const r of JSON.parse(gunzipSync(readFileSync(`${C}/raw/kw/${f}`)).toString('utf8')).Result.EntityResults) if (want.has(r.CaseNumber) && !permit.has(r.CaseNumber)) permit.set(r.CaseNumber, r);
const accts = new Set(labels.map((l) => l.acct)); const site = new Map(); const anyZipKey = new Set(); let head = null;
for await (const l of createInterface({ input: createReadStream(`${IN}/real_acct.txt.gz`).pipe(createGunzip()).setEncoding('latin1'), crlfDelay: Infinity })) {
  const c = l.split('\t'); if (!head) { head = Object.fromEntries(c.map((h, i) => [h.trim(), i])); continue; }
  const p = addressParts(c[head.site_addr_1], c[head.site_addr_3]); if (p?.zip) anyZipKey.add(`${p.num}|${p.stem}|${p.zip}`);
  const a = c[head.acct].trim(); if (accts.has(a)) site.set(a, { line: str(c[head.site_addr_1]), city: str(c[head.site_addr_2]), zip: str(c[head.site_addr_3])?.slice(0, 5) ?? null, p });
}
const res = { checked_at: new Date().toISOString(), published_rows: labels.length, permit_found_again: 0, correct: 0, wrong: 0, uncertain: 0, reasons: {}, examples: { wrong: [], correct: [], uncertain: [] } }; const rows = [];
const tally = (k) => { res.reasons[k] = (res.reasons[k] ?? 0) + 1; };
for (const { acct, id } of labels) {
  const r = permit.get(id); const s = site.get(acct);
  let verdict, reason; let row = { id, acct, permit_address: null, permit_city: null, permit_zip: null, permit_parcel: null, parcel_situs: s ? `${s.line}, ${s.city} ${s.zip}` : null };
  if (!r || !s) { verdict = 'uncertain'; reason = !r ? 'permit_not_returned_by_the_portal_search' : 'account_not_in_roll'; }
  else {
    res.permit_found_again++;
    const a = r.Address ?? {}; const line = [a.AddressLine1, a.PreDirection, a.AddressLine2, a.StreetTypeName, a.PostDirection, a.UnitOrSuite].map(str).filter(Boolean).join(' ');
    const zip = str(a.PostalCode)?.slice(0, 5) ?? null; const city = str(a.City); const p = addressParts(line, zip); const mp = str(r.MainParcel);
    Object.assign(row, { permit_address: line, permit_city: city, permit_zip: zip, permit_parcel: mp });
    const parcelInKatyArea = KATY_ZIPS.has(s.zip) || /^KATY$/i.test(s.city ?? ''); const hcadParcel = mp && mp.replace(/[^0-9]/g, '').length === 13;
    const sameStreet = p && s.p && p.num === s.p.num && p.base === s.p.base; // house number and street with its suffix
    const sameStem = p && s.p && p.num === s.p.num && p.stem === s.p.stem;   // street name only (suffix-like words dropped)
    const suffixOmitted = sameStem && (p.base === p.stem || s.p.base === s.p.stem); // one side prints no suffix (CANDLE RIVER = CANDLE RIVER DR)
    if (!sameStreet && sameStem && !parcelInKatyArea) { verdict = 'wrong'; reason = 'only_the_street_name_stem_matches_and_parcel_is_outside_the_katy_area'; }
    else if (!sameStreet && sameStem && suffixOmitted) { verdict = mp && !hcadParcel ? 'uncertain' : 'correct'; reason = mp && !hcadParcel ? 'suffix_omitted_in_katy_area_but_permit_prints_a_non_hcad_parcel_number' : 'same_street_suffix_omitted_on_one_side_in_katy_area'; }
    else if (!sameStreet && sameStem) { verdict = 'wrong'; reason = 'different_street_suffix_in_katy_area (for example DR against LN)'; }
    else if (!sameStreet) { verdict = 'uncertain'; reason = 'address_no_longer_matches_the_published_key'; }
    else if (!parcelInKatyArea) { verdict = 'wrong'; reason = 'same_street_text_but_parcel_is_outside_the_katy_area'; }
    else if (mp && !hcadParcel) { verdict = 'uncertain'; reason = 'same_street_in_katy_area_but_permit_prints_a_non_hcad_parcel_number'; }
    else if (zip && zip !== s.zip && KATY_ZIPS.has(zip)) { verdict = 'correct'; reason = 'same_street_in_katy_area_zip_differs_between_two_katy_zips'; }
    else if (!zip) { verdict = 'correct'; reason = 'same_street_in_katy_area_permit_prints_no_zip'; }
    else if (zip === s.zip) { verdict = 'correct'; reason = 'same_street_and_zip'; }
    else { verdict = 'uncertain'; reason = 'same_street_in_katy_area_permit_zip_outside_katy'; }
  }
  res[verdict]++; tally(`${verdict}: ${reason}`); row.verdict = verdict; row.reason = reason; rows.push(row);
  if (res.examples[verdict].length < 6) res.examples[verdict].push(row);
}
writeFileSync(`${C}/rows.tsv`, [Object.keys(rows[0]).join('\t'), ...rows.map((r) => Object.values(r).map((v) => v ?? '').join('\t'))].join('\n') + '\n');
writeFileSync(`${C}/result.json`, JSON.stringify(res, null, 1)); console.log(JSON.stringify(res, null, 1));
