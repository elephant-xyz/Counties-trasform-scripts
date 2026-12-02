#!/usr/bin/env node
// Harris County, TX: HCAD public data -> lexicon per-property directories
// (output contract: team kit build-county-transform/reference/output-contract.md).
//
// Source: repair/harris-tx/fetch.mjs downloads the Harris Central Appraisal District public data
// files, each with a receipt holding the exact GET that returned it:
//   https://download.hcad.org/data/CAMA/2026/Real_acct_owner.zip  -> real_acct.txt (one row per
//       real property account: site address, state class, legal description, values, areas)
//   https://download.hcad.org/data/GIS/Parcels.zip                -> Parcels.gdb (parcel polygons
//       keyed by HCAD_NUM), read and reprojected to WGS84 by repair/harris-tx/prepare-parcels.py
// Every entity's source_http_request is the GET of the file its fields come from (read from the
// receipt, never rebuilt): property, parcel, address, lot and tax from Real_acct_owner.zip;
// geometry from Parcels.zip. request_identifier is the 13-digit HCAD account number.
//
// Identity: one property per real_acct.txt row (account numbers are unique in the 2026 file).
// Geometry: every GIS feature whose HCAD_NUM is the account, one geometry per outer ring (holes
// have no lexicon home). Accounts with no polygon of their own (mostly condo units and other
// "stacked" accounts carried under one LOWPARCELID polygon, mobile homes on land owned by others,
// minerals and utilities) get no geometry; polygons with no account number are not properties.
//
// Data groups: Seed (address -> parcel, by transforms/engine.mjs propertyCore) and County. Mailing
// address, deeds, permits and building detail are not written; see findings.md.
//
// Owners (2026-11-24, user-approved owner republish): the owner of record from owners.txt (same
// Real_acct_owner.zip, so the same source request), NOT real_acct.txt `mailto` (the mailing name,
// not always the owner). Modeled as the Florida statewide transform does: every owner line of the
// account (ln_num order) parsed by its owner() into a person (first owner of the line, "LAST FIRST
// MIDDLE" as HCAD writes it) or a company (organisation words), all linked to one undated
// sales_history of the property (sales_history_has_person / sales_history_has_company). The same
// parsed owner twice is written once. A confidentiality mask (fl-statewide isMask) and lines that do
// not parse as a name (digits, single words) are not written. pct_own and aka have no lexicon home.
// No mailing address is attached: HCAD's mailing block belongs to `mailto`, not to the owner.
//
// Deeds (2026-11-26, "Harris with deeds"): deeds.txt from the same Real_acct_owner.zip (acct, dos =
// date of sale, clerk_yr, clerk_id = Harris County Clerk instrument / film code, deed_id = HCAD's
// sequence). One dated sales_history + one deed (instrument_number = clerk_id) per distinct
// (dos, clerk_id) of the account, oldest first. Texas is a non-disclosure state: no price. The owners
// of record are linked to the latest dated transfer (the deed that vested them, as the Dallas
// transform does); an account with owners but no usable deed keeps the one undated sales_history.
// Rows skipped: unparseable or future dates, exact duplicates of (dos, clerk_id).
//
// Usage: node transform.mjs <source/full dir> <out-dir> [--sample N] [--accts a,b,c]
import { createReadStream, readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { createGunzip } from 'node:zlib';
import { createInterface } from 'node:readline';
import { link, propertyCore } from '../engine.mjs';
import { owner as parseOwner, isMask } from '../fl-statewide/transform.mjs';

const MANIFEST_URL = 'https://lexicon.elephant.xyz/api/manifest';

// A static file GET: the URL as recorded in the receipt, no query string.
export function sourceRequest(url) {
  const u = new URL(url);
  if (u.search) throw new Error(`unexpected query string in ${url}`);
  return { method: 'GET', url: `${u.origin}${u.pathname}` };
}

const str = (v) => (v == null ? null : String(v).replace(/\s+/g, ' ').trim() || null);
const num = (v) => { const s = str(v); return s == null || !Number.isFinite(Number(s)) ? null : Number(s); };

// state_class (desc_r_01_state_class.txt) -> property fields. Every code in the file is listed.
const VACANT = { property_type: 'VacantLand', build_status: 'VacantLand' };
export const STATE_CLASS = {
  A1: { property_type: 'SingleFamily', property_usage_type: 'Residential' }, // Residential, Single-Family
  A2: { property_type: 'MobileHome', property_usage_type: 'Residential', structure_form: 'MobileHome' }, // Mobile Homes
  A3: { property_type: 'MiscellaneousResidential', property_usage_type: 'Residential' }, // Auxiliary Buildings
  A4: { property_type: 'SingleFamily', property_usage_type: 'Residential', structure_form: 'SingleFamilySemiDetached' }, // 1/2 Duplex
  B1: { property_type: 'MultipleFamily', property_usage_type: 'Residential' }, // Multi-Family
  B2: { property_type: 'Duplex', property_usage_type: 'Residential', structure_form: 'Duplex', number_of_units: 2, number_of_units_type: 'Two' },
  B3: { property_type: '3Units', property_usage_type: 'Residential', structure_form: 'Triplex', number_of_units: 3, number_of_units_type: 'Three' },
  B4: { property_type: 'MultipleFamily', property_usage_type: 'Residential' }, // Four- or More-Family
  C1: { ...VACANT }, // Vacant Lots/Tracts (In City)
  C2: { ...VACANT, property_usage_type: 'Commercial' }, // Vacant Commercial
  C3: { ...VACANT }, // Vacant Lots/Tracts (Not in City)
  '1D': { property_type: 'LandParcel', property_usage_type: 'Agricultural' }, // Qualified Agricultural Land
  '1D1': { property_type: 'LandParcel', property_usage_type: 'Agricultural' },
  TMBR: { property_type: 'LandParcel', property_usage_type: 'TimberLand' }, // Qualified Ag (timber)
  D2: { property_type: 'LandParcel', property_usage_type: 'Agricultural' }, // Unqualified Agricultural Land
  E1: { property_type: 'LandParcel', property_usage_type: 'Agricultural' }, // Farm & Ranch Improved
  F1: { property_type: 'LandParcel', property_usage_type: 'Commercial' },
  F2: { property_type: 'LandParcel', property_usage_type: 'Industrial' },
  G1: { property_type: 'LandParcel', ownership_estate_type: 'SubsurfaceRights' }, // Minerals
  G2: { property_type: 'LandParcel', ownership_estate_type: 'SubsurfaceRights' }, // Other Mineral Reserves
  HH: { property_type: 'LandParcel', property_usage_type: 'ReferenceParcel' }, // Subdivision Header
  J1: { property_type: 'LandParcel', property_usage_type: 'Utility' }, // Utility Water Systems
  J2: { property_type: 'LandParcel', property_usage_type: 'Utility' }, // Gas Companies
  J3: { property_type: 'LandParcel', property_usage_type: 'Utility' }, // Electric Companies
  J4: { property_type: 'LandParcel', property_usage_type: 'TelecommunicationsFacility' }, // Telephone Companies
  J5: { property_type: 'LandParcel', property_usage_type: 'Railroad' },
  J6: { property_type: 'LandParcel', property_usage_type: 'Utility' }, // Pipelines
  M3: { property_type: 'MobileHome', property_usage_type: 'Residential', structure_form: 'MobileHome' }, // Personal Prop. Mobile Home
  O1: { ...VACANT, property_usage_type: 'Residential' }, // Inventory Vacant (developer lots)
  O2: { property_type: 'LandParcel', property_usage_type: 'Residential' }, // Inventory Improved
  U0: { property_type: 'LandParcel', property_usage_type: 'Unknown' },
  X1: { property_type: 'LandParcel', property_usage_type: 'GovernmentProperty' }, // Exempt (Government)
  X2: { property_type: 'LandParcel', property_usage_type: 'NonProfitCharity' }, // Exempt (Charitable)
  X3: { property_type: 'LandParcel', property_usage_type: 'Church' }, // Exempt (Religious)
  X4: { property_type: 'LandParcel', property_usage_type: 'MortuaryCemetery' }, // Exempt (Cemetery)
  X7: { property_type: 'LandParcel' }, // Exempt (Historical)
  XG: { property_type: 'LandParcel', property_usage_type: 'NonProfitCharity' }, // Primarily Performing Charitable Functions
  XJ: { property_type: 'LandParcel', property_usage_type: 'PrivateSchool' }, // Private Schools
  XR: { property_type: 'LandParcel', property_usage_type: 'Utility' }, // Nonprofit Water or Wastewater Corporations
  Z0: { ...VACANT, property_type: 'Condominium', ownership_estate_type: 'Condominium' }, // Condo - Without Improvements
  Z1: { property_type: 'Condominium', property_usage_type: 'Residential', ownership_estate_type: 'Condominium' }, // Apartment Conversion
  Z2: { property_type: 'Townhouse', property_usage_type: 'Residential', structure_form: 'TownhouseRowhouse' }, // Fee Simple Townhouse
  Z3: { property_type: 'Townhouse', property_usage_type: 'Residential', structure_form: 'TownhouseRowhouse', ownership_estate_type: 'Condominium' },
  Z4: { property_type: 'Condominium', property_usage_type: 'Residential', structure_form: 'ApartmentUnit', ownership_estate_type: 'Condominium' },
  Z5: { property_type: 'Condominium', property_usage_type: 'Residential', structure_form: 'ApartmentUnit', ownership_estate_type: 'Condominium' },
};
// Other X* exemption classes (XA, XD, XE, XF, XH, XI, XL, XU, XV ...) carry no usage of their own.
const RESIDENTIAL = /^(A|B|Z[1-5]|M3|E1|O2)/;

export function classify(a) {
  const sc = str(a.state_class);
  const m = sc ? STATE_CLASS[sc] : null;
  const out = { property_type: 'LandParcel', property_usage_type: null, ...(m ?? {}) };
  const improved = num(a.bld_val) > 0 || num(a.bld_ar) > 0;
  if (improved && out.build_status === 'VacantLand') delete out.build_status; // a "vacant" class with a building: say nothing
  else if (improved && !out.build_status) out.build_status = 'Improved';
  return { fields: out, unmapped: sc && !m ? sc : null };
}

const LOT_NULLS = ['lot_length_feet', 'lot_width_feet', 'landscaping_features', 'view', 'fencing_type', 'fence_height', 'fence_length', 'driveway_material', 'driveway_condition', 'lot_condition_issues'];
const nulls = (keys) => Object.fromEntries(keys.map((k) => [k, null]));

// HCAD writes people "LAST FIRST MIDDLE" with no comma, up to 50 characters (no 33-character cut as
// in the Florida roll), so the Florida parser's cut-word rule must not fire: a trailing " &" makes
// the name look like several owners, which leaves the first owner's text unchanged.
// Texas organisation words the Florida list lacks (sample 2026-11-24: SHELDON ROAD MUD, AHR BROTHERS,
// WILLIAM MICHAEL R PRTSP were read as people): such a name is a company, kept as written.
const OWNER_STYLE = { comma: false, order: 'LAST FIRST' };
const TX_ORG = /\b(MUD|M U D|WCID|FWSD|ISD|PUD|LID|BROTHERS|BROS|PRTSP|PTNSH|PTSHP|PTNRS|PRTNRS|PARTNERSHIP|ASSOCS?|HMOWNRS|HOMEOWNER|CORPORATIO?N?|CORP|SUPPLY|INVESTMENT|LLLP)\b/;
export function harrisOwner(name) {
  const n = str(name);
  if (!n) return { why: 'blank' };
  if (isMask(n)) return { why: 'mask' };
  if (/^(CURRENT OWNER|UNKNOWN OWNERS?|OWNER UNKNOWN|NO OWNER|OWNER|UNKNOWN)$/i.test(n)) return { why: 'unparsed' }; // a placeholder, not a name
  if (TX_ORG.test(n.toUpperCase())) return { o: { kind: 'company', name: n } };
  const o = parseOwner(n.length >= 33 ? `${n} &` : n, OWNER_STYLE);
  if (o?.kind === 'company') o.name = n; // never the " &" added above
  return o ? { o } : { why: 'unparsed' };
}

/** a: real_acct row as an object; geoms: GIS features of this account; owners: owners.txt names in ln_num order. */
export function transformAccount(a, geoms, req, groups, owners = [], deeds = []) {
  const id = str(a.acct);
  const base = { source_http_request: req.acct, request_identifier: id };
  const files = {}; const county = {}; const seed = {};
  const rel = (name, from, to) => { files[name] = { from: link(from), to: link(to) }; return link(name); };

  const { fields, unmapped } = classify(a);
  const yr = num(a.yr_impr);
  const bldAr = num(a.bld_ar);
  const sc = str(a.state_class) ?? '';
  const legal = [a.lgl_1, a.lgl_2, a.lgl_3, a.lgl_4].map(str).filter(Boolean).join(' ') || null;

  // Site address: kept only when HCAD gives a street number; "0 <STREET>" (no situs number) and
  // blank situs rows keep a null address (the engine still writes the record for the Seed).
  const strNum = str(a.str_num);
  const site1 = str(a.site_addr_1), city = str(a.site_addr_2), zip = str(a.site_addr_3);
  const hasStreet = !!(site1 && strNum && strNum !== '0' && !/^0\b/.test(site1));
  const unit = str(a.str_unit);
  propertyCore({
    files, seed, county, base, parcelId: id,
    property: {
      ...fields,
      property_legal_description_text: legal,
      ...(yr != null && yr >= 1700 && yr <= 2100 ? { property_structure_built_year: yr } : {}),
      ...(bldAr != null && bldAr >= 10 ? { area_under_air: String(Math.round(bldAr)), ...(RESIDENTIAL.test(sc) ? { livable_floor_area: String(Math.round(bldAr)) } : {}) } : {}),
    },
    address: hasStreet ? {
      unnormalized_address: [site1, city, ['TX', zip && /^\d{5}$/.test(zip) ? zip : null].filter(Boolean).join(' ')].filter(Boolean).join(', '),
      ...(city && /^[A-Z\s\-']+$/.test(city) ? { city_name: city } : {}),
      ...(zip && /^\d{5}$/.test(zip) ? { postal_code: zip } : {}),
      state_code: 'TX', country_code: 'US',
      ...(unit ? { unit_identifier: unit } : {}),
    } : {},
  });

  // lot: total land area (sq ft) and acreage from the account.
  const sqft = num(a.land_ar), acres = num(a.acreage);
  if ((sqft != null && sqft > 0) || (acres != null && acres > 0)) {
    const ac = acres != null && acres > 0 ? acres : sqft / 43560;
    files['lot.json'] = {
      ...base, ...nulls(LOT_NULLS),
      lot_area_sqft: sqft != null && sqft > 0 ? Math.round(sqft) : null,
      lot_size_acre: Math.round(ac * 1e6) / 1e6,
      lot_type: ac > 0.25 ? 'GreaterThanOneQuarterAcre' : 'LessThanOrEqualToOneQuarterAcre',
    };
    county.property_has_lot = rel('relationship_property_lot.json', 'property.json', 'lot.json');
  }

  // tax: 2026 certified roll values of the account.
  const ty = num(a.yr);
  const land = num(a.land_val), bld = num(a.bld_val), mkt = num(a.tot_mkt_val), asd = num(a.assessed_val), ag = num(a.ag_val), rcn = num(a.tot_rcn_val);
  if (ty != null && (land != null || bld != null || mkt != null || asd != null)) {
    files['tax_1.json'] = {
      ...base, tax_year: ty,
      property_land_amount: land, property_building_amount: bld,
      ...(mkt != null ? { property_market_value_amount: mkt } : {}),
      ...(asd != null ? { property_assessed_value_amount: asd } : {}),
      ...(ag != null && ag > 0 ? { agricultural_valuation_amount: ag } : {}),
      ...(rcn != null && rcn > 0 ? { building_replacement_cost_amount: rcn } : {}),
      monthly_tax_amount: null, period_start_date: null, period_end_date: null,
    };
    county.property_has_tax = [rel('relationship_property_tax_1.json', 'property.json', 'tax_1.json')];
  }

  // owners of record (owners.txt): one undated sales_history, one person/company per distinct owner
  const ownerStats = { written: 0, person: 0, company: 0, mask: 0, unparsed: 0, blank: 0 };
  const kept = []; const seenOwner = new Set();
  for (const name of owners) {
    const r = harrisOwner(name);
    if (!r.o) { ownerStats[r.why]++; continue; }
    const key = JSON.stringify(r.o);
    if (seenOwner.has(key)) continue;
    seenOwner.add(key); kept.push(r.o);
  }
  // dated transfers (deeds.txt), oldest first; the owners hang on the latest one
  const sales = []; const deedLinks = [];
  deeds.forEach((d, i) => {
    const n = i + 1;
    files[`sales_history_${n}.json`] = { ...base, ownership_transfer_date: d.date };
    sales.push(rel(`relationship_property_sales_history_${n}.json`, 'property.json', `sales_history_${n}.json`));
    if (d.clerk_id) {
      files[`deed_${n}.json`] = { ...base, instrument_number: d.clerk_id };
      deedLinks.push(rel(`relationship_sales_history_deed_${n}.json`, `sales_history_${n}.json`, `deed_${n}.json`));
    }
  });
  if (!deeds.length && kept.length) {
    files['sales_history_1.json'] = { ...base, ownership_transfer_date: null };
    sales.push(rel('relationship_property_sales_history_1.json', 'property.json', 'sales_history_1.json'));
  }
  if (sales.length) county.property_has_sales_history = sales;
  if (deedLinks.length) county.sales_history_has_deed = deedLinks;
  const ownerSale = `sales_history_${Math.max(deeds.length, 1)}`;
  if (kept.length) {
    const n = { person: 0, company: 0 };
    for (const o of kept) {
      const f = `${o.kind}_${++n[o.kind]}.json`;
      files[f] = o.kind === 'company'
        ? { ...base, name: o.name, sunbiz_document_number: null }
        : { ...base, first_name: o.first_name, last_name: o.last_name, middle_name: o.middle_name, prefix_name: null,
            suffix_name: o.suffix_name, birth_date: null, us_citizenship_status: null, veteran_status: null };
      (county[`sales_history_has_${o.kind}`] ??= []).push(rel(`relationship_${ownerSale}_${f}`, `${ownerSale}.json`, f));
      ownerStats.written++; ownerStats[o.kind]++;
    }
  }

  // geometry: one per outer ring of every GIS feature of this account (Parcels.zip request).
  const gbase = { source_http_request: req.parcels, request_identifier: id };
  const polys = [];
  for (const g of geoms) for (const ring of g.polygons) if (ring.length >= 4) polys.push(ring.map(([lon, lat]) => ({ latitude: lat, longitude: lon })));
  if (polys.length) {
    county.parcel_has_geometry = polys.map((polygon, i) => {
      files[`geometry_${i + 1}.json`] = { ...gbase, polygon };
      return rel(`relationship_parcel_geometry_${i + 1}.json`, 'parcel.json', `geometry_${i + 1}.json`);
    });
  }

  files[`${groups.seed}.json`] = { label: 'Seed', relationships: seed };
  files[`${groups.county}.json`] = { label: 'County', relationships: county };
  return { files, unmapped, geometries: polys.length, features: geoms.length, hasStreet, zeroNumber: !!site1 && !hasStreet, ownerStats };
}

// real_acct.txt: tab-separated, header row, latin1. One known malformed row has a tab inside
// `mailto` (72 fields); fields 2+3 are rejoined, which is checked against the state class position.
export async function* readAccounts(file) {
  const rl = createInterface({ input: createReadStream(file, { encoding: 'latin1' }), crlfDelay: Infinity });
  let head = null; let line = 0;
  for await (const l of rl) {
    line++;
    if (!head) { head = l.split('\t').map((s) => s.trim()); continue; }
    if (!l) continue;
    let r = l.split('\t');
    if (r.length === head.length + 1) r = [r[0], r[1], `${r[2]} ${r[3]}`, ...r.slice(4)];
    if (r.length !== head.length) throw new Error(`real_acct.txt line ${line}: ${r.length} fields, expected ${head.length}`);
    const o = Object.fromEntries(head.map((h, i) => [h, r[i]]));
    if (!/^\d{13}$/.test(o.acct.trim()) || o.yr.trim() !== '2026' && !/^\d{4}$/.test(o.yr.trim())) throw new Error(`real_acct.txt line ${line}: bad acct/yr ${o.acct}/${o.yr}`);
    if (str(o.site_addr_3) && !/^\d{5}/.test(str(o.site_addr_3))) throw new Error(`real_acct.txt line ${line}: misaligned row (zip ${o.site_addr_3})`);
    yield o;
  }
}

/** owners.txt (tab-separated, header acct ln_num name aka pct_own, latin1) -> Map acct -> names in ln_num order. */
export async function readOwners(file) {
  const rl = createInterface({ input: createReadStream(file, { encoding: 'latin1' }), crlfDelay: Infinity });
  const by = new Map(); let head = null; let line = 0;
  for await (const l of rl) {
    line++;
    if (!head) { head = l.split('\t').map((x) => x.trim()); if (head.join() !== 'acct,ln_num,name,aka,pct_own') throw new Error(`owners.txt header ${head.join()}`); continue; }
    if (!l) continue;
    const r = l.split('\t');
    if (r.length !== 5 || !/^\d{13}$/.test(r[0].trim()) || !/^\d+$/.test(r[1].trim())) throw new Error(`owners.txt line ${line}: malformed`);
    const arr = by.get(r[0].trim()) ?? by.set(r[0].trim(), []).get(r[0].trim());
    arr.push([Number(r[1]), r[2]]);
  }
  for (const [k, arr] of by) by.set(k, arr.sort((x, y) => x[0] - y[0]).map(([, n]) => n));
  return by;
}

/** deeds.txt (tab-separated, header acct dos clerk_yr clerk_id deed_id, latin1) -> { by: Map acct -> [{date, clerk_id}] oldest first, skipped }. */
export async function readDeeds(file, today = new Date().toISOString().slice(0, 10)) {
  const rl = createInterface({ input: createReadStream(file, { encoding: 'latin1' }), crlfDelay: Infinity });
  const by = new Map(); let head = null; let line = 0;
  const skipped = { bad_date: 0, future_date: 0, duplicate: 0 }; let rows = 0;
  for await (const l of rl) {
    line++;
    if (!head) { head = l.split('\t').map((x) => x.trim()); if (head.join() !== 'acct,dos,clerk_yr,clerk_id,deed_id') throw new Error(`deeds.txt header ${head.join()}`); continue; }
    if (!l) continue;
    const r = l.split('\t');
    if (r.length !== 5 || !/^\d{13}$/.test(r[0].trim())) throw new Error(`deeds.txt line ${line}: malformed`);
    rows++;
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(r[1].trim());
    const date = m ? `${m[3]}-${m[1]}-${m[2]}` : null;
    const ok = date && +m[1] >= 1 && +m[1] <= 12 && +m[2] >= 1 && +m[2] <= 31 && +m[3] >= 1800 && !Number.isNaN(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
    if (!ok) { skipped.bad_date++; continue; }
    if (date > today) { skipped.future_date++; continue; }
    const acct = r[0].trim(); const clerk_id = str(r[3]);
    const arr = by.get(acct) ?? by.set(acct, []).get(acct);
    if (arr.some((d) => d.date === date && d.clerk_id === clerk_id)) { skipped.duplicate++; continue; }
    arr.push({ date, clerk_id, seq: Number(r[4]) || 0 });
  }
  for (const [k, arr] of by) by.set(k, arr.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : x.seq - y.seq)).map(({ date, clerk_id }) => ({ date, clerk_id })));
  return { by, rows, skipped };
}

async function* readParcels(file) {
  const rl = createInterface({ input: createReadStream(file).pipe(createGunzip()), crlfDelay: Infinity });
  for await (const l of rl) if (l) yield JSON.parse(l);
}

// Varied sample, deterministic: strata = state class x address kind x geometry count (0/1/2+) x
// lot present; largest and rarest strata alternately, then cycle.
function pickSample(items, n) {
  const strata = new Map();
  for (const it of items) (strata.get(it.key) ?? strata.set(it.key, []).get(it.key)).push(it);
  const bySize = [...strata.values()].sort((x, y) => y.length - x.length);
  const lists = [];
  for (let i = 0, j = bySize.length - 1; i <= j; i++, j--) { lists.push(bySize[i]); if (i !== j) lists.push(bySize[j]); }
  const out = [];
  for (let i = 0; out.length < n && lists.some((l) => l.length > i); i++) for (const l of lists) if (l[i] && out.length < n) out.push(l[i]);
  return out;
}

if (process.argv[1] === import.meta.filename) {
  const [src, out, ...rest] = process.argv.slice(2);
  if (!src || !out) { console.error('usage: node transform.mjs <source dir> <out-dir> [--sample N] [--accts a,b]'); process.exit(1); }
  const opt = (k) => (rest.includes(k) ? rest[rest.indexOf(k) + 1] : null);
  const sampleN = opt('--sample') ? Number(opt('--sample')) : null;
  const accts = opt('--accts') ? new Set(opt('--accts').split(',')) : null;
  // --part k/N: only roll rows [floor((k-1)*R/N), floor(k*R/N)) of the R = --rows input rows (contiguous, roll order),
  // so N part CARs merged in part order (repair/merge-county-cars.mjs) keep the property order of one run.
  // --flat: write each property's files directly in <out>/<id>/ (the layout elephant-cli 2 hashes), not under data/.
  const part = opt('--part') ? opt('--part').split('/').map(Number) : null;
  const totalRows = opt('--rows') ? Number(opt('--rows')) : null;
  if (part && !(part[0] >= 1 && part[0] <= part[1] && totalRows > 0)) throw new Error('--part k/N needs 1<=k<=N and --rows <input rows>');
  const lo = part ? Math.floor(((part[0] - 1) * totalRows) / part[1]) : 0;
  const hi = part ? Math.floor((part[0] * totalRows) / part[1]) : Infinity;
  const flatOut = rest.includes('--flat');

  const manifest = await (await fetch(MANIFEST_URL)).json();
  const cid = (name) => manifest[name]?.ipfsCid ?? (() => { throw new Error(`data group ${name} not in manifest`); })();
  const groups = { seed: cid('Seed'), county: cid('County') };
  const receipt = (name) => JSON.parse(readFileSync(`${src}/zip/${name}.receipt.json`, 'utf8'));
  const ra = receipt('Real_acct_owner.zip'), pa = receipt('Parcels.zip');
  const req = { acct: sourceRequest(ra.request.url), parcels: sourceRequest(pa.request.url) };
  const psum = JSON.parse(readFileSync(`${src}/parcels.summary.json`, 'utf8'));
  if (psum.source_sha256 !== pa.sha256) throw new Error('parcels.ndjson.gz was not prepared from the Parcels.zip in the receipt');

  // GIS features grouped by account. The geodatabase is in account order except for a few rows;
  // features are held in memory only by account key -> polygons (compact arrays).
  const byAcct = new Map(); let gisRows = 0, gisNoNum = 0;
  for await (const p of readParcels(`${src}/parcels.ndjson.gz`)) {
    gisRows++;
    if (!p.hcad_num || !/^\d{13}$/.test(p.hcad_num)) { gisNoNum++; continue; }
    const arr = byAcct.get(p.hcad_num); const g = { fid: p.fid, polygons: p.polygons };
    if (arr) arr.push(g); else byAcct.set(p.hcad_num, [g]);
  }

  const ownersBy = await readOwners(`${src}/Real_acct_owner/owners.txt`);
  const deedsRead = await readDeeds(`${src}/Real_acct_owner/deeds.txt`);
  const deedTotals = { rows: deedsRead.rows, skipped: deedsRead.skipped, accounts_in_file: deedsRead.by.size, accounts_with_dated_sale: 0, sales_written: 0, deeds_written: 0, deed_accounts_not_in_roll: 0 };
  const ownerTotals = { accounts_with_owner: 0, owner_lines: 0, written: 0, person: 0, company: 0, mask: 0, unparsed: 0, blank: 0, opendoor_entities: 0 };

  rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
  const stats = { properties: 0, with_geometry: 0, geometries: 0, multi_feature_accounts: 0, address_written: 0, address_zero_number: 0, address_blank: 0, lot: 0, tax: 0, unmapped_state_class: {}, by_state_class: {} };
  const seen = new Set();
  const emit = (a, geoms) => {
    const id = str(a.acct);
    if (seen.has(id)) throw new Error(`account ${id} twice`); seen.add(id);
    const names = ownersBy.get(id) ?? [];
    const ds = deedsRead.by.get(id) ?? [];
    const r = transformAccount(a, geoms, req, groups, names, ds);
    if (ds.length) { deedTotals.accounts_with_dated_sale++; deedTotals.sales_written += ds.length; deedTotals.deeds_written += ds.filter((d) => d.clerk_id).length; }
    stats.properties++;
    ownerTotals.owner_lines += names.length;
    for (const [k, v] of Object.entries(r.ownerStats)) ownerTotals[k] += v;
    if (r.ownerStats.written) ownerTotals.accounts_with_owner++;
    for (const [f, v] of Object.entries(r.files)) if (/^company_\d+\.json$/.test(f) && /OPENDOOR/i.test(v.name)) ownerTotals.opendoor_entities++;
    if (r.geometries) { stats.with_geometry++; stats.geometries += r.geometries; }
    if (r.features > 1) stats.multi_feature_accounts++;
    if (r.hasStreet) stats.address_written++; else if (r.zeroNumber) stats.address_zero_number++; else stats.address_blank++;
    if (r.files['lot.json']) stats.lot++;
    if (r.files['tax_1.json']) stats.tax++;
    const sc = str(a.state_class) ?? '(blank)'; stats.by_state_class[sc] = (stats.by_state_class[sc] ?? 0) + 1;
    if (r.unmapped) stats.unmapped_state_class[r.unmapped] = (stats.unmapped_state_class[r.unmapped] ?? 0) + 1;
    const dir = flatOut ? `${out}/${id}` : `${out}/${id}/data`; mkdirSync(dir, { recursive: true });
    for (const [f, v] of Object.entries(r.files)) writeFileSync(`${dir}/${f}`, JSON.stringify(v, null, 2) + '\n');
  };

  let inputRows = 0; const kept = []; const used = new Set();
  for await (const a of readAccounts(`${src}/Real_acct_owner/real_acct.txt`)) {
    inputRows++;
    if (part && (inputRows - 1 < lo || inputRows - 1 >= hi)) continue;
    const id = str(a.acct); const geoms = byAcct.get(id) ?? []; if (geoms.length) used.add(id);
    if (sampleN || accts) {
      if (accts?.has(id)) kept.push({ a, geoms, named: true, key: '' });
      else if (sampleN) {
        const sqft = num(a.land_ar);
        const key = [str(a.state_class), str(a.str_num) === '0' ? 'zero' : str(a.site_addr_1) ? 'addr' : 'none', Math.min(geoms.length, 2), geoms.some((g) => g.polygons.length > 1), sqft > 0].join('|');
        // keep at most 5 candidates per stratum, so sample mode stays small in memory
        const c = (kept.counts ??= new Map()); const k = c.get(key) ?? 0;
        if (k < 5) { c.set(key, k + 1); kept.push({ a, geoms, key }); }
      }
    } else emit(a, geoms);
  }
  if (sampleN || accts) {
    const named = kept.filter((k) => k.named);
    const varied = sampleN ? pickSample(kept.filter((k) => !k.named), sampleN) : [];
    for (const k of [...named, ...varied]) emit(k.a, k.geoms);
  }
  const gisAcctsNotInRoll = [...byAcct.keys()].filter((k) => !used.has(k));
  if (part && inputRows !== totalRows) throw new Error(`--rows ${totalRows} but real_acct.txt has ${inputRows} rows`);
  if (!sampleN && !accts && !part) deedTotals.deed_accounts_not_in_roll = [...deedsRead.by.keys()].filter((k) => !seen.has(k)).length;
  console.log(JSON.stringify({
    source: src, input_rows: inputRows, ...(part ? { part: `${part[0]}/${part[1]}`, part_rows: [lo, hi] } : {}), gis_rows: gisRows, gis_rows_without_account: gisNoNum,
    gis_accounts: byAcct.size, gis_accounts_not_in_roll: gisAcctsNotInRoll.length, gis_accounts_not_in_roll_examples: gisAcctsNotInRoll.slice(0, 10),
    ...stats, owners: ownerTotals, deeds: deedTotals, seed_group: groups.seed, county_group: groups.county,
  }));
}
