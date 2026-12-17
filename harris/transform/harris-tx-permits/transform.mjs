#!/usr/bin/env node
// Harris County, TX, building permits: HCAD permits.txt -> lexicon per-property directories for
// the Property_Improvement data group (output contract: team kit
// build-county-transform/reference/output-contract.md). One property directory per real property
// account that has at least one permit, holding every permit on that account.
//
// Source: the Harris Central Appraisal District public data file already fetched by
// repair/harris-tx/fetch.mjs with a receipt holding the exact GET that returned it:
//   https://download.hcad.org/data/CAMA/2026/Real_acct_owner.zip
//     -> permits.txt   one row per (account, id): the building permits and other events HCAD
//                      tracks against an account, with the issuing agency, HCAD's review status,
//                      HCAD's work category, a short description and the issue date
//     -> real_acct.txt the accounts (the County group's source)
// A permit's source_http_request is that GET (read from the receipt, never rebuilt); its
// request_identifier is "<13-digit account>:<id>" (unique in the file).
//
// Property identity. The parcel, address, property and Seed of each account are built by the County
// transform itself (transforms/harris-tx/transform.mjs, imported, not copied) from the same
// real_acct.txt row, so the Seed (the property ID) equals the County archive's for that account.
// Join: permits.txt `acct` = real_acct.txt `acct` (13-digit HCAD account).
//
// What is a permit here. permits.txt mixes permits issued by a city or the county with HCAD's own
// field-check items. Written: rows whose agency_id is an issuing jurisdiction named in HCAD's
// jurisdiction table (desc_r_12), except HCAD categories that are by their own name not permits:
//   09 New Dwelling - no permit, 39 New Construction w/o Permit, 16 and 35 Fire Reports,
//   50 Disaster Review (mostly damage assessments), 60 Mailer Generated Field Check.
// Not written (counted by reason): rows with no agency (000 / blank: HCAD field checks), rows with
// an agency code HCAD's table does not name, the categories above, and rows whose account is not
// in real_acct.txt.
//
// Mapping notes (see findings.md):
//  - improvement_type from HCAD's category (permit_type); improvement_action only where the
//    category states it (new dwelling, repairs, demolition);
//  - improvement_status is null on every permit: `status` is the state of HCAD's own review of the
//    permit (Complete / Incomplete / Pending ...), not the permit's status;
//  - permit_issue_date from issue_date; 12/30/1899 is HCAD's empty date and is not written;
//  - permit_number is the `id` when it is the agency's number (6 or more digits); ids of 1-3
//    digits restart on every account (HCAD sequence numbers) and are not permit numbers;
//  - no contractor, licence or owner data (the file has none); description has no lexicon home.
//
// Usage: node transform.mjs <source/full dir> <out-dir> [--sample N | --accts a,b,c]
import { createReadStream, readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { gzipSync } from 'node:zlib';
import { dirname } from 'node:path';
import { link } from '../engine.mjs';
import { transformAccount, readAccounts, sourceRequest } from '../harris-tx/transform.mjs';

const MANIFEST_URL = 'https://lexicon.elephant.xyz/api/manifest';
const str = (v) => (v == null ? null : String(v).replace(/\s+/g, ' ').trim() || null);

// HCAD work category (desc_r_19_permit_code.txt) -> [improvement_type, improvement_action | null, extra].
// Categories describe how HCAD files the permit; descriptions under 20/30/40 ("New ...") include
// repairs and remodels, so only 10 (new dwelling), 12 (repairs) and the demolition codes carry an action.
export const CATEGORY = {
  '07': ['GeneralBuilding', null],            // Extra Features (outbuildings and yard items)
  '08': ['MobileHomeRV', null],               // Tangible (PP) Mobile Home
  '10': ['ResidentialConstruction', 'New'],   // New Dwelling - permit
  '11': ['ResidentialConstruction', null],    // Additions or Remodeling
  '12': ['ResidentialConstruction', 'Repair'], // Repairs (Foundation / GM)
  '13': ['Demolition', 'Remove'],             // Residential Demolition
  '14': ['MobileHomeRV', null],               // RP Mobile Home w/ Land
  '15': ['StructureMove', null],              // Relocation / Bldg Move
  '17': ['GeneralBuilding', 'Repair', { is_disaster_recovery: true }], // Disaster Repair
  '20': ['ResidentialConstruction', null],    // New Condominium Unit
  '21': ['ResidentialConstruction', null],    // Condo addt, rmdl, combine
  '30': ['CommercialConstruction', null],     // New Building
  '31': ['CommercialConstruction', null],     // Addtns, Remodels, Lease Space
  '32': ['SiteDevelopment', null],            // Paving, Parking Lot, Slab
  '33': ['Demolition', 'Remove'],             // Commercial Demolition
  '40': ['CommercialConstruction', null],     // New Building
  '41': ['CommercialConstruction', null],     // Rep, Addtn, Rmdl, Fire Dam
  '43': ['Demolition', 'Remove'],             // Demolition
  '84': [null, null],                         // Exempt Property (the account's class, not the work)
};
export const NOT_A_PERMIT = { '09': 'category_no_permit', '39': 'category_no_permit', '16': 'category_fire_report', '35': 'category_fire_report', '50': 'category_disaster_review', '60': 'category_mailer_field_check' };

// MM/DD/YYYY -> YYYY-MM-DD; HCAD's empty date (12/30/1899) and anything else unparseable -> null.
export function day(s) {
  const m = str(s)?.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m || m[3] === '1899') return null;
  const iso = `${m[3]}-${m[1]}-${m[2]}`;
  const d = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso ? null : iso;
}

