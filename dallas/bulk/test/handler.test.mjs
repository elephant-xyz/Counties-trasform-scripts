// node --test dallas/bulk/test/*.test.mjs  (synthetic fixtures only: invented accounts, names and addresses)
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildGroup, seedFiles, dcadRequest, rollKey, parseOwner, mailingOf, repairSiteAddress, streetWithoutNumber, uspsState, deedRef, trwLevy, levyComplete, classify, layouts, primaryBuilding, handler } from '../handler.js';
import { parseCsvLine, trwRow, zipEntries, memberStream } from '../split.mjs';
import { zipFiles } from '../zip.mjs';

const URL_CUR = 'https://www.dallascad.org/ViewPDFs.aspx?type=3&id=%5C%5CDCAD.ORG%5CWEB%5CWEBDATA%5CWEBFORMS%5CDATA%20PRODUCTS%5CDCAD2026_CURRENT.ZIP';
const url = (f) => URL_CUR.replace('DCAD2026_CURRENT.ZIP', f);
const ROLLS = {
  '2022_CERTIFIED': dcadRequest(url('DCAD2022_CERTIFIED_07252022.ZIP')),
  '2023_CERTIFIED': dcadRequest(url('DCAD2023_CERTIFIED_07252023.zip')),
  '2026_CURRENT': dcadRequest(URL_CUR),
  '2027_CURRENT': dcadRequest(url('DCAD2027_CURRENT.zip')),
};
const source = { rolls: Object.fromEntries(Object.entries(ROLLS).map(([k, request]) => [k, { request }])), anchor: '2026_CURRENT' };

function info(acct, o = {}) {
  return { ACCOUNT_NUM: acct, APPRAISAL_YR: '2026', DIVISION_CD: 'RES', BIZ_NAME: '', OWNER_NAME1: 'SAMPLE JANE Q', OWNER_NAME2: '', EXCLUDE_OWNER: 'N',
    OWNER_ADDRESS_LINE1: '', OWNER_ADDRESS_LINE2: '100 EXAMPLE ST', OWNER_ADDRESS_LINE3: '', OWNER_ADDRESS_LINE4: '', OWNER_CITY: 'DALLAS',
    OWNER_STATE: 'TEXAS', OWNER_ZIPCODE: '752010001', OWNER_COUNTRY: 'UNITED STATES OF AMERICA', STREET_NUM: '100', STREET_HALF_NUM: '',
    FULL_STREET_NAME: 'EXAMPLE ST', BLDG_ID: '', UNIT_ID: '', PROPERTY_CITY: 'DALLAS', PROPERTY_ZIPCODE: '752010001', LEGAL1: 'TEST ADDN',
    LEGAL2: 'BLK 1/100 LT 2', LEGAL3: '', LEGAL4: 'INT202300000001 DD01012023 CO-DC', LEGAL5: '', DEED_TXFR_DATE: '01/05/2023', ...o };
}
function apprl(acct, o = {}) {
  return { ACCOUNT_NUM: acct, APPRAISAL_YR: '2026', IMPR_VAL: '200000.00', LAND_VAL: '50000.00', AG_USE_VAL: '0', TOT_VAL: '250000.00',
    HMSTD_CAP_VAL: '240000.00', CITY_JURIS_DESC: 'DALLAS', ISD_JURIS_DESC: 'DALLAS ISD', SPECIAL_DIST_JURIS_DESC: 'UNASSIGNED',
    CITY_TAXABLE_VAL: '230000', COUNTY_TAXABLE_VAL: '230000', ISD_TAXABLE_VAL: '220000', HOSPITAL_TAXABLE_VAL: '230000',
    COLLEGE_TAXABLE_VAL: '230000', SPECIAL_DIST_TAXABLE_VAL: '0', DIVISION_CD: 'RES', BLDG_CLASS_CD: '21', SPTD_CODE: 'A11', ...o };
}
function resDetail(acct, o = {}) {
  return { ACCOUNT_NUM: acct, TAX_OBJ_ID: acct, BLDG_CLASS_DESC: '21', YR_BUILT: '1990', EFF_YR_BUILT: '1995', TOT_LIVING_AREA_SF: '1800',
    PCT_COMPLETE: '100.00', NUM_STORIES_DESC: 'ONE STORY', CONSTR_FRAM_TYP_DESC: 'FRAME', FOUNDATION_TYP_DESC: 'SLAB', HEATING_TYP_DESC: 'CENTRAL FULL',
    AC_TYP_DESC: 'CENTRAL FULL', FENCE_TYP_DESC: 'WOOD', EXT_WALL_DESC: 'BRICK VENEER', BASEMENT_DESC: 'NONE', ROOF_TYP_DESC: 'GABLE',
    ROOF_MAT_DESC: 'COMP SHINGLES', NUM_KITCHENS: '1', NUM_FULL_BATHS: '2', NUM_HALF_BATHS: '1', NUM_BEDROOMS: '3', SPA_IND: 'N', POOL_IND: 'N',
    DECK_IND: 'N', NUM_UNITS: '1', ...o };
}
const land = (acct, o = {}) => ({ ACCOUNT_NUM: acct, SECTION_NUM: '1', ZONING: 'SINGLE FAMILY 7500 SQFT', FRONT_DIM: '60', DEPTH_DIM: '120', AREA_SIZE: '7200.000', AREA_UOM_DESC: 'SQUARE FEET', ...o });
const cap = (acct, cur, other = {}) => ({ parcel_identifier: acct, source, records: { '2026_CURRENT': cur, ...other } });
const trw = (acct, rows) => ({ parcel_identifier: acct, records: { trw: rows.map(([y, cents]) => ({ ACCOUNT: acct.padEnd(34), YEAR: String(y), LEVY: String(cents).padStart(11, '0') })) } });
const byClass = (g) => { const o = {}; for (const e of g.entities) (o[e.name.replace(/_\d+$/, '')] ||= []).push(e.obj); return o; };
const rels = (g, t) => g.relationships.filter((r) => r.type === t);
// lexicon #225: an entity's request is the source_http_request_<n> its <class>_has_source_http_request link points to
const reqOf = (g, name) => { const r = g.relationships.find((x) => x.from === name && x.type.endsWith('_has_source_http_request')); return r && g.entities.find((e) => e.name === r.to).obj; };

