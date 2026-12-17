#!/usr/bin/env node
// Gwinnett County, GA permits (Property_Improvement data group) from the weekly "Building Permits
// Issued" PDFs of the Department of Planning and Development (unincorporated Gwinnett plus the
// parcels it permits for Mulberry), 2022-01 to 2026-11, parsed by parse-pdfs.mjs into
// permits-raw.ndjson (one row per printed permit block, with the PDF URL that served it).
//
// Each permit becomes one property_improvement whose source_http_request is the GET of its weekly
// PDF and whose request_identifier is the printed case number (or "<pdf>#block<n>" for the 28
// blocks that print none). It joins to the County group by the printed PARCEL # ("6113 123"),
// which is the roll PIN without its real-property "R" prefix ("R6113 123"). The property identity
// files come from the County transform (permits-common.writeProperties), so the Seed / property ID
// is the County group's own.
//
// Not written: contractor name/address/phone (decision 2026-11-14), estimated cost, heated area,
// zoning, project name and description (no lexicon field on property_improvement); see findings.md.
//
// Usage: node transform.mjs <permits-raw.ndjson> <out-dir> [--sample N]
import { readFileSync, writeFileSync } from 'node:fs';
import { permit, writeProperties, writeUnjoined, distribution, groupCids, str, tally } from '../permits-common.mjs';

const HERE = import.meta.dirname;
const COUNTY_TRANSFORM = `${HERE}/../gwinnett-ga/transform.mjs`;
const COUNTY_SOURCE = process.env.GWINNETT_COUNTY_SOURCE ?? `${process.env.GWINNETT_REPAIR_DIR}/gwinnett-ga/source/xlsx`; // the TSVs made by gwinnett-ga/xlsx2tsv.py

const day = (mdy) => { const m = str(mdy)?.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); return m ? `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}` : null; };
const RES_CENSUS = /^(101|102|103|104|105|434|438|645|646|647|648)\b/;
export function classify(p) {
  const t = str(p.type_of_work) ?? ''; const c = str(p.census_code) ?? ''; const u = str(p.use) ?? '';
  const res = RES_CENSUS.test(c) || /Single Family|Townhouse|Duplex|Residential|Mobile Home|Multi-family/i.test(u) || str(p.comm_res) === 'Residential';
  let type = null, action = null;
  if (/^Mechanical/.test(t)) type = 'MechanicalHVAC';
  else if (/^Electrical Only$|^Cable TV/.test(t)) type = 'Electrical';
  else if (/^Plumbing/.test(t)) type = 'Plumbing';
  else if (/^Irrigation/.test(t)) type = 'LandscapeIrrigation';
  else if (/^Fire (Sprinkler|Alarm|Commercial Hood)$/.test(t)) type = 'FireProtectionSystem';
  else if (/^Demolition$/.test(t) || /^64[5-9]\b/.test(c)) { type = 'Demolition'; action = 'Remove'; }
  else if (/^(Land Disturbance|Grubbing)$/.test(t)) type = 'SiteDevelopment';
  else if (/^(Building Addition|Additions?)$/.test(t)) { type = 'BuildingAddition'; action = 'Addition'; }
  else if (/Swimming Pool/i.test(u) || /^Swimming Pools$/.test(t)) type = 'PoolSpaInstallation';
  else if (/^Mobile Home$|^Moved In House$/.test(u)) type = /^Mobile Home$/.test(u) ? 'MobileHomeRV' : 'StructureMove';
  else if (/^(Complete Building|Complete Building Permit|Complete Structure|New Construction|Shell Building)$/.test(t)) { type = res ? 'ResidentialConstruction' : 'CommercialConstruction'; action = 'New'; }
  else if (/^(Remodel|Interior Finish|Spec Space Complete|Spec Space Incomplete|Tenant Change)$/.test(t)) { type = 'GeneralBuilding'; action = 'Alteration'; }
  else if (/^(Repair|Fire Repair|Storm Repair)$/.test(t)) { type = 'GeneralBuilding'; action = 'Repair'; }
  else if (/^(Miscellaneous Construction|Resume Construction|Other)$/.test(t)) type = 'GeneralBuilding';
  // no type of work printed: the census code alone
  else if (!t && /^(101|102|103|104|105)\b/.test(c)) { type = 'ResidentialConstruction'; action = 'New'; }
  else if (!t && /^(434|437)\b/.test(c)) { type = 'GeneralBuilding'; action = 'Alteration'; }
  else if (!t && /^(328|438|319|3[2-2]\d)\b/.test(c)) type = 'GeneralBuilding';
  if (type === 'MechanicalHVAC' || type === 'Electrical' || type === 'Plumbing') action = action ?? null;
  return { type, action };
}

