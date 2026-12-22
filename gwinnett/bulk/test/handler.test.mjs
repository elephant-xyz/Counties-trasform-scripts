// node --test gwinnett/bulk/test/*.test.mjs
// Synthetic fixtures only: made-up PINs, names, streets and values (no personal data).
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { inflateRawSync } from 'node:zlib';
import { buildGroup, excelDate, handler, owner, seedOf, streetParts } from '../handler.js';
import { split } from '../split.mjs';

const REQUEST = { method: 'GET', url: 'https://example.test/tax_assessor_property_ownership_data.zip' };
const SOURCE = { type: 'gwinnett-tax-digest', request: REQUEST, captured_at: '2026-01-01T00:00:00Z' };

const ROLL_COLS = ['LRSNum', 'PIN', 'Public_NeiNum', 'PROPERTYSTREET', 'PROPERTYCity', 'PROPERTYState', 'PROPERTYZip', 'OWNERNAME1', 'OWNERNAME2',
  'OWNERADDRESS1', 'OWNERCITY', 'OWNERSTATE', 'OWNERZIP', 'LEGALAC', 'LEGAL1', 'PCDESC', 'ZONEDESC', 'ASSMNT1D', 'LANDVAL1', 'DWLGVAL1', 'OTHVAL1',
  'TOTVAL1', 'TAXLAND1', 'TAXDWLG1', 'TAXOTH1', 'TAXTOT1', 'SALE1D', 'SALE2D', 'SALE3D', 'SALE1AMT', 'SALE2AMT', 'SALE3AMT', 'GRANTORNAME1',
  'GRANTORNAME2', 'GRANTORNAME3', 'DOC1REF', 'DOC2REF', 'DOC3REF', 'DISTNUM', 'DISTNUM_DESC', 'PROPCLAS', 'PROPCLAS_DESC'];
const IMP_COLS = ['PIN', 'ImprType', 'BldgType', 'Stories', 'YrBuilt', 'FinSize', 'Foundat', 'ConstFr', 'ExtDesc1', 'RoofDesc', 'RoofMatD',
  'NumBdRms', 'Num2Baths', 'Num3Baths', 'Num4Baths', 'Num5Baths', 'HeatDesc', 'CentrlAC', 'BsmtArea', 'BsmtFin', 'PropExt'];
const LAND_COLS = ['PIN', 'SqFt', 'Acres', 'Water', 'Sewer', 'Sale1D', 'Sale2D', 'Sale3D', 'Doc1Ref', 'Doc2Ref', 'Doc3Ref', 'Doc1Num', 'Doc2Num', 'Doc3Num'];
const blank = (cols) => Object.fromEntries(cols.map((c) => [c, '']));

const roll = (o) => ({ ...blank(ROLL_COLS), PROPERTYCity: 'TESTVILLE', PROPERTYState: 'GA', PROPERTYZip: '30000-1234', ASSMNT1D: '46023',
  LANDVAL1: '50000', DWLGVAL1: '200000', OTHVAL1: '1000', TOTVAL1: '251000', TAXTOT1: '100400', DISTNUM: '1', DISTNUM_DESC: 'UNINCORPORATED',
  LEGAL1: 'L1 BA SAMPLE SUBDIVISION', ZONEDESC: 'R100-Single Family', ...o });
const imp = (o) => ({ ...blank(IMP_COLS), ImprType: 'DWELLING', BldgType: 'Ranch', Stories: '1', YrBuilt: '1995', FinSize: '1800',
  Foundat: 'Full Bsmt', ConstFr: 'Wood frame', ExtDesc1: 'Brick', RoofDesc: 'Gable', RoofMatD: 'Comp sh 240-260#', NumBdRms: '3',
  Num3Baths: '2', HeatDesc: 'Forced hot air-gas', CentrlAC: 'Y', BsmtArea: '1000', BsmtFin: '400', PropExt: 'R01', ...o });
const land = (o) => ({ ...blank(LAND_COLS), SqFt: '10890', Acres: '0.25', Water: 'Y', Sewer: 'Y', ...o });
const cap = (pid, r, imps = [], l = null) => ({
  parcel_identifier: pid, source: SOURCE,
  records: [{ table: 'ownership', row: r }, ...imps.map((row) => ({ table: 'improvement', row })), ...(l ? [{ table: 'land', row: l }] : [])],
});
const ents = (g, cls) => g.entities.filter((e) => e.name.replace(/^mailing_/, '').replace(/_\d+$/, '') === cls && e.name !== 'address_1').map((e) => e.obj);
const rels = (g, t) => g.relationships.filter((r) => r.type === t);

test('excel serial dates', () => {
  assert.equal(excelDate('46023'), '2026-01-01');
  assert.equal(excelDate(''), null);
  assert.equal(excelDate('0'), null);
});

