#!/usr/bin/env node
// Maricopa County, AZ, building permits, MESA AND SCOTTSDALE ONLY (~18% of the county's parcels): the two
// cities' free bulk permit layers, keyed by parcel -> lexicon per-property directories for the
// Property_Improvement data group. Phoenix (needs a new module for its export tool), the other cities and
// unincorporated Maricopa County are NOT covered (repair/maricopa-az/maricopa-az-sources.yaml).
//
// Sources, mined by the shared fetchers (each row carries the exact page request that returned it):
//   mesa/        https://data.mesaaz.gov/resource/dzpk-hxfb.json  (Socrata "Building Permits", repair/permits/fetch-socrata.mjs)
//   scottsdale/  https://maps.scottsdaleaz.gov/arcgis/rest/services/OpenData_Tabular/MapServer/12  (repair/permits/fetch-arcgis.mjs)
// A permit's source_http_request is its page request; request_identifier is the permit number, with
// "#<row id>" appended when the number repeats in the source (Mesa only).
//
// Join: exact parcel number. Mesa parcel_number is the APN without dashes; Scottsdale APN has dashes
// (removed). The key must equal a Secured Master FolioKey (the County group's parcel id). Anything else
// (blank, "MASTER PLAN", "000-00-000", retired APNs of split parcels) is unjoined, counted by reason.
// Parcel identity files come from the County transform (../permits-common.mjs).
//
// Not written: contractor, builder, owner, responsible party (decision 2026-11-14: no contractor, company,
// person, licence or owner data in a permits group); valuation / job value (no lexicon field for it).
//
// Usage: node transform.mjs <source dir> <out-dir> [--sample N]
import { createReadStream } from 'node:fs';
import { createGunzip } from 'node:zlib';
import { createInterface } from 'node:readline';
import path from 'node:path';
import { DuckDBInstance } from '@duckdb/node-api';
import { groupCids, permit, writeProperties, writeUnjoined, distribution, str, tally } from '../permits-common.mjs';

const HERE = import.meta.dirname;
// Oracle runtime (moved from county-repair-job 2026-12-01): data lives under DATA_DIR (default <runtime>/data).
const ORACLE_DATA = process.env.DATA_DIR ?? (() => { throw new Error('set DATA_DIR'); })();
const COUNTY_SOURCE = path.resolve(ORACLE_DATA, 'artifacts/appraisal/maricopa-az/county/source');

