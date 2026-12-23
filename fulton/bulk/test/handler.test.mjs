// Fulton raw-source handler and splitter on small synthetic fixtures (no real owner, address or parcel data).
//   node --test fulton/bulk/test/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gzipSync, inflateRawSync } from 'node:zlib';
import { buildCounty, handler, seedFor, seedRequest, saleDate, taxRows, streetParts, countyStreetParts, writtenUnit, partialAllowed, MAP_LIMIT, ownersOf, coOwnerForm, mailingAddress, outerRings } from '../handler.js';
import { split, zipFiles, pointInRings } from '../split.mjs';
import { embed } from '../embed-address.mjs';

const CAMA_URL = 'https://gis.fultoncountyga.gov/Data/OpenData/Data/Tax_CAMAData/TXT/Tax_CAMAInfo.zip';
const camaSource = { request: { method: 'GET', url: CAMA_URL }, file_date: '2026-02-26' };
const BOUNDARY = { parcel_identifier: null, records: [{ GEOID: '13121', NAME: 'Fulton County' }], point_in_county: {} };

const TAX_2026_URL = 'https://services1.arcgis.com/AQDHTHDrZzfsFsB5/arcgis/rest/services/Tax_Parcels_2026/FeatureServer/1/query';
const TAX_HIST_URL = 'https://services1.arcgis.com/AQDHTHDrZzfsFsB5/arcgis/rest/services/Sync_GlobalSearch_view/FeatureServer/2/query';
const page = (url, order, offset) => ({ method: 'GET', multiValueQueryString: { f: ['json'], orderByFields: [order], outFields: ['*'],
  resultOffset: [String(offset)], resultRecordCount: ['2000'], returnGeometry: ['false'], where: ['1=1'] }, url });
const taxCap = (pid, url, order, rows) => ({ parcel_identifier: pid, records: rows.map(([, r]) => r), requests: rows.map(([o]) => page(url, order, o)) });
const t2026 = (o) => ({ OBJECTID: 1, ParcelID: 'X', TaxYear: 2026, TotAssess: 80000, LandAssess: 20000, ImprAssess: 60000,
  TotAppr: 200000, LandAppr: 50000, ImprAppr: 150000, ...o });
const tHist = (o) => ({ ID: 1, TaxYear: 2020, ParcelID: 'X', ApprValue: 180000, ApprLand: 40000, ApprImpr: 140000, Assessed: 72000,
  FultonExmp: null, AtlExmp: null, ...o });

function caps(pid, { res = [], com = [], apt = [], sales = [], supp = null, points = [], inCounty = true, tax2026 = null, taxHist = null } = {}) {
  return {
    ...(tax2026 ? { 'gis-tax-2026': taxCap(pid, TAX_2026_URL, 'OBJECTID', tax2026) } : {}),
    ...(taxHist ? { 'gis-tax-history': taxCap(pid, TAX_HIST_URL, 'ID', taxHist) } : {}),
    cama: { parcel_identifier: pid, source: camaSource, records: { supplement: supp ? [supp] : [], sales, residential: res, commercial: com, apartment: apt } },
    'gis-address-points': { parcel_identifier: pid, records: points },
    'gis-county-boundary': { ...BOUNDARY, parcel_identifier: pid, point_in_county: Object.fromEntries(points.map((p) => [String(p.OBJECTID), inCounty])) },
  };
}
const seedOf = (pid, address, rank = 0) => seedFor({ OBJECTID: rank + 1, ParcelID: pid, Address: address }, rank);
const resCard = (o) => ({ ObjectID: '1', ParcelID: 'X', Card: '1', YrBlt: '1998', Stories: '2', Basement: 'Full', FinBsmtVal: '0',
  ExtWall: 'Brick', Attic: 'None', AreaSF: '2400', TotRooms: '8', TotBed: '4', FixBath: '2', FixHalf: '1', Fuel: 'Gas',
  Heat: 'Central with A/C', HeatSys: 'Warm air', Firepl_S: '0', Firepl_PF: '1', TaxYear: '2025', ...o });
const sale = (o) => ({ ObjectID: '1', FeatureID: '', ParcelID: 'X', Book: '01000', Page: '0001', SaleDate: '2010-05-04 00:00:00.0000000',
  Price: '250000', OldOwner: '', SaleType: 'Land & Building', InstrType: 'Warranty Deed', ...o });
const byName = (out) => Object.fromEntries(out.entities.map((e) => [e.name, e.obj]));
// relationship counts by type, not counting the source_http_request links (lexicon #225)
const relTypes = (out) => out.relationships.filter((r) => !r.type.endsWith('_has_source_http_request')).reduce((m, r) => ({ ...m, [r.type]: (m[r.type] || 0) + 1 }), {});

test('Seed: Tax_Parcels page by OBJECTID rank, address text as the layer writes it', () => {
  const s = seedOf('17 0047  LL1149', '100 SAMPLE ST', 371999);
  assert.equal(s.parcel.parcel_identifier, '17 0047  LL1149'); // two spaces kept
  assert.deepEqual(s.request, seedRequest(370000));
  assert.deepEqual(s.parcel, { parcel_identifier: '17 0047  LL1149' }); // lexicon #225: no request fields on the Seed
  assert.equal(s.address.unnormalized_address, '100 SAMPLE ST');
  assert.equal(seedOf('X1', '').address.unnormalized_address, 'X1');
  assert.deepEqual(Object.keys(s.address).sort(), ['country_code', 'state_code', 'unnormalized_address']);
});

test('residential: property, structure, utility, rooms, site address with city/ZIP/point', () => {
  const pid = '01 000100010001';
  const out = buildCounty(caps(pid, {
    res: [resCard({ ParcelID: pid })],
    supp: { ParcelID: pid, Water: 'All public', Sewer: 'All underground' },
    points: [{ OBJECTID: 7, ParcelID: pid, Status: 'Active', PrefCity: 'Atlanta', City: 'Atlanta', Zip: '30301', _x: -84.4, _y: 33.7 }],
  }), seedOf(pid, '100 SAMPLE ST NW'));
  const e = byName(out);
  assert.equal(e.property.property_type, 'Building');
  assert.equal(e.property.livable_floor_area, '2400');
  assert.equal(e.property.property_structure_built_year, 1998);
  // lexicon #225: no entity carries its request; each distinct request is one source_http_request_<n>, linked
  assert.ok(out.entities.every((x) => !('source_http_request' in x.obj) && !('request_identifier' in x.obj)));
  const reqOf = (from) => e[out.relationships.find((r) => r.from === from && r.type.endsWith('_has_source_http_request')).to];
  assert.deepEqual(reqOf('property'), { method: 'GET', url: CAMA_URL });
  assert.deepEqual(reqOf('parcel'), seedRequest(0));
  // lexicon #238: the Seed's address (unnormalized_address) is no class of the County group, so it is not linked
  assert.equal(out.relationships.some((r) => r.from === 'address'), false);
  assert.deepEqual(reqOf('address_1'), seedRequest(0));
  assert.deepEqual(reqOf('location'), seedRequest(0));
  assert.equal(out.relationships.filter((r) => r.type === 'normalized_address_has_source_http_request').length, 1);
  assert.equal(out.relationships.filter((r) => r.type === 'location_has_source_http_request').length, 1);
  assert.equal(out.relationships.filter((r) => r.type === 'structure_has_source_http_request').length, 1);
  assert.equal(out.entities.filter((x) => x.name.startsWith('source_http_request_')).length, 2);
  assert.equal(e.structure_1.number_of_buildings, 1);
  assert.equal(e.structure_1.number_of_stories, 2);
  assert.equal(e.structure_1.exterior_wall_material_primary, 'Brick');
  assert.equal(e.structure_1.foundation_type, 'Full Basement');
  assert.equal(e.utility_1.heating_system_type, 'Central');
  assert.equal(e.utility_1.cooling_system_type, 'CentralAir');
  assert.equal(e.utility_1.heating_fuel_type, 'NaturalGas');
  assert.equal(e.utility_1.water_source_type, 'Public');
  assert.equal(e.utility_1.sewer_type, 'Public');
  const rooms = out.entities.filter((x) => x.name.startsWith('layout_')).map((x) => [x.obj.space_type, x.obj.space_type_index]);
  assert.deepEqual(rooms, [['Bedroom', '1'], ['Bedroom', '2'], ['Bedroom', '3'], ['Bedroom', '4'], ['Full Bathroom', '5'], ['Full Bathroom', '6'], ['Half Bathroom / Powder Room', '7']]);
  assert.equal(e.address_1.street_number, '100');
  assert.equal(e.address_1.street_name, 'SAMPLE');
  assert.equal(e.address_1.street_suffix_type, 'St');
  assert.equal(e.address_1.street_post_directional_text, 'NW');
  assert.equal(e.address_1.city_name, 'ATLANTA');
  assert.equal(e.address_1.postal_code, '30301');
  assert.equal(e.address_1.county_name, 'Fulton');
  // normalized_address: every required field present, no township/range/section/block or point (lexicon #238)
  for (const k of ['street_pre_directional_text', 'unit_identifier', 'plus_four_postal_code', 'route_number']) assert.equal(e.address_1[k], null, k);
  for (const k of ['township', 'range', 'section', 'block', 'latitude', 'longitude']) assert.equal(k in e.address_1, false, k);
  assert.deepEqual(e.location, { township: null, range: null, section: null, block: null, latitude: 33.7, longitude: -84.4 });
  assert.deepEqual(relTypes(out), { property_has_parcel: 1, property_has_structure: 1, property_has_utility: 1, property_has_layout: 7, property_has_address: 1, property_has_location: 1 });
});