test('Seed: raw PIN with its space, site line, city, zip5, municipality only for a city district', () => {
  const s = seedOf(roll({ PIN: 'R9999 001', PROPERTYSTREET: '100 SAMPLE ST', DISTNUM: '7', DISTNUM_DESC: 'TESTVILLE' }), REQUEST);
  assert.equal(s.parcel.parcel_identifier, 'R9999 001');
  assert.deepEqual(s.parcel, { parcel_identifier: 'R9999 001' }); // lexicon #225: the Seed's request is not a field
  assert.equal('source_http_request' in s.address, false);
  assert.deepEqual(s.request, { method: 'GET', url: REQUEST.url, multiValueQueryString: {} });
  assert.equal(s.address.unnormalized_address, '100 SAMPLE ST, TESTVILLE, GA 30000');
  assert.equal(s.address.city_name, 'TESTVILLE');
  assert.equal(s.address.postal_code, '30000');
  assert.equal(s.address.municipality_name, 'Testville');
  const u = seedOf(roll({ PIN: 'R9999 002', PROPERTYSTREET: '1 SAMPLE ST' }), REQUEST);
  assert.equal(u.address.municipality_name, undefined);
  const none = seedOf(roll({ PIN: 'R9999 003' }), REQUEST);
  assert.equal(none.address.unnormalized_address, null);
  assert.equal(none.address.state_code, undefined);
});

test('owner names: people LAST FIRST [MIDDLE], organizations as companies, care-of and odd strings not written', () => {
  assert.deepEqual(owner('SAMPLE ALEX B JR'), { kind: 'person', last_name: 'Sample', first_name: 'Alex', middle_name: 'B', suffix_name: 'Jr.' });
  assert.deepEqual(owner('EXAMPLE HOLDINGS LLC'), { kind: 'company', name: 'EXAMPLE HOLDINGS LLC' });
  assert.equal(owner('C/O SOMEONE'), null);
  assert.equal(owner('X'), null);
});

test('residential: property, lot, tax, sales with deeds, owners, structure, utility, rooms, address_1', () => {
  const pid = 'R9999 010';
  const r = roll({ PIN: pid, PROPERTYSTREET: '12 EXAMPLE DR', PROPCLAS: '101', PCDESC: 'Residential', OWNERNAME1: 'SAMPLE ALEX', OWNERNAME2: 'SAMPLE JORDAN',
    OWNERADDRESS1: 'PO BOX 1', OWNERCITY: 'TESTVILLE', OWNERSTATE: 'GA', OWNERZIP: '30000',
    SALE1D: '44000', SALE1AMT: '300000', DOC1REF: '50000 100', SALE2D: '40000', SALE2AMT: '200000', DOC2REF: '40000 00050' });
  const g = buildGroup(cap(pid, r, [imp({ PIN: pid, Num2Baths: '1' })], land({ PIN: pid, Sale1D: '44000', Doc1Ref: '50000 100', Doc1Num: '067-2020-000001' })), pid);
  const [p] = ents(g, 'property');
  assert.equal(p.property_type, 'SingleFamily');
  assert.equal(p.build_status, 'Improved');
  assert.equal(p.livable_floor_area, '1800');
  assert.equal(p.property_structure_built_year, 1995);
  const [t] = ents(g, 'tax');
  assert.deepEqual([t.tax_year, t.property_land_amount, t.property_building_amount, t.property_market_value_amount, t.property_assessed_value_amount], [2026, 50000, 201000, 251000, 100400]);
  const sales = ents(g, 'sales_history');
  assert.deepEqual(sales.map((s) => [s.ownership_transfer_date, s.purchase_price_amount]), [['2020-06-18', 300000], ['2009-07-06', 200000]]);
  assert.deepEqual(ents(g, 'deed'), [
    { book: '50000', page: '100', instrument_number: '067-2020-000001' },
    { book: '40000', page: '50' }]);
  // lexicon #225: one source_http_request (the tax digest download), linked from every entity and the Seed's
  const reqs = g.entities.filter((e) => e.name.startsWith('source_http_request_'));
  assert.deepEqual(reqs.map((e) => [e.name, e.obj]), [['source_http_request_1', { method: 'GET', url: REQUEST.url, multiValueQueryString: {} }]]);
  assert.ok(g.entities.every((e) => !('source_http_request' in e.obj) && !('request_identifier' in e.obj)));
  const linked = new Set(g.relationships.filter((x) => x.type.endsWith('_has_source_http_request')).map((x) => x.from));
  for (const e of g.entities) if (!reqs.includes(e)) assert.ok(linked.has(e.name), `${e.name} not linked to its request`);
  // lexicon #238: the Seed's address (unnormalized_address) is no class of the County group, so it is not linked
  assert.ok(linked.has('parcel') && !linked.has('address'));
  assert.ok(!g.relationships.some((x) => x.from === 'address' || x.to === 'address'));
  assert.equal(rels(g, 'normalized_address_has_source_http_request').length, 2); // address_1 and the mailing address
  assert.equal(rels(g, 'location_has_source_http_request').length, 1);
  assert.deepEqual(rels(g, 'deed_has_source_http_request').map((x) => [x.from, x.to]), [['deed_1', 'source_http_request_1'], ['deed_2', 'source_http_request_1']]);
  assert.equal(ents(g, 'person').length, 2);
  assert.equal(rels(g, 'sales_history_has_person').every((x) => x.from === 'sales_history_1'), true);
  assert.equal(rels(g, 'person_has_mailing_address').length, 2);
  // the mailing address is a normalized_address too: a PO box keeps no street part, city/state/ZIP from their columns
  assert.deepEqual(g.entities.find((e) => e.name === 'mailing_address_1').obj, { street_number: null, street_pre_directional_text: null,
    street_name: null, street_suffix_type: null, street_post_directional_text: null, unit_identifier: null, city_name: 'TESTVILLE',
    state_code: 'GA', postal_code: '30000', plus_four_postal_code: null, route_number: null, country_code: 'US' });
  assert.deepEqual(ents(g, 'location'), [{ township: null, range: null, section: null, block: null }]);
  assert.deepEqual(rels(g, 'property_has_location').map((x) => [x.from, x.to]), [['property_1', 'location_1']]);
  const [st] = ents(g, 'structure');
  assert.deepEqual([st.foundation_type, st.exterior_wall_material_primary, st.roof_material_type, st.finished_basement_area, st.unfinished_basement_area, st.number_of_buildings],
    ['Full Basement', 'Brick', 'Composition', 400, 600, 1]);
  const [u] = ents(g, 'utility');
  assert.deepEqual([u.heating_system_type, u.cooling_system_type, u.water_source_type, u.sewer_type], ['GasFurnace', 'CentralAir', 'Public', 'Public']);
  assert.deepEqual(ents(g, 'layout').map((l) => l.space_type).sort(), ['Bedroom', 'Bedroom', 'Bedroom', 'Full Bathroom', 'Full Bathroom', 'Half Bathroom / Powder Room']);
  const a1 = g.entities.find((e) => e.name === 'address_1').obj;
  assert.deepEqual([a1.street_number, a1.street_name, a1.street_suffix_type, a1.city_name, a1.postal_code, a1.county_name], ['12', 'EXAMPLE', 'Dr', 'TESTVILLE', '30000', 'Gwinnett']);
  for (const k of ['route_number', 'plus_four_postal_code', 'unit_identifier']) assert.equal(a1[k], null, k);
  for (const k of ['township', 'range', 'section', 'block']) assert.equal(k in a1, false, k);
  assert.deepEqual(rels(g, 'property_has_address').map((x) => [x.from, x.to]), [['property_1', 'address_1']]);
  assert.deepEqual(rels(g, 'property_has_parcel').map((x) => x.to), ['parcel']);
});

