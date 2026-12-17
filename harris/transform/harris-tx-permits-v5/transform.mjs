#!/usr/bin/env node
// Harris County, TX, building permits, v5 (follow-up batch to v4; transforms/harris-tx-permits-v4 is not edited).
// v5 = v4 unchanged (every v4 record identical, in the same order, first on its property; the v4 sold-permit months
// are the ones the v4 full build read: repair/harris-tx-permits-v5/build/sold-manifest-v4-build.ndjson) plus, appended
// after them (section 3e), the researched additions of repair/harris-tx-permits-v5 (scripts/build-v5-inputs.py):
//   relink                          permits v4 left unjoined, linked by the HIGH-CONFIDENCE tiers of scripts/relink.py:
//                                   roll rules (unit / edit1 / road) and address-point rules (point_zip / point_nozip /
//                                   point_city) where the account's house number equals the permit's or is empty
//   hc-culvert-permits              Harris County Engineer Culvert_Permit_History rows not held, joined by address only
//   houston-ereport-live            Houston weekly eReport files from the live archive page that v2/v3 lacked
//   houston-soldpermits-type-MH     sold-permit type MH (mobile home)
//   bunker-hill-wayback             Bunker Hill Village Project Master Reports (Internet Archive copies)
//   spring-valley                   Spring Valley Village monthly Permits Issued reports, 2022-06 .. 2024-12
//   houston-soldpermits-new-months  sold-permit months completed after the v4 build (v4 rules, v4 types)
// Each addition can be left out with --without <name>[,<name>]. Every record's source label and link-rule label are
// written to <out>/../labels.tsv.gz (acct, file number, request_identifier, source, rule): the lexicon class has no
// field for them. A v5 record is not written when its account already holds a record with the same type and permit
// number, or (dated sources) an HCAD permits.txt record within 30 days (the same permit in HCAD's copy).
// Output: flat property directories (<out>/<acct>/*.json, no data/ folder; Elephant CLI 2). No network: the data
// group CIDs are read from repair/harris-tx-permits-v5/build/groups.json (the v4 full build's).
//
// (v4 header follows)
// Harris County, TX, building permits, v4 (follow-up batch to v3; transforms/harris-tx-permits-v3 is not edited).
// v4 = v3 unchanged (every v3 record identical, in the same order, first on its property) plus a SECONDARY state
// source appended after them:
//   TWDB  Texas Water Development Board Submitted Driller Reports (SDRDownload.zip, WellData.txt), Harris rows,
//         water wells only (Monitor, Environmental Soil Boring, Test Well and Injection excluded; plugging reports
//         not read), extracted by repair/harris-tx-permits-v4/scripts/twdb-extract.py and linked by
//         scripts/twdb-link.mjs: well lat/long inside the polygons of exactly one HCAD account, >= 5 m from its edge.
//         improvement_type WellPermit; improvement_action from Type of Work; completion_date = drilling end date;
//         no permit number (request_identifier TWDB-<tracking number>); no owner, driller or company text.
// (TDHCA manufactured-home installations are NOT in v4: mhweb.tdhca.state.tx.us robots.txt disallows all paths.)
// v4 Houston batch (section 3d; repair/harris-tx-permits-v4/HOUSTON-NOTES.md), appended after every v3 and TWDB record:
//   HCAD permits.txt rows v3 dropped as superseded_by_issuer, restored on accounts with no v3 record; City of Houston
//   Online Sold Permit Search exports (all permit types, Dec 2023 on; sold month only, kept in the request; owner column
//   never read); Houston Planning sidewalk/driveway permits 2020-2023; H-GAC Permitted OSSFs (Harris; Plumbing).
//
// (v3 header follows)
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
import { gzipSync, gunzipSync, deflateRawSync, crc32 } from 'node:zlib';
import path from 'node:path';
import { link } from '../engine.mjs';
import { transformAccount, readAccounts, sourceRequest } from '../harris-tx/transform.mjs';
import { CATEGORY, NOT_A_PERMIT, day, permitRecord, readPermits } from '../harris-tx-permits/transform.mjs';

