#!/usr/bin/env node
// ===== v6 (2026-12-01, Oracle runtime; data/artifacts/permits/maricopa-az/v6) = v5 (every source and rule, unchanged) with
//   * Chandler and Goodyear (aca-prod.accela.com grid harvest) read from the snapshot of the live Oracle harvest taken for this build
//     (v6/source-cut/chandler, goodyear: every window whose receipt is written), instead of v4's 2026-11-30 cut;
//   * Tempe ePermits (epermits.tempe.gov/CitizenAccess, Accela ACA module Building, 2000-2018 slow harvest; v6/source-cut/tempe-epermits/grid):
//     one permit per record number (newest harvest row wins), same classification and address join as Chandler (house number + normalised
//     street + ZIP equal to exactly one Secured Master situs address); a number already held by the Tempe hub layer (tempe/) or the Tempe
//     Internet Archive reports (tempe-wayback/) is not repeated; record types that are not property work (investigation, development fees,
//     water/sewer, revisions, zoning) are left out. Source label 'Tempe (ePermits)', addition '7 Tempe ePermits'.
// The published build b rules (drop the address-also permits and the non-construction county permit-history case types) are applied after
// the transform by scripts/permits-v6/derive.mjs, exactly as build b of v5 was derived.
// ===== v5 (2026-11-30, repair/maricopa-az-permits-v5) = v4 (every source and rule, unchanged, read from v4's source-cut) plus, in this order:
//   rule relink_address_points   every v4-source permit still unjoined after v4's link rules: its normalised full address equals county address
//                     point(s) (gis.maricopa.gov GIO/PermittingSupport/MapServer/0) inside the issuer's postal cities, and every such point lies
//                     inside the same single Secured Master parcel polygon (derived/address-points-parcels.ndjson.gz, scripts/prep-v5.mjs).
//   Scottsdale My_Neighborhood/MapServer/1 "Building Permits" (source/scottsdale-my-neighborhood-permits): permits whose (number, issue day) is
//                     not in the held OpenData_Tabular/12 table (mainly 1988-1997; numbers were reused from 1998). id "SMN-<number>-<yyyymmdd>".
//   Mesa cu25-6qwx "Building Inspections - Public" (source/mesa-inspections-cu25): permit numbers in neither dzpk-hxfb nor the submittals log.
//                     id "MINSP-<number>".
//   County "Permit History (Point)" GIO/PermitHistory/MapServer/43 (source/county-permit-history-point): ONLY case types Building (Residential /
//                     Commercial), Swimming Pool Permit Review, Grading and Infrastructure, Onsite Wastewater (Review), Floodplain Use Permit;
//                     right-of-way, drinking water and wastewater construction and every other case type are left out. A case number whose
//                     county-layer / weekly-report permit joined is not repeated. Point-in-parcel link only. id "MCPH-<case number>".
//   Glendale BP505 monthly reports Jan 2003 - Feb 2004 (Internet Archive captures of glendaleaz.com, source/glendale-wayback-missing{,-retry},
//                     derived/glendale-bp505.rows.ndjson.gz from scripts/parse-glendale-bp505.py). id "GLB-<number>".
//   rule address_also  a Phoenix / Mesa / Scottsdale / County permit that joined by a valid printed APN, whose full site address names exactly
//                     one OTHER parcel, and that parcel has no permit from anything above: the permit is written there too, with
//                     request_identifier "<id>#<parcel>" (not Gilbert).
// New sources join as measured (scripts/evaljoin.mjs): full-line address in the issuer's postal cities ('address' / 'address_building'), else
// the point inside exactly one Secured Master parcel ('spatial'; for Scottsdale / Mesa a coordinate that more than 3 distinct addresses share
// is not used, as in v4). They do not go through v4's link rules. Within a new source the first joinable row per type + number is kept.
// Every written permit is listed in permit-labels.ndjson.gz next to the properties directory: parcel, request_identifier, source label,
// link-rule label and the v5 addition it belongs to (the lexicon record allows no extra keys). PERMITS_NO_V5_RULES=1 gives v4's joins.
// Properties are written flat (no data/ folder) for Elephant CLI 2 (write-flat.mjs).
// NOT used: source/goodyear-permitted-buildings, gismaps.glendaleaz.com, the Tempe ePermits harvest.
// ===== v4 (2026-11-30, repair/maricopa-az-permits-v4) = v3 plus, in this order after every v3 source:
//   county-archive/   Maricopa County P&D Weekly Permit Activity Reports, the county's own live archive
//                     (https://www.maricopa.gov/Archive.aspx?AMID=128; yearly XLS 2008-2011, weekly XLS/XLSX 2012-2026), parsed by
//                     repair/maricopa-az-permits-v4/scripts/parse-county-archive.py; PARCEL NO = APN, job address fallback. A tracking
//                     number that is in the county layer (county/, any row) is dropped (the layer keeps it). id "MCW-<number>".
//   glendale-wayback-com/  Glendale Hansen reports (HNBP120 / HNBP160) archived by the Internet Archive under the city's former
//                     domain glendaleaz.com (id_ captures, manifest receipts); numbers already in glendale-wayback/ dropped. id "GLC-<number>".
//   mesa-submittals/  Mesa Socrata kg7m-y6f3 "Permit Submittals and Resubmittals Logged In" (Accela record log 2017 on): one record per
//                     record_id NOT in dzpk-hxfb (leading zeros ignored); Sign and Master Plan records skipped; address, then point. id "MSUB-<id>".
//   scottsdale-co/    Scottsdale OpenData_Tabular/15 Certificates Of Occupancy: written only for a permit number whose Scottsdale permit
//                     (scottsdale/) did NOT join, so no permit is written twice; full-line address join in SCOTTSDALE. id "SCO-<permit_id>".
//   phoenix-layer/    maps.phoenix.gov Public/Planning_Permit/MapServer/1 "Permits" (2015 on): written when (type, number) is not in the PDD
//                     export, or its PDD permit did not join; address (PHOENIX / LAVEEN), then point. id "PHXL-<type>-<number>".
//   adwr-wells55/     ADWR Well Registry (Wells 55), COUNTY=MARICOPA: only wells in links.csv (owner address equal to exactly one Secured
//                     Master situs line, ZIP agreeing, and that parcel's centroid within 1,000 m of the registry point; built by
//                     repair/maricopa-az-permits-v4 evaluation). improvement_type WellPermit. id "ADWR55-<registry id>".
// Point joins of the new coordinate sources use spatial-join-v4/spatial-lookup.json (point inside exactly one Secured Master parcel,
// coordinate not shared by more than 3 distinct addresses), merged with v3's lookup.
// v4 link rules (repair/maricopa-az-permits-v3/scripts/probe-links.mjs), tried on every permit still unjoined after all of the
// above, unique match only: link_bare_address (house number + street words without directions / suffix / unit, exactly one parcel
// county-wide); link_retired_apn_base (retired APN whose 8-digit book-map-parcel base has exactly one current parcel, or several and
// the bare address picks exactly one); link_street_edit1 (same house number, street name one edit away from exactly one street that
// has that number, and that bare address is exactly one parcel). PERMITS_NO_LINK_RULES=1 turns them off.
// ===== v3 header follows
// Maricopa County, AZ, building permits, v2 (follow-up group to transforms/maricopa-az-permits): the Mesa and
// Scottsdale permits of v1, mapped exactly as v1 maps them (same classify / status tables, imported), plus
//   phoenix/   City of Phoenix PDD "Issued Permit Data Search" CSV export, one file per year (2002 per month
//              / day where the server refused the year), PermitType=PERS (all building permits), 1993 on
//              (repair/maricopa-az-permits-v2/scripts/fetch-phoenix-pdd.mjs; Parcel = APN with dashes)
//   gilbert/   Town of Gilbert EnerGov permits table, OD/Growth_Development_Tables_1/MapServer/3 (ParcelNumber)
//   county/    Maricopa County Planning & Development building permits (unincorporated county),
//              services.arcgis.com/ykpntM6e3tHvzKRJ Building_Permits_(view)/FeatureServer/0 (APNDash)
//   peoria/    City of Peoria Accela building permits, Accela/Peoria_Building_Permit_All/FeatureServer/3 (APN;
//              current / recent permits only)
//   tempe/     City of Tempe "Permits Issued by Building Safety", building_permits/FeatureServer/0 (no parcel
//              field: exact address join, house number + normalised street + ZIP equal to exactly one
//              Secured Master situs address in TEMPE)
// v3 adds Accela Citizen Access date-window harvests (repair/maricopa-az-permits-v3/scripts/fetch-aca.mjs, grid mode):
//   chandler/     City of Chandler ACA (aca-prod.accela.com/CHANDLER, module DevServices)
//   peoria-aca/   City of Peoria ACA (devservices.peoriaaz.gov/devservices, module Building), full history; a permit
//                 number also in the Peoria GIS layer (peoria/, which has the APN) is taken from the layer only
// ACA grid rows carry no parcel number: exact site-address join (house number + normalised street + ZIP equal to
// exactly one Secured Master situs address, county-wide). The ACA "Date" is the record's opened (file) date,
// written as application_received_date; the request is the record's public CapDetail page (GET).
//   goodyear/, queen-creek/, avondale/, paradise-valley/  ACA agencies GOODYEAR, QC, AVONDALE, PARADISEVLY (module Building) on
//                 aca-prod.accela.com, harvested in one queue with Chandler (scripts/aca-queue.sh); joined like chandler/
//   buckeye/      City of Buckeye Tyler EnerGov CSS public search API, keyword (street name) queries, 2019 on; MainParcel = APN
// Glendale, Surprise and the other cities have no free bulk permit source (see maricopa-az-permit-sources.yaml).
//
// Join: exact APN (dashes / spaces removed, upper case) equal to a Secured Master FolioKey; Tempe by address.
// v3 address fallback (2026-11-27): a Phoenix / Mesa / Scottsdale / Gilbert / County / Peoria-layer permit whose APN is
// blank, not a parcel number or not in the Secured Master (retired by a split / combination; the Assessor publishes no
// free retired-APN lineage table) is joined when its normalised full site line (house number, directions, street,
// suffix, unit) equals exactly one Secured Master SitusAddress inside the issuer's own postal cities (ZIP must agree
// when both sides have one) -> how 'address'; or, when the permit names a unit / suite no parcel carries, the line
// without it equals exactly one parcel with no unit -> 'address_building'. Logged per permit in joined-by-address.ndjson.gz
// (flag joined_by_address); by_city.<city>.joined_by_address counts them. PERMITS_NO_ADDRESS_FALLBACK=1 turns it off.
// v3 further fallbacks (2026-11-27, after the address fallback fails, flag joined_by_address, logged the same way):
//   'spatial'          Mesa / Scottsdale / Tempe permits (not Gilbert: its points match its own valid APN only 86% of the time,
//                      vs 97-98% for Mesa / Scottsdale) with issuer coordinates: the point lies inside exactly one
//                      Assessor parcel polygon (Parcels.zip, prepared/geom.parquet) that is in the Secured Master, and the
//                      coordinate is not shared by more than 3 distinct addresses (lookup precomputed by
//                      repair/maricopa-az-permits-v3/scripts/spatial-join.py into source/spatial-join/spatial-lookup.json)
//   'subdivision_lot'  Phoenix permits: normalised Subdivision + Lot equal to exactly one Secured Master MCR_Name + Lot
//                      with SitusCity PHOENIX / LAVEEN
//   glendale-wayback/  City of Glendale Hansen permit reports (HNBP120 monthly combined, HNBP160 weekly) archived by the
//                      Internet Archive (id_ captures, receipts in manifest.json; parsed by scripts/parse-glendale-hansen.py);
//                      the city site refuses scripts, so the archived copy is the source; full-line address join in GLENDALE (or PEORIA / PHOENIX postal city)
//   avondale-wayback/  City of Avondale monthly "Building Permit Report" spreadsheets (2020 on) archived by the Internet
//                      Archive (the city site refuses scripts); full-line address join in AVONDALE (or a neighbour postal city); a number also in the
//                      Avondale ACA harvest (avondale/) is taken from there only
//   tempe-wayback/     City of Tempe "Building Permits Issued" fiscal-year / monthly spreadsheets (FY 2017-18 on) archived
//                      by the Internet Archive; APN (Parcel) join with the address fallback; only permit numbers NOT in
//                      the Tempe hub layer (tempe/, 2019 on) are added
//   surprise-wayback/  City of Surprise permit lists (Permits Issued For Construction; Commercial / residential Permits
//                      Completed; 2014-2021 versions, PDF and Excel) archived by the Internet Archive (the city site sits
//                      behind a login and Cloudflare); section heading = permit kind; full-line address join in SURPRISE
//                      (numbered streets written without the ordinal, "N 161 DR", get it: "N 161ST DR"); PDFs parsed by
//                      scripts/parse-surprise-pdf.py into rows-pdf.ndjson.gz
// Spreadsheet rows parsed by repair/maricopa-az-permits-v3/scripts/parse-wayback-xlsx.py into <dir>/rows.ndjson.gz.
// --join-only: print the join statistics (and the fallback's new parcels) and stop before writing properties.
// Request identifier: the source permit number. Within a city, a number that repeats on different parcels
// gets "#<parcel>" (Phoenix) or "#<row id>"; a number of a new city that collides with another city's number
// gets "@<city>" appended. Mesa and Scottsdale identifiers are exactly v1's.
//
// Not written (decision 2026-11-14): contractor, owner, applicant, phone, valuation.
//
// Usage: node transform.mjs <source dir> <out-dir> [--sample N]
import { createReadStream, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createGunzip, gunzipSync, gzipSync } from 'node:zlib';
import { createInterface } from 'node:readline';
import path from 'node:path';
import { DuckDBInstance } from '@duckdb/node-api';
import { groupCids, permit, writeUnjoined, distribution, str, tally } from '../permits-common.mjs';
import { writePropertiesFlat as writeProperties } from './write-flat.mjs';
import { classify, MESA_STATUS, SCOT_STATUS } from '../maricopa-az-permits/transform.mjs';

const HERE = import.meta.dirname;
// Oracle runtime (moved from county-repair-job 2026-12-01): data lives under DATA_DIR (default <runtime>/data).
const ORACLE_DATA = process.env.DATA_DIR ?? (() => { throw new Error('set DATA_DIR'); })();
const COUNTY_SOURCE = path.resolve(ORACLE_DATA, 'artifacts/appraisal/maricopa-az/county/source');
const V5 = path.resolve(ORACLE_DATA, 'artifacts/permits/maricopa-az/v5');
const V4_TABLES = path.resolve(ORACLE_DATA, 'artifacts/permits/maricopa-az/v4/convert-full/tables');
const S_TEP = 'Tempe (ePermits)', S_MYN = 'Scottsdale (My Neighborhood permits layer)', S_MINSP = 'Mesa (building inspections)', S_MCPH = 'Maricopa County (permit history points)', S_GLB = 'Glendale (Internet Archive reports, BP505 2003-2004)';