test('condo without a unit in the site address: address written, condo estate and ApartmentUnit form held (as Clark #997 / Cobb #1009); a Unit still needs one', () => {
  const pid = 'R9999 020';
  const g = buildGroup(cap(pid, roll({ PIN: pid, PROPERTYSTREET: '5 EXAMPLE CT', PROPCLAS: '106', PCDESC: 'Condominium', LEGAL1: 'UNIT 12 BLDG B EXAMPLE CONDOS' }), [imp({ PIN: pid, BldgType: 'Condominium' })], land({ PIN: pid })), pid);
  const [p] = ents(g, 'property');
  assert.equal(p.property_type, 'Condominium');
  assert.equal(p.property_usage_type, 'Residential');
  assert.equal(p.ownership_estate_type, null);
  assert.equal(p.structure_form, null);
  assert.equal(rels(g, 'property_has_address').length, 1);
  const a1 = g.entities.find((e) => e.name === 'address_1').obj;
  assert.deepEqual([a1.street_number, a1.street_name, a1.unit_identifier], ['5', 'EXAMPLE', null]); // never the legal's UNIT 12
  assert.equal(g.stats.condo_estate_held_no_unit, 1);
  assert.equal(g.stats.address_repair_reason_UNIT_REQUIRED_NOT_FOUND, undefined);
  assert.deepEqual(rels(g, 'property_has_parcel').map((x) => x.to), ['parcel']); // the Seed parcel, untouched
  // with a unit in the situs, all kept
  const unit = buildGroup(cap(pid, roll({ PIN: pid, PROPERTYSTREET: '5 EXAMPLE CT UNIT 204', PROPCLAS: '106', PCDESC: 'Condominium' }), [imp({ PIN: pid, BldgType: 'Condominium' })], land({ PIN: pid })), pid);
  assert.equal(unit.entities.find((e) => e.name === 'address_1').obj.unit_identifier, '204');
  assert.equal(ents(unit, 'property')[0].ownership_estate_type, 'Condominium');
  assert.equal(ents(unit, 'property')[0].structure_form, 'ApartmentUnit');
  assert.equal(unit.stats.condo_estate_held_no_unit, undefined);
  // an office condo (class 355, property_type Unit) needs its unit whatever the estate: no address without one
  const office = buildGroup(cap(pid, roll({ PIN: pid, PROPERTYSTREET: '5 EXAMPLE CT', PROPCLAS: '355', PCDESC: 'Office Condominium' }), [], land({ PIN: pid })), pid);
  assert.equal(ents(office, 'property')[0].property_type, 'Unit');
  assert.equal(ents(office, 'property')[0].ownership_estate_type, 'Condominium');
  assert.equal(rels(office, 'property_has_address').length, 0);
  assert.equal(office.stats.address_repair_reason_UNIT_REQUIRED_NOT_FOUND, 1);
  assert.equal(office.stats.condo_estate_held_no_unit, undefined);
});

