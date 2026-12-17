#!/usr/bin/env node
// Harris County, TX, building permits, v3 (follow-up batch to v2; v2 is not edited while its full conversion runs).
// v3 adds (1) better joins for issuer rows that v2 left unjoined: HCAD parcel_tieback.txt for retired issuer
// accounts, a space-insensitive street key ('JUDY LEIGH' = 'JUDYLEIGH'), and point-in-parcel joins of issuer
// points (Harris County Engineer IssuedPermits refetched with geometry; City of Houston Planning SF/MF permit
// layers) to HCAD Parcels.zip polygons (repair/harris-tx-permits-v3/scripts/spatial-join.mjs); (2) new issuer
// sources under repair/harris-tx-permits-v3/source. --stats-only reports counts without writing properties.
//
// (v2 header follows)
// Harris County, TX, building permits, v2 (follow-up to transforms/harris-tx-permits, which is not edited).
//
// v1 wrote HCAD's permits.txt (Harris Central Appraisal District, a SECONDARY copy) for every agency.
// v2 follows Oracle team kit 0.203.0: permits come from each issuing authority's own portal where it can
// be mined (source_role primary); HCAD rows are kept only for jurisdictions whose issuer portal cannot be
// mined (issuer_portal_minable: false in repair/harris-tx-permits-v2/harris-tx-permit-sources.yaml), and,
// where an issuer's portal only reaches back to a date, for that jurisdiction's HCAD rows dated before it
// (history the issuer no longer publishes; still role secondary, counted separately).
//
// Issuers are listed in ISSUERS below; each reads its raw harvest under <v2 source dir>/<key>/ and yields
// normalised rows { id, number, issued, type, action, address, zip, acct, request }.
//   houston   City of Houston, Houston Permitting Center weekly "Web eReport" (issued building permits),
//             one xlsx per week linked from https://www.houstonpermittingcenter.org/sold-permits-search,
//             flattened to houston-ereport.csv by repair/harris-tx-permits-v2/scripts/houston-ereport-to-csv.py.
//             No parcel/account: exact address join (below). Request = the GET of that week's file.
//   harris-county  Harris County Office of the County Engineer, IssuedPermits FeatureServer layer 0
//             (gis.hctx.net/arcgishcpid, fetched by repair/permits/fetch-arcgis.mjs); no account: address join.
//   pasadena, baytown, katy, deer-park, la-porte  Tyler EnerGov Citizen Self Service public search API
//             (POST <base>/api/energov/search/search, fetch-energov.mjs); MainParcel is the HCAD account.
//   Issuer rows that are void / withdrawn / not issued, or not work on a property (licences, signs, variances,
//   CO applications, fireworks stands, utility lines in the right of way ...) are skipped and counted.
//
// Combination without double counting: for an HCAD agency code with a primary issuer,
//   - HCAD rows dated on/after the issuer's first harvested day are dropped (superseded_by_issuer);
//   - HCAD rows dated before it are kept only when the issuer sets hcadHistoryBefore (else dropped);
//   - HCAD rows without an issue date follow hcadHistoryBefore (kept as history when it is set).
// HCAD and issuer identifiers are different numbering systems (HCAD keeps Houston's 7-digit permit number,
// the eReport the 8-digit project number), so the cut is by date, not by identifier.
//
// Join: HCAD rows by account (as v1). Issuer rows by the account the issuer gives, else by exact address:
// house number + normalised street (+ unit as written) + ZIP equal to exactly one real_acct.txt site address
// (site_addr_1 / site_addr_3); else house number + street up to its suffix (unit / building / floor dropped)
// + ZIP equal to exactly one account; else the same without the street suffix (Harris County's STREETNAME
// often omits it: "CANDLE RIVER"; then with every trailing suffix-like token removed on both sides) + ZIP; else house number + street (then house number + street without suffixes) equal to exactly one account
// county-wide (the permit's ZIP and HCAD's situs ZIP disagree on many new subdivisions).
// Parenthesised notes such as "(PVT)" are removed. Nothing fuzzy; an address matching more than one account
// is unjoined (address_ambiguous).
//
// Property identity is v1's: the County transform's transformAccount (imported) for the account's
// real_acct.txt row, so the Seed equals the County archive's.
//
// Usage: node transform.mjs <hcad source/full dir> <out-dir> [--v2 <v2 source dir>] [--sample N] [--accts a,b]
import { createReadStream, readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, readdirSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { gzipSync, gunzipSync } from 'node:zlib';
import path from 'node:path';
import { link } from '../engine.mjs';
import { transformAccount, readAccounts, sourceRequest } from '../harris-tx/transform.mjs';
import { CATEGORY, NOT_A_PERMIT, day, permitRecord, readPermits } from '../harris-tx-permits/transform.mjs';

const HERE = import.meta.dirname;
const MANIFEST_URL = 'https://lexicon.elephant.xyz/api/manifest';
const str = (v) => (v == null ? null : String(v).replace(/\s+/g, ' ').trim() || null);
const tally = (o, k) => { o[k] = (o[k] ?? 0) + 1; };
const today = new Date().toISOString().slice(0, 10);

// ---------- address normalisation (same rules as repair/permits/address-join/addr.py) ----------
const SUFFIX = { STREET: 'ST', STR: 'ST', AVENUE: 'AVE', AV: 'AVE', DRIVE: 'DR', ROAD: 'RD', LANE: 'LN', LA: 'LN', BOULEVARD: 'BLVD', BLV: 'BLVD', COURT: 'CT', CIRCLE: 'CIR', PLACE: 'PL', PARKWAY: 'PKWY', PKY: 'PKWY', TRAIL: 'TRL', TR: 'TRL', HIGHWAY: 'HWY', FREEWAY: 'FWY', EXPRESSWAY: 'EXPY', TERRACE: 'TER', SQUARE: 'SQ', CROSSING: 'XING', COVE: 'CV', POINT: 'PT', RIDGE: 'RDG', MOUNT: 'MT', HOLLOW: 'HOLW', GLEN: 'GLN', HEIGHTS: 'HTS', VIEW: 'VW', VISTA: 'VIS', BEND: 'BND', CREEK: 'CRK', MEADOW: 'MDW', MEADOWS: 'MDWS', SPRINGS: 'SPGS', PLAZA: 'PLZ', ALLEY: 'ALY', CENTER: 'CTR' };
const DIRS = { NORTH: 'N', SOUTH: 'S', EAST: 'E', WEST: 'W', NORTHEAST: 'NE', NORTHWEST: 'NW', SOUTHEAST: 'SE', SOUTHWEST: 'SW' };
const SUFFIX_SET = new Set([...Object.values(SUFFIX), 'LOOP', 'PATH', 'RUN', 'WAY', 'ROW', 'PASS', 'WALK', 'CT', 'XING']);
export function normStreet(s) {
  s = str(s); if (!s) return null;
  const toks = s.toUpperCase().replace(/[.,#']/g, ' ').replace(/\s+/g, ' ').trim().split(' ').map((t) => DIRS[t] ?? SUFFIX[t] ?? t);
  return toks.join(' ') || null;
}
const UNIT_KW = /\s+(?:APT|UNIT|STE|SUITE|BLDG|BLD|#|SPC|LOT|FLR|FL|RM)\s*[:#]?\s*([A-Z0-9&-]*)\s*$/i;
/** Address parts: '1700 MAIN ST 4A' -> { num: '1700', full: 'MAIN ST 4A', base: 'MAIN ST', zip }.
 * base ends at the last street-suffix token (the rest is a unit / building / floor as written). */
export function addressParts(line, zip) {
  let s = str(line)?.toUpperCase(); const z = str(zip)?.match(/^\d{5}/)?.[0] ?? null;
  if (!s) return null;
  s = s.split(',')[0].replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  const m = s.match(/^0*(\d+)(?:\s+1\/2)?\s+(.+)$/); if (!m || m[1] === '0') return null;
  const full = normStreet(m[2]); if (!full) return null;
  const toks = full.split(' ');
  let i = toks.length - 1; while (i > 0 && !SUFFIX_SET.has(toks[i])) i--;
  const base = i > 0 ? toks.slice(0, i + 1).join(' ') : normStreet(m[2].replace(UNIT_KW, ''));
  const bt = base.split(' '); const core = bt.length > 1 && SUFFIX_SET.has(bt.at(-1)) ? bt.slice(0, -1).join(' ') : base;
  const st = base.split(' '); while (st.length > 1 && SUFFIX_SET.has(st.at(-1))) st.pop();
  return { num: m[1], full, base, core, stem: st.join(' '), zip: z };
}
/** keys in lookup order: [index, key] */
export function addressKeys(line, zip) {
  const a = addressParts(line, zip); if (!a) return [];
  const k = [];
  if (a.zip) k.push(['full', `${a.num}|${a.full}|${a.zip}`]);
  if (a.zip && a.base !== a.full) k.push(['base', `${a.num}|${a.base}|${a.zip}`]);
  if (a.zip && a.base === a.full) k.push(['base', `${a.num}|${a.base}|${a.zip}`]);
  if (a.zip) k.push(['core', `${a.num}|${a.core}|${a.zip}`]);
  if (a.zip && a.stem !== a.core) k.push(['stem', `${a.num}|${a.stem}|${a.zip}`]);
  k.push(['nozip', `${a.num}|${a.base}`]);
  k.push(['stemnozip', `${a.num}|${a.stem}`]);
  // v3: same keys with the street's spaces removed ('JUDY LEIGH' = 'JUDYLEIGH'); still exact and unique-only
  if (a.zip) k.push(['squash', `${a.num}|${a.stem.replace(/ /g, '')}|${a.zip}`]);
  k.push(['squashnozip', `${a.num}|${a.stem.replace(/ /g, '')}`]);
  return k;
}

// ---------- CSV ----------
function parseCsv(text) {
  const out = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch; continue; }
    if (ch === '"') q = true; else if (ch === ',') { row.push(f); f = ''; } else if (ch === '\n') { row.push(f); out.push(row); row = []; f = ''; } else if (ch !== '\r') f += ch;
  }
  if (f || row.length) { row.push(f); out.push(row); }
  const [h, ...rs] = out; return rs.filter((r) => r.length === h.length).map((r) => Object.fromEntries(h.map((k, i) => [k, r[i]])));
}

// ---------- issuers ----------
// Houston eReport comments carry the IBC code string "stories-...-occupancy-construction" (e.g. 1-8-1-R2-A).
function houstonType(permitType, comments) {
  const c = (comments ?? '').toUpperCase();
  if (/DEMOLITION/i.test(permitType) || /\bDEMO(LITION|LISH)?\b/.test(c) && !/REMODEL|INTERIOR DEMO/.test(c)) return ['Demolition', 'Remove'];
  const res = /\bR-?[2345]\b|\bIRC\b|RESIDEN|\bS\.?F\.?\b|SINGLE FAMILY|DUPLEX|TOWNHOUSE|CONDO|APARTMENT/.test(c);
  let action = null;
  if (/\bNEW\b|\bNEW S\.?F/.test(c)) action = 'New';
  else if (/ADDITION|\bADD\b/.test(c)) action = 'Addition';
  else if (/REPAIR|FOUNDATION/.test(c)) action = 'Repair';
  else if (/REMODEL|\bREM\b|ALTER|CONVERT|BUILD-?OUT|FINISH OUT|EXPANSION/.test(c)) action = 'Alteration';
  if (/SOLAR|PHOTOVOLTAIC|\bPV\b/.test(c)) return ['Solar', action];
  if (/\bPOOL\b|\bSPA\b/.test(c)) return ['PoolSpaInstallation', action];
  if (/\bFENCE\b/.test(c)) return ['Fencing', action];
  if (/\bRE-?ROOF|\bROOF\b/.test(c) && !/ROOFTOP/.test(c)) return ['Roofing', action];
  if (/OCC/i.test(permitType)) return ['GeneralBuilding', action];
  return [res ? 'ResidentialConstruction' : 'CommercialConstruction', action];
}
const houSeen = new Set(); // shared by the 2026 issuer files and the Internet Archive copies: same id = same row
function* readHouston(dir) {
  const idx = JSON.parse(readFileSync(`${dir}/index.json`, 'utf8'));
  const url = new Map(idx.files.map((f) => [f.file, f.url]));
  const seen = houSeen;
  for (const r of parseCsv(readFileSync(`${dir}/houston-ereport.csv`, 'utf8'))) {
    const issued = /^\d{4}-\d{2}-\d{2}$/.test(r.permit_date) && r.permit_date <= today ? r.permit_date : null;
    const tcode = r.permit_type.toUpperCase().replace(/[^A-Z]/g, '');
    const id = `HOU:${r.project_no}:${issued ?? 'nodate'}:${tcode}`;
    if (seen.has(id)) { yield { duplicate: true, id }; continue; } // same project, day and type listed twice
    seen.add(id);
    const u = url.get(r.source_file); if (!u) throw new Error(`no receipt for ${r.source_file}`);
    const [type, action] = houstonType(r.permit_type, r.comments);
    yield { id, number: str(r.project_no), issued, type, action, address: r.address, zip: r.zip_code, acct: null, request: { method: 'GET', url: u.replace(/ /g, '%20') }, raw: { permit_type: r.permit_type, comments: r.comments } };
  }
}

// v3: City of Houston weekly Web eReport files 2014-2025 recovered byte-for-byte from the Internet Archive
// (repair/harris-tx-permits-v3/scripts/fetch-wayback-houston.mjs, flattened by houston-wayback-to-csv.py).
// Same columns and id scheme as readHouston; the request is the GET of the archived capture (id_ raw mode).
function* readHoustonWayback(dir) {
  for (const r of parseCsv(readFileSync(`${dir}/houston-wayback.csv`, 'utf8'))) {
    const issued = /^\d{4}-\d{2}-\d{2}$/.test(r.permit_date) && r.permit_date <= today ? r.permit_date : null;
    const tcode = r.permit_type.toUpperCase().replace(/[^A-Z]/g, '');
    const id = `HOU:${str(r.project_no)}:${issued ?? 'nodate'}:${tcode}`;
    if (houSeen.has(id)) { yield { duplicate: true, id }; continue; }
    houSeen.add(id);
    const [type, action] = houstonType(r.permit_type, r.comments);
    yield { id, number: str(r.project_no), issued, type, action, address: r.address, zip: r.zip_code, acct: null, request: { method: 'GET', url: r.wayback_url.replace(/(id_\/)https?:\/\//, '$1') } }; // schemeless capture URL (lexicon URL pattern has no '://' in the path); verified byte-equal by scripts/verify-wayback-schemeless.mjs
  }
}

// v3: City of Houston Planning & Development "Single/Multi Family Building Permits - Yr2015 to 2024" and 2023
// layers (services.arcgis.com/NummVBqZSIJKUeVR, owner COH_PDMAPPING; fetched with geometry by fetch-arcgis.mjs).
// New-dwelling permits only, no permit number (request_identifier = layer + OBJECTID). Joined by address, else by
// point in parcel. Rows on an account that already has another permit within 30 days are dropped (same permit).
function readHoustonPd(layerUrl) {
  return function* (dir) {
    const buf = gunzipSync(readFileSync(`${dir}/rows.ndjson.gz`), { maxOutputLength: 2 ** 32 - 1 });
    for (const l of buf.toString('utf8').split('\n')) {
      if (!l) continue; const row = JSON.parse(l); const x = row.attributes;
      const oid = x.OBJECTID ?? x.OBJECTID_1;
      const issued = pdDate(x);
      const key = `${str(x.ADDRESS)}|${issued}|${x.F_FCC_CODE}`;
      if (houPdSeen.has(key)) { yield { duplicate: true, id: key }; continue; } houPdSeen.add(key);
      const cls = classifyText(`${x.FCC__Desc ?? ''} | ${x.F_PROJ_NAME ?? ''}`) ?? ['ResidentialConstruction', 'New'];
      const u = new URL(row.request_url); const mv = {}; for (const [k, v] of u.searchParams) (mv[k] ??= []).push(v);
      const zip = str(x.Match_addr)?.match(/\b(\d{5})\s*$/)?.[1] ?? null;
      yield { id: `HOUPD:${dir.split('/').pop()}:${oid}`, oid, number: null, issued, type: cls[0], action: cls[1] ?? 'New', address: x.ADDRESS, zip, acct: null,
        request: { method: 'GET', url: `${u.origin}${u.pathname}`, multiValueQueryString: mv } };
    }
  };
}
const houPdSeen = new Set();
// sold date: epoch-ms Sold_Date / Sold_Date_SZ, else F_SOLD_DATE as epoch ms, 'YYYY/MM/DD ...' or 'M/D/YYYY ...'
function pdDate(x) {
  for (const k of ['Sold_Date', 'Sold_Date_SZ']) if (Number.isFinite(x[k]) && x[k] > 0) return epochIso(x[k]);
  const v = String(x.F_SOLD_DATE ?? '').trim(); let m;
  if (/^\d{11,13}$/.test(v)) return epochIso(Number(v));
  if ((m = v.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})/))) return isoOrNull(`${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`);
  if ((m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/))) return isoOrNull(`${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`);
  return null;
}

// Generic classifier for issuer permit-type text (EnerGov CaseType + Workclass, Harris County PERMITNAME).
// Returns null for records that are not work on a property (licences, signs, variances, CO applications,
// fireworks stands, utility lines in the right of way, storm-water renewals, events ...).
const NOT_PROPERTY_WORK = /VARIANCE|CERTIFICATE OF OCCUPANCY|\bC\.?O\.? APPLICATION|\bSIGN\b|SIGNS\b|LICEN[CS]E|REGISTRATION|GARAGE SALE|FIREWORK|SPECIAL EVENT|ZONING|\bPLAT\b|^LAND\b|TEMPORARY USE|FOOD|HAZARDOUS MATERIAL|RENEWAL|RIGHT OF WAY NOTIFICATION|ROW NOTIFICATION|FIBER OPTIC|\(P\)|ALARM PERMIT|SOLICIT|BANNER|TREE REMOVAL|HEALTH|ABATEMENT|CODE CASE|COMPLAINT|INSPECTION ONLY|TRANSFER/i;
export function classifyText(text) {
  const t = String(text ?? '').toUpperCase();
  if (!t.trim() || NOT_PROPERTY_WORK.test(t)) return null;
  const res = /RESIDEN|SINGLE FAMILY|\b1 FAMILY|\bSF\b|DUPLEX|TOWNHOME|TOWNHOUSE|TRACT HOME|APARTMENT|DWELLING/.test(t);
  let action = null;
  if (/\bNEW\b/.test(t)) action = 'New';
  else if (/ADDITION/.test(t)) action = 'Addition';
  else if (/REPAIR|FOUNDATION|FLOOD RECOVERY|FLOOD DAMAGE|STORM EVENT/.test(t)) action = 'Repair';
  else if (/REMODEL|ALTERATION|CONVERSION|TENANT|BUILD-?OUT|FINISH OUT|LEASE SPACE/.test(t)) action = 'Alteration';
  if (/DEMOLI/.test(t)) return ['Demolition', 'Remove'];
  if (/SOLAR|PHOTOVOLTAIC/.test(t)) return ['Solar', action];
  if (/SWIMMING POOL|\bPOOL\b|\bSPA\b/.test(t)) return ['PoolSpaInstallation', action];
  if (/FENCE/.test(t)) return ['Fencing', action];
  if (/ROOF/.test(t)) return ['Roofing', action];
  if (/SPRINKL|FIRE ALARM|FIRE PROTECT|FIRE SUPPRESS|HOOD SYSTEM/.test(t)) return ['FireProtectionSystem', action];
  if (/ELECTRIC/.test(t)) return ['Electrical', action];
  if (/PLUMB|IRRIGATION|BACKFLOW|WATER HEATER|SEWER|SEPTIC|SEWERAGE/.test(t)) return ['Plumbing', action];
  if (/MECHANIC|HVAC|AIR CONDITION/.test(t)) return ['MechanicalHVAC', action];
  if (/\bGAS\b/.test(t)) return ['GasInstallation', action];
  if (/DRIVEWAY|SIDEWALK|CURB/.test(t)) return ['DrivewayPermit', action];
  if (/MOBILE HOME|MANUFACTURED/.test(t)) return ['MobileHomeRV', action];
  if (/RELOCAT|HOUSE MOVE|BUILDING MOVE|STRUCTURE MOVE/.test(t)) return ['StructureMove', action];
  if (/SITE WORK|SITE DEVELOPMENT|PAVING|PARKING LOT|GRADING|FILL|DRAINAGE|DETENTION|STORM ?WATER|CULVERT|SUBDIVISION|SUBDIV/.test(t)) return ['SiteDevelopment', action];
  if (action === 'Addition') return ['BuildingAddition', action];
  if (/ACCESSORY|SHED|CARPORT|GARAGE|GAZEBO|PATIO|DECK|MISC/.test(t)) return ['GeneralBuilding', action];
  if (/BUILDING|CONSTRUCTION|REMODEL|STRUCTURE|FLOOD|COMMERCIAL|RESIDEN|DWELLING|HOME/.test(t)) return [res ? 'ResidentialConstruction' : 'CommercialConstruction', action];
  return ['GeneralBuilding', action];
}
const isoOrNull = (s) => { const m = String(s ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m && m[1] >= '1950' && `${m[1]}-${m[2]}-${m[3]}` <= today ? `${m[1]}-${m[2]}-${m[3]}` : null; };
const epochIso = (ms) => (Number.isFinite(ms) ? isoOrNull(new Date(ms).toISOString()) : null);

// Harris County Office of the County Engineer, IssuedPermits FeatureServer (fetched by repair/permits/fetch-arcgis.mjs).
function* readHarrisCounty(dir) {
  const seen = new Set();
  const buf = gunzipSync(readFileSync(`${dir}/rows.ndjson.gz`), { maxOutputLength: 2 ** 32 - 1 });
  for (let s = 0; s < buf.length;) {
    let e = buf.indexOf(10, s); if (e < 0) e = buf.length;
    const l = buf.toString('utf8', s, e); s = e + 1;
    if (!l) continue;
    const row = JSON.parse(l); const x = row.attributes;
    const cls = classifyText(`${x.PERMITNAME ?? ''} | ${x.APPTYPE ?? ''}`);
    if (!cls) { yield { skipped: 'not_property_work', id: x.PERMITNUMBER }; continue; }
    if (/CANCEL|VOID|WITHDRAW|DENIED|DISAPPROV/i.test(`${x.STATUS} ${x.PROJECTSTATUS}`)) { yield { skipped: 'cancelled', id: x.PERMITNUMBER }; continue; }
    let id = `HC:${str(x.PERMITNUMBER) ?? `oid${x.OBJECTID}`}`;
    if (seen.has(id)) id = `${id}#${x.OBJECTID}`; seen.add(id);
    const u = new URL(row.request_url); const mv = {}; for (const [k, v] of u.searchParams) (mv[k] ??= []).push(v);
    const addr = str(x.FULLADDRESS); const zip = addr?.match(/\b(\d{5})(?:-\d{4})?\s*$/)?.[1] ?? null;
    const line = x.STREETNUMBER && x.STREETNAME ? `${Math.trunc(x.STREETNUMBER)} ${x.STREETNAME}` : addr?.replace(/\s+TX\s+\d{5}.*$/i, '');
    yield { id, oid: x.OBJECTID, number: str(x.PERMITNUMBER), issued: epochIso(x.ISSUEDDATE), applied: epochIso(x.PROJECTSUBMITDATE), type: cls[0], action: cls[1], address: line, zip, acct: null,
      request: { method: 'GET', url: `${u.origin}${u.pathname}`, multiValueQueryString: mv } };
  }
}

// Tyler EnerGov Citizen Self Service search pages (fetched by repair/harris-tx-permits-v2/scripts/fetch-energov.mjs).
function readEnergov(base) {
  return function* (dir) {
    const url = `${base}/api/energov/search/search`; const seen = new Set();
    const pages = []; // [request, file, gz]
    if (existsSync(`${dir}/request-body.json`)) {
      const body = JSON.parse(readFileSync(`${dir}/request-body.json`, 'utf8'));
      for (const f of readdirSync(dir).filter((x) => /^page-\d+\.json$/.test(x)).sort())
        pages.push([{ method: 'POST', url, headers: { 'content-type': 'application/json' }, json: { ...body, PageNumber: Number(f.match(/\d+/)[0]) } }, `${dir}/${f}`, false]);
    }
    if (existsSync(`${dir}/kw-receipts.ndjson`))
      for (const l of readFileSync(`${dir}/kw-receipts.ndjson`, 'utf8').split('\n')) if (l) { const r = JSON.parse(l); pages.push([{ method: 'POST', url, headers: { 'content-type': 'application/json' }, json: r.body }, `${dir}/kw/${r.file}`, true]); }
    for (const [request, file, gz] of pages) {
      const j = JSON.parse(gz ? gunzipSync(readFileSync(file)).toString('utf8') : readFileSync(file, 'utf8'));
      for (const r of j.Result.EntityResults) {
        if (seen.has(r.CaseNumber)) continue; seen.add(r.CaseNumber); // same permit reached by several queries: first request kept
        if (/VOID|WITHDRAW|DENIED|CANCEL|REJECT/i.test(r.CaseStatus ?? '')) { yield { skipped: 'cancelled', id: r.CaseNumber }; continue; }
        const issued = isoOrNull(r.IssueDate);
        if (!issued) { yield { skipped: 'not_issued', id: r.CaseNumber }; continue; }
        const cls = classifyText(`${r.CaseType ?? ''} | ${r.CaseWorkclass ?? ''}`);
        if (!cls) { yield { skipped: 'not_property_work', id: r.CaseNumber }; continue; }
        const a = r.Address ?? {};
        const line = [a.AddressLine1, a.PreDirection, a.AddressLine2, a.StreetTypeName, a.PostDirection, a.UnitOrSuite].map(str).filter(Boolean).join(' ');
        const acct = str(r.MainParcel)?.replace(/[^0-9]/g, '');
        yield { id: r.CaseNumber, number: r.CaseNumber, issued, applied: isoOrNull(r.ApplyDate), finaled: isoOrNull(r.FinalDate), type: cls[0], action: cls[1],
          address: line || null, zip: str(a.PostalCode), acct: acct && acct.length === 13 ? acct : null, request };
      }
    }
  };
}

// key: folder under the v2 source dir; agency: HCAD agency code (desc_r_12); hcadHistoryBefore: keep HCAD rows dated before
export const ISSUERS = [
  { key: 'houston', jurisdiction: 'City of Houston', agency: '061', houston: true, read: readHouston, hcadHistoryBefore: true },
  { key: 'houston-wayback', v3: true, jurisdiction: 'City of Houston (Web eReport 2014-2025, Internet Archive copy)', agency: null, houston: true, read: readHoustonWayback, marker: 'houston-wayback.csv' },
  ...['houston-pd-sf-2015-2024', 'houston-pd-mf-2015-2024', 'houston-pd-sf-2023', 'houston-pd-mf-2023'].map((key) => ({ key, v3: true, jurisdiction: 'City of Houston (Planning SF/MF permit layers)', agency: null, deferred: true, read: readHoustonPd(), marker: 'rows.ndjson.gz' })),
  { key: 'harris-county', jurisdiction: 'Harris County (unincorporated)', agency: '040', read: readHarrisCounty, hcadHistoryBefore: true },
  { key: 'pasadena', jurisdiction: 'City of Pasadena', agency: '074', read: readEnergov('https://pasadenatx-energovweb.tylerhost.net/apps/selfservice'), hcadHistoryBefore: true },
  { key: 'baytown', jurisdiction: 'City of Baytown', agency: '051', read: readEnergov('https://css.baytown.org/EnerGov_Prod/SelfService'), hcadHistoryBefore: true },
  { key: 'katy', jurisdiction: 'City of Katy', agency: '063', read: readEnergov('https://energov2.cityofkaty.com/energov_prod/selfservice'), hcadHistoryBefore: true },
  { key: 'deer-park', jurisdiction: 'City of Deer Park', agency: '054', read: readEnergov('https://cityofdeerparktx-energovweb.tylerhost.net/apps/selfservice'), hcadHistoryBefore: true },
  { key: 'la-porte', jurisdiction: 'City of La Porte', agency: '071', read: readEnergov('https://laportetx-energovweb.tylerhost.net/apps/selfservice'), hcadHistoryBefore: true },
];

// ---------- output ----------
function transformParcel(acctRow, records, req, groups) {
  const c = transformAccount(acctRow, [], { acct: req, parcels: req }, { seed: groups.seed, county: 'county-group-not-written' }).files;
  const files = {};
  for (const f of ['parcel.json', 'address.json', 'relationship_address_parcel.json', 'property.json', `${groups.seed}.json`]) {
    if (!c[f]) throw new Error(`county transform wrote no ${f} for account ${acctRow.acct}`);
    files[f] = c[f];
  }
  const rels = [];
  records.forEach((rec, i) => {
    const n = i + 1;
    files[`property_improvement_${n}.json`] = rec;
    files[`relationship_property_property_improvement_${n}.json`] = { from: link('property.json'), to: link(`property_improvement_${n}.json`) };
    rels.push(link(`relationship_property_property_improvement_${n}.json`));
  });
  files[`${groups.pi}.json`] = { label: 'Property Improvement', relationships: { property_has_property_improvement: rels } };
  return files;
}

function issuerRecord(r) {
  return {
    source_http_request: r.request,
    request_identifier: r.id,
    permit_number: r.number,
    improvement_type: r.type,
    improvement_status: null,
    ...(r.action ? { improvement_action: r.action } : {}),
    completion_date: null,
    contractor_type: null,
    permit_required: true,
    ...(r.applied ? { application_received_date: r.applied } : {}),
    ...(r.issued ? { permit_issue_date: r.issued } : {}),
    ...(r.finaled ? { final_inspection_date: r.finaled } : {}),
  };
}

if (process.argv[1] === import.meta.filename) {
  const [src, out, ...rest] = process.argv.slice(2);
  if (!src || !out) { console.error('usage: node transform.mjs <hcad source dir> <out-dir> [--v2 dir] [--sample N | --accts a,b]'); process.exit(1); }
  const opt = (k) => (rest.includes(k) ? rest[rest.indexOf(k) + 1] : null);
  const v2 = opt('--v2') ?? path.resolve(HERE, '../../repair/harris-tx-permits-v2/source');
  const v3 = opt('--v3') ?? path.resolve(HERE, '../../repair/harris-tx-permits-v3/source');
  const statsOnly = rest.includes('--stats-only');
  // v3: point-in-parcel joins (scripts/spatial-join.mjs): `${src}:${oid}` -> account (one parcel only)
  const spatial = new Map(); const spatialTally = {};
  for (const f of existsSync(v3) ? readdirSync(v3).filter((x) => /^spatial-.*\.ndjson\.gz$/.test(x)) : [])
    for (const l of gunzipSync(readFileSync(`${v3}/${f}`)).toString('utf8').split('\n')) if (l) { const r = JSON.parse(l); if (r.acct) spatial.set(`${r.src}:${r.oid}`, r.acct); }
  // v3: HCAD parcel_tieback.txt: a retired account -> the one current account related to it
  const tieRaw = new Map();
  for (const l of readFileSync(`${src}/Real_acct_owner/parcel_tieback.txt`, 'latin1').split(/\r?\n/).slice(1)) {
    const c = l.split('\t'); if (c.length < 4) continue; const a = c[0].trim(), b = c[3].trim(); if (!/^\d{13}$/.test(a) || !/^\d{13}$/.test(b) || a === b) continue;
    (tieRaw.get(a) ?? tieRaw.set(a, new Set()).get(a)).add(b); (tieRaw.get(b) ?? tieRaw.set(b, new Set()).get(b)).add(a);
  }
  const manifest = await (await fetch(MANIFEST_URL)).json();
  const cid = (name) => manifest[name]?.ipfsCid ?? (() => { throw new Error(`data group ${name} not in manifest`); })();
  const groups = { seed: cid('Seed'), pi: cid('Property_Improvement') };
  const receipt = JSON.parse(readFileSync(`${src}/zip/Real_acct_owner.zip.receipt.json`, 'utf8'));
  const req = sourceRequest(receipt.request.url);
  const agencies = new Map(readFileSync(`${src}/Code_description_real/desc_r_12_real_jurisdictions.txt`, 'latin1').split(/\r?\n/).slice(1)
    .map((l) => l.split('\t')).filter((r) => r.length >= 2 && r[0].trim()).map((r) => [r[0].trim(), r[1].trim()]));

  // 1. address index of real_acct.txt (site address -> account; '*' = more than one account)
  const addr = { full: new Map(), base: new Map(), core: new Map(), stem: new Map(), nozip: new Map(), stemnozip: new Map(), squash: new Map(), squashnozip: new Map() }; let accounts = 0; const zips = new Set(); const live = new Set();
  const put = (m, k, id) => { const cur = m.get(k); m.set(k, cur && cur !== id ? '*' : id); };
  for await (const a of readAccounts(`${src}/Real_acct_owner/real_acct.txt`)) {
    accounts++; live.add(str(a.acct));
    const z5 = str(a.site_addr_3)?.slice(0, 5); if (z5) zips.add(z5);
    const p = addressParts(a.site_addr_1, a.site_addr_3); if (!p) continue;
    const id = str(a.acct);
    if (p.zip) { put(addr.full, `${p.num}|${p.full}|${p.zip}`, id); put(addr.base, `${p.num}|${p.base}|${p.zip}`, id); put(addr.core, `${p.num}|${p.core}|${p.zip}`, id); put(addr.stem, `${p.num}|${p.stem}|${p.zip}`, id); }
    put(addr.nozip, `${p.num}|${p.base}`, id); put(addr.stemnozip, `${p.num}|${p.stem}`, id);
    if (p.zip) put(addr.squash, `${p.num}|${p.stem.replace(/ /g, '')}|${p.zip}`, id); put(addr.squashnozip, `${p.num}|${p.stem.replace(/ /g, '')}`, id);
  }
  const tieback = (acct) => { const c = [...(tieRaw.get(acct) ?? [])].filter((x) => live.has(x)); return c.length === 1 ? c[0] : null; };

  // 2. issuer rows
  const byAcct = new Map(); const push = (acct, rec, sort, jur, how = 'v2', v3src = false) => (byAcct.get(acct) ?? byAcct.set(acct, []).get(acct)).push({ rec, sort, jur, how, v3src });
  const houDates = new Map(); const deferred = []; const DAY = 864e5;
  const hcadDates = new Map(); // Houston HCAD rows kept (used only to drop Planning-layer duplicates)
  const near = (acct, iso, days, m = houDates) => { const t = Date.parse(iso); return (m.get(acct) ?? []).some((d) => Math.abs(d - t) <= days * DAY); };
  const J = {}; const P = (j) => (J[j] ??= { source_role: null, rows: 0, duplicates_dropped: 0, joined_by_account: 0, joined_by_address: 0, joined_by_address_without_unit: 0, joined_by_address_without_street_suffix: 0, joined_by_address_unique_without_zip: 0, joined_by_tieback: 0, joined_by_address_squashed_street: 0, joined_by_point_in_parcel: 0, spatial_check: {}, unjoined: {}, first: null, last: null, hcad_rows_kept: 0, hcad_rows_dropped_superseded: 0 });
  const unjoined = []; const firstDay = new Map();
  for (const iss of ISSUERS) {
    const dir = iss.v3 || existsSync(`${v3}/${iss.key}/rows.ndjson.gz`) && iss.key === 'harris-county' ? `${v3}/${iss.key}` : `${v2}/${iss.key}`; if (!existsSync(`${dir}/${iss.marker ?? (iss.key === 'houston' ? 'index.json' : iss.key === 'harris-county' ? 'rows.ndjson.gz' : 'request-body.json')}`) && !existsSync(`${dir}/kw-receipts.ndjson`)) { P(iss.jurisdiction).source_role = 'missing'; continue; }
    const p = P(iss.jurisdiction); p.source_role = 'primary';
    for (const r of iss.read(dir)) {
      if (r.duplicate) { p.duplicates_dropped++; continue; }
      if (r.skipped) { tally(p.skipped ??= {}, r.skipped); continue; }
      p.rows++;
      if (r.issued) { if (!p.first || r.issued < p.first) p.first = r.issued; if (!p.last || r.issued > p.last) p.last = r.issued; }
      let acct = r.acct && /^\d{13}$/.test(r.acct) ? r.acct : null; let how = acct ? 'joined_by_account' : null;
      if (acct && !live.has(acct)) { const t = tieback(acct); if (t) { acct = t; how = 'joined_by_tieback'; } else acct = null; } // v3; retired account: else try the address
      const sp = r.oid != null ? spatial.get(`${iss.spatialSrc ?? iss.key}:${r.oid}`) : undefined;
      if (!acct) {
        const keys = addressKeys(r.address, r.zip);
        if (!keys.length && sp) { acct = sp; how = 'joined_by_point_in_parcel'; p[how]++; if (iss.deferred) deferred.push({ acct, r, iss, how, p }); else push(acct, issuerRecord(r), `${r.issued ?? ''}|${r.id}`, iss.jurisdiction, how, !!iss.v3); continue; }
        if (!keys.length) { tally(p.unjoined, 'address_unparseable'); unjoined.push({ jurisdiction: iss.jurisdiction, id: r.id, address: r.address, zip: r.zip, reason: 'address_unparseable' }); continue; }
        let hit = null, amb = false;
        for (let i = 0; i < keys.length && !hit; i++) { const [ix, key] = keys[i]; const v = addr[ix].get(key); if (v === '*') amb = true; else if (v) { hit = v; how = ix === 'full' ? 'joined_by_address' : ix === 'base' ? 'joined_by_address_without_unit' : ix === 'core' || ix === 'stem' ? 'joined_by_address_without_street_suffix' : ix.startsWith('squash') ? 'joined_by_address_squashed_street' : 'joined_by_address_unique_without_zip'; } }
        if (hit && sp) tally(p.spatial_check, hit === sp ? 'address_and_point_agree' : 'address_and_point_differ');
        if (!hit && sp) { hit = sp; how = 'joined_by_point_in_parcel'; }
        if (!hit) { const z = str(r.zip)?.slice(0, 5); const reason = amb ? 'address_ambiguous' : z && !zips.has(z) ? 'zip_outside_harris_roll' : 'address_not_in_real_acct'; tally(p.unjoined, reason); unjoined.push({ jurisdiction: iss.jurisdiction, id: r.id, address: r.address, zip: r.zip, reason }); continue; }
        acct = hit;
      }
      p[how]++;
      if (iss.houston && r.issued) (houDates.get(acct) ?? houDates.set(acct, []).get(acct)).push(Date.parse(r.issued));
      if (iss.deferred) { deferred.push({ acct, r, iss, how, p }); continue; }
      push(acct, issuerRecord(r), `${r.issued ?? ''}|${r.id}`, iss.jurisdiction, how, !!iss.v3);
    }
    if (p.first && iss.agency) firstDay.set(iss.agency, { day: p.first, keepBefore: !!iss.hcadHistoryBefore, jur: iss.jurisdiction });
  }

  // 3. HCAD rows (secondary): every agency without a primary issuer; history before the issuer's first day where allowed
  const drop = { no_agency: 0, agency_not_in_hcad_table: 0, category_no_permit: 0, category_fire_report: 0, category_disaster_review: 0, category_mailer_field_check: 0, category_not_in_table: 0 };
  let hcadRows = 0;
  for await (const r of readPermits(`${src}/Real_acct_owner/permits.txt`)) {
    if (r.agency_id === '' || r.agency_id === '000') { drop.no_agency++; continue; }
    if (!agencies.has(r.agency_id)) { drop.agency_not_in_hcad_table++; continue; }
    if (NOT_A_PERMIT[r.permit_type]) { drop[NOT_A_PERMIT[r.permit_type]]++; continue; }
    if (!CATEGORY[r.permit_type]) { drop.category_not_in_table++; continue; }
    const jur = `HCAD ${r.agency_id} ${agencies.get(r.agency_id)}`;
    const iss = firstDay.get(r.agency_id); const issued = day(r.issue_date);
    const p = P(iss ? iss.jur : jur); if (!iss) p.source_role = 'secondary (HCAD permits.txt)';
    if (iss && (!iss.keepBefore || (issued && issued >= iss.day))) { p.hcad_rows_dropped_superseded++; continue; }
    // v3: a Houston HCAD row within 30 days of a Houston issuer row on the same account is the same permit: issuer kept
    if (r.agency_id === '061' && issued && near(r.acct, issued, 30)) { p.hcad_rows_dropped_same_as_issuer_row = (p.hcad_rows_dropped_same_as_issuer_row ?? 0) + 1; continue; }
    if (r.agency_id === '061' && issued) (hcadDates.get(r.acct) ?? hcadDates.set(r.acct, []).get(r.acct)).push(Date.parse(issued));
    hcadRows++; p.hcad_rows_kept++;
    const rec = permitRecord({ acct: r.acct, id: r.id, permit_type: r.permit_type, issue_date: r.issue_date }, req);
    push(r.acct, rec, `${issued ?? ''}|${r.acct}:${r.id.padStart(12, '0')}`, iss ? iss.jur : jur);
  }

  // 3b. v3 deferred rows (Houston Planning layers): dropped when the account has a Houston row within 30 days
  for (const { acct, r, iss, how, p } of deferred) {
    if (r.issued && (near(acct, r.issued, 30) || near(acct, r.issued, 30, hcadDates))) { p[how]--; p.dropped_same_as_other_row = (p.dropped_same_as_other_row ?? 0) + 1; continue; }
    if (r.issued) (houDates.get(acct) ?? houDates.set(acct, []).get(acct)).push(Date.parse(r.issued));
    push(acct, issuerRecord(r), `${r.issued ?? ''}|${r.id}`, iss.jurisdiction, how, true);
  }

  // 4. write
  const sampleN = opt('--sample') ? Number(opt('--sample')) : null;
  const accts = opt('--accts') ? new Set(opt('--accts').split(',')) : null;
  if (!statsOnly) { rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true }); }
  const st = { type: {}, action: {}, by_role: {}, no_issue_date: 0, no_permit_number: 0, addressless_parcels: 0 };
  let properties = 0, nPermits = 0, nFiles = 0, maxPer = 0;
  const seen = new Set(); const cand = [];
  const emit = (a, ps) => {
    ps.sort((x, y) => (x.sort < y.sort ? -1 : x.sort > y.sort ? 1 : 0));
    const files = statsOnly ? { 'address.json': { unnormalized_address: 1 } } : transformParcel(a, ps.map((p) => p.rec), req, groups);
    if (files['address.json'].unnormalized_address == null) st.addressless_parcels++;
    for (const { rec } of ps) {
      tally(st.type, rec.improvement_type ?? 'null'); tally(st.action, rec.improvement_action ?? 'null');
      tally(st.by_role, rec.source_http_request.url === req.url ? 'secondary_hcad' : 'primary_issuer');
      if (!rec.permit_issue_date) st.no_issue_date++; if (!rec.permit_number) st.no_permit_number++;
    }
    properties++; nPermits += ps.length; maxPer = Math.max(maxPer, ps.length);
    if (statsOnly) return;
    const d = `${out}/${str(a.acct)}/data`; mkdirSync(d, { recursive: true });
    for (const [f, v] of Object.entries(files)) { writeFileSync(`${d}/${f}`, JSON.stringify(v) + '\n'); nFiles++; }
  };
  for await (const a of readAccounts(`${src}/Real_acct_owner/real_acct.txt`)) {
    const id = str(a.acct); const ps = byAcct.get(id); if (!ps) continue;
    seen.add(id);
    if (accts) { if (accts.has(id)) emit(a, ps); continue; }
    if (sampleN) { if (ps.length <= 40) cand.push({ a, ps, f: new Set(ps.map((p) => `${p.jur}|${p.rec.improvement_type}`)) }); continue; }
    emit(a, ps);
  }
  if (sampleN) { // greedy: cover every (jurisdiction, type) first, primary issuer rows first
    const cover = new Set(); const pick = [];
    cand.sort((x, y) => (y.ps.some((p) => p.rec.source_http_request.url !== req.url) - x.ps.some((p) => p.rec.source_http_request.url !== req.url)));
    for (const c of cand) if (pick.length < sampleN && [...c.f].some((f) => !cover.has(f))) { c.f.forEach((f) => cover.add(f)); pick.push(c); }
    for (const c of cand) if (pick.length < sampleN && !pick.includes(c)) pick.push(c);
    for (const c of pick) emit(c.a, c.ps);
  }
  for (const [id, ps] of byAcct) if (!seen.has(id)) for (const p of ps) unjoined.push({ jurisdiction: p.jur, id: p.rec.request_identifier, reason: 'account_not_in_real_acct' });
  writeFileSync(`${path.dirname(out)}/unjoined.ndjson.gz`, gzipSync(unjoined.map((r) => JSON.stringify(r)).join('\n') + (unjoined.length ? '\n' : '')));

  // v3: parcels that have a permit only because of a v3 join or a v3 source (none of their rows joined the v2 way)
  const V3_HOW = new Set(['joined_by_tieback', 'joined_by_address_squashed_street', 'joined_by_point_in_parcel']);
  const newParcels = { total: 0, by_method: {} };
  for (const [id, ps] of byAcct) if (live.has(id) && ps.every((p) => V3_HOW.has(p.how) || p.v3src)) { newParcels.total++; tally(newParcels.by_method, [...new Set(ps.map((p) => p.v3src ? 'v3_source' : p.how))].sort().join('+')); }
  const issuerRows = Object.values(J).reduce((s, p) => s + p.rows, 0);
  const issuerJoined = Object.values(J).reduce((s, p) => s + p.joined_by_account + p.joined_by_address + p.joined_by_address_without_unit + p.joined_by_address_without_street_suffix + p.joined_by_address_unique_without_zip, 0);
  console.log(JSON.stringify({
    source: src, v2_source: v2, accounts_in_real_acct: accounts, address_keys: addr.full.size,
    issuer_rows: issuerRows, issuer_joined: issuerJoined, issuer_join_rate_pct: issuerRows ? Number((issuerJoined / issuerRows * 100).toFixed(2)) : null,
    hcad_rows_kept: hcadRows, hcad_not_permits_by_reason: drop,
    permit_rows: issuerJoined + hcadRows, parcels_with_permits: byAcct.size, parcels_written: seen.size,
    properties, permits: nPermits, max_permits_on_a_parcel: maxPer, files: nFiles, unjoined: unjoined.length,
    parcels_with_permits_in_roll: [...byAcct.keys()].filter((k) => live.has(k)).length, v3_new_parcels: newParcels,
    by_jurisdiction: J, ...st, seed_group: groups.seed, property_improvement_group: groups.pi,
  }));
}
