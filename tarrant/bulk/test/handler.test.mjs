import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGroup, seedFor, handler, owners, instrument, mailing, classify, config } from '../handler.js';
import { caps, feature, square } from './fixtures.mjs';

const ent = (g, prefix) => g.entities.filter((e) => e.name.startsWith(prefix)).map((e) => e.obj);
const rels = (g, type) => g.relationships.filter((r) => r.type === type).map((r) => [r.from, r.to]);

const RES = {
  RP: 'R', Account_Num: '1234567', Owner_Name: 'SAMPLE ALEX J', Owner_Address: '100 TEST WAY', Situs_Address: '42 EXAMPLE DR',
  Property_Class: 'A', State_Use_Code: 'A', LegalDescription: 'SAMPLE ADDITION Block 1 Lot 2', Deed_Date: '2019-04-02',
  Instrument_No: 'D219000001', Land_Value: '50000', Improvement_Value: '150000', Total_Value: '200000', Appraised_Value: '190000',
  Year_Built: '1985', Living_Area: '1600', Gross_Building_Area: '1650.00', Land_SqFt: '7500.00', Land_Acres: '0.1722', GIS_Link: '100-1-2',
};
const TP_RES = { prop_id: 1234567, prop_type_cd: 'R', sup_num: 0, situs_num: '42', situs_street: 'EXAMPLE', situs_street_suffix: 'DR', situs_city: 'FORT WORTH', situs_zip: '76100', entities: '220,026,905' };

test('config and export shape', () => {
  assert.equal(config.timeoutMs, 60000);
  assert.equal(typeof handler, 'function');
});

test('residential: Seed from the True Prodigy situs, County entities from PropertyData', () => {
  const c = caps('01234567', [RES], [TP_RES], [feature('100-1-2', [square(-97.3, 32.7)])]);
  const seed = seedFor(c, '01234567');
  assert.deepEqual(seed.parcel, { source_http_request: { method: 'GET', url: 'https://www.tad.org/content/data-download/PropertyData%28Delimited%29.ZIP' }, request_identifier: '01234567', parcel_identifier: '01234567' });
  assert.equal(seed.address.unnormalized_address, '42 EXAMPLE DR, FORT WORTH, TX 76100');
  assert.equal(seed.address.municipality_name, 'Fort Worth');
  assert.equal(seed.address.source_http_request.url, 'https://www.tad.org/content/data-download/000_Tarrant_All_Taxing_Units.zip');
  const g = buildGroup(c, '01234567');
  const [p] = ent(g, 'property_');
  assert.equal(p.property_type, 'SingleFamily');
  assert.equal(p.build_status, 'Improved');
  assert.equal(p.livable_floor_area, '1600');
  assert.equal(p.total_area, '1650');
  assert.equal(p.property_structure_built_year, 1985);
  const [t] = ent(g, 'tax_');
  assert.deepEqual([t.tax_year, t.property_land_amount, t.property_building_amount, t.property_market_value_amount, t.property_assessed_value_amount], [2026, 50000, 150000, 200000, 190000]);
  assert.equal(ent(g, 'lot_')[0].lot_area_sqft, 7500);
  assert.equal(ent(g, 'sales_history_')[0].ownership_transfer_date, '2019-04-02');
  assert.equal(ent(g, 'deed_')[0].instrument_number, 'D219000001');
  assert.equal(ent(g, 'person_').length, 1);
  assert.equal(ent(g, 'mailing_address_').length, 1);
  assert.equal(ent(g, 'geometry_').length, 1);
  // address repair: structured address_1 linked from the property; the Seed address stays as it is
  const [a1] = ent(g, 'address_1');
  assert.equal(a1.street_number, '42');
  assert.equal(a1.street_name, 'EXAMPLE');
  assert.equal(a1.postal_code, '76100');
  assert.deepEqual(rels(g, 'property_has_address'), [['property_1', 'address_1']]);
  assert.deepEqual(rels(g, 'property_has_parcel'), [['property_1', 'parcel']]);
});

