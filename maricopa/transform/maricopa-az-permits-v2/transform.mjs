#!/usr/bin/env node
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
// Chandler, Glendale, Surprise and the other cities have no free bulk permit source (see permits-config.json).
//
// Join: exact APN (dashes / spaces removed, upper case) equal to a Secured Master FolioKey; Tempe by address.
// Request identifier: the source permit number. Within a city, a number that repeats on different parcels
// gets "#<parcel>" (Phoenix) or "#<row id>"; a number of a new city that collides with another city's number
// gets "@<city>" appended. Mesa and Scottsdale identifiers are exactly v1's.
//
// Not written (decision 2026-11-14): contractor, owner, applicant, phone, valuation.
//
// Usage: node transform.mjs <source dir> <out-dir> [--sample N]
import { createReadStream, readdirSync, readFileSync } from 'node:fs';
import { createGunzip, gunzipSync } from 'node:zlib';
import { createInterface } from 'node:readline';
import path from 'node:path';
import { DuckDBInstance } from '@duckdb/node-api';
import { groupCids, permit, writeProperties, writeUnjoined, distribution, str, tally } from '../permits-common.mjs';
import { classify, MESA_STATUS, SCOT_STATUS } from '../maricopa-az-permits/transform.mjs';

const HERE = import.meta.dirname;
// Oracle runtime (moved from county-repair-job 2026-12-01): data lives under DATA_DIR (default <runtime>/data).
const ORACLE_DATA = process.env.DATA_DIR ?? (() => { throw new Error('set DATA_DIR'); })();
const COUNTY_SOURCE = path.resolve(ORACLE_DATA, 'artifacts/appraisal/maricopa-az/county/source');

const isoDay = (s) => { const m = str(s)?.match(/^(\d{4})-(\d{2})-(\d{2})/); return m && m[1] >= '1900' ? `${m[1]}-${m[2]}-${m[3]}` : null; };
const epochDay = (ms) => (Number.isFinite(ms) && ms > -2208988800000 ? new Date(ms).toISOString().slice(0, 10) : null);
// "10/5/2026 12:00:00 AM" -> 2026-10-05
const usDay = (s) => { const m = str(s)?.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/); return m && m[3] >= '1900' ? `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}` : null; };
const money = (s) => { const v = str(s); if (!v) return null; const n = Number(v.replace(/[$,]/g, '')); return Number.isFinite(n) ? n : null; };
const toReq = (cache, url) => { let r = cache.get(url); if (!r) { const u = new URL(url); const mv = {}; for (const [k, v] of u.searchParams) (mv[k] ??= []).push(v); r = { method: 'GET', url: `${u.origin}${u.pathname.replace(/\(/g, '%28').replace(/\)/g, '%29')}`, multiValueQueryString: mv }; cache.set(url, r); } return r; };
const today = new Date().toISOString().slice(0, 10);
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