test('townhome class with a CAMA Condominium building: TownhouseRowhouse, address kept; a condo class keeps ApartmentUnit', () => {
  // CAMA BldgType "Condominium" also appears on class 107 Townhome. ApartmentUnit (which needs a unit) only for condo classes.
  const pid = 'R9999 021';
  const g = buildGroup(cap(pid, roll({ PIN: pid, PROPERTYSTREET: '7 EXAMPLE DR', PROPCLAS: '107', PCDESC: 'Townhome' }), [imp({ PIN: pid, BldgType: 'Condominium' })], land({ PIN: pid })), pid);
  const [p] = ents(g, 'property');
  assert.equal(p.property_type, 'Townhouse');
  assert.equal(p.ownership_estate_type, undefined);
  assert.equal(p.structure_form, 'TownhouseRowhouse');
  assert.equal(rels(g, 'property_has_address').length, 1);
  assert.equal(g.entities.find((e) => e.name === 'address_1').obj.unit_identifier, null);
  const sfr = buildGroup(cap(pid, roll({ PIN: pid, PROPERTYSTREET: '7 EXAMPLE DR', PROPCLAS: '101', PCDESC: 'Residential SFR' }), [imp({ PIN: pid, BldgType: 'Condominium' })], land({ PIN: pid })), pid);
  assert.equal(ents(sfr, 'property')[0].structure_form, undefined);
  assert.equal(rels(sfr, 'property_has_address').length, 1);
  const condo = buildGroup(cap(pid, roll({ PIN: pid, PROPERTYSTREET: '7 EXAMPLE DR', PROPCLAS: '106', PCDESC: 'Residential Condominium' }), [imp({ PIN: pid, BldgType: 'Condominium' })], land({ PIN: pid })), pid);
  // a condo class keeps ApartmentUnit when its situs has a unit; without one it is held with the estate (test above)
  assert.equal(ents(condo, 'property')[0].structure_form, null);
  assert.equal(rels(condo, 'property_has_address').length, 1);
  const condoUnit = buildGroup(cap(pid, roll({ PIN: pid, PROPERTYSTREET: '7 EXAMPLE DR APT 3', PROPCLAS: '106', PCDESC: 'Residential Condominium' }), [imp({ PIN: pid, BldgType: 'Condominium' })], land({ PIN: pid })), pid);
  assert.equal(ents(condoUnit, 'property')[0].structure_form, 'ApartmentUnit');
});

test('vacant land: no buildings, legal acreage lot when the land row has no size, owner on an undated sale', () => {
  const pid = 'R9999 030';
  const g = buildGroup(cap(pid, roll({ PIN: pid, PROPERTYSTREET: 'EXAMPLE RD', PROPCLAS: '100', PCDESC: 'Vacant Residential', LEGALAC: '2.5',
    DWLGVAL1: '0', OTHVAL1: '0', OWNERNAME1: 'SAMPLE LAND LLC' }), [], land({ PIN: pid, SqFt: '0', Acres: '0', Water: '', Sewer: '' })), pid);
  const [p] = ents(g, 'property');
  // unimproved vacant land is a LandParcel (VacantLand is deprecated); build_status and usage keep that it is vacant land
  assert.deepEqual([p.property_type, p.build_status, p.property_usage_type], ['LandParcel', 'VacantLand', 'Residential']);
  const [lot] = ents(g, 'lot');
  assert.deepEqual([lot.lot_size_acre, lot.lot_area_sqft, lot.lot_type], [2.5, 108900, 'GreaterThanOneQuarterAcre']);
  assert.equal(ents(g, 'structure').length, 0);
  assert.equal(ents(g, 'utility').length, 0);
  assert.deepEqual(ents(g, 'sales_history').map((s) => s.ownership_transfer_date), [null]);
  assert.equal(ents(g, 'company').length, 1);
  // no house number on a LandParcel: address_1 with street_number null (option A), and the location
  assert.equal(rels(g, 'property_has_address').length, 1);
  assert.equal(g.entities.find((e) => e.name === 'address_1').obj.street_number, null);
  assert.equal(rels(g, 'property_has_location').length, 1);
  assert.equal(g.stats.address_partial, 1);
});