test('condo unit: unit in the Seed, condominium from the legal text', () => {
  const pd = { ...RES, Account_Num: '2000001', Property_Class: 'A', LegalDescription: 'SAMPLE CONDOS Block A Unit 101', GIS_Link: '200-A-1' };
  const tp = { ...TP_RES, prop_id: 2000001, situs_num: '500', situs_street: 'TOWER', situs_street_suffix: 'ST', situs_unit: '101' };
  const c = caps('02000001', [pd], [tp]);
  const seed = seedFor(c, '02000001');
  assert.equal(seed.address.unnormalized_address, '500 TOWER ST #101, FORT WORTH, TX 76100');
  assert.equal(seed.address.unit_identifier, '101');
  const g = buildGroup(c, '02000001');
  const [p] = ent(g, 'property_');
  assert.equal(p.property_type, 'Condominium');
  assert.equal(p.ownership_estate_type, 'Condominium');
  assert.equal(ent(g, 'address_1')[0].unit_identifier, '101');
  assert.equal(ent(g, 'geometry_').length, 0);
});

test('vacant land: no improvement, no situs file row -> PropertyData situs line', () => {
  const pd = { ...RES, Account_Num: '3000001', Property_Class: 'C1', Improvement_Value: '0', Total_Value: '50000', Appraised_Value: '50000', Year_Built: '0', Living_Area: '0', Gross_Building_Area: '0.00', Owner_Name: 'SAMPLE HOLDINGS LLC', Situs_Address: '0 EXAMPLE RD', Land_SqFt: '43560.00', Land_Acres: '1.0000' };
  const c = caps('03000001', [pd]);
  const seed = seedFor(c, '03000001');
  assert.equal(seed.address.unnormalized_address, '0 EXAMPLE RD, TX');
  assert.equal(seed.address.source_http_request.url, 'https://www.tad.org/content/data-download/PropertyData%28Delimited%29.ZIP');
  const g = buildGroup(c, '03000001');
  const [p] = ent(g, 'property_');
  assert.equal(p.property_type, 'VacantLand');
  assert.equal(p.build_status, 'VacantLand');
  assert.equal(p.livable_floor_area, undefined);
  assert.equal(ent(g, 'company_')[0].name, 'SAMPLE HOLDINGS LLC');
  assert.equal(ent(g, 'lot_')[0].lot_type, 'GreaterThanOneQuarterAcre');
});

test('commercial: gross building area, no livable area, ag value kept', () => {
  const pd = { ...RES, RP: 'C', Account_Num: '4000001', Property_Class: 'F1', Living_Area: '25000', Gross_Building_Area: '25000.00', Owner_Name: 'SAMPLE RETAIL INC', Ag_Value: '1200' };
  const c = caps('04000001', [pd], [{ ...TP_RES, prop_id: 4000001 }]);
  const g = buildGroup(c, '04000001');
  const [p] = ent(g, 'property_');
  assert.equal(p.property_usage_type, 'Commercial');
  assert.equal(p.livable_floor_area, undefined);
  assert.equal(p.total_area, '25000');
  assert.equal(ent(g, 'tax_')[0].agricultural_valuation_amount, 1200);
});

