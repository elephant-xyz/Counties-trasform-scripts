// node --test duval/bulk/test/*.test.mjs
// Synthetic fixtures only (see fixtures.mjs): made-up names, streets and numbers laid out like the raw DCPAO files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGroup, handler, seedFiles, requestOf, rollKey, salesKey, saleField, saleRecords, usDate, siteParts, siteLine,
  SALES_FILE_DATE, ROLL, SALES,
} from '../handler.js';
import {
  URLS, r00001, r00002, r00003, r00004, r00005, r00006, r00007, r00008, r00012, r00015, r00017, s00001, s00003, s00004,
} from './fixtures.mjs';

const byName = (r) => Object.fromEntries(r.entities.map((e) => [e.name, e.obj]));
const rel = (r, type) => r.relationships.filter((x) => x.type === type);
const propOf = (re) => ({ key: re, seed_from: 'raw', seed: { parcel_identifier: re, request: requestOf(URLS.roll_2026) } });
// lexicon #225: an entity's request is the source_http_request_<n> its <class>_has_source_http_request link points to
const reqOf = (r, name) => { const l = r.relationships.find((x) => x.from === name && x.type.endsWith('_has_source_http_request')); return l && byName(r)[l.to]; };
// relationship counts by type, not counting the source_http_request links
const types = (r) => r.relationships.filter((x) => !x.type.endsWith('_has_source_http_request')).reduce((m, x) => ((m[x.type] = (m[x.type] || 0) + 1), m), {});
const run = (re, roll_2026, roll_2025 = [], sales = []) => {
  const stats = {};
  const r = buildGroup(propOf(re), { parcel_identifier: re, roll_2026, roll_2025 }, sales == null ? null : { parcel_identifier: re, sales }, URLS, stats);
  const e = Object.fromEntries(Object.entries(byName(r)).filter(([n]) => !/^source_http_request_\d+$/.test(n)));
  return { r, e, t: types(r), stats };
};

// ---------------------------------------------------------------- layouts
test('layouts: rollKey, salesKey, saleField', () => {
  const line = r00001('9990000010R', { use: '0100' });
  assert.equal(rollKey(line), '9990000010R');
  assert.equal(rollKey('00001'), null);
  assert.equal(rollKey('00001||x'), null);
  const s = s00003('9990000010R', { seq: '3', grantor: 'SAMPLE BUYER', book: '15000', page: '00100', instrument: 'QC', date: '03/15/2010', recorded: '03/20/2010', price: '180000' });
  assert.equal(salesKey(s), '9990000010R');
  assert.equal(salesKey(s00001('9990000010R', 'SAMPLE OWNER')), '9990000010R');
  assert.equal(salesKey('00003            '), null);
  assert.equal(s.indexOf('180000'), 145);
  assert.equal(saleField(s, 'seq').trim(), '3');
  assert.equal(saleField(s, 'grantor').trim(), 'SAMPLE BUYER');
  assert.equal(saleField(s, 'book').trim(), '15000');
  assert.equal(saleField(s, 'page').trim(), '00100');
  assert.equal(saleField(s, 'qualCode'), '11');
  assert.equal(saleField(s, 'vacant'), 'I');
  assert.equal(saleField(s, 'instrument'), 'QC');
  assert.equal(saleField(s, 'reason'), 'SA');
  assert.equal(saleField(s, 'date').trim(), '03/15/2010');
  assert.equal(saleField(s, 'recorded').trim(), '03/20/2010');
  assert.equal(saleField(s, 'price').trim(), '180000');
});

test('usDate: valid, invalid, before 1900, after the sales file date', () => {
  assert.equal(usDate('3/5/2020'), '2020-03-05');
  assert.equal(usDate('03/05/2020'), '2020-03-05');
  assert.equal(usDate(' 03/05/2020   '), '2020-03-05');
  assert.equal(usDate('02/30/2020'), null);
  assert.equal(usDate('13/01/2020'), null);
  assert.equal(usDate('2020-03-05'), null);
  assert.equal(usDate(''), null);
  assert.equal(usDate(null), null);
  assert.equal(usDate('01/01/1899'), null); // the file's "no date" filler
  assert.equal(usDate('11/02/2026', SALES_FILE_DATE), '2026-11-02');
  assert.equal(usDate('11/03/2026', SALES_FILE_DATE), null);
  assert.equal(usDate('11/03/2026'), '2026-11-03');
});

test('saleRecords joins a grantor wrapped onto a second line', () => {
  const full = s00003('9990000010R', { grantor: 'SAMPLE BUYER ONE AND SAMPLE BUYER TWO', book: '15000', page: '00100', date: '03/15/2010', price: '180000' });
  const cut = 22 + 'SAMPLE BUYER ONE AND'.length;
  const other = s00003('9990000010R', { seq: '2', book: '16000', page: '00200', date: '01/01/2012', price: '1' });
  const recs = saleRecords([s00001('9990000010R', 'SAMPLE OWNER'), full.slice(0, cut), full.slice(cut), other]);
  assert.equal(recs.length, 3);
  assert.equal(recs[1], full);
  assert.equal(saleField(recs[1], 'grantor').trim(), 'SAMPLE BUYER ONE AND SAMPLE BUYER TWO');
  assert.equal(saleField(recs[1], 'price').trim(), '180000');
  assert.equal(recs[2], other);
  assert.deepEqual(saleRecords(null), []);
});