// [regex on "<type> | <work>", improvement_type]; first match wins.
const TYPE = [
  [/demoli/i, 'Demolition'], [/re-?roof|roofing|\broof\b/i, 'Roofing'], [/solar|photovolt|\bPV\b/i, 'Solar'], [/pool|\bspa\b/i, 'PoolSpaInstallation'],
  [/fence|retaining|ret wall/i, 'Fencing'], [/fire (alarm|sprinkler)|sprinkler|hood suppression/i, 'FireProtectionSystem'],
  [/mobile home|park model|manufactured/i, 'MobileHomeRV'], [/electric|temp power|power pole/i, 'Electrical'],
  [/water heater|plumb|sewer|backflow/i, 'Plumbing'], [/mechanical|hvac|a\/c|air cond|evap/i, 'MechanicalHVAC'], [/\bgas\b/i, 'GasInstallation'],
  [/native plant|landscap|irrigation/i, 'LandscapeIrrigation'], [/grading|drainage|site work|subdivision improvement/i, 'SiteDevelopment'],
  [/driveway/i, 'DrivewayPermit'], [/right[- ]of[- ]way/i, 'RightOfWayPermit'], [/addition/i, 'BuildingAddition'],
  [/\bSFR\b|single family|guest house|res\b|residential|duplex|three & four family|multi-family|casita/i, 'ResidentialConstruction'],
  [/comm|tenant improvement|office|retail|restaurant|industrial|warehouse/i, 'CommercialConstruction'],
  [/remodel|renovation|patio|ramada|carport|garage|minimum \(building\)/i, 'GeneralBuilding'],
];
const NO_TYPE = /sign|special event|cellular|cell site|tower|use permit|certificate|annual facilit|fees?\b|not selected/i;
export function classify(t, w) {
  // the work type decides; the free-text description is read only when the work type gives nothing
  if (str(t)) { const r = classify1(str(t)); if (r[0] || !str(w)) return r; }
  return str(w) ? classify1(str(w)) : [null, null];
}
function classify1(s) {
  if (!s || (NO_TYPE.test(s) && !/demoli/i.test(s))) return [null, null];
  const type = (TYPE.find(([re]) => re.test(s)) ?? [null, null])[1];
  const action = /demoli/i.test(s) ? 'Remove' : /\bnew\b|\bSFR-(STANDARD|CUSTOM)|single family \((de|at)tached\)/i.test(s) ? 'New' : /addition/i.test(s) ? 'Addition'
    : /remodel|renovation|tenant improvement|alteration/i.test(s) ? 'Alteration' : /repair/i.test(s) ? 'Repair' : /replace/i.test(s) ? 'Replacement' : null;
  return [type, action];
}
export const MESA_STATUS = {
  Finaled: 'Completed', 'C of C Issued': 'Completed', 'C of O Issued': 'Completed', Closed: 'Completed', 'Finaled – C of C Required': 'Completed', 'Finaled - C of C Required': 'Completed',
  Issued: 'Permitted', 'Ready to Issue': 'Planned', Approved: 'Planned', 'Fees Due': 'Planned', 'Fees Paid': 'Planned', 'Under Review': 'Planned', 'In Review': 'Planned', 'Revisions Required': 'Planned', Submitted: 'Planned',
  Withdrawn: 'Cancelled', Void: 'Cancelled', Cancelled: 'Cancelled', Expired: null,
};
export const SCOT_STATUS = { FINALLED: 'Completed', ACTIVE: 'Permitted', PENDING: 'Planned', 'ON HOLD': 'OnHold', WITHDRAWN: 'Cancelled', REFUND: 'Cancelled', EXPIRED: null };
const isoDay = (s) => { const m = str(s)?.match(/^(\d{4})-(\d{2})-(\d{2})/); return m && m[1] >= '1900' ? `${m[1]}-${m[2]}-${m[3]}` : null; };
const epochDay = (ms) => (Number.isFinite(ms) && ms > -2208988800000 ? new Date(ms).toISOString().slice(0, 10) : null);
const toReq = (cache, url) => { let r = cache.get(url); if (!r) { const u = new URL(url); const mv = {}; for (const [k, v] of u.searchParams) (mv[k] ??= []).push(v); r = { method: 'GET', url: `${u.origin}${u.pathname}`, multiValueQueryString: mv }; cache.set(url, r); } return r; };
const today = new Date().toISOString().slice(0, 10);
const notFuture = (d) => (d && d <= today ? d : null);

async function* rows(file) { for await (const l of createInterface({ input: createReadStream(file).pipe(createGunzip()), crlfDelay: Infinity })) if (l) yield JSON.parse(l); }