test('Seed: site line, city without "(DALLAS CO)", ZIP+4, block/lot only for a plain BLK/LT legal line', () => {
  const req = dcadRequest(URL_CUR);
  assert.deepEqual(req.multiValueQueryString, { id: ['\\\\DCAD.ORG\\WEB\\WEBDATA\\WEBFORMS\\DATA PRODUCTS\\DCAD2026_CURRENT.ZIP'], type: ['3'] });
  assert.equal(req.url, 'https://www.dallascad.org/ViewPDFs.aspx');
  const { parcel, address, request } = seedFiles(info('0000010000000000A', { PROPERTY_CITY: 'GARLAND (DALLAS CO)', BLDG_ID: 'B', UNIT_ID: '204' }), req);
  assert.deepEqual(parcel, { parcel_identifier: '0000010000000000A' }); // lexicon #225: no request fields on the Seed
  assert.equal('source_http_request' in address || 'request_identifier' in address, false);
  assert.deepEqual(request, req);
  assert.equal(address.unnormalized_address, '100 EXAMPLE ST BLDG B UNIT 204, GARLAND, TX 75201');
  assert.equal(address.city_name, 'GARLAND'); assert.equal(address.municipality_name, 'GARLAND');
  assert.equal(address.plus_four_postal_code, '0001'); assert.equal(address.unit_identifier, '204');
  assert.equal(address.block, '1'); assert.equal(address.lot, '2');
  const noTown = seedFiles(info('00000100000000001', { PROPERTY_CITY: 'NO TOWN', PROPERTY_ZIPCODE: '', STREET_NUM: '0', LEGAL2: 'BLK 1 LT 2 ACS 0.5' }), req).address;
  assert.equal(noTown.unnormalized_address, 'EXAMPLE ST, TX');
  assert.equal(noTown.city_name, undefined); assert.equal(noTown.block, undefined); assert.equal(noTown.postal_code, undefined);
  assert.equal(seedFiles(info('00000100000000002', { LEGAL2: 'BLK 1/100 LT 1.1' }), req).address.lot, undefined);
  assert.equal(seedFiles(info('00000100000000003', { LEGAL2: 'BLK G-1 LT 25' }), req).address.block, 'G-1');
  assert.equal(seedFiles(info('00TEST0000000+001'), req).parcel.parcel_identifier, '00TEST0000000+001');
  assert.equal(rollKey('DCAD2025_CERTIFIED_07242025.zip'), '2025_CERTIFIED');
});