// ---------------------------------------------------------------- Seed
test('seedFiles: raw Seed from the 2026 roll (address line, TRS, zip5, request form)', () => {
  const re = '9990000010R';
  const request = requestOf(URLS.roll_2026);
  assert.deepEqual(request, {
    method: 'GET',
    url: 'https://files.example.test/getContentAsset/aaaa/bbbb/DCPAO-REAL-ESTATE-PIPE-DELIMITED-TEXT-CERTIFIED-AS-OF-10-13-26.zip',
    multiValueQueryString: { language: ['en'] },
  });
  // the first 00004 is the parcel's own address; a later one (another building) is not the Seed's
  const roll = [
    r00001(re, { section: '01', township: '2S', range: '23E' }),
    r00004(re, { number: '1234', dir: 'N', name: 'TESTWOOD', type: 'DR', city: 'JACKSONVILLE', zip: '32210-5678', bldg: '1' }),
    r00004(re, { number: '9000', name: 'SECOND', type: 'AVE', bldg: '2', zip: '32211-    ' }),
  ];
  const s = seedFiles({ parcel_identifier: re, request, roll_2026: roll });
  // lexicon #225: the Seed's request is not a field of parcel/address
  assert.deepEqual(s.parcel, { parcel_identifier: re });
  assert.deepEqual(s.request, request);
  assert.deepEqual(s.address, {
    unnormalized_address: '1234 N TESTWOOD DR, JACKSONVILLE, FL 32210',
    county_name: 'Duval', state_code: 'FL', country_code: 'US', city_name: 'JACKSONVILLE', postal_code: '32210',
    township: '02S', range: '23E', section: '1',
  });
  // no site address, section 00, odd township: those keys are left out
  const s2 = seedFiles({ parcel_identifier: re, request, roll_2026: [r00001(re, { section: '00', township: 'XX', range: '' })] });
  assert.equal(s2.address.unnormalized_address, null);
  for (const k of ['township', 'range', 'section', 'city_name', 'postal_code']) assert.ok(!(k in s2.address), k);
  assert.equal(siteLine(siteParts([r00004(re, { number: '5', name: 'SAMPLE', type: 'CT', unit: '204', zip: '00000-    ' })])), '5 SAMPLE CT 204, JACKSONVILLE, FL');
});

// ---------------------------------------------------------------- residential
const RES = '9990000010R';
function residential() {
  const roll_2026 = [
    r00001(RES, { mail1: '100 SAMPLE MAIL RD', mail2: 'SUITE 5', mailCity: 'Jacksonville', mailState: 'fl', mailZip: '32210-1234', use: '0100', subdivision: 'SAMPLE ACRES UNIT 2', assessed: '200000', building: '150000', market: '250000', schoolTaxable: '225000', taxable: '175000', landSqft: '12345', acres: '0.2834' }),
    r00002(RES, 2, 'BLK 3 SAMPLE ACRES UNIT 2'),
    r00002(RES, 1, 'LOT 7'),
    r00003(RES, 1, 'SAMPLETON ALEX QUINN'),
    r00003(RES, 2, 'SAMPLETON JORDAN LEE JR'),
    r00004(RES, { number: '1234', name: 'TESTWOOD', type: 'DR', city: 'JACKSONVILLE', zip: '32210-    ', bldg: '1' }),
    r00005(RES, { bldg: '1', yearBuilt: '1990', effYear: '1995', value: '150000', heated: '1800' }),
    r00006(RES, 1, 'EW', 6, 'Vertical Sheet'),
    r00007(RES, 1, 'BR', 'Bedrooms', 3),
    r00007(RES, 1, 'RM', 'Rooms / Units', 1),
    r00008(RES, 1, 'BAS', 'Base Area', 1800, 1800, 1800),
    r00012(RES, { useCode: '0100', zoning: 'RLD-60', value: '40000' }),
    r00012(RES, { useCode: '9602', zoning: 'RLD-60', value: '10000' }),
    r00015(RES, 1, 'SAMPLETON ALEX QUINN', 'HX', 'Homestead', 25000),
    r00017(RES, 2, 'SAMPLETON ALEX QUINN', '19000', '00200', '11', 'I', 'QC', 'Quit Claim', 'OI', 'Other Items', '06/01/2020', '06/05/2020', '100'),
  ];
  const roll_2025 = [
    r00001(RES, { use: '0100', assessed: '190000', building: '140000', market: '240000', schoolTaxable: '215000', taxable: '165000', landSqft: '12345' }),
    r00012(RES, { value: '45000' }),
  ];
  const sales = [
    s00001(RES, 'SAMPLETON ALEX QUINN'),
    s00003(RES, { seq: '1', grantor: 'FIRSTBUYER CASEY', book: '15000', page: '00100', instrument: 'WD', date: '03/15/2010', recorded: '03/20/2010', price: '180000' }),
    s00003(RES, { seq: '2', grantor: 'SAMPLETON ALEX QUINN', book: '19000', page: '00200', instrument: 'QC', date: '06/01/2020', recorded: '06/05/2020', price: '100' }),
    s00003(RES, { seq: '3', book: '00042', page: '00007', instrument: 'PB', date: '01/01/1960', price: '' }),
    s00003(RES, { seq: '4', grantor: 'FIRSTBUYER CASEY', book: '15000', page: '00100', instrument: 'WD', date: '03/15/2010', recorded: '03/20/2010', price: '180000' }),
    s00004(RES, '1234', 'TESTWOOD', 'DR'),
  ];
  return { roll_2026, roll_2025, sales };
}