test('vacant or common-area class: LandParcel only when unimproved; improved parcels keep their type', () => {
  const pid = 'R9999 032';
  const common = buildGroup(cap(pid, roll({ PIN: pid, PROPERTYSTREET: 'EXAMPLE RD', PROPCLAS: '120', PCDESC: 'Residential Common Area',
    DWLGVAL1: '0', OTHVAL1: '0' }), [], land({ PIN: pid })), pid);
  const [c] = ents(common, 'property');
  assert.deepEqual([c.property_type, c.property_usage_type], ['LandParcel', 'ResidentialCommonElementsAreas']);
  assert.equal(rels(common, 'property_has_address').length, 1);
  // a common area with an improvement value (a pool, a clubhouse) is not unimproved land: type kept, no numberless address
  const pool = buildGroup(cap(pid, roll({ PIN: pid, PROPERTYSTREET: 'EXAMPLE RD', PROPCLAS: '120', PCDESC: 'Residential Common Area',
    DWLGVAL1: '0', OTHVAL1: '25000' }), [], land({ PIN: pid })), pid);
  assert.equal(ents(pool, 'property')[0].property_type, 'ResidentialCommonElementsAreas');
  assert.equal(rels(pool, 'property_has_address').length, 0);
  assert.equal(pool.stats.address_not_written_NO_HOUSE_NUMBER, 1);
  // vacant class with a building record: type kept
  const built = buildGroup(cap(pid, roll({ PIN: pid, PROPERTYSTREET: 'EXAMPLE RD', PROPCLAS: '100', PCDESC: 'Vacant Residential' }),
    [imp({ PIN: pid })], land({ PIN: pid })), pid);
  assert.equal(ents(built, 'property')[0].property_type, 'VacantLand');
  assert.equal(rels(built, 'property_has_address').length, 0);
});

test('land parcel with no house number: published with street_number null (option A); nothing invented', () => {
  const pid = 'R9999 031';
  const g = buildGroup(cap(pid, roll({ PIN: pid, PROPERTYSTREET: '0 EXAMPLE RD', PROPCLAS: '105', PCDESC: 'Residential Lot' }), [], land({ PIN: pid })), pid);
  assert.equal(ents(g, 'property')[0].property_type, 'LandParcel');
  const a1 = g.entities.find((e) => e.name === 'address_1').obj;
  assert.deepEqual([a1.street_number, a1.street_name, a1.street_suffix_type, a1.city_name, a1.state_code, a1.postal_code],
    [null, 'EXAMPLE', 'Rd', 'TESTVILLE', 'GA', '30000']);
  assert.equal(rels(g, 'property_has_address').length, 1);
  assert.equal(g.stats.address_partial, 1);
  // no street at all: no address (the live schema needs a street name on every address)
  const none = buildGroup(cap(pid, roll({ PIN: pid, PROPERTYSTREET: '', PROPCLAS: '105', PCDESC: 'Residential Lot' }), [], land({ PIN: pid })), pid);
  assert.equal(rels(none, 'property_has_address').length, 0);
  assert.equal(none.stats.address_not_written_NO_ADDRESS_TEXT, 1);
  assert.equal(rels(none, 'property_has_location').length, 1);
});

test('streetParts: the street of a numberless address, never a number', () => {
  assert.equal(streetParts('100 SAMPLE ST, TESTVILLE, GA 30000', {}).reason, null);
  const p = streetParts('0 SAMPLE ST, TESTVILLE, GA 30000', {});
  assert.deepEqual([p.reason, p.fields.street_number, p.fields.street_name, p.fields.city_name, p.fields.postal_code], ['NO_HOUSE_NUMBER', null, 'SAMPLE', 'TESTVILLE', '30000']);
  assert.equal(streetParts('SAMPLE ST', {}).fields.street_name, 'SAMPLE');
  assert.deepEqual(streetParts('12-B-3 SAMPLE', {}).fields, {});
  assert.deepEqual(streetParts(null, {}), { fields: {}, reason: 'NO_ADDRESS_TEXT' });
});

test('commercial, several buildings: one Building layout per improvement row, structure under each, nothing dropped', () => {
  const pid = 'R9999 040';
  const imps = [1, 2, 3].map((i) => imp({ PIN: pid, ImprType: 'COMMERCIAL', BldgType: 'Office', YrBuilt: String(1980 + i), FinSize: String(1000 * i),
    NumBdRms: '', Num3Baths: '', HeatDesc: '', CentrlAC: '', Foundat: '', BsmtArea: '', BsmtFin: '', PropExt: `C${i}` }));
  imps.push({ ...imps[2] }); // two identical rows are two buildings
  const g = buildGroup(cap(pid, roll({ PIN: pid, PROPERTYSTREET: '900 EXAMPLE PKWY', PROPCLAS: '353', PCDESC: 'Office', OWNERNAME1: 'EXAMPLE OFFICE PARTNERS LP' }), imps, land({ PIN: pid })), pid);
  const [p] = ents(g, 'property');
  assert.deepEqual([p.property_type, p.property_usage_type, p.livable_floor_area], ['LandParcel', 'OfficeBuilding', undefined]);
  const b = ents(g, 'layout').filter((l) => l.space_type === 'Building');
  assert.deepEqual(b.map((l) => [l.building_number, l.built_year, l.livable_area_sq_ft]), [[1, 1981, 1000], [2, 1982, 2000], [3, 1983, 3000], [4, 1983, 3000]]);
  assert.equal(rels(g, 'layout_has_structure').length, 4);
  assert.equal(rels(g, 'property_has_structure').length, 0);
});