test('condo unit: unit kept from the site address; points outside the county are not used', () => {
  const pid = '01 000100010002';
  const out = buildCounty(caps(pid, {
    res: [resCard({ ParcelID: pid, TotBed: '1', FixBath: '1', FixHalf: '0' })],
    points: [{ OBJECTID: 8, ParcelID: pid, Status: 'Active', PrefCity: 'Atlanta', City: 'Atlanta', Zip: '30301', _x: 0, _y: 0 }],
    inCounty: false,
  }), seedOf(pid, '200 SAMPLE AVE UNIT 4B'));
  const e = byName(out);
  assert.equal(e.address_1.unit_identifier, '4B');
  assert.equal(e.address_1.city_name ?? null, null);
  assert.equal(e.location.latitude, undefined);
});

test('vacant land: LandParcel, no structure/utility/rooms; "0" house number gives the street with street_number null', () => {
  const pid = '01 000100010003';
  const out = buildCounty(caps(pid, {
    supp: { ParcelID: pid, Water: 'Well', Sewer: 'Septic/Approved' },
    points: [{ OBJECTID: 9, ParcelID: pid, Status: 'Active', PrefCity: 'Atlanta', City: 'Atlanta', Zip: '30301', _x: -84.4, _y: 33.7 }],
  }), seedOf(pid, '0 SAMPLE RD NW'));
  const e = byName(out);
  assert.equal(e.property.property_type, 'LandParcel');
  assert.equal(e.structure_1, undefined);
  assert.equal(e.utility_1, undefined);
  // decision of 18 Dec (option A): published with the parts that are known; nothing invented
  assert.deepEqual(e.address_1, { street_number: null, street_pre_directional_text: null, street_name: 'SAMPLE', street_suffix_type: 'Rd',
    street_post_directional_text: 'NW', unit_identifier: null, city_name: 'ATLANTA', state_code: 'GA', postal_code: '30301',
    plus_four_postal_code: null, route_number: null, country_code: 'US', county_name: 'Fulton', municipality_name: 'Atlanta' });
  assert.equal(out.stats.address_repair_reason_NO_HOUSE_NUMBER, 1);
  assert.equal(out.stats.address_partial, 1);
  assert.deepEqual(relTypes(out), { property_has_parcel: 1, property_has_address: 1, property_has_location: 1 });
});

test('no address link where the live schema needs what the source lacks: a building with no number, an unparseable text', () => {
  const pid = '01 000100010013';
  // a building needs a street number (property_to_normalized_address); the parcel still gets its location
  let out = buildCounty(caps(pid, { res: [resCard({ ParcelID: pid })] }), seedOf(pid, '0 SAMPLE WALK'));
  assert.equal(byName(out).address_1, undefined);
  assert.equal(out.stats.address_not_written_NO_HOUSE_NUMBER, 1);
  assert.deepEqual(relTypes(out).property_has_location, 1);
  assert.equal(relTypes(out).property_has_address, undefined);
  // land with no number keeps its street; REAR is a USPS designator that takes no number, so it is the unit
  out = buildCounty(caps(pid), seedOf(pid, '0 SAMPLE RD REAR'));
  assert.deepEqual([byName(out).address_1.street_number, byName(out).address_1.street_name, byName(out).address_1.street_suffix_type,
    byName(out).address_1.unit_identifier], [null, 'SAMPLE', 'Rd', 'REAR']);
  // land whose text has no street the rules can split keeps no street name, which every address needs
  out = buildCounty(caps(pid), seedOf(pid, '0 SAMPLE RD & 41 MCIVER W'));
  assert.equal(byName(out).address_1, undefined);
  assert.equal(out.stats.address_not_written_NO_HOUSE_NUMBER, 1);
  // an empty layer address (the Seed text is the parcel ID) is no address text
  out = buildCounty(caps(pid), seedOf(pid, ''));
  assert.equal(out.stats.address_not_written_NO_ADDRESS_TEXT, 1);
});

test('streetParts: the street of a numberless address, never a number', () => {
  assert.deepEqual(streetParts('100 SAMPLE ST', {}).reason, null);
  assert.equal(streetParts('0 SAMPLE ST', {}).fields.street_name, 'SAMPLE');
  assert.equal(streetParts('0 SAMPLE ST', {}).fields.street_number, null);
  assert.equal(streetParts('SAMPLE ST', {}).fields.street_name, 'SAMPLE');
  assert.deepEqual(streetParts('12-B-3 SAMPLE', {}).fields, {});
  assert.deepEqual(streetParts('48 SAMPLE AVE NE CONDO 1 & 2', {}), { fields: {}, reason: 'UNPARSEABLE' });
  assert.equal(partialAllowed({ street_name: 'SAMPLE' }, 'LandParcel'), true);
  assert.equal(partialAllowed({ street_name: 'SAMPLE' }, 'Building'), false);
  assert.equal(partialAllowed({}, 'LandParcel'), false);
});

// a Tax_Parcels row with the county's split of its address (AddrNumber … AddrUnit), as the gis-parcels capture holds it
const parcelRow = (pid, address, parts) => ({ OBJECTID: 1, ParcelID: pid, TaxYear: 2027, Address: address, AddrNumber: null,
  AddrPreDir: null, AddrStreet: null, AddrSuffix: null, AddrPosDir: null, AddrUntTyp: null, AddrUnit: null, TaxDist: '05', ...parts });
const parcelsCap = (pid, address, parts) => ({ parcel_identifier: pid, records: [parcelRow(pid, address, parts)] });
const street = (r) => r && Object.fromEntries(['street_number', 'street_pre_directional_text', 'street_name', 'street_suffix_type',
  'street_post_directional_text', 'unit_identifier'].map((k) => [k, r.fields[k] ?? null]));

test('countyStreetParts: a unit with no designator, split where the county splits it', () => {
  const r = countyStreetParts(parcelsCap('X', '100 SAMPLE RD NE B 3', { AddrNumber: '100', AddrStreet: 'SAMPLE', AddrSuffix: 'RD', AddrPosDir: 'NE', AddrUnit: 'B 3' }), '100 SAMPLE RD NE B 3');
  assert.deepEqual(street(r), { street_number: '100', street_pre_directional_text: null, street_name: 'SAMPLE', street_suffix_type: 'Rd',
    street_post_directional_text: 'NE', unit_identifier: 'B 3' });
  assert.equal(streetParts('100 SAMPLE RD NE B 3', {}).fields.unit_identifier, 'B 3'); // the text alone gives the same unit
  assert.deepEqual(r.from.unit_identifier, [['gis-parcels', ['records', 0, 'AddrUnit']]]);
  for (const [text, parts, unit] of [
    ['101 SAMPLE PKY 30 A', { AddrNumber: '101', AddrStreet: 'SAMPLE', AddrSuffix: 'PKY', AddrUnit: '30 A' }, '30 A'],
    ['102 SAMPLE RD NW 302 F', { AddrNumber: '102', AddrStreet: 'SAMPLE', AddrSuffix: 'RD', AddrPosDir: 'NW', AddrUnit: '302 F' }, '302 F'],
    ['103 SAMPLE MEMORIAL 12-3', { AddrNumber: '103', AddrStreet: 'SAMPLE MEMORIAL', AddrUnit: '12-3' }, '12-3'],
    ['104 SAMPLE RD NE # #126', { AddrNumber: '104', AddrStreet: 'SAMPLE', AddrSuffix: 'RD', AddrPosDir: 'NE', AddrUntTyp: '#', AddrUnit: '#126' }, '126'],
    ['105 SAMPLE AVE UNIT 4B', { AddrNumber: '105', AddrStreet: 'SAMPLE', AddrSuffix: 'AVE', AddrUntTyp: 'UNIT', AddrUnit: '4B' }, '4B'],
  ]) assert.equal(countyStreetParts(parcelsCap('X', text, parts), text).fields.unit_identifier, unit, text);
});

test('countyStreetParts: a street the rules cannot read is taken at the county field boundaries', () => {
  const one = (text, parts) => street(countyStreetParts(parcelsCap('X', text, parts), text));
  // a name holding a suffix word, with no suffix
  assert.deepEqual(one('200 SAMPLE CREEK OVERLOOK', { AddrNumber: '200', AddrStreet: 'SAMPLE CREEK OVERLOOK' }), { street_number: '200',
    street_pre_directional_text: null, street_name: 'SAMPLE CREEK OVERLOOK', street_suffix_type: null, street_post_directional_text: null, unit_identifier: null });
  // a county suffix that is no lexicon suffix stays in the name, as the rules keep it ("8960 SAMPLE TRC" parses that way)
  assert.equal(one('201 SAMPLE RUN TRC', { AddrNumber: '201', AddrStreet: 'SAMPLE RUN', AddrSuffix: 'TRC' }).street_name, 'SAMPLE RUN TRC');
  assert.equal(streetParts('202 SAMPLE TRC', {}).fields.street_name, 'SAMPLE TRC');
  // a name ending in a direction word, then the post-directional and a unit
  assert.deepEqual(one('203 SAMPLE COURT NORTH NW 302', { AddrNumber: '203', AddrStreet: 'SAMPLE COURT NORTH', AddrPosDir: 'NW', AddrUnit: '302' }),
    { street_number: '203', street_pre_directional_text: null, street_name: 'SAMPLE COURT NORTH', street_suffix_type: null, street_post_directional_text: 'NW', unit_identifier: '302' });
  const r = countyStreetParts(parcelsCap('X', '201 SAMPLE RUN TRC', { AddrNumber: '201', AddrStreet: 'SAMPLE RUN', AddrSuffix: 'TRC' }), '201 SAMPLE RUN TRC');
  assert.deepEqual(r.from.street_name, [['gis-parcels', ['records', 0, 'AddrStreet']], ['gis-parcels', ['records', 0, 'AddrSuffix']]]);
});