if (process.argv[1] === import.meta.filename) {
  const [src, out, ...rest] = process.argv.slice(2);
  if (!src || !out) { console.error('usage: node transform.mjs <source dir> <out-dir> [--sample N]'); process.exit(1); }
  const sample = rest.includes('--sample') ? Number(rest[rest.indexOf('--sample') + 1]) : null;
  const groups = await groupCids();
  const c = await (await DuckDBInstance.create(':memory:')).connect();
  const sec = (await c.runAndReadAll(`select FolioKey, SitusAddress, SitusCity, SitusPostalCode from read_parquet('${COUNTY_SOURCE}/prepared/secured.parquet')`)).getRowObjectsJS();
  const parcels = new Set(sec.map((r) => r.FolioKey));
  // Tempe address index: key -> set of FolioKeys (situs city TEMPE only)
  const tempeIdx = new Map();
  for (const r of sec) if (r.SitusCity === 'TEMPE') { const k = addrKey(r.SitusAddress, r.SitusPostalCode); if (k) (tempeIdx.get(k) ?? tempeIdx.set(k, new Set()).get(k)).add(r.FolioKey); }

  const byParcel = new Map(); const unjoined = []; const reqCache = new Map(); const per = {}; const idsByCity = new Map();
  const P = (city) => (per[city] ??= { rows: 0, skipped_not_property_work: 0, joined: 0, unjoined: {}, first: null, last: null });
  const pending = []; // [city, key, record, rawParcel]
  const add = (city, key, record, rawParcel) => {
    const p = P(city);
    if (!key) { tally(p.unjoined, 'blank_parcel'); unjoined.push({ city, permit: record.request_identifier, parcel: rawParcel, reason: 'blank_parcel' }); return; }
    if (!parcels.has(key)) { const reason = /^0+$/.test(key) || !/^\d{8}[A-Z]?$/.test(key) ? 'not_a_parcel_number' : 'apn_not_in_secured_master'; tally(p.unjoined, reason); unjoined.push({ city, permit: record.request_identifier, parcel: rawParcel, reason }); return; }
    pending.push([city, key, record]);
  };

  // Mesa and Scottsdale: exactly as v1
  const mesaRows = []; const mesaCount = new Map();
  for await (const r of rows(`${src}/mesa/rows.ndjson.gz`)) { mesaRows.push(r); const k = str(r.attributes.permit_number); mesaCount.set(k, (mesaCount.get(k) ?? 0) + 1); }
  for (const r of mesaRows) {
    const a = r.attributes; P('Mesa').rows++;
    const num = str(a.permit_number); const id = num && mesaCount.get(num) === 1 ? num : `${num ?? ''}#${a[':id']}`;
    const [type, action] = classify(a.permit_type === 'N/A' ? null : a.type_of_work, a.description_of_work);
    const record = permit({ request: toReq(reqCache, r.request_url), id, number: num, type, action, status: MESA_STATUS[str(a.status)] ?? null, issued: notFuture(isoDay(a.issued_date)), applied: notFuture(isoDay(a.opened_date)), finaled: notFuture(isoDay(a.finaled_date)), fee: Number(a.total_fee_invoiced) });
    add('Mesa', apn(a.parcel_number), record, a.parcel_number ?? null);
  }
  mesaRows.length = 0;
  for await (const r of rows(`${src}/scottsdale/rows.ndjson.gz`)) {
    const a = r.attributes; P('Scottsdale').rows++;
    const num = str(a.PermitNumber); if (!num) throw new Error(`Scottsdale permit_id ${a.permit_id} without PermitNumber`);
    const [type, action] = classify(a.PermitType, null);
    const record = permit({ request: toReq(reqCache, r.request_url), id: num, number: num, type, action, status: SCOT_STATUS[str(a.PermitStatus)] ?? null, issued: notFuture(epochDay(a.IssueDate)), fee: Number(a.TotalFee) });
    add('Scottsdale', apn(a.APN), record, a.APN ?? null);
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
      add('Phoenix', pk, record, o.Parcel || null);
    }
  }
  phx.clear();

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
        const hits = x.addr ? tempeIdx.get(x.addr) : null;
        if (!x.addr) { tally(P(city).unjoined, 'unparsable_address'); unjoined.push({ city, permit: id, address: x.rawAddr, reason: 'unparsable_address' }); }
        else if (!hits) { tally(P(city).unjoined, 'address_not_in_secured_master'); unjoined.push({ city, permit: id, address: x.rawAddr, reason: 'address_not_in_secured_master' }); }
        else if (hits.size > 1) { tally(P(city).unjoined, 'address_on_several_parcels'); unjoined.push({ city, permit: id, address: x.rawAddr, reason: 'address_on_several_parcels', parcels: hits.size }); }
        else pending.push([city, [...hits][0], record]);
      } else add(city, apn(x.raw), record, x.raw ?? null);
    }
  };
  await arc('Gilbert', 'gilbert', (a, r) => {
    if (GIL_SKIP.test(`${a.PermitType ?? ''}`) || GIL_SKIP.test(`${a.WorkClass ?? ''}`)) return null;
    const num = str(a.PermitNumber); if (!num) throw new Error(`Gilbert ObjectID ${a.ObjectID} without PermitNumber`);
    const [type, action] = gilClassify(a.PermitType, a.WorkClass);
    return { num, rowId: a.ObjectID, url: r.request_url, raw: a.ParcelNumber, p: { type, action, status: GIL_STATUS[str(a.PermitStatus)] ?? null, issued: notFuture(epochDay(a.IssuedDate)), applied: notFuture(epochDay(a.ApplyDate)), finaled: notFuture(epochDay(a.FinalDate)) } };
  });
  await arc('Maricopa County (unincorporated)', 'county', (a, r) => {
    if (CTY_SKIP.test(a.PermitType ?? '')) return null;
    const num = str(a.PermitNumber); if (!num) throw new Error(`County OBJECTID ${a.OBJECTID} without PermitNumber`);
    const [type, action] = ctyClassify(a.PermitType, a.WorkClass, a.PermitDescription);
    return { num, rowId: a.OBJECTID, url: r.request_url, raw: a.APNDash, p: { type, action, status: CTY_STATUS[str(a.PermitStatus)] ?? null, issued: notFuture(epochDay(a.IssuedDate)), applied: notFuture(epochDay(a.ApplicationDate)), finaled: notFuture(epochDay(a.FinaledDate)) } };
  });
  await arc('Peoria', 'peoria', (a, r) => {
    const num = str(a.Permit_Number); if (!num) throw new Error(`Peoria OBJECTID ${a.OBJECTID} without Permit_Number`);
    const [type, action] = peoClassify(a.B1_PER_SUB_TYPE, a.Project_Description);
    return { num, rowId: a.OBJECTID, url: r.request_url, raw: a.APN ?? a.Project_Parcel, p: { type, action, status: PEO_STATUS[str(a.Project_Status)] ?? null, issued: notFuture(epochDay(a.IssDate)), applied: notFuture(epochDay(a.B1_FILE_DD)), completed: notFuture(epochDay(a.CmpDate)) } };
  });
  await arc('Tempe', 'tempe', (a, r) => {
    if (/Engineering Project Revision|Street Lights|Pothole/i.test(a.PermitTypeDesc ?? '')) return null;
    const num = str(a.PermitNum); if (!num) throw new Error(`Tempe OBJECTID ${a.OBJECTID} without PermitNum`);
    const [type, action] = tmpClassify(a.Type, a.PermitClass, a.Description);
    return { num, rowId: a.OBJECTID, url: r.request_url, addr: addrKey(a.OriginalAddress1, a.OriginalZip), rawAddr: `${a.OriginalAddress1 ?? ''}, ${a.OriginalZip ?? ''}`, p: { type, action, status: TMP_STATUS[str(a.StatusCurrent)] ?? null, issued: notFuture(epochDay(a.IssuedDateDtm)), applied: notFuture(epochDay(a.AppliedDateDtm)), completed: notFuture(epochDay(a.CompletedDateDtm)), fee: Number(a.Fee) } };
  });

  // cross-city identifier collisions: Mesa / Scottsdale keep theirs, a later city appends "@<city>"
  const owner = new Map();
  for (const [city, , record] of pending) {
    const id = record.request_identifier; const o = owner.get(id);
    if (o === undefined) owner.set(id, city);
    else if (o !== city) { record.request_identifier = `${id}@${city.replace(/\s*\(.*\)$/, '').replace(/\s+/g, '')}`; tally(P(city), 'identifier_suffixed_for_other_city'); }
  }
  for (const [city, key, record] of pending) {
    const p = P(city); p.joined++;
    const d = record.permit_issue_date; if (d) { if (!p.first || d < p.first) p.first = d; if (!p.last || d > p.last) p.last = d; }
    (byParcel.get(key) ?? byParcel.set(key, []).get(key)).push({ record, sort: `${record.permit_issue_date ?? ''}|${record.request_identifier}`, city });
  }
  pending.length = 0;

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
  const res = writeProperties({
    out, byParcel: writeSet, groups, sample,
    county: { transform: path.resolve(HERE, '../maricopa-az/transform.mjs'), source: COUNTY_SOURCE, flag: '--pins', heapGb: 8 },
    features: (id, ps) => ps.flatMap(({ record: r, city }) => [`city:${city}`, `type:${r.improvement_type}`, `action:${r.improvement_action}`, `status:${r.improvement_status}`, `issued:${!!r.permit_issue_date}`, `rid:${/[#@]/.test(r.request_identifier)}`]),
  });
  let notProduced = 0; const notProducedByCity = {};
  const unprod = new Set(res.unjoined.map((x) => x.id));
  for (const x of res.unjoined) { notProduced += x.n; unjoined.push({ parcel: x.id, permits: x.n, reason: 'county_transform_wrote_no_property' }); }
  for (const id of unprod) for (const { city } of writeSet.get(id)) notProducedByCity[city] = (notProducedByCity[city] ?? 0) + 1;
  for (const [city, n] of Object.entries(notProducedByCity)) { P(city).joined -= n; P(city).unjoined.county_transform_wrote_no_property = n; }
  writeUnjoined(out, unjoined);
  // per-city permits written and properties with that city's permits
  for (const [id, ps] of writeSet) { if (unprod.has(id)) continue; const cs = new Set(); for (const { city } of ps) { cs.add(city); } for (const ct of cs) P(ct).properties = (P(ct).properties ?? 0) + 1; }
  // skipped records (plan reviews, agreements, traffic control...) are not permits for work on a property
  const total = Object.values(per).reduce((t, p) => t + p.rows - p.skipped_not_property_work, 0); const joined = Object.values(per).reduce((t, p) => t + p.joined, 0);
  console.log(JSON.stringify({
    source: src, permit_rows: total, skipped_not_property_work: Object.values(per).reduce((t, p) => t + p.skipped_not_property_work, 0), permits_joined: sample ? null : joined, permits_unjoined: sample ? null : total - joined,
    join_rate_pct: sample ? null : Number(((joined / total) * 100).toFixed(3)), by_city: per, county_transform_wrote_no_property: notProduced,
    parcels_with_permits: byParcel.size, properties: res.properties, permits: res.permits, max_permits_on_a_parcel: res.max_permits_on_a_parcel, files: res.files, addressless_parcels: res.addressless,
    coverage: { jurisdictions_included: Object.keys(per) },
    part: partArg ? { part: process.env.PERMITS_PART, parcels_in_part: writeSet.size, first_parcel: [...writeSet.keys()][0], last_parcel: [...writeSet.keys()].at(-1), not_produced_permits_by_city: notProducedByCity, properties_by_city: Object.fromEntries(Object.entries(per).map(([c, p]) => [c, p.properties ?? 0])) } : null,
    all_candidates: dist, seed_group: groups.seed, property_improvement_group: groups.pi,
  }));
}