test('multi-sale: a repeated roll slot is one sale; placeholder deed refs give no deed', () => {
  const pid = 'R9999 050';
  const g = buildGroup(cap(pid, roll({ PIN: pid, PROPERTYSTREET: '7 EXAMPLE WAY', PROPCLAS: '101', SALE1D: '45000', SALE1AMT: '400000', DOC1REF: '60000 1',
    SALE2D: '45000', SALE2AMT: '400000', DOC2REF: '60000 1', SALE3D: '38000', SALE3AMT: '0', DOC3REF: '00000 00000' }), [imp({ PIN: pid })], land({ PIN: pid })), pid);
  assert.deepEqual(ents(g, 'sales_history').map((s) => s.ownership_transfer_date), ['2023-03-15', '2004-01-14']);
  assert.equal(ents(g, 'deed').length, 1);
});

test('handler writes through ctx and refuses a capture for another parcel', async () => {
  const pid = 'R9999 060';
  const c = cap(pid, roll({ PIN: pid, PROPERTYSTREET: '3 EXAMPLE LN', PROPCLAS: '101' }), [imp({ PIN: pid })], land({ PIN: pid }));
  const written = []; const relsOut = [];
  const ctx = (capture) => ({
    input: { parcel: { parcel_identifier: pid }, source_http_request: { method: 'GET', url: REQUEST.url, multiValueQueryString: {} }, captures: { captures: [{ name: 'tax-digest', path: 'captures/tax-digest.json' }] } },
    readCapture: async (n) => { assert.equal(n, 'tax-digest'); return JSON.stringify(capture); },
    writeJson: async (n, o) => written.push([n, o]),
    writeRelationship: async (r) => relsOut.push(r),
  });
  await handler(ctx(c));
  assert.ok(written.some(([n]) => n === 'property_1'));
  assert.ok(written.some(([n]) => n === 'address_1'));
  assert.ok(!written.some(([n]) => n === 'parcel' || n === 'address'));
  for (const r of relsOut) for (const end of [r.from, r.to]) assert.ok(end === 'parcel' || written.some(([n]) => n === end), `${r.name} -> ${end}`);
  await assert.rejects(handler(ctx({ ...c, parcel_identifier: 'R9999 061' })), /not R9999 060/);
});

// ---- split ----
function readZip(file) {
  const buf = readFileSync(file); const out = {};
  const e = buf.length - 22; const n = buf.readUInt16LE(e + 10); let o = buf.readUInt32LE(e + 16);
  for (let i = 0; i < n; i++) {
    const csz = buf.readUInt32LE(o + 20), nl = buf.readUInt16LE(o + 28), lo = buf.readUInt32LE(o + 42);
    const name = buf.toString('utf8', o + 46, o + 46 + nl); const ln = buf.readUInt16LE(lo + 26) + buf.readUInt16LE(lo + 28);
    out[name] = inflateRawSync(buf.subarray(lo + 30 + ln, lo + 30 + ln + csz)).toString('utf8');
    o += 46 + nl + buf.readUInt16LE(o + 30) + buf.readUInt16LE(o + 32);
  }
  return out;
}
function writeCapture(dir, files) {
  const listed = [];
  for (const [name, [cols, rows]] of Object.entries(files)) {
    const text = [cols.join('\t'), ...rows.map((r) => cols.map((c) => r[c] ?? '').join('\t'))].join('\n') + '\n';
    writeFileSync(path.join(dir, name), text);
    listed.push({ name, bytes: Buffer.byteLength(text), sha256: createHash('sha256').update(text).digest('hex') });
  }
  writeFileSync(path.join(dir, 'receipt.json'), JSON.stringify({ state: 'ga', county: 'gwinnett', source: 'tax-digest', kind: 'bulk', captureId: 'abc',
    capturedAt: '2026-01-01T00:00:00Z', request: REQUEST, files: listed }));
}