const isoDay = (s) => { const m = str(s)?.match(/^(\d{4})-(\d{2})-(\d{2})/); return m && m[1] >= '1900' ? `${m[1]}-${m[2]}-${m[3]}` : null; };
const epochDay = (ms) => (Number.isFinite(ms) && ms > -2208988800000 ? new Date(ms).toISOString().slice(0, 10) : null);
// "10/5/2026 12:00:00 AM" -> 2026-10-05
const usDay = (s) => { const m = str(s)?.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/); return m && m[3] >= '1900' ? `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}` : null; };
const money = (s) => { const v = str(s); if (!v) return null; const n = Number(v.replace(/[$,]/g, '')); return Number.isFinite(n) ? n : null; };
const toReq = (cache, url) => { let r = cache.get(url); if (!r) { const u = new URL(url); const mv = {}; for (const [k, v] of u.searchParams) (mv[k] ??= []).push(v); r = { method: 'GET', url: `${u.origin}${u.pathname.replace(/\(/g, '%28').replace(/\)/g, '%29')}`, multiValueQueryString: mv }; cache.set(url, r); } return r; };
const today = new Date().toISOString().slice(0, 10);
// Internet Archive capture URL with the archived URL percent-encoded as one path segment (the lexicon URL pattern allows
// no ':' / '?' in the path); web.archive.org serves the same id_ capture for the encoded form
const wbUrl = (u) => { const m = String(u).match(/^(https:\/\/web\.archive\.org\/web\/\d+id_\/)(.+)$/); return m ? m[1] + encodeURIComponent(m[2]) : u; };
const notFuture = (d) => (d && d <= today ? d : null);
const apn = (s) => str(s)?.toUpperCase().replace(/[\s-]/g, '') || null;

async function* rows(file) { for await (const l of createInterface({ input: createReadStream(file).pipe(createGunzip()), crlfDelay: Infinity })) if (l) yield JSON.parse(l); }

// RFC 4180 CSV (quoted fields, "" escapes, newlines inside quotes)
function parseCsv(text) {
  const out = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch; continue; }
    if (ch === '"') q = true; else if (ch === ',') { row.push(f); f = ''; } else if (ch === '\n') { row.push(f.replace(/\r$/, '')); out.push(row); row = []; f = ''; } else f += ch;
  }
  if (f !== '' || row.length) { row.push(f); out.push(row); }
  return out;
}

// ---- Phoenix classification: structure class first, then the permit type code
const PHX_NEW_RES = new Set(['001', '002', '003', '004', '005', '007', '101', '110', '113', '214']);
const PHX_NEW_COM = new Set(['006', '008', '009', '010', '011', '013', '014', '015', '016', '017', '018', '095', '317', '340', '341']);
export function phxClassify(code, cls, desc) {
  const c = str(code)?.toUpperCase() ?? '', k = str(cls) ?? '', d = str(desc)?.toUpperCase() ?? '';
  if (/^(SGN|WS)/.test(c) || ['800', '801', '802', '400', '401', '099'].includes(k) || /^E(HYD|TRC|LEV|FRT|ESC|LFT|DMB|WLK|RES|LUL|MAT)$/.test(c) || c === 'ELEV') return [null, null];
  if (c === 'RPV' || ['023', '027', '029', '032', '033', '024', '025', '030', '031'].includes(k)) return ['Solar', null];
  if (['039'].includes(k) || /^(RSP|RSPA|POOL|SPA)$/.test(c)) return ['PoolSpaInstallation', /^RSP/.test(c) || k === '039' ? 'New' : null];
  if (k === '037' || /FEN$/.test(c)) return ['Fencing', null];
  if (['231', '232', '233', '234', '240'].includes(k) || /^R?DEM$/.test(c)) return ['Demolition', 'Remove'];
  if (['300', '301'].includes(k) || /^(MHZ|FBB|FBBR)$/.test(c)) return ['MobileHomeRV', null];
  if (/^CDW/.test(c)) return ['DrivewayPermit', null];
  if (['600', '630', '660', '700', '730', '760'].includes(k) || /^C[A-Z]{1,3}$/.test(c)) return ['SiteDevelopment', null];
  if (k === '900' || /^F\d/.test(c)) return /SPRINK|ALARM|HOOD|FIRELINE|EXTINGUISH|STANDPIPE|FIRE PUMP/.test(d) ? ['FireProtectionSystem', /MOD/.test(d) ? 'Alteration' : null] : [null, null];
  if (k === '995') return ['MechanicalHVAC', null];
  if (k === '996') return ['Plumbing', null];
  if (k === '997') return ['Electrical', null];
  if (PHX_NEW_RES.has(k)) return ['ResidentialConstruction', 'New'];
  if (PHX_NEW_COM.has(k)) return ['CommercialConstruction', 'New'];
  if (k === '012') return ['GeneralBuilding', 'New'];
  if (k === '021') return ['ResidentialConstruction', 'Alteration'];
  if (k === '022' || k === '098') return ['CommercialConstruction', 'Alteration'];
  if (['019', '020', '040'].includes(k)) return ['GeneralBuilding', null];
  // non-structural (026 / 028) or no class: the trade in the type code / description
  const trade = d || c;
  if (/^R?E(C|M)?$|^O?E$|^ELEC$/.test(c) || /^(OTC )?ELEC/.test(d)) return ['Electrical', null];
  if (/^R?P(BI)?$|^OP$|^PLMB$|^RWH$/.test(c) || /^(OTC )?PLMB$/.test(d)) return ['Plumbing', null];
  if (/^R?MC?$|^OM$/.test(c) || /^(OTC )?MECH$/.test(d)) return ['MechanicalHVAC', null];
  if (/^R?SF[ACI]?$/.test(c)) return ['ResidentialConstruction', null];
  if (/STRUC|^R?S[MEP]*$|^O?S[MEP]*$|^O?BLD/.test(trade) || /^(R|O)?S/.test(c)) return ['GeneralBuilding', null];
  return [null, null];
}
const PHX_STATUS = { DONE: 'Completed', OPEN: 'Permitted', EXPR: null, SHAP: null };

// ---- Gilbert: records that are not permits for work on a property
const GIL_SKIP = /agreement|plan change|plan review|deviation of work|donation container|lien|technical variance|improvement district|^Z |traffic|fireworks|approval to work|group home|deferred submittal|engineering - util|encroachment|out of town water/i;
const GIL_STATUS = { Finaled: 'Completed', "Finaled  No Inspection Req'd": 'Completed', Closed: 'Completed', Issued: 'Permitted', Active: 'Permitted', 'Under Review': 'Planned', Approved: 'Planned', 'Submitted Online': 'Planned', 'Application Accepted': 'Planned', Applied: 'Planned', Cancelled: 'Cancelled', Hold: 'OnHold', Expired: null, 'Closed at Conversion': null };
export function gilClassify(type, work) {
  const t = str(type) ?? '', w = str(work) ?? '';
  if (/gas/i.test(w)) return ['GasInstallation', null];
  if (/fence/i.test(w)) return ['Fencing', null];
  if (/swimming pool|spa/i.test(t)) return ['PoolSpaInstallation', /new|standard/i.test(w) ? 'New' : null];
  if (/fire (sprink|alarm)|sprinkler|suppression|^alarm$/i.test(w)) return ['FireProtectionSystem', null];
  if (/^(electrical|plumbing|mechanical)$/i.test(w)) return classify(w, null);
  if (/demolition/i.test(t)) return ['Demolition', 'Remove'];
  if (/manuf|modular|trailer/i.test(t)) return ['MobileHomeRV', null];
  if (/grading|drainage|paving|concrete|landscape|sewer|water|dry utilities/i.test(w)) return [/landscape/i.test(w) ? 'LandscapeIrrigation' : 'SiteDevelopment', null];
  if (/sign|wireless|backflow/i.test(t)) return /backflow/i.test(t) ? ['Plumbing', null] : [null, null];
  const action = /^(new|standardized|attached sfr|custom)/i.test(w) ? 'New' : /addition|alteration/i.test(w) ? 'Alteration' : null;
  if (/residential (building|accessory)/i.test(t)) return [/accessory/i.test(t) ? 'GeneralBuilding' : 'ResidentialConstruction', action];
  if (/commercial (building|multi)/i.test(t)) return [/multi/i.test(t) ? 'ResidentialConstruction' : 'CommercialConstruction', action];
  return classify(w, t);
}

// ---- Maricopa County (unincorporated)
const CTY_SKIP = /compliance inspection|standard plan|stormwater/i;
const CTY_STATUS = { Complete: 'Completed', Issued: 'Permitted', 'In Review': 'Planned', 'Requires Customer Attention': 'Planned', 'Fees Due': 'Planned', Approved: 'Planned', 'Fees Paid': 'Planned', 'Submitted - Online': 'Planned', Submitted: 'Planned', Denied: 'Cancelled', Withdrawn: 'Cancelled', 'On Hold': 'OnHold', 'Stop Work Order': 'OnHold', Expired: null, 'Plan Approval Expired': null };
export function ctyClassify(type, work, desc) {
  const t = str(type) ?? '', w = str(work)?.replace(/\s*\(Sub Permit\)/i, '') ?? '';
  if (/^(Final Inspection|Damage Assessment Inspection|Community Residence Inspection|Signs|Wireless Tower \(WCF\)|Annual Facilities Permit \(AFP\)|Web Issued)$/i.test(w)) return w === 'Web Issued' ? classify(null, desc) : [null, null];
  if (/grading|subdivision infrastructure/i.test(t + ' ' + w)) return ['SiteDevelopment', null];
  const map = { Solar: ['Solar', null], Fences: ['Fencing', null], 'Pools and Spas': ['PoolSpaInstallation', null], 'Manufactured Home': ['MobileHomeRV', null], 'Factory Built Building': ['MobileHomeRV', null], Demolition: ['Demolition', 'Remove'], 'Minor Electrical': ['Electrical', null], 'Minor Plumbing': ['Plumbing', null], 'Minor Mechanical': ['MechanicalHVAC', null], Addition: ['BuildingAddition', 'Addition'], Accessory: ['GeneralBuilding', null] };
  if (map[w]) return map[w];
  const res = /residential/i.test(t);
  if (/new construction|production/i.test(w)) return [res ? 'ResidentialConstruction' : 'CommercialConstruction', 'New'];
  if (/alteration|remodel|repair/i.test(w)) return [res ? 'ResidentialConstruction' : 'CommercialConstruction', 'Alteration'];
  return classify(w, desc);
}

// ---- Peoria
const PEO_STATUS = { Final: 'Completed', 'Inspection Complete': 'Completed', 'Permit Issued': 'Permitted', Expired: null, 'Applicant Contacted': 'Planned', 'Incomplete Submittal': 'Planned', 'In Review': 'Planned', 'Admin Review': 'Planned', Approved: 'Planned', 'Payment Pending': 'Planned', 'ACA App': 'Planned', 'Admin Process': 'Planned', 'Pending Issuance': 'Planned', Pending: 'Planned', 'Pending Renewal': 'Planned' };
export function peoClassify(sub, desc) {
  const s = str(sub) ?? '';
  if (/c of o only|spec suite/i.test(s)) return [null, null];
  if (/pool|spa|hot tub/i.test(s)) return ['PoolSpaInstallation', null];
  if (/solar/i.test(s)) return ['Solar', null];
  if (/manufactured/i.test(s)) return ['MobileHomeRV', 'New'];
  if (/new (residential|custom|multi)/i.test(s)) return ['ResidentialConstruction', 'New'];
  if (/new commercial|commercial shell/i.test(s)) return ['CommercialConstruction', 'New'];
  if (/tenant improvement/i.test(s)) return ['CommercialConstruction', 'Alteration'];
  if (/addition-alteration/i.test(s)) return ['BuildingAddition', /addition/i.test(desc ?? '') ? 'Addition' : 'Alteration'];
  return classify(null, desc);
}