test('residential single-family parcel: property, lot, tax, sales, deeds, owners, mailing, address_1', () => {
  const { roll_2026, roll_2025, sales } = residential();
  const { r, e, t, stats } = run(RES, roll_2026, roll_2025, sales);
  // the Seed's entities are never rewritten
  assert.ok(!('parcel' in e) && !('address' in e));
  assert.deepEqual(rel(r, 'property_has_parcel')[0], { type: 'property_has_parcel', name: 'relationship_property_has_parcel_1', from: 'property', to: 'parcel' });

  const p = e.property;
  assert.equal(p.parcel_identifier, RES);
  assert.deepEqual(reqOf(r, 'property'), requestOf(URLS.roll_2026));
  // no entity carries its request; every entity (and the Seed's parcel and address) is linked to one, once per request
  assert.ok(r.entities.every((x) => !('source_http_request' in x.obj) && !('request_identifier' in x.obj)));
  for (const n of Object.keys(e)) assert.ok(reqOf(r, n), `${n} not linked to its request`);
  // lexicon #238: only the Seed's parcel is linked; its address has no class in the County group
  assert.deepEqual(reqOf(r, 'parcel'), requestOf(URLS.roll_2026));
  assert.ok(!r.relationships.some((x) => x.from === 'address' || x.to === 'address'));
  assert.equal(rel(r, 'normalized_address_has_source_http_request').length, 2); // address_1, mailing_address_1
  assert.equal(rel(r, 'location_has_source_http_request').length, 1);
  const reqs = r.entities.filter((x) => /^source_http_request_/.test(x.name)).map((x) => JSON.stringify(x.obj));
  assert.equal(new Set(reqs).size, reqs.length);
  assert.equal(p.property_type, 'SingleFamily');
  assert.equal(p.property_usage_type, 'Residential');
  assert.equal(p.build_status, 'Improved');
  assert.equal(p.property_structure_built_year, 1990);
  assert.equal(p.property_effective_built_year, 1995);
  assert.equal(p.livable_floor_area, '1800');
  assert.equal(p.number_of_units, 1);
  assert.equal(p.subdivision, 'SAMPLE ACRES UNIT 2');
  assert.equal(p.zoning, 'RLD-60');
  assert.equal(p.property_legal_description_text, 'LOT 7 BLK 3 SAMPLE ACRES UNIT 2');
  assert.ok(!('ownership_estate_type' in p));

  // lot from 00001 land sqft; acres rounded to 4 places
  assert.equal(e.lot.lot_area_sqft, 12345);
  assert.equal(e.lot.lot_size_acre, 0.2834);
  assert.equal(e.lot.lot_type, 'GreaterThanOneQuarterAcre');
  assert.equal(t.property_has_lot, 1);

  // tax: 2025 then 2026, land = sum of the year's 00012 values
  assert.equal(t.property_has_tax, 2);
  assert.equal(e.tax_1.tax_year, 2025);
  assert.deepEqual(reqOf(r, 'tax_1'), requestOf(URLS.roll_2025));
  assert.equal(e.tax_1.property_land_amount, 45000);
  assert.equal(e.tax_1.property_assessed_value_amount, 190000);
  assert.equal(e.tax_2.tax_year, 2026);
  assert.deepEqual(reqOf(r, 'tax_2'), requestOf(URLS.roll_2026));
  assert.equal(e.tax_2.property_land_amount, 50000);
  assert.equal(e.tax_2.property_assessed_value_amount, 200000);
  assert.equal(e.tax_2.property_building_amount, 150000);
  assert.equal(e.tax_2.property_market_value_amount, 250000);
  assert.equal(e.tax_2.school_taxable_value_amount, 225000);
  assert.equal(e.tax_2.property_taxable_value_amount, 175000);
  assert.equal(e.tax_2.county_taxable_value_amount, 175000);
  assert.equal(e.tax_2.monthly_tax_amount, null);

  // sales: WD 2010 and QC 2020; the PB plat recording and the repeated 2010 line are skipped
  assert.equal(t.property_has_sales_history, 2);
  assert.equal(stats.sale_skip_plat_book, 1);
  assert.equal(stats.sale_skip_duplicate, 1);
  assert.equal(e.sales_history_1.ownership_transfer_date, '2010-03-15');
  assert.equal(e.sales_history_1.purchase_price_amount, 180000);
  assert.deepEqual(reqOf(r, 'sales_history_1'), requestOf(URLS.sales));
  assert.equal(e.sales_history_2.ownership_transfer_date, '2020-06-01');
  assert.equal(e.sales_history_2.purchase_price_amount, 100);
  assert.equal(t.sales_history_has_deed, 2);
  assert.equal(e.deed_1.book, '15000');
  assert.equal(e.deed_1.page, '100');
  assert.equal(e.deed_1.deed_type, 'Warranty Deed');
  assert.equal(e.deed_2.book, '19000');
  assert.equal(e.deed_2.page, '200');
  assert.equal(e.deed_2.deed_type, 'Quitclaim Deed');

  // owners (00003 lines) on the newest dated transfer, each with the mailing address
  assert.equal(t.sales_history_has_person, 2);
  for (const x of rel(r, 'sales_history_has_person')) assert.equal(x.from, 'sales_history_2');
  assert.deepEqual([e.person_1.last_name, e.person_1.first_name, e.person_1.middle_name, e.person_1.suffix_name], ['Sampleton', 'Alex', 'Quinn', null]);
  assert.deepEqual([e.person_2.last_name, e.person_2.first_name, e.person_2.middle_name, e.person_2.suffix_name], ['Sampleton', 'Jordan', 'Lee', 'Jr.']);
  assert.equal(stats.owner_person, 2);
  assert.equal(t.person_has_mailing_address, 2);
  // lexicon #238: a normalized_address, the street lines split by the shared rules
  const m = e.mailing_address_1;
  assert.ok(!('unnormalized_address' in m));
  assert.deepEqual([m.street_number, m.street_name, m.street_suffix_type, m.unit_identifier, m.city_name, m.state_code, m.postal_code, m.country_code],
    ['100', 'SAMPLE MAIL', 'Rd', '5', 'JACKSONVILLE', 'FL', '32210', null]);

  // address_1 from 00004, agreeing with the source parts
  assert.equal(t.property_has_address, 1);
  assert.equal(stats.address_repaired, 1);
  const a = e.address_1;
  assert.equal(a.street_number, '1234');
  assert.equal(a.street_name, 'TESTWOOD');
  assert.equal(a.street_suffix_type, 'Dr');
  assert.equal(a.unit_identifier, null);
  assert.equal(a.city_name, 'JACKSONVILLE');
  assert.equal(a.state_code, 'FL');
  assert.equal(a.postal_code, '32210');
  assert.equal(a.county_name, 'Duval');
  assert.deepEqual(reqOf(r, 'address_1'), requestOf(URLS.roll_2026));
  // lexicon #238: section / township / range are on the location (from 00001, as the Seed writes them)
  for (const k of ['township', 'range', 'section', 'block', 'lot']) assert.ok(!(k in a), k);
  assert.deepEqual(e.location, { township: '02S', range: '23E', section: '1', block: null });
  assert.deepEqual(rel(r, 'property_has_location').map((x) => [x.from, x.to]), [['property', 'location']]);

  // structure (loose: the structure mapping is still changing)
  assert.equal(t.layout_has_structure, 1); // one structure per building, linked from its Building layout
  assert.equal(e.structure_1.number_of_buildings, 1);

  // every relationship names entities that exist (or the Seed's)
  const names = new Set([...r.entities.map((x) => x.name), 'parcel']);
  for (const x of r.relationships) assert.ok(names.has(x.from) && names.has(x.to), JSON.stringify(x));
});