test('countyStreetParts: the text decides when the split is not that text or not what the rules read', () => {
  const none = (text, parts, rows = null) => assert.equal(countyStreetParts(rows || parcelsCap('X', text, parts), text), null, text);
  // a text the rules read: the same parts as the text gives (a direction word in front is a pre-directional, as in the text)
  for (const [text, parts] of [['300 NORTH SAMPLE DR # 5', { AddrNumber: '300', AddrStreet: 'NORTH SAMPLE', AddrSuffix: 'DR', AddrUntTyp: '#', AddrUnit: '5' }],
    ['301 SAMPLE RIDGE', { AddrNumber: '301', AddrStreet: 'SAMPLE RIDGE' }], ['302 SAMPLE TRACE 13A', { AddrNumber: '302', AddrStreet: 'SAMPLE TRACE', AddrUnit: '13A' }],
    ['303 SAMPLE TRCE', { AddrNumber: '303', AddrStreet: 'SAMPLE', AddrPosDir: 'TRCE' }]])
    assert.deepEqual(street(countyStreetParts(parcelsCap('X', text, parts), text)), street(streetParts(text, {})), text);
  none('310 SAMPLE RD B 3', { AddrNumber: '310', AddrStreet: 'SAMPLE', AddrSuffix: 'RD', AddrUnit: 'B 4' }); // not the text
  // a county label the rules do not read the same way (TRC as a post-directional): the street is the text's
  const trc = '311 SAMPLE CREEK OVERLOOK TRC';
  assert.deepEqual(street(countyStreetParts(parcelsCap('X', trc, { AddrNumber: '311', AddrStreet: 'SAMPLE CREEK OVERLOOK', AddrPosDir: 'TRC' }), trc)),
    street(streetParts(trc, {})));
  none('312 SAMPLE RD BLDG/STE 1 UNIT 101', { AddrNumber: '312', AddrStreet: 'SAMPLE', AddrSuffix: 'RD', AddrUntTyp: 'BLDG/STE', AddrUnit: '1 UNIT 101' });
  none('0 SAMPLE RD REAR', { AddrNumber: '0', AddrStreet: 'SAMPLE', AddrSuffix: 'RD', AddrUnit: 'REAR' }); // no house number
  // a middle initial is valid under lexicon #240: the county split is used
  assert.equal(street(countyStreetParts(parcelsCap('X', '313 SAMPLE E LANE BLVD NW', { AddrNumber: '313', AddrStreet: 'SAMPLE E LANE', AddrSuffix: 'BLVD', AddrPosDir: 'NW' }), '313 SAMPLE E LANE BLVD NW')).street_name, 'SAMPLE E LANE');
  none("314 SAMPLE'S WAY", { AddrNumber: '314', AddrStreet: "SAMPLE'S", AddrSuffix: 'WAY' });
  none('315 SAMPLE ST', { AddrNumber: '315', AddrStreet: 'SAMPLE', AddrSuffix: 'ST' }, { records: [] });
  const two = parcelsCap('X', '316 SAMPLE ST', { AddrNumber: '316', AddrStreet: 'SAMPLE', AddrSuffix: 'ST' });
  none('316 SAMPLE ST', null, { records: [...two.records, ...two.records] });
});

test('site address from the county split: written, mapped to the Tax_Parcels row; the text where the split does not fit', () => {
  const pid = '01 000100010021';
  const text = '100 SAMPLE RD NE B 3';
  const c = { ...caps(pid, { res: [resCard({ ParcelID: pid })] }),
    'gis-parcels': parcelsCap(pid, text, { AddrNumber: '100', AddrStreet: 'SAMPLE', AddrSuffix: 'RD', AddrPosDir: 'NE', AddrUnit: 'B 3' }) };
  const calls = [];
  const out = buildCounty(c, seedOf(pid, text), {}, (capture, keys, info) => calls.push({ capture, keys, ...info }));
  const e = byName(out);
  assert.equal(e.address_1.street_name, 'SAMPLE');
  assert.equal(e.address_1.unit_identifier, 'B 3');
  assert.equal(out.stats.address_from_county_fields, 1);
  assert.equal(out.stats.address_repaired, 1);
  assert.equal(relTypes(out).property_has_address, 1);
  const refs = (f) => calls.filter((x) => x.entity === 'address_1' && x.field === f).map((x) => `${x.capture}:${x.keys.join('.')}`);
  assert.deepEqual(refs('unit_identifier'), ['gis-parcels:records.0.AddrUnit']);
  assert.deepEqual(refs('street_number'), ['gis-parcels:records.0.AddrNumber']);
  // the split is not the Seed's text: the text is parsed (the shared rules read the two-part unit "B 3" from the text)
  c['gis-parcels'].records[0].AddrUnit = 'B 4';
  const out2 = buildCounty(c, seedOf(pid, text), {});
  assert.equal(out2.stats.address_from_text, 1);
  assert.equal(byName(out2).address_1.unit_identifier, 'B 3');
});

test('zero house number on land: the street as the county splits it, street_number null; never on a building', () => {
  const pid = '01 000100010031';
  const land = (text, parts, c = caps(pid)) => buildCounty({ ...c, 'gis-parcels': parcelsCap(pid, text, parts) }, seedOf(pid, text), {});
  // the text alone gives no street ("CA" after the suffix is no unit the rules read); the county's split does
  let out = land('0 SAMPLE RD CA', { AddrNumber: '0', AddrStreet: 'SAMPLE', AddrSuffix: 'RD', AddrUnit: 'CA' });
  assert.deepEqual(street({ fields: byName(out).address_1 }), { street_number: null, street_pre_directional_text: null, street_name: 'SAMPLE',
    street_suffix_type: 'Rd', street_post_directional_text: null, unit_identifier: 'CA' });
  assert.equal(out.stats.address_land_street_only_from_county_fields, 1);
  assert.equal(out.stats.address_partial, 1);
  assert.equal(relTypes(out).property_has_address, 1);
  // a street the rules cannot read is taken at the county's field boundaries, still with no number
  out = land('0 SAMPLE CREEK REFUGE', { AddrNumber: '0', AddrStreet: 'SAMPLE CREEK REFUGE' });
  assert.deepEqual([byName(out).address_1.street_number, byName(out).address_1.street_name], [null, 'SAMPLE CREEK REFUGE']);
  // a middle initial is valid under lexicon #240: written, street_number null
  out = land('0 SAMPLE E NAME BLVD', { AddrNumber: '0', AddrStreet: 'SAMPLE E NAME', AddrSuffix: 'BLVD' });
  assert.deepEqual([byName(out).address_1.street_number, byName(out).address_1.street_name], [null, 'SAMPLE E NAME']);
  // a building with house number 0 needs a street number: not written
  out = land('0 SAMPLE RD CA', { AddrNumber: '0', AddrStreet: 'SAMPLE', AddrSuffix: 'RD', AddrUnit: 'CA' }, caps(pid, { res: [resCard({ ParcelID: pid })] }));
  assert.equal(byName(out).address_1, undefined);
  assert.equal(out.stats.address_not_written_NO_HOUSE_NUMBER, 1);
  // an address the text already gives is unchanged (the text path, as before)
  out = land('0 SAMPLE RD NW', { AddrNumber: '0', AddrStreet: 'SAMPLE', AddrSuffix: 'RD', AddrPosDir: 'NW' });
  assert.equal(out.stats.address_from_text, 1);
  assert.equal(out.stats.address_land_street_only_from_county_fields, undefined);
  // without landStreetOnly a zero house number gives no county parts
  assert.equal(countyStreetParts(parcelsCap(pid, '0 SAMPLE RD CA', { AddrNumber: '0', AddrStreet: 'SAMPLE', AddrSuffix: 'RD', AddrUnit: 'CA' }), '0 SAMPLE RD CA'), null);
});

test('writtenUnit: slash pairs and spaced-hyphen pairs as the county writes them; fractions, ranges and lists stay unread', () => {
  for (const [u, want] of [['52/22', '52/22'], ['# 52/22', '52/22'], ['101/1', '101/1'], ['5/51', '5/51'], ['2/1', '2/1'], ['LW1/150', 'LW1/150'],
    ['70 - D', '70-D'], ['A - 1', 'A-1'], ['1/2', null], ['3/4', null], ['100 - 200', null], ['A & B', null], ['100 & 200', null],
    ['D--1', null], ['B 3', null], [null, null]]) assert.equal(writtenUnit(u), want, String(u));
});