export function permitRecord(p, req) {
  const [type, action, extra] = CATEGORY[p.permit_type];
  const issued = day(p.issue_date);
  return {
    source_http_request: req,
    request_identifier: `${p.acct}:${p.id}`,
    permit_number: /^\d{6,}$/.test(p.id) ? p.id : null,
    improvement_type: type,
    improvement_status: null,
    ...(action ? { improvement_action: action } : {}),
    completion_date: null,
    contractor_type: null,
    permit_required: true,
    ...(extra ?? {}),
    ...(issued ? { permit_issue_date: issued } : {}),
  };
}

// One account: the County transform's own parcel/address/property/Seed + this account's permits.
export function transformParcel(acctRow, permits, req, groups) {
  const c = transformAccount(acctRow, [], { acct: req, parcels: req }, { seed: groups.seed, county: 'county-group-not-written' }).files;
  const files = {};
  for (const f of ['parcel.json', 'address.json', 'relationship_address_parcel.json', 'property.json', `${groups.seed}.json`]) {
    if (!c[f]) throw new Error(`county transform wrote no ${f} for account ${acctRow.acct}`);
    files[f] = c[f];
  }
  const rels = [];
  permits.forEach((p, i) => {
    const n = i + 1;
    files[`property_improvement_${n}.json`] = permitRecord(p, req);
    files[`relationship_property_property_improvement_${n}.json`] = { from: link('property.json'), to: link(`property_improvement_${n}.json`) };
    rels.push(link(`relationship_property_property_improvement_${n}.json`));
  });
  files[`${groups.pi}.json`] = { label: 'Property Improvement', relationships: { property_has_property_improvement: rels } };
  return files;
}

// permits.txt: tab-separated, header row, latin1.
export async function* readPermits(file) {
  const rl = createInterface({ input: createReadStream(file, { encoding: 'latin1' }), crlfDelay: Infinity });
  let head = null; let line = 0;
  for await (const l of rl) {
    line++;
    if (!head) { head = l.split('\t').map((s) => s.trim()); continue; }
    if (!l) continue;
    const r = l.split('\t');
    if (r.length !== head.length) throw new Error(`permits.txt line ${line}: ${r.length} fields, expected ${head.length}`);
    const o = Object.fromEntries(head.map((h, i) => [h, r[i].trim()]));
    if (!/^\d{13}$/.test(o.acct)) throw new Error(`permits.txt line ${line}: bad acct ${o.acct}`);
    yield o;
  }
}