// ---------------------------------------------------------------- condo
const CONDO = '9990000020R';
const condoRoll = (unit) => [
  r00001(CONDO, { use: '0414', mail1: '9 SAMPLE MAIL CT', mailCity: 'JACKSONVILLE', mailState: 'FL', mailZip: '32211', assessed: '90000', building: '90000', market: '95000', schoolTaxable: '90000', taxable: '90000', landSqft: '0' }),
  r00003(CONDO, 1, 'TESTER MORGAN'),
  r00004(CONDO, { number: '500', name: 'SAMPLE HARBOR', type: 'BLVD', unit, city: 'JACKSONVILLE', zip: '32211-    ', bldg: '1' }),
  r00005(CONDO, { bldg: '1', typeCode: '0401', typeDesc: 'CONDO', yearBuilt: '2005', effYear: '2005', heated: '900' }),
];

test('condo unit: Condominium + estate; address_1 carries the unit', () => {
  const { e, t, stats } = run(CONDO, condoRoll('204'));
  assert.equal(e.property.property_type, 'Condominium');
  assert.equal(e.property.ownership_estate_type, 'Condominium');
  assert.equal(e.property.property_usage_type, 'Residential');
  assert.equal(t.property_has_address, 1);
  assert.equal(e.address_1.street_number, '500');
  assert.equal(e.address_1.unit_identifier, '204');
  assert.equal(stats.address_repaired, 1);
  // no land sqft -> no lot; a 2026 roll without 00012 -> no property_land_amount; not on the 2025 roll -> one tax row
  assert.equal(t.property_has_lot, undefined);
  assert.equal(t.property_has_tax, 1);
  assert.equal(e.tax_1.tax_year, 2026);
  assert.ok(!('property_land_amount' in e.tax_1));
  assert.equal(stats.tax_2025_parcel_not_in_roll, 1);
});

test('condo without a unit in 00004: no address_1, UNIT_REQUIRED_NOT_FOUND', () => {
  const { e, t, stats } = run(CONDO, condoRoll(''));
  assert.equal(e.property.property_type, 'Condominium');
  assert.equal(t.property_has_address, undefined);
  assert.ok(!('address_1' in e));
  assert.equal(stats.address_repair_reason_UNIT_REQUIRED_NOT_FOUND, 1);
});

// ---------------------------------------------------------------- vacant
test('vacant land with house number 0: LandParcel, no structure, address_1 with street_number null, Seed still written', () => {
  const re = '9990000030R';
  const roll = [
    r00001(re, { use: '0000', landSqft: '87120', acres: '2.0000', assessed: '30000', building: '0', market: '30000', schoolTaxable: '30000', taxable: '30000' }),
    r00004(re, { number: '0', name: 'TESTWOOD', type: 'RD', city: 'JACKSONVILLE', zip: '32210-    ', bldg: '1' }),
    r00012(re, { useCode: '0000', value: '30000' }),
  ];
  const { e, t, stats } = run(re, roll, [], null);
  assert.equal(e.property.property_type, 'LandParcel');
  assert.equal(e.property.build_status, 'VacantLand');
  assert.equal(e.property.property_usage_type, 'Residential');
  assert.ok(!('property_structure_built_year' in e.property));
  assert.ok(!('livable_floor_area' in e.property));
  assert.equal(t.property_has_structure, undefined);
  assert.equal(t.layout_has_structure, undefined);
  assert.equal(t.property_has_address, 1);
  assert.equal(e.address_1.street_number, null);
  assert.equal(e.address_1.street_name, 'TESTWOOD');
  assert.equal(stats.address_repaired_land_street_only, 1);
  assert.equal(e.lot.lot_size_acre, 2);
  assert.equal(e.lot.lot_type, 'GreaterThanOneQuarterAcre');
  // no sales and no owners: no transfer at all
  assert.equal(t.property_has_sales_history, undefined);
  assert.equal(stats.transfers_0, 1);
  // the Seed keeps the roll's own line
  const s = seedFiles({ parcel_identifier: re, request: requestOf(URLS.roll_2026), roll_2026: roll });
  assert.equal(s.address.unnormalized_address, '0 TESTWOOD RD, JACKSONVILLE, FL 32210');
});