test('countyStreetParts: a slash or spaced-hyphen unit is the unit as written', () => {
  const one = (text, parts) => street(countyStreetParts(parcelsCap('X', text, parts), text));
  assert.deepEqual(one('5153 SAMPLE RD # 52/22', { AddrNumber: '5153', AddrStreet: 'SAMPLE', AddrSuffix: 'RD', AddrUntTyp: '#', AddrUnit: '52/22' }),
    { street_number: '5153', street_pre_directional_text: null, street_name: 'SAMPLE', street_suffix_type: 'Rd', street_post_directional_text: null, unit_identifier: '52/22' });
  assert.equal(one('5141 SAMPLE RD 5/51', { AddrNumber: '5141', AddrStreet: 'SAMPLE', AddrSuffix: 'RD', AddrUnit: '5/51' }).unit_identifier, '5/51');
  assert.equal(one('70 SAMPLE RD NE # 70 - D', { AddrNumber: '70', AddrStreet: 'SAMPLE', AddrSuffix: 'RD', AddrPosDir: 'NE', AddrUntTyp: '#', AddrUnit: '70 - D' }).unit_identifier, '70-D');
  assert.equal(one('4500 SAMPLE BLVD APT A - 1', { AddrNumber: '4500', AddrStreet: 'SAMPLE', AddrSuffix: 'BLVD', AddrUntTyp: 'APT', AddrUnit: 'A - 1' }).unit_identifier, 'A-1');
  // the text alone is still unparseable for these; ranges, lists and fractions give no county parts
  assert.equal(streetParts('5153 SAMPLE RD # 52/22', {}).reason, 'UNPARSEABLE');
  for (const [text, unit] of [['208 SAMPLE ST 1/2', '1/2'], ['989 SAMPLE AVE UNIT 100 - 200', '100 - 200'], ['90 SAMPLE ST UNIT A & B', 'A & B']])
    assert.equal(countyStreetParts(parcelsCap('X', text, { AddrNumber: text.split(' ')[0], AddrStreet: 'SAMPLE', AddrSuffix: text.split(' ')[2], AddrUntTyp: /UNIT/.test(text) ? 'UNIT' : null, AddrUnit: unit }), text), null, text);
  // mapped to the row's AddrUnit
  const r = countyStreetParts(parcelsCap('X', '5153 SAMPLE RD # 52/22', { AddrNumber: '5153', AddrStreet: 'SAMPLE', AddrSuffix: 'RD', AddrUntTyp: '#', AddrUnit: '52/22' }), '5153 SAMPLE RD # 52/22');
  assert.deepEqual(r.from.unit_identifier, [['gis-parcels', ['records', 0, 'AddrUnit']]]);
});

test('commercial with several cards: buildings counted, first card area and year, no utility', () => {
  const pid = '01 000100010004';
  const com = [{ ObjectID: '9', ParcelID: pid, Card: '2', YrBlt: '1990', ParkCover: '0', ParkUncov: '0', AreaSF: '5000', Busla: '5000', TaxYear: '2025' },
    { ObjectID: '8', ParcelID: pid, Card: '1', YrBlt: '1975', ParkCover: '0', ParkUncov: '10', AreaSF: '12000', Busla: '12000', TaxYear: '2025' }];
  const e = byName(buildCounty(caps(pid, { com }), seedOf(pid, '300 SAMPLE PKWY')));
  assert.equal(e.property.livable_floor_area, '12000');
  assert.equal(e.property.property_structure_built_year, 1975);
  assert.equal(e.structure_1.number_of_buildings, 2);
  assert.equal(e.structure_1.number_of_stories, undefined);
  assert.equal(e.utility_1, undefined);
});

test('apartments: number_of_units is the sum of the unit rows', () => {
  const pid = '01 000100010005';
  const apt = [{ ParcelID: pid, Card: '1', Units: '40', Bed: '1', Bath: '1', Half: '0' }, { ParcelID: pid, Card: '1', Units: '24', Bed: '2', Bath: '2', Half: '0' }];
  const e = byName(buildCounty(caps(pid, { apt }), seedOf(pid, '400 SAMPLE CIR')));
  assert.equal(e.property.number_of_units, 64);
  assert.equal(e.property.property_type, 'Building');
});

test('multi-building residential: rooms of every card, each with its building_number', () => {
  const pid = '01 000100010006';
  const res = [resCard({ ParcelID: pid, Card: '2', TotBed: '1', FixBath: '1', FixHalf: '0' }), resCard({ ParcelID: pid, Card: '1', TotBed: '2', FixBath: '1', FixHalf: '0' })];
  const out = buildCounty(caps(pid, { res }), seedOf(pid, '500 SAMPLE LN'));
  const rooms = out.entities.filter((x) => x.name.startsWith('layout_')).map((x) => [x.obj.building_number, x.obj.space_type, x.obj.space_type_index]);
  assert.deepEqual(rooms, [[1, 'Bedroom', '1'], [1, 'Bedroom', '2'], [1, 'Full Bathroom', '3'], [2, 'Bedroom', '4'], [2, 'Full Bathroom', '5']]);
  assert.equal(byName(out).structure_1.number_of_buildings, 2);
});

test('sales: one sale per date and price, deeds per book/page, deed types, $0 kept, bad dates null', () => {
  const pid = '01 000100010007';
  const sales = [
    sale({ ObjectID: '1', Book: '01000', Page: '0001', SaleDate: '1999-01-02 00:00:00.0000000', Price: '100000', InstrType: '' }),
    sale({ ObjectID: '2', Book: '02000', Page: '0002', SaleDate: '2015-03-04 00:00:00.0000000', Price: '300000', InstrType: 'Limited Warranty Deed' }),
    sale({ ObjectID: '3', Book: '02000', Page: '0003', SaleDate: '2015-03-04 00:00:00.0000000', Price: '300000', InstrType: 'Quit Claim Deed' }),
    sale({ ObjectID: '4', Book: '03000', Page: '0004', SaleDate: '2020-06-07 00:00:00.0000000', Price: '0', InstrType: 'Executor/Executrix Deed' }),
    sale({ ObjectID: '5', Book: '04000', Page: '0005', SaleDate: '5024-08-14 00:00:00.0000000', Price: '1000', InstrType: 'Warranty Deed' }),
  ];
  const out = buildCounty(caps(pid, { sales }), seedOf(pid, '600 SAMPLE WAY'));
  const sh = out.entities.filter((x) => x.name.startsWith('sales_history_')).map((x) => [x.obj.ownership_transfer_date, x.obj.purchase_price_amount]);
  assert.deepEqual(sh, [[null, 1000], ['1999-01-02', 100000], ['2015-03-04', 300000], ['2020-06-07', 0]]);
  const deeds = out.entities.filter((x) => x.name.startsWith('deed_')).map((x) => [x.obj.book, x.obj.page, x.obj.deed_type ?? null]);
  assert.deepEqual(deeds, [['04000', '0005', 'Warranty Deed'], ['01000', '0001', null], ['02000', '0002', null], ['02000', '0003', 'Quitclaim Deed'], ['03000', '0004', 'Personal Representative Deed']]);
  assert.equal(relTypes(out).sales_history_has_deed, 5);
  assert.equal(out.stats.sale_date_not_a_date, 1);
});

test('saleDate: calendar dates only, not after the file date', () => {
  assert.equal(saleDate('2017-08-11 00:00:00.0000000', '2026-02-26'), '2017-08-11');
  assert.equal(saleDate('2017-02-30 00:00:00.0000000', '2026-02-26'), null);
  assert.equal(saleDate('0002-04-26 00:00:00.0000000', '2026-02-26'), null);
  assert.equal(saleDate('2026-03-01 00:00:00.0000000', '2026-02-26'), null);
});

test('utility: a septic entry wins over a public listing; heat pump', () => {
  const pid = '01 000100010008';
  const e = byName(buildCounty(caps(pid, { res: [resCard({ ParcelID: pid, Heat: 'Non central', HeatSys: 'Heat pump', Fuel: 'Elec' })],
    supp: { ParcelID: pid, Water: 'All public', Sewer: 'Septic/Approved' } }), seedOf(pid, '700 SAMPLE CT')));
  assert.equal(e.utility_1.sewer_type, 'Septic');
  assert.equal(e.utility_1.water_source_type, 'Public');
  assert.equal(e.utility_1.heating_system_type, 'HeatPump');
  assert.equal(e.utility_1.cooling_system_type, null);
  assert.equal(e.utility_1.heating_fuel_type, 'Electric');
});

