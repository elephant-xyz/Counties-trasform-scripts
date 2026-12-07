#!/usr/bin/env node
// Tarrant County, TX, building permits, FORT WORTH AND ARLINGTON ONLY (about 62% of the county):
// two city layers -> lexicon per-property directories for the Property_Improvement data group.
// Not covered: unincorporated Tarrant County and the other cities.
//
// Sources, fetched by repair/permits/fetch-arcgis.mjs (each row carries the page request that returned
// it; both layers' OBJECTIDs replayed unchanged on 2026-11-16):
//  - City of Fort Worth "CFW_Open_Data_Development_Permits_View" (1,624,312 rows, 2001 to date).
//    request_identifier = Unique_ID (unique; Permit_No repeats across sub-permits).
//  - City of Arlington "OD_Property/MapServer/1" permits: a ROLLING THREE-YEAR WINDOW (2023-11 to
//    2026-11 at fetch); older Arlington permits are not in the source and later refreshes only add new
//    ones. request_identifier = "<FOLDERYEAR>-<FOLDERSEQUENCE>-<FOLDERTYPE>" (+ "#oid<OBJECTID>" when
//    that repeats).
// Join (decision 2026-11-16), computed by repair/tarrant-tx-permits/prepare-join.py into
// source/joined.ndjson.gz: Fort Worth by exact address only (matches outside Fort Worth rejected);
// Arlington by address, else point in exactly one TAD parcel (join_method 'point'; measured 1.46%
// neighbouring-lot error estimate). Point-joined permits are listed in <out>/../point-joined.ndjson.gz.
//
// Not written: Fort Worth Design Review records (not permits); Arlington CO folders (certificates of
// occupancy, not permits). Owner and business names are not copied by prepare-join.py.
//
// Usage: node transform.mjs <source dir> <out-dir> [--sample N]
import { createReadStream, writeFileSync } from 'node:fs';
import { createGunzip, gzipSync } from 'node:zlib';
import { createInterface } from 'node:readline';
import path, { dirname } from 'node:path';
import { groupCids, permit, writeProperties, writeUnjoined, distribution, str, tally } from '../permits-common.mjs';

const HERE = import.meta.dirname;
const pad = (a) => String(a).trim().padStart(8, '0');
const utcDay = (ms) => (Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : null);
const fmtCT = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' });
const ctDay = (ms) => (Number.isFinite(ms) ? fmtCT.format(new Date(ms)) : null);

const FW_TYPE = {
  Plumbing: 'Plumbing', 'Plumbing Backflow': 'Plumbing', Electrical: 'Electrical', Mechanical: 'MechanicalHVAC',
  'Residential Building Permit': 'ResidentialConstruction', 'Commercial Building Permit': 'CommercialConstruction',
  'Residential Accessory Struct': 'GeneralBuilding', 'Commercial Accessory Structure': 'GeneralBuilding',
  'Urban Forestry': 'VegetationRemoval', 'Commercial Grading Permit': 'SiteDevelopment',
};
const FW_ACTION = { New: 'New', Remodel: 'Alteration', Addition: 'Addition' };
export function fwStatus(s) {
  const v = str(s) ?? '';
  if (/^(Finaled|Complete)$/i.test(v)) return 'Completed';
  if (/^(Issued|Approved|Approved w\/Conditions|Partial Approval|Administrative Approval|Issued Without Contractor)$/i.test(v)) return 'Permitted';
  if (/^(Pending|Plan Review|In Review|Accepted|Awaiting Client Reply|Incomplete Submittal|Pending Fees|Pending HCLC Review)$/i.test(v)) return 'Planned';
  if (/^(Void|Withdrawn|Denied)$/i.test(v)) return 'Cancelled';
  if (/^Hold$/i.test(v)) return 'OnHold';
  return null; // Expired, Closed, Closed By Rule, Close, Continued, Opt-Out, Appeal
}
export function arType(a) {
  const t = str(a.FOLDERTYPE), s = str(a.SUBDESC) ?? '', w = str(a.WORKDESC) ?? '';
  const action = /New Construction|^New$/i.test(w) ? 'New' : /Addition/i.test(w) ? 'Addition' : /Demolition/i.test(w) ? 'Remove' : /Window\/Door Replacement|Repair \/ Replacement/i.test(w) ? 'Replacement' : null;
  if (/Demolition/i.test(w)) return ['Demolition', 'Remove'];
  if (t === 'FE') return ['Fencing', action];
  if (t === 'SW') return ['PoolSpaInstallation', action];
  if (t === 'SI') return [null, null];
  if (/Window\/Door/i.test(w)) return ['ExteriorOpeningsAndFinishes', action];
  if (t === 'RP') return [/Single-Family|Duplex|Townhouse/i.test(s) ? 'ResidentialConstruction' : 'GeneralBuilding', action];
  if (t === 'CP') return [/^Residential$/i.test(s) ? 'ResidentialConstruction' : 'CommercialConstruction', action];
  return [null, action];
}
export function arStatus(s) {
  const v = str(s) ?? '';
  if (/^Finaled$/i.test(v)) return 'Completed';
  if (/^(Issued|Approved for Issue|Pending Inspection|TCO Issued)$/i.test(v)) return 'Permitted';
  if (/^(Void|Denied|Revoked)$/i.test(v)) return 'Cancelled';
  return null; // Expired
}
const reqCache = new Map();
const request = (u0) => { let r = reqCache.get(u0); if (!r) { const u = new URL(u0); const mv = {}; for (const [k, v] of u.searchParams) (mv[k] ??= []).push(v); r = { method: 'GET', url: `${u.origin}${u.pathname}`, multiValueQueryString: mv }; reqCache.set(u0, r); } return r; };