// ---------------------------------------------------------------- commercial
test('commercial: company + person owners, unmapped deed code, future and blank dates', () => {
  const re = '9990000040R';
  const roll = [
    r00001(re, { use: '1700', mail1: 'PO BOX 123', mailCity: 'SAMPLEVILLE', mailState: 'GA', mailZip: '30000-0000', assessed: '900000', building: '700000', market: '900000', schoolTaxable: '900000', taxable: '900000', landSqft: '43560' }),
    r00003(re, 1, 'EXAMPLE HOLDINGS LLC'),
    r00003(re, 2, 'TESTER MORGAN'),
    r00003(re, 3, 'X'),
    r00004(re, { number: '300', name: 'SAMPLE COMMERCE', type: 'PKWY', city: 'JACKSONVILLE', zip: '32256-    ', bldg: '1' }),
    r00005(re, { bldg: '1', typeCode: '1701', typeDesc: 'OFFICE LOW RISE', yearBuilt: '2001', effYear: '2010', heated: '12000' }),
  ];
  const sales = [
    s00003(re, { seq: '1', book: '12000', page: '00010', instrument: 'CT', date: '05/05/2005', price: '1500000' }),
    s00003(re, { seq: '2', book: '20000', page: '00020', instrument: 'WD', date: '12/01/2026', price: '0' }),
    s00003(re, { seq: '3', book: '', page: '', instrument: '  ', date: '01/01/1899', price: '0' }),
  ];
  const { r, e, t, stats } = run(re, roll, [], sales);
  assert.equal(e.property.property_usage_type, 'OfficeBuilding');
  assert.equal(e.property.property_type, 'LandParcel');
  assert.equal(e.property.build_status, 'Improved');
  assert.equal(e.lot.lot_size_acre, 1);
  // CT: deed without deed_type; future date: undated; blank line: skipped
  assert.equal(t.property_has_sales_history, 2);
  assert.equal(stats.sale_skip_empty, 1);
  assert.equal(e.sales_history_1.ownership_transfer_date, '2005-05-05');
  assert.equal(e.sales_history_1.purchase_price_amount, 1500000);
  assert.ok(!('deed_type' in e.deed_1));
  assert.equal(stats.deed_type_unmapped_CT, 1);
  assert.equal(e.sales_history_2.ownership_transfer_date, null);
  assert.ok(!('purchase_price_amount' in e.sales_history_2));
  assert.equal(e.deed_2.book, '20000');
  // owners on the 2005 transfer (the only dated one)
  assert.equal(e.company_1.name, 'EXAMPLE HOLDINGS LLC');
  assert.equal(e.person_1.last_name, 'Tester');
  assert.equal(stats.owner_unparsed, 1);
  assert.equal(rel(r, 'sales_history_has_company')[0].from, 'sales_history_1');
  assert.equal(rel(r, 'sales_history_has_person')[0].from, 'sales_history_1');
  assert.equal(t.company_has_mailing_address, 1);
  assert.equal(t.person_has_mailing_address, 1);
  // a PO box is no street: street parts null, city / state / ZIP kept
  const m = e.mailing_address_1;
  assert.deepEqual([m.street_number, m.street_name, m.city_name, m.state_code, m.postal_code], [null, null, 'SAMPLEVILLE', 'GA', '30000']);
  assert.equal(stats.mailing_address_street_not_split, 1);
  assert.equal(e.address_1.street_name, 'SAMPLE COMMERCE');
});

test('no sales at all but an owner: one undated transfer carrying the owner', () => {
  const re = '9990000050R';
  const roll = [r00001(re, { use: '0100', mail1: '1 SAMPLE MAIL ST', mailCity: 'JACKSONVILLE', mailState: 'FL', mailZip: '32210' }), r00003(re, 1, 'TESTER MORGAN')];
  const { r, e, t, stats } = run(re, roll, [], []);
  assert.equal(t.property_has_sales_history, 1);
  assert.deepEqual(Object.keys(e.sales_history_1).sort(), ['ownership_transfer_date']);
  assert.deepEqual(reqOf(r, 'sales_history_1'), requestOf(URLS.sales));
  assert.equal(e.sales_history_1.ownership_transfer_date, null);
  assert.equal(t.sales_history_has_deed, undefined);
  assert.equal(stats.owner_on_undated_transfer, 1);
  assert.equal(rel(r, 'sales_history_has_person')[0].from, 'sales_history_1');
  // no building, not vacant: no build_status
  assert.ok(!('build_status' in e.property));
});

test('multi-building parcel: buildings counted, heated area and units summed, first building years', () => {
  const re = '9990000060R';
  const roll = [
    r00001(re, { use: '0800' }),
    r00005(re, { bldg: '2', yearBuilt: '2001', effYear: '2002', heated: '1000' }),
    r00005(re, { bldg: '1', yearBuilt: '1980', effYear: '1985', heated: '1500' }),
    r00007(re, 1, 'RM', 'Rooms / Units', 2),
    r00007(re, 2, 'RM', 'Rooms / Units', 3),
    r00007(re, 2, 'BR', 'Bedrooms', 4),
  ];
  const { e } = run(re, roll);
  assert.equal(e.property.property_type, 'MultiFamilyLessThan10');
  assert.equal(e.structure_1.number_of_buildings, 2);
  assert.equal(e.property.livable_floor_area, '2500');
  assert.equal(e.property.number_of_units, 5);
  assert.equal(e.property.property_structure_built_year, 1980);
  assert.equal(e.property.property_effective_built_year, 1985);
});

test('buildGroup throws without a 2026 00001 record or a 2026 roll URL', () => {
  assert.throws(() => buildGroup(propOf(RES), { roll_2026: [r00004(RES, { number: '1', name: 'X' })] }, null, URLS), /no 2026 roll record 00001/);
  assert.throws(() => buildGroup(propOf(RES), { roll_2026: [r00001(RES)] }, null, { ...URLS, roll_2026: null }), /no download request/);
});

// ---------------------------------------------------------------- handler(ctx)
function fakeCtx(re, files, over = {}) {
  const out = {}; const rels = []; const logs = [];
  const prop = propOf(re);
  const ctx = {
    input: {
      parcel: { parcel_identifier: re },
      source_http_request: prop.seed.request,
      captures: {
        captures: [{ name: ROLL, path: `captures/${ROLL}.json` }, { name: SALES, path: `captures/${SALES}.json` }],
        provenance: {
          [ROLL]: { roll_2026: { request_url: URLS.roll_2026 }, roll_2025: { request_url: URLS.roll_2025 } },
          [SALES]: { sales: { request_url: URLS.sales } },
        },
        property: prop,
        ...over,
      },
    },
    readCapture: async (n) => JSON.stringify(files[n]),
    writeJson: async (n, o) => { out[n] = o; },
    writeRelationship: async (r) => { rels.push(r); },
    logger: { info: (m) => logs.push(m) },
  };
  return { ctx, out, rels, logs };
}