const HERE = import.meta.dirname;
// PERMITS_OUT_ZIP=1: a plain ZIP (deflate, fixed 1980-01-01 timestamp, entries in the order given) of [name, Buffer] pairs
const flatZip = (entries) => {
  const loc = [], cen = []; let off = 0;
  for (const [name, buf] of entries) {
    const n = Buffer.from(name), z = deflateRawSync(buf), h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(8, 8); h.writeUInt16LE(0, 10); h.writeUInt16LE(0x21, 12);
    h.writeUInt32LE(crc32(buf), 14); h.writeUInt32LE(z.length, 18); h.writeUInt32LE(buf.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); h.copy(c, 6, 4, 30); c.writeUInt32LE(off, 42);
    loc.push(h, n, z); cen.push(c, n); off += 30 + n.length + z.length;
  }
  const cd = Buffer.concat(cen), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(entries.length, 8); e.writeUInt16LE(entries.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...loc, cd, e]);
};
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
  const v4 = opt('--v4') ?? path.resolve(HERE, '../../repair/harris-tx-permits-v4');
  const statsOnly = rest.includes('--stats-only');
  const v5 = opt('--v5') ?? path.resolve(HERE, '../../repair/harris-tx-permits-v5');
  const without = new Set((opt('--without') ?? '').split(',').filter(Boolean));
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
  const groups = JSON.parse(readFileSync(`${v5}/build/groups.json`, 'utf8')); // v5: no network
  const receipt = JSON.parse(readFileSync(`${src}/zip/Real_acct_owner.zip.receipt.json`, 'utf8'));
  const req = sourceRequest(receipt.request.url);
  const agencies = new Map(readFileSync(`${src}/Code_description_real/desc_r_12_real_jurisdictions.txt`, 'latin1').split(/\r?\n/).slice(1)
    .map((l) => l.split('\t')).filter((r) => r.length >= 2 && r[0].trim()).map((r) => [r[0].trim(), r[1].trim()]));

  // 1. address index of real_acct.txt (site address -> account; '*' = more than one account)
  const addr = { full: new Map(), base: new Map(), core: new Map(), stem: new Map(), nozip: new Map(), stemnozip: new Map(), squash: new Map(), squashnozip: new Map() }; let accounts = 0; const zips = new Set(); const live = new Set(); const strNum = new Map();
  const put = (m, k, id) => { const cur = m.get(k); m.set(k, cur && cur !== id ? '*' : id); };
  for await (const a of readAccounts(`${src}/Real_acct_owner/real_acct.txt`)) {
    accounts++; live.add(str(a.acct)); strNum.set(str(a.acct), String(a.str_num ?? '').trim().replace(/^0+/, ''));
    const z5 = str(a.site_addr_3)?.slice(0, 5); if (z5) zips.add(z5);
    const p = addressParts(a.site_addr_1, a.site_addr_3); if (!p) continue;
    const id = str(a.acct);
    if (p.zip) { put(addr.full, `${p.num}|${p.full}|${p.zip}`, id); put(addr.base, `${p.num}|${p.base}|${p.zip}`, id); put(addr.core, `${p.num}|${p.core}|${p.zip}`, id); put(addr.stem, `${p.num}|${p.stem}|${p.zip}`, id); }
    put(addr.nozip, `${p.num}|${p.base}`, id); put(addr.stemnozip, `${p.num}|${p.stem}`, id);
    if (p.zip) put(addr.squash, `${p.num}|${p.stem.replace(/ /g, '')}|${p.zip}`, id); put(addr.squashnozip, `${p.num}|${p.stem.replace(/ /g, '')}`, id);
  }
  const tieback = (acct) => { const c = [...(tieRaw.get(acct) ?? [])].filter((x) => live.has(x)); return c.length === 1 ? c[0] : null; };

  // 2. issuer rows
  const byAcct = new Map(); const push = (acct, rec, sort, jur, how = 'v2', v3src = false, label = null) => (byAcct.get(acct) ?? byAcct.set(acct, []).get(acct)).push({ rec, sort, jur, how, v3src, label: label ?? { s: `v4:${jur}`, r: how } });
  // v5: high-confidence re-links of unjoined permits (jurisdiction + id -> account); rows wait in v5Pending until 3e
  const relink = new Map(); const v5Pending = [];
  if (!without.has('relink')) for (const l of gunzipSync(readFileSync(`${v5}/build/relink-high.tsv.gz`)).toString('utf8').split('\n')) if (l) { const [j, id, acct, rule, tier] = l.split('\t'); relink.set(`${j}\t${id}`, { acct, rule, tier }); }
  const hcadAll = new Map(), pdDates = new Map(); const addDate = (m, acct, iso) => { if (iso) (m.get(acct) ?? m.set(acct, []).get(acct)).push(Date.parse(iso)); }; // v5 bookkeeping only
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
        if (!hit) { const z = str(r.zip)?.slice(0, 5); const reason = amb ? 'address_ambiguous' : z && !zips.has(z) ? 'zip_outside_harris_roll' : 'address_not_in_real_acct'; tally(p.unjoined, reason); unjoined.push({ jurisdiction: iss.jurisdiction, id: r.id, address: r.address, zip: r.zip, reason }); const rl = relink.get(`${iss.jurisdiction}\t${r.id}`); if (rl) v5Pending.push({ kind: 'issuer', iss, r, rl }); continue; }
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
  let hcadRows = 0; const superseded = []; // v4: HCAD rows dropped as superseded (restored in 3d only for accounts without any v3 record)
  for await (const r of readPermits(`${src}/Real_acct_owner/permits.txt`)) {
    if (r.agency_id === '' || r.agency_id === '000') { drop.no_agency++; continue; }
    if (!agencies.has(r.agency_id)) { drop.agency_not_in_hcad_table++; continue; }
    if (NOT_A_PERMIT[r.permit_type]) { drop[NOT_A_PERMIT[r.permit_type]]++; continue; }
    if (!CATEGORY[r.permit_type]) { drop.category_not_in_table++; continue; }
    const jur = `HCAD ${r.agency_id} ${agencies.get(r.agency_id)}`;
    const iss = firstDay.get(r.agency_id); const issued = day(r.issue_date);
    const p = P(iss ? iss.jur : jur); if (!iss) p.source_role = 'secondary (HCAD permits.txt)';
    if (iss && (!iss.keepBefore || (issued && issued >= iss.day))) { p.hcad_rows_dropped_superseded++; superseded.push({ r, issued, jur: iss.jur }); continue; }
    // v3: a Houston HCAD row within 30 days of a Houston issuer row on the same account is the same permit: issuer kept
    if (r.agency_id === '061' && issued && near(r.acct, issued, 30)) { p.hcad_rows_dropped_same_as_issuer_row = (p.hcad_rows_dropped_same_as_issuer_row ?? 0) + 1; continue; }
    if (r.agency_id === '061' && issued) (hcadDates.get(r.acct) ?? hcadDates.set(r.acct, []).get(r.acct)).push(Date.parse(issued));
    hcadRows++; p.hcad_rows_kept++; addDate(hcadAll, r.acct, issued);
    const rec = permitRecord({ acct: r.acct, id: r.id, permit_type: r.permit_type, issue_date: r.issue_date }, req);
    push(r.acct, rec, `${issued ?? ''}|${r.acct}:${r.id.padStart(12, '0')}`, iss ? iss.jur : jur);
  }

  // 3b. v3 deferred rows (Houston Planning layers): dropped when the account has a Houston row within 30 days
  for (const { acct, r, iss, how, p } of deferred) {
    if (r.issued && (near(acct, r.issued, 30) || near(acct, r.issued, 30, hcadDates))) { p[how]--; p.dropped_same_as_other_row = (p.dropped_same_as_other_row ?? 0) + 1; continue; }
    if (r.issued) (houDates.get(acct) ?? houDates.set(acct, []).get(acct)).push(Date.parse(r.issued));
    push(acct, issuerRecord(r), `${r.issued ?? ''}|${r.id}`, iss.jurisdiction, how, true); addDate(pdDates, acct, r.issued);
  }

  // 3c. v4: TWDB water-well reports (secondary, state). Appended AFTER every v3 record of the account
  // (sort key prefixed with U+FFFF), so v3 records keep their content and their numbering.
  const v3Accts = new Set(byAcct.keys());
  const tw = { source_role: 'secondary (state: TWDB submitted driller reports)', rows: 0, linked: 0, link_reasons: {}, properties: 0, properties_new: 0 };
  {
    const linkFile = `${v4}/twdb-links.ndjson.gz`, wellFile = `${v4}/source/twdb/twdb-harris.ndjson.gz`;
    const rcpt = JSON.parse(readFileSync(`${v4}/source/twdb/SDRDownload.zip.receipt.json`, 'utf8'));
    const links = new Map(); for (const l of gunzipSync(readFileSync(linkFile)).toString('utf8').split('\n')) if (l) { const r = JSON.parse(l); links.set(r.tracking, r); }
    const ACTION = { 'New Well': 'New', Replacement: 'Replacement', Deepening: 'Alteration', Reconditioning: 'Repair', Other: 'Other' };
    const props = new Set();
    for (const l of gunzipSync(readFileSync(wellFile)).toString('utf8').split('\n')) {
      if (!l) continue; const w = JSON.parse(l); tw.rows++;
      const k = links.get(w.WellReportTrackingNumber); tally(tw.link_reasons, k?.reason ?? 'not_in_link_file');
      if (!k?.acct || !live.has(k.acct)) continue;
      tw.linked++; props.add(k.acct);
      const end = isoOrNull(w.DrillingEndDate); const action = ACTION[w.TypeOfWork] ?? null;
      const rec = { source_http_request: { method: 'GET', url: rcpt.url }, request_identifier: `TWDB-${w.WellReportTrackingNumber}`, improvement_type: 'WellPermit', improvement_status: null,
        ...(action ? { improvement_action: action } : {}), completion_date: end, contractor_type: null };
      push(k.acct, rec, `\uffff|${end ?? ''}|TWDB-${w.WellReportTrackingNumber}`, 'TWDB (state, water wells)', 'twdb_point_in_parcel', false);
    }
    tw.properties = props.size; tw.properties_new = [...props].filter((a) => !v3Accts.has(a)).length;
    J['TWDB (state, water wells)'] = tw;
  }

  // 3d. v4 Houston batch (repair/harris-tx-permits-v4/HOUSTON-NOTES.md). Every record here is appended AFTER all v3 and
  // TWDB records of its account (sort key prefixed with two U+FFFF), so earlier records keep content and numbering.
  const preV4 = new Set(byAcct.keys()); const LAST = '￿￿|';
  const v4Spatial = new Map();
  if (existsSync(`${v4}/spatial-houston-v4.ndjson.gz`))
    for (const l of gunzipSync(readFileSync(`${v4}/spatial-houston-v4.ndjson.gz`)).toString('utf8').split('\n')) if (l) { const r = JSON.parse(l); if (r.acct) v4Spatial.set(`${r.src}:${r.oid}`, r.acct); }
  const joinAddress = (line, zip) => { // the v2/v3 address rules (same keys and order), no spatial
    const keys = addressKeys(line, zip); if (!keys.length) return [null, 'address_unparseable'];
    let amb = false;
    for (const [ix, key] of keys) { const v = addr[ix].get(key); if (v === '*') amb = true; else if (v) return [v, ix === 'full' ? 'joined_by_address' : ix === 'base' ? 'joined_by_address_without_unit' : ix === 'core' || ix === 'stem' ? 'joined_by_address_without_street_suffix' : ix.startsWith('squash') ? 'joined_by_address_squashed_street' : 'joined_by_address_unique_without_zip']; }
    const z = str(zip)?.slice(0, 5); return [null, amb ? 'address_ambiguous' : z && !zips.has(z) ? 'zip_outside_harris_roll' : 'address_not_in_real_acct'];
  };
  const v4Stat = (name, role) => (J[name] ??= { source_role: role, rows: 0, joined: {}, unjoined: {}, skipped: {}, duplicates_dropped: 0, records: 0, properties: 0, properties_new: 0, _props: new Set() });
  const v4Push = (s, acct, rec, sortTail, jur, how) => { s.records++; s._props.add(acct); tally(s.joined, how); push(acct, rec, `${LAST}${sortTail}`, jur, `v4:${how}`, false); };
  const V5LAST = '\uffff\uffff\uffff|'; // after every v4 record of the account
  const v5Stat = (name, role = 'primary') => (J[`v5: ${name}`] ??= { source_role: role, rows: 0, joined: {}, unjoined: {}, skipped: {}, records: 0, _v5: true });
  const v5Push = (s, acct, rec, sortTail, jur, src, rule, extra = {}) => {
    if (rec.permit_number != null && (byAcct.get(acct) ?? []).some((p) => p.rec.permit_number === rec.permit_number && p.rec.improvement_type === rec.improvement_type)) { tally(s.skipped, 'same_type_and_number_on_the_account'); return false; }
    s.records++; tally(s.joined, rule);
    push(acct, rec, `${V5LAST}${sortTail}`, jur, `v5:${rule}`, false, { s: `v5:${src}`, r: rule, ...extra }); return true;
  };
  const soldKept = new Set(); const seenSold = new Set(); // v5: sold records kept (project no | eReport kind); sold ids seen
  const mdy = (v) => { const m = String(v ?? '').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/); return m ? isoOrNull(`${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`) : null; };
  const mvOf = (u) => { const x = new URL(u); const mv = {}; for (const [k, v] of x.searchParams) (mv[k] ??= []).push(v); return { url: `${x.origin}${x.pathname}`, mv }; };
  const permitNos = new Set(); for (const ps of byAcct.values()) for (const p of ps) if (p.rec.permit_number) permitNos.add(String(p.rec.permit_number));
  const swDates = new Map(); // account -> sidewalk permit days (to drop the same permit sold again in Dec 2023)

  // (a) HCAD permits.txt rows v3 dropped as superseded_by_issuer, restored only on accounts the issuers never reached
  //     (no v3 record at all). Secondary (HCAD), v1 record shape.
  {
    const s = v4Stat('v4: HCAD permits.txt rows restored where no issuer row joined the account', 'secondary (HCAD permits.txt)');
    for (const { r, issued, jur } of superseded) {
      s.rows++;
      if (v3Accts.has(r.acct)) { tally(s.skipped, 'account_has_v3_records'); continue; }
      if (!live.has(r.acct)) { tally(s.unjoined, 'account_not_in_real_acct'); continue; }
      v4Push(s, r.acct, permitRecord({ acct: r.acct, id: r.id, permit_type: r.permit_type, issue_date: r.issue_date }, req), `0|${issued ?? ''}|${r.acct}:${r.id.padStart(12, '0')}`, `${jur} (HCAD restored)`, 'joined_by_account'); addDate(hcadAll, r.acct, issued);
    }
  }

  // (b) City of Houston Planning sidewalk / driveway / paving permits Oct 2020 - Dec 2023 (COH_PDMAPPING SWpermits layer,
  //     fetch-arcgis.mjs into source/houston-pd-sidewalk-2020-2023). Address join, else point in one parcel.
  {
    const s = v4Stat('v4: City of Houston (Planning sidewalk/driveway permits 2020-2023)', 'primary');
    const dir = `${v4}/source/houston-pd-sidewalk-2020-2023`;
    if (existsSync(`${dir}/rows.ndjson.gz`)) for (const l of gunzipSync(readFileSync(`${dir}/rows.ndjson.gz`)).toString('utf8').split('\n')) {
      if (!l) continue; const row = JSON.parse(l); const x = row.attributes; s.rows++;
      const line = str(x.USER_Project_Address); const zip = line?.match(/\b(\d{5})\s*$/)?.[1] ?? str(x.Zip_Code);
      let [acct, how] = joinAddress(line?.replace(/\s+\d{5}\s*$/, ''), zip);
      if (!acct) { const sp = v4Spatial.get(`houston-pd-sidewalk-2020-2023:${x.OBJECTID}`); if (sp) { acct = sp; how = 'joined_by_point_in_parcel'; } }
      if (!acct || !live.has(acct)) { tally(s.unjoined, acct ? 'account_not_in_real_acct' : how); unjoined.push({ jurisdiction: 'City of Houston (sidewalk 2020-2023)', id: `HOUSW:${x.OBJECTID}`, address: line, reason: how }); const rl = !acct && relink.get(`City of Houston (sidewalk 2020-2023)\tHOUSW:${x.OBJECTID}`); if (rl) v5Pending.push({ kind: 'sidewalk', rl, x, row }); continue; }
      const issued = mdy(x.USER_Paid_Date); const { url, mv } = mvOf(row.request_url);
      if (issued) (swDates.get(acct) ?? swDates.set(acct, []).get(acct)).push(Date.parse(issued));
      const rec = { source_http_request: { method: 'GET', url, multiValueQueryString: mv }, request_identifier: `HOUSW:${x.OBJECTID}`, permit_number: null, improvement_type: 'DrivewayPermit', improvement_status: null,
        ...(/^New/i.test(x.USER_Construction_Type ?? '') ? { improvement_action: 'New' } : {}), completion_date: null, contractor_type: null, permit_required: true, ...(issued ? { permit_issue_date: issued } : {}) };
      v4Push(s, acct, rec, `1|${issued ?? ''}|HOUSW:${String(x.OBJECTID).padStart(8, '0')}`, 'City of Houston (sidewalk 2020-2023)', how);
    }
  }

  // (c) City of Houston Online Sold Permit Search (cohtora.houstontx.gov online_per_se.fex; scripts/fetch-houston-soldpermits.py):
  //     every permit sold in a rolling 3-year window, one export per (ZIP, month). Only work-on-property permit types;
  //     signs, renewals, fees, billing, CO and revisions skipped. No date column: the sold month is the request's
  //     BDT/EDT window, so permit_issue_date is left null (no day is invented). The owner/occupant column is not read.
  //     Same permit as an eReport row (project no + kind) or a Planning-layer / sidewalk row within 45 days: dropped.
  {
    const s = v4Stat('v4: City of Houston (Online Sold Permit Search, Dec 2023 on)', 'primary');
    const dir = `${v4}/source/houston-soldpermits`;
    const TYPE = { '11': ['Electrical'], E1: ['Electrical'], E2: ['Electrical'], ES: ['Electrical'], '12': ['Plumbing'], P1: ['Plumbing'], P2: ['Plumbing'], P3: ['Plumbing'], '4P': ['Plumbing'],
      PG: ['GasInstallation'], '14': ['MechanicalHVAC'], A1: ['MechanicalHVAC'], AT: ['MechanicalHVAC', 'Repair'], AP: ['MechanicalHVAC'], AR: ['MechanicalHVAC'], SD: ['Demolition', 'Remove'], '15': ['DrivewayPermit'],
      SU: ['Solar'], RF: ['Roofing'], SV: ['SiteDevelopment'], FG: ['SiteDevelopment'], OL: ['FireProtectionSystem'], FP: ['FireProtectionSystem'], V1: ['GeneralBuilding'],
      '13': null, '4S': null, GS: null, FA: null, FB: null, FJ: null, OB: null, SE: null, SF: null, SG: null }; // null: classify the project description
    const EREPORT = { '13': 'BUILDINGPMT', SD: 'DEMOLITION', '4S': 'MDISTRUCTURE' };
    const ereport = new Set([...houSeen].map((id) => { const p = id.split(':'); return `${p[1]}|${p.at(-1)}`; }));
    // v5: the v4 months are the frozen manifest of the v4 full build; months completed since are v5 rows (sNew), read after them
    const keysOf = (man) => { const ok = new Set(); for (const l of readFileSync(man, 'utf8').split('\n')) if (l) { const m = JSON.parse(l); if (m.ok && m.records) ok.add(`${m.zip}/${m.from.slice(0, 6)}`); } return [...ok].sort((a, b) => (a.slice(6) + a.slice(0, 5) < b.slice(6) + b.slice(0, 5) ? -1 : 1)); };
    const v4Keys = keysOf(`${v5}/build/sold-manifest-v4-build.ndjson`); const v4KeySet = new Set(v4Keys);
    const newKeys = without.has('houston-soldpermits-new-months') ? [] : keysOf(`${v5}/build/sold-manifest-v5.ndjson`).filter((k) => !v4KeySet.has(k));
    const sV4 = s; const sNew = v5Stat('City of Houston sold permits, months completed after the v4 build'); sNew.months = {};
    const LINE = /^"([^"]*)","(.{16})","(.{44})","(.{35})","(.{66})",\s*(-?[\d.]*),"(.{1,2})"\r?$/s;
    sV4.months = {};
    for (const [key, isNew] of [...v4Keys.map((k) => [k, false]), ...newKeys.map((k) => [k, true])]) {
      const s = isNew ? sNew : sV4;
      const [zipQ, ym] = key.split('/'); const f = `${dir}/raw/${zipQ}/${ym}.csv`; if (!existsSync(f)) continue;
      tally(s.months, ym);
      const rq = JSON.parse(readFileSync(`${dir}/raw/${zipQ}/${ym}.report.receipt.json`, 'utf8')); const { url, mv } = mvOf(rq.url);
      const mid = Date.parse(`${ym.slice(0, 4)}-${ym.slice(4)}-15`);
      for (const l of readFileSync(f, 'latin1').split('\n')) {
        if (!l) continue; const m = l.match(LINE); if (!m) { tally(s.skipped, 'unparsed_line'); continue; }
        const pn = m[1].trim(), desc = m[2].trim(), address = m[4].trim(), pdesc = m[5].trim(), pt = m[7].trim(); // m[3] owner/occupant: never read
        s.rows++;
        if (!(pt in TYPE)) { tally(s.skipped, 'not_property_work'); continue; }
        if (/VOID/i.test(pdesc)) { tally(s.skipped, 'void'); continue; }
        const id = `HOUSOLD:${pn}:${pt}`;
        if (seenSold.has(id)) { s.duplicates_dropped++; continue; } seenSold.add(id);
        if (EREPORT[pt] && ereport.has(`${pn}|${EREPORT[pt]}`)) { tally(s.skipped, 'same_as_ereport_row'); continue; }
        let cls = TYPE[pt]; if (!cls) cls = classifyText(`${desc} | ${pdesc}`) ?? ['GeneralBuilding', null];
        const zip = address.match(/\b(\d{5})\s*$/)?.[1] ?? zipQ;
        const [acct, how] = joinAddress(address.replace(/\s+\d{5}\s*$/, ''), zip);
        if (!acct || !live.has(acct)) { tally(s.unjoined, acct ? 'account_not_in_real_acct' : how); unjoined.push({ jurisdiction: 'City of Houston (sold permits)', id, address, zip, reason: how });
          const rl = !acct && relink.get(`City of Houston (sold permits)\t${id}`);
          if (rl) v5Pending.push({ kind: 'sold', rl, id, pn, pt, ym, mid, building: !!(EREPORT[pt] || ['FA', 'FB', 'FJ', 'OB'].includes(pt)), ekind: EREPORT[pt] ?? null, rec: { source_http_request: { method: 'GET', url, multiValueQueryString: mv }, request_identifier: id, permit_number: /^\d{6,}$/.test(pn) ? pn : null, improvement_type: cls[0], improvement_status: null, ...(cls[1] ? { improvement_action: cls[1] } : {}), completion_date: null, contractor_type: null, permit_required: true } });
          continue; }
        const near45 = (mp) => (mp.get(acct) ?? []).some((d) => Math.abs(d - mid) <= 45 * DAY);
        if (EREPORT[pt] || ['FA', 'FB', 'FJ', 'OB'].includes(pt)) { if (near45(houDates)) { tally(s.skipped, 'same_as_houston_row_within_45_days'); continue; } }
        if (pt === '15' && near45(swDates)) { tally(s.skipped, 'same_as_sidewalk_row_within_45_days'); continue; }
        const rec = { source_http_request: { method: 'GET', url, multiValueQueryString: mv }, request_identifier: id, permit_number: /^\d{6,}$/.test(pn) ? pn : null, improvement_type: cls[0], improvement_status: null,
          ...(cls[1] ? { improvement_action: cls[1] } : {}), completion_date: null, contractor_type: null, permit_required: true };
        if (isNew) { v5Pending.push({ kind: 'soldnew', acct, how, id, pn, pt, ym, mid, building: false, ekind: EREPORT[pt] ?? null, rec }); continue; } // its 45-day checks ran above
        v4Push(s, acct, rec, `2|${ym}|${id}`, 'City of Houston (sold permits)', how); if (EREPORT[pt]) soldKept.add(`${pn}|${EREPORT[pt]}`);
      }
    }
  }

  // (d) H-GAC Permitted OSSFs (on-site sewage facility permits), Harris rows (gis.h-gac.com OSSF/Permitted_OSSFs layer 0,
  //     fetch-arcgis.mjs into source/hgac-ossf). Typed Plumbing, as v3 types Harris County's own On-Site Sewerage
  //     permits (classifyText: SEWERAGE). Point inside exactly one HCAD parcel AND the permit's house number = HCAD
  //     str_num; rows whose permit number is already a Harris County Engineer permit are dropped (same permit).
  {
    const s = v4Stat('v4: H-GAC Permitted OSSFs (Harris)', 'secondary (regional council: H-GAC OSSF permit compilation)');
    const dir = `${v4}/source/hgac-ossf`;
    if (existsSync(`${dir}/rows.ndjson.gz`)) for (const l of gunzipSync(readFileSync(`${dir}/rows.ndjson.gz`)).toString('utf8').split('\n')) {
      if (!l) continue; const row = JSON.parse(l); const x = row.attributes; s.rows++;
      const pn = str(x.Permit_Number);
      if (pn && permitNos.has(pn)) { tally(s.skipped, 'same_permit_number_as_harris_county_row'); continue; }
      const sp = v4Spatial.get(`hgac-ossf:${x.OBJECTID}`); const sn = String(x.Street_Number ?? '').trim().replace(/^0+/, '');
      if (!sp) { tally(s.unjoined, 'no_single_parcel'); continue; }
      if (!sn || strNum.get(sp) !== sn) { tally(s.unjoined, sn ? 'parcel_house_number_differs' : 'no_house_number'); continue; }
      if (!live.has(sp)) { tally(s.unjoined, 'account_not_in_real_acct'); continue; }
      const issued = mdy(x.Permit_Date); const { url, mv } = mvOf(row.request_url); const id = `HGAC-OSSF:${pn ?? 'oid'}:${x.OBJECTID}`;
      const rec = { source_http_request: { method: 'GET', url, multiValueQueryString: mv }, request_identifier: id, permit_number: pn, improvement_type: 'Plumbing', improvement_status: null,
        completion_date: null, contractor_type: null, permit_required: true, ...(issued ? { permit_issue_date: issued } : {}) };
      v4Push(s, sp, rec, `3|${issued ?? ''}|${id}`, 'H-GAC OSSF (Harris)', 'joined_by_point_in_parcel_and_house_number');
    }
  }
  for (const v of Object.values(J)) if (v._props) { v.properties = v._props.size; v.properties_new = [...v._props].filter((a) => !preV4.has(a)).length; delete v._props; }
  const v4HoustonNew = [...byAcct.keys()].filter((a) => live.has(a) && !preV4.has(a)).length;

  // 3e. v5 additions (repair/harris-tx-permits-v5; inputs by scripts/build-v5-inputs.py). Every record here is appended AFTER all
  // v4 records of its account (sort key prefixed with three U+FFFF), so v4 records keep content and numbering.
  const preV5 = new Set(byAcct.keys());
  {
    const v5HouDates = new Map(); const relinked = new Set();
    const nearM = (m, acct, t, days) => (m.get(acct) ?? []).some((d) => Math.abs(d - t) <= days * DAY);
    const nearIso = (m, acct, iso, days = 30) => !!iso && nearM(m, acct, Date.parse(iso), days);
    // (a) re-linked issuer rows (the record is the one v4 would have written, on the re-linked account)
    const sR = v5Stat('relink of permits v4 left unjoined (high-confidence tiers)', 'as the permit\'s own source');
    for (const q of v5Pending) {
      if (q.kind !== 'issuer' && q.kind !== 'sidewalk') continue;
      const { rl } = q; sR.rows++; const rule = `${rl.rule}/${rl.tier}`;
      if (!live.has(rl.acct)) { tally(sR.unjoined, 'account_not_in_real_acct'); continue; }
      if (q.kind === 'sidewalk') {
        const { x, row } = q; const issued = mdy(x.USER_Paid_Date); const { url, mv } = mvOf(row.request_url);
        if (nearIso(hcadAll, rl.acct, issued)) { tally(sR.skipped, 'same_as_hcad_row_within_30_days'); continue; }
        const rec = { source_http_request: { method: 'GET', url, multiValueQueryString: mv }, request_identifier: `HOUSW:${x.OBJECTID}`, permit_number: null, improvement_type: 'DrivewayPermit', improvement_status: null,
          ...(/^New/i.test(x.USER_Construction_Type ?? '') ? { improvement_action: 'New' } : {}), completion_date: null, contractor_type: null, permit_required: true, ...(issued ? { permit_issue_date: issued } : {}) };
        if (v5Push(sR, rl.acct, rec, `0|${issued ?? ''}|HOUSW:${String(x.OBJECTID).padStart(8, '0')}`, 'City of Houston (sidewalk 2020-2023)', 'relink', rule, { j: 'City of Houston (sidewalk 2020-2023)' })) relinked.add(`City of Houston (sidewalk 2020-2023)\tHOUSW:${x.OBJECTID}`);
        continue;
      }
      const { iss, r } = q;
      if (nearIso(hcadAll, rl.acct, r.issued)) { tally(sR.skipped, 'same_as_hcad_row_within_30_days'); continue; }
      if (iss.deferred && r.issued && (near(rl.acct, r.issued, 30) || nearIso(v5HouDates, rl.acct, r.issued))) { tally(sR.skipped, 'planning_row_same_as_houston_row_within_30_days'); continue; }
      if (iss.houston && nearIso(pdDates, rl.acct, r.issued)) { tally(sR.skipped, 'same_as_planning_layer_row_within_30_days'); continue; }
      if (v5Push(sR, rl.acct, issuerRecord(r), `0|${r.issued ?? ''}|${r.id}`, iss.jurisdiction, 'relink', rule, { j: iss.jurisdiction })) { relinked.add(`${iss.jurisdiction}\t${r.id}`); if (iss.houston || iss.deferred) addDate(v5HouDates, rl.acct, r.issued); }
    }
    // (b) sold-permit rows: re-linked rows of the v4 months, then the months completed after the v4 build (v4 rules)
    const sNew = J['v5: City of Houston sold permits, months completed after the v4 build'];
    for (const q of v5Pending) {
      if (q.kind !== 'sold' && q.kind !== 'soldnew') continue;
      const isRl = q.kind === 'sold'; const acct = isRl ? q.rl.acct : q.acct; const st = isRl ? sR : sNew;
      if (isRl) { sR.rows++; if (!live.has(acct)) { tally(sR.unjoined, 'account_not_in_real_acct'); continue; } }
      const n45 = (mp) => nearM(mp, acct, q.mid, 45);
      if (isRl && q.building && n45(houDates)) { tally(st.skipped, 'same_as_houston_row_within_45_days'); continue; }
      if ((q.building || q.ekind) && n45(v5HouDates)) { tally(st.skipped, 'same_as_relinked_houston_row_within_45_days'); continue; }
      if (isRl && q.pt === '15' && n45(swDates)) { tally(st.skipped, 'same_as_sidewalk_row_within_45_days'); continue; }
      const ok = isRl ? v5Push(st, acct, q.rec, `1|${q.ym}|${q.id}`, 'City of Houston (sold permits)', 'relink', `${q.rl.rule}/${q.rl.tier}`, { j: 'City of Houston (sold permits)' })
        : v5Push(st, acct, q.rec, `1|${q.ym}|${q.id}`, 'City of Houston (sold permits)', 'houston-soldpermits-new-months', q.how);
      if (ok) { if (isRl) relinked.add(`City of Houston (sold permits)\t${q.id}`); if (q.ekind) soldKept.add(`${q.pn}|${q.ekind}`); }
    }
    // (c) new sources, joined by address in scripts/build-v5-inputs.py (the research's own join, houston_addr.py)
    const sC = v5Stat('Harris County Engineer Culvert_Permit_History (address joins only)');
    const sE = v5Stat('City of Houston eReport files from the live archive page');
    const sM = v5Stat('City of Houston sold permits, type MH (mobile home)');
    const sB = v5Stat('Bunker Hill Village Project Master Reports (Internet Archive copies)');
    const sV = v5Stat('Spring Valley Village monthly permit reports 2022-06..2024-12');
    const culvSeen = new Set(); const rcpt = new Map();
    const SV_CLS = { 'A/C Replacement': ['MechanicalHVAC', 'Replacement'], Generator: ['Electrical', null], 'Temporary Electrical Pole': ['Electrical', null], 'Roof Replacement': ['Roofing', 'Replacement'], 'Window Replacement': ['GeneralBuilding', 'Replacement'], 'Siding Replacement': ['GeneralBuilding', 'Replacement'] };
    for (const l of gunzipSync(readFileSync(`${v5}/build/additions.ndjson.gz`), { maxOutputLength: 2 ** 31 - 1 }).toString('utf8').split('\n')) {
      if (!l) continue; const a = JSON.parse(l); const acct = a.acct;
      if (a.src === 'culvert') {
        if (without.has('hc-culvert-permits')) continue; const s = sC; s.rows++;
        const cls = classifyText(`${a.permitname ?? ''} | ${a.apptype ?? ''}`);
        if (!cls) { tally(s.skipped, 'not_property_work'); continue; }
        if (/CANCEL|VOID|WITHDRAW|DENIED|DISAPPROV/i.test(`${a.status} ${a.projectstatus}`)) { tally(s.skipped, 'cancelled'); continue; }
        if (!live.has(acct)) { tally(s.unjoined, 'account_not_in_real_acct'); continue; }
        const issued = epochIso(a.issued_ms);
        if (nearIso(hcadAll, acct, issued)) { tally(s.skipped, 'same_as_hcad_row_within_30_days'); continue; }
        let id = `HC-CULVERT:${str(a.number) ?? `oid${a.oid}`}`; if (culvSeen.has(id)) id = `${id}#${a.oid}`; culvSeen.add(id);
        const { url, mv } = mvOf(a.request_url);
        v5Push(s, acct, issuerRecord({ id, number: str(a.number), issued, applied: epochIso(a.submitted_ms), type: cls[0], action: cls[1], request: { method: 'GET', url, multiValueQueryString: mv } }), `2|${issued ?? ''}|${id}`, 'Harris County (Culvert_Permit_History)', 'hc-culvert-permits', a.rule);
      } else if (a.src === 'ereport-live') {
        if (without.has('houston-ereport-live')) continue; const s = sE; s.rows++;
        const issued = /^\d{4}-\d{2}-\d{2}$/.test(a.permit_date) && a.permit_date <= today ? a.permit_date : null;
        const tcode = a.permit_type.toUpperCase().replace(/[^A-Z]/g, ''); const id = `HOU:${str(a.project_no)}:${issued ?? 'nodate'}:${tcode}`;
        if (houSeen.has(id)) { tally(s.skipped, 'same_as_held_ereport_row'); continue; } houSeen.add(id);
        if (soldKept.has(`${str(a.project_no)}|${tcode}`)) { tally(s.skipped, 'same_as_sold_permit_row'); continue; }
        if (!live.has(acct)) { tally(s.unjoined, 'account_not_in_real_acct'); continue; }
        if (nearIso(hcadAll, acct, issued)) { tally(s.skipped, 'same_as_hcad_row_within_30_days'); continue; }
        if (nearIso(pdDates, acct, issued)) { tally(s.skipped, 'same_as_planning_layer_row_within_30_days'); continue; }
        const [type, action] = houstonType(a.permit_type, a.comments);
        if (v5Push(s, acct, issuerRecord({ id, number: str(a.project_no), issued, type, action, request: { method: 'GET', url: a.url } }), `3|${issued ?? ''}|${id}`, 'City of Houston (eReport, live archive page)', 'houston-ereport-live', a.rule)) addDate(v5HouDates, acct, issued);
      } else if (a.src === 'sold-mh') {
        if (without.has('houston-soldpermits-type-MH') || (!a.v4_month && without.has('houston-soldpermits-new-months'))) continue; const s = sM; s.rows++;
        const id = `HOUSOLD:${a.pn}:MH`; if (seenSold.has(id)) { tally(s.skipped, 'duplicate'); continue; } seenSold.add(id);
        if (!live.has(acct)) { tally(s.unjoined, 'account_not_in_real_acct'); continue; }
        const k = `${a.zipq}/${a.ym}`; if (!rcpt.has(k)) rcpt.set(k, mvOf(JSON.parse(readFileSync(`${v4}/source/houston-soldpermits/raw/${k}.report.receipt.json`, 'utf8')).url)); const { url, mv } = rcpt.get(k);
        const rec = { source_http_request: { method: 'GET', url, multiValueQueryString: mv }, request_identifier: id, permit_number: /^\d{6,}$/.test(a.pn) ? a.pn : null, improvement_type: 'MobileHomeRV', improvement_status: null, completion_date: null, contractor_type: null, permit_required: true };
        v5Push(s, acct, rec, `4|${a.ym}|${id}`, 'City of Houston (sold permits)', 'houston-soldpermits-type-MH', a.rule);
      } else if (a.src === 'bunker-hill') {
        if (without.has('bunker-hill-wayback')) continue; const s = sB; s.rows++;
        let cls = classifyText(a.tdesc); if (!cls) { tally(s.skipped, 'not_property_work'); continue; }
        if (/-NR$|^02-/.test(a.tcode) && cls[0] === 'ResidentialConstruction') cls = ['CommercialConstruction', cls[1]];
        const issued = isoOrNull(a.issued); if (!issued) { tally(s.skipped, 'no_issue_date'); continue; }
        if (!live.has(acct)) { tally(s.unjoined, 'account_not_in_real_acct'); continue; }
        if (nearIso(hcadAll, acct, issued)) { tally(s.skipped, 'same_as_hcad_row_within_30_days'); continue; }
        const id = `BHV:${a.number}`; const done = isoOrNull(a.completed);
        const rec = { ...issuerRecord({ id, number: a.number, issued, applied: isoOrNull(a.applied), type: cls[0], action: cls[1], request: { method: 'GET', url: a.url } }), completion_date: done && done >= issued ? done : null };
        v5Push(s, acct, rec, `5|${issued}|${id}`, 'Bunker Hill Village', 'bunker-hill-wayback', a.rule);
      } else if (a.src === 'spring-valley') {
        if (without.has('spring-valley')) continue; const s = sV; s.rows++;
        const cls = SV_CLS[a.category] ?? classifyText(a.category); if (!cls) { tally(s.skipped, 'not_property_work'); continue; }
        const issued = isoOrNull(a.issued); if (!issued) { tally(s.skipped, 'no_issue_date'); continue; }
        if (!live.has(acct)) { tally(s.unjoined, 'account_not_in_real_acct'); continue; }
        if (nearIso(hcadAll, acct, issued)) { tally(s.skipped, 'same_as_hcad_row_within_30_days'); continue; }
        const id = `SVV:${a.number ?? a.key}`;
        v5Push(s, acct, issuerRecord({ id, number: a.number ?? null, issued, type: cls[0], action: cls[1], request: { method: 'GET', url: a.url } }), `6|${issued}|${id}`, 'Spring Valley Village', 'spring-valley', a.rule);
      }
    }
    for (let i = unjoined.length - 1, n = 0; i >= 0; i--) if (relinked.has(`${unjoined[i].jurisdiction}\t${unjoined[i].id}`)) unjoined[i] = null;
  }
  { const u = unjoined.filter(Boolean); unjoined.length = 0; for (const x of u) unjoined.push(x); }
  // v5 summary: per source and per (source, rule): records, properties, properties new versus v4
  const V5_ORDER = ['v5:relink', 'v5:hc-culvert-permits', 'v5:houston-ereport-live', 'v5:houston-soldpermits-type-MH', 'v5:bunker-hill-wayback', 'v5:spring-valley', 'v5:houston-soldpermits-new-months'];
  const v5Sum = { properties_before_v5: preV5.size, properties_after_v5: 0, new_properties: 0, records: 0, by_source: {}, by_source_and_rule: {}, relink_by_original_source: {} };
  {
    const sets = [new Map(), new Map(), new Map()]; const bump = (m, k, acct) => { const e = m.get(k) ?? m.set(k, { records: 0, props: new Set() }).get(k); e.records++; e.props.add(acct); };
    for (const [acct, ps] of byAcct) for (const p of ps) if (p.label.s.startsWith('v5:')) { v5Sum.records++; bump(sets[0], p.label.s, acct); bump(sets[1], `${p.label.s} | ${p.label.r}`, acct); if (p.label.j) bump(sets[2], p.label.j, acct); }
    const fin = (m, o, order) => { const got = new Set(); for (const k of order ?? [...m.keys()].sort()) { const e = m.get(k); if (!e) continue; const nw = [...e.props].filter((a) => !preV5.has(a)); o[k] = { records: e.records, properties: e.props.size, new_properties: nw.length, ...(order ? { new_properties_not_counted_above: nw.filter((a) => !got.has(a)).length } : {}) }; nw.forEach((a) => got.add(a)); } };
    fin(sets[0], v5Sum.by_source, V5_ORDER); fin(sets[1], v5Sum.by_source_and_rule); fin(sets[2], v5Sum.relink_by_original_source);
    v5Sum.properties_after_v5 = byAcct.size; v5Sum.new_properties = [...byAcct.keys()].filter((a) => !preV5.has(a)).length;
  }
  for (const v of Object.values(J)) delete v._v5;

  // 4. write
  const sampleN = opt('--sample') ? Number(opt('--sample')) : null;
  const accts = opt('--accts') ? new Set(opt('--accts').split(',')) : null;
  if (!statsOnly) { rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true }); }
  const st = { type: {}, action: {}, by_role: {}, no_issue_date: 0, no_permit_number: 0, addressless_parcels: 0 };
  let properties = 0, nPermits = 0, nFiles = 0, maxPer = 0;
  const seen = new Set(); const cand = []; const labelChunks = []; let labelBuf = [];
  const emit = (a, ps) => {
    ps.sort((x, y) => (x.sort < y.sort ? -1 : x.sort > y.sort ? 1 : 0));
    ps.forEach((p, i) => labelBuf.push(`${str(a.acct)}\t${i + 1}\t${p.rec.request_identifier}\t${p.label.s}\t${p.label.r}\n`)); if (labelBuf.length > 200000) { labelChunks.push(Buffer.from(labelBuf.join(''))); labelBuf = []; }
    const files = statsOnly ? { 'address.json': { unnormalized_address: 1 } } : transformParcel(a, ps.map((p) => p.rec), req, groups);
    if (files['address.json'].unnormalized_address == null) st.addressless_parcels++;
    for (const { rec } of ps) {
      tally(st.type, rec.improvement_type ?? 'null'); tally(st.action, rec.improvement_action ?? 'null');
      tally(st.by_role, rec.source_http_request.url === req.url ? 'secondary_hcad' : 'primary_issuer');
      if (!rec.permit_issue_date) st.no_issue_date++; if (!rec.permit_number) st.no_permit_number++;
    }
    properties++; nPermits += ps.length; maxPer = Math.max(maxPer, ps.length);
    if (statsOnly) return;
    if (process.env.PERMITS_OUT_ZIP === '1') { // same files, same bytes, flat in one <acct>.zip per property (Elephant CLI 2 input; saves disk)
      writeFileSync(`${out}/${str(a.acct)}.zip`, flatZip(Object.entries(files).map(([f, v]) => [f, Buffer.from(JSON.stringify(v) + '\n')]))); nFiles += Object.keys(files).length; return;
    }
    const d = `${out}/${str(a.acct)}`; mkdirSync(d, { recursive: true }); // v5: flat (Elephant CLI 2 rejects the data/ layout)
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
    // v4: make sure the sample holds a property whose only records are TWDB (a new property) and one v3 property extended by TWDB
    const isTw = (p) => p.how === 'twdb_point_in_parcel';
    const isV4 = (j) => (p) => p.how.startsWith('v4:') && p.jur.includes(j);
    const wanted = new Set();
    for (const want of [(c) => c.ps.every(isTw), (c) => c.ps.some(isTw) && !c.ps.every(isTw),
      ...['HCAD restored', 'sidewalk 2020-2023', 'sold permits', 'H-GAC OSSF'].flatMap((j) => [(c) => c.ps.every(isV4(j)), (c) => c.ps.some(isV4(j)) && !c.ps.every((p) => p.how.startsWith('v4:'))]),
      ...V5_ORDER.flatMap((sv) => [(c) => c.ps.every((p) => p.label.s === sv), (c) => c.ps.some((p) => p.label.s === sv) && c.ps.some((p) => !p.label.s.startsWith('v5:'))]),
      ...['unit/roll', 'edit1/roll', 'road/roll', 'point_zip/point_same', 'point_zip/point_nonum', 'point_nozip/point_same', 'point_nozip/point_nonum', 'point_city/point_same', 'point_city/point_nonum'].map((r) => (c) => c.ps.some((p) => p.label.s === 'v5:relink' && p.label.r === r)),
      ...['City of Houston', 'Harris County (unincorporated)', 'City of Pasadena', 'City of Baytown', 'City of Houston (Web eReport 2014-2025, Internet Archive copy)', 'City of Houston (Planning SF/MF permit layers)', 'City of Houston (sold permits)', 'City of Houston (sidewalk 2020-2023)'].map((j) => (c) => c.ps.some((p) => p.label.j === j))])
      if (!pick.some(want)) { const c = cand.find(want); if (c) { if (pick.length >= sampleN) { const k = pick.findIndex((x) => !wanted.has(x)); if (k >= 0) pick.splice(k, 1); } pick.push(c); wanted.add(c); } } else wanted.add(pick.find(want));
    for (const c of pick) emit(c.a, c.ps);
  }
  for (const [id, ps] of byAcct) if (!seen.has(id)) for (const p of ps) unjoined.push({ jurisdiction: p.jur, id: p.rec.request_identifier, reason: 'account_not_in_real_acct' });
  labelChunks.push(Buffer.from(labelBuf.join(''))); writeFileSync(`${path.dirname(out)}/labels.tsv.gz`, Buffer.concat(labelChunks.map((c) => gzipSync(c)))); // concatenated gzip members
  writeFileSync(`${path.dirname(out)}/unjoined.ndjson.gz`, gzipSync(unjoined.map((r) => JSON.stringify(r)).join('\n') + (unjoined.length ? '\n' : '')));

  // v3: parcels that have a permit only because of a v3 join or a v3 source (none of their rows joined the v2 way)
  const V3_HOW = new Set(['joined_by_tieback', 'joined_by_address_squashed_street', 'joined_by_point_in_parcel']);
  const v4New = [...preV4].filter((id) => live.has(id) && !v3Accts.has(id)).length; // TWDB-only parcels (before the v4 Houston batch)
  const newParcels = { total: 0, by_method: {} };
  for (const [id, ps] of byAcct) if (live.has(id) && v3Accts.has(id) && ps.filter((p) => p.how !== 'twdb_point_in_parcel' && !/^v[45]:/.test(p.how)).every((p) => V3_HOW.has(p.how) || p.v3src)) { newParcels.total++; tally(newParcels.by_method, [...new Set(ps.filter((p) => p.how !== 'twdb_point_in_parcel' && !/^v[45]:/.test(p.how)).map((p) => p.v3src ? 'v3_source' : p.how))].sort().join('+')); }
  const Jv3 = Object.entries(J).filter(([k]) => !k.startsWith('TWDB')).map(([, v]) => v);
  const issuerRows = Jv3.reduce((s, p) => s + p.rows, 0);
  const issuerJoined = Jv3.reduce((s, p) => s + p.joined_by_account + p.joined_by_address + p.joined_by_address_without_unit + p.joined_by_address_without_street_suffix + p.joined_by_address_unique_without_zip, 0);
  console.log(JSON.stringify({
    source: src, v2_source: v2, accounts_in_real_acct: accounts, address_keys: addr.full.size,
    issuer_rows: issuerRows, issuer_joined: issuerJoined, issuer_join_rate_pct: issuerRows ? Number((issuerJoined / issuerRows * 100).toFixed(2)) : null,
    hcad_rows_kept: hcadRows, hcad_not_permits_by_reason: drop,
    permit_rows: issuerJoined + hcadRows, parcels_with_permits: byAcct.size, parcels_written: seen.size,
    properties, permits: nPermits, max_permits_on_a_parcel: maxPer, files: nFiles, unjoined: unjoined.length,
    parcels_with_permits_in_roll: [...byAcct.keys()].filter((k) => live.has(k)).length, v3_new_parcels: newParcels, v4_new_parcels_twdb: v4New, v3_parcels: v3Accts.size, v4_houston_new_parcels: v4HoustonNew, parcels_before_v4_houston: preV4.size,
    v5: v5Sum, by_jurisdiction: J, ...st, seed_group: groups.seed, property_improvement_group: groups.pi,
  }));
}