test('residential: property, lot, structure, utility, layouts, taxes, sales, deed, person owner', () => {
  const a = '00000100000000010';
  const g = buildGroup(cap(a, { ACCOUNT_INFO: [info(a)], ACCOUNT_APPRL_YEAR: [apprl(a)], RES_DETAIL: [resDetail(a)], LAND: [land(a)],
    RES_ADDL: [{ ACCOUNT_NUM: a, IMPR_TYP_DESC: 'ATTACHED GARAGE', AREA_SIZE: '400', YR_BUILT: '1000' }, { ACCOUNT_NUM: a, IMPR_TYP_DESC: 'POOL', AREA_SIZE: '450', YR_BUILT: '2010' }] },
  { '2022_CERTIFIED': { ACCOUNT_INFO: [info(a, { DEED_TXFR_DATE: '03/31/1994' })], ACCOUNT_APPRL_YEAR: [apprl(a, { APPRAISAL_YR: '2022', TOT_VAL: '200000.00', HMSTD_CAP_VAL: '180000.00' })] } }),
  trw(a, [[2026, 512345], [2026, 100000], [2025, 99]]), a, {});
  const c = byClass(g);
  const p = c.property[0];
  assert.equal(p.property_type, 'SingleFamily'); assert.equal(p.structure_form, 'SingleFamilyDetached'); assert.equal(p.build_status, 'Improved');
  assert.equal(p.number_of_units, 1); assert.equal(p.number_of_units_type, 'One'); assert.equal(p.livable_floor_area, '1800');
  assert.equal(p.property_legal_description_text, 'TEST ADDN; BLK 1/100 LT 2'); assert.equal(p.zoning, 'SINGLE FAMILY 7500 SQFT');
  assert.equal(c.lot[0].lot_area_sqft, 7200); assert.equal(c.lot[0].lot_type, 'LessThanOrEqualToOneQuarterAcre'); assert.equal(c.lot[0].fencing_type, 'Wood');
  assert.equal(c.structure[0].foundation_type, 'Slab on Grade'); assert.equal(c.structure[0].attachment_type, 'Detached');
  assert.equal(c.utility[0].cooling_system_type, 'CentralAir');
  const spaces = c.layout.map((l) => `${l.space_type}#${l.space_type_index}`);
  assert.deepEqual(spaces, ['Bedroom#1', 'Bedroom#2', 'Bedroom#3', 'Full Bathroom#1', 'Full Bathroom#2', 'Half Bathroom / Powder Room#1', 'Kitchen#1', 'Attached Garage#1', 'Outdoor Pool#1']);
  const garage = c.layout.find((l) => l.space_type === 'Attached Garage');
  assert.equal(garage.is_exterior, false); assert.equal(garage.built_year, undefined); assert.equal(garage.size_square_feet, 400);
  // taxes: certified 2022 (assessed = market), current 2026 (assessed = capped) with the Tax Office levy
  const [t22, t26] = c.tax;
  assert.equal(t22.tax_year, 2022); assert.equal(t22.property_assessed_value_amount, 200000); assert.equal(t22.homestead_cap_loss_amount, 20000);
  assert.equal(reqOf(g, 'tax_1').multiValueQueryString.id[0].endsWith('DCAD2022_CERTIFIED_07252022.ZIP'), true);
  assert.deepEqual(reqOf(g, 'tax_2'), ROLLS['2026_CURRENT']);
  for (const n of ['parcel', 'address_1', 'location_1', 'property_1']) assert.deepEqual(reqOf(g, n), ROLLS['2026_CURRENT']);
  // lexicon #238: the Seed's address is no class of the County group, so it is not linked
  assert.equal(g.relationships.some((r) => r.from === 'address' || r.to === 'address'), false);
  assert.ok(g.entities.every((e) => !('source_http_request' in e.obj) && !('request_identifier' in e.obj)));
  // one source_http_request entity per distinct request
  const reqs = g.entities.filter((e) => /^source_http_request_\d+$/.test(e.name)).map((e) => JSON.stringify(e.obj));
  assert.equal(new Set(reqs).size, reqs.length);
  for (const e of g.entities) if (!/^source_http_request_/.test(e.name)) assert.ok(reqOf(g, e.name), `${e.name} not linked to its request`);
  assert.equal(t26.tax_year, 2026); assert.equal(t26.property_assessed_value_amount, 240000); assert.equal(t26.yearly_tax_amount, 6123.45);
  // sales: the current transfer with deed and owner, then the earlier certified-roll transfer
  assert.deepEqual(c.sales_history.map((s) => s.ownership_transfer_date), ['2023-01-05', '1994-03-31']);
  assert.equal(c.deed[0].instrument_number, '202300000001');
  assert.deepEqual([c.person[0].last_name, c.person[0].first_name, c.person[0].middle_name], ['Sample', 'Jane', 'Q']);
  assert.equal(rels(g, 'sales_history_has_person')[0].from, 'sales_history_1');
  // the owner's mailing address is a normalized_address (lexicon #238): street parts, city, USPS state, ZIP+4
  assert.deepEqual(c.mailing_address[0], { street_number: '100', street_pre_directional_text: null, street_name: 'EXAMPLE', street_suffix_type: 'St',
    street_post_directional_text: null, unit_identifier: null, city_name: 'DALLAS', state_code: 'TX', postal_code: '75201', plus_four_postal_code: '0001',
    country_code: 'US', route_number: null });
  assert.equal(rels(g, 'person_has_mailing_address')[0].to, 'mailing_address_1');
  assert.equal(rels(g, 'normalized_address_has_source_http_request').length, 2); // address_1 and mailing_address_1
  // the Seed address is repaired into a normalized_address address_1 linked from property_has_address: no unnormalized
  // text and no township/range/section/block on it; block and lot are on the location
  assert.equal(rels(g, 'property_has_address')[0].to, 'address_1');
  assert.equal(c.address[0].street_name, 'EXAMPLE'); assert.equal(c.address[0].street_suffix_type, 'St');
  for (const k of ['unnormalized_address', 'township', 'range', 'section', 'block', 'lot']) assert.equal(k in c.address[0], false, k);
  assert.equal(rels(g, 'property_has_location')[0].to, 'location_1');
  assert.deepEqual(c.location[0], { township: null, range: null, section: null, block: '1', lot: '2' });
});

test('condo unit: Condominium estate, unit kept in the repaired address', () => {
  const a = '00C00000000000101';
  const g = buildGroup(cap(a, { ACCOUNT_INFO: [info(a, { UNIT_ID: '101', BLDG_ID: 'A', LEGAL2: 'BLK 2/200 LOT 1', OWNER_NAME1: 'EXAMPLE HOLDINGS LLC' })],
    ACCOUNT_APPRL_YEAR: [apprl(a, { SPTD_CODE: 'A13' })], RES_DETAIL: [resDetail(a, { NUM_BEDROOMS: '1', NUM_HALF_BATHS: '0' })], LAND: [] }), trw(a, []), a, {});
  const c = byClass(g);
  assert.equal(c.property[0].property_type, 'Condominium'); assert.equal(c.property[0].ownership_estate_type, 'Condominium');
  assert.equal(c.property[0].number_of_units_type, undefined);
  // the shared rules keep the building with the unit ("A UNIT 101"); see README "Known gaps"
  assert.match(c.address[0].unit_identifier, /\b101$/);
  assert.equal(c.company[0].name, 'EXAMPLE HOLDINGS LLC'); assert.equal(c.person, undefined);
  assert.equal(c.tax[0].yearly_tax_amount, null); // no TRW rows
  assert.equal(c.lot, undefined);
});

test('condo without a unit in its situs: address written without one, estate held (as Clark #997)', () => {
  const a = '00C00000000000102';
  const stats = {};
  const g = buildGroup(cap(a, { ACCOUNT_INFO: [info(a, { LEGAL2: 'BLK 2/200 LOT 1', LEGAL3: 'UNIT 611' })],
    ACCOUNT_APPRL_YEAR: [apprl(a, { SPTD_CODE: 'A13' })], RES_DETAIL: [resDetail(a)], LAND: [] }), trw(a, []), a, stats);
  const c = byClass(g);
  assert.equal(c.property[0].property_type, 'Condominium'); assert.equal(c.property[0].property_usage_type, 'Residential');
  assert.equal(c.property[0].ownership_estate_type, undefined);
  assert.equal(rels(g, 'property_has_address')[0].to, 'address_1');
  assert.equal(c.address[0].unit_identifier, null, 'the legal description unit is not used');
  assert.equal(stats.condo_estate_held_no_unit, 1);
  assert.equal(stats.address_repair_reason_UNIT_REQUIRED_NOT_FOUND, undefined);
});

