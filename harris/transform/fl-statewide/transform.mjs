#!/usr/bin/env node
// Florida statewide cadastral layer rows -> lexicon per-property directories, for any county in
// repair/fl-statewide/counties.mjs (output contract: team kit
// build-county-transform/reference/output-contract.md). One transform for every county: the county
// is read from the rows themselves (CO_NO, the Department of Revenue county number).
//
// Source: repair/fl-statewide/fetch.mjs, which pages the "Florida Statewide Parcels" layer
// (FloridaGIO; county property appraiser polygons joined by the Florida Department of Revenue to
// the real-property tax roll, NAL) and writes one NDJSON row per feature with the exact request URL
// that returned it (`request_url`, an ArcGIS query on an OBJECTID window), recorded when the request
// was made. That request is every entity's source_http_request.
//
// Data groups: Seed (address -> parcel, built by transforms/engine.mjs propertyCore) and County
// (property, address, parcel, lot, tax, sales_history + deed, structure building count, geometry,
// current owner as person/company on an undated sales_history, owner mailing address).
// NAL fields left out (no faithful lexicon home): ALT_KEY, STATE_PAR_, AV_SD, the just/assessed splits
// (JV_HMSTD, AV_HMSTD, JV_NON_HMS, ... working waterfront), NCONST_VAL, DEL_VAL, SPEC_FEAT_, JV_CHNG,
// QUAL_CD / VI_CD / M_PAR_SAL (sale qualification; the roll has no deed type), FIDU_* (fiduciary),
// IMP_QUAL, CONST_CLAS, PA_UC, NBRHD_CD, MKT_AR, TAX_AUTH_C, CENSUS_BK, DISTR_*, PREV_HMSTD,
// ASS_DIF_TR, SPC_CIR_*, PUBLIC_LND, LND_UNTS_C, NO_LND_UNT, DT_LAST_IN, shape area / length.
//
// Identity (request_identifier): the roll PARCEL_ID. A PARCEL_ID on several rows is one parcel
// drawn as several polygons (same roll attributes on every row): one property, the first row
// (OBJECTID order) supplies the attributes and every row's polygon is kept as its own geometry
// citing that row's request. A roll row with a blank PARCEL_ID gets `OID<OBJECTID>`.
// Protected records (redaction audit of 2026-11-14, repair/scoping/redaction-audit-2026-11-14.json):
//   Rule ROLL_RECORD_WITHHELD: a row with CO_NO=0 is a polygon whose roll record the layer does not
//     serve (only the appraiser's PARCELNO and a shape). This is how the layer withholds a
//     protected record (it also covers polygons that simply did not join). Such a row is never
//     written: no parcel, property, owner or address. Counted in every run summary
//     (roll_record_withheld). A parcel number withheld this way gets no owner from any other source
//     either: a NAL-file row for it (St. Johns) keeps its parcel and property facts but no person,
//     company, mailing address, owner link or situs address, and no sample owner is carried for it.
//   Rule OWNER_MASK: a roll-joined row whose owner name, owner address or situs address is a
//     confidentiality mask (isMask: the word CONFIDENTIAL, PROTECTED, REDACTED or WITHHELD outside
//     an ordinary organisation name) gets no person, company, mailing address or owner link; a
//     masked situs is not written as an address. Parcel and property facts are kept. Counted
//     (owner_masks). The same test stops a masked owner or address from an older sample being carried.
// NAL county (counties.mjs `nal`; St. Johns): rows with `source: "nal"` are roll parcels the layer
// has no row for (condominium units without their own polygon), appended by fetch.mjs pack from the
// Department of Revenue NAL file with the same field names. Their request_url is the GET of that
// file, they have no geometry, and they go through the same code as every other row.
//
// Keep sample detail: when repair/<slug>/source/sample-detail/records.ndjson.gz exists (written by
// repair/fl-statewide/sample-detail.mjs from the county's earlier Atlas publication), the records it
// holds for a parcel are attached to the statewide property with the same parcel id, each exactly
// as published, with its own source_http_request and request_identifier (mergeDetail). Which side
// wins where both have a value:
//   - parcel, property, address, lot, tax, owner, geometry: the statewide roll (2026 roll, every
//     parcel, one consistent source); the sample's versions are not carried;
//   - structure: the sample's record replaces the roll's building-count record when it holds any
//     value (appraiser-site detail beats a bare count; a record has one source request, so the two
//     are not blended); a sample structure with every field null is not carried and the roll's stays;
//   - sales and deeds: every sample sale the roll does not hold is carried with its deeds, files and
//     buyers. The same sale (same year and month with equal prices or a price missing on one side,
//     or the same deed book and page) is kept once, as the roll's record; the sample's deed (deed
//     type, document file) is linked to it, and the roll's own deed is dropped when the sample deed
//     carries a book or instrument number;
//   - tax: sample rows for years the roll does not cover are carried;
//   - owners: a sample person or company is carried unless it is the roll's owner again (same
//     name); its mailing address is carried unless it is the roll's mailing address again;
//   - layout, file, utility, property_improvement: only the sample has them; all carried.
//
// Usage: node transform.mjs <rows.ndjson.gz> <out-dir> [--sample N] [--pins a,b,c]
import { createReadStream, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import path from 'node:path';
import { createGunzip } from 'node:zlib';
import { createInterface } from 'node:readline';
import { link, propertyCore } from '../engine.mjs';
import { byCoNo } from './counties.mjs';

const MANIFEST_URL = 'https://lexicon.elephant.xyz/api/manifest';

// The captured request: ArcGIS query URL -> lexicon form (url has no query string).
export function sourceRequest(requestUrl, method = 'GET') {
  const u = new URL(requestUrl);
  const mv = {};
  for (const [k, v] of u.searchParams) (mv[k] ??= []).push(v);
  return { method, url: `${u.origin}${u.pathname}`, multiValueQueryString: mv };
}

const str = (v) => (v == null ? null : String(v).replace(/\s+/g, ' ').trim() || null);
const num = (v) => (v == null || v === '' || (typeof v === 'string' && !v.trim()) || !Number.isFinite(Number(v)) ? null : Number(v));
const pos = (v) => (num(v) != null && num(v) > 0 ? num(v) : null);
const titleCase = (s) => s.toLowerCase().replace(/(^|[ \-',.])([a-z])/g, (_, p, c) => p + c.toUpperCase());
const nulls = (keys) => Object.fromEntries(keys.map((k) => [k, null]));

// Florida DOR land use code (NAL DOR_UC, three digits, 000-099) -> lexicon values. Same table as
// transforms/seminole-fl, with the vacant commercial / industrial / institutional codes added.
const TYPE = {
  '00': 'VacantLand', '01': 'SingleFamily', '02': 'ManufacturedHousing', '03': 'MultiFamilyMoreThan10',
  '04': 'Condominium', '05': 'Cooperative', '06': 'Retirement', '07': 'MiscellaneousResidential',
  '08': 'MultiFamilyLessThan10', '09': 'ResidentialCommonElementsAreas',
  '10': 'VacantLand', '40': 'VacantLand', '70': 'VacantLand',
}; // every other code is a plain land parcel
const VACANT = new Set(['00', '10', '40', '70']);
const USAGE = {
  '00': 'Residential', '01': 'Residential', '02': 'Residential', '03': 'Residential', '04': 'Residential',
  '05': 'Residential', '06': 'Retirement', '07': 'Residential', '08': 'Residential', '09': 'ResidentialCommonElementsAreas',
  '10': 'Commercial', '11': 'RetailStore', '12': 'Commercial', '13': 'DepartmentStore', '14': 'Supermarket',
  '15': 'ShoppingCenterRegional', '16': 'ShoppingCenterCommunity', '17': 'OfficeBuilding', '18': 'OfficeBuilding',
  '19': 'OfficeBuilding', '20': 'TransportationTerminal', '21': 'Restaurant', '22': 'Restaurant',
  '23': 'FinancialInstitution', '24': 'OfficeBuilding', '25': 'Commercial', '26': 'ServiceStation', '27': 'AutoSalesRepair',
  '28': 'MobileHomePark', '29': 'WholesaleOutlet', '30': 'Commercial', '31': 'Theater', '32': 'Theater',
  '33': 'Entertainment', '34': 'Entertainment', '35': 'Entertainment', '36': 'Recreational', '37': 'RaceTrack', '38': 'GolfCourse',
  '39': 'Hotel', '40': 'Industrial', '41': 'LightManufacturing', '42': 'HeavyManufacturing', '43': 'LumberYard', '44': 'PackingPlant',
  '45': 'Cannery', '47': 'MineralProcessing', '48': 'Warehouse', '49': 'OpenStorage',
  '50': 'Agricultural', '51': 'DrylandCropland', '52': 'CroplandClass2', '53': 'CroplandClass3', '54': 'TimberLand', '55': 'TimberLand',
  '56': 'TimberLand', '57': 'TimberLand', '58': 'TimberLand', '59': 'TimberLand',
  '60': 'GrazingLand', '61': 'GrazingLand', '62': 'GrazingLand', '63': 'GrazingLand', '64': 'GrazingLand',
  '65': 'GrazingLand', '66': 'OrchardGroves', '67': 'Poultry', '68': 'LivestockFacility', '69': 'Ornamentals',
  '71': 'Church', '72': 'PrivateSchool', '73': 'PrivateHospital', '74': 'HomesForAged', '75': 'NonProfitCharity',
  '76': 'MortuaryCemetery', '77': 'ClubsLodges', '78': 'SanitariumConvalescentHome', '79': 'CulturalOrganization',
  '80': 'GovernmentProperty', '81': 'Military', '82': 'ForestParkRecreation', '83': 'PublicSchool',
  '84': 'PublicSchool', '85': 'PublicHospital', '86': 'GovernmentProperty', '87': 'GovernmentProperty',
  '88': 'GovernmentProperty', '89': 'GovernmentProperty', '91': 'Utility', '92': 'MineralProcessing',
  '95': 'RiversLakes', '96': 'SewageDisposal', '97': 'Recreational',
  // 46 other food processing, 70 vacant institutional, 90 leasehold interests, 93 subsurface rights,
  // 94 right-of-way, 98 centrally assessed, 99 non-agricultural acreage: no faithful value, null
};
const ESTATE = { '04': 'Condominium', '05': 'Cooperative', '93': 'SubsurfaceRights', '94': 'RightOfWay' };
export const dorCode = (v) => { const s = str(v); return s && /^\d{1,3}$/.test(s) && Number(s) < 100 ? String(Number(s)).padStart(2, '0') : null; };

const STRUCTURE_NULLS = ['architectural_style_type', 'attachment_type', 'exterior_wall_material_primary',
  'exterior_wall_material_secondary', 'exterior_wall_condition', 'exterior_wall_insulation_type',
  'flooring_material_primary', 'flooring_material_secondary', 'subfloor_material', 'flooring_condition',
  'interior_wall_structure_material', 'interior_wall_surface_material_primary', 'interior_wall_surface_material_secondary',
  'interior_wall_finish_primary', 'interior_wall_finish_secondary', 'interior_wall_condition', 'roof_covering_material',
  'roof_underlayment_type', 'roof_structure_material', 'roof_design_type', 'roof_condition', 'roof_age_years',
  'gutters_material', 'gutters_condition', 'roof_material_type', 'foundation_type', 'foundation_material',
  'foundation_waterproofing', 'foundation_condition', 'ceiling_structure_material', 'ceiling_surface_material',
  'ceiling_insulation_type', 'ceiling_height_average', 'ceiling_condition', 'exterior_door_material',
  'interior_door_material', 'window_frame_material', 'window_glazing_type', 'window_operation_type',
  'window_screen_material', 'primary_framing_material', 'secondary_framing_material', 'structural_damage_indicators'];
const LOT_NULLS = ['lot_length_feet', 'lot_width_feet', 'landscaping_features', 'view', 'fencing_type', 'fence_height',
  'fence_length', 'driveway_material', 'driveway_condition', 'lot_condition_issues'];

// --- protected records -----------------------------------------------------------------------
export const RULES = { ROLL_RECORD_WITHHELD: 'roll-record-withheld', OWNER_MASK: 'owner-mask' };
const MASK_WORD = /\b(CONFIDENTIAL|PROTECTED|REDACTED|WITHHELD)\b/i;
// Ordinary names that contain the word: an organisation (PROTECTED HOLDINGS LLC, C/O CONFIDENTIAL
// ACCOUNTING) or a Delaware "protected series" company whose name is cut at "... A PROTECTED".
// Measured on the 33 fetched counties 2026-11-14: 12 rows allowed by this list, 13 rows masked
// (Manatee 11 owner names, Orange 1 owner address, Brevard 1 situs).
const MASK_ALLOW = /\b(L ?L ?C|INC|CORP|CORPORATION|CO|COMPANY|LTD|L ?P|LLP|TRUST|HOLDINGS?|PROPERT(Y|IES|IE)|STORAGE|HARBOR|ACCOUNTING|ASSOC|ASSOCIATES?|ASSOCIATION|ASSN|SERVICES?|GROUP|PARTNERS|SERIES|BANK|CHURCH|FUND|FOUNDATION)\b|\bA PROTECTED$/i;
export const isMask = (v) => { const t = str(v); return !!t && MASK_WORD.test(t) && !MASK_ALLOW.test(t); };
export const hasMaskWord = (v) => { const t = str(v); return !!t && MASK_WORD.test(t); };
/** Which of a roll row's owner name / owner address / situs address is a mask (null when none). */
export function maskedFields(a) {
  const f = [];
  if (isMask(a.OWN_NAME)) f.push('owner_name');
  if ([a.OWN_ADDR1, a.OWN_ADDR2, a.OWN_CITY].some(isMask)) f.push('owner_address');
  if ([a.PHY_ADDR1, a.PHY_ADDR2].some(isMask)) f.push('situs_address');
  return f.length ? f : null;
}

// --- owner ---------------------------------------------------------------------------------
// NAL OWN_NAME is 33 characters, upper case, as each county appraiser writes it. Organisation words
// -> company (name kept as written). Otherwise a person is taken from the first owner only (text
// before the first '&' / ' AND ' / ';' / '+'), in the county's own order: "LAST,FIRST [MIDDLE]"
// when the name has a comma, else "LAST FIRST [MIDDLE...]" or "FIRST [MIDDLE...] LAST" according
// to `style.order`, which main() measures per county from common given names (nameStyle). In a
// county that writes people with a comma (style.comma), a name without one is not read as a person
// (there it is an organisation whose telling word was cut off, e.g. "ST GEORGE GREEK ORTHODOX").
// A trailing LE (life estate) marker is dropped. A name that
// fills the 33-character field may be cut, so its last word is dropped when the first owner runs
// to the end of the field. Anything with digits or symbols, or a single word, is not mapped.
const ORG = /(^\d)|(^THE\b)|\b(L ?L ?C|L ?L ?L ?P|INC|INCORPORATED|CORP|CORPORATION|CO|COMPANY|L ?P|LLP|LTD|LIMITED|TRUST|TRUSTEES?|TR|TRS|TRE|TTEE|TTEES|BANK|BANCORP|ASSN|ASSOC|ASSOCIATES?|ASSOCIATION|REALTY|HOLDINGS?|PROPERTIES|PROPERTY|PROP|PROPS|DEVELOPMENT|DEV|DEVELOPERS?|MANAGEMENT|MGMT|GROUP|ENTERPRISES?|PARTNERS|PARTNERSHIP|PTNRSHP|CHURCH|TEMPLE|SYNAGOGUE|CONGREGATION|SOCIETY|FOUNDATION|AUTHORITY|DISTRICT|DIST|TOWN|VILLAGE|CITY|COUNTY|CNTY|STATE|SCHOOL|UNIVERSITY|COLLEGE|HOSPITAL|CLUB|FUND|INSTITUTE|CENTER|CENTRE|RAILROAD|RAILWAY|DEPT|DEPARTMENT|ELECTRIC|GAS|WATER|TELEPHONE|CONDO|CONDOMINIUM|HOMEOWNERS|HOA|POA|ESTATE|ESTATES|EST|SERVICES?|SYSTEMS?|NATIONAL|AMERICA|AMERICAN|UNITED|USA|INTERNATIONAL|INTL|MAINTENANCE|CIVIC|COMMUNITY|HOMES|BUILDERS|CONSTRUCTION|INVESTMENTS?|INVESTORS?|CAPITAL|VENTURES?|FUNDING|MINISTRIES|MINISTRY|HEIRS|RENTALS?|LEASING|DST|UNKNOWN|FLORIDA|FL|TIITF|BOARD|BD|COMMISSION|COMMISSIONERS|PLLC|PC|PA|FAMILY|LIVING|REVOCABLE|REV|IRREVOCABLE|IRREV|BAPTIST|METHODIST|CATHOLIC|LUTHERAN|PRESBYTERIAN|EPISCOPAL|ARCHDIOCESE|DIOCESE|CEMETERY|PARK|OWNERS|REAL|LAND|LANDS|RANCH|FARMS?|GROVES?|NURSERY|AUTO|MOTORS|STORAGE|APARTMENTS?|APTS|HUD|SECRETARY|FEDERAL|MORTGAGE|FINANCIAL|FINANCE|CREDIT|UNION|LOAN|SAVINGS|INSURANCE|N ?A|FSB|PLAZA|MALL|SHOPPES?|CENTERS?|RESORT|HOTEL|MOTEL|INN|MARINA|YACHT|GOLF|COUNTRY|VILLAS?|TOWNHOMES?|ASSO|ASSC|SUBDIVISION|UTILITIES|UTILITY|COOPERATIVE|CO-?OP|TRANSPORTATION|HIGHWAY|AIRPORT|PORT|HOUSING|REDEVELOPMENT|AGENCY|GOVERNMENT|GOVT|US|U S A?|STATES|ARMY|NAVY|VETERANS|LODGE|POST|LEGION|ELKS|MOOSE|VFW|FRATERNAL|ORDER|SOLUTIONS|ENERGY|POWER|LIGHT|COMMUNICATIONS|TELECOM|WIRELESS|TOWERS?|PIPELINE|MINING|MATERIALS|INDUSTRIES|INDUSTRIAL|MANUFACTURING|MFG|PRODUCTS|SUPPLY|DISTRIBUTORS?|WHOLESALE|RETAIL|STORES?|MARKETS?|RESTAURANTS?|FOODS?|MEDICAL|HEALTH|HEALTHCARE|CLINIC|DENTAL|PHARMACY|LABORATORIES|LABS|ACADEMY|LEARNING|DAYCARE|CHILDCARE|STUDIOS?|GALLERY|MUSEUM|LIBRARY|THEATRE|THEATER|CINEMA|BROADCASTING|MEDIA|PUBLISHING|PRESS|AIRLINES|AVIATION|MARINE|SHIPPING|LOGISTICS|TRUCKING|FREIGHT|TOWING|PARKING|GARAGE|CAR WASH|LAUNDRY|CLEANERS|SALON|SPA|FITNESS|GYM|ORTHODOX|CHRISTIAN|ASSEMBLY|CHAPEL|FELLOWSHIP|MISSION|TABERNACLE|PENTECOSTAL|ADVENTIST|MOSQUE|ISLAMIC|JEWISH|HEBREW|GOD|CHRIST|PUBLIC)\b/;
const NAME_TOKEN = /^[A-Z]+(['\-][A-Z]+)*$/;
const SUFFIX = { JR: 'Jr.', SR: 'Sr.', II: 'II', III: 'III', IV: 'IV' };
const PARTICLES = ['DE LA', 'DE LOS', 'DE LAS', 'DEL', 'DE', 'VAN DER', 'VAN DEN', 'VAN', 'VON', 'MC', 'ST', 'MAC', 'LA', 'LE', 'DI', 'DA', 'DOS', 'SAN'];
const NOISE = /\b(ET ?AL|ET ?UX|ET ?VIR|H ?\/ ?W|H ?& ?W|W ?\/ ?H|JT ?RS|JTWROS|JTRS|T ?\/ ?E|TBE|TIC|L ?\/ ?E|H ?\/ ?E|LIFE EST(ATE)?)\b\.?|\(.*?\)/g;
const GIVEN = new Set('JAMES JOHN ROBERT MICHAEL WILLIAM DAVID RICHARD JOSEPH CHARLES MARY PATRICIA JENNIFER LINDA ELIZABETH BARBARA SUSAN JESSICA SARAH KAREN DANIEL MATTHEW ANTHONY MARK DONALD STEVEN ANDREW KENNETH NANCY LISA BETTY MARGARET SANDRA DOROTHY CAROL RUTH SHARON MICHELLE LAURA DEBORAH JOSE JUAN CARLOS LUIS MARIA ANA CHRISTOPHER BRIAN KEVIN TIMOTHY RONALD EDWARD JEFFREY GARY STEPHEN LARRY SCOTT ERIC FRANK RAYMOND GREGORY DENNIS PETER DEBRA DONNA CYNTHIA KATHLEEN AMY ANGELA HELEN BRENDA PAMELA NICOLE CHRISTINE CATHERINE VIRGINIA JANET DIANE JULIE JOYCE'.split(' '));

// First-owner words of a name written without a comma, or null (organisation, comma form, noise).
function plainTokens(raw) {
  const up = str(raw)?.toUpperCase();
  if (!up || up.includes(',') || ORG.test(up)) return null;
  const toks = up.split(/\s*[&;+]\s*|\s+AND\s+/)[0].replace(NOISE, ' ').replace(/[.]/g, ' ').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  return toks.length >= 2 && toks.every((t) => NAME_TOKEN.test(t)) ? toks : null;
}
/** Tally for nameStyle: comma or plain names, and is the common given name first or second? */
export function styleEvidence(raw, ev) {
  const up = str(raw)?.toUpperCase();
  if (!up || ORG.test(up)) return;
  if (/^[A-Z][A-Z '\-]*,\s*[A-Z]/.test(up)) { ev.comma++; return; }
  const t = plainTokens(raw);
  if (!t) return;
  ev.plain++;
  if (GIVEN.has(t[0])) ev.given_first++;
  if (GIVEN.has(t[1])) ev.given_second++;
}
export const nameStyle = (ev) => ({ comma: ev.comma > ev.plain, order: ev.given_first > ev.given_second * 2 ? 'FIRST LAST' : 'LAST FIRST' });

export function owner(raw, style = { comma: false, order: 'LAST FIRST' }) {
  const { order } = style;
  const name = str(raw);
  if (!name) return null;
  const up = name.toUpperCase();
  if (/^(UNKNOWN|UNKNOWN OWNER|OWNER UNKNOWN|NONE|N\/A|NA)$/.test(up) || isMask(up)) return null; // a placeholder or a confidentiality mask, not a name
  if (ORG.test(up)) return { kind: 'company', name };
  const parts = up.split(/\s*[&;+]\s*|\s+AND\s+/);
  let first = parts[0].replace(NOISE, ' ').replace(/[.]/g, ' ').replace(/\s+/g, ' ').trim();
  const cut = String(raw).length >= 33 && parts.length === 1; // the field is full and the first owner runs to its end
  let last = null, rest;
  if (first.includes(',')) {
    const [l, ...r] = first.split(',');
    if (r.length !== 1) return null;
    last = l.trim(); rest = r[0].trim().split(' ').filter(Boolean);
    if (cut && rest.length > 1) rest.pop(); else if (cut) return null;
    if (rest.length > 1 && rest.at(-1) === 'LE') rest.pop();
  } else {
    if (style.comma) return null;
    let toks = first.split(' ').filter(Boolean);
    if (cut) toks.pop();
    if (toks.length > 2 && toks.at(-1) === 'LE') toks.pop();
    if (toks.length < 2) return null;
    if (order === 'FIRST LAST') {
      let suffix = null;
      if (SUFFIX[toks.at(-1)]) suffix = toks.pop();
      if (toks.length < 2) return null;
      // last name: the final word, with a particle before it kept (DE LA CRUZ, VAN DYKE)
      let n = 1;
      for (const p of PARTICLES) { const pt = p.split(' '); if (toks.length > pt.length + 1 && pt.every((x, i) => toks[toks.length - 1 - pt.length + i] === x)) { n = pt.length + 1; break; } }
      last = toks.slice(-n).join(' '); rest = toks.slice(0, -n);
      if (suffix) rest.push(suffix);
    } else {
      for (const p of PARTICLES) {
        const pt = p.split(' ');
        if (toks.length > pt.length + 1 && pt.every((x, i) => toks[i] === x)) { last = toks.slice(0, pt.length + 1).join(' '); toks = toks.slice(pt.length + 1); break; }
      }
      if (!last) { last = toks[0]; toks = toks.slice(1); }
      rest = toks;
    }
  }
  let suffix = null;
  rest = rest.filter((t) => (SUFFIX[t] && !suffix ? ((suffix = SUFFIX[t]), false) : true));
  if (!last || !last.split(' ').every((x) => NAME_TOKEN.test(x))) return null;
  if (!rest.length || rest.length > 4 || !rest.every((x) => NAME_TOKEN.test(x)) || rest[0].length < 2) return null;
  return { kind: 'person', last_name: titleCase(last), first_name: titleCase(rest[0]), middle_name: rest.length > 1 ? titleCase(rest.slice(1).join(' ')) : null, suffix_name: suffix };
}

// Parcel outlines (2026-11-21). Rule OUTLINE, applied to every ring of every county:
//  1. a point equal to the point before it is dropped. The layer is asked for 6 decimals
//     (fetch.mjs geometryPrecision=6, about 0.11 m); where the appraiser's ring is densified more
//     finely than that (stroked curves, vertices centimetres apart) the server's rounding returns
//     runs of the same coordinate. The repeats come with the response (this transform does not
//     round), they draw nothing, and one Hernando ring was 139,000 points for it. First = last is
//     kept (only a repeat of the point before is dropped); a ring that would be left with fewer
//     than 4 points is written as received.
//  2. a ring whose points still serialize above OUTLINE.budget_bytes (1.5 MB; a record is one
//     block, and Filebase refuses an archive holding a block above 2 MiB = 2,097,152 bytes) is
//     simplified with Douglas-Peucker at the first tolerance of OUTLINE.tolerances_m that fits, and
//     the conversion record names the parcel, the point counts, the tolerance and the largest
//     distance from a removed point to the line kept. A ring under the budget is never simplified.
//     A tolerance is never accepted when its result crosses itself more often than the ring did
//     before (a Citrus lake outline did at 1 m): the next tolerances are tried, and when none fits
//     the budget that way, the smallest result without added crossings that stays under
//     OUTLINE.hard_cap_bytes (2,000,000) is written and the entry says hard_cap_used.
//     Nothing fitting (fewer than 4 points or a ring turned over never counts) stops the run.
export const OUTLINE = { rule: 'outline-dedupe-then-budget', budget_bytes: 1_500_000, hard_cap_bytes: 2_000_000, tolerances_m: [0.5, 1, 1.5, 2, 3, 5, 7.5, 10, 15, 20, 30, 50, 75, 100] };
const signedArea = (pts) => pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + (q.longitude - p.longitude) * (q.latitude + p.latitude); }, 0);
const outlineBytes = (pts) => JSON.stringify(pts).length;

export function dedupeRing(ring) {
  const out = [ring[0]];
  for (let i = 1; i < ring.length; i++) { const p = ring[i], q = out[out.length - 1]; if (p.latitude !== q.latitude || p.longitude !== q.longitude) out.push(p); }
  return out.length === ring.length || out.length < 4 ? ring : out;
}

// Douglas-Peucker on one ring, distances in metres on a local flat projection (sphere of radius
// 6,371,008.8 m, longitude scaled by the cosine of the ring's first latitude). A closed ring is
// split at the point farthest from its first point, so first, farthest and last are always kept.
// -> { ring, max_displacement_m }: the points kept (same objects, same order) and the largest
// distance from a removed point to the segment that replaced it.
export function simplifyRing(ring, toleranceM) {
  const n = ring.length; const M = (Math.PI / 180) * 6371008.8; const kx = M * Math.cos((ring[0].latitude * Math.PI) / 180);
  const x = new Float64Array(n), y = new Float64Array(n);
  for (let i = 0; i < n; i++) { x[i] = (ring[i].longitude - ring[0].longitude) * kx; y[i] = (ring[i].latitude - ring[0].latitude) * M; }
  const dist = (i, a, b) => { // point i to segment a-b
    const dx = x[b] - x[a], dy = y[b] - y[a], l2 = dx * dx + dy * dy;
    let t = l2 ? ((x[i] - x[a]) * dx + (y[i] - y[a]) * dy) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
    return Math.hypot(x[i] - x[a] - t * dx, y[i] - y[a] - t * dy);
  };
  const farthest = (a, b) => { let m = -1, d = -1; for (let i = a + 1; i < b; i++) { const v = dist(i, a, b); if (v > d) { d = v; m = i; } } return [m, d]; };
  const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1;
  const stack = [];
  if (n > 2 && x[n - 1] === 0 && y[n - 1] === 0) { let k = 1, d = -1; for (let i = 1; i < n - 1; i++) { const v = Math.hypot(x[i], y[i]); if (v > d) { d = v; k = i; } } keep[k] = 1; stack.push([0, k], [k, n - 1]); } else stack.push([0, n - 1]);
  while (stack.length) {
    const [a, b] = stack.pop(); if (b - a < 2) continue;
    const [m, d] = farthest(a, b);
    if (d > toleranceM) { keep[m] = 1; stack.push([a, m], [m, b]); }
  }
  const out = []; let worst = 0;
  for (let i = 0, a = 0; i < n; i++) { if (!keep[i]) continue; out.push(ring[i]); if (i - a > 1) { const [, d] = farthest(a, i); if (d > worst) worst = d; } a = i; }
  return { ring: out, max_displacement_m: Math.round(worst * 1000) / 1000 };
}

// Proper crossings between non-adjacent segments of a ring (segments bucketed on a grid, exact
// orientation test). Touching and overlapping segments are not counted.
export function ringCrossings(r) {
  const n = r.length - 1; let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of r) { if (p.longitude < minX) minX = p.longitude; if (p.longitude > maxX) maxX = p.longitude; if (p.latitude < minY) minY = p.latitude; if (p.latitude > maxY) maxY = p.latitude; }
  const G = Math.max(1, Math.ceil(Math.sqrt(n))); const cw = (maxX - minX) / G || 1, ch = (maxY - minY) / G || 1; const grid = new Map();
  const o = (a, b, c) => Math.sign((b.longitude - a.longitude) * (c.latitude - a.latitude) - (b.latitude - a.latitude) * (c.longitude - a.longitude));
  let count = 0; const seen = new Set();
  for (let i = 0; i < n; i++) {
    const a = r[i], b = r[i + 1];
    const x0 = Math.floor((Math.min(a.longitude, b.longitude) - minX) / cw), x1 = Math.floor((Math.max(a.longitude, b.longitude) - minX) / cw), y0 = Math.floor((Math.min(a.latitude, b.latitude) - minY) / ch), y1 = Math.floor((Math.max(a.latitude, b.latitude) - minY) / ch);
    for (let gx = x0; gx <= x1; gx++) for (let gy = y0; gy <= y1; gy++) {
      const key = gx * (G + 2) + gy; let cell = grid.get(key); if (!cell) grid.set(key, (cell = []));
      for (const k of cell) {
        if (k === i - 1 || (i === n - 1 && k === 0)) continue; const pk = k * n + i; if (seen.has(pk)) continue;
        const c = r[k], d = r[k + 1];
        if (o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0) { seen.add(pk); count++; }
      }
      cell.push(i);
    }
  }
  return count;
}

// One ring as received -> { polygon, repeats (points dropped as repeats), simplified (null, or what was done) }.
export function outline(ring, budget = OUTLINE.budget_bytes, tolerances = OUTLINE.tolerances_m, hardCap = Math.max(budget, OUTLINE.hard_cap_bytes)) {
  const polygon = dedupeRing(ring); const repeats = ring.length - polygon.length;
  // a point is at most ~48 bytes at 6 decimals; only a long ring is measured
  if (polygon.length <= 10_000 && budget >= 1_500_000) return { polygon, repeats, simplified: null };
  const bytes = outlineBytes(polygon);
  if (bytes <= budget) return { polygon, repeats, simplified: null };
  const crossings_before = ringCrossings(polygon);
  const done = (s, after, tolerance_m, crossings_after, cap) => ({ polygon: s.ring, repeats, simplified: { points_received: ring.length, points_before: polygon.length, points_after: s.ring.length, bytes_before: bytes, bytes_after: after, tolerance_m, max_displacement_m: s.max_displacement_m, crossings_before, crossings_after, ...(cap ? { hard_cap_used: true } : {}) } });
  let fallback = null; // the smallest result under the hard cap that adds no crossing
  for (const tolerance_m of tolerances) {
    const s = simplifyRing(polygon, tolerance_m); const after = outlineBytes(s.ring);
    if (after > hardCap || s.ring.length < 4 || !(signedArea(s.ring) > 0)) continue;
    const crossings_after = ringCrossings(s.ring);
    if (crossings_after > crossings_before) continue;
    if (after <= budget) return done(s, after, tolerance_m, crossings_after, false);
    fallback = [s, after, tolerance_m, crossings_after, true];
  }
  if (fallback) return done(...fallback);
  throw new Error(`outline of ${polygon.length} points (${bytes} bytes) cannot be brought under ${budget} bytes (or ${hardCap}) as a valid ring without added self-crossings at any tolerance up to ${tolerances.at(-1)} m`);
}

// Esri polygon rings (outSR 4326) -> one lexicon polygon per outer ring (clockwise in Esri), each
// through outline() above. Holes (counter-clockwise) have no lexicon home and are left out.
function outerRings(geom) {
  const rings = geom?.rings ?? [];
  const signed = (r) => r.reduce((s, [x1, y1], i) => { const [x2, y2] = r[(i + 1) % r.length]; return s + (x2 - x1) * (y2 + y1); }, 0);
  return rings.filter((r) => r.length >= 4 && signed(r) > 0).map((r) => outline(r.map(([lon, lat]) => ({ latitude: lat, longitude: lon }))));
}

const zip5 = (v) => { const n = num(v); return n != null && Number.isInteger(n) && n > 0 && n <= 99999 ? String(n).padStart(5, '0') : null; };
const CITY = /^[A-Z\s\-']+$/;

/** rows: every source row of one parcel (first row supplies attributes). id: request_identifier. */
export function transformRows(rows, id, groups, county, style, detail = null, detailStats = {}, protect = {}) {
  const row = rows[0];
  const a = row.attributes;
  const base = { source_http_request: sourceRequest(row.request_url, row.request_method ?? 'GET'), request_identifier: id };
  const files = {}; const cty = {}; const seed = {};
  const rel = (name, from, to) => { files[name] = { from: link(from), to: link(to) }; return link(name); };
  const stats = { owner: 'none', situs: 'none', unmapped_usage: null, bad_dor: null, sales: 0, sale_without_month: 0, deeds: 0 };
  const year = num(a.ASMNT_YR);
  const maxYear = (year ?? new Date().getUTCFullYear()) + 1;
  const yr = (v) => { const n = num(v); return n != null && Number.isInteger(n) && n >= 1700 && n <= maxYear ? n : null; };

  // property, parcel, address, Seed (engine)
  const code = dorCode(a.DOR_UC);
  if (!code) stats.bad_dor = str(a.DOR_UC) ?? '(blank)';
  const usage = code ? USAGE[code] ?? null : null;
  if (code && !usage) stats.unmapped_usage = code;
  const built = yr(a.ACT_YR_BLT), eff = yr(a.EFF_YR_BLT);
  const living = pos(a.TOT_LVG_AR), units = pos(a.NO_RES_UNT), bldgs = pos(a.NO_BULDNG);
  // protected records: OWNER_MASK on this row, or ROLL_RECORD_WITHHELD for this parcel number (protect.withheld)
  const masked = maskedFields(a);
  const noOwner = !!masked || !!protect.withheld;
  stats.masked = masked; stats.withheld = !!protect.withheld;
  const street = masked?.includes('situs_address') || protect.withheld ? null : [str(a.PHY_ADDR1), str(a.PHY_ADDR2)].filter(Boolean).join(' ') || null;
  const city = str(a.PHY_CITY)?.toUpperCase() ?? null, zip = zip5(a.PHY_ZIPCD);
  if (street) stats.situs = /^\d/.test(street) ? 'numbered' : 'street-only';
  propertyCore({
    files, seed, county: cty, base, parcelId: str(a.PARCEL_ID) ?? str(a.PARCELNO) ?? id,
    property: {
      property_type: (code && TYPE[code]) ?? 'LandParcel',
      property_usage_type: usage,
      property_legal_description_text: str(a.S_LEGAL),
      ...(code && VACANT.has(code) ? { build_status: 'VacantLand' } : bldgs != null || built != null ? { build_status: 'Improved' } : {}),
      ...(code && ESTATE[code] ? { ownership_estate_type: ESTATE[code] } : {}),
      ...(built != null ? { property_structure_built_year: built } : {}),
      ...(eff != null ? { property_effective_built_year: eff } : {}),
      ...(living != null && living >= 10 ? { livable_floor_area: String(living) } : {}),
      ...(units != null && Number.isInteger(units) ? { number_of_units: units } : {}),
    },
    // Address-less parcel: unnormalized_address stays null (the engine still writes the address so
    // the Seed carries this record's own request).
    address: {
      unnormalized_address: street ? [street, city, ['FL', zip].filter(Boolean).join(' ')].filter(Boolean).join(', ') : null,
      county_name: county.name,
      ...(city && CITY.test(city) ? { city_name: city } : {}),
      state_code: 'FL',
      ...(zip ? { postal_code: zip } : {}),
      country_code: 'US',
      ...(str(a.TWN) ? { township: str(a.TWN) } : {}),
      ...(str(a.RNG) ? { range: str(a.RNG) } : {}),
      ...(str(a.SEC) ? { section: str(a.SEC) } : {}),
    },
  });

  // lot: NAL land square footage (acres = square feet / 43,560)
  const sqft = pos(a.LND_SQFOOT);
  if (sqft != null && Math.round(sqft) >= 1) {
    const acres = Math.round((sqft / 43560) * 1e4) / 1e4;
    files['lot.json'] = {
      ...base, ...nulls(LOT_NULLS),
      lot_area_sqft: Math.round(sqft), lot_size_acre: acres,
      lot_type: acres > 0.25 ? 'GreaterThanOneQuarterAcre' : 'LessThanOrEqualToOneQuarterAcre',
    };
    cty.property_has_lot = rel('relationship_property_lot.json', 'property.json', 'lot.json');
  }

  // tax: the roll's assessment year. JV just (market) value, AV_NSD / TV_NSD assessed and taxable
  // value for the county (non-school) levies, TV_SD taxable value for the school levy, LND_VAL
  // land value, AV_CLASS_U assessed value of classified-use (agricultural) land.
  const jv = num(a.JV);
  if (year != null && Number.isInteger(year) && jv != null) {
    const av = num(a.AV_NSD), tv = num(a.TV_NSD), tvs = num(a.TV_SD), ag = pos(a.AV_CLASS_U);
    files['tax_1.json'] = {
      ...base, tax_year: year,
      property_market_value_amount: jv,
      ...(av != null ? { property_assessed_value_amount: av } : {}),
      ...(tv != null ? { property_taxable_value_amount: tv } : {}),
      ...(tvs != null ? { school_taxable_value_amount: tvs } : {}),
      ...(ag != null ? { agricultural_valuation_amount: ag } : {}),
      property_land_amount: num(a.LND_VAL), property_building_amount: null,
      monthly_tax_amount: null, period_start_date: null, period_end_date: null,
    };
    cty.property_has_tax = [rel('relationship_property_tax_1.json', 'property.json', 'tax_1.json')];
  }

  // sales: the roll's two most recent sales (year and month; the roll has no day, written as 01
  // as in transforms/duval-fl), price, and the official-records book / page / clerk instrument.
  const sales = []; const deedLinks = [];
  for (const k of [1, 2]) {
    const sy = yr(a[`SALE_YR${k}`]); const mo = str(a[`SALE_MO${k}`]);
    if (sy == null) continue;
    if (!mo || !/^(0?[1-9]|1[0-2])$/.test(mo)) { stats.sale_without_month++; continue; }
    const n = sales.length + 1;
    const price = pos(a[`SALE_PRC${k}`]);
    files[`sales_history_${n}.json`] = { ...base, ownership_transfer_date: `${sy}-${mo.padStart(2, '0')}-01`, ...(price != null ? { purchase_price_amount: price } : {}) };
    sales.push(rel(`relationship_property_sales_history_${n}.json`, 'property.json', `sales_history_${n}.json`));
    const book = str(a[`OR_BOOK${k}`]), page = str(a[`OR_PAGE${k}`]), clerk = str(a[`CLERK_NO${k}`]);
    if (book || clerk) {
      files[`deed_${n}.json`] = { ...base, ...(book ? { book } : {}), ...(book && page ? { page } : {}), ...(clerk ? { instrument_number: clerk } : {}) };
      deedLinks.push(rel(`relationship_sales_history_${n}_deed_${n}.json`, `sales_history_${n}.json`, `deed_${n}.json`));
      stats.deeds++;
    }
  }
  stats.sales = sales.length;

  // Current owner: on its own undated sales_history (the transfer to the current owner; the roll
  // does not say which sale it was), as in bexar-tx and wake-nc. Mailing address on the owner.
  const o = noOwner ? null : owner(a.OWN_NAME, style);
  stats.owner = noOwner ? (protect.withheld ? 'not written: roll record withheld' : 'not written: owner mask') : o?.kind ?? (str(a.OWN_NAME) ? 'unparsed' : 'none');
  if (o) {
    const n = sales.length + 1;
    files[`sales_history_${n}.json`] = { ...base, ownership_transfer_date: null };
    sales.push(rel(`relationship_property_sales_history_${n}.json`, 'property.json', `sales_history_${n}.json`));
    const f = `${o.kind}_1.json`;
    files[f] = o.kind === 'company'
      ? { ...base, name: o.name, sunbiz_document_number: null }
      : { ...base, first_name: o.first_name, last_name: o.last_name, middle_name: o.middle_name, prefix_name: null,
          suffix_name: o.suffix_name, birth_date: null, us_citizenship_status: null, veteran_status: null };
    cty[`sales_history_has_${o.kind}`] = [rel(`relationship_sales_history_${n}_${o.kind}_1.json`, `sales_history_${n}.json`, f)];
    const mst = str(a.OWN_STATE_)?.toUpperCase() ?? null, mzip = zip5(a.OWN_ZIPCD), mcity = str(a.OWN_CITY)?.toUpperCase() ?? null;
    const stateText = mst && /^[A-Z]{2}$/.test(mst) ? mst : str(a.OWN_STATE);
    const mail = [str(a.OWN_ADDR1), str(a.OWN_ADDR2), mcity, [stateText, mzip].filter(Boolean).join(' ') || null].filter(Boolean).join(', ');
    if (str(a.OWN_ADDR1) || str(a.OWN_ADDR2)) {
      files['address_2.json'] = {
        ...base, unnormalized_address: mail,
        ...(mcity && CITY.test(mcity) ? { city_name: mcity } : {}),
        ...(mst && /^[A-Z]{2}$/.test(mst) ? { state_code: mst } : {}),
        ...(mzip && mst && /^[A-Z]{2}$/.test(mst) ? { postal_code: mzip } : {}),
      };
      cty[`${o.kind}_has_mailing_address`] = [rel(`relationship_${o.kind}_mailing_address_1.json`, f, 'address_2.json')];
    }
  }
  if (sales.length) cty.property_has_sales_history = sales;
  if (deedLinks.length) cty.sales_history_has_deed = deedLinks;

  // structure: the roll's building count only (no other structure detail in the NAL)
  if (bldgs != null && Number.isInteger(bldgs)) {
    files['structure.json'] = { ...base, ...nulls(STRUCTURE_NULLS), number_of_buildings: bldgs };
    cty.property_has_structure = rel('relationship_property_structure.json', 'property.json', 'structure.json');
  }

  // geometry: each source row of this parcel keeps its own polygon(s) and its own request.
  const geoms = []; const seenGeom = new Set(); let geomDupes = 0;
  const outlines = { rings_with_repeats: 0, repeat_points_dropped: 0, simplified: [] };
  for (const r of rows) {
    // a county fetched in two passes carries the geometry's own request on the row
    const rBase = { source_http_request: sourceRequest(r.geometry_request_url ?? r.request_url, r.geometry_request_method ?? r.request_method ?? 'GET'), request_identifier: id };
    for (const { polygon, repeats, simplified } of outerRings(r.geometry)) {
      const key = JSON.stringify(polygon);
      if (seenGeom.has(key)) { geomDupes++; continue; }
      seenGeom.add(key); geoms.push({ ...rBase, polygon });
      if (repeats) { outlines.rings_with_repeats++; outlines.repeat_points_dropped += repeats; }
      if (simplified) outlines.simplified.push({ parcel: id, record: `geometry_${geoms.length}.json`, ...simplified });
    }
  }
  if (geoms.length) {
    cty.parcel_has_geometry = geoms.map((g, i) => {
      files[`geometry_${i + 1}.json`] = g;
      return rel(`relationship_parcel_geometry_${i + 1}.json`, 'parcel.json', `geometry_${i + 1}.json`);
    });
  }

  if (detail) mergeDetail(files, cty, detail, detailStats, { ownerRaw: a.OWN_NAME, noOwner });

  files[`${groups.seed}.json`] = { label: 'Seed', relationships: seed };
  files[`${groups.county}.json`] = { label: 'County', relationships: cty };
  const diffs = [];
  for (const r of rows.slice(1)) for (const k of Object.keys(a)) if (!SHAPE_KEYS.has(k) && JSON.stringify(a[k]) !== JSON.stringify(r.attributes[k])) diffs.push(k);
  return { files, geomDupes, outlines, diffs, geometries: geoms.length, stats };
}
const SHAPE_KEYS = new Set(['OBJECTID', 'OID_', 'BATCHING_ID', 'Shape__Area', 'Shape__Length', 'SEQ_NO']);

export const idOf = (a) => str(a.PARCEL_ID) ?? `OID${a.OBJECTID}`;
export const normId = (v) => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

const PROVENANCE = new Set(['source_http_request', 'request_identifier']);
const hasValue = (data) => Object.entries(data).some(([k, v]) => !PROVENANCE.has(k) && v != null);
const SINGLE = new Set(['property_has_structure', 'property_has_utility']); // one link in the County group; the others are lists
/** Attach one parcel's published sample records to the statewide files. Mutates files and cty. */
export function mergeDetail(files, cty, detail, st, ctx = {}) {
  const bump = (k, n = 1) => { st[k] = (st[k] ?? 0) + n; };
  const recs = detail.records; const rels = detail.relationships;
  const cls = (cid) => recs[cid]?.class;
  const out = (name) => rels.filter((r) => r.name === name);
  const skip = new Set();   // sample records not written
  const alias = new Map();  // sample record -> the roll file that stands for it
  const norm = (v) => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const lz = (v) => norm(v).replace(/^0+/, '');

  // structures with no value that nothing but the property points at
  const linkedFromLayout = new Set(out('layout_has_structure').map((r) => r.to));
  for (const [cid, r] of Object.entries(recs)) if (r.class === 'structure' && !hasValue(r.data) && !linkedFromLayout.has(cid)) { skip.add(cid); bump('empty_sample_structures_not_carried'); }

  // sales: a sample sale the roll already holds is not written again. Same sale = same year and
  // month with equal prices (or a price missing on one side), or the same deed book and page.
  const rollSales = [];
  for (const k of [1, 2, 3]) {
    const sh = files[`sales_history_${k}.json`]; if (!sh?.ownership_transfer_date) continue;
    const d = files[`deed_${k}.json`];
    rollSales.push({ k, ym: sh.ownership_transfer_date.slice(0, 7), price: sh.purchase_price_amount ?? null, bp: d?.book && d?.page ? `${lz(d.book)}/${lz(d.page)}` : null, taken: false });
  }
  const deedsOf = (sale) => out('sales_history_has_deed').filter((r) => r.from === sale).map((r) => r.to).filter((c) => recs[c]);
  for (const [cid, r] of Object.entries(recs)) {
    if (r.class !== 'sales_history') continue;
    const ym = String(r.data.ownership_transfer_date ?? '').slice(0, 7); const price = r.data.purchase_price_amount ?? null;
    const bps = deedsOf(cid).map((c) => recs[c].data).filter((d) => d.book && d.page).map((d) => `${lz(d.book)}/${lz(d.page)}`);
    const m = rollSales.find((x) => !x.taken && ((x.bp && bps.includes(x.bp)) || (ym && x.ym === ym && (x.price == null || price == null || Number(x.price) === Number(price)))));
    if (!m) continue;
    m.taken = true; alias.set(cid, `sales_history_${m.k}.json`); bump('sample_sales_already_in_roll');
    // the roll's sale stays; the sample's deed (type, document) is linked to it. The roll's own deed
    // goes when a sample deed for the sale carries a book or instrument number (same document).
    const sd = deedsOf(cid);
    if (sd.some((c) => recs[c].data.book || recs[c].data.instrument_number) && files[`deed_${m.k}.json`]) {
      const gone = new Set([`deed_${m.k}.json`]);
      for (const [f, v] of Object.entries(files)) if (v?.from && v?.to && gone.has(v.to['/'].slice(2))) gone.add(f);
      for (const f of gone) delete files[f];
      if (Array.isArray(cty.sales_history_has_deed)) { cty.sales_history_has_deed = cty.sales_history_has_deed.filter((l) => !gone.has(l['/'].slice(2))); if (!cty.sales_history_has_deed.length) delete cty.sales_history_has_deed; }
      bump('roll_deeds_replaced_by_sample_deed');
    }
  }
  // tax: only years the roll does not cover
  const rollYears = new Set(Object.entries(files).filter(([f]) => /^tax_\d+\.json$/.test(f)).map(([, v]) => v.tax_year));
  for (const [cid, r] of Object.entries(recs)) if (r.class === 'tax' && rollYears.has(r.data.tax_year)) { skip.add(cid); bump('sample_tax_rows_for_the_roll_year_not_carried'); }
  // owners: never a second copy of the roll's owner; a mailing address only with a carried owner,
  // and not when it is the roll's mailing address again
  const rp = files['person_1.json'], rc = files['company_1.json'];
  const rollOwner = rp ? norm(`${rp.first_name}${rp.last_name}`) : rc ? norm(rc.name) : null;
  // the roll's owner text as written (33 characters): a sample owner whose name words are all in it is the same owner
  const rollWords = new Set(String(ctx.ownerRaw ?? '').toUpperCase().split(/[^A-Z0-9]+/).filter((w) => w.length > 1));
  const sameAsRoll = (words) => { const w = words.filter((x) => x.length > 1); return w.length > 0 && w.every((x) => rollWords.has(x)); };
  const rollMail = norm(files['address_2.json']?.unnormalized_address);
  for (const [cid, r] of Object.entries(recs)) {
    if (r.class !== 'person' && r.class !== 'company') continue;
    const n = r.class === 'person' ? norm(`${r.data.first_name}${r.data.last_name}`) : norm(r.data.name);
    const words = (r.class === 'person' ? `${r.data.first_name} ${r.data.last_name}` : String(r.data.name ?? '')).toUpperCase().split(/[^A-Z0-9]+/);
    // protected records: never a masked sample owner ("Data Confidential"), and no sample owner at all
    // for a parcel whose roll owner is masked or whose roll record is withheld
    if (ctx.noOwner || isMask(words.join(' '))) { skip.add(cid); bump('sample_owner_masked_or_parcel_protected_not_carried'); }
    else if ((rollOwner && n === rollOwner) || sameAsRoll(words)) { skip.add(cid); bump('sample_owner_same_as_roll_owner_not_carried'); }
    // an owner the sample ties to neither a sale nor the property would hang loose: not carried
    else if (!rels.some((x) => (x.to === cid && /^sales_history_has_/.test(x.name)) || (x.from === cid && /_has_property$/.test(x.name)))) { skip.add(cid); bump('sample_owner_not_tied_to_a_sale_or_the_property_not_carried'); }
  }
  for (const r of [...out('person_has_mailing_address'), ...out('company_has_mailing_address')]) {
    const a = recs[r.to]; if (!a) continue;
    const text = norm(a.data.unnormalized_address ?? [a.data.street_number, a.data.street_pre_directional_text, a.data.street_name, a.data.street_suffix_type, a.data.street_post_directional_text, a.data.unit_identifier, a.data.city_name, a.data.state_code, a.data.postal_code].filter(Boolean).join(' '));
    const maskedAddr = ctx.noOwner || Object.values(a.data).some((v) => typeof v === 'string' && isMask(v));
    if (maskedAddr) { if (!skip.has(r.to)) { skip.add(r.to); bump('sample_mailing_address_masked_or_parcel_protected_not_carried'); } }
    else if (skip.has(r.from) || (rollMail && text && (text === rollMail || rollMail.startsWith(text) || text.startsWith(rollMail)))) { if (!skip.has(r.to)) { skip.add(r.to); bump('sample_mailing_address_not_carried'); } }
  }

  const name = new Map(); const n = {};
  const fileOf = (cid) => {
    if (cid === 'property') return 'property.json';
    if (alias.has(cid)) return alias.get(cid);
    if (!name.has(cid)) { const c = recs[cid].class; n[c] = (n[c] ?? 100) + 1; const f = `${c}_${n[c]}.json`; name.set(cid, f); files[f] = recs[cid].data; bump(`carried_${c}`); }
    return name.get(cid);
  };
  const single = {}; const seenRel = new Set();
  for (const r of rels) {
    if (skip.has(r.to) || skip.has(r.from) || (r.from !== 'property' && !recs[r.from]) || (r.to !== 'property' && !recs[r.to])) continue;
    if (r.name === 'property_has_sales_history' && alias.has(r.to)) continue; // the roll's sale is already linked
    if (SINGLE.has(r.name)) {
      if (r.name === 'property_has_structure' && !hasValue(recs[r.to].data)) continue; // an empty shell never replaces the roll's
      if (single[r.name]) { bump(`extra_${r.name}_not_linked`); continue; }
      single[r.name] = r.to; continue;
    }
    const from = fileOf(r.from), to = fileOf(r.to);
    const rf = `relationship_${from.replace('.json', '')}_${to}`;
    if (seenRel.has(`${r.name}|${rf}`)) continue; seenRel.add(`${r.name}|${rf}`);
    files[rf] = { from: link(from), to: link(to) };
    (cty[r.name] ??= []).push(link(rf));
  }
  if (single.property_has_structure) {
    if (files['structure.json']) { delete files['structure.json']; delete files['relationship_property_structure.json']; bump('roll_structure_replaced_by_sample'); }
    const to = fileOf(single.property_has_structure);
    files['relationship_property_structure.json'] = { from: link('property.json'), to: link(to) };
    cty.property_has_structure = link('relationship_property_structure.json');
  }
  if (single.property_has_utility) {
    const to = fileOf(single.property_has_utility);
    files['relationship_property_utility.json'] = { from: link('property.json'), to: link(to) };
    cty.property_has_utility = link('relationship_property_utility.json');
  }
  // every written sale hangs off the property; nothing written may be left unlinked
  for (const [cid, f] of name) if (cls(cid) === 'sales_history') {
    const rf = `relationship_property_${f}`;
    if (!files[rf]) { files[rf] = { from: link('property.json'), to: link(f) }; (cty.property_has_sales_history ??= []).push(link(rf)); }
  }
  const linked = new Set(Object.values(files).filter((v) => v?.from && v?.to).flatMap((v) => [v.from['/'].slice(2), v.to['/'].slice(2)]));
  for (const [cid, f] of name) if (!linked.has(f)) { delete files[f]; bump(`unlinked_${cls(cid)}_not_written`); bump(`carried_${cls(cid)}`, -1); }
}

async function* readRows(src) {
  const rl = createInterface({ input: createReadStream(src).pipe(createGunzip()), crlfDelay: Infinity });
  for await (const line of rl) if (line) yield JSON.parse(line);
}

// Varied sample, deterministic: strata = DOR code x owner kind x situs kind x number of sales x
// several polygons x has living area; largest and rarest strata alternately, one parcel each, then cycle.
function pickSample(keys, n) {
  const strata = new Map();
  for (const [id, k] of keys) (strata.get(k) ?? strata.set(k, []).get(k)).push(id);
  const bySize = [...strata.values()].sort((x, y) => y.length - x.length);
  const lists = [];
  for (let i = 0, j = bySize.length - 1; i <= j; i++, j--) { lists.push(bySize[i]); if (i !== j) lists.push(bySize[j]); }
  const out = [];
  for (let i = 0; out.length < n && lists.some((l) => l.length > i); i++) for (const l of lists) if (l[i] && out.length < n) out.push(l[i]);
  return out;
}

// --- main ---
if (process.argv[1] === import.meta.filename) {
  const [src, out, ...rest] = process.argv.slice(2);
  if (!src || !out) { console.error('usage: node transform.mjs <rows.ndjson.gz> <out-dir> [--sample N] [--pins a,b]'); process.exit(1); }
  const opt = (k) => (rest.includes(k) ? rest[rest.indexOf(k) + 1] : null);
  const sampleN = opt('--sample') ? Number(opt('--sample')) : null;
  let pins = opt('--pins') ? new Set(opt('--pins').split(',')) : null;

  // Data-group root filenames come from the live manifest, never hardcoded.
  const manifest = await (await fetch(MANIFEST_URL)).json();
  const cid = (name) => manifest[name]?.ipfsCid ?? (() => { throw new Error(`data group ${name} not in manifest`); })();
  const groups = { seed: cid('Seed'), county: cid('County') };

  // Sample detail to keep (see header), keyed by normalised parcel id.
  const detailFile = opt('--detail') ?? path.join(path.dirname(path.dirname(path.resolve(src))), 'sample-detail', 'records.ndjson.gz');
  const details = new Map(); const detailStats = {};
  if (existsSync(detailFile)) for await (const d of readRows(detailFile)) details.set(normId(d.parcel_identifier), d);
  const detailSeen = new Set();

  // Pass 1 (attributes only): the county, rows per parcel id, owner name order, sample strata.
  const mult = new Map(); const coNos = new Map(); const ev = { comma: 0, plain: 0, given_first: 0, given_second: 0 };
  const normIds = new Set(); const altIds = new Map(); // normalised ALT_KEY -> parcel id (null when two parcels share it)
  const first = sampleN ? new Map() : null; // id -> first row's attributes needed for the strata
  let inputRows = 0, unmatched = 0, nalRows = 0; const withheldIds = new Set();
  for await (const r of readRows(src)) {
    if (!r.request_url) throw new Error(`row OBJECTID=${r.attributes?.OBJECTID} has no captured request_url`);
    inputRows++;
    const a = r.attributes;
    // Rule ROLL_RECORD_WITHHELD: not a property; its parcel number is remembered so that no other source supplies an owner for it
    if (!a.CO_NO) { unmatched++; const w = normId(a.PARCELNO); if (w) withheldIds.add(w); continue; }
    if (r.source === 'nal') nalRows++;
    coNos.set(a.CO_NO, (coNos.get(a.CO_NO) ?? 0) + 1);
    const id = idOf(a);
    const n = (mult.get(id) ?? 0) + 1; mult.set(id, n);
    if (n === 1) {
      normIds.add(normId(id));
      // the roll's ALT_KEY is the appraiser's other form of the parcel number (Orange: range-township-section
      // order, the form the sample used); a sample parcel is matched on PARCEL_ID first, then on ALT_KEY
      const alt = normId(a.ALT_KEY); if (alt && details.has(alt)) altIds.set(alt, altIds.has(alt) ? null : id);
      styleEvidence(a.OWN_NAME, ev);
      if (first) first.set(id, [dorCode(a.DOR_UC), a.OWN_NAME, !!str(a.PHY_ADDR1), [1, 2].filter((k) => pos(a[`SALE_YR${k}`])).length, pos(a.TOT_LVG_AR) != null, !!str(a.OWN_ADDR1), r.source === 'nal']);
    }
  }
  if (coNos.size !== 1) throw new Error(`expected rows of exactly one county, found CO_NO ${JSON.stringify([...coNos])}`);
  const county = byCoNo([...coNos.keys()][0]);
  if (!county) throw new Error(`CO_NO ${[...coNos.keys()][0]} is not in repair/fl-statewide/counties.mjs`);
  const style = nameStyle(ev);
  // Which form of the parcel number did the sample use? Counted over every sample parcel: the form
  // (PARCEL_ID or ALT_KEY) that matches more of them is the county's form; the other is used only for
  // a sample parcel the first form does not find. (Orange: the two forms are the same digits with
  // section and range swapped, so a few sample ids also equal some other parcel's PARCEL_ID.)
  const directN = [...details.keys()].filter((k) => normIds.has(k)).length, altN = [...details.keys()].filter((k) => altIds.get(k) != null).length;
  const altFirst = altN > directN;
  const altOwner = new Map([...altIds].filter(([, id]) => id != null).map(([k, id]) => [id, k])); // parcel id -> its ALT_KEY when a sample parcel has it
  const keyFor = (id, altKey) => {
    const d = normId(id), al = altOwner.get(id) ?? null;
    const direct = details.has(d) && !(altFirst && altIds.get(d) != null) ? d : null; // not when the sample id belongs to another parcel by ALT_KEY
    const alt = al && !(!altFirst && normIds.has(al)) ? al : null;
    return altFirst ? alt ?? direct : direct ?? alt;
  };
  const matchable = (k) => normIds.has(k) || (altIds.get(k) != null);
  if (details.size) Object.assign(detailStats, { sample_ids_matching_parcel_id: directN, sample_ids_matching_alt_key: altN, form_used_first: altFirst ? 'ALT_KEY' : 'PARCEL_ID' });
  if (sampleN) {
    const keys = [...first].map(([id, [code, own, situs, nsales, living, mail]]) => [id, [code, owner(own, style)?.kind ?? (str(own) ? 'u' : 'n'), situs, nsales, living, mail, mult.get(id) > 1].join('|')]);
    // a sample of a NAL county always includes up to 10 parcels taken from the NAL file (roll parcels
    // the layer has no row for: repair/fl-statewide/nal.mjs), so that path is validated too
    const fromNal = [...first].filter(([, v]) => v[6]).slice(0, 10).map(([id]) => id);
    // a sample always includes up to 10 parcels that carry sample detail, so the merge is validated
    const withDetail = []; if (details.size) { for (const id of mult.keys()) { if (keyFor(id)) { withDetail.push(id); if (withDetail.length >= 10) break; } } }
    pins = new Set([...pickSample(keys, sampleN), ...withDetail, ...fromNal, ...(pins ?? [])]);
    first.clear();
  }

  // --merge-dry-run: transform only the parcels that have sample detail and write nothing, to count
  // what the merge carries for the whole county without a conversion (out-dir is ignored).
  // --count-dry-run: transform every parcel and write nothing; the summary gets the number of
  // records per class and one sha256 over every file that would be written, to compare two versions
  // of this transform on the same rows.
  const countDry = rest.includes('--count-dry-run');
  const dry = rest.includes('--merge-dry-run') || countDry;
  if (dry && !countDry) pins = new Set([...mult.keys()].filter((id) => keyFor(id)));
  const classCounts = {}; const contentHash = countDry ? (await import('node:crypto')).createHash('sha256') : null;

  // Pass 2: group rows by id (a parcel id on several rows is merged), emit.
  if (!dry) { rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true }); }
  const stats = { properties: 0, rows_used: 0, addressless: 0, blank_parcel_id: 0, parcels_on_several_rows: 0, max_rows_per_parcel: 0, merged_attribute_differences: {},
    identical_geometry_rows_written_once: 0,
    outlines: { rule: OUTLINE.rule, budget_bytes: OUTLINE.budget_bytes, parcels_with_repeated_points: 0, rings_with_repeated_points: 0, repeated_points_dropped: 0, simplified: [] }, no_geometry: 0, no_tax: 0, no_lot: 0, sales: 0, sales_without_month_skipped: 0, deeds: 0, structures: 0, mailing_addresses: 0,
    unmapped_usage_dor_codes: {}, unreadable_dor_codes: {}, owners: {}, situs: {} };
  const bump = (o, k) => { o[k] = (o[k] ?? 0) + 1; };
  const protectStats = { nal_rows_for_withheld_parcels_written_without_owner_or_address: 0, owner_mask_rows: 0, owner_mask_fields: {}, marker_word_rows_allowed_as_ordinary_names: 0 };
  const folders = new Set(); // folder names are compared case-insensitively (APFS)
  const emit = (g) => {
    const a = g[0].attributes; const id = idOf(a);
    const nid = keyFor(id, a.ALT_KEY); const detail = nid ? details.get(nid) : null;
    if (detail) {
      detailSeen.add(nid);
      if (nid !== normId(id)) detailStats.matched_on_alt_key = (detailStats.matched_on_alt_key ?? 0) + 1;
      else if (detail.parcel_identifier !== id) detailStats.matched_after_normalising_the_id = (detailStats.matched_after_normalising_the_id ?? 0) + 1;
    }
    // a NAL-file row for a parcel number the layer withholds: facts only (see header)
    const withheld = g[0].source === 'nal' && withheldIds.has(normId(id));
    const r = transformRows(g, id, groups, county, style, detail, detailStats, { withheld });
    if (withheld) protectStats.nal_rows_for_withheld_parcels_written_without_owner_or_address++;
    if (r.stats.masked) { protectStats.owner_mask_rows++; for (const f of r.stats.masked) bump(protectStats.owner_mask_fields, f); }
    else if ([a.OWN_NAME, a.OWN_ADDR1, a.OWN_ADDR2, a.OWN_CITY, a.PHY_ADDR1, a.PHY_ADDR2].some(hasMaskWord)) protectStats.marker_word_rows_allowed_as_ordinary_names++;
    let folder = id.replace(/[^A-Za-z0-9._-]/g, '_');
    for (let k = 2; folders.has(folder.toLowerCase()); k++) folder = `${id.replace(/[^A-Za-z0-9._-]/g, '_')}__${k}`;
    folders.add(folder.toLowerCase());
    stats.properties++; stats.rows_used += g.length;
    if (!str(a.PARCEL_ID)) stats.blank_parcel_id++;
    if (g.length > 1) { stats.parcels_on_several_rows++; if (g.length > stats.max_rows_per_parcel) stats.max_rows_per_parcel = g.length; }
    for (const k of r.diffs) bump(stats.merged_attribute_differences, k);
    stats.identical_geometry_rows_written_once += r.geomDupes;
    if (r.outlines.rings_with_repeats) { stats.outlines.parcels_with_repeated_points++; stats.outlines.rings_with_repeated_points += r.outlines.rings_with_repeats; stats.outlines.repeated_points_dropped += r.outlines.repeat_points_dropped; }
    stats.outlines.simplified.push(...r.outlines.simplified);
    if (!r.geometries) stats.no_geometry++;
    if (!r.files['tax_1.json']) stats.no_tax++;
    if (!r.files['lot.json']) stats.no_lot++;
    if (r.files['structure.json']) stats.structures++;
    if (r.files['address_2.json']) stats.mailing_addresses++;
    stats.sales += r.stats.sales; stats.sales_without_month_skipped += r.stats.sale_without_month; stats.deeds += r.stats.deeds;
    if (r.stats.unmapped_usage) bump(stats.unmapped_usage_dor_codes, r.stats.unmapped_usage);
    if (r.stats.bad_dor) bump(stats.unreadable_dor_codes, r.stats.bad_dor);
    bump(stats.owners, r.stats.owner); bump(stats.situs, r.stats.situs);
    if (r.files['address.json'].unnormalized_address == null) stats.addressless++;
    if (countDry) for (const f of Object.keys(r.files).sort()) { const c = r.files[f].from ? 'relationship' : f.replace(/(_\d+)?\.json$/, ''); classCounts[c] = (classCounts[c] ?? 0) + 1; contentHash.update(`${folder}/${f}\n${JSON.stringify(r.files[f])}\n`); }
    if (dry) return;
    const dir = `${out}/${folder}/data`;
    mkdirSync(dir, { recursive: true });
    for (const [f, v] of Object.entries(r.files)) writeFileSync(`${dir}/${f}`, JSON.stringify(v) + '\n');
  };
  const pending = new Map();
  for await (const r of readRows(src)) {
    const a = r.attributes;
    if (!a.CO_NO) continue;
    const id = idOf(a);
    if (pins && !pins.has(id)) continue;
    const n = mult.get(id);
    if (n > 1) {
      const g = pending.get(id) ?? []; g.push(r); pending.set(id, g);
      if (g.length === n) { pending.delete(id); emit(g); }
    } else emit([r]);
  }
  if (pending.size) throw new Error(`incomplete groups: ${[...pending.keys()].slice(0, 10).join(',')}`);
  if (!pins && stats.properties !== mult.size) throw new Error(`wrote ${stats.properties} properties for ${mult.size} parcel ids`);

  console.log(JSON.stringify({ source: src, county: county.name, co_no: county.co_no, input_rows: inputRows, county_rows: [...coNos.values()][0], polygons_without_roll_record_not_written: unmatched, ...(nalRows ? { rows_from_nal_file: nalRows } : {}),
    roll_record_withheld: { rule: RULES.ROLL_RECORD_WITHHELD, polygons_not_written: unmatched, distinct_parcel_numbers: withheldIds.size,
      nal_rows_for_withheld_parcels_written_without_owner_or_address: protectStats.nal_rows_for_withheld_parcels_written_without_owner_or_address },
    owner_masks: { rule: RULES.OWNER_MASK, rows_written_without_owner: protectStats.owner_mask_rows, by_field: protectStats.owner_mask_fields, marker_word_rows_allowed_as_ordinary_names: protectStats.marker_word_rows_allowed_as_ordinary_names },
    distinct_parcel_ids: mult.size,
    ...(details.size ? { sample_detail: { file: detailFile, sample_parcels: details.size, in_statewide_roll: [...details.keys()].filter(matchable).length, attached_in_this_run: detailSeen.size,
      sample_parcels_without_statewide_match: [...details].filter(([k]) => !matchable(k)).map(([, d]) => d.parcel_identifier), ...detailStats } } : {}),
    ...(countDry ? { record_counts: classCounts, content_sha256: contentHash.digest('hex') } : {}),
    owner_name_style: style, owner_name_style_evidence: ev, ...stats, seed_group: groups.seed, county_group: groups.county }));
}