test('handler: reads the captures through ctx and writes entities, relationships and stats', async () => {
  const { roll_2026, roll_2025, sales } = residential();
  const files = { [ROLL]: { parcel_identifier: RES, roll_2026, roll_2025 }, [SALES]: { parcel_identifier: RES, sales } };
  const { ctx, out, rels, logs } = fakeCtx(RES, files);
  await handler(ctx);
  assert.equal(out.property.property_type, 'SingleFamily');
  assert.ok(out.address_1 && out.tax_2 && out.deed_2 && out.person_2 && out.mailing_address_1);
  // elephant-cli transform stages no Seed: the handler writes the input's parcel itself; the Seed address is not written
  assert.deepEqual(out.parcel, { parcel_identifier: RES });
  assert.ok(!('address' in out));
  assert.ok(rels.some((r) => r.type === 'property_has_parcel' && r.to === 'parcel'));
  assert.ok(rels.some((r) => r.type === 'property_has_address' && r.to === 'address_1'));
  assert.ok(rels.some((r) => r.type === 'parcel_has_source_http_request' && r.from === 'parcel' && out[r.to]));
  assert.equal(logs.length, 1);
  assert.equal(JSON.parse(logs[0]).parcel, RES);
  assert.equal(JSON.parse(logs[0]).stats.sale_skip_plat_book, 1);
});

test('handler: id mismatches and a missing property description are errors', async () => {
  const { roll_2026, roll_2025, sales } = residential();
  const good = { [ROLL]: { parcel_identifier: RES, roll_2026, roll_2025 }, [SALES]: { parcel_identifier: RES, sales } };
  const a = fakeCtx(RES, good);
  a.ctx.input.parcel = { parcel_identifier: '9990000099R' };
  await assert.rejects(handler(a.ctx), /captures.json is for 9990000010R, not 9990000099R/);
  const b = fakeCtx(RES, { ...good, [SALES]: { parcel_identifier: '9990000099R', sales } });
  await assert.rejects(handler(b.ctx), /capture appraiser-sales is for 9990000099R, not 9990000010R/);
  const c = fakeCtx(RES, good, { property: null });
  await assert.rejects(handler(c.ctx), /no property description/);
  // a capture not listed in captures.json is not read: no sales -> owners on one undated transfer
  const d = fakeCtx(RES, good, { captures: [{ name: ROLL, path: `captures/${ROLL}.json` }] });
  await handler(d.ctx);
  assert.equal(d.out.sales_history_1.ownership_transfer_date, null);
  assert.equal(d.out.sales_history_2, undefined);
});

test('owner lines: tenancy designations are removed before the name is read; masked lines stay masked', async () => {
  const { ownerLine, owner } = await import('../handler.js');
  assert.equal(ownerLine('SAMPLE ALEX Q R/S'), 'SAMPLE ALEX Q');
  assert.equal(ownerLine('TESTER JORDAN T/C'), 'TESTER JORDAN');
  assert.equal(ownerLine('EXAMPLE HOLDINGS LLC'), 'EXAMPLE HOLDINGS LLC');
  assert.deepEqual(owner(ownerLine('SAMPLE ALEX Q R/S')), { kind: 'person', last_name: 'Sample', first_name: 'Alex', middle_name: 'Q', suffix_name: null });
  assert.equal(owner(ownerLine('** CONFIDENTIAL **')), null);
});

test('confidential parcel (00001 field 6 = Y): no owner, no mailing address, no address_1', async () => {
  const { buildGroup, R1 } = await import('../handler.js');
  const re = '9990000099R';
  const f = Array(31).fill('');
  Object.assign(f, { 0: '00001', 1: re, [R1.confidential]: 'Y', [R1.mail1]: '1 SAMPLE WAY', [R1.mailCity]: 'JACKSONVILLE', [R1.mailState]: 'FL', [R1.mailZip]: '32210', [R1.use]: '0100', 22: '1', 23: '1', 24: '1', 25: '1', 26: '1', [R1.landSqft]: '5000' });
  const roll = { parcel_identifier: re, roll_2026: [f.join('|'), `00003|${re}|1|SAMPLE ALEX`, `00004|${re}|12|| SAMPLE|ST||JACKSONVILLE|32210-    |1`], roll_2025: [] };
  const prop = { key: re, seed: { parcel_identifier: re, request: { method: 'GET', url: 'https://files.example.test/roll.zip' } } };
  const stats = {};
  const g = buildGroup(prop, roll, { parcel_identifier: re, sales: [] }, { roll_2026: 'https://files.example.test/roll.zip?language=en' }, stats);
  const names = g.entities.map((e) => e.name);
  assert.ok(!names.some((n) => /^(person|company|mailing_address|address_1)/.test(n)), names.join(','));
  assert.equal(stats.confidential_parcel_owner_and_address_withheld, 1);
});