test('tax: one record per layer row, values as served, nulls not written, each linked to its page request', () => {
  const pid = '01 000100010015';
  const out = buildCounty(caps(pid, {
    tax2026: [[4000, t2026({ ParcelID: pid })]],
    taxHist: [[122000, tHist({ ParcelID: pid, TaxYear: 2021, ApprImpr: 0 })], [2980000, tHist({ ParcelID: pid, TaxYear: 2005, ApprImpr: null, ApprLand: null, ApprValue: null, Assessed: null })],
      [6000, tHist({ ParcelID: pid, TaxYear: 2000, ApprValue: 0, ApprLand: 0, ApprImpr: 0, Assessed: 0 })]],
  }), seedOf(pid, '900 SAMPLE DR'));
  const e = byName(out);
  const taxes = out.entities.filter((x) => /^tax_\d+$/.test(x.name)).map((x) => [x.name, x.obj]);
  assert.deepEqual(taxes.map(([, t]) => t.tax_year), [2000, 2005, 2021, 2026]);
  // 2026: appraised -> market/land/building, total assessed -> assessed
  assert.deepEqual(e.tax_4, { tax_year: 2026, property_building_amount: 150000, monthly_tax_amount: null, period_start_date: null, period_end_date: null,
    property_market_value_amount: 200000, property_land_amount: 50000, property_assessed_value_amount: 80000 });
  assert.deepEqual(e.tax_3, { tax_year: 2021, property_building_amount: 0, monthly_tax_amount: null, period_start_date: null, period_end_date: null,
    property_market_value_amount: 180000, property_land_amount: 40000, property_assessed_value_amount: 72000 });
  // a row with no values is still a tax year of the parcel: required building amount null, the others not written
  assert.deepEqual(e.tax_2, { tax_year: 2005, property_building_amount: null, monthly_tax_amount: null, period_start_date: null, period_end_date: null });
  // zeros are kept (exempt and vacant parcels)
  assert.equal(e.tax_1.property_market_value_amount, 0);
  assert.equal(e.tax_1.property_assessed_value_amount, 0);
  assert.equal(relTypes(out).property_has_tax, 4);
  const reqOf = (from) => e[out.relationships.find((r) => r.from === from && r.type === 'tax_has_source_http_request').to];
  assert.deepEqual(reqOf('tax_4'), page(TAX_2026_URL, 'OBJECTID', 4000));
  assert.deepEqual(reqOf('tax_3'), page(TAX_HIST_URL, 'ID', 122000));
  assert.deepEqual(reqOf('tax_2'), page(TAX_HIST_URL, 'ID', 2980000));
  assert.ok(out.entities.every((x) => !('source_http_request' in x.obj)));
  assert.equal(out.stats.tax_rows, 4);
});

test('tax: one record a year (a repeated history row: the last in layer order), negative amounts not written', () => {
  const pid = '01 000100010018';
  const st = {};
  const rows = taxRows(caps(pid, {
    taxHist: [[2000, tHist({ ID: 1, TaxYear: 2014 })], [4000, tHist({ ID: 2, TaxYear: 2014 })], [4000, tHist({ ID: 3, TaxYear: 2000, Assessed: -45520 })]],
  }), st);
  assert.deepEqual(rows.map((t) => [t.i, t.tax.tax_year, t.tax.source_http_request.multiValueQueryString.resultOffset[0]]), [[1, 2000, '4000'], [2, 2014, '4000']]);
  assert.equal(rows[0].tax.property_assessed_value_amount, undefined);
  assert.equal(rows[0].tax.property_market_value_amount, 180000);
  assert.deepEqual(rows[1].from.tax_year, [['gis-tax-history', ['records', 1, 'TaxYear']]]);
  assert.equal(st.tax_rows_same_year_replaced, 1);
  assert.equal(st.tax_negative_value_not_written, 1);
});

test('tax: no tax captures (an older zip) or no rows: no tax records', () => {
  const pid = '01 000100010016';
  assert.equal(relTypes(buildCounty(caps(pid), seedOf(pid, '1 SAMPLE ST'))).property_has_tax, undefined);
  assert.equal(relTypes(buildCounty(caps(pid, { tax2026: [], taxHist: [] }), seedOf(pid, '1 SAMPLE ST'))).property_has_tax, undefined);
  // a row without a usable year is not a tax record; a row without its request is refused
  const st = {};
  assert.equal(taxRows(caps(pid, { taxHist: [[0, tHist({ TaxYear: null })]] }), st).length, 0);
  assert.equal(st['tax_row_without_year_gis-tax-history'], 1);
  assert.throws(() => taxRows({ 'gis-tax-2026': { records: [t2026()], requests: [] } }), /has no request/);
});

test('handler: reads the captures, writes entities and relationships, refuses a capture of another parcel', async () => {
  const pid = '01 000100010009';
  const seed = seedOf(pid, '800 SAMPLE DR');
  const c = { ...caps(pid, { res: [resCard({ ParcelID: pid })] }), 'gis-parcels': { parcel_identifier: pid, records: [], seed } };
  const files = {}; const rels = [];
  const ctx = (cs) => ({ input: { parcel: seed.parcel, source_http_request: seed.request, captures: { captures: Object.keys(cs).map((name) => ({ name })) } },
    readCapture: async (n) => JSON.stringify(cs[n]), writeJson: async (n, o) => { files[n] = o; }, writeRelationship: async (r) => { rels.push(r); } });
  await handler(ctx(c));
  assert.ok(files.property && files.structure_1 && files.address_1);
  assert.ok(rels.every((r) => r.from && r.to && (files[r.from] || r.from === 'parcel') && (files[r.to] || r.to === 'parcel')));
  await assert.rejects(handler(ctx({ ...c, cama: { ...c.cama, parcel_identifier: 'OTHER' } })), /not 01 000100010009/);
});

test('generated address-repair block is exactly what _shared/address-repair writes', () => {
  const src = readFileSync(new URL('../handler.js', import.meta.url), 'utf8');
  assert.equal(embed(src), src);
});

test('pointInRings', () => {
  const sq = [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]];
  assert.equal(pointInRings(5, 5, sq), true);
  assert.equal(pointInRings(15, 5, sq), false);
});

// ---------------------------------------------------------------- split on synthetic captures
const sha = (b) => createHash('sha256').update(b).digest('hex');
function capture(root, source, files, extra = {}) {
  const dir = path.join(root, source); mkdirSync(dir, { recursive: true });
  for (const [n, b] of files) writeFileSync(path.join(dir, n), b);
  writeFileSync(path.join(dir, 'receipt.json'), JSON.stringify({ schema: 'oracle.prepare-receipt.v1', state: 'ga', county: 'fulton', source, kind: 'bulk',
    captureId: `cap-${source}`, capturedAt: '2026-01-01T00:00:00.000Z', request: { method: 'GET', url: `https://example.test/${source}` },
    files: files.map(([n, b]) => ({ name: n, bytes: b.length, sha256: sha(b) })), ...extra }));
  return dir;
}
// a paged layer dump as capture.py writes it: features.jsonl.gz and requests.jsonl, `per` rows a page
function taxCapture(root, dir, url, order, rows, { per = 2, source = dir, skipPage = false } = {}) {
  const pages = [];
  for (let o = 0; o < rows.length; o += per) {
    const r = page(url, order, o); r.multiValueQueryString.resultRecordCount = [String(per)];
    pages.push({ resultOffset: o, firstLine: o, lineCount: Math.min(per, rows.length - o), request: { method: 'GET', url, multiValueQueryString: r.multiValueQueryString } });
  }
  if (skipPage) pages.pop();
  const d = capture(root, dir, [['features.jsonl.gz', gzipSync(Buffer.from(rows.map((r) => JSON.stringify(r)).join('\n') + '\n'))],
    ['requests.jsonl', Buffer.from(pages.map((p) => JSON.stringify(p)).join('\n') + '\n')]]);
  if (source !== dir) { const f = path.join(d, 'receipt.json'); writeFileSync(f, JSON.stringify({ ...JSON.parse(readFileSync(f, 'utf8')), source })); }
  return d;
}
function readZip(file) {
  const buf = readFileSync(file); const o = {}; let p = 0;
  while (buf.readUInt32LE(p) === 0x04034b50) {
    const cs = buf.readUInt32LE(p + 18), nl = buf.readUInt16LE(p + 26), xl = buf.readUInt16LE(p + 28);
    o[buf.toString('utf8', p + 30, p + 30 + nl)] = inflateRawSync(buf.subarray(p + 30 + nl + xl, p + 30 + nl + xl + cs)).toString('utf8');
    p += 30 + nl + xl + cs;
  }
  return o;
}