test('split: one zip per roll parcel, Seed from the roll, raw rows kept, improvements in PropExt order, orphans counted', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'gw-src-')); const out = mkdtempSync(path.join(tmpdir(), 'gw-out-'));
  writeCapture(dir, {
    '2026 Property Ownership.tsv': [ROLL_COLS, [roll({ PIN: 'R9999 001', PROPERTYSTREET: '1 EXAMPLE ST' }), roll({ PIN: 'R9999A002', PROPERTYSTREET: '2 EXAMPLE ST' })]],
    'CamaFull_Improv.tsv': [IMP_COLS, [imp({ PIN: 'R9999 001', PropExt: 'R02' }), imp({ PIN: 'R9999 001', PropExt: 'R01' }), imp({ PIN: 'R9999 777' })]],
    'CamaFull_Land.tsv': [LAND_COLS, [land({ PIN: 'R9999 001' }), land({ PIN: 'R9999A002' })]],
  });
  const { stats } = await split({ dir, out, buckets: 4 });
  assert.equal(stats.parcels_written, 2);
  assert.equal(stats.improvement_pins_not_on_roll, 1);
  assert.deepEqual(readdirSync(out).filter((f) => f.endsWith('.zip')).sort(), ['R9999A002.zip', 'R9999_001.zip']);
  const z = readZip(path.join(out, 'R9999_001.zip'));
  assert.deepEqual(Object.keys(z), ['parcel.json', 'address.json', 'source_http_request.json', 'captures.json', 'captures/tax-digest.json']);
  assert.deepEqual(JSON.parse(z['parcel.json']), { parcel_identifier: 'R9999 001' });
  assert.deepEqual(JSON.parse(z['source_http_request.json']), { method: 'GET', url: REQUEST.url, multiValueQueryString: {} });
  assert.equal(JSON.parse(z['address.json']).unnormalized_address, '1 EXAMPLE ST, TESTVILLE, GA 30000');
  const c = JSON.parse(z['captures/tax-digest.json']);
  assert.equal(c.source.archive, 'prepare/ga/gwinnett/tax-digest/bulk/abc/');
  assert.deepEqual(c.records.map((r) => [r.table, r.row.PropExt ?? null]), [['ownership', null], ['improvement', 'R01'], ['improvement', 'R02'], ['land', null]]);
  assert.equal(c.records[1].row.LRSN, undefined); // only the file's own columns, as text
  const lim = mkdtempSync(path.join(tmpdir(), 'gw-lim-'));
  assert.equal((await split({ dir, out: lim, limit: 1, buckets: 2 })).stats.parcels_written, 1);
  writeFileSync(path.join(dir, 'CamaFull_Land.tsv'), 'tampered\n');
  await assert.rejects(split({ dir, out: mkdtempSync(path.join(tmpdir(), 'gw-bad-')) }), /sha256/);
});

// ---------------------------------------------------------------- map: recording what each field was read from
// A stand-in for elephant-cli's ctx.map: reads the value at the keys and, as elephant-cli does, records it only when
// it holds a value (not null, not "").
function recorder(c) {
  const calls = [];
  const map = (capture, keys, target) => {
    const v = keys.reduce((node, k) => (node == null ? undefined : node[k]), c[capture]);
    if (v != null && v !== '') calls.push({ capture, keys, ...target });
    return v;
  };
  return { map, calls };
}
const recorded = (calls, entity, field) => calls.filter((x) => x.entity === entity && x.field === field).map((x) => [x.capture, ...x.keys].join('.'));
const mapCap = () => cap('R9999 050', roll({ PIN: 'R9999 050', PROPERTYSTREET: '50 SAMPLE ST', PROPCLAS: '101', OWNERNAME1: 'SAMPLE ALEX Q',
  OWNERNAME2: 'EXAMPLE HOLDINGS LLC', OWNERADDRESS1: '1 TEST WAY', OWNERCITY: 'TESTVILLE', OWNERSTATE: 'GA', OWNERZIP: '30000', SALE1D: '44000',
  SALE1AMT: '300000', DOC1REF: '56311 18', SALE2D: '40000', SALE2AMT: '150000', DOC2REF: '40000 5' }),
[imp({}), imp({ YrBuilt: '2001', FinSize: '600', NumBdRms: '1', Num3Baths: '1' })], land({ Doc1Ref: '56311 18', Sale1D: '44000', Doc1Num: '2020-1234' }));

test('map: recording changes no entity, value or relationship', () => {
  const c = mapCap();
  const plain = buildGroup(structuredClone(c), 'R9999 050', {});
  const { map, calls } = recorder({ 'tax-digest': c });
  assert.deepEqual(buildGroup(c, 'R9999 050', {}, null, map), plain);
  assert.ok(calls.length > 0);
});