test('review fixes: unit "N" is a unit, homes sharing a street address need no unit, non-ducted heating, stoop', async () => {
  const { siteAddress, siteParts, homeKey, utilitiesOf, layoutsOf } = await import('../handler.js');
  const re = '9990000077R';
  const req = { method: 'GET', url: 'https://files.example.test/roll.zip', multiValueQueryString: {} };
  const parts = siteParts([`00004|${re}|123||SAMPLE|ST|N|JACKSONVILLE|32210-    |1`]);
  const st = {};
  const a = siteAddress(parts, { property_type: 'SingleFamily' }, req, st);
  assert.equal(a.unit_identifier, 'N');
  assert.equal(a.street_post_directional_text ?? null, null);
  // the same street address shared by two homes, no unit: the lexicon requires no unit of a SingleFamily /
  // ManufacturedHousing / MultiFamily home, so the address is written as the roll gives it, the same as for one home
  const noUnit = siteParts([`00004|${re}|125||SAMPLE|ST||JACKSONVILLE|32210-    |1`]);
  for (const property_type of ['SingleFamily', 'ManufacturedHousing', 'MultiFamilyLessThan10', 'MultiFamilyMoreThan10']) {
    const st2 = {};
    const shared = siteAddress(noUnit, { property_type }, req, st2, 2);
    assert.deepEqual(shared, siteAddress(noUnit, { property_type }, req, {}, 1), property_type);
    assert.equal(shared.street_number, '125');
    assert.equal(shared.unit_identifier ?? null, null);
    assert.equal(st2.address_repair_reason_UNIT_REQUIRED_NOT_FOUND, undefined);
    assert.equal(st2.address_street_address_shared_by_homes, 1);
  }
  // the lexicon's unit cases still need a unit, shared or not
  for (const prop of [{ property_type: 'Unit' }, { property_type: 'SingleFamily', ownership_estate_type: 'Condominium' }, { property_type: 'SingleFamily', structure_form: 'ApartmentUnit' }, { property_type: 'SingleFamily', structure_form: 'Loft' }]) {
    for (const homes of [1, 2]) {
      const st3 = {};
      assert.equal(siteAddress(noUnit, prop, req, st3, homes), null, JSON.stringify(prop));
      assert.equal(st3.address_repair_reason_UNIT_REQUIRED_NOT_FOUND, 1);
    }
  }
  // homeKey: a home with a house number has a key; vacant land has none
  const p1 = (use) => `00001|${re}|01|2S|23E|1|N|||||32210|${use}|||||||||||||||||`;
  assert.ok(homeKey([p1('0100'), `00004|${re}|125||SAMPLE|ST||JACKSONVILLE|32210-    |1`]));
  assert.equal(homeKey([p1('0000'), `00004|${re}|125||SAMPLE|ST||JACKSONVILLE|32210-    |1`]), null);
  // heating: "Frcd Not Ductd" is not ducted; "Forced-Ducted" is central
  const bld = (ht) => [`00005|${re}|1|0101|SFR|01|4|03|1990|1990|1.00|1|1000`, `00006|${re}|1|HT|3|${ht}|1.00`];
  assert.equal(utilitiesOf(bld('3 Frcd Not Ductd'), {})[0].heating_system_type, 'Radiant');
  assert.equal(utilitiesOf(bld('4 Forced-Ducted'), {})[0].heating_system_type, 'Central');
  // an STP stoop is not also a shed
  const lay = layoutsOf([...bld('4 Forced-Ducted'), `00011|${re}|1|STPR2|Stoop|3|5|5|25.00|1.00|2000|2000|100`], {}, 'Residential');
  assert.ok(!lay.layouts.some((l) => l.space_type === 'Shed'));
});

test('review fix: hyphenated unit values keep their structured address', async () => {
  const { siteAddress, siteParts } = await import('../handler.js');
  const re = '9990000078R'; const req = { method: 'GET', url: 'https://files.example.test/roll.zip', multiValueQueryString: {} };
  for (const [unit, want] of [['PH-1', 'PH-1'], ['APT 5', '5'], ['#12', '12'], ['N', 'N'], ['105-108', '105-108']]) {
    const parts = siteParts([`00004|${re}|500||SAMPLE HARBOR|BLVD|${unit}|JACKSONVILLE|32211-    |1`]);
    const a = siteAddress(parts, { property_type: 'Condominium', ownership_estate_type: 'Condominium' }, req, {});
    assert.ok(a, unit);
    assert.equal(a.unit_identifier, want, unit);
  }
});

test("street name that begins with a direction word: written as the roll's parts have it; other disagreements refused with a reason code", async () => {
  const { siteAddress, siteParts } = await import('../handler.js');
  const re = '9990000079R'; const req = { method: 'GET', url: 'https://files.example.test/roll.zip', multiValueQueryString: {} };
  for (const [name, type, word] of [['SOUTH BEACH', 'PKWY', 'SOUTH'], ['WEST VIRGINIA', 'AVE', 'WEST']]) {
    const st = {};
    const a = siteAddress(siteParts([`00004|${re}|100||${name}|${type}||JACKSONVILLE|32250-    |1`]), { property_type: 'SingleFamily' }, req, st);
    assert.ok(a, name);
    assert.equal(a.street_pre_directional_text ?? null, null, name);
    assert.equal(a.street_name, name);
    assert.equal(a.street_suffix_type, type === 'PKWY' ? 'Pkwy' : 'Ave');
    assert.ok(a.street_name.startsWith(word));
    assert.equal(st.address_repaired, 1);
  }
  // the roll's own direction stays a direction ("100 S SAMPLE ST": pre-direction S, name SAMPLE)
  const d = siteAddress(siteParts([`00004|${re}|100|S|SAMPLE|ST||JACKSONVILLE|32250-    |1`]), { property_type: 'SingleFamily' }, req, {});
  assert.equal(d.street_pre_directional_text, 'S'); assert.equal(d.street_name, 'SAMPLE');
  // a house number that disagrees with the roll is still refused, now with an address_repair_reason_* code
  const st = {};
  const bad = { ...siteParts([`00004|${re}|100||SOUTH BEACH|PKWY||JACKSONVILLE|32250-    |1`]), number: '1OO' };
  assert.equal(siteAddress(bad, { property_type: 'SingleFamily' }, req, st), null);
  assert.ok(Object.keys(st).some((k) => k.startsWith('address_repair_reason_')), JSON.stringify(st));
});

