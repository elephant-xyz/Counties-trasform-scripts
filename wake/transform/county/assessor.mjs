// Wake County, NC: real-estate accounts (REIDs) that the GIS Parcels layer has no polygon for, from the
// Wake County Tax Administration daily real estate extract (https://services.wake.gov/realdata_extracts/).
// Added 2026-11-16 to transform.mjs, which still writes every GIS row exactly as before.
//
// Source: one GET of RealEstData<MMDDYYYY>.zip (repair/permits/fetch-file.mjs, receipt beside it in
// repair/wake-nc/source/), read straight out of the received ZIP after checking its sha256 against the
// receipt. Fixed-width text, one line per building card (Record Layout as of 1/14/2019, codes per
// CodeDescriptions.pdf; copies in repair/wake-nc/assessor/terms/).
//
// Who is added: a REID in the extract that no GIS polygon carries, except the 41 TEST / "VARIOUS <town>"
// placeholder accounts (REID >= 0888800). These are condominium units (each unit is its own account on the
// complex's PIN with a PIN extension), leaseholds and leasehold improvements, air rights, and a few
// parcels the Nov 10 layer did not have yet.
//
// Identity: request_identifier and folder = REID (the extract's account key; Wake's own account page is
// Account.asp?id=<REID>). parcel_identifier = the 10-digit PIN that Wake's account page shows for the
// account (PIN_NUM of the extract's "Parcel Identification" without its map sheet and extension); a
// condominium unit therefore shares its complex polygon's PIN, as on Wake's site. No geometry: an
// account without its own polygon never borrows the complex's.
//
// Property facts only: no owner name, no mailing address (Owner 1/2 and Mailing Address 1-3 are never
// read), unlike the GIS rows, which carry the current owner.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { link, propertyCore } from '../engine.mjs';
import { TYPE_USAGE } from './transform.mjs';

const str = (v) => (v == null ? null : String(v).replace(/\s+/g, ' ').trim() || null);
const int = (v) => { const s = str(v); if (s == null || !/^-?\d+(\.\d+)?$/.test(s)) return null; return Number(s); };

// Record Layout (start, width), 1-based.
const F = {
  reid: [176, 7], card: [183, 3], cards: [186, 3], stnum: [189, 6], stpre: [195, 2], stname: [197, 25], stype: [222, 4],
  stsuf: [226, 2], stmisc: [230, 5], saleTotal: [274, 11], saleDate: [285, 10], bldg: [295, 11], land: [306, 11],
  pin: [317, 19], billing: [345, 1], desc: [346, 40], landClass: [386, 1], deedBook: [387, 6], deedPage: [393, 6],
  deedDate: [399, 10], yearBuilt: [456, 4], units: [466, 6], heated: [472, 11], acres: [266, 8], style: [511, 1],
  city: [612, 3], typeUse: [654, 3], zip: [707, 5],
};
const field = (line, k) => line.slice(F[k][0] - 1, F[k][0] - 1 + F[k][1]);