// ---- Tempe
const TMP_STATUS = { Final: 'Completed', Finaled: 'Completed', 'CofO Issued': 'Completed', Closed: 'Completed', Issued: 'Permitted', 'TCO Issued': 'Permitted', Applied: 'Planned', 'Ready for Issuance': 'Planned', 'Ready to Issue': 'Planned', Revoked: 'Cancelled', Expired: null, Standard: null };
export function tmpClassify(type, cls, desc) {
  const k = str(cls) ?? '', t = str(type) ?? '';
  if (/^99[4]|^RAE|^ST |^700/.test(k)) return [null, null];
  if (/^80[16]/.test(k)) return ['Solar', null];
  if (/^99[0-3]/.test(k) || /^pool$/i.test(t)) return ['PoolSpaInstallation', null];
  if (/^991/.test(k)) return ['Fencing', null];
  if (/^64[4-9]/.test(k) || /demolition/i.test(t)) return ['Demolition', 'Remove'];
  if (/^995/.test(k)) return ['MechanicalHVAC', null];
  if (/^996/.test(k)) return ['Plumbing', null];
  if (/^997/.test(k)) return ['Electrical', null];
  if (/^(DR|PV|WS|WA|SW) /.test(k) || /grading|water sewer/i.test(t)) return ['SiteDevelopment', null];
  if (/^UF /.test(k)) return ['FireProtectionSystem', null];
  if (/^10[1-6]|^SFR|^113/.test(k)) return ['ResidentialConstruction', 'New'];
  if (/^(21|32|33)\d/.test(k)) return ['CommercialConstruction', 'New'];
  if (/^434|^439/.test(k)) return ['ResidentialConstruction', 'Alteration'];
  if (/^437|^440/.test(k)) return ['CommercialConstruction', 'Alteration'];
  if (/^43[68]|^107|^999/.test(k)) { const r = classify(null, desc); return r[0] ? r : ['GeneralBuilding', null]; }
  return classify(t === 'Other' ? null : t, desc);
}
// ---- Buckeye (EnerGov CaseType / CaseWorkclass); null = not a permit for work on a property
const BKY_STATUS = { Finaled: 'Completed', Warranty: 'Completed', Conveyed: 'Completed', 'Standard Plan Complete': null, Issued: 'Permitted', 'Re-Issued': 'Permitted', Preconstruction: 'Permitted', Void: 'Cancelled', Cancelled: 'Cancelled', Abandoned: 'Cancelled', Denied: 'Cancelled', 'On Hold': 'OnHold', Expired: null, Amended: 'Planned', 'Amended - Ready': 'Planned', Approved: 'Planned', Ready: 'Planned', Applied: 'Planned', 'Applied - Online': 'Planned', 'Routed for Review': 'Planned', 'Routed for Subsequent Review': 'Planned', 'Routed for Signature': 'Planned', 'Returned to Applicant': 'Planned', 'Returned to Applicant - R&R': 'Planned', 'Applicant Action Required': 'Planned' };
export function bkyClassify(type, work, desc) {
  const t = `${str(type) ?? ''} | ${str(work) ?? ''}`;
  if (/sign|fire flow|fire ?works|special event|standard plan|address map|reports|street light|dry utilities|right of way|\bROW\b|water meter|improvement plan|engineering - improvement|temporary|tent|hydrant|business|zoning|planning|use permit|abandonment|pre-?app|inactive/i.test(t)) return null;
  if (/photovoltaic|solar/i.test(t)) return ['Solar', null];
  if (/pool|spa\b/i.test(t)) return ['PoolSpaInstallation', null];
  if (/fire sprinkler|alarm|suppression|hood/i.test(t)) return ['FireProtectionSystem', /modification/i.test(t) ? 'Alteration' : null];
  if (/gas line|\bgas\b/i.test(t)) return ['GasInstallation', null];
  if (/demoli/i.test(t)) return ['Demolition', 'Remove'];
  if (/manufactured|mobile home/i.test(t)) return ['MobileHomeRV', null];
  if (/fence/i.test(t)) return ['Fencing', null];
  if (/new single family|new multi-family|new residential/i.test(t)) return ['ResidentialConstruction', 'New'];
  if (/commercial new|new commercial/i.test(t)) return ['CommercialConstruction', 'New'];
  if (/tenant improvement|commercial remodel/i.test(t)) return ['CommercialConstruction', 'Alteration'];
  if (/remodel|conversion|addition/i.test(t)) return [/addition/i.test(t) ? 'BuildingAddition' : 'ResidentialConstruction', /addition/i.test(t) ? 'Addition' : 'Alteration'];
  if (/accessory|retaining wall|shade|patio|carport/i.test(t)) return ['GeneralBuilding', null];
  if (/water heater|plumbing|sewer lateral/i.test(t)) return ['Plumbing', null];
  if (/electric/i.test(t)) return ['Electrical', null];
  if (/mechanical|hvac|air condition/i.test(t)) return ['MechanicalHVAC', null];
  if (/landscap/i.test(t)) return ['LandscapeIrrigation', null];
  if (/engineering - (paving|grading|sewer|water)|grading|paving/i.test(t)) return ['SiteDevelopment', null];
  if (/roof/i.test(t)) return ['Roofing', null];
  const r = classify(null, desc); return r[0] ? r : (/building|residential|commercial/i.test(t) ? ['GeneralBuilding', null] : null);
}
// address normalisation (repair/permits/address-join/addr.py, same rules)
const SUFFIX = { STREET: 'ST', STR: 'ST', AVENUE: 'AVE', AV: 'AVE', DRIVE: 'DR', ROAD: 'RD', LANE: 'LN', BOULEVARD: 'BLVD', BLV: 'BLVD', COURT: 'CT', CIRCLE: 'CIR', PLACE: 'PL', PARKWAY: 'PKWY', PKY: 'PKWY', TRAIL: 'TRL', TR: 'TRL', HIGHWAY: 'HWY', FREEWAY: 'FWY', EXPRESSWAY: 'EXPY', TERRACE: 'TER', SQUARE: 'SQ', CROSSING: 'XING', COVE: 'CV', POINT: 'PT', RIDGE: 'RDG', MOUNT: 'MT', HOLLOW: 'HOLW', GLEN: 'GLN', HEIGHTS: 'HTS', VIEW: 'VW', VISTA: 'VIS', BEND: 'BND', CREEK: 'CRK', MEADOW: 'MDW', MEADOWS: 'MDWS', SPRINGS: 'SPGS', PLAZA: 'PLZ', ALLEY: 'ALY', CENTER: 'CTR' };
const DIRS = { NORTH: 'N', SOUTH: 'S', EAST: 'E', WEST: 'W', NORTHEAST: 'NE', NORTHWEST: 'NW', SOUTHEAST: 'SE', SOUTHWEST: 'SW' };
const UNIT = /\s+(?:APT|UNIT|STE|SUITE|BLDG|#|SPC|LOT|FL|RM)\s*[:#]?\s*[A-Z0-9-]*\s*$/i;
export function addrKey(line, zip) {
  if (!line) return null;
  let s = line.toUpperCase().replace(/\s+/g, ' ').trim().split(',')[0].trim();
  const u = UNIT.exec(s); if (u) s = s.slice(0, u.index).trim();
  const m = s.match(/^0*(\d+)(?:\s+1\/2)?\s+(.+)$/); if (!m) return null;
  const toks = m[2].replace(/[.,#']/g, ' ').replace(/\s+/g, ' ').trim().split(' ').map((t) => DIRS[t] ?? t);
  if (toks.length && SUFFIX[toks[toks.length - 1]]) toks[toks.length - 1] = SUFFIX[toks[toks.length - 1]];
  const z = String(zip ?? '').match(/^\s*(\d{5})/)?.[1] ?? '';
  return `${m[1]}|${toks.join(' ')}|${z}`;
}
// v3 address fallback key: the whole site line, unit included. The Secured Master SitusAddress carries the unit as a
// trailing token ("9835 W VAN BUREN ST 1"), so unit words (UNIT, APT, STE, #...) are dropped and every direction /
// suffix word is abbreviated on both sides; the two strings must then be equal (exact match, no fuzzy step).
// short forms the Scottsdale and Mesa exports use ("9301 E SHEA BL", "N MARSHALL WY")
const SHORT_SUFFIX = { BL: 'BLVD', WY: 'WAY', PZ: 'PLZ', LP: 'LOOP', PW: 'PKWY', TL: 'TRL', CI: 'CIR', CR: 'CIR', HY: 'HWY', PK: 'PKWY', TE: 'TER' };
const UNIT_WORDS = new Set(['UNIT', 'APT', 'STE', 'SUITE', 'SPC', 'SPACE', 'NO', 'NUM', 'BLDG', 'LOT', 'RM', 'FL']);
export function fullAddrKey(line, unit) {
  if (!line) return null;
  let s = String(line).toUpperCase().split(',')[0].replace(/[.#']/g, ' ').replace(/\s+/g, ' ').trim();
  const u = str(unit)?.toUpperCase().replace(/[#\s]/g, '');
  if (u && !new RegExp(`\\s${u.replace(/[^A-Z0-9-]/g, '')}$`).test(s)) s = `${s} ${u}`;
  const m = s.match(/^0*(\d+)\s+(.+)$/); if (!m) return null;
  const toks = m[2].split(' ').filter((t) => !UNIT_WORDS.has(t)).map((t) => DIRS[t] ?? SUFFIX[t] ?? SHORT_SUFFIX[t] ?? t);
  return toks.length ? `${m[1]} ${toks.join(' ')}` : null;
}
// "N CAVE CREEK RD 120" -> "N CAVE CREEK RD": a last token with a digit right after a street suffix is a unit
const SUFFIX_ABBR = new Set([...Object.values(SUFFIX), 'ST', 'WAY', 'LOOP', 'RUN', 'PASS', 'PATH', 'ROW', 'WALK']);
const stripUnit = (k) => { const t = k.split(' '); return t.length > 3 && /\d/.test(t.at(-1)) && SUFFIX_ABBR.has(t.at(-2)) ? t.slice(0, -1).join(' ') : null; };
// the issuer's own postal cities (Secured Master SitusCity) a fallback match must fall in; null = any (ZIP decides)
const ADDR_CITIES = {
  Phoenix: new Set(['PHOENIX', 'LAVEEN']), Mesa: new Set(['MESA']), Scottsdale: new Set(['SCOTTSDALE']),
  Gilbert: new Set(['GILBERT']), Peoria: new Set(['PEORIA']), Buckeye: new Set(['BUCKEYE']), 'Maricopa County (unincorporated)': null,
  // Glendale / Avondale report addresses: the city's own postal city or a neighbour on the same county (Phoenix) address
  // grid (the Assessor writes the postal city, which can be a neighbour's); the match must still be exactly one parcel
  'Glendale (Internet Archive reports)': new Set(['GLENDALE', 'PEORIA', 'PHOENIX']),
  'Avondale (Internet Archive reports)': new Set(['AVONDALE', 'GOODYEAR', 'LITCHFIELD PARK', 'TOLLESON', 'PHOENIX', 'LAVEEN']),
  'Maricopa County (weekly reports)': null,
  'Glendale (Internet Archive reports, glendaleaz.com)': new Set(['GLENDALE', 'PEORIA', 'PHOENIX']),
  'Mesa (permit submittals log)': new Set(['MESA']), 'Scottsdale (certificates of occupancy)': new Set(['SCOTTSDALE']),
  'Phoenix (planning permits layer)': new Set(['PHOENIX', 'LAVEEN']),
  'Tempe (Internet Archive reports)': new Set(['TEMPE']), 'Surprise (Internet Archive reports)': new Set(['SURPRISE', 'EL MIRAGE', 'SUN CITY WEST', 'WADDELL', 'PEORIA']),
  [S_MYN]: new Set(['SCOTTSDALE']), [S_MINSP]: new Set(['MESA']), [S_GLB]: new Set(['GLENDALE', 'PEORIA', 'PHOENIX']),
};

if (process.argv[1] === import.meta.filename) {
  const [src, out, ...rest] = process.argv.slice(2);
  if (!src || !out) { console.error('usage: node transform.mjs <source dir> <out-dir> [--sample N]'); process.exit(1); }
  const sample = rest.includes('--sample') ? Number(rest[rest.indexOf('--sample') + 1]) : null;
  const groups = await groupCids();
  const c = await (await DuckDBInstance.create(':memory:')).connect();
  const sec = (await c.runAndReadAll(`select FolioKey, SitusAddress, SitusCity, SitusPostalCode, MCR_Name, Lot from read_parquet('${COUNTY_SOURCE}/prepared/secured.parquet')`)).getRowObjectsJS();
  const parcels = new Set(sec.map((r) => r.FolioKey));
  // Tempe address index: key -> set of FolioKeys (situs city TEMPE only)
  const tempeIdx = new Map();
  for (const r of sec) if (r.SitusCity === 'TEMPE') { const k = addrKey(r.SitusAddress, r.SitusPostalCode); if (k) (tempeIdx.get(k) ?? tempeIdx.set(k, new Set()).get(k)).add(r.FolioKey); }
  // county-wide address index for the ACA cities (the ZIP in the key keeps cities apart)
  const allIdx = new Map();
  for (const r of sec) { const k = addrKey(r.SitusAddress, r.SitusPostalCode); if (k) (allIdx.get(k) ?? allIdx.set(k, new Set()).get(k)).add(r.FolioKey); }

  // v3 address-fallback index: full situs line (unit included) -> [FolioKey, SitusCity, ZIP]
  const fullIdx = new Map();
  for (const r of sec) {
    const a = str(r.SitusAddress); if (!a || a === 'N/A') continue;
    const k = fullAddrKey(a); if (!k) continue;
    const z = String(r.SitusPostalCode ?? '').match(/^(\d{5})/)?.[1] ?? null;
    (fullIdx.get(k) ?? fullIdx.set(k, []).get(k)).push([r.FolioKey, str(r.SitusCity)?.toUpperCase() ?? null, z]);
  }
  const pick = (cands, cities, zip) => new Set(cands.filter(([, c, z]) => (!cities || cities.has(c)) && (!zip || !z || z === zip)).map((x) => x[0]));
  // -> [FolioKey, how] or [null, reason]. how: 'address' (full line, unit included, equal) or 'address_building'
  // (the permit names a unit / suite that no parcel carries, and the line without it is exactly one parcel with no unit)
  const addrJoin = (city, { line, unit, zip } = {}) => {
    const z = String(zip ?? '').match(/^\s*(\d{5})/)?.[1] ?? null; const cities = ADDR_CITIES[city] ?? null;
    const k = fullAddrKey(line, unit); if (!k) return [null, 'address_unparsable_or_blank'];
    const c = fullIdx.get(k);
    if (c) { const fs = pick(c, cities, z); if (fs.size === 1) return [[...fs][0], 'address']; return [null, fs.size ? 'address_on_several_parcels' : 'address_only_in_other_city']; }
    const unitLess = stripUnit(k);
    if (unitLess) { const cb = fullIdx.get(unitLess); if (cb) { const fs = pick(cb, cities, z); if (fs.size === 1) return [[...fs][0], 'address_building']; } }
    return [null, 'address_not_in_secured_master'];
  };
  // spatial lookup ("lat,lon" -> FolioKey) and Phoenix subdivision + lot index
  let spatial = {}; try { spatial = JSON.parse(readFileSync(`${src}/spatial-join/spatial-lookup.json`, 'utf8')); } catch {}
  try { Object.assign(spatial, JSON.parse(readFileSync(`${src}/spatial-join-v4/spatial-lookup.json`, 'utf8'))); } catch {}
  const ll = (lat, lon) => { const a = Number(lat), b = Number(lon); return Number.isFinite(a) && Number.isFinite(b) && a && b ? `${a},${b}` : null; };
  const nrm = (v) => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const subLotIdx = new Map();
  for (const r of sec) { const city = str(r.SitusCity)?.toUpperCase(); if (city !== 'PHOENIX' && city !== 'LAVEEN') continue; const sd = nrm(r.MCR_Name), lot = nrm(r.Lot).replace(/^0+/, ''); if (!sd || !lot) continue; const k = `${sd}|${lot}`; (subLotIdx.get(k) ?? subLotIdx.set(k, new Set()).get(k)).add(r.FolioKey); }
  const extraJoin = (addr) => {
    if (addr?.ll && spatial[addr.ll] && parcels.has(spatial[addr.ll])) return [spatial[addr.ll], 'spatial'];
    if (addr?.sub && addr?.lot) { const h = subLotIdx.get(`${nrm(addr.sub)}|${nrm(addr.lot).replace(/^0+/, '')}`); if (h?.size === 1) return [[...h][0], 'subdivision_lot']; }
    return [null, null];
  };
  const byParcel = new Map(); const unjoined = []; const reqCache = new Map(); const per = {}; const idsByCity = new Map();
  const P = (city) => (per[city] ??= { rows: 0, skipped_not_property_work: 0, joined: 0, unjoined: {}, first: null, last: null });
  const pending = []; // [city, key, record, how]
  const V5_ON = !process.env.PERMITS_NO_V5_RULES;
  // PERMITS_V5B=1 (build b, cli2-packed-b): no address_also rule, and the septic / pool records of the county permit history points that are
  // not construction (Notice of Transfer, Ownership Change, PND Review, Onsite Soil Investigation, Well) are left out.
  const V5B = !!process.env.PERMITS_V5B; const MCPH_ADMIN = /^(Onsite Wastewater Review \/ (Notice of Transfer|PND Review|Onsite Soil Investigation|Well)|Swimming Pool Permit Review \/ Ownership Change)$/;
  const ADDR_ALSO = new Set(['Phoenix', 'Mesa', 'Scottsdale', 'Maricopa County (unincorporated)', 'Maricopa County (weekly reports)']); const alsoCand = []; // [city, address parcel, record, APN parcel, how]
  const addrJoins = []; // joined_by_address log (written next to unjoined.ndjson.gz)
  const add = (city, key, record, rawParcel, addr) => {
    const p = P(city);
    let reason = null;
    if (!key) reason = 'blank_parcel';
    else if (!parcels.has(key)) reason = /^0+$/.test(key) || !/^\d{8}[A-Z]?$/.test(key) ? 'not_a_parcel_number' : 'apn_not_in_secured_master';
    if (!reason) {
      pending.push([city, key, record, 'apn']);
      if (V5_ON && addr && ADDR_ALSO.has(city)) { let r2 = [null]; try { r2 = addrJoin(city, addr); } catch {} if (r2[0] && r2[0] !== key) alsoCand.push([city, r2[0], record, key, r2[1]]); }
      return;
    }
    // fallback: exact site-address match (flag joined_by_address)
    if (addr && !process.env.PERMITS_NO_ADDRESS_FALLBACK) {
      const [folio, how] = addrJoin(city, addr);
      if (folio) {
        p.joined_by_address ??= {}; tally(p.joined_by_address, `${reason}->${how}`);
        addrJoins.push({ city, permit: record.request_identifier, parcel: rawParcel, address: addr.line, folio, how, apn_reason: reason });
        pending.push([city, folio, record, how]); return;
      }
      p.address_fallback_failed ??= {}; tally(p.address_fallback_failed, how);
      const [f2, how2] = extraJoin(addr);
      if (f2) {
        p.joined_by_address ??= {}; tally(p.joined_by_address, `${reason}->${how2}`);
        addrJoins.push({ city, permit: record.request_identifier, parcel: rawParcel, address: addr.line, folio: f2, how: how2, apn_reason: reason });
        pending.push([city, f2, record, how2]); return;
      }
    }
    tally(p.unjoined, reason); unjoined.push({ _rec: record, city, permit: record.request_identifier, parcel: rawParcel, address: addr?.line ?? null, reason });
  };

  // Mesa and Scottsdale: exactly as v1
  const mesaRows = []; const mesaCount = new Map();
  for await (const r of rows(`${src}/mesa/rows.ndjson.gz`)) { mesaRows.push(r); const k = str(r.attributes.permit_number); mesaCount.set(k, (mesaCount.get(k) ?? 0) + 1); }
  for (const r of mesaRows) {
    const a = r.attributes; P('Mesa').rows++;
    const num = str(a.permit_number); const id = num && mesaCount.get(num) === 1 ? num : `${num ?? ''}#${a[':id']}`;
    const [type, action] = classify(a.permit_type === 'N/A' ? null : a.type_of_work, a.description_of_work);
    const record = permit({ request: toReq(reqCache, r.request_url), id, number: num, type, action, status: MESA_STATUS[str(a.status)] ?? null, issued: notFuture(isoDay(a.issued_date)), applied: notFuture(isoDay(a.opened_date)), finaled: notFuture(isoDay(a.finaled_date)), fee: Number(a.total_fee_invoiced) });
    add('Mesa', apn(a.parcel_number), record, a.parcel_number ?? null, { line: a.property_address, unit: a.unit_num, ll: ll(a.latitude, a.longitude) });
  }
  mesaRows.length = 0;
  for await (const r of rows(`${src}/scottsdale/rows.ndjson.gz`)) {
    const a = r.attributes; P('Scottsdale').rows++;
    const num = str(a.PermitNumber); if (!num) throw new Error(`Scottsdale permit_id ${a.permit_id} without PermitNumber`);
    const [type, action] = classify(a.PermitType, null);
    const record = permit({ request: toReq(reqCache, r.request_url), id: num, number: num, type, action, status: SCOT_STATUS[str(a.PermitStatus)] ?? null, issued: notFuture(epochDay(a.IssueDate)), fee: Number(a.TotalFee) });
    add('Scottsdale', apn(a.APN), record, a.APN ?? null, { line: a.Address, ll: ll(a.Latitude, a.Longitude) });
  }

  // Phoenix: rows of one permit number (the export repeats a permit once per contractor phone etc.) are one
  // permit; the row with a structure class wins. Different parcels under one number -> one permit per parcel.
  const PHX_TYPES = JSON.parse(readFileSync(`${src}/phoenix/permit-types.json`, 'utf8'));
  const phx = new Map(); let phxRows = 0;
  for (const f of readdirSync(`${src}/phoenix`).filter((x) => x.endsWith('.csv.gz')).sort()) {
    const receipt = JSON.parse(readFileSync(`${src}/phoenix/${f.replace('.csv.gz', '.receipt.json')}`, 'utf8'));
    const text = gunzipSync(readFileSync(`${src}/phoenix/${f}`)).toString('utf8').replace(/^﻿/, '');
    // the export writes an empty last field with a stray quote (three quotes then the line end; 1995, one
    // row); a field holding just a quote would be four quotes, so this pattern is always that defect
    const recs = parseCsv(text.replace(/,"""(\r?\n)/g, (m, nl) => { P('Phoenix').stray_quote_rows_repaired = (P('Phoenix').stray_quote_rows_repaired ?? 0) + 1; return `,""${nl}`; })); const head = recs[1];
    if (head?.[0] !== 'Type' || head[11] !== 'Parcel') throw new Error(`${f}: unexpected header`);
    for (const row of recs.slice(2)) {
      if (row.length === 1 && row[0] === '') continue;
      if (row.length !== head.length) throw new Error(`${f}: row with ${row.length} fields`);
      const o = Object.fromEntries(head.map((h, i) => [h, row[i]])); phxRows++;
      const num = str(o.Number); if (!num) throw new Error(`${f}: Phoenix row without Number`);
      const pk = apn(o.Parcel);
      const g = phx.get(num) ?? phx.set(num, new Map()).get(num);
      const prev = g.get(pk ?? '');
      if (!prev || (!str(prev.o['Struct Class']) && str(o['Struct Class']))) g.set(pk ?? '', { o, url: receipt.request.url });
    }
  }
  // Phoenix "rows" = distinct permits (number, parcel); the raw export rows are in raw_rows
  P('Phoenix').raw_rows = phxRows;
  for (const [num, g] of phx) {
    P('Phoenix').rows += g.size;
    for (const [pk, { o, url }] of g) {
      const id = g.size === 1 ? num : `${num}#${pk || 'blank'}`;
      const code = str(o.Type);
      const [type, action] = phxClassify(code, o['Struct Class'], PHX_TYPES[code]);
      const record = permit({ request: toReq(reqCache, url), id, number: num, type, action, status: PHX_STATUS[str(o.Status)] ?? null, issued: notFuture(usDay(o['Issue Date'])), finaled: notFuture(usDay(o['Final Date'])), fee: money(o['Total Fees']) });
      add('Phoenix', pk, record, o.Parcel || null, { line: o.Address, sub: o.Subdivision, lot: o.Lot });
    }
  }
  const phxAll = new Map(phx); phx.clear();

  // ArcGIS cities with an APN field
  const arc = async (city, dir, f) => {
    const all = []; const cnt = new Map();
    for await (const r of rows(`${src}/${dir}/rows.ndjson.gz`)) { all.push(r); }
    const recs = all.map((r) => f(r.attributes, r)).filter((x) => { P(city).rows++; if (!x) { P(city).skipped_not_property_work++; return false; } return true; });
    for (const x of recs) cnt.set(x.num, (cnt.get(x.num) ?? 0) + 1);
    for (const x of recs) {
      const id = cnt.get(x.num) === 1 ? x.num : `${x.num}#${x.rowId}`;
      const record = permit({ ...x.p, request: toReq(reqCache, x.url), id, number: x.num });
      if (x.addr !== undefined) {
        const hits = x.addr ? (x.idx ?? tempeIdx).get(x.addr) : null;
        const sp = (!hits || hits.size !== 1) && !process.env.PERMITS_NO_ADDRESS_FALLBACK && x.ll && spatial[x.ll] && parcels.has(spatial[x.ll]) ? spatial[x.ll] : null;
        if (sp) { const why = !x.addr ? 'unparsable_address' : !hits ? 'address_not_in_secured_master' : 'address_on_several_parcels'; P(city).joined_by_address ??= {}; tally(P(city).joined_by_address, `${why}->spatial`); addrJoins.push({ city, permit: id, parcel: null, address: x.rawAddr, folio: sp, how: 'spatial', apn_reason: why }); pending.push([city, sp, record, 'spatial']); }
        else if (!x.addr) { tally(P(city).unjoined, 'unparsable_address'); unjoined.push({ _rec: record, city, permit: id, address: x.rawAddr, reason: 'unparsable_address' }); }
        else if (!hits) { tally(P(city).unjoined, 'address_not_in_secured_master'); unjoined.push({ _rec: record, city, permit: id, address: x.rawAddr, reason: 'address_not_in_secured_master' }); }
        else if (hits.size > 1) { tally(P(city).unjoined, 'address_on_several_parcels'); unjoined.push({ _rec: record, city, permit: id, address: x.rawAddr, reason: 'address_on_several_parcels', parcels: hits.size }); }
        else pending.push([city, [...hits][0], record]);
      } else add(city, apn(x.raw), record, x.raw ?? null, x.site);
    }
  };
  await arc('Gilbert', 'gilbert', (a, r) => {
    if (GIL_SKIP.test(`${a.PermitType ?? ''}`) || GIL_SKIP.test(`${a.WorkClass ?? ''}`)) return null;
    const num = str(a.PermitNumber); if (!num) throw new Error(`Gilbert ObjectID ${a.ObjectID} without PermitNumber`);
    const [type, action] = gilClassify(a.PermitType, a.WorkClass);
    return { num, rowId: a.ObjectID, url: r.request_url, raw: a.ParcelNumber, site: { line: a.AddressFull, unit: a.AddressSuite, zip: a.AddressZip }, p: { type, action, status: GIL_STATUS[str(a.PermitStatus)] ?? null, issued: notFuture(epochDay(a.IssuedDate)), applied: notFuture(epochDay(a.ApplyDate)), finaled: notFuture(epochDay(a.FinalDate)) } };
  });
  await arc('Maricopa County (unincorporated)', 'county', (a, r) => {
    if (CTY_SKIP.test(a.PermitType ?? '')) return null;
    const num = str(a.PermitNumber); if (!num) throw new Error(`County OBJECTID ${a.OBJECTID} without PermitNumber`);
    const [type, action] = ctyClassify(a.PermitType, a.WorkClass, a.PermitDescription);
    return { num, rowId: a.OBJECTID, url: r.request_url, raw: a.APNDash, site: { line: a.FullStreetAddress, zip: a.ZipCode }, p: { type, action, status: CTY_STATUS[str(a.PermitStatus)] ?? null, issued: notFuture(epochDay(a.IssuedDate)), applied: notFuture(epochDay(a.ApplicationDate)), finaled: notFuture(epochDay(a.FinaledDate)) } };
  });
  await arc('Peoria', 'peoria', (a, r) => {
    const num = str(a.Permit_Number); if (!num) throw new Error(`Peoria OBJECTID ${a.OBJECTID} without Permit_Number`);
    const [type, action] = peoClassify(a.B1_PER_SUB_TYPE, a.Project_Description);
    return { num, rowId: a.OBJECTID, url: r.request_url, raw: a.APN ?? a.Project_Parcel, site: { line: a.Project_Address }, p: { type, action, status: PEO_STATUS[str(a.Project_Status)] ?? null, issued: notFuture(epochDay(a.IssDate)), applied: notFuture(epochDay(a.B1_FILE_DD)), completed: notFuture(epochDay(a.CmpDate)) } };
  });
  await arc('Tempe', 'tempe', (a, r) => {
    if (/Engineering Project Revision|Street Lights|Pothole/i.test(a.PermitTypeDesc ?? '')) return null;
    const num = str(a.PermitNum); if (!num) throw new Error(`Tempe OBJECTID ${a.OBJECTID} without PermitNum`);
    const [type, action] = tmpClassify(a.Type, a.PermitClass, a.Description);
    return { num, rowId: a.OBJECTID, url: r.request_url, addr: addrKey(a.OriginalAddress1, a.OriginalZip), rawAddr: `${a.OriginalAddress1 ?? ''}, ${a.OriginalZip ?? ''}`, ll: ll(a.Latitude, a.Longitude), p: { type, action, status: TMP_STATUS[str(a.StatusCurrent)] ?? null, issued: notFuture(epochDay(a.IssuedDateDtm)), applied: notFuture(epochDay(a.AppliedDateDtm)), completed: notFuture(epochDay(a.CompletedDateDtm)), fee: Number(a.Fee) } };
  });

  // Buckeye: Tyler EnerGov CSS public search API, one street-name keyword at a time
  // (repair/maricopa-az-permits-v3/scripts/fetch-energov-streets.mjs). One permit per CaseNumber (first request kept).
  // MainParcel is the APN; the site address is the fallback. EnerGov conversion placeholder date 2000-01-01 is not a date.
  {
    const dir = `${src}/buckeye`; const city = 'Buckeye';
    let lines = []; try { lines = readFileSync(`${dir}/kw-receipts.ndjson`, 'utf8').split('\n').filter(Boolean); } catch {}
    const seen = new Set(); const egDay = (v) => { const d = isoDay(v); return d && d !== '2000-01-01' ? notFuture(d) : null; };
    for (const l of lines) {
      const rc = JSON.parse(l); let j;
      try { j = JSON.parse(gunzipSync(readFileSync(`${dir}/kw/${rc.file}`)).toString('utf8')); } catch { continue; }
      const request = { method: 'POST', url: rc.url, headers: { 'content-type': 'application/json' }, json: rc.body };
      for (const r of j.Result?.EntityResults ?? []) {
        const num = str(r.CaseNumber); if (!num || seen.has(num)) continue; seen.add(num); P(city).rows++;
        const cls = bkyClassify(r.CaseType, r.CaseWorkclass, r.Description);
        if (!cls) { P(city).skipped_not_property_work++; continue; }
        const a = r.Address ?? {};
        const line = [a.AddressLine1, a.PreDirection, a.AddressLine2, a.StreetTypeName, a.PostDirection].map(str).filter(Boolean).join(' ');
        const unit = str(a.UnitOrSuite)?.replace(/[()]/g, ' ').replace(/\b(LOT|UNIT|SPACE|SPC|STE|SUITE|APT|BLDG)\b/gi, ' ').trim() || null;
        const record = permit({ request, id: num, number: num, type: cls[0], action: cls[1], status: BKY_STATUS[str(r.CaseStatus)] ?? null, issued: egDay(r.IssueDate), applied: egDay(r.ApplyDate), finaled: egDay(r.FinalDate) });
        add(city, apn(r.MainParcel), record, r.MainParcel ?? null, { line, unit, zip: a.PostalCode });
      }
    }
  }

  // ACA cities (grid harvest): one permit per record number (the newest harvest row wins)
  const acaRows = async (dir) => {
    const m = new Map(); let d;
    // only windows whose receipt is written (the receipt follows the data file, so a window being harvested is left out)
    try { const fs = readdirSync(`${src}/${dir}/grid`); d = fs.filter((f) => f.endsWith('.ndjson.gz') && fs.includes(f.replace('.ndjson.gz', '.receipt.json'))).sort(); } catch { return []; }
    for (const f of d) for await (const r of rows(`${src}/${dir}/grid/${f}`)) { const n = str(r.hlPermitNumber); if (n) m.set(n, r); }
    return [...m.values()].map((r) => ({ attributes: r, request_url: r.detail_url }));
  };
  // "1272 S KINGSTON ST, SINGLE, Chandler AZ 85286" -> street line + ZIP
  const CITY_NAMES = [...new Set(sec.map((r) => str(r.SitusCity)?.toUpperCase()).filter(Boolean))].sort((x, y) => y.length - x.length);
  const acaAddr = (s) => {
    const v = str(s); if (!v) return [null, null];
    const zip = v.match(/(\d{5})(?:-\d{4})?\s*$/)?.[1] ?? v.match(/\bAZ\s+(\d{5})/i)?.[1] ?? null;
    let line = v.includes(',') ? v.split(',')[0] : v.replace(/\s+(?:AZ\s+)?\d{5}(?:-\d{4})?\s*$/i, '').replace(/\s+AZ\s*$/i, '');
    if (!v.includes(',')) { const up = line.toUpperCase(); const c = CITY_NAMES.find((n) => up.endsWith(` ${n}`)); if (c) line = line.slice(0, line.length - c.length - 1); }
    return [addrKey(line, zip), v];
  };
  const ACA_SKIP = /road restriction|traffic|utility permit|encroachment|telecom|franchise|plat|pretech|civil plan|plan review|sign|water meter|large facility|revision|pre-?app|planning|zoning|special event|abandon|right[- ]of[- ]way|^engineering|fire\/|use permit|variance|liquor|business|code|complaint|enforcement/i;
  const acaStatus = (s) => { const v = str(s) ?? ''; return /final|complete|closed|c of o|certificate/i.test(v) ? 'Completed' : /issued|active|inspection/i.test(v) ? 'Permitted' : /void|withdraw|cancel|denied|revoked/i.test(v) ? 'Cancelled' : /hold|stop work/i.test(v) ? 'OnHold' : /review|submitted|pending|applied|accepted|approved|fees|awaiting|ready|incomplete|resubmit/i.test(v) ? 'Planned' : null; };
  const acaClassify = (type, desc) => {
    const t = str(type) ?? '', d = str(desc) ?? '';
    if (/pool|spa/i.test(t)) return ['PoolSpaInstallation', /new/i.test(t + d) ? 'New' : null];
    if (/solar|photovoltaic|\bpv\b/i.test(t)) return ['Solar', null];
    if (/demoli/i.test(t)) return ['Demolition', 'Remove'];
    if (/manufactured|mobile home/i.test(t)) return ['MobileHomeRV', null];
    if (/fence|wall/i.test(t)) return ['Fencing', null];
    if (/residential.*new|new.*residential|single family|sfr/i.test(t)) return ['ResidentialConstruction', 'New'];
    if (/commercial.*new|new.*commercial|commercial new/i.test(t)) return ['CommercialConstruction', 'New'];
    if (/tenant improvement|commercial.*(alteration|remodel|addition)/i.test(t)) return ['CommercialConstruction', 'Alteration'];
    const r = classify(null, d); if (r[0]) return r;
    return classify(t.replace(/^(Building|DevServices)\//i, '').replace(/\/NA$/, ''), null);
  };
  const peoriaLayer = new Set();
  for await (const r of rows(`${src}/peoria/rows.ndjson.gz`)) { const n = str(r.attributes.Permit_Number); if (n) peoriaLayer.add(n); }
  const acaCity = (city, dir, opts = {}) => async (recs) => {
    for (const { attributes: a, request_url } of recs) {
      P(city).rows++;
      if (opts.skipNumber?.(str(a.hlPermitNumber))) { P(city).rows--; tally(P(city), 'in_issuer_gis_layer_not_repeated'); continue; }
      if (ACA_SKIP.test(a.lblType ?? '')) { P(city).skipped_not_property_work++; continue; }
      const [type, action] = acaClassify(a.lblType, a.lblDescription ?? a.lblProjectName);
      const [key, raw] = acaAddr(a.lblPermitAddress);
      const id = str(a.hlPermitNumber);
      const record = permit({ request: toReq(reqCache, request_url), id, number: id, type, action, status: acaStatus(a.panelStatus), applied: notFuture(usDay(a.date)) });
      const hits = key ? allIdx.get(key) : null;
      if (!key) { tally(P(city).unjoined, 'unparsable_address'); unjoined.push({ _rec: record, city, permit: id, address: raw, reason: 'unparsable_address' }); }
      else if (!hits) { tally(P(city).unjoined, 'address_not_in_secured_master'); unjoined.push({ _rec: record, city, permit: id, address: raw, reason: 'address_not_in_secured_master' }); }
      else if (hits.size > 1) { tally(P(city).unjoined, 'address_on_several_parcels'); unjoined.push({ _rec: record, city, permit: id, address: raw, reason: 'address_on_several_parcels', parcels: hits.size }); }
      else pending.push([city, [...hits][0], record]);
    }
  };
  await acaCity('Chandler', 'chandler')(await acaRows('chandler'));
  await acaCity('Peoria (Accela history)', 'peoria-aca', { skipNumber: (n) => peoriaLayer.has(n) })(await acaRows('peoria-aca'));
  // aca-prod.accela.com queue (scripts/aca-queue.sh, 2026-11-27): same grid harvest and address join as Chandler
  await acaCity('Goodyear', 'goodyear')(await acaRows('goodyear'));
  await acaCity('Queen Creek', 'queen-creek')(await acaRows('queen-creek'));
  await acaCity('Avondale', 'avondale')(await acaRows('avondale'));
  await acaCity('Paradise Valley', 'paradise-valley')(await acaRows('paradise-valley'));

  // Glendale Hansen reports from the Internet Archive: one permit per number (a monthly HNBP120 row, which has the
  // issued date, wins over a weekly HNBP160 row); full-line address join inside GLENDALE (addrJoin, how 'address')
  {
    const city = 'Glendale (Internet Archive reports)'; const g = new Map();
    try {
      for await (const r of rows(`${src}/glendale-wayback/rows.ndjson.gz`)) { const prev = g.get(r.permit_number); if (!prev || (prev.report !== 'HNBP120' && r.report === 'HNBP120') || (!prev.issued_date && r.issued_date)) g.set(r.permit_number, r); }
    } catch {}
    const GLN_SKIP = /^SIGNS?$|SPECIAL EVENT|^FIRE$/i;
    for (const [num, r] of g) {
      P(city).rows++;
      const ct = str(r.construction_type) ?? '';
      if (GLN_SKIP.test(ct) || /^SPEVT$/.test(r.permit_type ?? '')) { P(city).skipped_not_property_work++; continue; }
      let ta = /SINGLE FAMILY|DUPLEX|TOWNHOUSE|APARTMENT|MULTI/i.test(ct) ? ['ResidentialConstruction', 'New'] : /PHOTOVOL|SOLAR/i.test(ct) ? ['Solar', null] : /^DEMO/i.test(ct) ? ['Demolition', 'Remove'] : /POOL|SPA/i.test(ct) ? ['PoolSpaInstallation', null] : /RESIDENTIAL ADDITION|RESIDENTIAL GARAGE/i.test(ct) ? ['BuildingAddition', 'Addition'] : /COMMERCIAL ADDITION|TENANT IMPROVEMENT/i.test(ct) ? ['CommercialConstruction', 'Alteration'] : /STORES|OFFICE|INDUSTRIAL|HOTEL|CHURCH|SCHOOL|HOSPITAL|RESTAURANT|SERVICE STATION|PUBLIC WORKS|PARKING|AMUSEMENT/i.test(ct) ? ['CommercialConstruction', 'New'] : /MISC \(ELEC|ELEC/i.test(ct) ? ['Electrical', null] : null;
      if (!ta || !ta[0]) { const c2 = classify(null, ct); ta = c2[0] ? c2 : ['GeneralBuilding', null]; }
      const record = permit({ request: toReq(reqCache, wbUrl(r.wayback_url)), id: num, number: num, type: ta[0], action: ta[1], status: r.issued_date ? 'Permitted' : 'Planned', issued: notFuture(usDay(r.issued_date)), applied: notFuture(usDay(r.application_date)) });
      const [folio, how] = r.address ? addrJoin(city, { line: r.address }) : [null, 'unparsable_address'];
      if (folio) pending.push([city, folio, record, 'address_report']);
      else { tally(P(city).unjoined, how); unjoined.push({ _rec: record, city, permit: num, address: r.address, reason: how }); }
    }
  }

  // Avondale and Tempe report spreadsheets from the Internet Archive (one permit per number, the newest capture wins)
  const anyDay = (v) => (v == null ? null : isoDay(String(v)) ?? usDay(String(v)));
  const xlsRows = async (dir) => { const m = new Map(); try { for await (const r of rows(`${src}/${dir}/rows.ndjson.gz`)) { const n = str(r._permit_number); const prev = m.get(n); if (n && (!prev || prev._source_file < r._source_file)) m.set(n, r); } } catch {} return m; };
  {
    const city = 'Avondale (Internet Archive reports)';
    const aca = new Set((await acaRows('avondale')).map((r) => str(r.attributes.hlPermitNumber)));
    for (const [num, o] of await xlsRows('avondale-wayback')) {
      const line = str(o['Property Street Address']); if (!line) continue;
      P(city).rows++;
      if (aca.has(num)) { P(city).rows--; tally(P(city), 'in_aca_harvest_not_repeated'); continue; }
      const [type, action] = tmpClassify(null, String(o['Assessor Code'] ?? ''), null);
      if (!type) { P(city).skipped_not_property_work++; continue; }
      const record = permit({ request: toReq(reqCache, wbUrl(o._wayback_url)), id: num, number: num, type, action, status: 'Permitted', issued: notFuture(anyDay(o['Issued Date'])), fee: money(String(o['Permit Fee'] ?? '')) });
      const [folio, how] = addrJoin(city, { line });
      if (folio) pending.push([city, folio, record, 'address_report']);
      else { tally(P(city).unjoined, how); unjoined.push({ _rec: record, city, permit: num, address: line, reason: how }); }
    }
  }
  {
    const city = 'Tempe (Internet Archive reports)'; const hub = new Set();
    for await (const r of rows(`${src}/tempe/rows.ndjson.gz`)) { const n = str(r.attributes.PermitNum); if (n) hub.add(n); }
    for (const [num, o] of await xlsRows('tempe-wayback')) {
      P(city).rows++;
      if (hub.has(num)) { P(city).rows--; tally(P(city), 'in_tempe_hub_layer_not_repeated'); continue; }
      if (/Engineering Project Revision|Street Lights|Pothole/i.test(o.Type ?? '')) { P(city).skipped_not_property_work++; continue; }
      const [type, action] = tmpClassify(o.Type, String(o.MCA ?? ''), o['Description of Work']);
      if (!type) { P(city).skipped_not_property_work++; continue; }
      const record = permit({ request: toReq(reqCache, wbUrl(o._wayback_url)), id: num, number: num, type, action, status: TMP_STATUS[str(o.Status)] ?? null, issued: notFuture(anyDay(o['Issue Date'])), fee: money(String(o['Total Fees'] ?? '')) });
      const a = str(o.Address) ?? ''; const zm = a.match(/\s(\d{5})$/);
      add(city, apn(o.Parcel != null ? String(o.Parcel) : null), record, o.Parcel ?? null, { line: zm ? a.slice(0, zm.index) : a, zip: zm?.[1] });
    }
  }

  // v6: Tempe ePermits (Accela ACA grid harvest, 2000-2018); after the hub layer and the archived reports, which keep their numbers
  {
    const held = new Set();
    for await (const r of rows(`${src}/tempe/rows.ndjson.gz`)) { const n = str(r.attributes.PermitNum); if (n) held.add(n); }
    for (const [num] of await xlsRows('tempe-wayback')) held.add(num);
    const TEMPE_SKIP = /investigation|dev(elopment)? fees|water sewer|zoning/i;
    const recs = (await acaRows('tempe-epermits')).filter(({ attributes: a }) => {
      if (held.has(str(a.hlPermitNumber))) { tally(P(S_TEP), 'in_other_tempe_source_not_repeated'); return false; }
      if (TEMPE_SKIP.test(a.lblType ?? '')) { P(S_TEP).rows++; P(S_TEP).skipped_not_property_work++; return false; }
      return true;
    });
    await acaCity(S_TEP, 'tempe-epermits')(recs);
  }

  {
    const city = 'Surprise (Internet Archive reports)'; const m = new Map();
    for (const f of ['rows.ndjson.gz', 'rows-pdf.ndjson.gz']) { try { for await (const r of rows(`${src}/surprise-wayback/${f}`)) { const n = str(r._permit_number); const prev = m.get(n); if (n && /^\d{8,12}$/.test(n) && (!prev || (/completed/i.test(r._title ?? '') && !/completed/i.test(prev._title ?? '')) || prev._source_file < r._source_file)) m.set(n, r); } } catch {} }
    const serial = (v) => (typeof v === 'number' && v > 20000 && v < 80000 ? new Date(Date.UTC(1899, 11, 30) + v * 86400000).toISOString().slice(0, 10) : null);
    const day2 = (v) => { const x = String(v ?? '').match(/^(\d{1,2})\/(\d{1,2})\/(\d{2})$/); return x ? `${Number(x[3]) > 50 ? '19' : '20'}${x[3]}-${x[1].padStart(2, '0')}-${x[2].padStart(2, '0')}` : null; };
    const sDay = (v) => serial(v) ?? day2(v) ?? anyDay(v);
    const ord = (n) => { const k = Number(n) % 100, j = Number(n) % 10; return `${n}${k >= 11 && k <= 13 ? 'TH' : j === 1 ? 'ST' : j === 2 ? 'ND' : j === 3 ? 'RD' : 'TH'}`; };
    for (const [num, o] of m) {
      let line = str(o.Address); if (!line) continue;
      P(city).rows++;
      line = line.toUpperCase().replace(/^(\d+\s+[NSEW]\s+)(\d+)(\s+[A-Z]+)$/, (x, a, n, b) => `${a}${ord(n)}${b}`);
      const g = String(o._group ?? '').toUpperCase(); const done = /completed/i.test(o._title ?? '') || 'Final Date' in o;
      if (/SIGN|TEMP TRAILER|TEMPORARY|SPECIAL EVENT/.test(g)) { P(city).skipped_not_property_work++; continue; }
      const ta = /SINGLE FAMILY|MULTI - FAMILY|TOWNHOUSE|DUPLEX/.test(g) ? ['ResidentialConstruction', 'New'] : /SOLAR/.test(g) ? ['Solar', null] : /POOL|SPA\b/.test(g) ? ['PoolSpaInstallation', null] : /DEMOLITION/.test(g) ? ['Demolition', 'Remove'] : /MOBILE|MANUFACTURED|MH HOOK/.test(g) ? ['MobileHomeRV', null] : /TENANT IMPROVEMENT|ADDITION|ALTERATION/.test(g) ? ['CommercialConstruction', 'Alteration'] : /GARAGE|CARPORT/.test(g) ? ['BuildingAddition', 'Addition'] : /^RD |LANDSCAPE|UNCLASSIFIED|MISC/.test(g) ? ['GeneralBuilding', null] : g ? ['CommercialConstruction', 'New'] : ['GeneralBuilding', null];
      const d = notFuture(sDay(o['Final Date'] ?? o['Issue Date']));
      const record = permit({ request: toReq(reqCache, wbUrl(o._wayback_url)), id: num, number: num, type: ta[0], action: ta[1], status: done ? 'Completed' : 'Permitted', issued: done ? null : d, completed: done ? d : null });
      const [folio, how] = addrJoin(city, { line });
      if (folio) pending.push([city, folio, record, 'address_report']);
      else { tally(P(city).unjoined, how); unjoined.push({ _rec: record, city, permit: num, address: line, reason: how }); }
    }
  }

  // ===================== v4 sources =====================
  const v4Emitted = {}; // city -> permit numbers re-sent by a v4 source (their unjoined original is not linked again)
  // county weekly reports archive
  {
    const city = 'Maricopa County (weekly reports)'; const layer = new Set();
    for await (const r of rows(`${src}/county/rows.ndjson.gz`)) { const n = str(r.attributes.PermitNumber); if (n) layer.add(n); }
    const m = new Map();
    try { for await (const r of rows(`${src}/county-archive/rows.ndjson.gz`)) { const n = str(r.TRACKING_NUMBER); if (n) m.set(n, r); } } catch {}
    const day = (v) => (typeof v === 'number' && v > 20000 && v < 80000 ? new Date(Date.UTC(1899, 11, 30) + v * 86400000).toISOString().slice(0, 10) : isoDay(String(v ?? '')));
    for (const [num, o] of m) {
      P(city).rows++;
      if (layer.has(num)) { P(city).rows--; tally(P(city), 'in_county_layer_not_repeated'); continue; }
      let pt = str(o.PERMIT_TYPE), wc = str(o.WORK_CLASS);
      if (!pt) { // 2008-2012 files: DESCRIPTION is the kind (COMMERCIAL / RESIDENTIAL / FENCE / POOL / MISCELLANEOUS ...), CATEGORY the work class
        const k = str(o.DESCRIPTION) ?? ''; const c = str(o.CATEGORY) ?? str(o.COMP_TYPE) ?? '';
        pt = /resid/i.test(k) ? 'Building (Residential)' : /commerc/i.test(k) ? 'Building (Commercial)' : k;
        wc = /^fence/i.test(k) ? 'Fences' : /^pool/i.test(k) ? 'Pools and Spas' : /^signs?$/i.test(c) ? 'Signs' : c;
      }
      if (CTY_SKIP.test(pt ?? '')) { P(city).skipped_not_property_work++; continue; }
      const desc = str(o.THIS_PERMIT_IS_FOR) ?? str(o.PERMIT_DESCRIPTION);
      let [type, action] = ctyClassify(pt, wc, desc);
      if (!type && /^signs?$/i.test(wc ?? '')) { P(city).skipped_not_property_work++; continue; }
      if (!type) [type, action] = classify(null, desc);
      const line = str(o.JOB_ADDRESS)?.split('\n')[0] ?? [o.STREET_NO, o.STREET_DIR, o.STREET_NAME].map(str).filter(Boolean).join(' ');
      const zip = String(o.JOB_ZIP ?? (String(o.CITY_STATE_ZIP ?? '').match(/(\d{5})/g) ?? []).at(-1) ?? '').replace(/\.0$/, '');
      const record = permit({ request: toReq(reqCache, o._url), id: `MCW-${num}`, number: num, type, action, status: 'Permitted', issued: notFuture(day(o.ISSUE_DATE ?? o.ISSUED_DATE)) });
      add(city, apn(str(o.PARCEL_NO)), record, str(o.PARCEL_NO), { line, unit: str(o.SPACE_SUITE_NUMBER), zip });
    }
  }
  // Glendale reports under glendaleaz.com (Internet Archive)
  {
    const city = 'Glendale (Internet Archive reports, glendaleaz.com)'; const held = new Set(); const g = new Map();
    try { for await (const r of rows(`${src}/glendale-wayback/rows.ndjson.gz`)) held.add(r.permit_number); } catch {}
    try { for await (const r of rows(`${src}/glendale-wayback-com/rows.ndjson.gz`)) { const prev = g.get(r.permit_number); if (!prev || (prev.report !== 'HNBP120' && r.report === 'HNBP120') || (!prev.issued_date && r.issued_date)) g.set(r.permit_number, r); } } catch {}
    const GLN_SKIP = /^SIGNS?$|SPECIAL EVENT|^FIRE$/i;
    for (const [num, r] of g) {
      P(city).rows++;
      if (held.has(num)) { P(city).rows--; tally(P(city), 'in_glendale_wayback_not_repeated'); continue; }
      const ct = str(r.construction_type) ?? '';
      if (GLN_SKIP.test(ct) || /^SPEVT$/.test(r.permit_type ?? '')) { P(city).skipped_not_property_work++; continue; }
      let ta = /SINGLE FAMILY|DUPLEX|TOWNHOUSE|APARTMENT|MULTI/i.test(ct) ? ['ResidentialConstruction', 'New'] : /PHOTOVOL|SOLAR/i.test(ct) ? ['Solar', null] : /^DEMO/i.test(ct) ? ['Demolition', 'Remove'] : /POOL|SPA/i.test(ct) ? ['PoolSpaInstallation', null] : /RESIDENTIAL ADDITION|RESIDENTIAL GARAGE/i.test(ct) ? ['BuildingAddition', 'Addition'] : /COMMERCIAL ADDITION|TENANT IMPROVEMENT/i.test(ct) ? ['CommercialConstruction', 'Alteration'] : /STORES|OFFICE|INDUSTRIAL|HOTEL|CHURCH|SCHOOL|HOSPITAL|RESTAURANT|SERVICE STATION|PUBLIC WORKS|PARKING|AMUSEMENT/i.test(ct) ? ['CommercialConstruction', 'New'] : /MISC \(ELEC|ELEC/i.test(ct) ? ['Electrical', null] : null;
      if (!ta || !ta[0]) { const c2 = classify(null, ct); ta = c2[0] ? c2 : ['GeneralBuilding', null]; }
      const record = permit({ request: toReq(reqCache, wbUrl(r.wayback_url)), id: `GLC-${num}`, number: num, type: ta[0], action: ta[1], status: r.issued_date ? 'Permitted' : 'Planned', issued: notFuture(usDay(r.issued_date)), applied: notFuture(usDay(r.application_date)) });
      const [folio, how] = r.address ? addrJoin(city, { line: r.address }) : [null, 'unparsable_address'];
      if (folio) pending.push([city, folio, record, 'address_report']);
      else { tally(P(city).unjoined, how); unjoined.push({ _rec: record, city, permit: `GLC-${num}`, address: r.address, reason: how }); }
    }
  }
  // Mesa permit submittals log (records not in dzpk-hxfb)
  {
    const city = 'Mesa (permit submittals log)'; const dz = new Set(); const nz = (v) => String(v ?? '').replace(/^0+/, '').toUpperCase();
    for await (const r of rows(`${src}/mesa/rows.ndjson.gz`)) dz.add(nz(r.attributes.permit_number));
    const m = new Map();
    try { for await (const r of rows(`${src}/mesa-submittals/rows.ndjson.gz`)) { const a = r.attributes; const id = str(a.record_id); if (id && !m.has(id)) m.set(id, r); } } catch {}
    for (const [rid, r] of m) {
      const a = r.attributes; P(city).rows++;
      if (dz.has(nz(rid))) { P(city).rows--; tally(P(city), 'in_dzpk_hxfb_not_repeated'); continue; }
      if (/^(Sign|Master Plan)$/i.test(a.record_type ?? '')) { P(city).skipped_not_property_work++; continue; }
      let [type, action] = classify(null, a.description); if (!type) [type, action] = /^Residential$/i.test(a.record_type ?? '') ? ['ResidentialConstruction', null] : /^Commercial$/i.test(a.record_type ?? '') ? ['CommercialConstruction', null] : ['GeneralBuilding', null];
      const id = nz(rid);
      const record = permit({ request: toReq(reqCache, r.request_url), id: `MSUB-${id}`, number: id, type, action, status: acaStatus(a.record_status), applied: notFuture(isoDay(a.record_open_date)) });
      add(city, null, record, null, { line: a.permit_address, ll: ll(a.latitiude, a.longitude) });
    }
  }
  // Scottsdale certificates of occupancy (only for Scottsdale permits that did not join)
  {
    const city = 'Scottsdale (certificates of occupancy)'; const joinedScot = new Set(); v4Emitted.Scottsdale = new Set();
    for (const [c, , rec] of pending) if (c === 'Scottsdale') joinedScot.add(String(rec.permit_number));
    try {
      for await (const r of rows(`${src}/scottsdale-co/rows.ndjson.gz`)) {
        const a = r.attributes; P(city).rows++;
        if (joinedScot.has(String(a.permit_number))) { P(city).rows--; tally(P(city), 'scottsdale_permit_joined_not_repeated'); continue; }
        const [type, action] = classify(a.type_desc, null);
        const record = permit({ request: toReq(reqCache, r.request_url), id: `SCO-${a.permit_id}`, number: str(a.permit_number), type: type ?? 'GeneralBuilding', action, status: 'Completed', completed: notFuture(epochDay(a.permit_final_date)) });
        v4Emitted.Scottsdale.add(String(a.permit_number)); add(city, null, record, null, { line: a.address });
      }
    } catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  // Phoenix planning permits layer (not in the PDD export, or its PDD permit did not join)
  {
    v4Emitted.Phoenix = new Set(); const city = 'Phoenix (planning permits layer)'; const PHX_TYPES = JSON.parse(readFileSync(`${src}/phoenix/permit-types.json`, 'utf8'));
    const joinedPhx = new Set(); for (const [c, , rec] of pending) if (c === 'Phoenix') joinedPhx.add(String(rec.permit_number));
    const pddNums = new Set(); for (const [num] of phxAll) pddNums.add(num);
    const PL_STATUS = { DONE: 'Completed', OPEN: 'Permitted', CLOSED: 'Completed', ISSUED: 'Permitted', EXPR: null, VOID: 'Cancelled' };
    try {
      const seenL = new Set(); // the layer repeats some permits (several OBJECTIDs for one type + number): the first row wins
      for await (const r of rows(`${src}/phoenix-layer/rows.ndjson.gz`)) {
        const a = r.attributes; const num = str(a.PER_NUM), code = str(a.PER_TYPE);
        if (seenL.has(`${code}|${num}`)) { tally(P(city), 'repeated_layer_row_not_repeated'); continue; } seenL.add(`${code}|${num}`);
        P(city).rows++;
        if (num && pddNums.has(num) && joinedPhx.has(num)) { P(city).rows--; tally(P(city), 'pdd_permit_joined_not_repeated'); continue; }
        const [type, action] = phxClassify(code, null, PHX_TYPES[code] ?? a.PER_TYPE_DESC);
        if (!type) { P(city).skipped_not_property_work++; continue; }
        const g = r.geometry ?? {};
        const record = permit({ request: toReq(reqCache, r.request_url), id: `PHXL-${code}-${num}`, number: num, type, action, status: PL_STATUS[str(a.PERMIT_STAT)?.toUpperCase()] ?? null, issued: notFuture(epochDay(a.PER_ISSUE_DATE)), applied: notFuture(epochDay(a.PER_ENT_DATE)), completed: notFuture(epochDay(a.PER_COMPL_DATE)) });
        if (num) v4Emitted.Phoenix.add(num); add(city, null, record, null, { line: a.STREET_FULL_NAME, ll: ll(g.y, g.x) });
      }
    } catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  // ADWR Well Registry (strict owner-address + distance links)
  {
    const city = 'ADWR Well Registry (state)'; const links = new Map();
    try { for (const l of readFileSync(`${src}/adwr-wells55/links.csv`, 'utf8').split('\n').slice(1)) { const [id, parcel] = l.split(','); if (id && parcel) links.set(id, parcel); } } catch {}
    try {
      for await (const r of rows(`${src}/adwr-wells55/rows.ndjson.gz`)) {
        const a = r.attributes; const id = str(a.REGISTRY_ID); P(city).rows++;
        const f = links.get(id);
        const status = a.WELL_CANCELLED === 'Y' ? 'Cancelled' : a.INSTALLED ? 'Completed' : a.APPROVED ? 'Permitted' : null;
        const record = permit({ request: toReq(reqCache, r.request_url), id: `ADWR55-${id}`, number: id, type: 'WellPermit', status, applied: notFuture(epochDay(a.APPLICATION_DATE)), issued: notFuture(epochDay(a.APPROVED)), completed: notFuture(epochDay(a.INSTALLED)) });
        if (f && parcels.has(f)) pending.push([city, f, record, 'owner_address_within_1000m']);
        else { tally(P(city).unjoined, f ? 'linked_parcel_not_in_secured_master' : 'no_strict_link'); }
      }
    } catch (e) { if (e.code !== 'ENOENT') throw e; }
  }

  // ===================== v4 link rules on every permit still unjoined =====================
  if (!process.env.PERMITS_NO_LINK_RULES) {
    const DIRW = new Set(['N', 'S', 'E', 'W', 'NE', 'NW', 'SE', 'SW']);
    const SUF = new Set(['ST', 'AVE', 'DR', 'RD', 'LN', 'BLVD', 'CT', 'CIR', 'PL', 'PKWY', 'TRL', 'HWY', 'WAY', 'LOOP', 'TER', 'PLZ', 'PASS', 'PATH', 'RUN', 'ROW', 'WALK', 'XING', 'SQ', 'CV']);
    const bare = (line) => { let k; try { k = fullAddrKey(line); } catch { return null; } if (!k) return null; let t = k.split(' '); const n = t.shift();
      if (t.length > 1 && /\d/.test(t.at(-1)) && SUF.has(t.at(-2))) t.pop();
      t = t.filter((w) => !DIRW.has(w)); if (t.length > 1 && SUF.has(t.at(-1))) t.pop(); return t.length ? `${n} ${t.join(' ')}` : null; };
    const addS = (m, k, v) => (m.get(k) ?? m.set(k, new Set()).get(k)).add(v);
    const bareIdx = new Map(), baseIdx = new Map(), streets = new Map();
    for (const r of sec) {
      const b = bare(r.SitusAddress); if (b) { addS(bareIdx, b, r.FolioKey); const [n, ...st] = b.split(' '); addS(streets, n, st.join(' ')); }
      const m = String(r.FolioKey).match(/^(\d{8})/); if (m) addS(baseIdx, m[1], r.FolioKey);
    }
    const lev1 = (x, y) => { if (x === y || Math.abs(x.length - y.length) > 1) return false; let i = 0, j = 0, e = 0;
      while (i < x.length && j < y.length) { if (x[i] === y[j]) { i++; j++; continue; } if (++e > 1) return false; if (x.length > y.length) i++; else if (y.length > x.length) j++; else { i++; j++; } }
      return e + (x.length - i) + (y.length - j) <= 1; };
    const rule = (rawParcel, line) => {
      const b = line ? bare(line) : null;
      if (b) { const h = bareIdx.get(b); if (h?.size === 1) return [[...h][0], 'link_bare_address']; }
      const m = String(rawParcel ?? '').toUpperCase().replace(/[\s-]/g, '').match(/^(\d{8})/);
      if (m && baseIdx.has(m[1])) { const h = baseIdx.get(m[1]);
        if (h.size === 1) return [[...h][0], 'link_retired_apn_base'];
        if (b) { const hits = [...h].filter((f) => bareIdx.get(b)?.has(f)); if (hits.length === 1) return [hits[0], 'link_retired_apn_base']; } }
      if (b) { const [n, ...st] = b.split(' '); const sn = st.join(' '); const c = [...(streets.get(n) ?? [])].filter((s2) => lev1(sn, s2));
        if (c.length === 1) { const h = bareIdx.get(`${n} ${c[0]}`); if (h?.size === 1) return [[...h][0], 'link_street_edit1']; } }
      return [null, null];
    };
    const keep = [];
    for (const u of unjoined) {
      if (!u._rec || v4Emitted[u.city]?.has(String(u._rec.permit_number))) { keep.push(u); continue; }
      const [f, how] = rule(u.parcel, u.address);
      if (f && parcels.has(f)) {
        const p = P(u.city); p.unjoined[u.reason] -= 1; if (!p.unjoined[u.reason]) delete p.unjoined[u.reason];
        p.joined_by_link_rule ??= {}; tally(p.joined_by_link_rule, `${u.reason}->${how}`);
        addrJoins.push({ city: u.city, permit: u._rec.request_identifier, parcel: u.parcel ?? null, address: u.address, folio: f, how, apn_reason: u.reason });
        pending.push([u.city, f, u._rec, how]);
      } else keep.push(u);
    }
    unjoined.length = 0; for (const u of keep) unjoined.push(u);
  }
  // ===================== v5 =====================
  if (V5_ON) {
    const v5Unjoined = (city, permitId, address, reason) => { tally(P(city).unjoined, reason); unjoined.push({ city, permit: permitId, address: address ?? null, reason, v5_source: true }); };
    // ---- rule relink_address_points: v4-source permits still unjoined, through the county address points
    {
      const apIdx = new Map();
      for await (const [line, pcity, parcel] of rows(`${V5}/derived/address-points-parcels.ndjson.gz`)) { let k; try { k = fullAddrKey(line); } catch { k = null; } if (!k) continue; (apIdx.get(k) ?? apIdx.set(k, []).get(k)).push([pcity, parcel]); }
      const AP_CITIES = [[/^Phoenix/, ['PHOENIX', 'LAVEEN']], [/^Mesa/, ['MESA']], [/^Scottsdale/, ['SCOTTSDALE']], [/^Gilbert/, ['GILBERT']], [/^Peoria/, ['PEORIA']], [/^Chandler/, ['CHANDLER']], [/^Tempe/, ['TEMPE']],
        [/^Glendale/, ['GLENDALE', 'PEORIA', 'PHOENIX']], [/^Avondale/, ['AVONDALE', 'GOODYEAR', 'LITCHFIELD PARK', 'TOLLESON', 'PHOENIX', 'LAVEEN']], [/^Surprise/, ['SURPRISE']], [/^Buckeye/, ['BUCKEYE']], [/^Goodyear/, ['GOODYEAR']]];
      const apClean = (city, s) => { let t = String(s ?? '').toUpperCase(); if (/^Chandler/.test(city)) t = t.split(',')[0]; t = t.replace(/\s+(PEORIA|GLENDALE|SUN CITY|PHOENIX|GOODYEAR|SURPRISE|TEMPE)\s+\d{5}.*$/, ''); const m = t.match(/^(\d+)\s+(.*)\s+\1$/); if (m) t = `${m[1]} ${m[2]}`; return t.replace(/\s+/g, ' ').trim(); };
      const keep = [];
      for (const u of unjoined) {
        if (!u._rec || !u.address || v4Emitted[u.city]?.has(String(u._rec.permit_number))) { keep.push(u); continue; }
        let k; try { k = fullAddrKey(apClean(u.city, u.address)); } catch { k = null; }
        const cand = k ? apIdx.get(k) : null; const cs = AP_CITIES.find(([re]) => re.test(u.city))?.[1];
        const pts = cand ? (cs ? cand.filter((x) => cs.includes(x[0])) : cand) : [];
        const f = pts.length && new Set(pts.map((x) => x[1])).size === 1 ? pts[0][1] : null;
        if (f && f !== '*' && parcels.has(f)) {
          const p = P(u.city); p.unjoined[u.reason] -= 1; if (!p.unjoined[u.reason]) delete p.unjoined[u.reason];
          p.joined_by_v5_rule ??= {}; tally(p.joined_by_v5_rule, `${u.reason}->relink_address_points`);
          addrJoins.push({ city: u.city, permit: u._rec.request_identifier, parcel: u.parcel ?? null, address: u.address, folio: f, how: 'relink_address_points', apn_reason: u.reason });
          pending.push([u.city, f, u._rec, 'relink_address_points']);
        } else keep.push(u);
      }
      unjoined.length = 0; for (const u of keep) unjoined.push(u);
    }
    // ---- v5 sources: address ('address' / 'address_building'), else the point inside exactly one Secured Master parcel ('spatial')
    const spatial5 = JSON.parse(readFileSync(`${V5}/derived/spatial-lookup.json`, 'utf8')); const shared5 = new Set(JSON.parse(readFileSync(`${V5}/derived/spatial-shared-coords.json`, 'utf8')));
    const v5Join = (city, { line, zip, ll: k, guard = true }) => {
      let why = 'no_address';
      if (str(line)) { let r = [null, 'address_unparsable_or_blank']; try { r = addrJoin(city, { line, zip }); } catch {} if (r[0]) return r; why = r[1]; }
      if (k) {
        if (guard && shared5.has(k) && !process.env.PERMITS_V5_NO_SHARED_GUARD) return [null, `${why}/coordinate_shared_by_more_than_3_addresses`];
        const f = spatial5[k]; return f && parcels.has(f) ? [f, 'spatial'] : [null, `${why}/point_not_in_exactly_one_parcel`];
      }
      return [null, why];
    };
    // groups: Map(type + number -> rows); the first row that joins is the permit (else the first row is logged unjoined)
    const v5Emit = (city, groups, make) => {
      const made = []; const idCount = new Map();
      for (const rs of groups.values()) {
        P(city).rows++; if (rs.length > 1) P(city).repeated_type_number_rows_not_repeated = (P(city).repeated_type_number_rows_not_repeated ?? 0) + rs.length - 1;
        let pick = null;
        for (const r of rs) { const m = make(r); if (!m) { pick = { skip: true }; break; } const [f, how] = v5Join(city, m.join); if (f) { pick = { m, f, how }; break; } pick ??= { m, f: null, how }; }
        if (pick.skip) { P(city).skipped_not_property_work++; continue; }
        made.push(pick); idCount.set(pick.m.id, (idCount.get(pick.m.id) ?? 0) + 1);
      }
      for (const { m, f, how } of made) {
        const id = idCount.get(m.id) === 1 ? m.id : `${m.id}#${m.rowId}`;
        if (!f) { v5Unjoined(city, id, m.join.line, how); continue; }
        pending.push([city, f, permit({ ...m.p, request: toReq(reqCache, m.url), id, number: m.number }), how]);
      }
    };
    // Scottsdale My_Neighborhood "Building Permits": permits whose (number, issue day) is not in the held table
    {
      const city = S_MYN; const held = new Set();
      for await (const r of rows(`${src}/scottsdale/rows.ndjson.gz`)) { const a = r.attributes; held.add(`${str(a.PermitNumber)}|${epochDay(a.IssueDate)}`); }
      const g = new Map();
      for await (const r of rows(`${V5}/source/scottsdale-my-neighborhood-permits/rows.ndjson.gz`)) {
        const a = r.attributes; const num = str(a.permit_number); if (!num) continue;
        if (held.has(`${num}|${epochDay(a.issuance_date)}`)) { tally(P(city), 'in_scottsdale_table_not_repeated'); continue; }
        const k = `${str(a.permit_type_desc)?.toUpperCase() ?? ''}|${num}`; (g.get(k) ?? g.set(k, []).get(k)).push(r);
      }
      const mynClassify = (t) => {
        const s = str(t)?.toUpperCase() ?? '';
        if (/POOL|\bSPA\b/.test(s)) return ['PoolSpaInstallation', null];
        if (/NATIVE PLANT/.test(s)) return ['VegetationRemoval', null];
        if (/DEMO/.test(s)) return ['Demolition', 'Remove'];
        if (/SOLAR/.test(s)) return ['Solar', null];
        if (/\bGAS|PROPANE/.test(s)) return ['GasInstallation', null];
        if (/PLUMB|PLMB|\bPLG\b|\bPLBG\b|WATER HEATER|BACKFLOW|SEWER|WATER LINE/.test(s)) return ['Plumbing', null];
        if (/ELEC|POWER POLE|LOAD CONTROLLER|TEMP POWER/.test(s)) return ['Electrical', null];
        if (/MECH|HVAC|\bA\/C\b|EVAP|FURNACE|HEAT PUMP/.test(s)) return ['MechanicalHVAC', null];
        if (/SPRINKLER|FIRE ALARM/.test(s)) return ['FireProtectionSystem', null];
        if (/RE-?ROOF|ROOFING/.test(s)) return ['Roofing', null];
        if (/FENCE|\bWALLS?\b/.test(s)) return ['Fencing', null];
        if (/^(NEW )?SFR\b|SINGLE FAMILY|^R-?[13]$|CONDO|APARTMENT|TOWNHOUSE|TOWNHOME|GUEST HOUSE|DUPLEX/.test(s)) return ['ResidentialConstruction', 'New'];
        if (/^T\.? ?I\.?( |$)|TENANT IMPROVEMENT/.test(s)) return ['CommercialConstruction', 'Alteration'];
        if (/ADDITION/.test(s)) return ['BuildingAddition', 'Addition'];
        if (/REMODEL/.test(s)) return ['GeneralBuilding', 'Alteration'];
        if (/PATIO|RAMADA|CARPORT|GARAGE|STORAGE|SHED/.test(s)) return ['GeneralBuilding', null];
        if (/^B-?2$|OFFICE|RETAIL|RESTAURANT|WAREHOUSE|SHELL/.test(s)) return ['CommercialConstruction', null];
        return classify(t, null);
      };
      v5Emit(city, g, (r) => {
        const a = r.attributes; const gm = r.geometry ?? {}; const num = str(a.permit_number); const d = epochDay(a.issuance_date);
        const [type, action] = mynClassify(a.permit_type_desc);
        return { id: `SMN-${num}-${(d ?? 'nodate').replace(/-/g, '')}`, rowId: a.OBJECTID, number: num, url: r.request_url, join: { line: str(a.address), ll: ll(gm.y, gm.x) },
          p: { type, action, status: SCOT_STATUS[str(a.status_description)] ?? null, issued: notFuture(d), completed: notFuture(epochDay(a.cert_occ_date)) } };
      });
    }
    // Mesa "Building Inspections - Public" (one row per permit number + address): permit numbers held nowhere else
    {
      const city = S_MINSP; const heldM = new Set(); const nz = (v) => String(v ?? '').replace(/^0+/, '').toUpperCase();
      for await (const r of rows(`${src}/mesa/rows.ndjson.gz`)) heldM.add(nz(r.attributes.permit_number));
      try { for await (const r of rows(`${src}/mesa-submittals/rows.ndjson.gz`)) heldM.add(nz(r.attributes.record_id)); } catch {}
      const g = new Map();
      for await (const r of rows(`${V5}/source/mesa-inspections-cu25/rows.ndjson.gz`)) {
        const n = nz(r.attributes.permit_number); if (!n) continue;
        if (heldM.has(n)) { tally(P(city), 'in_mesa_permits_or_submittals_not_repeated'); continue; }
        (g.get(n) ?? g.set(n, []).get(n)).push(r);
      }
      const inspClassify = (t) => {
        const s = str(t) ?? '';
        if (/^sign|annual facility|afp plan|re inspection fee|zoning|special inspection cert/i.test(s)) return null;
        if (/demo/i.test(s)) return ['Demolition', 'Remove'];
        if (/gas/i.test(s)) return ['GasInstallation', null];
        if (/electric|temp power|ufer/i.test(s)) return ['Electrical', null];
        if (/plumbing|water to building|sewer/i.test(s)) return ['Plumbing', null];
        if (/mechanical/i.test(s)) return ['MechanicalHVAC', null];
        if (/fire (alarm|sprinkler)|fire final/i.test(s)) return ['FireProtectionSystem', null];
        if (/pool|gunite/i.test(s)) return ['PoolSpaInstallation', null];
        if (/roof/i.test(s)) return ['Roofing', null];
        if (/building final|framing|footing|stem wall|masonry|strap|insulation|c of [oc]|drywall|slab/i.test(s)) return ['GeneralBuilding', null];
        return [null, null];
      };
      v5Emit(city, g, (r) => {
        const a = r.attributes; const cls = inspClassify(a.insp_type); if (!cls) return null; const n = nz(a.permit_number);
        // insp_type is max(inspection_type) of the permit's inspections: it names the permit's kind only when there is a single inspection row
        const one = Number(a.n) === 1;
        return { id: `MINSP-${n}`, rowId: 0, number: n, url: r.request_url, join: { line: str(a.address_line1), zip: a.postal_code, ll: ll(a.latitude, a.longitude) }, p: { type: one ? cls[0] : null, action: one ? cls[1] : null, status: 'Permitted' } };
      });
    }
    // County "Permit History (Point)": building, pool, grading, septic and floodplain use cases only; point-in-parcel link
    {
      const city = S_MCPH; const INCLUDED = /^(Building \((Residential|Commercial)\)|Swimming Pool Permit Review|Grading and Infrastructure|Onsite Wastewater|Onsite Wastewater Review|Floodplain Use Permit \([^)]*\))$/;
      const joinedCty = new Set(); for (const [c0, , rec] of pending) if (/^Maricopa County/.test(c0)) joinedCty.add(String(rec.permit_number));
      const g = new Map(); const leftOut = (P(city).case_types_not_included = {});
      for await (const r of rows(`${V5}/source/county-permit-history-point/rows.ndjson.gz`)) {
        const a = r.attributes; const ct = str(a.CaseType) ?? '', num = str(a.CaseNumber);
        if (a.ModuleName !== 'PermitManagement' || !INCLUDED.test(ct)) { tally(leftOut, ct || '(blank)'); continue; }
        if (!num) continue;
        if (V5B && MCPH_ADMIN.test(`${ct} / ${str(a.WorkClass) ?? ''}`)) { tally((P(city).not_construction_not_included ??= {}), `${ct} / ${str(a.WorkClass) ?? ''}`); continue; }
        if (joinedCty.has(num)) { tally(P(city), 'county_permit_joined_not_repeated'); continue; }
        const k = `${ct}|${num}`; (g.get(k) ?? g.set(k, []).get(k)).push(r);
      }
      const phClassify = (ct, wc) => {
        if (/^Building/.test(ct)) return ctyClassify(ct, wc, null);
        if (/^Swimming Pool/.test(ct)) return ['PoolSpaInstallation', /new construction/i.test(wc) ? 'New' : /remodel/i.test(wc) ? 'Alteration' : null];
        if (/^Grading/.test(ct)) return ['SiteDevelopment', null];
        if (ct === 'Onsite Wastewater') return ['Plumbing', 'New'];
        if (ct === 'Onsite Wastewater Review') return /abandon/i.test(wc) ? ['Plumbing', 'Remove'] : /remodel|alteration|repair/i.test(wc) ? ['Plumbing', 'Alteration'] : [null, null];
        if (/^Floodplain Use/.test(ct)) return /clearance|lomr/i.test(wc) ? [null, null] : ['SiteDevelopment', null];
        return [null, null];
      };
      v5Emit(city, g, (r) => {
        const a = r.attributes; const gm = r.geometry ?? {}; const num = str(a.CaseNumber); const [type, action] = phClassify(str(a.CaseType) ?? '', str(a.WorkClass) ?? '');
        return { id: `MCPH-${num}`, rowId: a.OBJECTID, number: num, url: r.request_url, join: { ll: ll(gm.y, gm.x), guard: false }, p: { type, action, status: null, applied: notFuture(epochDay(a.ApplicationDate)) }, detail: `${str(a.CaseType)} / ${str(a.WorkClass)}` };
      });
    }
    // Glendale BP505 monthly reports, Jan 2003 - Feb 2004 (Internet Archive captures of glendaleaz.com)
    {
      const city = S_GLB; const heldG = new Set();
      for (const d of ['glendale-wayback', 'glendale-wayback-com']) { try { for await (const r of rows(`${src}/${d}/rows.ndjson.gz`)) heldG.add(r.permit_number); } catch {} }
      const g = new Map();
      for await (const r of rows(`${V5}/derived/glendale-bp505.rows.ndjson.gz`)) {
        if (!/^https:\/\/web\.archive\.org\/web\/\d+id_\/http:\/\/(www\.)?glendaleaz\.com\//.test(r.wayback_url)) throw new Error(`Glendale BP505: unexpected capture URL ${r.wayback_url}`);
        if (heldG.has(r.permit_number)) { tally(P(city), 'in_glendale_wayback_not_repeated'); continue; }
        (g.get(r.permit_number) ?? g.set(r.permit_number, []).get(r.permit_number)).push(r);
      }
      v5Emit(city, g, (r) => {
        const ct = str(r.construction_type) ?? '';
        if (/\bSIGNS?\b|SPECIAL EVENT|(^|\s)FIRE$|RENEWALS/i.test(ct)) return null;
        let ta = /SINGLE FAMILY|DUPLEX|TOWNHOUSE|APARTMENT|MULTI|CONDOMINIUM/i.test(ct) && !/^DEMO|\sDEMO/i.test(ct) ? ['ResidentialConstruction', 'New'] : /PHOTOVOL|SOLAR/i.test(ct) ? ['Solar', null] : /DEMO /i.test(ct) ? ['Demolition', 'Remove'] : /POOL|SPA/i.test(ct) ? ['PoolSpaInstallation', null] : /MOBILE HOME/i.test(ct) ? ['MobileHomeRV', null] : /RESIDENTIAL ADDITIO|RESIDENTIAL GARAGE/i.test(ct) ? ['BuildingAddition', 'Addition'] : /COMMERCIAL ADDITI|TENANT IMPROVEME|ADDITIONS & ALTER/i.test(ct) ? ['CommercialConstruction', 'Alteration'] : /STORES|OFFICE|INDUSTRIAL|HOTEL|CHURCH|SCHOOL|HOSPITAL|RESTAURANT|SERVICE STATION|PUBLIC WORKS|PARKING|AMUSEMENT|ALL OTHERS COMM/i.test(ct) ? ['CommercialConstruction', 'New'] : /MISC \(ELEC|ELEC/i.test(ct) ? ['Electrical', null] : null;
        if (!ta || !ta[0]) ta = ['GeneralBuilding', null];
        return { id: `GLB-${r.permit_number}`, rowId: r.issued_date, number: r.permit_number, url: wbUrl(r.wayback_url), join: { line: r.address }, p: { type: ta[0], action: ta[1], status: 'Permitted', issued: notFuture(isoDay(r.issued_date)) } };
      });
    }
    // ---- rule address_also: valid printed APN, but the full site address names exactly one other parcel that has no permit yet
    {
      const covered = new Set(pending.map((x) => x[1]));
      for (const [city, f2, record, key, how] of alsoCand) {
        if (V5B) break; // build b (2026-11-30, coordinator): no address-also, one permit never sits on two parcels
        if (covered.has(f2)) { tally(P(city), 'address_also_not_used_parcel_already_has_permits'); continue; }
        P(city).joined_by_v5_rule ??= {}; tally(P(city).joined_by_v5_rule, `apn_parcel_differs->address_also`);
        addrJoins.push({ city, permit: `${record.request_identifier}#${f2}`, parcel: key, address: null, folio: f2, how: how === 'address' ? 'address_also' : 'address_also_building', apn_reason: 'address_names_another_parcel' });
        pending.push([city, f2, { ...record, request_identifier: `${record.request_identifier}#${f2}` }, how === 'address' ? 'address_also' : 'address_also_building']);
      }
    }
  }
  for (const u of unjoined) delete u._rec;

  // cross-city identifier collisions: Mesa / Scottsdale keep theirs, a later city appends "@<city>"
  const owner = new Map();
  for (const [city, , record] of pending) {
    const id = record.request_identifier; const o = owner.get(id);
    if (o === undefined) owner.set(id, city);
    else if (o !== city) { record.request_identifier = `${id}@${city.replace(/\s*\(.*\)$/, '').replace(/\s+/g, '')}`; tally(P(city), 'identifier_suffixed_for_other_city'); }
  }
  // no permit twice: a request identifier is written once (the first row wins)
  { const seenId = new Set(); const kept = []; for (const x of pending) { const id = x[2].request_identifier; if (seenId.has(id)) { tally(P(x[0]), 'duplicate_request_identifier_not_repeated'); continue; } seenId.add(id); kept.push(x); } pending.length = 0; for (const x of kept) pending.push(x); }
  for (const x of pending) if (x[3] == null) x[3] = 'address_primary';
  for (const [city, key, record, how] of pending) {
    const p = P(city); p.joined++;
    const d = record.permit_issue_date ?? record.completion_date ?? (/Chandler|Accela|Buckeye|Goodyear|Queen Creek|Avondale|Paradise Valley|submittals/.test(city) ? record.application_received_date : null); if (d) { if (!p.first || d < p.first) p.first = d; if (!p.last || d > p.last) p.last = d; }
    (byParcel.get(key) ?? byParcel.set(key, []).get(key)).push({ record, sort: `${record.permit_issue_date ?? ''}|${record.request_identifier}`, city, how });
  }
  // address-fallback gain: parcels that only the fallback reaches (not reached by any APN / primary address join)
  const primary = new Set(); const v2Primary = new Set(); const V2_CITIES = /^(Mesa|Scottsdale|Phoenix|Gilbert|Maricopa County \(unincorporated\)|Peoria|Tempe)$/;
  const FALLBACK = /^(address|spatial|subdivision_lot|link_|relink_|owner_address)/; // 'address_report' (Glendale) is that source's own join, not a fallback
  for (const [city, key, , how] of pending) if (how === 'address_report' || !FALLBACK.test(how ?? '')) { primary.add(key); if (V2_CITIES.test(city)) v2Primary.add(key); }
  const gainAll = {}; const gainV2 = {}; const seenG = new Set(); const seenG2 = new Set();
  for (const [city, key, , how] of pending) if (how !== 'address_report' && FALLBACK.test(how ?? '')) {
    if (!primary.has(key) && !seenG.has(key)) { seenG.add(key); tally(gainAll, city); }
    if (!v2Primary.has(key) && !seenG2.has(key)) { seenG2.add(key); tally(gainV2, city); }
  }
  // per city: parcels with that city's permits, and those not already reached by a v2 city's APN / primary join
  const cityParcels = {}; for (const [city, key] of pending) (cityParcels[city] ??= new Set()).add(key);
  const parcelsByCity = Object.fromEntries(Object.entries(cityParcels).map(([c, set]) => [c, { parcels: set.size, not_in_v2_primary: [...set].filter((k) => !v2Primary.has(k)).length }]));
  const fallbackStats = { parcels_by_city: parcelsByCity, permits_joined_by_address: addrJoins.length, new_parcels_vs_all_primary_joins: { total: seenG.size, by_city: gainAll }, new_parcels_vs_v2_primary_joins: { total: seenG2.size, by_city: gainV2 }, parcels_primary: primary.size, parcels_v2_cities_primary: v2Primary.size };
  writeFileSync(`${path.dirname(out)}/joined-by-address.ndjson.gz`, gzipSync(addrJoins.map((r) => JSON.stringify(r)).join('\n') + (addrJoins.length ? '\n' : '')));
  // ---- v5: source / link-rule labels of every permit, and the six additions counted separately
  const additionOf = (city, how) => (how === 'relink_address_points' ? '2 relink through county address points' : /^address_also/.test(how) ? '4 address-also rule'
    : city === S_MYN ? '1 Scottsdale My Neighborhood permits' : city === S_MINSP ? '3 Mesa building inspections' : city === S_MCPH ? '5 County permit history points' : city === S_GLB ? '6 Glendale BP505 2003-2004' : city === S_TEP ? '7 Tempe ePermits' : 'v4');
  let v4Parcels = new Set(); try { v4Parcels = new Set((await c.runAndReadAll(`select distinct parcel_identifier p from read_parquet('${V4_TABLES}/parcel/*.parquet')`)).getRowObjectsJS().map((r) => r.p)); } catch {}
  const v5Summary = (map) => {
    const bySource = {}, byRule = {}, byAdd = {}; let permits = 0, notInV4 = 0;
    const E = (o, k) => (o[k] ??= { permits: 0, properties: 0, properties_not_in_v4: 0 });
    for (const [id, ps] of map) {
      permits += ps.length; const isNew = !v4Parcels.has(id); if (isNew) notInV4++;
      const S = new Set(), H = new Set(), A = new Set();
      for (const { city, how } of ps) { E(bySource, city).permits++; E(byRule, how).permits++; E(byAdd, additionOf(city, how)).permits++; S.add(city); H.add(how); A.add(additionOf(city, how)); }
      for (const s of S) { bySource[s].properties++; if (isNew) bySource[s].properties_not_in_v4++; }
      for (const h of H) { byRule[h].properties++; if (isNew) byRule[h].properties_not_in_v4++; }
      for (const a of A) { byAdd[a].properties++; if (isNew) byAdd[a].properties_not_in_v4++; if (A.size === 1) byAdd[a].properties_with_only_this = (byAdd[a].properties_with_only_this ?? 0) + 1; }
    }
    let v4Missing = 0; for (const p of v4Parcels) if (!map.has(p)) v4Missing++;
    const sorted = (o) => Object.fromEntries(Object.entries(o).sort((x, y) => (x[0] < y[0] ? -1 : 1)));
    return { properties: map.size, permits, v4_properties: v4Parcels.size, properties_not_in_v4: notInV4, v4_properties_not_here: v4Missing, by_addition: sorted(byAdd), by_source: bySource, by_rule: sorted(byRule) };
  };
  const writeLabels = (file, map) => {
    const chunks = []; let buf = [];
    const flush = () => { if (buf.length) { chunks.push(gzipSync(buf.join('\n') + '\n')); buf = []; } };
    for (const [id, ps] of map) for (const { record: r, city, how } of ps) { buf.push(JSON.stringify({ parcel: id, request_identifier: r.request_identifier, permit_number: r.permit_number, improvement_type: r.improvement_type, source: city, link_rule: how, addition: additionOf(city, how) })); if (buf.length >= 200000) flush(); }
    flush(); writeFileSync(file, Buffer.concat(chunks));
  };
  pending.length = 0;
  if (rest.includes('--join-only')) {
    for (const p of Object.values(per)) p.join_rate_pct = p.rows - p.skipped_not_property_work ? Number(((p.joined / (p.rows - p.skipped_not_property_work)) * 100).toFixed(3)) : null;
    writeUnjoined(out, unjoined);
    console.log(JSON.stringify({ source: src, mode: 'join-only', parcels_with_permits: byParcel.size, v5: v5Summary(byParcel), address_fallback: fallbackStats, by_city: per }, null, 1));
    process.exit(0);
  }

  const dist = distribution(byParcel);
  for (const p of Object.values(per)) p.joined_before_county_check = p.joined;
  // PERMITS_PART=i/n (repair/maricopa-az-permits-v2/scripts/run-parts.mjs): write only the i-th of n slices of
  // the parcels with permits (FolioKey order), so each part's loose folders fit on the disk; every statistic
  // above is still of the whole set, the part's own counts are under "part".
  const partArg = process.env.PERMITS_PART?.match(/^(\d+)\/(\d+)$/);
  let writeSet = byParcel;
  if (partArg) {
    const [i, n] = [Number(partArg[1]), Number(partArg[2])]; const keys = [...byParcel.keys()].sort(); const size = Math.ceil(keys.length / n);
    writeSet = new Map(keys.slice((i - 1) * size, i * size).map((k) => [k, byParcel.get(k)]));
  }
  // v3 sample: draw the varied sample from parcels with a new (Accela) city's permits plus an equal share of other
  // parcels, so the sample always exercises the new cities (writeProperties writes the first N it can produce)
  if (process.env.PERMITS_ONLY_FILE) { const only = readFileSync(process.env.PERMITS_ONLY_FILE, 'utf8').split('\n').filter(Boolean); writeSet = new Map(only.filter((k) => byParcel.has(k)).map((k) => [k, byParcel.get(k)])); }
  if (process.env.PERMITS_LABELS_ALL) { for (const ps of byParcel.values()) ps.sort((x, y) => (x.sort < y.sort ? -1 : x.sort > y.sort ? 1 : 0)); writeLabels(process.env.PERMITS_LABELS_ALL, byParcel); }
  if (sample && !partArg) {
    const NEW = /My Neighborhood|building inspections|permit history points|BP505|weekly reports|glendaleaz\.com|submittals|certificates|planning permits|ADWR/; let keys = [...byParcel.keys()].sort();
    // PERMITS_SAMPLE_RANGES="lo:hi,...": keep the sample inside parcel ranges whose county tables exist (sample only)
    const ranges = (process.env.PERMITS_SAMPLE_RANGES ?? '').split(',').filter(Boolean).map((r) => r.split(':'));
    if (ranges.length) keys = keys.filter((k) => ranges.some(([lo, hi]) => k >= lo && k <= hi));
    const fresh = keys.filter((k) => byParcel.get(k).some((x) => NEW.test(x.city) || /^(address_also|relink_|link_)/.test(x.how ?? '')));
    const freshSet = new Set(fresh);
    const pickN = (arr, n) => arr.filter((_, i) => i % Math.max(1, Math.floor(arr.length / n)) === 0).slice(0, n);
    const chosen = [...pickN(fresh, sample * 2), ...pickN(keys.filter((k) => !freshSet.has(k)), sample * 2)];
    writeSet = new Map(chosen.map((k) => [k, byParcel.get(k)]));
  }
  const res = writeProperties({
    out, byParcel: writeSet, groups, sample,
    county: { transform: path.resolve(HERE, '../maricopa-az/transform.mjs'), source: COUNTY_SOURCE, flag: '--pins', heapGb: 8 },
    features: (id, ps) => ps.flatMap(({ record: r, city, how }) => [`city:${city}`, `how:${how}`, `type:${r.improvement_type}`, `action:${r.improvement_action}`, `status:${r.improvement_status}`, `issued:${!!r.permit_issue_date}`, `rid:${/[#@]/.test(r.request_identifier)}`]),
  });
  let notProduced = 0; const notProducedByCity = {};
  const unprod = new Set(res.unjoined.map((x) => x.id));
  for (const x of res.unjoined) { notProduced += x.n; unjoined.push({ parcel: x.id, permits: x.n, reason: 'county_transform_wrote_no_property' }); }
  for (const id of unprod) for (const { city } of writeSet.get(id)) notProducedByCity[city] = (notProducedByCity[city] ?? 0) + 1;
  for (const [city, n] of Object.entries(notProducedByCity)) { P(city).joined -= n; P(city).unjoined.county_transform_wrote_no_property = n; }
  writeUnjoined(out, unjoined);
  const writtenSet = new Map(res.written.map((id) => [id, writeSet.get(id)]));
  writeLabels(`${path.dirname(out)}/permit-labels.ndjson.gz`, writtenSet);
  // per-city permits written and properties with that city's permits
  for (const [id, ps] of writeSet) { if (unprod.has(id)) continue; const cs = new Set(); for (const { city } of ps) { cs.add(city); } for (const ct of cs) P(ct).properties = (P(ct).properties ?? 0) + 1; }
  // skipped records (plan reviews, agreements, traffic control...) are not permits for work on a property
  const total = Object.values(per).reduce((t, p) => t + p.rows - p.skipped_not_property_work, 0); const joined = Object.values(per).reduce((t, p) => t + p.joined, 0);
  console.log(JSON.stringify({
    source: src, permit_rows: total, skipped_not_property_work: Object.values(per).reduce((t, p) => t + p.skipped_not_property_work, 0), permits_joined: sample ? null : joined, permits_unjoined: sample ? null : total - joined,
    join_rate_pct: sample ? null : Number(((joined / total) * 100).toFixed(3)), by_city: per, address_fallback: fallbackStats, county_transform_wrote_no_property: notProduced,
    parcels_with_permits: byParcel.size, properties: res.properties, permits: res.permits, max_permits_on_a_parcel: res.max_permits_on_a_parcel, seed_group_found_by_label: res.seed_group_found_by_label ?? 0, files: res.files, addressless_parcels: res.addressless,
    coverage: { jurisdictions_included: Object.keys(per) }, v5_all_joined: v5Summary(byParcel), v5_written: v5Summary(writtenSet),
    part: partArg ? { part: process.env.PERMITS_PART, parcels_in_part: writeSet.size, first_parcel: [...writeSet.keys()][0], last_parcel: [...writeSet.keys()].at(-1), not_produced_permits_by_city: notProducedByCity, properties_by_city: Object.fromEntries(Object.entries(per).map(([c, p]) => [c, p.properties ?? 0])) } : null,
    all_candidates: dist, seed_group: groups.seed, property_improvement_group: groups.pi,
  }));
}