if (process.argv[1] === import.meta.filename) {
  const [src, out, ...rest] = process.argv.slice(2);
  if (!src || !out) { console.error('usage: node transform.mjs <source dir> <out-dir> [--sample N]'); process.exit(1); }
  const sample = rest.includes('--sample') ? Number(rest[rest.indexOf('--sample') + 1]) : null;
  const groups = await groupCids();
  const rows = [];
  for await (const l of createInterface({ input: createReadStream(`${src}/joined.ndjson.gz`).pipe(createGunzip()), crlfDelay: Infinity })) if (l) rows.push(JSON.parse(l));
  const arKey = (a) => `${str(a.FOLDERYEAR)}-${str(a.FOLDERSEQUENCE)}-${str(a.FOLDERTYPE)}`;
  const arCount = new Map(); for (const o of rows) if (o.source === 'arlington') arCount.set(arKey(o.attributes), (arCount.get(arKey(o.attributes)) ?? 0) + 1);
  const byParcel = new Map(); const unjoined = []; const notPermit = {}; const method = {}; const cover = {}; const pointIds = []; const ids = new Set();
  let candidates = 0;
  for (const o of rows) {
    const a = o.attributes;
    if (o.source === 'fortworth' && str(a.Permit_Type) === 'Design Review') { tally(notPermit, 'fortworth Design Review'); continue; }
    if (o.source === 'arlington' && str(a.FOLDERTYPE) === 'CO') { tally(notPermit, 'arlington CO (certificate of occupancy)'); continue; }
    candidates++;
    let id, rec;
    if (o.source === 'fortworth') {
      id = str(a.Unique_ID);
      const status = fwStatus(a.Current_Status);
      rec = { request: request(o.request_url), id, number: str(a.Permit_No), type: FW_TYPE[str(a.Permit_Type) ?? ''] ?? null, action: FW_ACTION[str(a.Permit_SubType) ?? ''] ?? null,
        status, applied: utcDay(a.File_Date), finaled: status === 'Completed' ? utcDay(a.Status_Date) : null };
    } else {
      const k = arKey(a); id = arCount.get(k) > 1 ? `${k}#oid${a.OBJECTID}` : k;
      const [type, action] = arType(a);
      rec = { request: request(o.request_url), id, number: `${str(a.FOLDERYEAR)}-${str(a.FOLDERSEQUENCE)} ${str(a.FOLDERTYPE)}`, type, action, status: arStatus(a.STATUSDESC), issued: ctDay(a.ISSUEDATE), finaled: ctDay(a.FINALDATE) };
    }
    if (!id) throw new Error(`${o.source} row without an identifier`);
    if (ids.has(id)) throw new Error(`identifier ${id} repeated`);
    ids.add(id);
    if (!o.account) { unjoined.push({ source: o.source, permit: id, reason: o.unjoined_reason }); continue; }
    const pid = pad(o.account);
    const record = permit(rec);
    tally(method, `${o.source}:${o.join_method}`);
    if (o.join_method === 'point') pointIds.push(JSON.stringify({ request_identifier: id, account: pid }));
    const c = (cover[o.source] ??= { permits: 0, first: null, last: null }); c.permits++;
    const d = record.permit_issue_date ?? record.application_received_date; if (d) { if (!c.first || d < c.first) c.first = d; if (!c.last || d > c.last) c.last = d; }
    (byParcel.get(pid) ?? byParcel.set(pid, []).get(pid)).push({ record, sort: `${d ?? ''}|${id}` });
  }
  const dist = distribution(byParcel);
  const res = writeProperties({
    out, byParcel, groups, sample,
    county: { transform: path.resolve(HERE, '../tarrant-tx/transform.mjs'), source: path.resolve(HERE, '../../repair/tarrant-tx/source/full/rows.ndjson.gz'), flag: '--pins', heapGb: 12 },
    features: (id, ps) => ps.flatMap(({ record: r }) => [`src:${r.source_http_request.url.includes('arlington') ? 'ar' : 'fw'}`, `type:${r.improvement_type}`, `action:${r.improvement_action}`, `status:${r.improvement_status}`, `final:${!!r.final_inspection_date}`]),
  });
  let notProduced = 0;
  for (const x of res.unjoined) { notProduced += x.n; unjoined.push({ account: x.id, permits: x.n, reason: 'county_transform_wrote_no_property' }); }
  writeUnjoined(out, unjoined);
  if (!sample) writeFileSync(`${dirname(out)}/point-joined.ndjson.gz`, gzipSync(pointIds.join('\n') + '\n'));
  const reasons = {}; for (const u of unjoined) tally(reasons, `${u.source ?? 'any'}:${u.reason}`);
  const joined = candidates - unjoined.filter((u) => u.permit).length - notProduced;
  console.log(JSON.stringify({
    source: src, source_rows: rows.length, not_permits: notPermit, permit_rows: candidates,
    permits_joined: sample ? null : joined, permits_unjoined: sample ? null : candidates - joined, unjoined_by_reason: sample ? null : reasons,
    join_rate_pct: sample ? null : Number(((joined / candidates) * 100).toFixed(3)), permits_by_source_and_join_method: method,
    point_only_error_estimate: 'Arlington: 1.46% neighbouring-lot disagreement (address-join.json)',
    parcels_with_permits: byParcel.size, properties: res.properties, permits: res.permits, max_permits_on_a_parcel: res.max_permits_on_a_parcel, files: res.files, addressless_parcels: res.addressless,
    coverage: { jurisdictions_included: ['City of Fort Worth (2001 to date)', 'City of Arlington (rolling 3-year window, 2023-11 to 2026-11)'], share_of_county_pct_estimate: 62, by_source: cover },
    all_candidates: dist, seed_group: groups.seed, property_improvement_group: groups.pi,
  }));
}
