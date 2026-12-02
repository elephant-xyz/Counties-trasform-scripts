#!/usr/bin/env node
// Gwinnett County, GA: Board of Assessors "Property Ownership Database" ZIP -> lexicon
// per-property directories (output contract: team kit build-county-transform/reference/output-contract.md).
//
// Source: https://www.gwinnettcounty.com/content/departments/its/gis-maps/tax_assessor_property_ownership_data.zip
// (free, no form, quarterly; this copy built 2026-10-05, fetched 2026-11-24, sha256 in findings.md).
// The ZIP holds three workbooks used here, streamed to TSV by xlsx2tsv.py with no change of values:
//   - 2026 Property Ownership.xlsx  the 2026 tax digest ownership roll, one row per real-property
//                                   parcel (315,343). This is the seed and the denominator.
//   - CamaFull_Improv.xlsx          CAMA improvement (building) records, 0..n per parcel.
//   - CamaFull_Land.xlsx            CAMA land records, one per parcel (instrument numbers, utilities, land size).
// Every entity's source_http_request is the GET of that ZIP (the one request that fetched all
// three workbooks); request_identifier is the parcel PIN exactly as the roll prints it ("R5138 005A").
//
// Data groups: Seed (address -> parcel, built by transforms/engine.mjs) and County (property,
// address, parcel, lot, tax, up to three sales with deed, current owners + mailing address,
// structure, utility, room layouts; one Building layout + structure per building when a parcel
// has several). Fields with no lexicon home or an ambiguous code are left out; see findings.md.
//
// Usage: node transform.mjs <xlsx-tsv-dir> <out-dir> [--sample N] [--pins a,b,c] [--zip-shards N]
//   ids in --pins are the output directory names (PIN with spaces -> '_').
//   --zip-shards N writes each property as <out>/shard-NN/<id>.zip (holding data/*.json) instead of
//   a directory: elephant-cli validate and hash read a directory of per-property ZIPs as a batch
//   (same CIDs as the directory form, checked on the sample), and one ZIP per property avoids the
//   ~40 small files per property that would not fit the shared disk.
import { createReadStream, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { deflateRawSync, crc32 } from 'node:zlib';
import { link, propertyCore } from '../engine.mjs';

const MANIFEST_URL = 'https://lexicon.elephant.xyz/api/manifest';
export const ZIP_URL = 'https://www.gwinnettcounty.com/content/departments/its/gis-maps/tax_assessor_property_ownership_data.zip';
const REQUEST = { method: 'GET', url: ZIP_URL, multiValueQueryString: {} };

const str = (v) => (v == null ? null : String(v).replace(/\s+/g, ' ').trim() || null);
const num = (v) => (v == null || String(v).trim() === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const pos = (v) => (num(v) != null && num(v) > 0 ? num(v) : null);
const posInt = (v) => (pos(v) != null && Number.isInteger(num(v)) ? num(v) : null);
const year = (v) => { const n = num(v); return Number.isInteger(n) && n >= 1700 && n <= 2100 ? n : null; };
const nulls = (keys) => Object.fromEntries(keys.map((k) => [k, null]));
const titleCase = (s) => s.toLowerCase().replace(/(^|[ \-',.])([a-z])/g, (_, p, c) => p + c.toUpperCase());
const tally = (m, k) => m.set(k, (m.get(k) ?? 0) + 1);
// Excel date serial (1900 system) -> YYYY-MM-DD.
export const excelDate = (v) => {
  const n = num(v);
  if (n == null || n < 1 || n > 80000) return null;
  return new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 86400000).toISOString().slice(0, 10);
};
export const dirId = (pin) => pin.replace(/[^A-Za-z0-9._-]/g, '_');
export const UNMAPPED = { propclass: new Map(), extwall: new Map(), roof: new Map(), roofdesign: new Map(), foundation: new Map(), frame: new Map(), heat: new Map(), bldgtype: new Map(), stories: new Map() };

// ---- property type / usage from the 2026 property class code (PROPCLAS) ----------------------
// [code range or code, property_type, property_usage_type]. Unlisted codes: type from the class
// letter (vacant -> VacantLand, else LandParcel), usage null, counted.
const CLASS = {
  100: ['VacantLand', 'Residential'], 101: ['SingleFamily', 'Residential'], 102: ['Duplex', 'Residential'],
  103: ['3Units', 'Residential'], 105: ['LandParcel', 'Residential'], 106: ['Condominium', 'Residential'],
  107: ['Townhouse', 'Residential'], 108: ['MobileHome', 'Residential'], 109: ['LandParcel', 'Residential'],
  110: ['LandParcel', 'Residential'], 111: ['MobileHome', 'Residential'], 112: ['LandParcel', 'Conservation'],
  113: ['VacantLand', 'Conservation'], 115: ['VacantLand', 'Conservation'], 117: ['LandParcel', 'Conservation'],
  119: ['ResidentialCommonElementsAreas', 'ResidentialCommonElementsAreas'], 120: ['ResidentialCommonElementsAreas', 'ResidentialCommonElementsAreas'],
  122: ['ResidentialCommonElementsAreas', 'ResidentialCommonElementsAreas'], 123: ['VacantLand', 'Residential'],
  124: ['VacantLand', 'Agricultural'], 125: ['LandParcel', 'Agricultural'], 140: ['LandParcel', 'Residential'],
  141: ['LandParcel', 'Residential'], 150: ['VacantLand', 'Residential'], 151: ['LandParcel', 'Residential'],
  197: ['LandParcel', 'Residential'], 198: ['LandParcel', 'Residential'], 199: ['LandParcel', 'Residential'],
  202: ['Duplex', 'Residential'], 203: ['3Units', 'Residential'], 204: ['4Units', 'Residential'],
  211: ['Apartment', 'Residential'], 212: ['Apartment', 'Residential'], 213: ['LandParcel', 'MobileHomePark'],
  214: ['Apartment', 'Residential'], 252: ['LandParcel', 'Hotel'], 253: ['LandParcel', 'Hotel'], 254: ['LandParcel', 'Hotel'],
  255: ['LandParcel', 'Hotel'], 256: ['LandParcel', 'Hotel'], 257: ['LandParcel', 'Hotel'], 299: ['LandParcel', 'Commercial'],
  300: ['VacantLand', 'Commercial'], 301: ['LandParcel', 'Commercial'], 303: ['LandParcel', 'Entertainment'],
  316: ['LandParcel', 'HomesForAged'], 320: ['LandParcel', 'Commercial'], 321: ['LandParcel', 'Restaurant'],
  322: ['LandParcel', 'Commercial'], 325: ['LandParcel', 'Restaurant'], 329: ['LandParcel', 'AutoSalesRepair'],
  331: ['LandParcel', 'AutoSalesRepair'], 332: ['LandParcel', 'AutoSalesRepair'], 336: ['LandParcel', 'AutoSalesRepair'],
  337: ['LandParcel', 'AutoSalesRepair'], 340: ['LandParcel', 'ShoppingCenterRegional'], 341: ['LandParcel', 'ShoppingCenterRegional'],
  342: ['LandParcel', 'ShoppingCenterCommunity'], 343: ['LandParcel', 'ShoppingCenterCommunity'], 344: ['LandParcel', 'ShoppingCenterCommunity'],
  345: ['LandParcel', 'DepartmentStore'], 346: ['LandParcel', 'DepartmentStore'], 347: ['LandParcel', 'Supermarket'],
  348: ['LandParcel', 'ServiceStation'], 349: ['LandParcel', 'MedicalOffice'], 351: ['LandParcel', 'FinancialInstitution'],
  353: ['LandParcel', 'OfficeBuilding'], 354: ['LandParcel', 'OfficeBuilding'], 355: ['Unit', 'OfficeBuilding'],
  356: ['Unit', 'RetailStore'], 357: ['Unit', 'Warehouse'], 361: ['LandParcel', 'MortuaryCemetery'], 362: ['LandParcel', 'Commercial'],
  365: ['LandParcel', 'Theater'], 367: ['LandParcel', 'ClubsLodges'], 368: ['LandParcel', 'TransportationTerminal'],
  369: ['LandParcel', 'Commercial'], 370: ['LandParcel', 'NurseryGreenhouse'], 371: ['LandParcel', 'RetailStore'],
  373: ['LandParcel', 'RetailStore'], 374: ['LandParcel', 'RetailStore'], 375: ['LandParcel', 'ServiceStation'],
  381: ['LandParcel', 'Entertainment'], 382: ['LandParcel', 'Entertainment'], 383: ['LandParcel', 'Recreational'],
  385: ['LandParcel', 'Recreational'], 387: ['LandParcel', 'GolfCourse'], 388: ['LandParcel', 'ClubsLodges'],
  390: ['LandParcel', 'Entertainment'], 391: ['LandParcel', 'DataCenter'], 392: ['LandParcel', 'LumberYard'],
  395: ['LandParcel', 'TransportationTerminal'], 396: ['LandParcel', 'Warehouse'], 397: ['LandParcel', 'Warehouse'],
  398: ['LandParcel', 'Warehouse'], 399: ['LandParcel', 'Warehouse'], 401: ['LandParcel', 'Industrial'],
  412: ['LandParcel', 'PrivateHospital'], 459: ['LandParcel', 'MineralProcessing'], 500: ['VacantLand', 'Commercial'],
  501: ['LandParcel', 'SewageDisposal'], 506: ['LandParcel', 'SewageDisposal'], 520: ['LandParcel', 'Commercial'],
  600: ['VacantLand', null], 601: ['LandParcel', 'MortuaryCemetery'], 605: ['LandParcel', 'Residential'],
  610: ['LandParcel', 'Recreational'], 611: ['LandParcel', 'CulturalOrganization'], 612: ['LandParcel', 'PublicSchool'],
  613: ['LandParcel', 'PrivateSchool'], 615: ['LandParcel', null], 620: ['LandParcel', 'Church'], 621: ['SingleFamily', 'Church'],
  626: ['LandParcel', 'GovernmentProperty'], 630: ['LandParcel', 'NonProfitCharity'], 634: ['LandParcel', 'HomesForAged'],
  637: ['LandParcel', 'ClubsLodges'], 640: ['LandParcel', 'PublicHospital'],
  650: ['VacantLand', 'GovernmentProperty'], 651: ['LandParcel', 'GovernmentProperty'], 654: ['LandParcel', 'GovernmentProperty'],
  655: ['LandParcel', 'ForestParkRecreation'], 657: ['LandParcel', 'GovernmentProperty'], 658: ['LandParcel', 'GovernmentProperty'],
  659: ['LandParcel', 'GovernmentProperty'], 660: ['LandParcel', 'GovernmentProperty'], 661: ['LandParcel', 'GovernmentProperty'],
  662: ['LandParcel', 'GovernmentProperty'], 663: ['LandParcel', 'TransportationTerminal'], 664: ['LandParcel', 'TransportationTerminal'],
  665: ['LandParcel', 'Utility'], 670: ['LandParcel', 'GovernmentProperty'],
  671: ['LandParcel', 'GovernmentProperty'], 673: ['LandParcel', 'GovernmentProperty'], 674: ['LandParcel', 'GovernmentProperty'],
  675: ['LandParcel', 'GovernmentProperty'], 676: ['LandParcel', 'GovernmentProperty'], 677: ['LandParcel', 'GovernmentProperty'],
  678: ['LandParcel', 'GovernmentProperty'], 679: ['LandParcel', 'GovernmentProperty'], 681: ['LandParcel', 'GovernmentProperty'],
  682: ['LandParcel', 'GovernmentProperty'], 683: ['LandParcel', 'GovernmentProperty'], 684: ['LandParcel', 'GovernmentProperty'],
  685: ['LandParcel', 'GovernmentProperty'], 686: ['LandParcel', 'GovernmentProperty'], 690: ['LandParcel', 'GovernmentProperty'],
  691: ['LandParcel', 'GovernmentProperty'], 699: ['LandParcel', null],
  700: ['VacantLand', 'Utility'], 701: ['LandParcel', 'Railroad'], 702: ['LandParcel', 'Utility'], 703: ['LandParcel', 'Utility'],
  706: ['LandParcel', 'Utility'], 710: ['LandParcel', 'TelecommunicationsFacility'], 711: ['LandParcel', 'TelecommunicationsFacility'],
  799: ['LandParcel', 'Utility'],
};
const CONDO = new Set([106, 122, 322, 355, 356, 357]);
function classOf(code, desc) {
  const c = num(code);
  const m = CLASS[c];
  if (m) return { type: m[0], usage: m[1] };
  tally(UNMAPPED.propclass, `${code} ${desc}`);
  return { type: /vacant/i.test(desc ?? '') ? 'VacantLand' : 'LandParcel', usage: null };
}

// ---- building codes (CamaFull_Improv) ------------------------------------------------------
const EXTWALL = {
  'Wood siding': 'Wood Siding', 'Wood siding-economy': 'Wood Siding', Brick: 'Brick', 'Brick veneer': 'Brick',
  'Vinyl siding': 'Vinyl Siding', Stucco: 'Stucco', Metal: 'Metal Siding', 'Hardi-Plank Lap Siding': 'Fiber Cement Siding',
  Stone: 'Natural Stone', 'Log rustic': 'Log', 'Conc block 12': 'Concrete Block', 'Dryvit (EIFS)': 'EIFS',
};
// Roof material: the description names the material, not always the covering product. Composition
// shingle (240-260 lb) -> roof_material_type Composition only (3-tab vs architectural is not stated).
const ROOFMAT = {
  'Comp sh 240-260#': { roof_material_type: 'Composition' }, 'Asphalt shingles': { roof_material_type: 'Shingle' },
  Metal: { roof_material_type: 'Metal' }, 'Metal stand seam': { roof_material_type: 'Metal', roof_covering_material: 'Metal Standing Seam' },
  'Metal flat seam': { roof_material_type: 'Metal' }, 'Aluminum sheet': { roof_material_type: 'Metal' },
  'Clay tile': { roof_material_type: 'Tile', roof_covering_material: 'Clay Tile' }, 'Shake shingles-med': { roof_material_type: 'Wood', roof_covering_material: 'Wood Shake' },
};
const ROOFDESIGN = { 'Gable-Hip': 'Combination', Gable: 'Gable', Gambrel: 'Gambrel', Complex: 'Combination' };
// Foundation: share of the footprint over basement / crawl space.
function foundationOf(raw) {
  const v = str(raw);
  if (!v || v === 'None') return null;
  const b = /Bsmt/.test(v), c = /Crawl/.test(v);
  if (/^Full Bsmt$/.test(v)) return 'Full Basement';
  if (b) return 'Partial Basement';
  if (c) return 'Crawl Space';
  tally(UNMAPPED.foundation, v);
  return null;
}
const FRAME = {
  'Wood frame': 'Wood Frame', 'Wood Frame': 'Wood Frame', 'Wood 2x4 stud 24"oc': 'Wood Frame', 'Reinforced Concrete': 'Poured Concrete',
  'Fireproof Steel': 'Steel Frame', Steel: 'Steel Frame', 'Metal stud': 'Steel Frame', Masonry: 'Masonry', 'Concrete block': 'Concrete Block',
  'Custom log other': 'Log Construction', 'Kit Log 8"': 'Log Construction',
};
const STYLE = { Ranch: 'Ranch', Colonial: 'Colonial' };
const BLDG = {
  Townhouse: { attach: 'Attached', form: 'TownhouseRowhouse' }, Duplex: { attach: 'Attached', form: 'Duplex' },
  'Mobile Home': { form: 'MobileHome' }, Condominium: { form: 'ApartmentUnit' },
};
function mapped(table, key, raw) {
  const v = str(raw);
  if (!v) return null;
  const m = table[v] ?? null;
  if (m == null && key) tally(UNMAPPED[key], v);
  return m;
}
const stories = (v) => { const s = str(v); if (!s) return null; const n = Number(s); if (Number.isFinite(n) && n > 0 && n <= 60) return n; tally(UNMAPPED.stories, s); return null; };

const STRUCTURE_REQUIRED = [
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
const UTILITY_REQUIRED = [
  'cooling_system_type', 'heating_system_type', 'public_utility_type', 'sewer_type', 'water_source_type', 'plumbing_system_type',
  'plumbing_system_type_other_description', 'electrical_panel_capacity', 'electrical_wiring_type', 'hvac_condensing_unit_present',
  'electrical_wiring_type_other_description', 'solar_panel_type', 'solar_panel_type_other_description', 'smart_home_features',
  'smart_home_features_other_description', 'hvac_unit_condition', 'hvac_unit_issues',
];
const LAYOUT_REQUIRED = [
  'flooring_material_type', 'size_square_feet', 'has_windows', 'window_design_type', 'window_material_type',
  'window_treatment_type', 'furnished', 'paint_condition', 'flooring_wear', 'clutter_level', 'visible_damage',
  'countertop_material', 'cabinet_style', 'fixture_finish_quality', 'design_style', 'natural_light_quality', 'decor_elements',
  'pool_type', 'pool_equipment', 'spa_type', 'safety_features', 'view_type', 'lighting_features', 'condition_issues',
  'pool_condition', 'pool_surface_type', 'pool_water_quality',
];
const LOT_REQUIRED = ['lot_length_feet', 'lot_width_feet', 'landscaping_features', 'view', 'fencing_type', 'fence_height',
  'fence_length', 'driveway_material', 'driveway_condition', 'lot_condition_issues'];

function structureOf(b, base) {
  const bt = str(b.BldgType);
  const shape = BLDG[bt] ?? null;
  const fin = posInt(b.BsmtFin), area = posInt(b.BsmtArea);
  const s = {
    architectural_style_type: STYLE[bt] ?? null,
    attachment_type: shape?.attach ?? null,
    exterior_wall_material_primary: mapped(EXTWALL, 'extwall', b.ExtDesc1),
    roof_design_type: mapped(ROOFDESIGN, /^\d+$/.test(str(b.RoofDesc) ?? '') ? null : 'roofdesign', b.RoofDesc),
    foundation_type: foundationOf(b.Foundat),
    primary_framing_material: mapped(FRAME, 'frame', b.ConstFr),
    roof_covering_material: null,
    roof_material_type: null,
  };
  const rm = mapped(ROOFMAT, /^\d+$/.test(str(b.RoofMatD) ?? '') ? null : 'roof', b.RoofMatD);
  if (rm) Object.assign(s, rm);
  const st = stories(b.Stories);
  const extra = {
    ...(st != null ? { number_of_stories: st } : {}),
    ...(fin != null ? { finished_basement_area: fin } : {}),
    ...(area != null && (fin ?? 0) <= area ? { unfinished_basement_area: area - (fin ?? 0) } : {}),
  };
  if (!Object.values(s).some((v) => v != null) && !Object.keys(extra).length) return null;
  return { ...base, ...nulls(STRUCTURE_REQUIRED), ...s, ...extra };
}
// Heating from the improvement record; cooling from the central-AC flag; public water / sewer
// from the land record's utility flags (Y = the utility serves the parcel; blank = not recorded).
function utilityOf(b, land, base) {
  const heat = str(b?.HeatDesc);
  const HEAT = { 'Forced hot air-gas': 'GasFurnace', 'Forced hot air-elec': 'ElectricFurnace', 'Forced hot air': 'Central', 'Central Warm Air': 'Central', 'Heat pump': 'HeatPump' };
  let hs = null;
  if (heat && HEAT[heat]) hs = HEAT[heat];
  else if (heat && !/^\d+( sf)?$/.test(heat) && !['Undefined', 'No Heat'].includes(heat)) tally(UNMAPPED.heat, heat);
  const cool = str(b?.CentrlAC) === 'Y' ? 'CentralAir' : null;
  const water = str(land?.Water) === 'Y' ? 'Public' : null;
  const sewer = str(land?.Sewer) === 'Y' ? 'Public' : null;
  if (!hs && !cool && !water && !sewer) return null;
  return { ...base, ...nulls(UTILITY_REQUIRED), heating_system_type: hs, cooling_system_type: cool, water_source_type: water, sewer_type: sewer };
}
// Rooms: bedrooms; 2-fixture baths = half baths; 3-, 4- and 5-fixture baths = full baths.
function roomsOf(b) {
  const out = [];
  const add = (n, type) => { const k = posInt(n); for (let i = 0; i < (k && k < 100 ? k : 0); i++) out.push(type); };
  add(b.NumBdRms, 'Bedroom'); add(b.Num3Baths, 'Full Bathroom'); add(b.Num4Baths, 'Full Bathroom'); add(b.Num5Baths, 'Full Bathroom');
  add(b.Num2Baths, 'Half Bathroom / Powder Room');
  return out;
}

// ---- owners -------------------------------------------------------------------------------
// The roll prints each owner as one string, "LAST FIRST [MIDDLE]" for people.
const ORG = /(^\d)|\b(L ?L ?C|INC|CORP|CORPORATION|CO|COMPANY|L ?P|LLP|LLLP|LTD|TRUST|TRUSTEES?|TR|TRS|BANK|ASSN|ASSOC|ASSOCIATES?|ASSOCIATION|REALTY|HOLDINGS?|PROPERTIES|PROPERTY|DEVELOPMENT|DEV|MANAGEMENT|MGMT|GROUP|ENTERPRISES?|PARTNERS|PARTNERSHIP|CHURCH|MINISTRIES|TEMPLE|CONGREGATION|SOCIETY|FOUNDATION|AUTHORITY|DISTRICT|TOWN|CITY|COUNTY|STATE|SCHOOL|UNIVERSITY|COLLEGE|HOSPITAL|CLUB|FUND|INSTITUTE|CENTER|RAILROAD|RAILWAY|DEPT|DEPARTMENT|ELECTRIC|GEORGIA|GWINNETT|HOMES|HOMEOWNERS|HOA|ESTATE|ESTATES|SERVICES?|SYSTEMS?|NATIONAL|AMERICA|AMERICAN|UNITED|USA|INTERNATIONAL|COMMUNITY|BOARD|COMMISSION|CONDOMINIUM|VENTURES?|INVESTMENTS?|CAPITAL|FUNDING|LENDING|MORTGAGE|BORROWER|OWNER|LIVING|REVOCABLE|IRREVOCABLE|FAMILY|PLLC|PC|PA|SFR|RESIDENTIAL|RENTAL|RENTALS|LEASING|LANDCO|FINANCE)\b/;
const CARE_OF = /^(C\/O\b|ATTN\b|%)/i;
const NAME_TOKEN = /^[A-Z]+(['\-][A-Z]+)*$/;
const SUFFIX = { JR: 'Jr.', SR: 'Sr.', II: 'II', III: 'III', IV: 'IV' };
export function owner(raw) {
  const name = str(raw);
  if (!name || CARE_OF.test(name)) return null;
  const up = name.toUpperCase();
  if (ORG.test(up)) return { kind: 'company', name };
  let suffix = null;
  const t = up.split('&')[0].replace(/[,.]/g, ' ').trim().split(/\s+/)
    .filter((x) => (SUFFIX[x] && !suffix ? ((suffix = SUFFIX[x]), false) : true));
  if (t.length < 2 || t.length > 4 || !t.every((x) => NAME_TOKEN.test(x))) return null;
  return { kind: 'person', last_name: titleCase(t[0]), first_name: titleCase(t[1]), middle_name: t.length > 2 ? titleCase(t.slice(2).join(' ')) : null, suffix_name: suffix };
}

// Deed reference "56311 18" (book page). "00000 00000" / "0 0" are placeholders, not a deed.
function deedRef(raw) {
  const v = str(raw);
  if (!v) return null;
  const [book, page, ...rest] = v.split(' ');
  if (rest.length || !/^\d+$/.test(book ?? '')) return { ref: v, book: null, page: null };
  if (/^0+$/.test(book) && (!page || /^0+$/.test(page))) return null;
  return { ref: v, book: String(Number(book)), page: page && /^\d+$/.test(page) && !/^0+$/.test(page) ? String(Number(page)) : null };
}
const instrument = (raw) => { const v = str(raw); return v && v !== '0' ? v : null; };

/** One property from the roll row r, its improvement rows imps and its land row land. */
export function transformParcel(r, imps, land, groups) {
  const pin = str(r.PIN);
  const base = { source_http_request: REQUEST, request_identifier: pin };
  const files = {}; const county = {}; const seed = {};
  const rel = (name, from, to) => { files[name] = { from: link(from), to: link(to) }; return link(name); };
  const stats = { owners: [], buildings: 0, sales: 0 };

  const cls = classOf(r.PROPCLAS, r.PCDESC);
  const dwellings = imps.filter((b) => str(b.ImprType) === 'DWELLING');
  const first = dwellings[0] ?? imps[0] ?? null;
  const bt = first ? BLDG[str(first.BldgType)] : null;
  const heated = imps.length === 1 ? posInt(imps[0].FinSize) : (dwellings.length === 1 ? posInt(dwellings[0].FinSize) : null);
  const built = year(first?.YrBuilt);
  const vacant = cls.type === 'VacantLand' || (!imps.length && /vacant/i.test(str(r.PCDESC) ?? ''));
  const situs = str(r.PROPERTYSTREET);
  const city = str(r.PROPERTYCity);
  const zip = str(r.PROPERTYZip)?.match(/^(\d{5})/)?.[1] ?? null;
  const cityOk = city && /^[A-Za-z][A-Za-z \-']+$/.test(city) && city.toUpperCase() !== 'COUNTY' ? city.toUpperCase() : null;
  const line = situs ? [situs, cityOk, ['GA', zip].filter(Boolean).join(' ')].filter(Boolean).join(', ') : null;
  const dist = str(r.DISTNUM_DESC);
  const muniNum = num(r.DISTNUM);
  const muni = Number.isInteger(muniNum) && muniNum >= 2 && dist && !/CID|TAD/.test(dist) ? titleCase(dist) : null;
  const legal = str(r.LEGAL1);

  propertyCore({
    files, seed, county, base, parcelId: pin,
    property: {
      property_type: cls.type,
      property_usage_type: cls.usage,
      property_legal_description_text: legal,
      ...(imps.length ? { build_status: 'Improved' } : vacant ? { build_status: 'VacantLand' } : {}),
      ...(num(r.PROPCLAS) === 199 || num(r.PROPCLAS) === 198 ? { build_status: 'UnderConstruction' } : {}),
      ...(heated != null && heated >= 10 ? { livable_floor_area: String(heated) } : {}),
      ...(built ? { property_structure_built_year: built } : {}),
      ...(bt?.form ? { structure_form: bt.form } : {}),
      ...(CONDO.has(num(r.PROPCLAS)) ? { ownership_estate_type: 'Condominium' } : {}),
      ...(str(r.ZONEDESC) ? { zoning: str(r.ZONEDESC) } : {}),
    },
    address: {
      unnormalized_address: line,
      ...(line && cityOk ? { city_name: cityOk } : {}),
      ...(line ? { state_code: 'GA', country_code: 'US' } : {}),
      ...(line && zip ? { postal_code: zip } : {}),
      ...(line && muni ? { municipality_name: muni } : {}),
    },
  });

  // lot: land record size (square feet / acres), else the roll's legal acreage.
  const sqft = posInt(land?.SqFt), acres = pos(land?.Acres) ?? pos(r.LEGALAC);
  if (sqft || acres) {
    const ac = acres ? Math.round(acres * 10000) / 10000 : Math.round((sqft / 43560) * 10000) / 10000;
    const sf = sqft ?? (acres ? Math.round(acres * 43560) : null);
    files['lot.json'] = { ...base, ...nulls(LOT_REQUIRED), lot_area_sqft: sf > 0 ? sf : null, lot_size_acre: ac > 0 ? ac : null,
      lot_type: ac > 0 ? (ac > 0.25 ? 'GreaterThanOneQuarterAcre' : 'LessThanOrEqualToOneQuarterAcre') : null };
    county.property_has_lot = rel('relationship_property_lot.json', 'property.json', 'lot.json');
  }

  // tax: 2026 digest. Appraised (fair market) land / building / other / total and the 40% assessed total.
  const taxYear = Number(excelDate(r.ASSMNT1D)?.slice(0, 4)) || 2026;
  const land$ = num(r.LANDVAL1), bldg$ = num(r.DWLGVAL1), oth$ = num(r.OTHVAL1), total$ = num(r.TOTVAL1), assessed$ = num(r.TAXTOT1);
  if ([land$, bldg$, total$, assessed$].some((v) => v != null)) {
    files['tax_1.json'] = {
      ...base, tax_year: taxYear,
      property_building_amount: bldg$ != null ? bldg$ + (oth$ ?? 0) : null, monthly_tax_amount: null, period_start_date: null, period_end_date: null,
      ...(land$ != null ? { property_land_amount: land$ } : {}),
      ...(total$ != null ? { property_market_value_amount: total$ } : {}),
      ...(assessed$ != null ? { property_assessed_value_amount: assessed$ } : {}),
    };
    county.property_has_tax = [rel('relationship_property_tax_1.json', 'property.json', 'tax_1.json')];
  }

  // sales 1..3 (most recent first): date, price, deed book/page and the land record's instrument number.
  const sales = [];
  for (const i of [1, 2, 3]) {
    const date = excelDate(r[`SALE${i}D`]);
    const amt = pos(r[`SALE${i}AMT`]);
    const deed = deedRef(r[`DOC${i}REF`]);
    const landSame = land && str(land[`Doc${i}Ref`]) === str(r[`DOC${i}REF`]) && excelDate(land[`Sale${i}D`]) === date;
    const inst = landSame ? instrument(land[`Doc${i}Num`]) : null;
    if (!date && !amt && !deed && !inst) continue;
    const key = JSON.stringify([date, amt, deed?.ref, inst]);
    if (sales.some((s) => s.key === key)) continue; // the roll repeats one transfer across slots
    sales.push({ key, date, amt, deed, inst });
  }
  sales.forEach((s, k) => {
    const n = k + 1;
    files[`sales_history_${n}.json`] = { ...base, ownership_transfer_date: s.date, ...(s.amt ? { purchase_price_amount: s.amt } : {}) };
    (county.property_has_sales_history ??= []).push(rel(`relationship_property_sales_history_${n}.json`, 'property.json', `sales_history_${n}.json`));
    if (s.deed?.book || s.deed?.page || s.inst) {
      files[`deed_${n}.json`] = { ...base, ...(s.deed?.book ? { book: s.deed.book } : {}), ...(s.deed?.page ? { page: s.deed.page } : {}), ...(s.inst ? { instrument_number: s.inst } : {}) };
      (county.sales_history_has_deed ??= []).push(rel(`relationship_sales_history_${n}_deed_${n}.json`, `sales_history_${n}.json`, `deed_${n}.json`));
    }
  });
  stats.sales = sales.length;

  // current owners of record: buyers on the most recent sale, with the roll's mailing address.
  const owners = [owner(r.OWNERNAME1), owner(r.OWNERNAME2)];
  stats.owners = [[r.OWNERNAME1, owners[0]], [r.OWNERNAME2, owners[1]]].filter(([raw]) => str(raw)).map(([raw, o]) => (o?.kind ?? (CARE_OF.test(str(raw)) ? 'care_of' : 'unparsed')));
  if (owners.some(Boolean)) {
    if (!sales.length) {
      files['sales_history_1.json'] = { ...base, ownership_transfer_date: null };
      county.property_has_sales_history = [rel('relationship_property_sales_history_1.json', 'property.json', 'sales_history_1.json')];
    }
    const mailStreet = str(r.OWNERADDRESS1), mailCity = str(r.OWNERCITY);
    const mail = [mailStreet, mailCity, [str(r.OWNERSTATE), str(r.OWNERZIP)].filter(Boolean).join(' ')].filter(Boolean).join(', ');
    const n = { person: 0, company: 0 }; const seen = new Set(); let mailWritten = false;
    for (const o of owners) {
      if (!o) continue;
      const k = JSON.stringify(o); if (seen.has(k)) continue; seen.add(k);
      const i = ++n[o.kind]; const f = `${o.kind}_${i}.json`;
      files[f] = o.kind === 'company'
        ? { ...base, name: o.name, sunbiz_document_number: null }
        : { ...base, first_name: o.first_name, last_name: o.last_name, middle_name: o.middle_name, prefix_name: null,
            suffix_name: o.suffix_name, birth_date: null, us_citizenship_status: null, veteran_status: null };
      (county[`sales_history_has_${o.kind}`] ??= []).push(rel(`relationship_sales_history_${o.kind}_${i}.json`, 'sales_history_1.json', f));
      if (mailStreet || mailCity) {
        if (!mailWritten) { files['address_2.json'] = { ...base, unnormalized_address: mail }; mailWritten = true; }
        (county[`${o.kind}_has_mailing_address`] ??= []).push(rel(`relationship_${o.kind}_mailing_address_${i}.json`, f, 'address_2.json'));
      }
    }
  }

  // buildings. One improvement: property -> structure, room layouts. Several: property -> Building
  // layout i -> structure i and room layouts. Utility from the first dwelling (or first improvement).
  stats.buildings = imps.length;
  const u = utilityOf(first, land, base);
  if (u) { files['utility.json'] = u; county.property_has_utility = rel('relationship_property_utility.json', 'property.json', 'utility.json'); }
  const layoutBase = (extra) => ({ ...base, ...nulls(LAYOUT_REQUIRED), is_finished: true, is_exterior: false, ...extra });
  let li = 0;
  const addRooms = (b, parentFile, relKey, building) => {
    const counter = {};
    for (const t of roomsOf(b)) {
      counter[t] = (counter[t] ?? 0) + 1;
      const f = `layout_${++li}.json`;
      files[f] = layoutBase({ space_type: t, space_type_index: building ? `${building}.${counter[t]}` : String(counter[t]) });
      (county[relKey] ??= []).push(rel(`relationship_${parentFile.replace('.json', '')}_layout_${li}.json`, parentFile, f));
    }
  };
  if (imps.length === 1) {
    const s = structureOf(imps[0], base);
    if (s) { files['structure.json'] = { ...s, number_of_buildings: 1 }; county.property_has_structure = rel('relationship_property_structure.json', 'property.json', 'structure.json'); }
    addRooms(imps[0], 'property.json', 'property_has_layout');
  } else if (imps.length > 1) {
    imps.forEach((b, i) => {
      const n = i + 1; const f = `layout_${++li}.json`;
      files[f] = layoutBase({
        space_type: 'Building', space_type_index: String(n), building_number: n,
        ...(year(b.YrBuilt) ? { built_year: year(b.YrBuilt) } : {}),
        ...(posInt(b.FinSize) ? { livable_area_sq_ft: posInt(b.FinSize) } : {}),
      });
      (county.property_has_layout ??= []).push(rel(`relationship_property_layout_${li}.json`, 'property.json', f));
      const s = structureOf(b, base);
      if (s) {
        files[`structure_${n}.json`] = s;
        (county.layout_has_structure ??= []).push(rel(`relationship_layout_${li}_structure_${n}.json`, f, `structure_${n}.json`));
      }
      addRooms(b, f, 'layout_has_layout', n);
    });
  }

  files[`${groups.seed}.json`] = { label: 'Seed', relationships: seed };
  files[`${groups.county}.json`] = { label: 'County', relationships: county };
  return { id: dirId(pin), files, stats };
}

export async function* readTsv(path) {
  const rl = createInterface({ input: createReadStream(path, { encoding: 'utf8' }), crlfDelay: Infinity });
  let head = null;
  for await (const line of rl) {
    if (!head) { head = line.split('\t'); continue; }
    if (!line) continue;
    const v = line.split('\t'); const o = {};
    for (let i = 0; i < head.length; i++) o[head[i]] = v[i] ?? '';
    yield o;
  }
}

const IMP_KEEP = ['PIN', 'ImprType', 'BldgType', 'Stories', 'YrBuilt', 'FinSize', 'Foundat', 'ConstFr', 'ExtDesc1', 'RoofDesc', 'RoofMatD',
  'NumBdRms', 'Num2Baths', 'Num3Baths', 'Num4Baths', 'Num5Baths', 'HeatDesc', 'CentrlAC', 'BsmtArea', 'BsmtFin', 'PropExt'];
const LAND_KEEP = ['PIN', 'SqFt', 'Acres', 'Water', 'Sewer', 'Sale1D', 'Sale2D', 'Sale3D', 'Doc1Ref', 'Doc2Ref', 'Doc3Ref', 'Doc1Num', 'Doc2Num', 'Doc3Num'];
// Minimal ZIP writer (deflate, no directories): entries [name, Buffer].
export function zipBuffer(entries) {
  const locals = []; const centrals = []; let offset = 0;
  for (const [name, data] of entries) {
    const nameB = Buffer.from(name); const comp = deflateRawSync(data); const crc = crc32(data) >>> 0;
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(8, 8);
    lh.writeUInt16LE(0, 10); lh.writeUInt16LE(0x21, 12); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(nameB.length, 26); lh.writeUInt16LE(0, 28);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(8, 10);
    ch.writeUInt16LE(0, 12); ch.writeUInt16LE(0x21, 14); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(data.length, 24);
    ch.writeUInt16LE(nameB.length, 28); ch.writeUInt32LE(offset, 42);
    locals.push(lh, nameB, comp); centrals.push(ch, nameB); offset += 30 + nameB.length + comp.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

const pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, o[k]]));

export async function loadSources(dir) {
  const imps = new Map(); const lands = new Map();
  for await (const b of readTsv(`${dir}/CamaFull_Improv.tsv`)) { const k = str(b.PIN); if (!k) continue; (imps.get(k) ?? imps.set(k, []).get(k)).push(pick(b, IMP_KEEP)); }
  for (const list of imps.values()) list.sort((x, y) => (str(x.PropExt) ?? '').localeCompare(str(y.PropExt) ?? ''));
  for await (const l of readTsv(`${dir}/CamaFull_Land.tsv`)) { const k = str(l.PIN); if (k) lands.set(k, pick(l, LAND_KEEP)); }
  return { imps, lands };
}

// Varied sample: one parcel per (property class x building count x owner shape x sales count), rare first.
function pickSample(rows, imps, n) {
  const buckets = new Map();
  for (const r of rows) {
    const nb = (imps.get(str(r.PIN)) ?? []).length;
    const k = [str(r.PROPCLAS), nb > 1 ? 'multi' : nb, str(r.OWNERNAME2) ? 'two' : 'one', ORG.test((str(r.OWNERNAME1) ?? '').toUpperCase()) ? 'org' : 'p', num(r.DISTNUM) === 1 ? 'uninc' : 'city'].join('|');
    (buckets.get(k) ?? buckets.set(k, []).get(k)).push(r);
  }
  // half from the largest strata, half spread evenly over the rest (rare classes, multi-building)
  const lists = [...buckets.values()].sort((x, y) => y.length - x.length);
  const out = [];
  const big = Math.ceil(n / 2);
  for (const l of lists.slice(0, big)) out.push(l[0]);
  const restL = lists.slice(big); const step = Math.max(1, Math.floor(restL.length / (n - out.length || 1)));
  for (let i = 0; i < restL.length && out.length < n; i += step) out.push(restL[i][0]);
  const multi = lists.find((l) => l[0] && (imps.get(str(l[0].PIN)) ?? []).length > 1);
  if (multi && !out.includes(multi[0])) out.push(multi[0]);
  return out;
}

if (process.argv[1] === import.meta.filename) {
  const [src, out, ...rest] = process.argv.slice(2);
  if (!src || !out) { console.error('usage: node transform.mjs <xlsx-tsv-dir> <out-dir> [--sample N] [--pins a,b]'); process.exit(1); }
  const opt = (k) => (rest.includes(k) ? rest[rest.indexOf(k) + 1] : null);
  const manifest = await (await fetch(MANIFEST_URL)).json();
  const cid = (name) => manifest[name]?.ipfsCid ?? (() => { throw new Error(`data group ${name} not in manifest`); })();
  const groups = { seed: cid('Seed'), county: cid('County') };
  const { imps, lands } = await loadSources(src);
  let rows = [];
  for await (const r of readTsv(`${src}/2026 Property Ownership.tsv`)) rows.push(r);
  const inputRows = rows.length;
  if (opt('--pins')) { const s = new Set(opt('--pins').split(',')); rows = rows.filter((r) => s.has(dirId(str(r.PIN) ?? ''))); }
  else if (opt('--sample')) rows = pickSample(rows, imps, Number(opt('--sample')));
  rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
  const res = { properties: 0, files: 0, addressless: 0, no_pin: 0, duplicate_ids_skipped: 0, owners: {}, with_buildings: 0, multi_building: 0, buildings: 0,
    with_land_record: 0, sales: 0, with_sales: 0, roll_pins_without_improvement: 0 };
  const seen = new Set();
  const shards = opt('--zip-shards') ? Number(opt('--zip-shards')) : 0; const madeShard = new Set();
  for (const r of rows) {
    const pin = str(r.PIN);
    if (!pin) { res.no_pin++; continue; }
    if (seen.has(pin)) { res.duplicate_ids_skipped++; continue; } seen.add(pin);
    const bs = imps.get(pin) ?? []; const land = lands.get(pin) ?? null;
    const { id, files, stats } = transformParcel(r, bs, land, groups);
    for (const k of stats.owners) res.owners[k] = (res.owners[k] ?? 0) + 1;
    if (bs.length) res.with_buildings++; else res.roll_pins_without_improvement++;
    if (bs.length > 1) res.multi_building++;
    res.buildings += bs.length; res.sales += stats.sales; if (stats.sales) res.with_sales++;
    if (land) res.with_land_record++;
    if (files['address.json'].unnormalized_address == null) res.addressless++;
    if (shards) {
      const sd = `${out}/shard-${String(res.properties % shards).padStart(2, '0')}`;
      if (!madeShard.has(sd)) { mkdirSync(sd, { recursive: true }); madeShard.add(sd); }
      writeFileSync(`${sd}/${id}.zip`, zipBuffer(Object.entries(files).map(([f, v]) => [`data/${f}`, Buffer.from(JSON.stringify(v) + '\n')])));
      res.files += Object.keys(files).length;
    } else {
      const dir = `${out}/${id}/data`; mkdirSync(dir, { recursive: true });
      for (const [f, v] of Object.entries(files)) { writeFileSync(`${dir}/${f}`, JSON.stringify(v) + '\n'); res.files++; }
    }
    res.properties++;
  }
  const top = (m) => Object.fromEntries([...m.entries()].sort((x, y) => y[1] - x[1]).slice(0, 60));
  const rollPins = seen;
  console.log(JSON.stringify({ source: src, input_rows: inputRows, ...res,
    improvement_pins_not_on_roll: opt('--pins') || opt('--sample') ? null : [...imps.keys()].filter((k) => !rollPins.has(k)).length,
    land_pins_not_on_roll: opt('--pins') || opt('--sample') ? null : [...lands.keys()].filter((k) => !rollPins.has(k)).length,
    unmapped: Object.fromEntries(Object.entries(UNMAPPED).map(([k, m]) => [k, top(m)])), seed_group: groups.seed, county_group: groups.county }));
}