test('vacant land: LandParcel (as Harris #1013), acreage lot, no structure, unsplittable owner name keeps no owner', () => {
  const a = '00000100000000020';
  const g = buildGroup(cap(a, { ACCOUNT_INFO: [info(a, { DIVISION_CD: 'COM', OWNER_NAME1: 'ALPHA BETA GAMMA DELTA', DEED_TXFR_DATE: '', LEGAL4: '' })],
    ACCOUNT_APPRL_YEAR: [apprl(a, { SPTD_CODE: 'C12', DIVISION_CD: 'COM', IMPR_VAL: '0', BLDG_CLASS_CD: 'LAND ONLY' })],
    COM_DETAIL: [{ ACCOUNT_NUM: a, TAX_OBJ_ID: a, BLDG_CLASS_DESC: 'LAND ONLY', GROSS_BLDG_AREA: '0', NUM_UNITS: '0', PCT_COMPLETE: '1.00' }],
    LAND: [land(a, { FRONT_DIM: '0', DEPTH_DIM: '0', AREA_SIZE: '2.500', AREA_UOM_DESC: 'ACRE' })] }), trw(a, []), a, {});
  const c = byClass(g);
  assert.equal(c.property[0].property_type, 'LandParcel'); assert.equal(c.property[0].property_usage_type, 'Commercial'); assert.equal(c.property[0].build_status, 'VacantLand');
  // a vacant class with an improvement value keeps VacantLand
  assert.equal(classify(apprl(a, { SPTD_CODE: 'C12', IMPR_VAL: '1000.00' }), [], [], {}).property_type, 'VacantLand');
  assert.equal(classify(apprl(a, { SPTD_CODE: 'C11', IMPR_VAL: '0' }), [], [], {}).property_type, 'LandParcel');
  assert.equal(c.lot[0].lot_area_sqft, 108900); assert.equal(c.lot[0].lot_size_acre, 2.5); assert.equal(c.lot[0].lot_type, 'GreaterThanOneQuarterAcre');
  assert.equal(c.structure, undefined); assert.equal(c.layout, undefined);
  assert.equal(c.sales_history, undefined); // no date, no deed, no owner
  assert.equal(parseOwner('ALPHA BETA GAMMA DELTA'), null);
});

test('commercial, several buildings: usage from the building class, primary building, sums, prior-roll and preliminary transfers', () => {
  const a = '00000100000000030';
  const b = (id, cls, area, o = {}) => ({ ACCOUNT_NUM: a, TAX_OBJ_ID: id, BLDG_CLASS_DESC: cls, YEAR_BUILT: '1980', GROSS_BLDG_AREA: area, NUM_STORIES: '2',
    CONSTR_TYP_DESC: 'C-MASONRY, BLOCK, TILT-WALL', FOUNDATION_TYP_DESC: 'CONCRETE SLAB', BASEMENT_DESC: 'NONE', HEATING_TYP_DESC: 'CENTRAL HEAT',
    AC_TYP_DESC: 'CENTRAL A/C', NUM_UNITS: '0', PCT_COMPLETE: '1.00', ...o });
  const cd = [b(`${a.slice(0, 16)}1`, 'STORAGE WAREHOUSE', '1000', { YEAR_BUILT: '1975', NUM_STORIES: '1' }), b(a, 'OFFICE BUILDING', '9000')];
  const g = buildGroup(cap(a, { ACCOUNT_INFO: [info(a, { DIVISION_CD: 'COM', OWNER_NAME1: 'EXAMPLE PARTNERS LP', LEGAL4: 'VOL2001001/0001 DD01012001 CO-DC', DEED_TXFR_DATE: '02/01/2001' })],
    ACCOUNT_APPRL_YEAR: [apprl(a, { SPTD_CODE: 'F10', DIVISION_CD: 'COM', BLDG_CLASS_CD: 'OFFICE BUILDING', ISD_JURIS_DESC: 'PLANO ISD' })], COM_DETAIL: cd, LAND: [land(a)] },
  { '2023_CERTIFIED': { ACCOUNT_INFO: [info(a, { DEED_TXFR_DATE: '06/01/1999' })], ACCOUNT_APPRL_YEAR: [apprl(a, { APPRAISAL_YR: '2023' })] },
    '2027_CURRENT': { ACCOUNT_INFO: [info(a, { DEED_TXFR_DATE: '09/01/2026' })], ACCOUNT_APPRL_YEAR: [] } }), trw(a, [[2026, 1000]]), a, {});
  const c = byClass(g);
  assert.equal(c.property[0].property_type, 'LandParcel'); assert.equal(c.property[0].property_usage_type, 'OfficeBuilding');
  assert.equal(c.property[0].total_area, '10000'); assert.equal(c.property[0].property_structure_built_year, 1975);
  assert.equal(primaryBuilding(cd, a).BLDG_CLASS_DESC, 'OFFICE BUILDING');
  assert.equal(c.structure[0].number_of_buildings, 2); assert.equal(c.structure[0].number_of_stories, 2);
  assert.equal(c.structure[0].primary_framing_material, 'Masonry'); assert.equal(c.structure[0].foundation_material, 'Poured Concrete');
  assert.equal(c.utility[0].heating_system_type, 'Central');
  assert.deepEqual(c.deed[0], { volume: '2001001', page: '0001' });
  assert.deepEqual(reqOf(g, 'deed_1'), ROLLS['2026_CURRENT']);
  // the 2027 preliminary roll's later transfer is kept as its own dated sale
  assert.deepEqual(c.sales_history.map((s) => s.ownership_transfer_date), ['2001-02-01', '1999-06-01', '2026-09-01']);
  assert.equal(c.tax.find((t) => t.tax_year === 2026).yearly_tax_amount, null); // PLANO ISD is not collected by the Tax Office
  assert.equal(levyComplete(apprl(a)), true);
});