// Code -> the decoded value the GIS layer carries for the same code. Every pair below was checked on the
// 439,427 accounts present in both sources (extract code vs GIS decode, one decode per code).
export const TYPE_USE = { '01': 'SINGLFAM', '02': 'TWOFAM', '03': 'THREEFAM', '04': 'FOURFAM', '05': 'MUTFAM', '06': 'RES/BUS', '07': 'GRDN APT', '08': 'THSE APT', '09': 'ELEV APT', '10': 'COMRMHSE', 11: 'BANK BLD', 12: 'DI BANK', 14: 'BOWLING', 15: 'HEALTH', 16: 'DAY CARE', 17: 'CLUB HSE', 18: 'BATH HSE', 19: 'SALE/SER', 20: 'SER GARG', 21: 'O D PARK', 22: 'OIL CHG', 23: 'AUTO CW', 24: 'WAND CW', 25: 'SERV STA', 27: 'GAS ONLY', 28: 'H/M-FULL', 29: 'H/M-LIMT', 30: 'H/M-ES', 31: 'H/M-HR', 32: 'H/M-INDE', 34: 'OFC GROSS', 35: 'RES CONV', 36: 'MED OFC GROSS', 37: 'OFC/APT', 38: 'HR OFFC', 39: 'RESTAURA', 40: 'FASTFOOD', 41: 'DRIVE-IN', 42: 'STR BLDG', 43: 'BAR/CLUB', 44: 'CAFETERI', 45: 'CONCESS', 46: 'CONV STORE', 47: 'SNGL TEN', 48: 'MULT TEN', 49: 'SUPR MKT', 50: 'DISC STR', 51: 'DEPT STR', 52: 'BULK RET', 53: 'REG MALL', 54: 'COMM S/C', 55: 'NBHD S/C', 56: 'JR ANCH', 57: 'STOR/APT', 58: 'STOR/OFC', 59: 'ST/OFC/A', 60: 'JR DEPT', 61: 'DRUGSTOR', 63: 'VET CLIN', 64: 'CLINIC', 65: 'CLUB', 66: 'CHURCH', 67: 'DORMTY', 68: 'FIRE STA', 69: 'GYM', 70: 'HOSPITAL', 71: 'LIBRARY', 72: 'MOBILE', 73: 'MUNC BLD', 74: 'NURSG HM', 75: 'FUNERAL', 76: 'REST  HM', 77: 'SCHOOL', 78: 'THEATRE', 79: 'LT MANUF', 80: 'MANUF', 81: 'PHARM', 82: 'PREFAB', 83: 'WAREHSE', 84: 'BULK/DIST', 85: 'FLEX WHSE', 86: 'MINIWHSE', 88: 'CHEM PLN', 89: 'BIOLOGY', 90: 'RESEARCH', 91: 'HANGAR', 92: 'POWER HS', 93: 'KENNEL', 94: 'TEL EXCH', 95: 'TRK TERM', 96: 'LABRATRY', 97: 'STABLE', 99: 'SPECIAL WRITE-IN', 100: 'STUDENT', 102: 'MUSEUM', 103: 'CAR SALES', 104: 'FRATRNTY', 105: 'SORORITY', 106: 'POST OFC', 107: 'ARMORY', 108: 'GROUP HM', 109: 'RESTROOM', 110: 'GUARDHSE', 111: 'PRISON', 113: 'ARENA', 114: 'RESRMHSE', 115: 'SKATERNK', 200: 'SER GAR PREM', 210: 'PUB PKDK', 340: 'OFC GROSS', 360: 'MED OFC GROSS' };
const CITY = { ANG: 'ANGIER', APE: 'APEX', CAR: 'CARY', CLA: 'CLAYTON', DUR: 'DURHAM', FUQ: 'FUQUAY-VARINA', GAR: 'GARNER', HOL: 'HOLLY SPRINGS', KNI: 'KNIGHTDALE', MOR: 'MORRISVILLE', RAL: 'RALEIGH', ROL: 'ROLESVILLE', WAK: 'WAKE FOREST', WEN: 'WENDELL', ZEB: 'ZEBULON' };
// Design style letter -> structure facts (same unambiguous styles the GIS transform maps).
const STYLE = { C: { architectural_style_type: null, attachment_type: 'Attached' }, G: { architectural_style_type: 'Ranch' }, K: { architectural_style_type: 'Contemporary' }, F: { architectural_style_type: 'Colonial' } };
// Residential type-and-use codes (Record codes 1-10, 100, 101) and their property type off a condominium.
const RES_TYPE = { '01': { property_type: 'SingleFamily' }, '02': { property_type: '2Units', structure_form: 'Duplex', number_of_units_type: 'Two' }, '03': { property_type: '3Units', structure_form: 'Triplex', number_of_units_type: 'Three' }, '04': { property_type: '4Units', structure_form: 'Quadplex', number_of_units_type: 'Four' }, '05': {}, '06': {}, '07': { property_type: 'Apartment' }, '08': { property_type: 'Apartment' }, '09': { property_type: 'Apartment' }, '10': {}, 100: { property_type: 'Apartment' }, 101: { property_type: 'Apartment' } };
// Land class (CodeDescriptions) -> usage, only for classes that name a use on their own (as the GIS
// transform's LAND_USAGE does); used when the account has no type-and-use code.
const LAND_USAGE = { C: 'Commercial', D: 'Industrial', F: 'Agricultural', G: 'Residential', I: 'ResidentialCommonElementsAreas', J: 'MortuaryCemetery', K: 'Retirement', M: 'Residential', T: 'MobileHomePark', U: 'GolfCourse', W: 'Utility', Y: 'TimberLand', Z: 'Agricultural', S: 'Utility' };
const TEST_REID = '0888800';