test('split: one zip per Tax_Parcels row with the parcel rows of every source, checked receipts, deterministic', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'fulton-split-'));
  const tsv = (h, rows) => [h.join('\t'), ...rows.map((r) => r.join('\t'))].join('\r\n') + '\r\n';
  const camaZip = zipFiles([
    ['Tax_ParcelSupplement.txt', tsv(['ObjectID', 'FeatureID', 'ParcelID', 'Water', 'Sewer', 'TaxYear'], [['1', '', 'A  1', 'All public', '', '2025'], ['2', '', 'B 2', 'Well', '', '2025'], ['3', '', 'GONE', '', '', '2025']])],
    ['Tax_Sales.txt', tsv(['ObjectID', 'FeatureID', 'ParcelID', 'Book', 'Page', 'SaleDate', 'Price', 'OldOwner', 'SaleType', 'InstrType'], [['1', 'x', 'A  1', '01', '02', '2001-01-01 00:00:00.0000000', '5', '', '', '']])],
    ['Tax_StructureResidential.txt', tsv(['ObjectID', 'ParcelID', 'Card', 'AreaSF'], [['1', 'A  1', '1', '1500']])],
    ['Tax_StructureCommercial.txt', tsv(['ObjectID', 'ParcelID', 'Card'], [])],
    ['Tax_StructureApartment.txt', tsv(['ObjectID', 'ParcelID', 'Card', 'Units'], [])],
  ]);
  const sources = {
    cama: capture(root, 'cama', [['Tax_CAMAInfo.zip', camaZip]], { notes: 'files dated 2026-02-26: test' }),
    'gis-parcels': capture(root, 'gis-parcels', [['taxparcels.jsonl', Buffer.from(`${JSON.stringify({ OBJECTID: 20, ParcelID: 'B 2', Address: '2 TEST RD' })}\n${JSON.stringify({ OBJECTID: 10, ParcelID: 'A  1', Address: '1 TEST ST' })}\n`)]]),
    'gis-address-points': capture(root, 'gis-address-points', [['addrpoints.jsonl', Buffer.from(`${JSON.stringify({ OBJECTID: 1, ParcelID: 'A  1', Status: 'Active', _x: 5, _y: 5 })}\n${JSON.stringify({ OBJECTID: 2, ParcelID: null, _x: 5, _y: 5 })}\n`)]]),
    'gis-county-boundary': capture(root, 'gis-county-boundary', [['counties.json', Buffer.from(JSON.stringify({ features: [{ attributes: { GEOID: '13121', NAME: 'Fulton County' }, geometry: { rings: [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]] } }] }))]]),
    // tax layers: 2 rows a page here; the history row of 'GONE' (no Tax_Parcels row) gets no zip
    'gis-tax-2026': taxCapture(root, 'gis-tax-2026', TAX_2026_URL, 'OBJECTID', [t2026({ OBJECTID: 1, ParcelID: 'B 2' }), t2026({ OBJECTID: 2, ParcelID: 'A  1' })]),
    'gis-tax-history': taxCapture(root, 'gis-tax-history', TAX_HIST_URL, 'ID', [tHist({ ID: 1, ParcelID: 'A  1', TaxYear: 2001 }), tHist({ ID: 2, ParcelID: 'GONE' }), tHist({ ID: 3, ParcelID: 'A  1', TaxYear: 2002 })]),
  };
  const a = await split({ sources, out: path.join(root, 'a'), buckets: 4 });
  const b = await split({ sources, out: path.join(root, 'b'), buckets: 7 });
  assert.equal(a.stats.parcels_written, 2);
  assert.equal(a.stats.parcel_ids_only_in.cama, 1);
  for (const f of readdirSync(path.join(root, 'a')).filter((x) => x.endsWith('.zip'))) assert.deepEqual(readFileSync(path.join(root, 'a', f)), readFileSync(path.join(root, 'b', f)));
  const z = readZip(path.join(root, 'a', 'A__1.zip'));
  assert.equal(JSON.parse(z['parcel.json']).parcel_identifier, 'A  1');
  assert.deepEqual(Object.keys(JSON.parse(z['parcel.json'])), ['parcel_identifier']);
  assert.equal(JSON.parse(z['source_http_request.json']).multiValueQueryString.resultOffset[0], '0');
  const cama = JSON.parse(z['captures/cama.json']);
  assert.equal(cama.records.sales.length, 1);
  assert.equal(cama.records.residential[0].AreaSF, '1500');
  assert.equal(cama.source.file_date, '2026-02-26');
  assert.equal(JSON.parse(z['captures/gis-county-boundary.json']).point_in_county['1'], true);
  assert.deepEqual(JSON.parse(z['captures.json']).captures.map((c) => c.name), ['cama', 'gis-parcels', 'gis-address-points', 'gis-county-boundary', 'gis-tax-2026', 'gis-tax-history']);
  assert.equal(a.stats.parcel_ids_only_in['gis-tax-history'], 1);
  const hist = JSON.parse(z['captures/gis-tax-history.json']);
  assert.deepEqual(hist.records.map((r) => r.TaxYear), [2001, 2002]);
  // each row keeps the request of the page that returned it (rows 0 and 2: pages at offsets 0 and 2)
  assert.deepEqual(hist.requests, [page(TAX_HIST_URL, 'ID', 0), page(TAX_HIST_URL, 'ID', 2)].map((r) => ({ ...r, multiValueQueryString: { ...r.multiValueQueryString, resultRecordCount: ['2'] } })));
  const t26 = JSON.parse(z['captures/gis-tax-2026.json']);
  assert.equal(t26.records[0].TotAppr, 200000);
  assert.equal(t26.requests[0].multiValueQueryString.resultOffset[0], '0');
  const bz = readZip(path.join(root, 'a', 'B_2.zip'));
  assert.deepEqual(JSON.parse(bz['captures/gis-tax-history.json']).records, []);
  // the zip's input runs through the handler: tax records for both layers
  const files = {}; const rels = [];
  await handler({ input: { parcel: JSON.parse(z['parcel.json']), source_http_request: JSON.parse(z['source_http_request.json']), captures: JSON.parse(z['captures.json']) },
    readCapture: async (n) => z[`captures/${n}.json`], writeJson: async (n, o) => { files[n] = o; }, writeRelationship: async (r) => { rels.push(r); } });
  assert.deepEqual([files.tax_1.tax_year, files.tax_2.tax_year, files.tax_3.tax_year], [2001, 2002, 2026]);
  assert.equal(rels.filter((r) => r.type === 'property_has_tax').length, 3);
  // requests.jsonl must cover features.jsonl.gz line by line
  const bad = taxCapture(root, 'gis-tax-history-bad', TAX_HIST_URL, 'ID', [tHist({ ID: 1, ParcelID: 'A  1' })], { source: 'gis-tax-history', skipPage: true });
  await assert.rejects(split({ sources: { ...sources, 'gis-parcels': sources['gis-parcels'], 'gis-tax-history': bad }, out: path.join(root, 'd') }), /requests.jsonl covers|on no page/);
  // a file that does not match its receipt is refused
  writeFileSync(path.join(sources['gis-parcels'], 'taxparcels.jsonl'), 'changed\n');
  await assert.rejects(split({ sources, out: path.join(root, 'c') }), /sha256/);
});

// ---------------------------------------------------------------- mapped work (elephant-cli map, package --record-work)
// A map that records its calls and returns the value at the keys, as elephant-cli's does for a JSON capture.
function recorder(cs) {
  const calls = [];
  const map = (capture, keys, target) => { calls.push({ capture, keys, ...target }); return keys.reduce((n, k) => (n == null ? undefined : n[k]), cs[capture]); };
  return { calls, map };
}
const at = (calls, entity, field) => calls.filter((c) => c.entity === entity && c.field === field).map((c) => `${c.capture}:${c.keys.join('.')}`);

test('mapped work: map changes nothing written; every filled field read from a capture is recorded at its source', () => {
  const pid = '01 000100010011';
  const point = (id, o) => ({ OBJECTID: id, ParcelID: pid, Status: 'Active', PrefCity: 'Atlanta', City: 'Atlanta', Zip: '30301', _x: -84.4, _y: 33.7, ...o });
  const c = caps(pid, {
    res: [resCard({ ParcelID: pid, Card: '2', ObjectID: '9' }), resCard({ ParcelID: pid, Card: '1', ObjectID: '8', TotBed: '1', FixBath: '1', FixHalf: '0' })],
    com: [{ ParcelID: pid, Card: '3', YrBlt: '1990', AreaSF: '5000' }],
    apt: [{ ParcelID: pid, Card: '4', Units: '6' }, { ParcelID: pid, Card: '5', Units: '' }],
    supp: { ParcelID: pid, Water: 'All public', Sewer: 'Septic/Approved' },
    sales: [sale({ ObjectID: '1', Book: '01000', Page: '0001' }), sale({ ObjectID: '2', Book: '01000', Page: '0001', InstrType: 'Quit Claim Deed' }),
      sale({ ObjectID: '3', SaleDate: '2015-01-02 00:00:00.0000000', Price: '0', InstrType: '' })],
    points: [point(7), point(8, { Status: 'Retired', City: 'Other' }), point(9, { _x: -84.5 })],
  });
  const seed = seedOf(pid, '100 SAMPLE ST NW');
  const plain = buildCounty(c, seed, {});
  const { calls, map } = recorder(c);
  const mapped = buildCounty(c, seed, {}, map);
  assert.deepEqual(mapped.entities, plain.entities);
  assert.deepEqual(mapped.relationships, plain.relationships);
  const written = byName(mapped);
  for (const x of calls) {
    assert.ok(written[x.entity] && written[x.entity][x.field] != null, `${x.entity}.${x.field}`);
    assert.notEqual(x.keys.reduce((n, k) => n[k], c[x.capture]), undefined, `${x.capture} ${x.keys.join('.')}`);
  }
  // card 1 (sorted first) is the primary card, wherever it sits in the capture
  assert.deepEqual(at(calls, 'property', 'livable_floor_area'), ['cama:records.residential.1.AreaSF']);
  assert.deepEqual(at(calls, 'property', 'number_of_units'), ['cama:records.apartment.0.Units']);
  assert.deepEqual(at(calls, 'structure_1', 'number_of_buildings'), ['cama:records.residential.1.Card', 'cama:records.residential.0.Card', 'cama:records.commercial.0.Card']);
  assert.deepEqual(at(calls, 'utility_1', 'sewer_type'), ['cama:records.supplement.0.Water', 'cama:records.supplement.0.Sewer']);
  assert.deepEqual(at(calls, 'layout_1', 'space_type'), ['cama:records.residential.1.TotBed']);
  assert.deepEqual(at(calls, 'layout_1', 'building_number'), ['cama:records.residential.1.Card']);
  // one sale (same date and price) from two rows, and their two deeds
  assert.deepEqual(at(calls, 'sales_history_1', 'ownership_transfer_date'), ['cama:records.sales.0.SaleDate', 'cama:records.sales.1.SaleDate']);
  assert.deepEqual(at(calls, 'deed_2', 'deed_type'), ['cama:records.sales.1.InstrType']);
  // every active point that holds the agreed value; a retired point is not read; two points give no lat/long
  assert.deepEqual(at(calls, 'address_1', 'postal_code'), ['gis-address-points:records.0.Zip', 'gis-address-points:records.2.Zip']);
  assert.deepEqual(at(calls, 'location', 'latitude'), []);
  assert.deepEqual(at(calls, 'address_1', 'county_name'), ['gis-county-boundary:records.0.NAME']);
  // the Seed's values (parcel ID, the street split from its address text) and fixed values are not mapped
  assert.equal(calls.some((x) => ['parcel_identifier', 'street_name', 'street_number', 'state_code', 'is_finished', 'space_type_index'].includes(x.field)), false);
});