test('map: each filled field is recorded from the keys of the capture it was read from', () => {
  const c = mapCap();
  const caps = { 'tax-digest': c };
  const { map, calls } = recorder(caps);
  const g = buildGroup(c, 'R9999 050', {}, null, map);
  const e = Object.fromEntries(g.entities.map((x) => [x.name, x.obj]));
  const at = (n, col) => `tax-digest.records.${n}.row.${col}`;
  assert.deepEqual(recorded(calls, 'property_1', 'parcel_identifier'), [at(0, 'PIN')]);
  assert.deepEqual(recorded(calls, 'address_1', 'street_name'), [at(0, 'PROPERTYSTREET')]); // the Seed's site line is made of these
  assert.deepEqual(recorded(calls, 'address_1', 'postal_code'), [at(0, 'PROPERTYZip')]); // the street text holds no ZIP
  assert.deepEqual(recorded(calls, 'address_1', 'state_code'), []); // fixed
  assert.deepEqual(recorded(calls, 'property_1', 'property_usage_type'), [at(0, 'PROPCLAS')]);
  assert.deepEqual(recorded(calls, 'property_1', 'property_structure_built_year'), [at(1, 'YrBuilt')]);
  assert.deepEqual(recorded(calls, 'lot_1', 'lot_area_sqft'), [at(3, 'SqFt')]);
  assert.deepEqual(recorded(calls, 'tax_1', 'property_building_amount'), [at(0, 'DWLGVAL1'), at(0, 'OTHVAL1')]);
  assert.deepEqual(recorded(calls, 'sales_history_2', 'purchase_price_amount'), [at(0, 'SALE2AMT')]);
  assert.deepEqual(recorded(calls, 'deed_1', 'instrument_number'), [at(3, 'Doc1Num')]);
  assert.deepEqual(recorded(calls, 'company_1', 'name'), [at(0, 'OWNERNAME2')]);
  assert.deepEqual(recorded(calls, 'person_1', 'first_name'), [at(0, 'OWNERNAME1')]);
  assert.deepEqual(recorded(calls, 'mailing_address_1', 'street_name'), [at(0, 'OWNERADDRESS1')]);
  assert.deepEqual(recorded(calls, 'mailing_address_1', 'city_name'), [at(0, 'OWNERCITY')]);
  assert.deepEqual(recorded(calls, 'mailing_address_1', 'postal_code'), [at(0, 'OWNERZIP')]);
  assert.deepEqual(recorded(calls, 'utility_1', 'sewer_type'), [at(3, 'Sewer')]);
  const bldg2 = Object.entries(e).find(([n, o]) => n.startsWith('layout_') && o.space_type === 'Building' && o.building_number === 2)[0];
  assert.deepEqual(recorded(calls, bldg2, 'built_year'), [at(2, 'YrBuilt')]);
  assert.deepEqual(recorded(calls, 'structure_2', 'foundation_type'), [at(2, 'Foundat')]);
  for (const x of calls) {
    assert.ok(e[x.entity] && e[x.entity][x.field] != null, `${x.entity}.${x.field}`);
    assert.ok(x.keys.reduce((node, k) => node[k], caps[x.capture]) != null, x.keys.join('.'));
  }
  assert.equal(calls.find((x) => x.entity === 'mailing_address_1').class, 'normalized_address');
});

test('handler(ctx): records through ctx.map when elephant-cli offers it', async () => {
  const c = mapCap();
  const calls = [];
  await handler({ input: { parcel: { parcel_identifier: 'R9999 050' }, captures: { captures: [{ name: 'tax-digest' }] } },
    readCapture: async () => JSON.stringify(c), writeJson: async () => {}, writeRelationship: async () => {},
    map: (capture, keys, target) => calls.push({ capture, keys, target }) });
  assert.ok(calls.some((x) => x.target.entity === 'property_1' && x.target.field === 'property_usage_type'));
});

test('condo common area with no house number: street-only address written, condo estate held (option A + decision of 22 Dec); improved or Unit still none', () => {
  const pid = 'R9999 041';
  const g = buildGroup(cap(pid, roll({ PIN: pid, PROPERTYSTREET: 'EXAMPLE DR', PROPCLAS: '122', PCDESC: 'Res Condo Common Area', DWLGVAL1: '0', OTHVAL1: '0' }), [], land({ PIN: pid })), pid);
  const [p] = ents(g, 'property');
  assert.equal(p.property_type, 'LandParcel');
  assert.equal(p.property_usage_type, 'ResidentialCommonElementsAreas');
  assert.equal(p.ownership_estate_type, null);
  const a1 = g.entities.find((e) => e.name === 'address_1').obj;
  assert.deepEqual([a1.street_number, a1.street_name, a1.street_suffix_type, a1.unit_identifier], [null, 'EXAMPLE', 'Dr', null]);
  assert.equal(rels(g, 'property_has_address').length, 1);
  assert.equal(g.stats.address_partial, 1);
  assert.equal(g.stats.condo_estate_held_no_unit, 1);
  // a commercial condo common area (class 322) the same way
  const c = buildGroup(cap(pid, roll({ PIN: pid, PROPERTYSTREET: 'EXAMPLE DR', PROPCLAS: '322', PCDESC: 'Comm Condo Common Area', DWLGVAL1: '0', OTHVAL1: '0' }), [], land({ PIN: pid })), pid);
  assert.equal(rels(c, 'property_has_address').length, 1);
  assert.equal(ents(c, 'property')[0].ownership_estate_type, null);
  // no street at all: no address, and the estate is kept
  const none = buildGroup(cap(pid, roll({ PIN: pid, PROPERTYSTREET: '', PROPCLAS: '122', PCDESC: 'Res Condo Common Area', DWLGVAL1: '0', OTHVAL1: '0' }), [], land({ PIN: pid })), pid);
  assert.equal(rels(none, 'property_has_address').length, 0);
  assert.equal(ents(none, 'property')[0].ownership_estate_type, 'Condominium');
  assert.equal(none.stats.condo_estate_held_no_unit, undefined);
  // an office condo (Unit) with no house number still writes no address
  const office = buildGroup(cap(pid, roll({ PIN: pid, PROPERTYSTREET: 'EXAMPLE DR', PROPCLAS: '355', PCDESC: 'Office Condominium' }), [], land({ PIN: pid })), pid);
  assert.equal(rels(office, 'property_has_address').length, 0);
  assert.equal(ents(office, 'property')[0].ownership_estate_type, 'Condominium');
});
