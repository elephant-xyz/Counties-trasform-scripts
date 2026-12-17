#!/usr/bin/env node
// Gwinnett County, GA permits v4 = v3 (transforms/gwinnett-ga-permits-v3/transform.mjs, copied; header below) plus the
// linking steps measured on 2026-11-30 (repair/gwinnett-ga-permits-v4/scripts/measure-linking.mjs, measure-all.mjs):
//  A  every ACA year the collector has finished (source-cut/aca/grid/<year> copied only when DONE.json exists);
//  B  ACA rows whose exact key fails: loose key (looseKey: directionals / quadrant dropped, text after the street
//     suffix cut) on exactly one roll parcel county-wide                              -> link rule address_loose
//  C  loose key on several parcels, exactly one of them in the permit's printed ZIP   -> address_zip
//     no loose hit: same house number, loose street (6+ characters) one edit away, candidates limited to the permit's
//     printed ZIP, exactly one candidate parcel (no printed ZIP -> not linked)        -> address_fuzzy
//  E  the same rules for weekly-report rows whose printed PIN is retired and for Lilburn / Peachtree Corners /
//     Snellville rows the v3 rules leave unjoined (county-wide; an exact key there is address_countywide)
//  H, I  ACA statuses Renewed, Extended, Completed (improvement_status Permitted / Completed) and Expired (null:
//     no lexicon status), not for Registration record types.
// Left out: address-point layer (D), unit links (F). Optional, off unless asked (second build, slug gwinnett-ga-permits-v4b,
// transforms/gwinnett-ga-permits-v4b/transform.mjs):
//  G  --aca-closed: ACA status Closed (exactly), not Registration types, all rules above; improvement_status null (Closed
//     does not say the work was finaled). Own source label: jurisdiction unincorporated-aca-closed.
//  J  <source dir>/septic present: county "Septic Tank Records" layer (gis3.gwinnettcounty.com GISDataBrowser/GC_Utilities
//     MapServer/1; fields PIN, DOC_NAME only), one record per row whose PIN is on the roll: improvement_type Plumbing
//     (the lexicon has no septic type), no status, no date, no permit number (the layer prints none);
//     request_identifier = the row's DOC_NAME. Own source label: jurisdiction county-septic, link rule septic_pin.
// Registration record types get no new rule and no new status (as measured); v3 behaviour for them is unchanged.
// Link provenance: the v3 field, by_jurisdiction.<j>.joined_by_<rule>; v4 also writes every permit's rule to
// links.ndjson.gz next to unjoined.ndjson.gz ({jurisdiction, id, parcel, rule}).
// Gwinnett County, GA permits v3 (Property_Improvement data group) = v2 plus the county's Accela Citizen Access
// records for case numbers the weekly reports miss (aca/, repair/gwinnett-ga-permits-v3/scripts/fetch-aca-cases.mjs).
// v2 header follows. Gwinnett County, GA permits v2, PARTIAL by jurisdiction: every
// permit comes from its issuing authority (Oracle spec, team kit 0.203.0). Catalog:
// repair/gwinnett-ga-permits-v2/gwinnett-ga-permit-sources.yaml.
//
// Sources (under <source dir>, written by repair/gwinnett-ga-permits-v2/scripts/*):
//  unincorporated-2022/permits-raw.ndjson   Gwinnett County weekly "Permits Issued" PDFs 2022-2026,
//                                           parsed by v1 (symlink to repair/gwinnett-ga-permits/permits-raw.ndjson)
//  unincorporated-archive/permits-raw.ndjson the county's own weekly PDFs 2010-2021 (404 on the county site now),
//                                           fetched from the Internet Archive id_ captures, parsed by parse-pdfs.mjs
//  lilburn/page-*.json                      City of Lilburn EnerGov CSS public search API (POST), raw pages
//  aca/grid/<year>/*.ndjson.gz             Gwinnett County ACA (aca-prod.accela.com/GWINNETT) General Search by case-number
//                                           prefix BLD<year>-NNNN: case number, type, status, opened date, project, address
//  aca/detail/<year>/*.ndjson.gz           the record's CapDetail page text (parcel, type of work, census code, use)
//  peachtree-corners/<layer>/rows.ndjson.gz City of Peachtree Corners monthly building permit layers on its own
//                                           ArcGIS Online org, Sept 2018 - Nov 2021 (repair/permits/fetch-arcgis.mjs)
//
// County rows are handled exactly as in v1 (transforms/gwinnett-ga-permits/transform.mjs): join by the printed
// PARCEL # = roll PIN without "R"; same classify(); one permit per case number and parcel, first issue kept.
// For an archived PDF, source_http_request is the GET actually made: the Internet Archive capture in its
// scheme-less form (https://web.archive.org/web/<ts>id_/www.gwinnettcounty.com/static/...pdf), because the
// lexicon URL pattern refuses an "https:" inside the path. Every PDF was re-fetched in that form and is
// byte-identical (sha256) to the first fetch; the manifest keeps original_url (the county URL) and first_fetch_url.
// Lilburn: MainParcel = PIN without "R"; without a parcel, exact address key (house number + normalised street)
// on exactly one roll parcel in the Lilburn tax district (7, 07F*). Peachtree Corners: USER_ParcelNumber (PIN
// with "R") where printed, else the same exact address key within tax district 20*.
// ACA rows (v3): only issued statuses (/Issued|Final/), only case numbers not already in the weekly reports; parcel
// from the detail page (Parcel Number = PIN without R), else the exact address key on exactly one roll parcel
// county-wide; type from the detail's Type of Work / Census Code / Use through classify(), else the record type;
// the grid date is the record's opened date (application_received_date); no issue date is published by ACA lists.
// v3 (2026-11-27, second pass): (a) county rows whose printed PARCEL # is not on the 2026 roll (retired / split PINs)
// join by the printed address on exactly one roll parcel county-wide; (b) City of Snellville monthly "building permits
// issued" reports (snellville/permits-raw.ndjson: scanned PDFs from snellville.gov and Internet Archive id_ captures of
// snellville.org, OCR'd with macOS Vision by repair/gwinnett-ga-permits-v3/scripts/ocr/ocr-pdf, parsed by
// parse-snellville.mjs). No parcel is printed: exact address key in the Snellville tax district (10, 10E, 10S), else
// the loose key (directionals dropped, text after the street suffix cut), each only on exactly one roll parcel; a row
// whose only candidate is a street one OCR edit away stays unjoined (fuzzy_match_rejected, coordinator 2026-11-27). Issue dates outside the report month (OCR misreads) are dropped.
// Not written (as v1): contractor / applicant names, costs, areas, descriptions.
//
// Usage: node transform.mjs <source dir> <out-dir> [--sample N] [--parcels-out <file.tsv>]
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { dirname } from 'node:path';
import { permit, writeProperties, writeUnjoined, distribution, groupCids, str, tally } from '../permits-common.mjs';
import { classify } from '../gwinnett-ga-permits/transform.mjs';