test('mapped work: tax values are recorded from their layer row; a null value is not', () => {
  const pid = '01 000100010017';
  const c = caps(pid, { tax2026: [[0, t2026({ ParcelID: pid })]], taxHist: [[0, tHist({ ParcelID: pid, ApprImpr: null })]] });
  const { calls, map } = recorder(c);
  buildCounty(c, seedOf(pid, '100 SAMPLE ST NW'), {}, map);
  assert.deepEqual(at(calls, 'tax_2', 'property_market_value_amount'), ['gis-tax-2026:records.0.TotAppr']);
  assert.deepEqual(at(calls, 'tax_2', 'property_assessed_value_amount'), ['gis-tax-2026:records.0.TotAssess']);
  assert.deepEqual(at(calls, 'tax_1', 'tax_year'), ['gis-tax-history:records.0.TaxYear']);
  assert.deepEqual(at(calls, 'tax_1', 'property_land_amount'), ['gis-tax-history:records.0.ApprLand']);
  assert.deepEqual(at(calls, 'tax_1', 'property_building_amount'), []);
  assert.ok(calls.every((x) => x.entity !== 'tax_1' || x.class === 'tax'));
});

test('mapped work: handler passes ctx.map', async () => {
  const pid = '01 000100010012';
  const seed = seedOf(pid, '800 SAMPLE DR');
  const c = { ...caps(pid, { res: [resCard({ ParcelID: pid })] }), 'gis-parcels': { parcel_identifier: pid, records: [], seed } };
  const { calls, map } = recorder(c);
  await handler({ input: { parcel: seed.parcel, source_http_request: seed.request, captures: { captures: Object.keys(c).map((name) => ({ name })) } },
    readCapture: async (n) => JSON.stringify(c[n]), writeJson: async () => {}, writeRelationship: async () => {}, map });
  assert.ok(calls.some((x) => x.entity === 'structure_1' && x.field === 'number_of_stories'));
});

test('mapped work: at most MAP_LIMIT source values a parcel; an entity that would go over is not recorded', () => {
  const pid = '01 000100010013';
  const rows = MAP_LIMIT / 2; // 5 source values per sale row (date, price; book, page, instrument): over the limit
  const sales = [...Array(rows).keys()].map((i) => sale({ ObjectID: String(i + 1), Book: String(1000 + i), Price: String(1000 + i) }));
  const c = caps(pid, { res: [resCard({ ParcelID: pid })], sales });
  const st = {};
  const { calls, map } = recorder(c);
  const out = buildCounty(c, seedOf(pid, '100 SAMPLE ST NW'), st, map);
  assert.deepEqual(out.entities, buildCounty(c, seedOf(pid, '100 SAMPLE ST NW'), {}).entities);
  assert.ok(calls.length <= MAP_LIMIT);
  assert.ok(calls.some((x) => x.entity === 'property' && x.field === 'livable_floor_area'));
  assert.ok(st.work_not_recorded_over_map_limit > 0);
});

test('mapped work: a deed record two instrument rows collapse into is recorded from both', () => {
  const pid = '01 000100010014';
  const c = caps(pid, { sales: [sale({ ObjectID: '1', InstrType: 'Affidavit' }), sale({ ObjectID: '2', InstrType: 'Plat' })] });
  const { calls, map } = recorder(c);
  const out = buildCounty(c, seedOf(pid, '100 SAMPLE ST NW'), {}, map);
  assert.equal(out.entities.filter((e) => e.name.startsWith('deed_')).length, 1);
  assert.deepEqual(at(calls, 'deed_1', 'book'), ['cama:records.sales.0.Book', 'cama:records.sales.1.Book']);
});

// ---------------------------------------------------------------- 2026 digest row: owners, mailing address, lot, plat lot/block
const roll = (o) => t2026({ Owner: 'SAMPLE JOHN Q ', OwnerAddr1: '12 EXAMPLE WAY NE', OwnerAddr2: 'TESTVILLE GA 30000-1234', LandAcres: 0.4727,
  LivUnits: 1, Subdiv: null, SubdivLot: null, SubdivBlck: null, ...o });

test('ownersOf: companies as written, people LAST FIRST [MIDDLE], a co-owner only with its surname written out', () => {
  const names = (raw) => ownersOf(raw).owners.map((o) => o.name || [o.prefix_name, o.first_name, o.middle_name, o.last_name, o.suffix_name].filter(Boolean).join(' '));
  assert.deepEqual(names('SAMPLE JOHN Q '), ['John Q Sample']);
  assert.deepEqual(names('SAMPLE JOHN Q JR & SAMPLE MARY B'), ['John Q Sample Jr.', 'Mary B Sample']);
  assert.deepEqual(names('SAMPLE JOHN SAMPLE MARY B'), ['John Sample', 'Mary B Sample']);
  assert.deepEqual(names('MC EXAMPLE ANN & MC EXAMPLE BOB'), ['Ann Mc Example', 'Bob Mc Example']);
  assert.deepEqual(names('SAMPLE JANE  ET AL '), ['Jane Sample']);
  assert.deepEqual(names('SAMPLE JANE MRS & MARY'), ['Mrs. Jane Sample', 'Mary Sample']);
  assert.deepEqual(names('EXAMPLE HOLDINGS LLC '), ['EXAMPLE HOLDINGS LLC']);
  assert.deepEqual(names('JANE SAMPLE REVOCABLE TRUST THE '), ['JANE SAMPLE REVOCABLE TRUST THE']);
  // a further owner given name first takes the first owner's surname; its own surname first, its own
  assert.deepEqual(names('SAMPLE JOHN Q & MARY B'), ['John Q Sample', 'Mary B Sample']);
  assert.deepEqual(names('SAMPLE JOHN & ROE RICHARD'), ['John Sample', 'Richard Roe']);
  assert.deepEqual(names('SAMPLE JOHN & MC ROE RICHARD A'), ['John Sample', 'Richard A Mc Roe']);
  assert.deepEqual(names('SAMPLE JOHN & MARY JR'), ['John Sample', 'Mary Sample Jr.']);
  // which word is the surname cannot be told: not written
  const unclear = ownersOf('SAMPLE JOHN & MARY ROE');
  assert.deepEqual(unclear.owners.length, 1);
  assert.deepEqual(unclear.skipped, ['co_owner_order_unclear']);
  assert.deepEqual(ownersOf('SAMPLE JOHN & ROE EXAMPLE').skipped, ['co_owner_order_unclear']);
  assert.deepEqual(ownersOf('SAMPLE JOHN & B').skipped, ['co_owner_order_unclear']);
  assert.equal(coOwnerForm(['MARY']), 'given_first');
  assert.equal(coOwnerForm(['ROE', 'RICHARD']), 'surname_first');
  assert.equal(coOwnerForm(['MARY', 'ROE']), null);
  // not a 1-3 given-name person: not written
  assert.deepEqual(ownersOf('SAMPLE').owners, []);
  assert.deepEqual(ownersOf('SAMPLE A B C D E').owners, []);
  assert.deepEqual(ownersOf(null).owners, []);
});

test('mailingAddress: street split by the shared rules, city/state/ZIP from the second line; foreign lines not written', () => {
  const st = {};
  const m = mailingAddress({ OwnerAddr1: '12 EXAMPLE WAY NE UNIT 4', OwnerAddr2: 'TESTVILLE GA 30000-1234' }, st);
  assert.deepEqual([m.fields.street_number, m.fields.street_name, m.fields.street_suffix_type, m.fields.street_post_directional_text, m.fields.unit_identifier],
    ['12', 'EXAMPLE', 'Way', 'NE', '4']);
  assert.deepEqual([m.fields.city_name, m.fields.state_code, m.fields.postal_code, m.fields.plus_four_postal_code, m.fields.country_code], ['TESTVILLE', 'GA', '30000', '1234', 'US']);
  const at = (k) => [['gis-tax-2026', ['records', 0, k]]];
  assert.deepEqual(m.from(at).postal_code, at('OwnerAddr2'));
  assert.deepEqual(m.from(at).street_name, at('OwnerAddr1'));
  const box = mailingAddress({ OwnerAddr1: 'PO BOX 12', OwnerAddr2: 'TESTVILLE GA 30000' }, st);
  assert.equal(box.fields.street_name, null);
  assert.equal(box.fields.postal_code, '30000');
  assert.equal(mailingAddress({ OwnerAddr1: '1 RUE EXEMPLE', OwnerAddr2: '75000 FRANCE' }, st), null);
  assert.equal(st.mailing_address_not_us_form, 1);
});