test('several deed rows -> one sale with every distinct deed; several polygons -> every outer ring', () => {
  const rows = [
    { ...RES, Account_Num: '5000001', Instrument_No: 'D219000001' },
    { ...RES, Account_Num: '5000001', Instrument_No: 'D219000002' },
    { ...RES, Account_Num: '5000001', Instrument_No: '00012340000567' },
    { ...RES, Account_Num: '5000001', Instrument_No: 'D219000001' },
  ];
  const feats = [feature('100-1-2', [square(-97.3, 32.7), square(-97.31, 32.71)], 1), feature('100-1-2', [square(-97.3, 32.7)], 2)];
  const c = caps('05000001', rows, [{ ...TP_RES, prop_id: 5000001 }], feats);
  const g = buildGroup(c, '05000001');
  assert.equal(ent(g, 'sales_history_').length, 1);
  const deeds = ent(g, 'deed_');
  assert.equal(deeds.length, 3);
  assert.deepEqual(deeds.map((d) => d.instrument_number ?? `${d.volume}/${d.page}`), ['D219000001', 'D219000002', '1234/567']);
  assert.equal(ent(g, 'geometry_').length, 2); // the duplicate ring of the second feature is the same polygon
  assert.equal(rels(g, 'sales_history_has_deed').length, 3);
});

test('a later supplement with a different situs replaces the first True Prodigy row', () => {
  const c = caps('01234567', [RES], [TP_RES, { ...TP_RES, sup_num: 3, situs_num: '44' }]);
  assert.match(seedFor(c, '01234567').address.unnormalized_address, /^44 EXAMPLE DR/);
});

test('rows for another account are refused', () => {
  const c = caps('01234567', [RES], [{ ...TP_RES, prop_id: 7654321 }]);
  assert.throws(() => buildGroup(c, '01234567'), /APPRAISAL_INFO row for/);
  assert.throws(() => buildGroup(caps('01234567', [RES], [], [feature('999-9-9', [square(0, 0)])]), '01234567'), /TAXPIN/);
});

test('no site address in any source: Seed address stays empty, the property is not linked to it', () => {
  const pd = { ...RES, Account_Num: '6000001', Situs_Address: '' };
  const c = caps('06000001', [pd]);
  assert.equal(seedFor(c, '06000001').address.unnormalized_address, null);
  const g = buildGroup(c, '06000001');
  assert.deepEqual(rels(g, 'property_has_address'), []);
  assert.equal(g.stats.address_none_in_source, 1);
});

test('owner names, deed instruments, mailing address', () => {
  assert.equal(owners('SAMPLE ALEX J').list[0].first_name, 'Alex');
  assert.equal(owners('ALEX & JAMIE SAMPLE').list.length, 2);
  assert.equal(owners('SAMPLE ALEX and EXAMPLE JAMIE').list.length, 2);
  assert.equal(owners('SAMPLE ALEX ETAL').kind, 'unparsed');
  assert.equal(owners('SAMPLE FAMILY TRUST').kind, 'company');
  assert.deepEqual(instrument({ Instrument_No: '00000000000000', Deed_Book: '0012345', Deed_Page: '0000678' }), { book: '12345', page: '678' });
  assert.equal(instrument({ Instrument_No: '00000000000000', Deed_Book: '0000000', Deed_Page: '0000000' }), null);
  assert.equal(mailing({ Owner_Address: '*100 TEST WAY', Owner_CityState: 'SAMPLE CITY ,  TX', Owner_Zip: '76000', Owner_Zip4: '1234' }), '100 TEST WAY, SAMPLE CITY, TX 76000-1234');
  assert.equal(mailing({ Owner_Address: '100 TEST WAY', Owner_CityState: 'UNK' }), null);
  assert.equal(classify({ Property_Class: 'X' }).ownership_estate_type, 'RightOfWay');
});

test('handler writes every entity and relationship through ctx', async () => {
  const c = caps('01234567', [RES], [TP_RES], [feature('100-1-2', [square(-97.3, 32.7)])]);
  const written = {}; const rs = [];
  const ctx = {
    input: { request_identifier: '01234567', ...seedFor(c, '01234567'), captures: { captures: [{ name: 'cama' }, { name: 'gis-parcels' }] } },
    readCapture: async (n) => JSON.stringify(c[n]),
    writeJson: async (n, o) => { written[n] = o; },
    writeRelationship: async (r) => { rs.push(r); },
  };
  await handler(ctx);
  for (const r of rs) for (const e of [r.from, r.to]) assert.ok(e === 'parcel' || e === 'address' || written[e], `${r.type} -> ${e}`);
  assert.ok(written.property_1 && written.tax_1 && written.lot_1 && written.address_1);
});

