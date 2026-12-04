#!/usr/bin/env node
// Tarrant County, TX: Tarrant Appraisal District (TAD) account rows -> lexicon per-property
// directories (output contract: team kit build-county-transform/reference/output-contract.md).
//
// Source: repair/tarrant-tx/source/full/rows.ndjson.gz, written by repair/tarrant-tx/fetch.mjs. One
// line per real-property account (PropertyData RP = R or C) with three recorded sources:
//  - appraisal: the PropertyData(Delimited) rows of the account (one per deed instrument, otherwise
//    identical) and the exact GET of https://www.tad.org/content/data-download/PropertyData%28Delimited%29.ZIP
//  - situs: the account's situs fields from the True Prodigy 2026_APPRAISAL_INFO.TXT and the exact GET
//    of https://www.tad.org/content/data-download/000_Tarrant_All_Taxing_Units.zip (null when absent)
//  - geometries: TAD OD_Parcels polygons whose TAXPIN equals the account's GIS_Link, each with the exact
//    ArcGIS page request that returned it.
// Every entity cites the request of the source its fields come from: the address cites the situs
// file (or the appraisal file when it falls back to Situs_Address), geometry cites its parcel page,
// everything else cites the appraisal file.
//
// Data groups: Seed (address -> parcel, built by transforms/engine.mjs propertyCore) and County
// (property, address, parcel, lot, tax, geometry, sales_history from the recorded deed, deed, current
// owner as person(s)/company, owner mailing address). Texas is a non-disclosure state: there are no
// sale prices. Fields with no lexicon home are left out; see findings.md.
//
// Identity: the TAD account number, zero-padded to TAD's 8-digit form (e.g. 03408744), is the
// request_identifier, the folder name and parcel_identifier. It is unique per account.
//
// Usage: node transform.mjs <rows.ndjson.gz> <out-dir> [--sample N] [--pins a,b,c]
import { createReadStream, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { createGunzip } from 'node:zlib';
import { createInterface } from 'node:readline';
import { link, propertyCore } from '../engine.mjs';

const MANIFEST_URL = 'https://lexicon.elephant.xyz/api/manifest';

// Recorded request URL -> lexicon source_http_request (url without its query string).
export function sourceRequest(requestUrl, method = 'GET') {
  const u = new URL(requestUrl);
  const mv = {};
  for (const [k, v] of u.searchParams) (mv[k] ??= []).push(v);
  return { method, url: `${u.origin}${u.pathname}`, ...(Object.keys(mv).length ? { multiValueQueryString: mv } : {}) };
}

const str = (v) => (v == null ? null : String(v).replace(/\s+/g, ' ').trim() || null);
const num = (v) => { const s = str(v); return s == null || !Number.isFinite(Number(s)) ? null : Number(s); };
const titleCase = (s) => s.toLowerCase().replace(/(^|[ \-',.])([a-z])/g, (_, p, c) => p + c.toUpperCase());
const nulls = (keys) => Object.fromEntries(keys.map((k) => [k, null]));
const tally = (m, k) => { m[k] = (m[k] ?? 0) + 1; };
export const pad = (acct) => String(acct).trim().padStart(8, '0');

// Property_Class (TAD state use code, layout Appendix C) -> property fields. A (single family) also
// covers condominium and townhouse units; a legal description naming a CONDO makes it a condominium.
const VACANT = { property_type: 'VacantLand', build_status: 'VacantLand' };
export const CLASS = {
  A: { property_type: 'SingleFamily', property_usage_type: 'Residential' },
  AC: { property_type: 'SingleFamily', property_usage_type: 'Residential' },
  A1: { property_type: 'SingleFamily', property_usage_type: 'Residential' },
  A2: { property_type: 'MobileHome', property_usage_type: 'Residential', structure_form: 'MobileHome' },
  A3: { property_type: 'Condominium', property_usage_type: 'Residential', ownership_estate_type: 'Condominium' },
  A4: { property_type: 'Townhouse', property_usage_type: 'Residential', structure_form: 'TownhouseRowhouse' },
  A5: { property_type: 'Pud', property_usage_type: 'Residential' },
  B: { property_type: 'MultipleFamily', property_usage_type: 'Residential' },
  BC: { property_type: 'Apartment', property_usage_type: 'Residential' },
  B2: { property_type: 'Duplex', property_usage_type: 'Residential', structure_form: 'Duplex', number_of_units: 2, number_of_units_type: 'Two' },
  B3: { property_type: '3Units', property_usage_type: 'Residential', structure_form: 'Triplex', number_of_units: 3, number_of_units_type: 'Three' },
  B4: { property_type: '4Units', property_usage_type: 'Residential', structure_form: 'Quadplex', number_of_units: 4, number_of_units_type: 'Four' },
  C1: { ...VACANT, property_usage_type: 'Residential' },
  C1C: { ...VACANT, property_usage_type: 'Commercial' },
  C2C: { property_usage_type: 'Commercial' },
  D1: { property_usage_type: 'Agricultural' },
  D2: { property_usage_type: 'Agricultural' },
  E: { property_usage_type: 'Residential' },
  EC: { property_usage_type: 'Commercial' },
  F1: { property_usage_type: 'Commercial' },
  F2: { property_usage_type: 'Industrial' },
  J1: { property_usage_type: 'Utility' }, J2: { property_usage_type: 'Utility' }, J3: { property_usage_type: 'Utility' },
  J4: { property_usage_type: 'TelecommunicationsFacility' }, J5: { property_usage_type: 'Railroad' },
  J6: { property_usage_type: 'Utility' }, J7: { property_usage_type: 'TelecommunicationsFacility' }, J8: { property_usage_type: 'Utility' },
  M1: { property_type: 'MobileHome', property_usage_type: 'Residential', structure_form: 'MobileHome' },
  O: { property_usage_type: 'Residential' },
  O1: { ...VACANT, property_usage_type: 'Residential' },
  O2: { property_usage_type: 'Residential' },
  RO: { property_usage_type: 'ReferenceParcel' },
  ROC: { property_usage_type: 'ReferenceParcel' },
  X: { ownership_estate_type: 'RightOfWay' },
};

export function classify(a, unmapped) {
  const cls = str(a.Property_Class) ?? str(a.State_Use_Code);
  const m = cls ? CLASS[cls] : null;
  if (cls && !m) tally(unmapped, cls);
  const out = { property_type: 'LandParcel', property_usage_type: null, ...(m ?? {}) };
  if ((cls === 'A' || cls === 'AC') && /\bCONDO/i.test(a.LegalDescription ?? '')) {
    Object.assign(out, { property_type: 'Condominium', ownership_estate_type: 'Condominium' });
  }
  if (!out.build_status && num(a.Improvement_Value) > 0) out.build_status = 'Improved';
  return out;
}

// Owner_Name -> company / person(s). TAD writes one owner as "LAST FIRST [MIDDLE] [SUFFIX]",
// several owners sharing a surname as "FIRST1 [M1] & FIRST2 [M2] LAST", and (newer records) several
// owners as "LAST1 FIRST1 [M1] and LAST2 FIRST2 [M2]". Anything with an organisation word is a
// company. Other shapes (ETAL, four or more name tokens in one owner, mixed & and "and") are
// ambiguous and are not mapped (counted in the run summary).
const ORG = /(^\d)|\b(L ?L ?C|INC|CORP|CORPORATION|CO|COMPANY|L ?P|LLP|LTD|TRUST|TRUSTEES?|TR|TRS|BANK|ASSN|ASSOC|ASSOCIATES?|REALTY|HOLDINGS?|PROPERTIES|PROPERTY|DEVELOPMENT|DEV|MANAGEMENT|MGMT|GROUP|ENTERPRISES?|PARTNERS|PARTNERSHIP|CHURCH|TEMPLE|CONGREGATION|SOCIETY|FOUNDATION|AUTHORITY|DISTRICT|DIST|TOWN|VILLAGE|CITY|COUNTY|STATE|SCHOOL|ISD|UNIVERSITY|COLLEGE|HOSPITAL|CLUB|FUND|INSTITUTE|CENTER|RAILROAD|RAILWAY|RR|DEPT|DEPARTMENT|ELECTRIC|GAS|WATER|TELEPHONE|CONDO|CONDOMINIUM|CONDOMINIUMS|HOMEOWNERS|HOA|ESTATE|EST|ESTATES|SERVICES?|SYSTEMS?|NATIONAL|AMERICA|AMERICAN|UNITED|USA|INTERNATIONAL|INTL|MAINTENANCE|CIVIC|COMMUNITY|ASSOCIATION|TEXAS|HOMES|BUILDERS|INVESTMENTS?|CAPITAL|VENTURES?|FUNDING|MINISTRIES|HEIRS|RENTALS?|LEASING|DST|UNKNOWN|SERIES|OF|THE|FAMILY|LIVING|REVOCABLE|IRREVOCABLE|HOUSING|PARTNERSHIP|AUTH|FTW|PLAZA|APARTMENTS|APTS|ADDITION|ADDN|EASEMENT|OWNER|OWNERS|FED|FEDERAL|USA|US|MUD|PID)\b/;
const NAME = /^[A-Z]+(['\-][A-Z]+)*$/;
const SUFFIX = { JR: 'Jr.', SR: 'Sr.', II: 'II', III: 'III', IV: 'IV' };
const person = (first, middle, last, suffix) => ({ kind: 'person', first_name: titleCase(first), middle_name: middle ? titleCase(middle) : null, last_name: titleCase(last), suffix_name: suffix ?? null });

export function owners(raw) {
  const name = str(raw);
  if (!name) return { kind: 'none', list: [] };
  const up = name.toUpperCase().replace(/[.,]/g, ' ').replace(/\s+/g, ' ').trim();
  if (ORG.test(up)) return { kind: 'company', list: [{ kind: 'company', name }] };
  if (/\bETAL\b|\bET AL\b|\//.test(up)) return { kind: 'unparsed', list: [] };
  const split = (s) => { let suffix = null; const t = s.split(' ').filter((x) => (SUFFIX[x] && !suffix ? ((suffix = SUFFIX[x]), false) : true)); return { t, suffix }; };
  const single = (seg) => { const { t, suffix } = split(seg); return t.length < 2 || t.length > 3 || !t.every((x) => NAME.test(x)) || t[0].length < 2 ? null : person(t[1], t[2], t[0], suffix); };
  // "LAST1 FIRST1 [M1] and LAST2 FIRST2 [M2]" (True Prodigy era): each part is a single owner.
  if (/\bAND\b/.test(up)) {
    if (/&/.test(up)) return { kind: 'unparsed', list: [] };
    const list = up.split(/\bAND\b/).map((x) => single(x.trim()));
    return list.length <= 3 && list.every(Boolean) ? { kind: 'person', list } : { kind: 'unparsed', list: [] };
  }
  const segs = up.split('&').map((s) => s.trim()).filter(Boolean);
  if (segs.length === 1) { const p = single(segs[0]); return p ? { kind: 'person', list: [p] } : { kind: 'unparsed', list: [] }; }
  if (segs.length > 3) return { kind: 'unparsed', list: [] };
  // FIRST1 [M1] & ... & FIRSTn [Mn] LAST
  const last = split(segs.at(-1));
  if (last.t.length < 2 || last.t.length > 3) return { kind: 'unparsed', list: [] };
  const surname = last.t.at(-1);
  const parts = [...segs.slice(0, -1).map((s) => split(s)), { t: last.t.slice(0, -1), suffix: last.suffix }];
  if (surname.length < 2 || !NAME.test(surname) || parts.some((p) => p.t.length < 1 || p.t.length > 2 || !p.t.every((x) => NAME.test(x)))) return { kind: 'unparsed', list: [] };
  return { kind: 'person', list: parts.map((p) => person(p.t[0], p.t[1], surname, p.suffix)) };
}

// Owner mailing address: Owner_Address (a leading "-", "=" or "*" is TAD's returned-mail flag),
// Owner_CityState ("CITY ,  ST"), Owner_Zip(+4). An "*" or "UNK" city is unusable (layout).
export function mailing(a) {
  const street = str(String(a.Owner_Address ?? '').replace(/^[-=*]+/, ''));
  const cs = str(a.Owner_CityState);
  if (!street || !cs || /^\*|^UNK/i.test(cs)) return null;
  const [city, st] = cs.split(',').map((x) => str(x));
  const zip = str(a.Owner_Zip); const z4 = str(a.Owner_Zip4);
  const zipText = zip && !/^0+$/.test(zip) ? (z4 && !/^0+$/.test(z4) && !zip.includes('-') ? `${zip}-${z4}` : zip) : null;
  return [street, city, [st, zipText].filter(Boolean).join(' ')].filter(Boolean).join(', ');
}

// Instrument_No: "D226188938" style county clerk instrument numbers are kept as instrument_number; a
// 14-digit number is the pre-1990s volume (7 digits) and page (7 digits); all zeros means none.
export function instrument(a) {
  const inst = str(a.Instrument_No);
  const book = str(a.Deed_Book), page = str(a.Deed_Page);
  const out = {};
  if (inst && !/^0+$/.test(inst)) {
    if (/^\d{14}$/.test(inst)) { const v = String(Number(inst.slice(0, 7))), p = String(Number(inst.slice(7))); if (v !== '0' && p !== '0') { out.volume = v; out.page = p; } }
    else out.instrument_number = inst;
  }
  if (book && page && /\d/.test(book) && !/^0+$/.test(book) && !/^0+$/.test(page)) { out.book = String(Number(book)) === 'NaN' ? book : String(Number(book)); out.page = String(Number(page)) === 'NaN' ? page : String(Number(page)); delete out.volume; }
  return Object.keys(out).length ? out : null;
}

// TAD city codes (layout Appendix B) -> municipality, read from the situs record's taxing units.
const CITY = { '001': 'Azle', '002': 'Bedford', '003': 'Benbrook', '004': 'Blue Mound', '005': 'Colleyville', '006': 'Crowley',
  '007': 'Dalworthington Gardens', '008': 'Edgecliff Village', '009': 'Everman', '010': 'Forest Hill', '011': 'Grapevine', '013': 'Keller',
  '014': 'Kennedale', '015': 'Lakeside', '016': 'Lake Worth', '017': 'Mansfield', '018': 'North Richland Hills', '019': 'Pantego',
  '020': 'Richland Hills', '021': 'Saginaw', '022': 'Southlake', '023': 'Westover Hills', '024': 'Arlington', '025': 'Euless',
  '026': 'Fort Worth', '027': 'Haltom City', '028': 'Hurst', '029': 'River Oaks', '030': 'White Settlement', '031': 'Watauga',
  '032': 'Westworth Village', '033': 'Burleson', '034': 'Haslet', '035': 'Briar', '036': 'Pelican Bay', '037': 'Westlake',
  '038': 'Grand Prairie', '039': 'Sansom Park', '040': 'Newark', '042': 'Flower Mound' };

// Esri polygon rings (outSR 4326) -> one lexicon polygon per outer ring (clockwise in Esri).
function outerRings(rings = []) {
  const signed = (r) => r.reduce((s, [x1, y1], i) => { const [x2, y2] = r[(i + 1) % r.length]; return s + (x2 - x1) * (y2 + y1); }, 0);
  return rings.filter((r) => r.length >= 4 && signed(r) > 0).map((r) => r.map(([lon, lat]) => ({ latitude: lat, longitude: lon })));
}

const LOT_NULLS = ['lot_length_feet', 'lot_width_feet', 'landscaping_features', 'view', 'fencing_type', 'fence_height', 'fence_length', 'driveway_material', 'driveway_condition', 'lot_condition_issues'];

export function transformRecord(rec, id, groups, unmapped) {
  const rows = rec.appraisal.rows;
  const a = rows[0];
  const base = { source_http_request: sourceRequest(rec.appraisal.request_url, rec.appraisal.request_method), request_identifier: id };
  const files = {}; const county = {}; const seed = {};
  const rel = (name, from, to) => { files[name] = { from: link(from), to: link(to) }; return link(name); };
  const stats = { owner: 'none', situs: 'none', deeds: 0, geometries: 0, unknown_city_code: null };

  const cls = classify(a, unmapped.property_class);
  const year = num(a.Year_Built);
  const living = num(a.Living_Area), gba = num(a.Gross_Building_Area);
  const res = a.RP === 'R';

  // Address: situs from the True Prodigy record (cites the situs file); else the PropertyData
  // Situs_Address line (cites the appraisal file).
  const s = rec.situs?.fields;
  let addrBase = base; let address;
  const streetLine = s ? str([s.situs_num, s.situs_street_prefx, s.situs_street, s.situs_street_suffix].filter((x) => str(x)).join(' ')) : null;
  if (s && streetLine && str(s.situs_street)) {
    addrBase = { source_http_request: sourceRequest(rec.situs.request_url, rec.situs.request_method), request_identifier: id };
    const city = str(s.situs_city)?.toUpperCase() ?? null; const zip = str(s.situs_zip)?.match(/^\d{5}/)?.[0] ?? null;
    // A unit that is only '#' is no unit (5 accounts, 2026-11-14): it wrote unit_identifier '' (lexicon minLength 1) and an address ending in ' #'.
    const unitRaw = str(s.situs_unit);
    const unit = unitRaw && unitRaw.replace(/^#/, '') ? unitRaw : null;
    const codes = String(s.entities ?? '').split(',').map((x) => x.trim()).filter((x) => /^0[0-4]\d$/.test(x));
    const muni = codes.map((c) => CITY[c]).find(Boolean) ?? null;
    if (codes.length && !muni) stats.unknown_city_code = codes.join(',');
    address = {
      unnormalized_address: [unit ? `${streetLine} ${/^#/.test(unit) ? unit : `#${unit}`}` : streetLine, city, ['TX', zip].filter(Boolean).join(' ')].filter(Boolean).join(', '),
      state_code: 'TX', country_code: 'US',
      ...(city && /^[A-Z\s\-']+$/.test(city) ? { city_name: city } : {}),
      ...(zip ? { postal_code: zip } : {}),
      ...(unit ? { unit_identifier: unit.replace(/^#/, '') } : {}),
      ...(muni ? { municipality_name: muni } : {}),
    };
    stats.situs = 'situs_file';
  } else {
    const line = str(a.Situs_Address);
    address = line && /[A-Z]/i.test(line) ? { unnormalized_address: `${line}, TX`, state_code: 'TX', country_code: 'US' } : {};
    stats.situs = line ? 'appraisal_line' : 'none';
  }

  propertyCore({
    files, seed, county, base, parcelId: id,
    property: {
      property_type: cls.property_type,
      property_legal_description_text: str(a.LegalDescription),
      ...(cls.property_usage_type ? { property_usage_type: cls.property_usage_type } : {}),
      ...(cls.build_status ? { build_status: cls.build_status } : {}),
      ...(cls.structure_form ? { structure_form: cls.structure_form } : {}),
      ...(cls.ownership_estate_type ? { ownership_estate_type: cls.ownership_estate_type } : {}),
      ...(cls.number_of_units ? { number_of_units: cls.number_of_units, number_of_units_type: cls.number_of_units_type } : {}),
      ...(year != null && year >= 1700 && year <= 2100 ? { property_structure_built_year: year } : {}),
      ...(res && living != null && living >= 10 ? { livable_floor_area: String(Math.round(living)) } : {}),
      ...(gba != null && gba >= 10 ? { total_area: String(Math.round(gba)) } : {}),
    },
    address: {},
  });
  // propertyCore writes the address with the record's base; replace it with the situs source's base.
  files['address.json'] = { ...addrBase, unnormalized_address: null, ...address };

  // lot: land square feet and acres.
  const sqft = num(a.Land_SqFt), acres = num(a.Land_Acres);
  if ((sqft != null && sqft > 0) || (acres != null && acres > 0)) {
    const ac = acres != null && acres > 0 ? acres : sqft / 43560;
    files['lot.json'] = {
      ...base, ...nulls(LOT_NULLS),
      lot_area_sqft: sqft != null && sqft >= 1 ? Math.round(sqft) : null,
      lot_size_acre: Math.round(ac * 1e4) / 1e4,
      lot_type: ac > 0.25 ? 'GreaterThanOneQuarterAcre' : 'LessThanOrEqualToOneQuarterAcre',
    };
    county.property_has_lot = rel('relationship_property_lot.json', 'property.json', 'lot.json');
  }

  // tax: 2026 market (land, improvement, total), appraised value (after the homestead cap; what the
  // taxing units bill on before exemptions) and the special-use (ag) value.
  const yr = num(a.Appraisal_Year);
  const lv = num(a.Land_Value), iv = num(a.Improvement_Value), tv = num(a.Total_Value), av = num(a.Appraised_Value), ag = num(a.Ag_Value);
  if (yr != null && (lv != null || iv != null || tv != null || av != null)) {
    files['tax_1.json'] = {
      ...base, tax_year: yr,
      property_land_amount: lv, property_building_amount: iv,
      ...(tv != null ? { property_market_value_amount: tv } : {}),
      ...(av != null ? { property_assessed_value_amount: av } : {}),
      ...(ag != null && ag > 0 ? { agricultural_valuation_amount: ag } : {}),
      monthly_tax_amount: null, period_start_date: null, period_end_date: null,
    };
    county.property_has_tax = [rel('relationship_property_tax_1.json', 'property.json', 'tax_1.json')];
  }

  // Ownership: the recorded deed of the current owner (Deed_Date; one or more instruments, one per
  // source row) -> one sales_history (no price: Texas is non-disclosure) with its deed(s); the
  // current owner (person(s) or company) is linked to it, with the mailing address.
  const dd = str(a.Deed_Date);
  const date = dd && /^\d{4}-\d{2}-\d{2}$/.test(dd) && !dd.startsWith('1900') ? dd : null;
  const insts = []; const seenInst = new Set();
  for (const r of rows) { const d = instrument(r); if (d) { const k = JSON.stringify(d); if (!seenInst.has(k)) { seenInst.add(k); insts.push(d); } } }
  const own = owners(a.Owner_Name);
  stats.owner = own.kind;
  if (date || insts.length || own.list.length) {
    files['sales_history_1.json'] = { ...base, ownership_transfer_date: date };
    county.property_has_sales_history = [rel('relationship_property_sales_history_1.json', 'property.json', 'sales_history_1.json')];
    if (insts.length) {
      county.sales_history_has_deed = insts.map((d, i) => {
        files[`deed_${i + 1}.json`] = { ...base, ...d };
        return rel(`relationship_sales_history_deed_${i + 1}.json`, 'sales_history_1.json', `deed_${i + 1}.json`);
      });
      stats.deeds = insts.length;
    }
    const mail = own.list.length ? mailing(a) : null; // only an owner entity can carry it
    if (mail) files['address_2.json'] = { ...base, unnormalized_address: mail };
    const byKind = { person: [], company: [] };
    own.list.forEach((o, i) => {
      const f = `${o.kind}_${byKind[o.kind].length + 1}.json`;
      files[f] = o.kind === 'company'
        ? { ...base, name: o.name, sunbiz_document_number: null }
        : { ...base, first_name: o.first_name, last_name: o.last_name, middle_name: o.middle_name, prefix_name: null, suffix_name: o.suffix_name, birth_date: null, us_citizenship_status: null, veteran_status: null };
      byKind[o.kind].push(f);
    });
    for (const kind of ['person', 'company']) {
      if (!byKind[kind].length) continue;
      county[`sales_history_has_${kind}`] = byKind[kind].map((f) => rel(`relationship_sales_history_1_${f}`, 'sales_history_1.json', f));
      if (mail) county[`${kind}_has_mailing_address`] = byKind[kind].map((f) => rel(`relationship_${f.replace('.json', '')}_mailing_address.json`, f, 'address_2.json'));
    }
  }

  // geometry: each TAD parcel polygon whose TAXPIN = GIS_Link, citing its own page request.
  const geoms = []; const seen = new Set();
  for (const g of rec.geometries ?? []) {
    const gBase = { source_http_request: sourceRequest(g.request_url), request_identifier: id };
    for (const polygon of outerRings(g.rings)) {
      const k = JSON.stringify(polygon); if (seen.has(k)) continue; seen.add(k);
      geoms.push({ ...gBase, polygon });
    }
  }
  if (geoms.length) {
    county.parcel_has_geometry = geoms.map((g, i) => {
      files[`geometry_${i + 1}.json`] = g;
      return rel(`relationship_parcel_geometry_${i + 1}.json`, 'parcel.json', `geometry_${i + 1}.json`);
    });
  }
  stats.geometries = geoms.length;

  files[`${groups.seed}.json`] = { label: 'Seed', relationships: seed };
  files[`${groups.county}.json`] = { label: 'County', relationships: county };
  // rows of one account should differ only in the deed instrument (checked; differences are counted)
  const diffs = [];
  for (const r of rows.slice(1)) for (const k of Object.keys(a)) if (!['Instrument_No', 'Deed_Book', 'Deed_Page'].includes(k) && a[k] !== r[k]) diffs.push(k);
  return { files, stats, diffs };
}

// Varied sample: round-robin over (class, situs source, owner kind, geometry count, deed kind),
// rarest strata first. Streaming: at most n records are held per stratum.
const sampleKey = (r) => {
  const a = r.appraisal.rows[0];
  return [a.Property_Class, !!r.situs, owners(a.Owner_Name).kind, Math.min(r.geometries.length, 2), r.appraisal.rows.length > 1, instrument(a) ? Object.keys(instrument(a)).join('+') : '-'].join('|');
};
function pickSample(buckets, n) {
  const lists = [...buckets.values()].sort((x, y) => x.length - y.length);
  const out = [];
  for (let i = 0; out.length < n && lists.some((l) => l.length > i); i++) for (const l of lists) if (l[i] && out.length < n) out.push(l[i]);
  return out;
}

async function* readRows(src) {
  const rl = createInterface({ input: createReadStream(src).pipe(createGunzip()), crlfDelay: Infinity });
  for await (const line of rl) if (line) yield JSON.parse(line);
}

if (process.argv[1] === import.meta.filename) {
  const [src, out, ...rest] = process.argv.slice(2);
  if (!src || !out) { console.error('usage: node transform.mjs <rows.ndjson.gz> <out-dir> [--sample N] [--pins a,b]'); process.exit(1); }
  const opt = (k) => (rest.includes(k) ? rest[rest.indexOf(k) + 1] : null);
  const manifest = await (await fetch(MANIFEST_URL)).json();
  const cid = (name) => manifest[name]?.ipfsCid ?? (() => { throw new Error(`data group ${name} not in manifest`); })();
  const groups = { seed: cid('Seed'), county: cid('County') };

  rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
  const unmapped = { property_class: {} };
  const stats = { properties: 0, input_rows: 0, owner_kinds: {}, situs_source: {}, deeds_per_property: {}, geometries_per_property: {}, merged_attribute_differences: {}, unknown_city_codes: {} };
  const written = new Set();
  const emit = (rec) => {
    if (!rec.appraisal?.request_url) throw new Error(`account ${rec.account} has no captured request_url`);
    const id = pad(rec.account);
    if (written.has(id)) throw new Error(`identifier ${id} produced twice`);
    written.add(id);
    const { files, stats: s, diffs } = transformRecord(rec, id, groups, unmapped);
    stats.properties++;
    tally(stats.owner_kinds, s.owner); tally(stats.situs_source, s.situs); tally(stats.deeds_per_property, s.deeds); tally(stats.geometries_per_property, Math.min(s.geometries, 5));
    if (s.unknown_city_code) tally(stats.unknown_city_codes, s.unknown_city_code);
    for (const k of new Set(diffs)) tally(stats.merged_attribute_differences, k);
    const dir = `${out}/${id}/data`;
    mkdirSync(dir, { recursive: true });
    for (const [f, v] of Object.entries(files)) writeFileSync(`${dir}/${f}`, JSON.stringify(v, null, 2) + '\n');
  };
  const pins = opt('--pins') ? new Set(opt('--pins').split(',').map(pad)) : null;
  const sampleN = opt('--sample') ? Number(opt('--sample')) : null;
  const kept = []; const buckets = new Map();
  for await (const rec of readRows(src)) {
    stats.input_rows++;
    if (sampleN) { const k = sampleKey(rec); const b = buckets.get(k) ?? buckets.set(k, []).get(k); if (b.length < sampleN) b.push(rec); if (pins?.has(pad(rec.account))) kept.push(rec); }
    else if (pins) { if (pins.has(pad(rec.account))) kept.push(rec); }
    else emit(rec);
  }
  if (sampleN || pins) for (const r of new Set([...(sampleN ? pickSample(buckets, sampleN) : []), ...(pins ? kept.filter((r) => pins.has(pad(r.account))) : [])])) emit(r);
  console.log(JSON.stringify({ source: src, ...stats, unmapped_property_class: unmapped.property_class, seed_group: groups.seed, county_group: groups.county }));
}