test('multi-dwelling and duplex rules; owner, mailing and deed parsers', () => {
  const a = '00000100000000040';
  const rd = [resDetail(a, { TAX_OBJ_ID: `${a.slice(0, 16)}2`, NUM_BEDROOMS: '2' }), resDetail(a, { NUM_UNITS: '2' })];
  const cls = classify(apprl(a, { SPTD_CODE: 'B12' }), [rd[1]], [], {});
  assert.equal(cls.property_type, 'Duplex'); assert.equal(cls.number_of_units_type, 'Two');
  const g = buildGroup(cap(a, { ACCOUNT_INFO: [info(a)], ACCOUNT_APPRL_YEAR: [apprl(a, { SPTD_CODE: 'B12' })], RES_DETAIL: rd, LAND: [land(a)] }), trw(a, []), a, {});
  const c = byClass(g);
  assert.equal(c.structure[0].number_of_buildings, 2);
  assert.equal(c.layout.filter((l) => l.space_type === 'Bedroom').length, 3); // the primary dwelling's rooms
  assert.equal(layouts([resDetail(a, { POOL_IND: 'Y', SPA_IND: 'Y', NUM_BEDROOMS: '0', NUM_FULL_BATHS: '0', NUM_HALF_BATHS: '0', NUM_KITCHENS: '0' })], []).map((l) => l.space_type).join(), 'Outdoor Pool,Hot Tub / Spa Area');
  assert.deepEqual(parseOwner('DOE JOHN A JR & MARY'), { kind: 'person', last_name: 'Doe', first_name: 'John', middle_name: 'A', suffix_name: 'Jr.' });
  assert.equal(parseOwner('R&N SAMPLE INVESTMENTS LLC').name, 'R&N SAMPLE INVESTMENTS LLC');
  assert.equal(parseOwner('SAMPLE FAMILY TRUST &').name, 'SAMPLE FAMILY TRUST');
  assert.equal(mailingOf({ OWNER_ADDRESS_LINE2: '1 MAIN ST', OWNER_CITY: 'TORONTO M5S 2B7', OWNER_STATE: 'ONTARIO', OWNER_ZIPCODE: '00000-0000', OWNER_COUNTRY: 'CANADA' }), null);
  assert.deepEqual(deedRef('vol2004182/7985 dd09162004 co-dc'), { volume: '2004182', page: '7985' });
  assert.equal(deedRef('              CO-DALLAS'), null);
  assert.equal(trwLevy([{ YEAR: '2026', LEVY: '00000012345' }, { YEAR: '2026', LEVY: '00000000005' }], 2026), 123.5);
});