/** Check the ZIP against its receipt; return { req, meta, zip, member }. */
export function receipt(dir) {
  const zips = readdirSync(dir).filter((f) => /^RealEstData\d{8}\.zip$/.test(f)).sort();
  if (!zips.length) return null;
  const zip = `${dir}/${zips.at(-1)}`;
  const r = JSON.parse(readFileSync(`${zip}.receipt.json`, 'utf8'));
  const sha = createHash('sha256').update(readFileSync(zip)).digest('hex');
  if (sha !== r.sha256) throw new Error(`${zip}: sha256 ${sha} does not match its receipt ${r.sha256}`);
  return { req: { method: 'GET', url: r.request.url }, meta: { url: r.request.url, sha256: sha, last_modified: r.headers['last-modified'], fetched_at: r.fetched_at }, zip, member: zips.at(-1).replace(/\.zip$/, '.txt') };
}

/** Accounts to add. gisReids: REIDs the GIS rows carry; gisIds: the property ids GIS rows produce. */
export async function loadAssessor(dir, gisReids, gisIds) {
  const rc = receipt(dir);
  if (!rc) return null;
  const p = spawn('unzip', ['-p', rc.zip, rc.member], { stdio: ['ignore', 'pipe', 'inherit'] });
  const acc = new Map(); let lines = 0;
  for await (const raw of createInterface({ input: p.stdout.setEncoding('latin1'), crlfDelay: Infinity })) {
    if (!raw) continue;
    lines++;
    if (raw.length !== 711) throw new Error(`${rc.member} line ${lines}: ${raw.length} characters, layout ends at 711`);
    const reid = str(field(raw, 'reid'));
    if (!/^\d{7}$/.test(reid)) throw new Error(`${rc.member} line ${lines}: REID ${reid}`);
    (acc.get(reid) ?? acc.set(reid, []).get(reid)).push(raw);
  }
  const stats = { source: rc.meta, card_lines: lines, accounts: acc.size, test_accounts: 0, in_gis: 0, gis_reids_not_in_extract: 0, added: {} };
  for (const r of gisReids) if (!acc.has(r)) stats.gis_reids_not_in_extract++;
  const records = [];
  for (const [reid, cards] of acc) {
    if (reid >= TEST_REID) { stats.test_accounts++; continue; }
    if (gisReids.has(reid)) { stats.in_gis++; continue; }
    if (gisIds.has(reid)) throw new Error(`REID ${reid} collides with a GIS property id`);
    cards.sort((a, b) => Number(str(field(a, 'card'))) - Number(str(field(b, 'card'))));
    const rec = { reid, cards, ...kindOf(cards[0]) };
    stats.added[rec.kind] = (stats.added[rec.kind] ?? 0) + 1;
    records.push(rec);
  }
  records.sort((a, b) => (a.reid < b.reid ? -1 : 1));
  return { records, req: rc.req, stats };
}

function pinOf(line) {
  const m = str(field(line, 'pin'))?.match(/^(\d{4})\.\d\d (\d\d) (\d{4}) (\d{3})$/);
  if (!m) throw new Error(`unexpected Parcel Identification ${field(line, 'pin')}`);
  return { pin: m[1] + m[2] + m[3], ext: m[4] };
}