// elephant-cli package --record-work: ctx.map(capture, keys, {entity, field, class?}) records where a field was read.
test('mapped work: every noted field maps to the roll or sales line it was read from; output unchanged', async () => {
  const { roll_2026, roll_2025, sales } = residential();
  const files = { [ROLL]: { parcel_identifier: RES, roll_2026, roll_2025 }, [SALES]: { parcel_identifier: RES, sales } };
  const plain = fakeCtx(RES, files);
  await handler(plain.ctx);
  const calls = [];
  const at = (doc, keys) => keys.reduce((v, k) => (v == null ? undefined : v[k]), doc);
  const mapped = fakeCtx(RES, files);
  mapped.ctx.map = (capture, keys, target) => { calls.push({ capture, keys, ...target }); return at(files[capture], keys); };
  await handler(mapped.ctx);
  assert.deepEqual(mapped.out, plain.out); // map never changes what is written
  assert.ok(calls.length > 20);
  for (const m of calls) {
    assert.ok(mapped.out[m.entity] && mapped.out[m.entity][m.field] != null && mapped.out[m.entity][m.field] !== false, `${m.entity}.${m.field}`);
    assert.equal(typeof at(files[m.capture], m.keys), 'string', `${m.capture} ${m.keys.join('.')}`);
  }
  const lineOf = (e, f) => calls.filter((m) => m.entity === e && m.field === f).map((m) => at(files[m.capture], m.keys).slice(0, 5));
  assert.deepEqual(lineOf('property', 'property_type'), ['00001']);
  assert.deepEqual(lineOf('property', 'parcel_identifier'), []); // the Seed's
  assert.deepEqual(lineOf('tax_1', 'property_market_value_amount'), ['00001']);
  assert.deepEqual(lineOf('tax_1', 'tax_year'), []); // the roll's year
  assert.ok(calls.some((m) => m.capture === ROLL && m.keys[0] === 'roll_2025' && m.entity === 'tax_1'));
  assert.ok(calls.filter((m) => m.entity.startsWith('deed_') || m.entity.startsWith('sales_history_')).every((m) => m.capture === SALES));
  assert.deepEqual(lineOf('address_1', 'street_number'), ['00004']);
  assert.deepEqual(lineOf('address_1', 'county_name'), []); // fixed value
  assert.deepEqual([...new Set(calls.filter((m) => m.entity === 'mailing_address_1').map((m) => m.class))], ['normalized_address']);
  assert.ok(calls.every((m) => !m.entity.startsWith('source_http_request') && !m.entity.startsWith('geometry')));
});

test('mapped work: building records map to their element, attribute and area lines; the building count once', async () => {
  const re = '9990000060R';
  const roll = [
    r00001(re, { use: '0100' }),
    r00005(re, { bldg: '1', yearBuilt: '1980', heated: '1500' }),
    r00005(re, { bldg: '2', yearBuilt: '2001', heated: '1000' }),
    r00006(re, 1, 'EW', 15, 'Concrete Block'), r00006(re, 2, 'EW', 15, 'Concrete Block'),
    r00007(re, 1, 'ST', 'Stories', 1),
    r00008(re, 1, 'BAS', 'Base Area', 1500, 1500, 1500),
  ];
  const files = { [ROLL]: { parcel_identifier: re, roll_2026: roll, roll_2025: [] }, [SALES]: { parcel_identifier: re, sales: [] } };
  const { ctx, out } = fakeCtx(re, files);
  const calls = [];
  ctx.map = (capture, keys, target) => { calls.push({ capture, keys, ...target }); };
  await handler(ctx);
  const lines = (e, f) => calls.filter((m) => m.entity === e && m.field === f).map((m) => roll[m.keys[1]].slice(0, 5)).sort();
  assert.equal(out.structure_1.number_of_buildings, 2);
  assert.deepEqual(lines('structure_1', 'number_of_buildings'), ['00005', '00005']);
  assert.deepEqual(lines('structure_2', 'number_of_buildings'), []);
  assert.deepEqual(lines('structure_1', 'number_of_stories'), ['00007']);
  assert.deepEqual(lines('structure_1', 'finished_base_area'), ['00008']);
  if (out.structure_1.exterior_wall_material_primary) assert.deepEqual(lines('structure_1', 'exterior_wall_material_primary'), ['00006']);
  assert.deepEqual(lines('layout_1', 'building_number'), ['00005']);
});

test('land parcel with house number 0: written with street_number null (option A); not for anything else', () => {
  const re = '9990000031R';
  const roll = (use) => [
    r00001(re, { use, landSqft: '87120', acres: '2.0000', assessed: '30000', building: '0', market: '30000', schoolTaxable: '30000', taxable: '30000' }),
    r00004(re, { number: '0', name: 'TESTWOOD', type: 'RD', city: 'JACKSONVILLE', zip: '32210-    ', bldg: '1' }),
  ];
  const { e, t, stats } = run(re, roll('9900'), [], null);
  assert.equal(e.property.property_type, 'LandParcel');
  assert.equal(t.property_has_address, 1);
  assert.deepEqual([e.address_1.street_number, e.address_1.street_name, e.address_1.street_suffix_type, e.address_1.city_name, e.address_1.postal_code],
    [null, 'TESTWOOD', 'Rd', 'JACKSONVILLE', '32210']);
  assert.equal(stats.address_repaired_land_street_only, 1);
  assert.equal(t.property_has_location, 1);
  // vacant land (0000) and residential common areas (0900) are land parcels too
  for (const [use, usage] of [['0000', 'Residential'], ['0900', 'ResidentialCommonElementsAreas']]) {
    const v = run(re, roll(use), [], null);
    assert.equal(v.e.property.property_type, 'LandParcel');
    assert.equal(v.e.property.property_usage_type, usage);
    assert.equal(v.t.property_has_address, 1);
    assert.equal(v.e.address_1.street_number, null);
  }
  // a home with house number 0 is not a land parcel: no address is written
  const h = run(re, roll('0100'), [], null);
  assert.equal(h.e.property.property_type, 'SingleFamily');
  assert.equal(h.t.property_has_address, undefined);
  assert.equal(h.stats.address_repair_reason_NO_HOUSE_NUMBER, 1);
  assert.equal(h.stats.property_has_address_not_linked, 1);
});