if (process.argv[1] === import.meta.filename) {
  const [src, out, ...rest] = process.argv.slice(2);
  if (!src || !out) { console.error('usage: node transform.mjs <source dir> <out-dir> [--sample N | --accts a,b]'); process.exit(1); }
  const opt = (k) => (rest.includes(k) ? rest[rest.indexOf(k) + 1] : null);
  const tally = (o, k) => { o[k] = (o[k] ?? 0) + 1; };

  const manifest = await (await fetch(MANIFEST_URL)).json();
  const cid = (name) => manifest[name]?.ipfsCid ?? (() => { throw new Error(`data group ${name} not in manifest`); })();
  const groups = { seed: cid('Seed'), pi: cid('Property_Improvement') };
  const receipt = JSON.parse(readFileSync(`${src}/zip/Real_acct_owner.zip.receipt.json`, 'utf8'));
  const req = sourceRequest(receipt.request.url);

  // issuing jurisdictions named by HCAD (code -> name)
  const agencies = new Map(readFileSync(`${src}/Code_description_real/desc_r_12_real_jurisdictions.txt`, 'latin1').split(/\r?\n/).slice(1)
    .map((l) => l.split('\t')).filter((r) => r.length >= 2 && r[0].trim()).map((r) => [r[0].trim(), r[1].trim()]));

  // 1. permits by account
  const drop = { no_agency: 0, agency_not_in_hcad_table: 0, category_no_permit: 0, category_fire_report: 0, category_disaster_review: 0, category_mailer_field_check: 0, category_not_in_table: 0, account_not_in_real_acct: 0 };
  const byAcct = new Map(); const keys = new Set(); const byAgency = {};
  let sourceRows = 0, permitRows = 0;
  for await (const p of readPermits(`${src}/Real_acct_owner/permits.txt`)) {
    sourceRows++;
    const key = `${p.acct}:${p.id}`;
    if (keys.has(key)) throw new Error(`(account, id) ${key} repeated in permits.txt: it cannot be the request identifier`);
    keys.add(key);
    if (p.agency_id === '' || p.agency_id === '000') { drop.no_agency++; continue; }
    if (!agencies.has(p.agency_id)) { drop.agency_not_in_hcad_table++; continue; }
    if (NOT_A_PERMIT[p.permit_type]) { drop[NOT_A_PERMIT[p.permit_type]]++; continue; }
    if (!CATEGORY[p.permit_type]) { drop.category_not_in_table++; continue; }
    permitRows++;
    (byAcct.get(p.acct) ?? byAcct.set(p.acct, []).get(p.acct)).push({ acct: p.acct, id: p.id, agency_id: p.agency_id, permit_type: p.permit_type, issue_date: p.issue_date });
  }
  keys.clear();
  for (const ps of byAcct.values()) ps.sort((x, y) => (x.id.padStart(12, '0') < y.id.padStart(12, '0') ? -1 : 1));

  // 2. accounts (streamed); sample mode keeps a few candidates per stratum
  const sampleN = opt('--sample') ? Number(opt('--sample')) : null;
  const accts = opt('--accts') ? new Set(opt('--accts').split(',')) : null;
  rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
  const st = { type: {}, action: {}, permits_by_agency: byAgency, no_issue_date: 0, no_permit_number: 0, disaster_recovery: 0, addressless_parcels: 0 };
  let properties = 0, nPermits = 0, nFiles = 0, maxPer = 0, accounts = 0;
  const emit = (a, ps) => {
    const files = transformParcel(a, ps, req, groups);
    if (files['address.json'].unnormalized_address == null) st.addressless_parcels++;
    for (const p of ps) {
      const [type, action, extra] = CATEGORY[p.permit_type];
      tally(st.type, type ?? 'null'); tally(st.action, action ?? 'null'); tally(byAgency, `${p.agency_id} ${agencies.get(p.agency_id)}`);
      if (!day(p.issue_date)) st.no_issue_date++;
      if (!/^\d{6,}$/.test(p.id)) st.no_permit_number++;
      if (extra?.is_disaster_recovery) st.disaster_recovery++;
    }
    properties++; nPermits += ps.length; maxPer = Math.max(maxPer, ps.length);
    const dir = `${out}/${a.acct.trim()}/data`; mkdirSync(dir, { recursive: true });
    for (const [f, v] of Object.entries(files)) { writeFileSync(`${dir}/${f}`, JSON.stringify(v) + '\n'); nFiles++; }
  };
  const seen = new Set(); const kept = []; const strata = new Map(); let joinedPermits = 0;
  for await (const a of readAccounts(`${src}/Real_acct_owner/real_acct.txt`)) {
    accounts++;
    const id = str(a.acct); const ps = byAcct.get(id);
    if (!ps) continue;
    seen.add(id); joinedPermits += ps.length;
    if (accts) { if (accts.has(id)) emit(a, ps); continue; }
    if (sampleN) {
      if (ps.length > 40) continue;
      const key = [...new Set(ps.map((p) => p.permit_type))].sort().join('+') + '|' + (ps.length === 1 ? 1 : ps.length <= 5 ? '2-5' : '6+') + '|' + (ps.some((p) => !day(p.issue_date)) ? 'nodate' : 'date') + '|' + str(a.state_class);
      const k = strata.get(key) ?? 0;
      if (k < 2) { strata.set(key, k + 1); kept.push({ a, ps, key, cats: new Set(ps.map((p) => p.permit_type)) }); }
      continue;
    }
    emit(a, ps);
  }
  if (sampleN) {
    // greedy: cover every category first, then distinct strata
    const seenCat = new Set(); const picked = [];
    for (const k of kept) if (picked.length < sampleN && [...k.cats].some((c) => !seenCat.has(c))) { k.cats.forEach((c) => seenCat.add(c)); picked.push(k); }
    for (const k of kept) if (picked.length < sampleN && !picked.includes(k)) picked.push(k);
    for (const k of picked) emit(k.a, k.ps);
  }
  // permits whose account is not a real_acct.txt account
  const unjoinedRows = [];
  for (const [id, ps] of byAcct) if (!seen.has(id)) { drop.account_not_in_real_acct += ps.length; for (const p of ps) unjoinedRows.push(JSON.stringify({ acct: p.acct, id: p.id, agency_id: p.agency_id, permit_type: p.permit_type, issue_date: p.issue_date, reason: 'account_not_in_real_acct' })); }
  writeFileSync(`${dirname(out)}/unjoined.ndjson.gz`, gzipSync(unjoinedRows.join('\n') + (unjoinedRows.length ? '\n' : '')));

  console.log(JSON.stringify({
    source: src, source_rows: sourceRows, accounts_in_real_acct: accounts,
    permit_rows: permitRows, not_permits_by_reason: Object.fromEntries(Object.entries(drop).filter(([k]) => k !== 'account_not_in_real_acct')),
    permits_joined: joinedPermits, permits_unjoined: drop.account_not_in_real_acct, unjoined_by_reason: { account_not_in_real_acct: drop.account_not_in_real_acct },
    join_rate_pct: Number(((joinedPermits / permitRows) * 100).toFixed(3)),
    parcels_with_permits: seen.size, properties, permits: nPermits, max_permits_on_a_parcel: maxPer, files: nFiles,
    ...st, seed_group: groups.seed, property_improvement_group: groups.pi,
  }));
}