test('digest row: owners on the newest dated sale with their mailing address, lot from LandAcres, subdivision, plat lot and block, units', () => {
  const pid = '01 000100010020';
  const out = buildCounty(caps(pid, {
    res: [resCard({ ParcelID: pid })],
    sales: [sale({ ObjectID: '1', SaleDate: '2001-02-03 00:00:00.0000000', Price: '100' }), sale({ ObjectID: '2', SaleDate: '2015-06-07 00:00:00.0000000', Price: '200', Book: '02', Page: '03' })],
    tax2026: [[8000, roll({ ParcelID: pid, Owner: 'SAMPLE JOHN Q & SAMPLE MARY', Subdiv: 'EXAMPLE PARK', SubdivLot: '12', SubdivBlck: 'B' })]],
  }), seedOf(pid, '12 EXAMPLE WAY NE'));
  const e = byName(out);
  const r = relTypes(out);
  assert.equal(r.sales_history_has_person, 2);
  assert.ok(out.relationships.filter((x) => x.type === 'sales_history_has_person').every((x) => x.from === 'sales_history_2' && e.sales_history_2.ownership_transfer_date === '2015-06-07'));
  assert.deepEqual(e.person_1, { first_name: 'John', last_name: 'Sample', middle_name: 'Q', prefix_name: null, suffix_name: null, birth_date: null, us_citizenship_status: null, veteran_status: null });
  assert.equal(e.person_2.first_name, 'Mary');
  assert.equal(r.person_has_mailing_address, 2);
  assert.equal(e.mailing_address_1.postal_code, '30000');
  assert.deepEqual(e.lot, { lot_length_feet: null, lot_width_feet: null, landscaping_features: null, view: null, fencing_type: null, fence_height: null,
    fence_length: null, driveway_material: null, driveway_condition: null, lot_condition_issues: null, lot_size_acre: 0.4727, lot_area_sqft: 20591, lot_type: 'GreaterThanOneQuarterAcre' });
  assert.equal(r.property_has_lot, 1);
  assert.equal(e.property.subdivision, 'EXAMPLE PARK');
  assert.equal(e.property.number_of_units, 1);
  assert.equal(e.location.lot, '12');
  assert.equal(e.location.block, 'B');
  // the entities read from the digest row link its page request; property and location link it besides their own
  const reqs = (from) => out.relationships.filter((x) => x.from === from && x.type.endsWith('_has_source_http_request')).map((x) => e[x.to]);
  const rollPage = page(TAX_2026_URL, 'OBJECTID', 8000);
  for (const n of ['person_1', 'person_2', 'mailing_address_1', 'lot']) assert.deepEqual(reqs(n), [rollPage]);
  assert.deepEqual(reqs('property').map((q) => q.url), [CAMA_URL, TAX_2026_URL]);
  assert.deepEqual(reqs('location').map((q) => q.url), [seedRequest(0).url, TAX_2026_URL]);
  assert.ok(out.entities.every((x) => !('more_source_http_requests' in x.obj)));
});

test('digest row: a company owner with no dated sale gets one undated sale; no acreage, no lot; apartment units stay the CAMA sum', () => {
  const pid = '01 000100010021';
  const out = buildCounty(caps(pid, {
    apt: [{ ObjectID: '1', ParcelID: pid, Card: '1', Units: '24' }],
    sales: [sale({ SaleDate: 'not a date' })],
    tax2026: [[0, roll({ ParcelID: pid, Owner: 'EXAMPLE APARTMENTS LLC ', LandAcres: 0, LivUnits: 30 })]],
  }), seedOf(pid, '5 EXAMPLE CT'));
  const e = byName(out);
  const holder = out.relationships.find((x) => x.type === 'sales_history_has_company').from;
  assert.deepEqual(e[holder], { ownership_transfer_date: null });
  assert.equal(relTypes(out).property_has_sales_history, 2);
  assert.deepEqual(e.company_1, { name: 'EXAMPLE APARTMENTS LLC', sunbiz_document_number: null });
  assert.equal(e.lot, undefined);
  assert.equal(e.property.number_of_units, 24);
  assert.equal(out.stats.owner_sale_undated_written, 1);
  // no digest row: no owner, no lot, nothing else changes
  const none = buildCounty(caps(pid, { apt: [{ ObjectID: '1', ParcelID: pid, Card: '1', Units: '24' }] }), seedOf(pid, '5 EXAMPLE CT'));
  assert.equal(relTypes(none).sales_history_has_company, undefined);
  assert.equal(relTypes(none).property_has_lot, undefined);
});

test('geometry: outer rings of the Tax_Parcels polygon on the parcel, holes and short rings not written', () => {
  const outer = [[-84.4, 33.7], [-84.4, 33.71], [-84.39, 33.71], [-84.39, 33.7], [-84.4, 33.7]]; // clockwise
  const hole = [[-84.398, 33.702], [-84.392, 33.702], [-84.392, 33.708], [-84.398, 33.702]]; // counter-clockwise
  assert.deepEqual(outerRings({ rings: [outer, hole, [[0, 0], [1, 1], [0, 0]]] }).map((x) => x.ring), [0]);
  assert.deepEqual(outerRings({ rings: [outer] })[0].polygon[1], { latitude: 33.71, longitude: -84.4 });
  const pid = '01 000100010022';
  const seed = seedOf(pid, '9 EXAMPLE RD', 4000);
  const c = caps(pid);
  c['gis-parcel-geometry'] = { parcel_identifier: pid, records: [{ OBJECTID: 4001, ParcelID: pid, geometry: { rings: [outer, hole] } }], requests: [seed.request] };
  const out = buildCounty(c, seed);
  const e = byName(out);
  assert.equal(relTypes(out).parcel_has_geometry, 1);
  assert.equal(e.geometry_1.polygon.length, 5);
  // the geometry's page is the Seed's own request: one request record for both
  const to = (from) => out.relationships.find((x) => x.from === from && x.type.endsWith('_has_source_http_request')).to;
  assert.equal(to('geometry_1'), to('parcel'));
  const rec = recorder(c); buildCounty(c, seed, {}, rec.map);
  assert.deepEqual(at(rec.calls, 'geometry_1', 'polygon'), ['gis-parcel-geometry:records.0.geometry.rings.0']);
  assert.throws(() => buildCounty({ ...c, 'gis-parcel-geometry': { ...c['gis-parcel-geometry'], requests: [] } }, seed), /has no request/);
});

test('split: the optional geometry read is split like the tax layers and listed only when given', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'fulton-split-geo-'));
  const tsv = (h, rows) => [h.join('\t'), ...rows.map((r) => r.join('\t'))].join('\r\n') + '\r\n';
  const camaZip = zipFiles(['Tax_ParcelSupplement.txt', 'Tax_Sales.txt', 'Tax_StructureResidential.txt', 'Tax_StructureCommercial.txt', 'Tax_StructureApartment.txt']
    .map((n) => [n, tsv(['ObjectID', 'ParcelID'], [])]));
  const GEO_URL = 'https://gismaps.fultoncountyga.gov/arcgispub/rest/services/OpenData/Tax_Parcels/MapServer/0/query';
  const ring = [[-84.4, 33.7], [-84.4, 33.71], [-84.39, 33.71], [-84.4, 33.7]];
  const sources = {
    cama: capture(root, 'cama', [['Tax_CAMAInfo.zip', camaZip]]),
    'gis-parcels': capture(root, 'gis-parcels', [['taxparcels.jsonl', Buffer.from(`${JSON.stringify({ OBJECTID: 1, ParcelID: 'A 1', Address: '1 TEST ST' })}\n`)]]),
    'gis-address-points': capture(root, 'gis-address-points', [['addrpoints.jsonl', Buffer.from('')]]),
    'gis-county-boundary': capture(root, 'gis-county-boundary', [['counties.json', Buffer.from(JSON.stringify({ features: [{ attributes: { GEOID: '13121', NAME: 'Fulton County' }, geometry: { rings: [[[0, 0], [1, 0], [0, 1], [0, 0]]] } }] }))]]),
    'gis-tax-2026': taxCapture(root, 'gis-tax-2026', TAX_2026_URL, 'OBJECTID', []),
    'gis-tax-history': taxCapture(root, 'gis-tax-history', TAX_HIST_URL, 'ID', []),
  };
  const plain = await split({ sources, out: path.join(root, 'p') });
  assert.equal(plain.sources['gis-parcel-geometry'], undefined);
  assert.ok(!('captures/gis-parcel-geometry.json' in readZip(path.join(root, 'p', 'A_1.zip'))));
  const geo = taxCapture(root, 'gis-parcel-geometry', GEO_URL, 'OBJECTID', [{ OBJECTID: 1, ParcelID: 'A 1', geometry: { rings: [ring] } }]);
  await split({ sources: { ...sources, 'gis-parcel-geometry': geo }, out: path.join(root, 'g') });
  const z = readZip(path.join(root, 'g', 'A_1.zip'));
  assert.deepEqual(JSON.parse(z['captures.json']).captures.map((c) => c.name).at(-1), 'gis-parcel-geometry');
  const g = JSON.parse(z['captures/gis-parcel-geometry.json']);
  assert.deepEqual(g.records[0].geometry.rings[0], ring);
  assert.equal(g.requests[0].url, GEO_URL);
  await assert.rejects(split({ sources: { ...sources, 'gis-nothing': geo }, out: path.join(root, 'x') }), /unknown source/);
});