if (process.argv[1] === import.meta.filename) {
  const [src, out, ...rest] = process.argv.slice(2);
  if (!src || !out) { console.error('usage: node transform.mjs <source dir> <out-dir> [--sample N]'); process.exit(1); }
  const sample = rest.includes('--sample') ? Number(rest[rest.indexOf('--sample') + 1]) : null;
  const groups = await groupCids();
  const c = await (await DuckDBInstance.create(':memory:')).connect();
  const parcels = new Set((await c.runAndReadAll(`select FolioKey from read_parquet('${COUNTY_SOURCE}/prepared/secured.parquet')`)).getRowObjectsJS().map((r) => r.FolioKey));

  const byParcel = new Map(); const unjoined = []; const reqCache = new Map(); const per = {};
  const add = (city, key, record, sortKey, rawParcel) => {
    const p = per[city] ??= { rows: 0, joined: 0, unjoined: {}, first: null, last: null };
    if (!key) { tally(p.unjoined, 'blank_parcel'); unjoined.push({ city, permit: record.request_identifier, parcel: rawParcel, reason: 'blank_parcel' }); return; }
    if (!parcels.has(key)) { const reason = /^0+$/.test(key) || !/^\d{8}[A-Z]?$/.test(key) ? 'not_a_parcel_number' : 'apn_not_in_secured_master'; tally(p.unjoined, reason); unjoined.push({ city, permit: record.request_identifier, parcel: rawParcel, reason }); return; }
    p.joined++;
    const d = record.permit_issue_date; if (d) { if (!p.first || d < p.first) p.first = d; if (!p.last || d > p.last) p.last = d; }
    (byParcel.get(key) ?? byParcel.set(key, []).get(key)).push({ record, sort: sortKey });
  };

  // Mesa: permit_number repeats in a few rows -> "<number>#<socrata :id>".
  const mesaRows = []; const mesaCount = new Map();
  for await (const r of rows(`${src}/mesa/rows.ndjson.gz`)) { mesaRows.push(r); const k = str(r.attributes.permit_number); mesaCount.set(k, (mesaCount.get(k) ?? 0) + 1); }
  for (const r of mesaRows) {
    const a = r.attributes; (per.Mesa ??= { rows: 0, joined: 0, unjoined: {}, first: null, last: null }).rows++;
    const num = str(a.permit_number); const id = num && mesaCount.get(num) === 1 ? num : `${num ?? ''}#${a[':id']}`;
    const [type, action] = classify(a.permit_type === 'N/A' ? null : a.type_of_work, a.description_of_work);
    const fee = Number(a.total_fee_invoiced);
    const record = permit({
      request: toReq(reqCache, r.request_url), id, number: num, type, action, status: MESA_STATUS[str(a.status)] ?? null,
      issued: notFuture(isoDay(a.issued_date)), applied: notFuture(isoDay(a.opened_date)), finaled: notFuture(isoDay(a.finaled_date)), fee,
    });
    const key = str(a.parcel_number)?.toUpperCase().replace(/[\s-]/g, '') ?? null;
    add('Mesa', key, record, `${record.permit_issue_date ?? ''}|${id}`, a.parcel_number ?? null);
  }
  // Scottsdale: PermitNumber unique in the layer.
  for await (const r of rows(`${src}/scottsdale/rows.ndjson.gz`)) {
    const a = r.attributes; (per.Scottsdale ??= { rows: 0, joined: 0, unjoined: {}, first: null, last: null }).rows++;
    const num = str(a.PermitNumber); if (!num) throw new Error(`Scottsdale permit_id ${a.permit_id} without PermitNumber`);
    const [type, action] = classify(a.PermitType, null);
    const record = permit({ request: toReq(reqCache, r.request_url), id: num, number: num, type, action, status: SCOT_STATUS[str(a.PermitStatus)] ?? null, issued: notFuture(epochDay(a.IssueDate)), fee: Number(a.TotalFee) });
    const key = str(a.APN)?.toUpperCase().replace(/[\s-]/g, '') ?? null;
    add('Scottsdale', key, record, `${record.permit_issue_date ?? ''}|${num}`, a.APN ?? null);
  }

  const dist = distribution(byParcel);
  const res = writeProperties({
    out, byParcel, groups, sample,
    county: { transform: path.resolve(HERE, '../maricopa-az/transform.mjs'), source: COUNTY_SOURCE, flag: '--pins', heapGb: 8 },
    features: (id, ps) => ps.flatMap(({ record: r }) => [`type:${r.improvement_type}`, `action:${r.improvement_action}`, `status:${r.improvement_status}`, `issued:${!!r.permit_issue_date}`, `rid:${r.request_identifier.includes('#')}`]),
  });
  let notProduced = 0;
  for (const x of res.unjoined) { notProduced += x.n; unjoined.push({ parcel: x.id, permits: x.n, reason: 'county_transform_wrote_no_property' }); }
  writeUnjoined(out, unjoined);
  const total = Object.values(per).reduce((t, p) => t + p.rows, 0); const joined = Object.values(per).reduce((t, p) => t + p.joined, 0) - notProduced;
  console.log(JSON.stringify({
    source: src, permit_rows: total, permits_joined: sample ? null : joined, permits_unjoined: sample ? null : total - joined,
    join_rate_pct: sample ? null : Number(((joined / total) * 100).toFixed(3)), by_city: per, county_transform_wrote_no_property: notProduced,
    parcels_with_permits: byParcel.size, properties: res.properties, permits: res.permits, max_permits_on_a_parcel: res.max_permits_on_a_parcel, files: res.files, addressless_parcels: res.addressless,
    coverage: { jurisdictions_included: ['Mesa', 'Scottsdale'], share_of_county_parcels_pct_estimate: 17.8 },
    all_candidates: dist, seed_group: groups.seed, property_improvement_group: groups.pi,
  }));
}