function kindOf(c1) {
  const { pin, ext } = pinOf(c1);
  const lc = str(field(c1, 'landClass')), ds = str(field(c1, 'style')), desc = str(field(c1, 'desc')) ?? '';
  let kind;
  if (lc === 'L' || /LEASEHOLD|LEAS\b/.test(desc)) kind = 'leasehold';
  else if (ext !== '000' && (lc === 'N' || lc === 'O' || ds === 'D')) kind = 'condo-unit';
  else if (ext === '000') kind = 'parcel';
  else kind = 'other-account';
  return { pin, ext, kind };
}

const LOT_NULLS = ['lot_length_feet', 'lot_width_feet', 'landscaping_features', 'view', 'fencing_type', 'fence_height', 'fence_length', 'driveway_material', 'driveway_condition', 'lot_condition_issues'];
const isoDay = (v) => (/^\d{4}-\d\d-\d\d$/.test(str(v) ?? '') ? str(v) : null);

/** One added account -> output-contract files (Seed + County). STRUCTURE_NULLS from transform.mjs. */
export function transformAssessor(rec, req, groups, STRUCTURE_NULLS) {
  const files = {}; const county = {}; const seed = {};
  const rel = (name, from, to) => { files[name] = { from: link(from), to: link(to) }; return link(name); };
  const c1 = rec.cards[0]; const f = (k) => str(field(c1, k));
  const base = { source_http_request: req, request_identifier: rec.reid };
  const unmapped = [];

  const tuCode = f('typeUse'); const tu = tuCode ? String(Number(tuCode)).padStart(2, '0') : null;
  const tuKey = tu && TYPE_USE[tu] ? tu : tu && TYPE_USE[Number(tu)] ? Number(tu) : null;
  if (tu && tuKey == null) unmapped.push(`type-use ${tu}`);
  const decode = tuKey != null ? TYPE_USE[tuKey] : null;
  const res = tuKey != null ? RES_TYPE[tuKey] : null;
  const lc = f('landClass');
  const bldg = int(f('bldg')), land = int(f('land'));
  const improved = (bldg ?? 0) > 0 || !!tu;

  const prop = { property_type: 'LandParcel' };
  if (rec.kind === 'condo-unit') { prop.property_type = res ? 'Condominium' : 'Unit'; prop.ownership_estate_type = 'Condominium'; }
  else if (rec.kind === 'leasehold') { prop.property_type = improved ? 'Building' : 'LandParcel'; prop.ownership_estate_type = 'Leasehold'; }
  else {
    if (lc === 'V' && !improved) prop.property_type = 'VacantLand';
    if (res?.property_type) Object.assign(prop, res);
    if (f('billing') === '5') prop.ownership_estate_type = 'LifeEstate';
  }
  const usage = (decode && TYPE_USAGE[decode]) ?? (res ? 'Residential' : null) ?? (!tu ? LAND_USAGE[lc] ?? null : null);
  if (usage) prop.property_usage_type = usage;
  if (lc === 'V' && !improved) prop.build_status = 'VacantLand'; else if (improved) prop.build_status = 'Improved';
  const year = int(f('yearBuilt'));
  if (year != null && year >= 1700 && year <= 2100) prop.property_structure_built_year = year;
  const heated = rec.cards.reduce((t, c) => t + (int(str(field(c, 'heated'))) ?? 0), 0);
  if (heated >= 10) prop.livable_floor_area = String(Math.round(heated));
  const units = rec.cards.reduce((t, c) => t + (int(str(field(c, 'units'))) ?? 0), 0);
  if (units > 0 && Number.isInteger(units)) prop.number_of_units = units;

  // Situs as the GIS SITE_ADDRESS is composed (number, prefix, name, type, suffix, misc/unit).
  const num = f('stnum');
  const street = [num && /^\d+$/.test(num) ? String(Number(num)) : num, f('stpre'), f('stname'), f('stype'), f('stsuf'), f('stmisc')].filter(Boolean).join(' ') || null;
  const cityCode = f('city'); const city = cityCode ? CITY[cityCode] ?? null : null;
  if (cityCode && !city) unmapped.push(`city ${cityCode}`);
  const zip = /^\d{5}$/.test(f('zip') ?? '') && f('zip') !== '00000' ? f('zip') : null; // 00000 is the extract's no-ZIP value
  propertyCore({
    files, seed, county, base, parcelId: rec.pin,
    property: { ...prop, property_legal_description_text: f('desc') },
    address: {
      unnormalized_address: street && f('stname') ? [street, city, ['NC', zip].filter(Boolean).join(' ')].filter(Boolean).join(', ') : null,
      ...(street && f('stname') ? { state_code: 'NC', country_code: 'US' } : {}),
      ...(street && f('stname') && city ? { city_name: city } : {}),
      ...(street && f('stname') && zip ? { postal_code: zip } : {}),
      ...(city ? { municipality_name: city } : {}),
    },
  });

  const acres = int(f('acres'));
  if (acres != null && acres > 0) {
    files['lot.json'] = { ...base, ...Object.fromEntries(LOT_NULLS.map((k) => [k, null])), lot_size_acre: Math.round(acres * 10000) / 10000, lot_area_sqft: null, lot_type: acres > 0.25 ? 'GreaterThanOneQuarterAcre' : 'LessThanOrEqualToOneQuarterAcre' };
    county.property_has_lot = rel('relationship_property_lot.json', 'property.json', 'lot.json');
  }

  if (bldg != null || land != null) {
    files['tax_1.json'] = {
      ...base, tax_year: null,
      ...(bldg != null && land != null ? { property_assessed_value_amount: bldg + land } : {}),
      property_land_amount: land, property_building_amount: bldg,
      monthly_tax_amount: null, period_start_date: null, period_end_date: null,
    };
    county.property_has_tax = [rel('relationship_property_tax_1.json', 'property.json', 'tax_1.json')];
  }

  const style = STYLE[f('style')];
  if (style) {
    const s = Object.fromEntries(Object.entries(style).filter(([, v]) => v != null));
    files['structure.json'] = { ...base, ...Object.fromEntries(STRUCTURE_NULLS.map((k) => [k, null])), ...s };
    county.property_has_structure = rel('relationship_property_structure.json', 'property.json', 'structure.json');
  }

  // Transfers, as in the GIS transform but with no owner: last sale and the current deed.
  const saleDate = isoDay(f('saleDate')), deedDate = isoDay(f('deedDate'));
  const price = int(f('saleTotal'));
  const book = f('deedBook'), page = f('deedPage');
  const hasDeed = !!(book && page && !/^0+$/.test(book));
  const transfers = [];
  if (saleDate) transfers.push({ date: saleDate, price: price > 0 ? price : null, deed: hasDeed && deedDate === saleDate });
  if (hasDeed && deedDate && deedDate !== saleDate) transfers.push({ date: deedDate, price: null, deed: true });
  transfers.sort((x, y) => (y.date ?? '').localeCompare(x.date ?? ''));
  const sales = []; const deeds = [];
  transfers.forEach((t, i) => {
    const n = i + 1;
    files[`sales_history_${n}.json`] = { ...base, ownership_transfer_date: t.date, ...(t.price != null ? { purchase_price_amount: t.price } : {}) };
    sales.push(rel(`relationship_property_sales_history_${n}.json`, 'property.json', `sales_history_${n}.json`));
    if (t.deed) {
      files[`deed_${n}.json`] = { ...base, book, page };
      deeds.push(rel(`relationship_sales_history_deed_${n}.json`, `sales_history_${n}.json`, `deed_${n}.json`));
    }
  });
  if (sales.length) county.property_has_sales_history = sales;
  if (deeds.length) county.sales_history_has_deed = deeds;

  files[`${groups.seed}.json`] = { label: 'Seed', relationships: seed };
  files[`${groups.county}.json`] = { label: 'County', relationships: county };
  return { files, unmapped, addressed: files['address.json'].unnormalized_address != null, transfers: transfers.length };
}