test('handler writes through ctx; split helpers parse CSV, TRW and zip members', async () => {
  const a = '00000100000000050';
  const written = []; const relsOut = [];
  const caps = { cama: cap(a, { ACCOUNT_INFO: [info(a)], ACCOUNT_APPRL_YEAR: [apprl(a)], RES_DETAIL: [resDetail(a)], LAND: [land(a)] }), 'tax-roll': trw(a, []) };
  await handler({ input: { parcel: { parcel_identifier: a }, source_http_request: ROLLS['2026_CURRENT'], captures: { captures: [{ name: 'cama' }, { name: 'tax-roll' }] } }, readCapture: async (n) => JSON.stringify(caps[n]),
    writeJson: async (n, o) => written.push([n, o]), writeRelationship: async (r) => relsOut.push(r) });
  assert.ok(written.some(([n]) => n === 'property_1'));
  // elephant-cli transform stages no Seed: the handler writes the input's parcel itself, first, and never a Seed address
  assert.deepEqual(written[0], ['parcel', { parcel_identifier: a }]);
  assert.ok(!written.some(([n]) => n === 'address'));
  assert.ok(relsOut.some((r) => r.type === 'property_has_parcel' && r.to === 'parcel'));
  assert.ok(relsOut.some((r) => r.type === 'parcel_has_source_http_request' && r.from === 'parcel' && written.some(([n]) => n === r.to)));
  assert.deepEqual(parseCsvLine('"A","B ""Q"", C","",""'), ['A', 'B "Q", C', '', '']);
  assert.equal(parseCsvLine('"open'), null);
  const line = `${a.padEnd(34)}2026${'1002'}${a.padEnd(34)}00000012345`;
  assert.equal(trwRow(line).LEVY, '00000012345'); assert.equal(trwRow(line).YEAR, '2026');
  const dir = mkdtempSync(path.join(os.tmpdir(), 'dallas-test-'));
  try {
    const f = path.join(dir, 'x.zip');
    writeFileSync(f, zipFiles([['T/ACCOUNT_INFO.CSV', '"ACCOUNT_NUM"\n"X"\n']]));
    const [e] = zipEntries(f);
    assert.equal(e.name, 'T/ACCOUNT_INFO.CSV');
    let text = ''; for await (const d of memberStream(f, e)) text += d;
    assert.equal(text, '"ACCOUNT_NUM"\n"X"\n');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('lexicon-invalid source values: sub-1 sq ft land, 1 sq ft commercial area, hyphen-space and irrevocable owner names', () => {
  const a = '00000100000000040';
  const g = buildGroup(cap(a, { ACCOUNT_INFO: [info(a, { DIVISION_CD: 'COM', OWNER_NAME1: 'ALPHA- BETA GAMMA' })],
    ACCOUNT_APPRL_YEAR: [apprl(a, { SPTD_CODE: 'F10', DIVISION_CD: 'COM', BLDG_CLASS_CD: 'SPECIAL' })],
    COM_DETAIL: [{ ACCOUNT_NUM: a, TAX_OBJ_ID: a, BLDG_CLASS_DESC: 'SPECIAL', YEAR_BUILT: '1950', GROSS_BLDG_AREA: '1', NUM_UNITS: '0', PCT_COMPLETE: '1.00' }],
    LAND: [land(a, { FRONT_DIM: '0', DEPTH_DIM: '0', AREA_SIZE: '.230', AREA_UOM_DESC: 'SQUARE FEET' })] }), trw(a, []), a, {});
  const c = byClass(g);
  assert.equal(c.property[0].total_area, undefined); // DCAD's 1 sq ft placeholder is no area
  assert.equal(c.lot, undefined); // .230 "SQUARE FEET" with no dimensions: no lot area, no acreage, no lot
  const g2 = buildGroup(cap(a, { ACCOUNT_INFO: [info(a)], ACCOUNT_APPRL_YEAR: [apprl(a)],
    LAND: [land(a, { FRONT_DIM: '43', DEPTH_DIM: '120', AREA_SIZE: '.118', AREA_UOM_DESC: 'SQUARE FEET' })] }), trw(a, []), a, {});
  const lot = byClass(g2).lot[0];
  assert.equal(lot.lot_area_sqft, null); assert.equal(lot.lot_size_acre, null); assert.equal(lot.lot_type, null);
  assert.equal(lot.lot_width_feet, 43); assert.equal(lot.lot_length_feet, 120);
  assert.deepEqual(parseOwner('ALPHA- BETA GAMMA'), { kind: 'person', last_name: 'Alpha-beta', first_name: 'Gamma', middle_name: null, suffix_name: null });
  assert.deepEqual(parseOwner('ALPHA- BETA  GAMMA'), { kind: 'person', last_name: 'Alpha-beta', first_name: 'Gamma', middle_name: null, suffix_name: null });
  assert.equal(parseOwner('ALPHA- BETA IRREVOCABLE').kind, 'company');
  assert.equal(parseOwner('ALPHA BETA GAM- &').middle_name, 'Gam-'); // the lexicon's middle name takes it as written
  assert.equal(parseOwner('ALPHA- &'), null);
});

test('business owner names that are not person-shaped become a company, not a dropped or split person', () => {
  const a = '00000100000000060';
  // 4 words with a business word: was parsed as a person, had more than 3 words and was dropped
  const g = buildGroup(cap(a, { ACCOUNT_INFO: [info(a, { DIVISION_CD: 'COM', OWNER_NAME1: 'LONE STAR SELF STORAGE' })],
    ACCOUNT_APPRL_YEAR: [apprl(a, { DIVISION_CD: 'COM' })], LAND: [land(a)] }), trw(a, []), a, {});
  const c = byClass(g);
  assert.equal(c.company[0].name, 'LONE STAR SELF STORAGE'); assert.equal(c.person, undefined);
  // business words: a company whatever the name's shape
  for (const n of ['SAMPLE SELF STORAGE', 'SAMPLE APARTMENTS', 'SAMPLE MOTEL', 'SAMPLE ROAD HOTEL', 'IGLESIA SAMPLE', 'SAMPLE MINISTERIES',
    'MINISTERIOS SAMPLE DE FE', 'SAMPLE CREDIT UNION', 'SAMPLE  JOINT VENTURE', 'SAMPLE TOWNHOMES', 'SAMPLE MISSIONARY', 'SAMPLE SFR BORROWER',
    'SAMPLE CEMETERY', 'DART & FT WORTH TRANSP AUTH', 'HUD']) {
    assert.deepEqual(parseOwner(n), { kind: 'company', name: n.replace(/\s*&$/, '').replace(/\s+/g, ' ') }, n);
  }
  // business words that are also name parts: a company only when the first owner is not 2 or 3 words
  for (const n of ['SAMPLE SHOPPING PLAZA EAST', 'SAMPLE HILL CHAPEL AME', 'SAMPLE ROAD FUNERAL HOME', 'SAMPLE VILLAS AT LAKE', 'DART']) {
    assert.equal(parseOwner(n).kind, 'company', n);
  }
  for (const [n, last, first] of [['PLAZA JANE Q', 'Plaza', 'Jane'], ['DART JOHN A', 'Dart', 'John'], ['CATHOLIC JANE', 'Catholic', 'Jane'],
    ['SAMPLE CHAPEL &', 'Sample', 'Chapel'], ['SELF JANE Q', 'Self', 'Jane'], ['MERCADO JOHN', 'Mercado', 'John'], ['SAMPLE HOA', 'Sample', 'Hoa'],
    ['TEMPLE JOHN A', 'Temple', 'John'], ['MISSION JANE', 'Mission', 'Jane']]) {
    const p = parseOwner(n);
    assert.equal(p.kind, 'person', n); assert.equal(p.last_name, last); assert.equal(p.first_name, first);
  }
  // long person names with no business word stay unsplit (no owner), as before
  assert.equal(parseOwner('SAMPLE JANE MARIA EXAMPLE &'), null);
  assert.equal(parseOwner('SAMPLE CHRISTIAN JOHN EXAMPLE'), null);
  assert.equal(parseOwner('SAMPLE JOHN Q TEMPLE'), null);
});

// ---- mapped work (elephant-cli `package --record-work`): a fake map collects what the handler records
const at = (root, keys) => keys.reduce((o, k) => (o == null ? undefined : o[k]), root);
function recorded(caps, a) {
  const calls = [];
  const map = (capture, keys, opts) => { calls.push({ capture, keys, ...opts }); return at(caps[capture], keys); };
  const g = buildGroup(caps.cama, caps['tax-roll'], a, {}, null, map);
  return { g, calls };
}
const residential = (a) => ({
  cama: cap(a, { ACCOUNT_INFO: [info(a)], ACCOUNT_APPRL_YEAR: [apprl(a)], RES_DETAIL: [resDetail(a, { POOL_IND: 'Y' })], LAND: [land(a)],
    RES_ADDL: [{ ACCOUNT_NUM: a, IMPR_TYP_DESC: 'ATTACHED GARAGE', AREA_SIZE: '400', YR_BUILT: '1990' }] },
  { '2022_CERTIFIED': { ACCOUNT_INFO: [info(a, { DEED_TXFR_DATE: '03/31/1994' })], ACCOUNT_APPRL_YEAR: [apprl(a, { APPRAISAL_YR: '2022' })] } }),
  'tax-roll': trw(a, [[2026, 512345], [2025, 99]]),
});

test('map: the same entities with and without it; every recorded path is a scalar of its capture', () => {
  const a = '00000100000000060';
  const plain = buildGroup(residential(a).cama, residential(a)['tax-roll'], a, {});
  const caps = residential(a);
  const { g, calls } = recorded(caps, a);
  assert.deepEqual(g, plain);
  assert.ok(calls.length > 50);
  for (const c of calls) {
    const v = at(caps[c.capture], c.keys);
    assert.ok(v != null && v !== '' && typeof v !== 'object', `${c.capture} ${c.keys.join('.')} is not a source value`);
    const e = g.entities.find((x) => x.name === c.entity);
    assert.ok(e && e.obj[c.field] != null, `${c.entity}.${c.field} is not a written field`);
  }
  // classes: the entity name without its _<n>; the owner's mailing address is an address
  assert.ok(calls.filter((c) => c.entity.startsWith('mailing_address')).every((c) => c.class === 'normalized_address'));
  assert.ok(calls.filter((c) => c.entity === 'tax_2').every((c) => c.class === 'tax'));
});

test('map: every field read from a capture is recorded from its columns; the Seed-built address is not', () => {
  const a = '00000100000000070';
  const { g, calls } = recorded(residential(a), a);
  const from = (entity, field) => calls.filter((c) => c.entity === entity && c.field === field).map((c) => c.keys.join('.')).sort();
  const cur = 'records.2026_CURRENT';
  assert.deepEqual(from('property_1', 'parcel_identifier'), [`${cur}.ACCOUNT_INFO.0.ACCOUNT_NUM`]);
  assert.deepEqual(from('property_1', 'property_legal_description_text'), [`${cur}.ACCOUNT_INFO.0.LEGAL1`, `${cur}.ACCOUNT_INFO.0.LEGAL2`]); // LEGAL3 is blank
  assert.deepEqual(from('tax_2', 'yearly_tax_amount'), ['records.trw.0.LEVY']); // the 2026 levy rows only
  assert.deepEqual(from('tax_1', 'tax_year'), ['records.2022_CERTIFIED.ACCOUNT_APPRL_YEAR.0.APPRAISAL_YR']);
  assert.deepEqual(from('sales_history_2', 'ownership_transfer_date'), ['records.2022_CERTIFIED.ACCOUNT_INFO.0.DEED_TXFR_DATE']);
  assert.deepEqual(from('layout_8', 'size_square_feet'), [`${cur}.RES_ADDL.0.AREA_SIZE`]);
  assert.deepEqual(from('layout_9', 'space_type'), [`${cur}.RES_DETAIL.0.POOL_IND`]);
  assert.ok(from('lot_1', 'lot_area_sqft').includes(`${cur}.LAND.0.AREA_SIZE`));
  assert.ok(from('mailing_address_1', 'street_name').includes(`${cur}.ACCOUNT_INFO.0.OWNER_ADDRESS_LINE2`));
  assert.deepEqual(from('location_1', 'block'), [`${cur}.ACCOUNT_INFO.0.LEGAL2`]);
  // every filled field of an entity built from the captures is recorded; the repaired site address (from the Seed) is not
  const SKIP = /^(address|source_http_request)(_\d+)?$/;
  for (const e of g.entities) {
    if (SKIP.test(e.name)) { assert.equal(calls.some((c) => c.entity === e.name), false); continue; }
    for (const [f, v] of Object.entries(e.obj)) if (v != null) assert.ok(from(e.name, f).length, `${e.name}.${f} not recorded`);
  }
});

test('map: commercial buildings are recorded from every building row they are computed from', () => {
  const a = '00000100000000080';
  const b = (id, area, yr) => ({ ACCOUNT_NUM: a, TAX_OBJ_ID: id, YEAR_BUILT: yr, GROSS_BLDG_AREA: area, NUM_STORIES: '2', CONSTR_TYP_DESC: 'C-MASONRY',
    FOUNDATION_TYP_DESC: 'CONCRETE SLAB', BASEMENT_DESC: '', HEATING_TYP_DESC: 'CENTRAL HEAT', AC_TYP_DESC: 'CENTRAL A/C', NUM_UNITS: '0', PCT_COMPLETE: '1.00' });
  const caps = { cama: cap(a, { ACCOUNT_INFO: [info(a, { DIVISION_CD: 'COM', OWNER_NAME1: 'EXAMPLE PARTNERS LP' })],
    ACCOUNT_APPRL_YEAR: [apprl(a, { SPTD_CODE: 'F10', DIVISION_CD: 'COM', BLDG_CLASS_CD: 'OFFICE BUILDING' })],
    COM_DETAIL: [b(`${a.slice(0, 16)}1`, '1000', '1975'), b(a, '9000', '1980')], LAND: [land(a)] }), 'tax-roll': trw(a, []) };
  const { calls } = recorded(caps, a);
  const from = (entity, field) => calls.filter((c) => c.entity === entity && c.field === field).map((c) => c.keys.slice(-3).join('.')).sort();
  assert.deepEqual(from('property_1', 'total_area'), ['COM_DETAIL.0.GROSS_BLDG_AREA', 'COM_DETAIL.1.GROSS_BLDG_AREA']);
  assert.deepEqual(from('property_1', 'property_usage_type'), ['ACCOUNT_APPRL_YEAR.0.BLDG_CLASS_CD', 'ACCOUNT_APPRL_YEAR.0.DIVISION_CD', 'ACCOUNT_APPRL_YEAR.0.SPTD_CODE']);
  assert.deepEqual(from('structure_1', 'number_of_buildings'), ['COM_DETAIL.0.TAX_OBJ_ID', 'COM_DETAIL.1.TAX_OBJ_ID']);
  assert.deepEqual(from('structure_1', 'primary_framing_material'), ['COM_DETAIL.1.CONSTR_TYP_DESC']); // the primary (largest) building
  assert.deepEqual(from('company_1', 'name'), ['ACCOUNT_INFO.0.OWNER_NAME1']);
});

test('handler passes ctx.map to buildGroup; writes the same files with or without it', async () => {
  const a = '00000100000000090';
  const caps = residential(a);
  const run = async (map) => {
    const out = [];
    await handler({ input: { parcel: { parcel_identifier: a }, source_http_request: ROLLS['2026_CURRENT'], captures: { captures: [{ name: 'cama' }, { name: 'tax-roll' }] } },
      readCapture: async (n) => JSON.stringify(caps[n]), writeJson: async (n, o) => out.push([n, o]), writeRelationship: async (r) => out.push(r), map });
    return out;
  };
  let n = 0;
  const withMap = await run((capture, keys) => { n++; return at(caps[capture], keys); });
  assert.deepEqual(withMap, await run(undefined));
  assert.ok(n > 0);
});

test('lexicon #238 option A: a LandParcel situs without a house number keeps its address, street_number null', () => {
  const req = dcadRequest(URL_CUR);
  const land = { property_type: 'LandParcel' };
  const seed = (o) => seedFiles(info('00000100000000100', o), req).address;
  let st = {};
  const a = repairSiteAddress(seed({ STREET_NUM: '0', FULL_STREET_NAME: 'N EXAMPLE RD' }), land, st, req);
  assert.equal(a.street_number, null); assert.equal(a.street_name, 'EXAMPLE'); assert.equal(a.street_pre_directional_text, 'N');
  assert.equal(a.street_suffix_type, 'Rd'); assert.equal(a.city_name, 'DALLAS'); assert.equal(a.postal_code, '75201'); assert.equal(a.plus_four_postal_code, '0001');
  assert.equal(st.address_option_a_land_no_house_number, 1);
  // not a LandParcel: the lexicon needs a street_number, so no address (the reason is counted)
  st = {};
  assert.equal(repairSiteAddress(seed({ STREET_NUM: '0' }), { property_type: 'SingleFamily' }, st, req), null);
  assert.deepEqual(st, { address_repair_reason_NO_HOUSE_NUMBER: 1 });
  st = {};
  assert.equal(repairSiteAddress(seed({ STREET_NUM: '0' }), { property_type: 'VacantLand' }, st, req), null); // never retyped
  // land with no street at all: the lexicon needs a street_name, so no address; the city is never read as a street
  st = {};
  assert.equal(repairSiteAddress(seed({ STREET_NUM: '', FULL_STREET_NAME: '' }), land, st, req), null);
  assert.deepEqual(st, { address_repair_reason_NO_HOUSE_NUMBER: 1 });
  assert.equal(streetWithoutNumber('DALLAS, TX 75201', { city: 'DALLAS', state: 'TX' }), null);
  assert.equal(streetWithoutNumber('TX', { state: 'TX' }), null);
  assert.equal(streetWithoutNumber('100 EXAMPLE ST, DALLAS, TX', {}), null); // has a number: the normal rules apply
  // a land parcel with a full address is repaired as before
  st = {};
  assert.equal(repairSiteAddress(seed({}), land, st, req).street_number, '100');
});

test('lexicon #238 mailing address: parsed street line with the city, state and ZIP columns, else not written', () => {
  assert.equal(uspsState('TEXAS'), 'TX'); assert.equal(uspsState('tx'), 'TX'); assert.equal(uspsState('NEW  YORK'), 'NY'); assert.equal(uspsState('ONTARIO'), null);
  const st = {};
  const m = mailingOf(info('00000100000000110', { OWNER_ADDRESS_LINE2: '4 SAMPLE AVE APT 3', OWNER_CITY: 'AUSTIN', OWNER_ZIPCODE: '78701' }), st);
  assert.equal(m.fields.street_number, '4'); assert.equal(m.fields.unit_identifier, '3'); assert.equal(m.fields.city_name, 'AUSTIN');
  assert.equal(m.fields.state_code, 'TX'); assert.equal(m.fields.postal_code, '78701'); assert.equal(m.fields.plus_four_postal_code, null);
  assert.equal(mailingOf(info('00000100000000111', { OWNER_ADDRESS_LINE2: 'PO BOX 123' }), st), null);
  assert.equal(mailingOf(info('00000100000000112', { OWNER_CITY: 'TORONTO', OWNER_STATE: 'ONTARIO', OWNER_COUNTRY: 'CANADA' }), st), null);
  assert.equal(mailingOf(info('00000100000000113', { OWNER_ADDRESS_LINE3: 'STE 9' }), st), null);
  assert.equal(mailingOf(info('00000100000000114', { OWNER_ADDRESS_LINE2: '' }), st), null);
  assert.deepEqual(st, { mailing_address_written: 1, mailing_address_not_written_NO_HOUSE_NUMBER: 1, mailing_address_not_written_NOT_US_STATE: 1,
    mailing_address_not_written_SEVERAL_LINES: 1, mailing_address_not_written_NO_ADDRESS_TEXT: 1 });
});