test('a registered Seed stays the Seed; address_1 is repaired from the current roll, not from the Seed', async () => {
  const c = caps('01234567', [RES], [TP_RES], [feature('100-1-2', [square(-97.3, 32.7)])]);
  const built = seedFor(c, '01234567');
  // unchanged Seed: the same County group as without one
  assert.deepEqual(buildGroup(c, '01234567', {}, built), buildGroup(c, '01234567'));
  // a registered Seed with an older address text: address_1 still follows the roll (42 EXAMPLE DR, 76100)
  const address = { ...built.address, unnormalized_address: '40 EXAMPLE DR, FORT WORTH, TX' };
  delete address.postal_code;
  const written = {}; const rs = [];
  await handler({
    input: { request_identifier: '01234567', parcel: built.parcel, address, captures: { captures: [{ name: 'cama' }, { name: 'gis-parcels' }] } },
    readCapture: async (n) => JSON.stringify(c[n]), writeJson: async (n, o) => { written[n] = o; }, writeRelationship: async (r) => { rs.push(r); },
  });
  assert.equal(written.address_1.street_number, '42');
  assert.equal(written.address_1.postal_code, '76100');
  assert.equal(written.address, undefined); // the Seed's address is never rewritten
  assert.deepEqual(rs.filter((r) => r.type === 'property_has_address').map((r) => r.to), ['address_1']);
  assert.equal(buildGroup(c, '01234567', {}, { parcel: built.parcel, address }).stats.seed_address_not_current_roll, 1);
  // a registered Seed with no site address while the roll has one: the property gets the roll's address_1
  const g = buildGroup(c, '01234567', {}, { parcel: built.parcel, address: { ...built.address, unnormalized_address: null } });
  assert.equal(ent(g, 'address_1')[0].street_number, '42');
  // no site address in the roll: the property is not linked to an address, whatever the registered Seed says
  const none = caps('01234567', [{ ...RES, Situs_Address: '' }], [], []);
  const g2 = buildGroup(none, '01234567', {}, { parcel: built.parcel, address });
  assert.deepEqual(g2.relationships.filter((r) => r.type === 'property_has_address'), []);
  assert.throws(() => buildGroup(c, '01234567', {}, { parcel: { ...built.parcel, parcel_identifier: '07654321' }, address }), /not the Seed of 01234567/);
});

test('published boundaries (registered-geometry capture) replace the OD_Parcels polygons; none -> OD_Parcels', () => {
  const c = caps('01234567', [RES], [TP_RES], [feature('100-1-2', [square(-97.3, 32.7)])]);
  const fromGis = buildGroup(c, '01234567');
  assert.equal(ent(fromGis, 'geometry_').length, 1);
  const published = [
    { latitude: null, longitude: null, request_identifier: '01234567', source_http_request: { method: 'GET', url: 'https://example.test/older-page' }, polygon: [{ latitude: 1, longitude: 2 }] },
    { request_identifier: '01234567', source_http_request: { method: 'GET', url: 'https://example.test/older-page' }, polygon: [{ latitude: 3, longitude: 4 }] },
  ];
  const g = buildGroup({ ...c, 'registered-geometry': { parcel_identifier: '01234567', geometry: published } }, '01234567');
  assert.deepEqual(ent(g, 'geometry_'), published);
  assert.deepEqual(rels(g, 'parcel_has_geometry'), [['parcel', 'geometry_1'], ['parcel', 'geometry_2']]);
  assert.equal(g.stats.geometry_registered, 1);
  assert.throws(() => buildGroup({ ...c, 'registered-geometry': { parcel_identifier: '07654321', geometry: published } }, '01234567'), /not 01234567's/);
});
