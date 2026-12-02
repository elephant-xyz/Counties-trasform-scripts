#!/usr/bin/env node
// Wake County, NC: mined county tax-parcel layer -> lexicon per-property directories
// (output contract: build-county-transform/reference/output-contract.md).
//
// Source: repair/wake-nc/source/rows.ndjson.gz, written by repair/wake-nc/fetch.mjs from
// https://maps.wakegov.com/arcgis/rest/services/Property/Parcels/MapServer/0 (Property). Each line is
// one parcel feature plus `source_url`, the exact page request (ArcGIS query with resultOffset,
// ordered by OBJECTID) that returned it, recorded when the request was made. That request is every
// entity's source_http_request; the parcel id (PIN_NUM) is the request_identifier.
//
// Data groups written: Seed (address -> parcel, built by transforms/engine.mjs) and County
// (property, address, parcel, lot, geometry, tax (current assessed values), structure (style),
// sales_history (last sale and the current owner's deed), deed (book/page), current owner as
// person/company, owner mailing address). Fields with no lexicon home are left out; see findings.
//
// Identity: PIN_NUM is unique and never null in the Nov 2026 layer (439,550 rows, 439,550 distinct).
// Should a repeated PIN appear, its rows are merged into one property (first row's attributes, one
// geometry per row citing that row's request); a blank PIN gets NOPIN-<OBJECTID>. Both are counted.
//
// Usage: node transform.mjs <rows.ndjson.gz> <out-dir> [--sample N | --pins a,b,c] [--assessor <dir> | --no-assessor]
//   --assessor defaults to the folder of <rows.ndjson.gz> when it holds RealEstData<date>.zip with a receipt;
//   --no-assessor writes the GIS rows only (the 2026-11-11 publication).
import { createReadStream, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { createGunzip } from 'node:zlib';
import { createInterface } from 'node:readline';
import { link, propertyCore } from '../engine.mjs';
// 2026-11-16: roll accounts with no GIS polygon (chiefly condominium units), see assessor.mjs.
// The GIS rows are transformed exactly as before; the additions are written after them.
import { loadAssessor, transformAssessor } from './assessor.mjs';
import path from 'node:path';

const MANIFEST_URL = 'https://lexicon.elephant.xyz/api/manifest';

// The captured request: ArcGIS query URL -> lexicon form (url has no query string).
export function sourceRequest(sourceUrl) {
  const u = new URL(sourceUrl);
  const mv = {};
  for (const [k, v] of u.searchParams) (mv[k] ??= []).push(v);
  return { method: 'GET', url: `${u.origin}${u.pathname}`, multiValueQueryString: mv };
}

const str = (v) => (v == null ? null : String(v).replace(/\s+/g, ' ').trim() || null);
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const money = (v) => (num(v) != null && v >= 0 ? Math.round(v * 100) / 100 : null);
const isoDate = (ms) => (num(ms) != null ? new Date(ms).toISOString().slice(0, 10) : null);
const titleCase = (s) => s.toLowerCase().replace(/(^|[ \-',.])([a-z])/g, (_, p, c) => p + c.toUpperCase());
const nulls = (keys) => Object.fromEntries(keys.map((k) => [k, null]));

export const UNMAPPED = { land_class: new Map(), type_use: new Map(), design_style: new Map() };
const tally = (m, k) => m.set(k, (m.get(k) ?? 0) + 1);

// LAND_CLASS_DECODE (Wake land class) -> property_usage_type. Vacant / Exempt / Part Exempt /
// Historic say nothing about use: left null (Exempt and Part Exempt are refined by TYPE_USE below).
export const LAND_USAGE = {
  'Residential Less Than 10 Acres': 'Residential',
  'Acres Greater Than 10 With House': 'Residential',
  'Acre With Improvement, No House': 'Residential',
  Apartment: 'Residential',
  'Condo Complex': 'Residential',
  'Manufactured Home': 'Residential',
  HOA: 'ResidentialCommonElementsAreas',
  Commercial: 'Commercial',
  Industrial: 'Industrial',
  Agriculture: 'Agricultural',
  Horticulture: 'Agricultural',
  Forestry: 'TimberLand',
  'Golf Course': 'GolfCourse',
  Cemetery: 'MortuaryCemetery',
  'Mobile Home Park': 'MobileHomePark',
  'State Assessed': 'Utility',
  'Water/Sewer System': 'Utility',
  'Retirement Home': 'Retirement',
  Condominium: 'Residential',
};
const LAND_NO_USAGE = new Set(['Vacant', 'EXEMPT', 'Part Exempt', 'Historic']);

// TYPE_USE_DECODE (building type-and-use of the main card) -> a more specific usage type, used when
// it is unambiguous; otherwise the land class decides.
export const TYPE_USAGE = {
  CHURCH: 'Church', 'OFC GROSS': 'OfficeBuilding', 'HR OFFC': 'OfficeBuilding',
  'MED OFC GROSS': 'MedicalOffice', RESTAURA: 'Restaurant', FASTFOOD: 'Restaurant', CAFETERI: 'Restaurant',
  'BANK BLD': 'FinancialInstitution', 'DI BANK': 'FinancialInstitution', WAREHSE: 'Warehouse', 'FLEX WHSE': 'Warehouse',
  'BULK/DIST': 'Warehouse', MINIWHSE: 'Warehouse', 'LT MANUF': 'LightManufacturing', MANUF: 'HeavyManufacturing',
  'CHEM PLN': 'HeavyManufacturing', 'NBHD S/C': 'ShoppingCenterCommunity', 'COMM S/C': 'ShoppingCenterCommunity',
  'REG MALL': 'ShoppingCenterRegional', 'SUPR MKT': 'Supermarket', 'DEPT STR': 'DepartmentStore',
  'CONV STORE': 'RetailStore', DRUGSTOR: 'RetailStore', 'DISC STR': 'RetailStore', 'BULK RET': 'RetailStore', 'STR BLDG': 'RetailStore',
  'SERV STA': 'ServiceStation', 'GAS ONLY': 'ServiceStation', 'CAR SALES': 'AutoSalesRepair', 'SER GARG': 'AutoSalesRepair',
  'SER GAR PREM': 'AutoSalesRepair', 'OIL CHG': 'AutoSalesRepair', 'SALE/SER': 'AutoSalesRepair',
  THEATRE: 'Theater', 'DRIVE-IN': 'Theater', BOWLING: 'Entertainment', SKATERNK: 'Entertainment', ARENA: 'Entertainment',
  'NURSG HM': 'SanitariumConvalescentHome', 'REST HM': 'HomesForAged',
  'H/M-LIMT': 'Hotel', 'H/M-ES': 'Hotel', 'H/M-FULL': 'Hotel', 'H/M-HR': 'Hotel', 'H/M-INDE': 'Hotel',
  FUNERAL: 'MortuaryCemetery', CLUB: 'ClubsLodges', 'BAR/CLUB': 'Entertainment', FRATRNTY: 'ClubsLodges', SORORITY: 'ClubsLodges',
  'TEL EXCH': 'TelecommunicationsFacility', 'POWER HS': 'Utility', 'TRK TERM': 'TransportationTerminal',
  'FIRE STA': 'GovernmentProperty', 'MUNC BLD': 'GovernmentProperty', 'POST OFC': 'GovernmentProperty',
  PRISON: 'GovernmentProperty', ARMORY: 'Military', LIBRARY: 'CulturalOrganization', MUSEUM: 'CulturalOrganization',
};

// Type-and-use codes with no single lexicon usage (public vs private unknown, or mixed use): the
// land class decides. Listed so only codes nobody has looked at are reported as unmapped.
const TYPE_LAND_DECIDES = new Set(['SNGL TEN', 'MULT TEN', 'CLUB HSE', 'BATH HSE', 'RES/BUS', 'RES CONV', 'WAND CW', 'AUTO CW',
  'GYM', 'DAY CARE', 'VET CLIN', 'STOR/OFC', 'STOR/APT', 'OFC/APT', 'ST/OFC/A', 'MUTFAM', 'GROUP HM', 'SCHOOL', 'HOSPITAL',
  'RESTROOM', 'O D PARK', 'HEALTH', 'JR DEPT', 'JR ANCH', 'STABLE', 'KENNEL', 'DORMTY', 'CONCESS', 'RESRMHSE', 'COMRMHSE',
  'RESEARCH', 'PUB PKDK', 'LABRATRY', 'SPECIAL WRITE-IN', 'CLINIC', 'PHARM', 'HANGAR', 'GUARDHSE', 'BIOLOGY']);

// TYPE_USE_DECODE -> property_type / structure_form / number_of_units_type (residential codes only).
const RES_TYPE = {
  SINGLFAM: { property_type: 'SingleFamily' },
  TWOFAM: { property_type: '2Units', structure_form: 'Duplex', number_of_units_type: 'Two' },
  THREEFAM: { property_type: '3Units', structure_form: 'Triplex', number_of_units_type: 'Three' },
  FOURFAM: { property_type: '4Units', structure_form: 'Quadplex', number_of_units_type: 'Four' },
  MOBILE: { property_type: 'MobileHome', structure_form: 'MobileHome' },
  PREFAB: { property_type: 'ManufacturedHousing', structure_form: 'ManufacturedHousing' },
  'GRDN APT': { property_type: 'Apartment' }, 'ELEV APT': { property_type: 'Apartment' },
  'THSE APT': { property_type: 'Apartment' }, STUDENT: { property_type: 'Apartment' },
};
// DESIGN_STYLE_DECODE -> property / structure fields (only unambiguous values).
const STYLE = {
  Townhouse: { property_type: 'Townhouse', structure_form: 'TownhouseRowhouse', attachment_type: 'Attached' },
  Duplex: { property_type: 'Duplex', structure_form: 'Duplex' },
  'MANUF MULTI': { property_type: 'ManufacturedHousingMultiWide', structure_form: 'ManufacturedHousingMultiWide' },
  'MANUF SNGL': { property_type: 'ManufacturedHousingSingleWide', structure_form: 'ManufacturedHousingSingleWide' },
  MODULAR: { property_type: 'Modular', structure_form: 'Modular' },
  Ranch: { architectural_style_type: 'Ranch' },
  Contemporary: { architectural_style_type: 'Contemporary' },
  Colonial: { architectural_style_type: 'Colonial' },
};
const STYLE_KNOWN_UNMAPPED = new Set(['Conventional', 'Condo', 'Cape', 'NONE', 'Split Level', 'Split Foyer', 'Conversion', 'Log', 'TINY']);

export function classify(p) {
  const land = str(p.LAND_CLASS_DECODE), use = str(p.TYPE_USE_DECODE), style = str(p.DESIGN_STYLE_DECODE);
  if (land && !LAND_USAGE[land] && !LAND_NO_USAGE.has(land)) tally(UNMAPPED.land_class, land);
  if (use && !TYPE_USAGE[use] && !RES_TYPE[use] && !TYPE_LAND_DECIDES.has(use)) tally(UNMAPPED.type_use, use);
  if (style && !STYLE[style] && !STYLE_KNOWN_UNMAPPED.has(style)) tally(UNMAPPED.design_style, style);
  const usage = TYPE_USAGE[use] ?? LAND_USAGE[land] ?? (RES_TYPE[use] ? 'Residential' : null);
  const out = { property_usage_type: usage, property_type: 'LandParcel', structure: {} };
  if (land === 'Vacant' || (!use && num(p.BLDG_VAL) === 0)) out.property_type = 'VacantLand';
  Object.assign(out, RES_TYPE[use] ?? {});
  if (land === 'HOA' && !use) out.property_type = 'ResidentialCommonElementsAreas';
  const s = STYLE[style] ?? {};
  if (s.property_type && (RES_TYPE[use] || !use)) out.property_type = s.property_type;
  if (s.structure_form && (RES_TYPE[use] || !use)) out.structure_form = s.structure_form;
  if (s.architectural_style_type) out.structure.architectural_style_type = s.architectural_style_type;
  if (s.attachment_type) out.structure.attachment_type = s.attachment_type;
  if (land === 'Vacant') out.build_status = 'VacantLand';
  else if (num(p.BLDG_VAL) > 0 || use) out.build_status = 'Improved';
  return out;
}

// OWNER -> company or person. Wake writes people as "LAST, FIRST [MIDDLE] [SUFFIX] [TRUSTEE]" and
// several owners as "LAST1, GIVEN1 LAST2, GIVEN2" (the next owner's last name ends the previous
// segment). A string with an organisation word (TRUSTEE alone does not count) or with no comma is a
// company; otherwise the first owner is a person. Anything else is not mapped (counted).
const ORG = /(^\d)|\b(L ?L ?C|INC|CORP|CORPORATION|CO|COMPANY|L ?P|LLP|LTD|TRUST|TR|TRS|BANK|ASSN|ASSOC|ASSOCIATES?|REALTY|HOLDINGS?|PROPERTIES|PROPERTY|DEVELOPMENT|DEV|MANAGEMENT|MGMT|GROUP|ENTERPRISES?|PARTNERS|PARTNERSHIP|CHURCH|TEMPLE|CONGREGATION|SOCIETY|FOUNDATION|AUTHORITY|DISTRICT|DIST|TOWN|VILLAGE|CITY|COUNTY|STATE|SCHOOL|UNIVERSITY|COLLEGE|HOSPITAL|CLUB|FUND|INSTITUTE|CENTER|RAILROAD|RAILWAY|DEPT|DEPARTMENT|ELECTRIC|GAS|WATER|TELEPHONE|CONDO|CONDOMINIUM|HOMEOWNERS|HOA|ESTATE|ESTATES|SERVICES?|SYSTEMS?|NATIONAL|AMERICA|AMERICAN|UNITED|USA|INTERNATIONAL|INTL|ET AL|MAINTENANCE|CIVIC|COMMUNITY|ASSOCIATION|CAROLINA|HOMES|BUILDERS|INVESTMENTS?|CAPITAL|VENTURES?|FUNDING|MINISTRIES|HEIRS|RENTALS?|LEASING|DST|UNKNOWN)\b/;
const NAME_TOKEN = /^[A-Z]+(['\-][A-Z]+)*$/;
const SUFFIX = { JR: 'Jr.', SR: 'Sr.', II: 'II', III: 'III', IV: 'IV' };
export function owner(raw) {
  const name = str(raw);
  if (!name) return null;
  const up = name.toUpperCase().replace(/\bTRUSTEES?\b/g, ' ').replace(/\s+/g, ' ').trim();
  if (ORG.test(up) || !up.includes(',')) return { kind: 'company', name };
  const segs = up.split(',').map((s) => s.trim()).filter(Boolean);
  if (segs.length < 2) return null;
  let suffix = null;
  const take = (x) => (SUFFIX[x] && !suffix ? ((suffix = SUFFIX[x]), false) : true);
  const last = segs[0].split(/\s+/).filter(take);
  const given = segs[1].replace(/[().]/g, '').split(/\s+/).filter(take);
  if (!last.length || last.length > 3 || !last.every((x) => NAME_TOKEN.test(x)) || !given.length || !given.every((x) => NAME_TOKEN.test(x))) return null;
  // Middle name only for a single-owner string: with several owners the tokens after the first
  // given name may be the next owner's last name.
  const middle = segs.length === 2 && given.length === 2 ? titleCase(given[1]) : null;
  return { kind: 'person', last_name: titleCase(last.join(' ')), first_name: titleCase(given[0]), middle_name: middle, suffix_name: suffix, owners: segs.length > 2 ? 'several' : 'one' };
}

// Outer ring of each polygon part -> lexicon polygon points.
function polygons(g) {
  if (!g?.coordinates) return [];
  const parts = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
  return parts.map((part) => part[0].map(([lon, lat]) => ({ latitude: lat, longitude: lon }))).filter((r) => r.length >= 3);
}

const LOT_NULLS = ['lot_length_feet', 'lot_width_feet', 'landscaping_features', 'view', 'fencing_type', 'fence_height',
  'fence_length', 'driveway_material', 'driveway_condition', 'lot_condition_issues'];
const STRUCTURE_NULLS = [
  'architectural_style_type', 'attachment_type', 'exterior_wall_material_primary', 'exterior_wall_material_secondary',
  'exterior_wall_condition', 'exterior_wall_insulation_type', 'flooring_material_primary', 'flooring_material_secondary',
  'subfloor_material', 'flooring_condition', 'interior_wall_structure_material', 'interior_wall_surface_material_primary',
  'interior_wall_surface_material_secondary', 'interior_wall_finish_primary', 'interior_wall_finish_secondary',
  'interior_wall_condition', 'roof_covering_material', 'roof_underlayment_type', 'roof_structure_material', 'roof_design_type',
  'roof_condition', 'roof_age_years', 'gutters_material', 'gutters_condition', 'roof_material_type', 'foundation_type',
  'foundation_material', 'foundation_waterproofing', 'foundation_condition', 'ceiling_structure_material',
  'ceiling_surface_material', 'ceiling_insulation_type', 'ceiling_height_average', 'ceiling_condition', 'exterior_door_material',
  'interior_door_material', 'window_frame_material', 'window_glazing_type', 'window_operation_type', 'window_screen_material',
  'primary_framing_material', 'secondary_framing_material', 'structural_damage_indicators',
];

/**
 * rowsOfPin: rows sharing one parcel id (normally one). id: unique identifier for this record.
 * groups: data-group root CIDs.
 */
export function transformRow(rowsOfPin, id, groups) {
  const row = rowsOfPin[0];
  const p = row.feature.properties;
  const base = { source_http_request: sourceRequest(row.source_url), request_identifier: id };
  const files = {};
  const county = {};
  const seed = {};
  const rel = (name, from, to) => { files[name] = { from: link(from), to: link(to) }; return link(name); };
  const stats = { owner: null, transfers: 0, deed: false };

  const cls = classify(p);
  const year = num(p.YEAR_BUILT);
  const heated = num(p.HEATEDAREA);
  const units = num(p.TOTUNITS);
  const street = str(p.SITE_ADDRESS), city = str(p.CITY_DECODE), zip = str(p.ZIPNUM);
  propertyCore({
    files, seed, county, base, parcelId: str(p.PIN_NUM) ?? id,
    property: {
      property_type: cls.property_type,
      property_legal_description_text: str(p.PROPDESC),
      ...(cls.property_usage_type ? { property_usage_type: cls.property_usage_type } : {}),
      ...(cls.build_status ? { build_status: cls.build_status } : {}),
      ...(cls.structure_form ? { structure_form: cls.structure_form } : {}),
      ...(cls.number_of_units_type ? { number_of_units_type: cls.number_of_units_type } : {}),
      ...(units != null && units > 0 && Number.isInteger(units) ? { number_of_units: units } : {}),
      ...(year != null && year >= 1700 && year <= 2100 ? { property_structure_built_year: year } : {}),
      ...(heated != null && heated >= 10 ? { livable_floor_area: String(Math.round(heated)) } : {}),
      ...(str(p.BILLING_CLASS_DECODE) === 'Life Estate' ? { ownership_estate_type: 'LifeEstate' } : {}),
      ...(str(p.LAND_CLASS_DECODE) === 'Historic' ? { historic_designation: true } : {}),
    },
    // An address-less parcel keeps unnormalized_address null (the engine still writes the address
    // so the Seed carries this record's own request). CITY_DECODE is the municipality the parcel
    // lies in (null = unincorporated), so it is the city only when present.
    address: {
      unnormalized_address: street ? [street, city, ['NC', zip].filter(Boolean).join(' ')].filter(Boolean).join(', ') : null,
      ...(street ? { state_code: 'NC', country_code: 'US' } : {}),
      ...(street && city && /^[A-Z\s\-']+$/.test(city) ? { city_name: city } : {}),
      ...(street && zip && /^\d{5}$/.test(zip) ? { postal_code: zip } : {}),
      ...(city ? { municipality_name: city } : {}),
    },
  });

  // lot: deed acres as recorded; lot area from the GIS polygon (SHAPE.AREA, NC State Plane feet).
  const acres = num(p.DEED_ACRES) > 0 ? Math.round(p.DEED_ACRES * 10000) / 10000 : null;
  const sqft = num(p['SHAPE.AREA']) > 0 ? Math.round(p['SHAPE.AREA']) : null;
  if (acres != null || sqft != null) {
    const sizeAcres = acres ?? sqft / 43560;
    files['lot.json'] = {
      ...base, ...nulls(LOT_NULLS),
      ...(acres != null ? { lot_size_acre: acres } : {}),
      lot_area_sqft: sqft && sqft >= 1 ? sqft : null,
      lot_type: sizeAcres > 0.25 ? 'GreaterThanOneQuarterAcre' : 'LessThanOrEqualToOneQuarterAcre',
    };
    county.property_has_lot = rel('relationship_property_lot.json', 'property.json', 'lot.json');
  }

  // geometry: each row of this parcel keeps its own polygon(s) and its own request.
  const geoms = []; const seenGeom = new Set();
  for (const r of rowsOfPin) {
    const rBase = { source_http_request: sourceRequest(r.source_url), request_identifier: id };
    for (const polygon of polygons(r.feature.geometry)) {
      const key = JSON.stringify([r.source_url, polygon]);
      if (seenGeom.has(key)) continue;
      seenGeom.add(key); geoms.push({ ...rBase, polygon });
    }
  }
  if (geoms.length) {
    county.parcel_has_geometry = geoms.map((g, i) => {
      files[`geometry_${i + 1}.json`] = g;
      return rel(`relationship_parcel_geometry_${i + 1}.json`, 'parcel.json', `geometry_${i + 1}.json`);
    });
  }

  // tax: current assessed values (the layer states no tax year; see findings).
  const total = money(p.TOTAL_VALUE_ASSD), land = money(p.LAND_VAL), bldg = money(p.BLDG_VAL);
  if (total != null || land != null || bldg != null) {
    files['tax_1.json'] = {
      ...base, tax_year: null,
      ...(total != null ? { property_assessed_value_amount: total } : {}),
      property_land_amount: land, property_building_amount: bldg,
      monthly_tax_amount: null, period_start_date: null, period_end_date: null,
    };
    county.property_has_tax = [rel('relationship_property_tax_1.json', 'property.json', 'tax_1.json')];
  }

  // structure: design style
  if (Object.keys(cls.structure).length) {
    files['structure.json'] = { ...base, ...nulls(STRUCTURE_NULLS), ...cls.structure };
    county.property_has_structure = rel('relationship_property_structure.json', 'property.json', 'structure.json');
  }

  // Transfers: the last sale (SALE_DATE, TOTSALPRICE) and the current owner's deed (DEED_DATE,
  // DEED_BOOK/PAGE). Same date -> one transfer carrying both. The current owner is linked to the
  // deed's transfer (the vesting deed), else to the sale, else to an undated transfer.
  const saleDate = isoDate(p.SALE_DATE), deedDate = isoDate(p.DEED_DATE);
  const price = money(p.TOTSALPRICE);
  const book = str(p.DEED_BOOK), page = str(p.DEED_PAGE);
  const hasDeed = !!(book && page && !/^0+$/.test(book));
  const transfers = [];
  if (saleDate) transfers.push({ date: saleDate, price: price > 0 ? price : null, deed: hasDeed && deedDate === saleDate });
  if (hasDeed && deedDate && deedDate !== saleDate) transfers.push({ date: deedDate, price: null, deed: true });
  const o = owner(p.OWNER);
  stats.owner = o?.kind ?? (str(p.OWNER) ? 'unparsed' : 'none');
  if (!transfers.length && (o || hasDeed)) transfers.push({ date: null, price: null, deed: hasDeed });
  transfers.sort((x, y) => (y.date ?? '').localeCompare(x.date ?? ''));
  const sales = []; const deeds = [];
  transfers.forEach((t, i) => {
    const n = i + 1;
    files[`sales_history_${n}.json`] = { ...base, ownership_transfer_date: t.date, ...(t.price != null ? { purchase_price_amount: t.price } : {}) };
    sales.push(rel(`relationship_property_sales_history_${n}.json`, 'property.json', `sales_history_${n}.json`));
    if (t.deed) {
      files[`deed_${n}.json`] = { ...base, book, page };
      deeds.push(rel(`relationship_sales_history_deed_${n}.json`, `sales_history_${n}.json`, `deed_${n}.json`));
      stats.deed = true;
    }
  });
  stats.transfers = transfers.length;
  if (sales.length) county.property_has_sales_history = sales;
  if (deeds.length) county.sales_history_has_deed = deeds;

  if (o && transfers.length) {
    const n = (transfers.findIndex((t) => t.deed) + 1) || 1;
    const f = `${o.kind}_1.json`;
    files[f] = o.kind === 'company'
      ? { ...base, name: o.name, sunbiz_document_number: null }
      : { ...base, first_name: o.first_name, last_name: o.last_name, middle_name: o.middle_name, prefix_name: null,
          suffix_name: o.suffix_name, birth_date: null, us_citizenship_status: null, veteran_status: null };
    county[`sales_history_has_${o.kind}`] = [rel(`relationship_sales_history_${n}_${o.kind}_1.json`, `sales_history_${n}.json`, f)];
    const mail = [str(p.ADDR1), str(p.ADDR2), str(p.ADDR3)].filter(Boolean).join(', ');
    if (mail) {
      files['address_2.json'] = { ...base, unnormalized_address: mail };
      county[`${o.kind}_has_mailing_address`] = [rel(`relationship_${o.kind}_mailing_address_1.json`, f, 'address_2.json')];
    }
  }

  files[`${groups.seed}.json`] = { label: 'Seed', relationships: seed };
  files[`${groups.county}.json`] = { label: 'County', relationships: county };
  const diffs = [];
  for (const r of rowsOfPin.slice(1)) for (const k of Object.keys(p)) if (k !== 'OBJECTID' && JSON.stringify(p[k]) !== JSON.stringify(r.feature.properties[k])) diffs.push(k);
  return { files, stats, diffs };
}

// Varied sample: round-robin over (land class, type-use, address present, owner kind, multipolygon,
// sale present), rare strata first.
function pickSample(rows, n) {
  const key = (r) => {
    const p = r.feature.properties;
    return [p.LAND_CLASS_DECODE, p.TYPE_USE_DECODE, !!str(p.SITE_ADDRESS), owner(p.OWNER)?.kind ?? 'x', r.feature.geometry?.type, !!p.SALE_DATE].join('|');
  };
  const buckets = new Map();
  for (const r of rows) { const k = key(r); if (!buckets.has(k)) buckets.set(k, []); buckets.get(k).push(r); }
  const lists = [...buckets.values()].sort((a, b) => a.length - b.length);
  const out = [];
  for (let i = 0; out.length < n && lists.some((l) => l.length > i); i++) for (const l of lists) if (l[i] && out.length < n) out.push(l[i]);
  return out;
}

// --- main ---
if (process.argv[1] === import.meta.filename) {
  const [src, out, ...rest] = process.argv.slice(2);
  if (!src || !out) { console.error('usage: node transform.mjs <rows.ndjson.gz> <out-dir> [--sample N | --pins a,b]'); process.exit(1); }
  const opt = (k) => (rest.includes(k) ? rest[rest.indexOf(k) + 1] : null);

  // Data-group root filenames come from the live manifest, never hardcoded.
  const manifest = await (await fetch(MANIFEST_URL)).json();
  const groupCid = (name) => manifest[name]?.ipfsCid ?? (() => { throw new Error(`data group ${name} not in manifest`); })();
  const groups = { seed: groupCid('Seed'), county: groupCid('County') };

  // Pass 1: count rows per parcel id (attributes only) so a repeated id can be merged.
  // Pass 2 streams: a row whose id occurs once is written at once; rows of a repeated id are held
  // until the last of them is read. --sample / --pins keep the chosen rows only.
  const idOf = (p) => str(p.PIN_NUM) ?? `NOPIN-${p.OBJECTID}`;
  const lines = () => createInterface({ input: createReadStream(src).pipe(createGunzip()), crlfDelay: Infinity });
  const count = new Map(); let rows = 0; const renamed = []; const gisReids = new Set();
  for await (const line of lines()) {
    if (!line) continue;
    const r = JSON.parse(line);
    if (!r.source_url) throw new Error(`row OBJECTID=${r.feature?.properties?.OBJECTID} has no captured source_url`);
    rows++;
    const id = idOf(r.feature.properties);
    if (!str(r.feature.properties.PIN_NUM)) renamed.push({ id, reason: 'blank PIN_NUM', source_url: r.source_url });
    count.set(id, (count.get(id) ?? 0) + 1);
    if (str(r.feature.properties.REID)) gisReids.add(str(r.feature.properties.REID));
  }

  // --shard i/n: write only the parcel ids whose first-seen position % n === i, into an existing
  // out dir (several shards run side by side; the summary of each is merged afterwards).
  const shard = opt('--shard') ? opt('--shard').split('/').map(Number) : null;
  const position = new Map(); let pos = 0; for (const id of count.keys()) position.set(id, pos++);
  const mine = (id) => !shard || position.get(id) % shard[1] === shard[0];
  if (!shard) rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const merged = []; const attributeDiffs = {}; const owners = {}; const transfers = {};
  let properties = 0, addressless = 0, noAssessorRecord = 0, deeds = 0, rowsUsed = 0;
  const emit = (id, g) => {
    rowsUsed += g.length;
    if (g.length > 1) merged.push(`${id} (${g.length} rows: OBJECTID ${g.map((r) => r.feature.properties.OBJECTID).join(',')})`);
    const { files, stats, diffs } = transformRow(g, id, groups);
    for (const k of diffs) attributeDiffs[k] = (attributeDiffs[k] ?? 0) + 1;
    owners[stats.owner] = (owners[stats.owner] ?? 0) + 1;
    transfers[stats.transfers] = (transfers[stats.transfers] ?? 0) + 1;
    if (stats.deed) deeds++;
    if (files['address.json'].unnormalized_address == null) addressless++;
    if (!str(g[0].feature.properties.REID)) noAssessorRecord++;
    const dir = `${out}/${id}/data`;
    mkdirSync(dir, { recursive: true });
    for (const [f, v] of Object.entries(files)) writeFileSync(`${dir}/${f}`, JSON.stringify(v, null, 2) + '\n');
    properties++;
  };

  const sampling = opt('--sample') || opt('--pins');
  const pins = new Set((opt('--pins') ?? '').split(',').filter(Boolean));
  const held = new Map(); const kept = [];
  for await (const line of lines()) {
    if (!line) continue;
    const r = JSON.parse(line);
    const id = idOf(r.feature.properties);
    if (sampling) { kept.push(r); continue; }
    if (!mine(id)) continue;
    if (count.get(id) === 1) { emit(id, [r]); continue; }
    const g = held.get(id) ?? held.set(id, []).get(id); g.push(r);
    if (g.length === count.get(id)) { emit(id, g); held.delete(id); }
  }
  if (sampling) {
    const byId = new Map();
    for (const r of kept) { const id = idOf(r.feature.properties); (byId.get(id) ?? byId.set(id, []).get(id)).push(r); }
    const varied = opt('--sample') ? pickSample([...byId.values()].map((g) => g[0]), Number(opt('--sample'))).map((r) => idOf(r.feature.properties)) : [];
    for (const id of new Set([...varied, ...[...pins].filter((x) => byId.has(x))])) emit(id, byId.get(id));
  }
  const gisProperties = properties;

  // Assessor additions (assessor.mjs): roll accounts with no GIS polygon. Written once (shard 0).
  const aDir = rest.includes('--no-assessor') ? null : opt('--assessor') ?? path.dirname(src);
  let assessor = null;
  const loaded = aDir && (!shard || shard[0] === 0) ? await loadAssessor(aDir, gisReids, new Set(count.keys())) : null;
  if (loaded) {
    const { records, req, stats: aStats } = loaded;
    let pick = records;
    if (sampling) {
      // one per kind x type-use, then the named REIDs (--pins), at most max(--sample, 12)
      const seen = new Set(); pick = [];
      const cls = (r) => `${r.kind}|${r.cards[0].slice(653, 656).trim()}|${r.cards.length > 1}`;
      for (const r of records) if (!seen.has(cls(r)) && pick.length < Math.max(Number(opt('--sample') ?? 0), 12)) { seen.add(cls(r)); pick.push(r); }
      for (const r of records) if (pins.has(r.reid) && !pick.includes(r)) pick.push(r);
    }
    Object.assign(aStats, { written: 0, addressless: 0, unmapped: {}, transfers: {} });
    for (const rec of pick) {
      if (count.has(rec.reid)) throw new Error(`identifier ${rec.reid} produced twice`);
      const { files, unmapped, addressed, transfers: t } = transformAssessor(rec, req, groups, STRUCTURE_NULLS);
      aStats.written++; properties++;
      if (!addressed) aStats.addressless++;
      aStats.transfers[t] = (aStats.transfers[t] ?? 0) + 1;
      for (const u of unmapped) aStats.unmapped[u] = (aStats.unmapped[u] ?? 0) + 1;
      const dir = `${out}/${rec.reid}/data`;
      mkdirSync(dir, { recursive: true });
      for (const [f, v] of Object.entries(files)) writeFileSync(`${dir}/${f}`, JSON.stringify(v, null, 2) + '\n');
    }
    assessor = { dir: aDir, ...aStats };
  }

  console.log(JSON.stringify({
    gis_properties: gisProperties, assessor,
    source: src, rows_read: rows, rows_used: rowsUsed, properties, addressless, no_assessor_record_reid_null: noAssessorRecord,
    renamed_ids: renamed.length, renamed: renamed.slice(0, 50), merged_duplicate_pins: merged, merged_attribute_differences: attributeDiffs,
    owner_kinds: owners, transfers_per_property: transfers, properties_with_deed: deeds,
    unmapped_land_class: Object.fromEntries(UNMAPPED.land_class), unmapped_type_use: Object.fromEntries(UNMAPPED.type_use),
    unmapped_design_style: Object.fromEntries(UNMAPPED.design_style), seed_group: groups.seed, county_group: groups.county,
  }));
}