const HERE = import.meta.dirname;
const COUNTY_TRANSFORM = `${HERE}/../gwinnett-ga/transform.mjs`;
const COUNTY_SOURCE = process.env.GWINNETT_COUNTY_SOURCE ?? `${process.env.GWINNETT_REPAIR_DIR}/gwinnett-ga/source/xlsx`; // the TSVs made by gwinnett-ga/xlsx2tsv.py

const day = (mdy) => { const m = str(mdy)?.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); return m ? `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}` : null; };
const isoDay = (s) => (str(s)?.match(/^(\d{4}-\d{2}-\d{2})/)?.[1] ?? null);
const epochDay = (ms) => (Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString().slice(0, 10) : null);
const TODAY = new Date().toISOString().slice(0, 10);
const notFuture = (d) => (d && d <= TODAY ? d : null);

// exact address key (repair/permits/address-join/addr.py rules, as in maricopa-az-permits-v2)
const SUFFIX = { STREET: 'ST', STR: 'ST', AVENUE: 'AVE', AV: 'AVE', DRIVE: 'DR', ROAD: 'RD', LANE: 'LN', BOULEVARD: 'BLVD', BLV: 'BLVD', COURT: 'CT', CIRCLE: 'CIR', PLACE: 'PL', PARKWAY: 'PKWY', PKY: 'PKWY', TRAIL: 'TRL', TR: 'TRL', HIGHWAY: 'HWY', FREEWAY: 'FWY', EXPRESSWAY: 'EXPY', TERRACE: 'TER', SQUARE: 'SQ', CROSSING: 'XING', COVE: 'CV', POINT: 'PT', RIDGE: 'RDG', MOUNT: 'MT', HOLLOW: 'HOLW', GLEN: 'GLN', HEIGHTS: 'HTS', VIEW: 'VW', VISTA: 'VIS', BEND: 'BND', CREEK: 'CRK', MEADOW: 'MDW', MEADOWS: 'MDWS', SPRINGS: 'SPGS', PLAZA: 'PLZ', ALLEY: 'ALY', CENTER: 'CTR' };
const DIRS = { NORTH: 'N', SOUTH: 'S', EAST: 'E', WEST: 'W', NORTHEAST: 'NE', NORTHWEST: 'NW', SOUTHEAST: 'SE', SOUTHWEST: 'SW' };
const UNIT = /\s+(?:APT|UNIT|STE|SUITE|BLDG|#|SPC|LOT|FL|RM)\b\s*[:#]?\s*.*$/i;
export function addrKey(line) {
  if (!line) return null;
  let s = String(line).toUpperCase().replace(/\s+/g, ' ').trim().split(',')[0].trim();
  const u = UNIT.exec(s); if (u) s = s.slice(0, u.index).trim();
  const m = s.match(/^0*(\d+)(?:\s+1\/2)?\s+(.+)$/); if (!m) return null;
  const toks = m[2].replace(/[.,#'-]/g, ' ').replace(/\s+/g, ' ').trim().split(' ').map((t) => DIRS[t] ?? t);
  const last = toks.length && Object.values(DIRS).includes(toks[toks.length - 1]) && toks.length > 2 ? toks.length - 2 : toks.length - 1;
  if (last >= 0 && SUFFIX[toks[last]]) toks[last] = SUFFIX[toks[last]];
  return `${m[1]}|${toks.join(' ')}`;
}

// v3: loose address key for OCR'd city lists (Snellville): exact key with directionals dropped and anything after
// the first street suffix cut (unit, lot, suite, stray OCR marks), so "1912 MAIN ST E" = roll "1912 EAST MAIN ST".
const SUFVALS = new Set(Object.values(SUFFIX).concat(['WAY', 'RUN', 'PASS', 'PATH', 'WALK', 'LOOP', 'ROW']));
const DIRVALS = new Set(Object.values(DIRS));
export function looseKey(line) {
  const k = addrKey(line); if (!k) return null;
  const [num, street] = k.split('|');
  const t = street.split(' ').filter((x) => !DIRVALS.has(x));
  const i = t.findIndex((x, j) => j >= 1 && SUFVALS.has(x));
  const kept = i >= 0 ? t.slice(0, i + 1) : t;
  return kept.length ? `${num}|${kept.join(' ')}` : null;
}
const lev1 = (a, b) => { // true when edit distance <= 1
  if (a === b) return true; if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
};

// Snellville "PROJECT MASTER REPORT" project types (type code, its description and the project description)
export function classifySnellville(code, desc, pdesc) {
  const c = `${code ?? ''} ${desc ?? ''}`.toUpperCase(); const d = (pdesc ?? '').toUpperCase();
  if (/^(SIGN|MENU|ZONING|SAFETY|TEMP USE|ADM VAR|BOA|SUP|OPEN REC|RZ|ANNEX|BUS|ALC|PRIVATE)/.test(c)) return null; // signs, zoning, licensing, records
  if (/ROOF/.test(d)) return ['Roofing', 'Replacement'];
  if (/^RES NEW/.test(c)) return ['ResidentialConstruction', 'New'];
  if (/^COM NEW/.test(c)) return ['CommercialConstruction', 'New'];
  if (/^RES ADD/.test(c)) return /REMODEL|RENOVAT|INTERIOR/.test(d) && !/ADDITION/.test(d) ? ['GeneralBuilding', 'Alteration'] : ['BuildingAddition', 'Addition'];
  if (/^COM REM/.test(c)) return ['GeneralBuilding', 'Alteration'];
  if (/^DEMO/.test(c)) return ['Demolition', 'Remove'];
  if (/^(ELEC|EEC)/.test(c)) return ['Electrical', null];
  if (/^HVAC|MECH/.test(c)) return ['MechanicalHVAC', null];
  if (/^PLB|PLUMB/.test(c)) return ['Plumbing', null];
  if (/^POOL/.test(c)) return ['PoolSpaInstallation', 'New'];
  if (/^(SDC|SDR|LDP|LAND)/.test(c)) return ['SiteDevelopment', null];
  if (/FENCE/.test(d)) return ['Fencing', null];
  // 2003-2006 permit cards: free-text permit type (and property use)
  if (/SIGN|BANNER|TEMPORARY USE|ZONING/.test(c)) return null;
  if (/ROOF/.test(c)) return ['Roofing', 'Replacement'];
  if (/DEMOL/.test(c)) return ['Demolition', 'Remove'];
  if (/POOL/.test(c)) return ['PoolSpaInstallation', 'New'];
  if (/ADDITION/.test(c)) return ['BuildingAddition', 'Addition'];
  if (/ALT|REMODEL|RENOV|FINISH|REPAIR/.test(c)) return ['GeneralBuilding', 'Alteration'];
  if (/ELECTRIC/.test(c)) return ['Electrical', null];
  if (/HVAC|MECHANICAL|HEAT/.test(c)) return ['MechanicalHVAC', null];
  if (/PLUMB/.test(c)) return ['Plumbing', null];
  if (/COMMERCIAL|MULTI-FAMILY|OFFICE|RETAIL|INDUSTRIAL/.test(c) && /NEW/.test(c)) return ['CommercialConstruction', 'New'];
  if (/SINGLE FAMILY|DWELLING|RESIDEN|TOWN ?HO|DUPLEX/.test(c) && !/ACCESSORY/.test(c)) return ['ResidentialConstruction', 'New'];
  return ['GeneralBuilding', null]; // RES ACC, OTH RES, OTH COM, COM TOW, TEMP CONST, CIC, accessory structures
}

// Lilburn EnerGov case types
const LIL_STATUS = { Complete: 'Completed', Active: 'Permitted', Void: 'Cancelled', Rejected: 'Cancelled', Hold: 'OnHold', 'In Review': 'Planned', Submitted: 'Planned', 'Submitted Online': 'Planned' };
export function classifyLilburn(t) {
  const c = str(t) ?? '';
  if (/^(Sign|Temporary Use|Vacant\/Foreclosed|STR |Zoning|Non-Residential CO|Residential CO)/.test(c)) return null; // not property work
  const res = /\(Residential\)/.test(c);
  if (/^Land Disturbance/.test(c)) return ['SiteDevelopment', null];
  if (/ - New$/.test(c) && /^Building/.test(c)) return [res ? 'ResidentialConstruction' : 'CommercialConstruction', 'New'];
  if (/ - Shell$/.test(c)) return ['CommercialConstruction', 'New'];
  if (/ - Addition$/.test(c)) return ['BuildingAddition', 'Addition'];
  if (/ - Demolition/.test(c)) return ['Demolition', 'Remove'];
  if (/ - Electrical$/.test(c)) return ['Electrical', null];
  if (/ - Mechanical$/.test(c)) return ['MechanicalHVAC', null];
  if (/ - Plumbing$/.test(c)) return ['Plumbing', null];
  if (/ - Pool/.test(c)) return ['PoolSpaInstallation', 'New'];
  if (/ - (Renovation\/Alteration|Interior Finish)$/.test(c)) return ['GeneralBuilding', 'Alteration'];
  if (/Tall Structure \(TSP\) - New$/.test(c)) return ['GeneralBuilding', 'New'];
  if (/Tall Structure \(TSP\) - Alteration/.test(c)) return ['GeneralBuilding', 'Alteration'];
  if (/ - (Other Trade|Accessory Structure|Retaining Wall)$/.test(c)) return ['GeneralBuilding', null];
  return ['GeneralBuilding', null];
}

// Peachtree Corners categories
export function classifyPtc(cat) {
  const c = (str(cat) ?? '').toUpperCase();
  if (!c) return ['GeneralBuilding', null];
  if (/^SIGN|SIGN BASE|^DEVELOPMENT$/.test(c)) return null; // signs; "Development" = land development plan, not a building permit
  const com = /^COM/.test(c);
  if (/REROOF|ROOF/.test(c)) return ['Roofing', 'Replacement'];
  if (/DEMOLITION/.test(c)) return ['Demolition', 'Remove'];
  if (/ADDITION/.test(c)) return ['BuildingAddition', 'Addition'];
  if (/NEW/.test(c)) return [com ? 'CommercialConstruction' : 'ResidentialConstruction', 'New'];
  if (/ELECTRICAL|SERVICE UPGRADE|LOW VOLTAGE/.test(c)) return ['Electrical', null];
  if (/MECHANICAL|FURNACE/.test(c)) return ['MechanicalHVAC', null];
  if (/PLUMBING|WATER HEATER/.test(c)) return ['Plumbing', null];
  if (/SWIMMING POOL/.test(c)) return ['PoolSpaInstallation', 'New'];
  if (/SIDING/.test(c)) return ['ExteriorOpeningsAndFinishes', null];
  if (/FENCE/.test(c)) return ['Fencing', null];
  if (/IRRIGATION/.test(c)) return ['LandscapeIrrigation', null];
  if (/ALTERATION|RENO|REMODEL/.test(c)) return ['GeneralBuilding', 'Alteration'];
  return ['GeneralBuilding', null]; // deck, racking, tower co-locate, retaining wall, storage building, gazebo
}
// one Peachtree Corners row -> common fields, whatever the month's column names
function ptcRow(a) {
  const num = str(a.USER_PermitNumber ?? a.USER_Permi ?? a.Permit__ ?? a.PermitNum ?? a.Permit_Lis);
  const addr = str(a.USER_AddressDisplayString ?? a.USER_Addre ?? a.Address ?? a.F2);
  const cat = str(a.USER_Category ?? a.USER_Categ ?? a.Category ?? a.F5);
  const issuedRaw = a.USER_DateIssued ?? a.USER_Date_ ?? a.Date_Issue ?? a.F7;
  const issued = typeof issuedRaw === 'number' ? epochDay(issuedRaw) : day(issuedRaw);
  const finaled = typeof a.USER_DateFinaled === 'number' ? epochDay(a.USER_DateFinaled) : null;
  const parcel = str(a.USER_ParcelNumber);
  return { num, addr, cat, issued, finaled, parcel };
}

const toReq = (cache, url) => { let r = cache.get(url); if (!r) { const u = new URL(url); const mv = {}; for (const [k, v] of u.searchParams) (mv[k] ??= []).push(v); r = { method: 'GET', url: `${u.origin}${u.pathname}`, multiValueQueryString: mv }; cache.set(url, r); } return r; };
// the archive manifest's url is the scheme-less capture URL actually fetched (refetch-wayback-schemeless.mjs);
// refuse any other form rather than rewrite it
const lexUrl = (u) => { if (/id_\/https?:/.test(u)) throw new Error(`archive URL not re-fetched in scheme-less form: ${u}`); return u; };

if (process.argv[1] === import.meta.filename) {
  const [src, out, ...rest] = process.argv.slice(2);
  if (!src || !out) { console.error('usage: node transform.mjs <source dir> <out-dir> [--sample N]'); process.exit(1); }
  const opt = (k) => (rest.includes(k) ? rest[rest.indexOf(k) + 1] : null);
  const groups = await groupCids();
  // roll: PIN -> district; address indexes per city district
  const roll = new Set(); const idx = { lilburn: new Map(), 'peachtree-corners': new Map(), county: new Map(), snellville: new Map() }; const loose = { snellville: new Map(), lilburn: new Map(), 'peachtree-corners': new Map() };
  const lines = readFileSync(`${COUNTY_SOURCE}/2026 Property Ownership.tsv`, 'utf8').split('\n');
  const H = lines[0].split('\t'); const iPin = H.indexOf('PIN'), iSt = H.indexOf('PROPERTYSTREET'), iD = H.indexOf('DISTNUM'), iZ = H.indexOf('PROPERTYZip');
  if (iZ < 0) throw new Error('roll has no PROPERTYZip column');
  const zipOf = new Map(); const looseAll = new Map(); const byNum = new Map(); // v4: county-wide loose index, ZIP per parcel
  for (const l of lines.slice(1)) {
    const f = l.split('\t'); const pin = f[iPin]?.trim(); if (!pin) continue; roll.add(pin);
    zipOf.set(pin, (f[iZ] ?? '').trim().slice(0, 5));
    { const lk = looseKey(f[iSt]); if (lk) { (looseAll.get(lk) ?? looseAll.set(lk, new Set()).get(lk)).add(pin); const [n, st] = lk.split('|'); (byNum.get(n) ?? byNum.set(n, new Map()).get(n)).set(st, looseAll.get(lk)); } }
    const d = (f[iD] ?? '').trim(); const city = /^0?7(F[ET])?$/.test(d) ? 'lilburn' : /^20/.test(d) ? 'peachtree-corners' : /^10[ES]?$/.test(d) ? 'snellville' : null;
    if (city) { const lk = looseKey(f[iSt]); if (lk) (loose[city].get(lk) ?? loose[city].set(lk, new Set()).get(lk)).add(pin); }
    const k = addrKey(f[iSt]);
    if (k) { (idx.county.get(k) ?? idx.county.set(k, new Set()).get(k)).add(pin); if (city) (idx[city].get(k) ?? idx[city].set(k, new Set()).get(k)).add(pin); }
  }
  const byParcel = new Map(); const unjoined = []; const reqCache = new Map(); const per = {};
  const P = (j) => (per[j] ??= { rows: 0, skipped_not_property_work: 0, duplicate: 0, joined: 0, joined_by_parcel: 0, joined_by_address: 0, joined_by_address_loose: 0, joined_by_address_zip: 0, joined_by_address_fuzzy: 0, joined_by_address_countywide: 0, unjoined: {}, unclassified: {}, first: null, last: null, properties: new Set() });
  const seen = new Set(); const links = [];
  // v4 rules after the exact key failed (measure-linking.mjs link(), without its unit rule); each needs exactly one roll parcel
  const zipIn = (addr) => String(addr ?? '').match(/\b(3\d{4})\b\s*$/)?.[1] ?? null;
  const linkLoose = (addr, zip) => {
    const lk = looseKey(addr); if (!lk) return [null, 'unparsable'];
    const h = looseAll.get(lk);
    if (h?.size === 1) return [[...h][0], 'address_loose'];
    if (h) { if (zip) { const z = [...h].filter((p) => zipOf.get(p) === zip); if (z.length === 1) return [z[0], 'address_zip']; } return [null, 'several']; }
    const [n, st] = lk.split('|'); if (!zip || st.length < 6) return [null, 'not_on_roll'];
    const cands = []; for (const [s2, set] of byNum.get(n) ?? []) if (st !== s2 && lev1(st, s2)) for (const p of set) if (zipOf.get(p) === zip) cands.push(p);
    return cands.length === 1 ? [cands[0], 'address_fuzzy'] : [null, cands.length ? 'one_edit_on_several' : 'not_on_roll'];
  };
  // county-wide for a city row the v3 rules left unjoined: exact key, then the rules above
  const wide = (addr, zip) => { const k = addrKey(addr); const x = k ? idx.county.get(k) : null; return x?.size === 1 ? [[...x][0], 'address_countywide'] : linkLoose(addr, zip); };
  const put = (j, pin, id, record, how) => {
    const p = P(j); const k = `${id}|${pin}`;
    if (seen.has(k)) { p.duplicate++; return; } seen.add(k);
    const dir = pin.replace(/[^A-Za-z0-9._-]/g, '_');
    (byParcel.get(dir) ?? byParcel.set(dir, []).get(dir)).push({ record, sort: `${record.permit_issue_date ?? record.application_received_date ?? '9999'}|${id}` });
    p.joined++; p[`joined_by_${how}`] = (p[`joined_by_${how}`] ?? 0) + 1; p.properties.add(pin); links.push({ jurisdiction: j, id, parcel: pin, rule: how });
    const d = record.permit_issue_date; if (d) { if (!p.first || d < p.first) p.first = d; if (!p.last || d > p.last) p.last = d; }
  };
  const miss = (j, reason, row) => { tally(P(j).unjoined, reason); unjoined.push({ jurisdiction: j, reason, ...row }); };
  const resolve = (j, pinRaw, addr) => {
    if (pinRaw) { const pin = pinRaw.startsWith('R') ? pinRaw : `R${pinRaw}`; if (roll.has(pin)) return [pin, 'parcel']; }
    const k = addrKey(addr); const hits = k ? idx[j].get(k) : null;
    if (hits?.size === 1) return [[...hits][0], 'address'];
    if (!hits) { const lk = looseKey(addr); const lh = lk ? loose[j].get(lk) : null; if (lh?.size === 1) return [[...lh][0], 'address_loose']; } // v3
    return [null, pinRaw ? 'parcel_not_on_roll' : !k ? 'no_parcel_unparsable_address' : !hits ? 'no_parcel_address_not_on_roll' : 'no_parcel_address_on_several_parcels'];
  };

  // 1. Gwinnett County (unincorporated): archive 2010-2021 + v1 2022-2026, oldest issue first
  const county = [];
  for (const f of ['unincorporated-archive/permits-raw.ndjson', 'unincorporated-2022/permits-raw.ndjson']) {
    for (const l of readFileSync(`${src}/${f}`, 'utf8').split('\n')) if (l) county.push(JSON.parse(l));
  }
  const isoOf = (p) => day(p.issued_on) ?? '9999';
  county.sort((a, b) => (isoOf(a) < isoOf(b) ? -1 : isoOf(a) > isoOf(b) ? 1 : 0));
  for (const p of county) {
    const j = 'unincorporated'; P(j).rows++;
    const pin = str(p.parcel) ? `R${str(p.parcel)}` : null;
    if (!pin) { miss(j, 'no_parcel', { case_number: p.case_number, pdf: p.pdf_file }); continue; }
    let how = 'parcel', rpin = pin;
    if (!roll.has(pin)) { // v3: retired / split PIN -> printed address on exactly one roll parcel county-wide
      const k = addrKey(p.address_city); const hits = k ? idx.county.get(k) : null;
      const [lp, lh] = hits?.size === 1 ? [null, null] : linkLoose(p.address_city, zipIn(p.address_city)); // v4 (E)
      if (lp) { rpin = lp; how = lh; }
      else if (hits?.size !== 1) { miss(j, k ? (hits ? 'parcel_not_on_roll_address_on_several_parcels' : 'parcel_not_on_roll_address_not_on_roll') : 'parcel_not_on_roll_unparsable_address', { case_number: p.case_number, parcel: p.parcel, address: p.address_city, pdf: p.pdf_file }); continue; }
      if (!lp) { rpin = [...hits][0]; how = 'address'; }
    }
    const id = p.case_number ?? `${p.pdf_file}#block${p.block}`;
    const { type, action } = classify(p);
    if (!type) tally(P(j).unclassified, `${p.type_of_work ?? 'null'} / ${p.census_code ?? 'null'}`);
    const record = permit({ request: { method: 'GET', url: lexUrl(p.pdf_url), multiValueQueryString: {} }, id, number: p.case_number ?? null, type, status: 'Permitted', action, issued: day(p.issued_on) });
    put(j, rpin, id, record, how);
  }

  // 1b. Gwinnett County ACA: case numbers the weekly reports miss (dedupe by case number against section 1)
  const acaDir = `${src}/aca`;
  if (existsSync(`${acaDir}/grid`)) {
    const j = 'unincorporated-aca';
    const inV2 = new Set(county.map((p) => p.case_number).filter(Boolean));
    const gz = (d) => (existsSync(d) ? readdirSync(d).filter((f) => f.endsWith('.ndjson.gz')).sort().flatMap((f) => gunzipSync(readFileSync(`${d}/${f}`)).toString('utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))) : []);
    const years = readdirSync(`${acaDir}/grid`).filter((y) => /^\d{4}$/.test(y)).sort();
    const details = new Map(); for (const y of years) for (const d of gz(`${acaDir}/detail/${y}`)) details.set(d.case_number, d);
    const field = (t, re) => { const m = t?.match(re); return m ? m[1].replace(/\s*\|\s*$/, '').trim() || null : null; };
    const done = new Set();
    for (const y of years) for (const r of gz(`${acaDir}/grid/${y}`)) {
      if (!r.case_number || done.has(r.case_number)) continue; done.add(r.case_number);
      P(j).rows++;
      const issuedSt = /Issued|Final/i.test(r.status ?? ''); const reg = /Registration/i.test(r.record_type ?? '');
      const laterSt = !issuedSt && !reg && /^(Renewed|Extended|Completed|Expired)$/i.test(r.status ?? ''); // v4 (H, I)
      const closedSt = rest.includes('--aca-closed') && !issuedSt && !reg && /^Closed$/i.test(r.status ?? ''); // v4b (G)
      if (!issuedSt && !laterSt && !closedSt) { P(j).skipped_not_property_work++; continue; }
      const jj = closedSt ? 'unincorporated-aca-closed' : j; if (closedSt) { P(jj).rows++; P(j).rows--; }
      if (inV2.has(r.case_number)) { P(jj).duplicate++; continue; }
      const d = details.get(r.case_number); const t = d?.text ?? null;
      const parcelRaw = field(t, /Parcel Number:\s*\|?\s*([0-9]{4}[A-Z]?\s[0-9]{3}[A-Z]?)/);
      const fromParcel = parcelRaw ? `R${parcelRaw.replace(/\s+/, ' ')}` : null;
      let pin = null, how = null;
      if (fromParcel && roll.has(fromParcel)) { pin = fromParcel; how = 'parcel'; }
      else { const k = addrKey(r.address); const hits = k ? idx.county.get(k) : null; const [lp, lh] = hits?.size === 1 || reg ? [null, null] : linkLoose(r.address, zipIn(r.address)); // v4 (B, C)
        if (hits?.size === 1) { pin = [...hits][0]; how = 'address'; } else if (lp) { pin = lp; how = lh; } else { miss(jj, fromParcel ? 'parcel_not_on_roll' : !d ? (k ? (hits ? 'no_detail_address_on_several_parcels' : 'no_detail_address_not_on_roll') : 'no_detail_unparsable_address') : 'no_parcel_on_detail', { case_number: r.case_number, parcel: parcelRaw, address: r.address }); continue; } }
      const p = { type_of_work: field(t, /Type of Work[^:]*:\s*([^|]+)/), census_code: field(t, /Census Code[^:]*::?\s*([^|]+)/), use: field(t, /\bUse:\s*([^|]+)/) };
      let { type, action } = classify(p);
      if (!type) {
        const rt = r.record_type ?? '';
        if (/Electrical/i.test(rt)) type = 'Electrical'; else if (/Mechanical|HVAC/i.test(rt)) type = 'MechanicalHVAC'; else if (/Plumbing|Water Heater/i.test(rt)) type = 'Plumbing';
        else if (/Demolition/i.test(rt)) { type = 'Demolition'; action = 'Remove'; } else if (/Pool/i.test(rt)) type = 'PoolSpaInstallation';
        else if (/Building|Residential|Commercial/i.test(rt)) type = 'GeneralBuilding';
        if (!type) tally(P(jj).unclassified, `${p.type_of_work ?? 'null'} / ${rt || 'null'}`);
      }
      const url = new URL(r.detail_url); const mv = {}; for (const [k, v] of url.searchParams) (mv[k] ??= []).push(v);
      const record = permit({ request: { method: 'GET', url: `${url.origin}${url.pathname}`, multiValueQueryString: mv }, id: r.case_number, number: r.case_number, type, action, status: /^(Expired|Closed)$/i.test(r.status) ? null : /^Completed$/i.test(r.status) ? 'Completed' : 'Permitted', applied: notFuture(day(r.date)) });
      const before = P(jj).joined; put(jj, pin, r.case_number, record, how);
      if (P(jj).joined > before) { const sc = issuedSt ? 'issued' : r.status.toLowerCase(); tally((P(jj).joined_by_status_and_rule ??= {}), `${sc}|${how}`); }
    }
  }

  // 2. Lilburn EnerGov
  const lilDir = `${src}/lilburn`;
  if (existsSync(lilDir)) {
    const body = JSON.parse(readFileSync(`${lilDir}/request-body.json`, 'utf8'));
    const url = 'https://energov.cityoflilburn.com/energov_prod/selfservice/api/energov/search/search';
    for (const f of readdirSync(lilDir).filter((x) => /^page-\d+\.json$/.test(x)).sort()) {
      const page = Number(f.match(/\d+/)[0]);
      const request = { method: 'POST', url, headers: { 'content-type': 'application/json' }, json: { ...body, PageNumber: page } }; // lexicon: application/json carries `json`, not `body`
      for (const r of JSON.parse(readFileSync(`${lilDir}/${f}`, 'utf8')).Result.EntityResults) {
        const j = 'lilburn'; P(j).rows++;
        const cls = classifyLilburn(r.CaseType);
        if (!cls) { P(j).skipped_not_property_work++; continue; }
        // AddressDisplay runs city/state/ZIP onto the street without a comma: key from the structured parts
        const a = r.Address ?? {};
        const street = [a.AddressLine1, a.PreDirection, a.AddressLine2, a.StreetTypeName, a.PostDirection].map(str).filter(Boolean).join(' ');
        let [pin, how] = resolve(j, str(r.MainParcel), street || null);
        if (!pin && street) { const [wp, wh] = wide(street, str(a.PostalCode)?.slice(0, 5) ?? zipIn(r.AddressDisplay)); if (wp) { pin = wp; how = wh; } } // v4 (E)
        if (!pin) { miss(j, how, { case_number: r.CaseNumber, parcel: r.MainParcel, address: r.AddressDisplay }); continue; }
        const record = permit({ request, id: r.CaseNumber, number: r.CaseNumber, type: cls[0], action: cls[1], status: LIL_STATUS[r.CaseStatus] ?? null,
          issued: notFuture(isoDay(r.IssueDate)), applied: notFuture(isoDay(r.ApplyDate)), finaled: notFuture(isoDay(r.FinalDate)) });
        put(j, pin, r.CaseNumber, record, how);
      }
    }
  }

  // 3. Peachtree Corners ArcGIS Online monthly layers
  const ptcDir = `${src}/peachtree-corners`;
  if (existsSync(ptcDir)) {
    for (const layer of readdirSync(ptcDir).sort()) {
      const f = `${ptcDir}/${layer}/rows.ndjson.gz`; if (!existsSync(f)) continue;
      for (const l of gunzipSync(readFileSync(f)).toString('utf8').split('\n')) {
        if (!l) continue; const row = JSON.parse(l); const j = 'peachtree-corners'; P(j).rows++;
        const x = ptcRow(row.attributes);
        const cls = classifyPtc(x.cat);
        if (!cls) { P(j).skipped_not_property_work++; continue; }
        if (!x.num) { miss(j, 'no_permit_number', { layer, address: x.addr }); continue; }
        let [pin, how] = resolve(j, x.parcel, x.addr);
        if (!pin && x.addr) { const [wp, wh] = wide(x.addr, zipIn(x.addr)); if (wp) { pin = wp; how = wh; } } // v4 (E)
        if (!pin) { miss(j, how, { permit: x.num, parcel: x.parcel, address: x.addr, layer }); continue; }
        const record = permit({ request: toReq(reqCache, row.request_url), id: x.num, number: x.num, type: cls[0], action: cls[1], status: x.finaled ? 'Completed' : 'Permitted', issued: notFuture(x.issued), finaled: notFuture(x.finaled) });
        put(j, pin, x.num, record, how);
      }
    }
  }

  // 4. Snellville monthly "building permits issued" reports (OCR of the city's scanned PDFs; parse-snellville.mjs)
  const snvFile = `${src}/snellville/permits-raw.ndjson`;
  if (existsSync(snvFile)) {
    const fuzzyIdx = new Map(); for (const [k, set] of loose.snellville) { const [n, st] = k.split('|'); (fuzzyIdx.get(n) ?? fuzzyIdx.set(n, []).get(n)).push([st, set]); }
    const done = new Set();
    for (const l of readFileSync(snvFile, 'utf8').split('\n')) {
      if (!l) continue; const r = JSON.parse(l); const j = 'snellville'; P(j).rows++;
      if (!r.project) { miss(j, 'no_project_number', { file: r.file, page: r.page }); continue; }
      if (done.has(r.project)) { P(j).duplicate++; continue; } done.add(r.project); // a project re-printed in a later month
      const cls = classifySnellville(r.type_code, r.type_desc, r.description);
      if (!cls) { P(j).skipped_not_property_work++; continue; }
      let pin = null, how = null, fuzzyRejected = false;
      const k = addrKey(r.address); const ex = k ? idx.snellville.get(k) : null;
      if (r.parcel && roll.has(`R${r.parcel}`)) { pin = `R${r.parcel}`; how = 'parcel'; } // 2003-2006 cards print the Real Estate ID
      else if (ex?.size === 1) { pin = [...ex][0]; how = 'address'; }
      else { const lk = looseKey(r.address); const lh = lk ? loose.snellville.get(lk) : null;
        if (lh?.size === 1) { pin = [...lh][0]; how = 'address_loose'; }
        else if (lk && !lh) { const [n, st] = lk.split('|'); const c = (fuzzyIdx.get(n) ?? []).filter(([s2]) => lev1(st, s2)); if (c.length === 1 && c[0][1].size === 1) fuzzyRejected = true; /* coordinator 2026-11-27: one-edit street matches not accepted */ } }
      if (!pin && r.address) { const [wp, wh] = wide(r.address, zipIn(r.address)); if (wp) { pin = wp; how = wh; } } // v4 (E)
      if (!pin && fuzzyRejected) { miss(j, 'fuzzy_match_rejected', { project: r.project, address: r.address, file: r.file, page: r.page }); continue; }
      if (!pin) { miss(j, !k ? 'unparsable_address' : ex || false ? 'address_on_several_parcels' : 'address_not_on_roll', { project: r.project, address: r.address, file: r.file, page: r.page }); continue; }
      const record = permit({ request: { method: 'GET', url: r.pdf_url, multiValueQueryString: {} }, id: `SNV-${r.project}`, number: r.project, type: cls[0], action: cls[1],
        status: r.completed ? 'Completed' : 'Permitted', issued: notFuture(r.issued), applied: notFuture(r.applied), finaled: notFuture(r.completed) });
      put(j, pin, `SNV-${r.project}`, record, how);
    }
  }

  // 5. v4b (J): county Septic Tank Records layer, keyed by the printed PIN
  const sepDir = `${src}/septic`;
  if (existsSync(sepDir)) {
    const j = 'county-septic';
    const urlOf = new Map(readFileSync(`${sepDir}/receipts.ndjson`, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((r) => r.status === '200').map((r) => [r.file, r.url]));
    for (const f of readdirSync(sepDir).filter((x) => /^page-\d+\.json$/.test(x)).sort()) {
      const url = urlOf.get(f); if (!url) throw new Error(`septic ${f}: no receipt`);
      const d = JSON.parse(readFileSync(`${sepDir}/${f}`, 'utf8')); if (!d.features) throw new Error(`septic ${f}: no features`);
      for (const { attributes: a } of d.features) {
        P(j).rows++;
        const raw = str(a.PIN), doc = str(a.DOC_NAME);
        if (!raw || !doc) { miss(j, 'no_parcel', { objectid: a.OBJECTID }); continue; }
        const pin = `R${raw}`;
        if (!roll.has(pin)) { miss(j, 'parcel_not_on_roll', { objectid: a.OBJECTID, parcel: raw, doc_name: doc }); continue; }
        put(j, pin, `SEPTIC-${doc}`, permit({ request: toReq(reqCache, url), id: doc, number: null, type: 'Plumbing', status: null }), 'septic_pin');
      }
    }
  }

  if (opt('--parcels-out')) { // v3: per-jurisdiction parcel list for coverage measurement (no effect on the output)
    const rows = []; for (const [j, v] of Object.entries(per)) for (const pin of v.properties) rows.push(`${j}\t${pin}`);
    (await import('node:fs')).writeFileSync(opt('--parcels-out'), rows.join('\n') + '\n');
  }
  // v3: --sample-jurisdiction <key> restricts a --sample run to that jurisdiction's parcels (validation of a new source)
  const sj = opt('--sample-jurisdiction');
  const byParcelOut = sj ? new Map([...byParcel].filter(([dir]) => [...(per[sj]?.properties ?? [])].some((pin) => pin.replace(/[^A-Za-z0-9._-]/g, '_') === dir))) : byParcel;
  const res = writeProperties({
    out, byParcel: byParcelOut, groups, sample: opt('--sample') ? Number(opt('--sample')) : null,
    county: { transform: COUNTY_TRANSFORM, source: COUNTY_SOURCE, flag: '--pins', heapGb: 8 },
    features: (id, ps) => ps.map((x) => `${x.record.improvement_type}|${x.record.improvement_action}`),
  });
  writeUnjoined(out, unjoined);
  writeFileSync(`${dirname(out)}/links.ndjson.gz`, gzipSync(links.map((r) => JSON.stringify(r)).join('\n') + '\n')); // v4: every permit's link rule
  const by_jurisdiction = Object.fromEntries(Object.entries(per).map(([k, v]) => [k, { ...v, properties: v.properties.size }]));
  const joined = Object.values(per).reduce((s, v) => s + v.joined, 0);
  console.log(JSON.stringify({ permit_rows: Object.values(per).reduce((s, v) => s + v.rows, 0), permits_joined: joined, parcels_with_permits: byParcel.size, by_jurisdiction, ...res, unjoined: res.unjoined.length, distribution: distribution(byParcel), seed_group: groups.seed, pi_group: groups.pi, property_improvement_group: groups.pi }));
}