if (process.argv[1] === import.meta.filename) {
  const [src, out, ...rest] = process.argv.slice(2);
  if (!src || !out) { console.error('usage: node transform.mjs <permits-raw.ndjson> <out-dir> [--sample N]'); process.exit(1); }
  const opt = (k) => (rest.includes(k) ? rest[rest.indexOf(k) + 1] : null);
  const groups = await groupCids();
  const rows = readFileSync(src, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  // roll PINs (to report the join before running the County transform)
  const roll = new Set(readFileSync(`${COUNTY_SOURCE}/2026 Property Ownership.tsv`, 'utf8').split('\n').slice(1).map((l) => l.split('\t')[1]?.trim()).filter(Boolean));
  // oldest issue first, so a case reissued in a later week keeps its first issue date (reissues counted)
  const isoOf = (p) => day(p.issued_on) ?? '9999';
  rows.sort((a, b) => (isoOf(a) < isoOf(b) ? -1 : isoOf(a) > isoOf(b) ? 1 : 0));
  const byParcel = new Map(); const unjoined = []; const seen = new Set();
  const st = { source_rows: rows.length, no_parcel: 0, parcel_not_on_roll: 0, reissued_same_case_same_parcel: 0, no_case_number: 0, joined: 0, unclassified_type_of_work: {} };
  for (const p of rows) {
    const pin = str(p.parcel) ? `R${str(p.parcel)}` : null;
    if (!pin) { st.no_parcel++; unjoined.push({ reason: 'no_parcel', ...p }); continue; }
    if (!roll.has(pin)) { st.parcel_not_on_roll++; unjoined.push({ reason: 'parcel_not_on_roll', ...p }); continue; }
    const id = p.case_number ?? `${p.pdf_file}#block${p.block}`;
    if (!p.case_number) st.no_case_number++;
    const k = `${id}|${pin}`;
    if (seen.has(k)) { st.reissued_same_case_same_parcel++; continue; } seen.add(k);
    const { type, action } = classify(p);
    if (!type) tally(st.unclassified_type_of_work, `${p.type_of_work ?? 'null'} / ${p.census_code ?? 'null'}`);
    const record = permit({
      request: { method: 'GET', url: p.pdf_url, multiValueQueryString: {} },
      id, number: p.case_number ?? null, type, status: 'Permitted', action, issued: day(p.issued_on),
    });
    const dir = pin.replace(/[^A-Za-z0-9._-]/g, '_');
    (byParcel.get(dir) ?? byParcel.set(dir, []).get(dir)).push({ record, sort: `${record.permit_issue_date ?? '9999'}|${id}` });
    st.joined++;
  }
  const res = writeProperties({
    out, byParcel, groups, sample: opt('--sample') ? Number(opt('--sample')) : null,
    county: { transform: COUNTY_TRANSFORM, source: COUNTY_SOURCE, flag: '--pins', heapGb: 8 },
    features: (id, ps) => ps.map((x) => `${x.record.improvement_type}|${x.record.improvement_action}`),
  });
  writeUnjoined(out, unjoined);
  console.log(JSON.stringify({ ...st, ...res, unjoined: res.unjoined.length, distribution: distribution(byParcel), seed_group: groups.seed, pi_group: groups.pi }));
}
