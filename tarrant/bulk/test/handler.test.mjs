import test from 'node:test';
import assert from 'node:assert/strict';
import * as mod from '../handler.js';
import { buildGroup, seedFor, handler, owners, instrument, mailingAddress, streetWithoutNumber, classify } from '../handler.js';
import { caps, feature, square } from './fixtures.mjs';

const ent = (g, prefix) => g.entities.filter((e) => e.name.startsWith(prefix)).map((e) => e.obj);
const rels = (g, type) => g.relationships.filter((r) => r.type === type).map((r) => [r.from, r.to]);
// lexicon #225: an entity's request is the source_http_request entity it links to
const reqOf = (g, name) => { const r = g.relationships.find((x) => x.from === name && x.type.endsWith('_has_source_http_request')); return r && g.entities.find((e) => e.name === r.to).obj; };
const PD = 'https://www.tad.org/content/data-download/PropertyData%28Delimited%29.ZIP';
const SITUS = 'https://www.tad.org/content/data-download/000_Tarrant_All_Taxing_Units.zip';

const RES = {
  RP: 'R', Account_Num: '1234567', Owner_Name: 'SAMPLE ALEX J', Owner_Address: '100 TEST WAY', Situs_Address: '42 EXAMPLE DR',
  Property_Class: 'A', State_Use_Code: 'A', LegalDescription: 'SAMPLE ADDITION Block 1 Lot 2', Deed_Date: '2019-04-02',
  Instrument_No: 'D219000001', Land_Value: '50000', Improvement_Value: '150000', Total_Value: '200000', Appraised_Value: '190000',
  Year_Built: '1985', Living_Area: '1600', Gross_Building_Area: '1650.00', Land_SqFt: '7500.00', Land_Acres: '0.1722', GIS_Link: '100-1-2',
};
const TP_RES = { prop_id: 1234567, prop_type_cd: 'R', sup_num: 0, situs_num: '42', situs_street: 'EXAMPLE', situs_street_suffix: 'DR', situs_city: 'FORT WORTH', situs_zip: '76100', entities: '220,026,905' };

test('export shape: handler only, no config (Transform sets the timeout)', () => {
  assert.equal(mod.config, undefined);
  assert.equal(typeof handler, 'function');
});

test('residential: Seed from the True Prodigy situs, County entities from PropertyData', () => {
  const c = caps('01234567', [RES], [TP_RES], [feature('100-1-2', [square(-97.3, 32.7)])]);
  const seed = seedFor(c, '01234567');
  // lexicon #225: the Seed carries neither field; its request (the parcel's) is source_http_request.json
  assert.deepEqual(seed.parcel, { parcel_identifier: '01234567' });
  assert.deepEqual(seed.request, { method: 'GET', url: PD });
  assert.equal(seed.address.unnormalized_address, '42 EXAMPLE DR, FORT WORTH, TX 76100');
  assert.equal(seed.address.municipality_name, 'Fort Worth');
  assert.equal('source_http_request' in seed.address || 'request_identifier' in seed.address, false);
  const g = buildGroup(c, '01234567');
  assert.equal(reqOf(g, 'address_1').url, SITUS); // the structured site address cites the situs file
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

test('condo whose situs has no unit: address written without one, estate held (as Clark #997)', () => {
  for (const [cls, legal] of [['A3', 'SAMPLE TOWNHOMES Lot 7'], ['A', 'SAMPLE CONDOS Block A Unit 101']]) {
    const pd = { ...RES, Account_Num: '2000002', Property_Class: cls, LegalDescription: legal, GIS_Link: '200-A-2' };
    const tp = { ...TP_RES, prop_id: 2000002, situs_num: '502', situs_street: 'TOWER', situs_street_suffix: 'ST', situs_unit: '' };
    const stats = {};
    const g = buildGroup(caps('02000002', [pd], [tp]), '02000002', stats);
    const [p] = ent(g, 'property_');
    assert.equal(p.property_type, 'Condominium', cls);
    assert.equal(p.property_usage_type, 'Residential');
    assert.equal(p.ownership_estate_type, undefined, cls);
    const [a1] = ent(g, 'address_1');
    assert.equal(a1.street_number, '502');
    assert.equal(a1.unit_identifier, null, 'the legal description unit is not used');
    assert.deepEqual(rels(g, 'property_has_address'), [['property_1', 'address_1']]);
    assert.equal(stats.condo_estate_held_no_unit, 1);
    assert.equal(stats.address_repair_reason_UNIT_REQUIRED_NOT_FOUND, undefined);
  }
});

test('vacant land: no improvement, no situs file row -> PropertyData situs line', () => {
  const pd = { ...RES, Account_Num: '3000001', Property_Class: 'C1', Improvement_Value: '0', Total_Value: '50000', Appraised_Value: '50000', Year_Built: '0', Living_Area: '0', Gross_Building_Area: '0.00', Owner_Name: 'SAMPLE HOLDINGS LLC', Situs_Address: '0 EXAMPLE RD', Land_SqFt: '43560.00', Land_Acres: '1.0000' };
  const c = caps('03000001', [pd]);
  const seed = seedFor(c, '03000001');
  assert.equal(seed.address.unnormalized_address, '0 EXAMPLE RD, TX');
  const g = buildGroup(c, '03000001');
  const [p] = ent(g, 'property_');
  assert.equal(p.property_type, 'LandParcel'); // unimproved vacant class: land (lexicon #238, as Harris #1013)
  assert.equal(p.build_status, 'VacantLand');
  assert.equal(p.property_usage_type, 'Residential');
  assert.equal(p.livable_floor_area, undefined);
  assert.equal(ent(g, 'company_')[0].name, 'SAMPLE HOLDINGS LLC');
  assert.equal(ent(g, 'lot_')[0].lot_type, 'GreaterThanOneQuarterAcre');
});

test('vacant classes: unimproved -> LandParcel, improved keeps VacantLand; a "0 <street>" situs keeps its street (option A)', () => {
  for (const cls of ['C1', 'C1C', 'O1']) {
    assert.equal(classify({ Property_Class: cls, Improvement_Value: '0' }).property_type, 'LandParcel');
    assert.equal(classify({ Property_Class: cls, Improvement_Value: '' }).property_type, 'LandParcel');
    assert.equal(classify({ Property_Class: cls, Improvement_Value: '0' }).build_status, 'VacantLand');
    assert.equal(classify({ Property_Class: cls, Improvement_Value: '1500' }).property_type, 'VacantLand');
  }
  assert.equal(classify({ Property_Class: 'A', Improvement_Value: '0' }).property_type, 'SingleFamily'); // never retyped
  const pid = '03000002';
  const pd = { ...RES, Account_Num: '3000002', Property_Class: 'C1', Improvement_Value: '0', Year_Built: '0', Living_Area: '0', Situs_Address: '0 EXAMPLE RD' };
  const st = {};
  const c = caps(pid, [pd], [{ ...TP_RES, prop_id: 3000002, situs_num: '0', situs_street: 'EXAMPLE', situs_street_suffix: 'RD' }]);
  const g = buildGroup(c, pid, st, seedFor(c, pid));
  assert.deepEqual(rels(g, 'property_has_address'), [['property_1', 'address_1']]);
  const a = ent(g, 'address_1')[0];
  assert.equal(a.street_number, null); assert.equal(a.street_name, 'EXAMPLE'); assert.equal(a.street_suffix_type, 'Rd');
  assert.equal(st.address_option_a_land_no_house_number, 1);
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
  // lexicon #238: a normalized_address, the street line split by the shared rules
  assert.deepEqual(mailingAddress({ Owner_Address: '*100 TEST WAY', Owner_CityState: 'SAMPLE CITY ,  TX', Owner_Zip: '76000', Owner_Zip4: '1234' }),
    { street_number: '100', street_pre_directional_text: null, street_name: 'TEST', street_suffix_type: 'Way', street_post_directional_text: null,
      unit_identifier: null, city_name: 'SAMPLE CITY', state_code: 'TX', postal_code: '76000', plus_four_postal_code: '1234', country_code: 'US', route_number: null });
  const st = {};
  assert.equal(mailingAddress({ Owner_Address: '100 TEST WAY', Owner_CityState: 'UNK' }, st), null);
  assert.equal(mailingAddress({ Owner_Address: 'PO BOX 9', Owner_CityState: 'SAMPLE CITY ,  TX', Owner_Zip: '76000' }, st), null);
  assert.equal(mailingAddress({ Owner_Address: '1 MAIN ST', Owner_CityState: 'TORONTO ,  ON CANADA', Owner_Zip: '00000' }, st), null);
  assert.deepEqual(st, { mailing_address_not_written_NO_ADDRESS_TEXT: 1, mailing_address_not_written_NO_HOUSE_NUMBER: 1, mailing_address_not_written_NOT_US_STATE: 1 });
  assert.equal(streetWithoutNumber('FORT WORTH, TX 76101', { city: 'FORT WORTH', state: 'TX' }), null);
  assert.equal(classify({ Property_Class: 'X' }).ownership_estate_type, 'RightOfWay');
});

test('lexicon #225: no entity carries the request fields; one entity per distinct request, every entity linked', () => {
  const c = caps('01234567', [RES], [TP_RES], [feature('100-1-2', [square(-97.3, 32.7)])]);
  const g = buildGroup(c, '01234567', {}, seedFor(c, '01234567'));
  for (const e of g.entities) assert.ok(!('request_identifier' in e.obj) && !('source_http_request' in e.obj), e.name);
  const reqs = g.entities.filter((e) => e.name.startsWith('source_http_request_'));
  assert.equal(new Set(reqs.map((e) => JSON.stringify(e.obj))).size, reqs.length);
  const others = g.entities.filter((e) => !e.name.startsWith('source_http_request_')).map((e) => e.name);
  // lexicon #238: the Seed's address is no class of the County group, so it is not linked
  assert.equal(g.relationships.some((r) => r.from === 'address' || r.to === 'address'), false);
  for (const n of ['parcel', ...others]) assert.equal(g.relationships.filter((r) => r.from === n && r.type.endsWith('_has_source_http_request')).length, 1, n);
  // the repaired site address cites the situs file, the parcel, property and location the PropertyData file
  assert.equal(reqOf(g, 'parcel').url, PD); assert.equal(reqOf(g, 'address_1').url, SITUS); assert.equal(reqOf(g, 'property_1').url, PD);
  assert.equal(reqOf(g, 'location_1').url, PD);
  assert.equal(g.relationships.find((r) => r.from === 'mailing_address_1' && r.type.endsWith('_has_source_http_request')).type, 'normalized_address_has_source_http_request');
  assert.equal(g.relationships.find((r) => r.from === 'address_1' && r.type.endsWith('_has_source_http_request')).type, 'normalized_address_has_source_http_request');
  // lexicon #238: property_has_location, a location with township/range/section/block null; none of them on the address
  assert.deepEqual(g.relationships.filter((r) => r.type === 'property_has_location').map((r) => [r.from, r.to]), [['property_1', 'location_1']]);
  assert.deepEqual(g.entities.find((e) => e.name === 'location_1').obj, { township: null, range: null, section: null, block: null });
  const site = g.entities.find((e) => e.name === 'address_1').obj;
  for (const k of ['unnormalized_address', 'township', 'range', 'section', 'block']) assert.equal(k in site, false, k);
});

test('handler writes every entity and relationship through ctx', async () => {
  const c = caps('01234567', [RES], [TP_RES], [feature('100-1-2', [square(-97.3, 32.7)])]);
  const written = {}; const rs = [];
  const ctx = {
    input: { ...seedFor(c, '01234567'), source_http_request: { method: 'GET', url: PD }, captures: { captures: [{ name: 'cama' }, { name: 'gis-parcels' }], seed: { address_request: { method: 'GET', url: SITUS } } } },
    readCapture: async (n) => JSON.stringify(c[n]),
    writeJson: async (n, o) => { written[n] = o; },
    writeRelationship: async (r) => { rs.push(r); },
  };
  await handler(ctx);
  for (const r of rs) for (const e of [r.from, r.to]) assert.ok(e === 'parcel' || e === 'address' || written[e], `${r.type} -> ${e}`);
  assert.ok(written.property_1 && written.tax_1 && written.lot_1 && written.address_1 && written.source_http_request_1);
  assert.ok(rs.some((r) => r.type === 'parcel_has_source_http_request' && r.from === 'parcel'));
  assert.ok(rs.some((r) => r.type === 'normalized_address_has_source_http_request' && r.from === 'address_1' && written[r.to].url === SITUS));
  assert.equal(rs.some((r) => r.from === 'address' || r.to === 'address'), false);
});

test('a registered Seed stays the Seed; address_1 is repaired from the current roll, not from the Seed', async () => {
  const c = caps('01234567', [RES], [TP_RES], [feature('100-1-2', [square(-97.3, 32.7)])]);
  const built = seedFor(c, '01234567');
  // unchanged Seed (and no Seed request to link): the same County group as without one
  assert.deepEqual(buildGroup(c, '01234567', {}, { ...built, request: null, addressRequest: null }), buildGroup(c, '01234567'));
  // a registered Seed with an older address text: address_1 still follows the roll (42 EXAMPLE DR, 76100)
  const address = { ...built.address, unnormalized_address: '40 EXAMPLE DR, FORT WORTH, TX' };
  delete address.postal_code;
  const written = {}; const rs = [];
  await handler({
    input: { parcel: built.parcel, address, captures: { captures: [{ name: 'cama' }, { name: 'gis-parcels' }] } },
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
  // every value as published but the two request fields; both cite the one published page request
  assert.deepEqual(ent(g, 'geometry_'), published.map(({ request_identifier, source_http_request, ...rest }) => rest));
  assert.deepEqual(rels(g, 'parcel_has_geometry'), [['parcel', 'geometry_1'], ['parcel', 'geometry_2']]);
  assert.deepEqual(rels(g, 'geometry_has_source_http_request').map(([f, t]) => [f, g.entities.find((e) => e.name === t).obj.url]),
    [['geometry_1', 'https://example.test/older-page'], ['geometry_2', 'https://example.test/older-page']]);
  assert.equal(g.stats.geometry_registered, 1);
  assert.throws(() => buildGroup({ ...c, 'registered-geometry': { parcel_identifier: '07654321', geometry: published } }, '01234567'), /not 01234567's/);
});

// elephant-cli package --record-work: ctx.map(capture, keys, {entity, field, class?}) records where a field was read.
const at = (doc, keys) => keys.reduce((v, k) => (v == null ? undefined : v[k]), doc);
async function runWithMap(c, pid, extra = {}) {
  const written = {}; const calls = [];
  const ctx = {
    input: { ...seedFor(c, pid), source_http_request: { method: 'GET', url: PD }, captures: { captures: Object.keys(c).map((name) => ({ name })) } },
    readCapture: async (n) => JSON.stringify(c[n]),
    writeJson: async (n, o) => { written[n] = o; },
    writeRelationship: async () => {},
    ...extra,
  };
  if (!('map' in extra)) ctx.map = (capture, keys, target) => { calls.push({ capture, keys, ...target }); return at(c[capture], keys); };
  await handler(ctx);
  return { written, calls };
}

test('mapped work: every field read from a capture is mapped to the row it came from; output unchanged', async () => {
  const pd2 = { ...RES, Instrument_No: 'D219000002' }; // a second deed row
  const c = caps('01234567', [RES, pd2], [TP_RES], [feature('100-1-2', [square(-97.3, 32.7)])]);
  const { written, calls } = await runWithMap(c, '01234567');
  const plain = await runWithMap(c, '01234567', { map: undefined });
  assert.deepEqual(written, plain.written); // map never changes what is written
  for (const m of calls) {
    assert.ok(written[m.entity], `${m.entity} is written`);
    assert.notEqual(written[m.entity][m.field], null, `${m.entity}.${m.field} has a value`);
    assert.notEqual(at(c[m.capture], m.keys), undefined, `${m.capture} ${m.keys.join('.')} is in the capture`);
  }
  const from = (entity, field) => calls.filter((m) => m.entity === entity && m.field === field).map((m) => [m.capture, ...m.keys].join('.'));
  assert.deepEqual(from('property_1', 'property_type'), ['cama.records.property_data.rows.0']);
  assert.deepEqual(from('property_1', 'parcel_identifier'), []); // the Seed's
  assert.deepEqual(from('deed_2', 'instrument_number'), ['cama.records.property_data.rows.1']);
  assert.deepEqual(from('address_1', 'street_number'), ['cama.records.appraisal_info.rows.0']);
  assert.deepEqual(from('address_1', 'country_code'), []); // fixed value
  const mail = calls.filter((m) => m.entity === 'mailing_address_1');
  assert.ok(mail.length && mail.every((m) => m.class === 'normalized_address'));
  assert.deepEqual(from('mailing_address_1', 'country_code'), []); // fixed value
  assert.ok(calls.every((m) => !m.entity.startsWith('source_http_request')));
  // every value-bearing field of the County entities read from the cama rows is mapped
  for (const e of ['property_1', 'tax_1', 'lot_1', 'sales_history_1', 'deed_1']) {
    for (const [f, v] of Object.entries(written[e])) if (v != null && f !== 'parcel_identifier') assert.ok(from(e, f).length, `${e}.${f} mapped`);
  }
});

test('mapped work: OD_Parcels polygons map to their rings; published boundaries are not mapped', async () => {
  const c = caps('01234567', [RES], [TP_RES], [feature('100-1-2', [square(-97.3, 32.7)])]);
  const { calls } = await runWithMap(c, '01234567');
  assert.deepEqual(calls.filter((m) => m.entity === 'geometry_1').map((m) => [m.capture, m.field, m.keys.join('.')]), [['gis-parcels', 'polygon', 'records.0.geometry.rings']]);
  const reg = { ...c, 'registered-geometry': { parcel_identifier: '01234567', geometry: [{ polygon: [{ latitude: 1, longitude: 2 }] }] } };
  const r = await runWithMap(reg, '01234567');
  assert.ok(r.written.geometry_1);
  assert.deepEqual(r.calls.filter((m) => m.entity.startsWith('geometry')), []);
});

test('lexicon #238 option A: a LandParcel situs without a house number keeps its address, street_number null', () => {
  const pid = '01234567';
  const land = { ...RES, Property_Class: 'D1', State_Use_Code: 'D1', Situs_Address: 'EXAMPLE RD', Year_Built: '0', Living_Area: '0', Improvement_Value: '0' };
  const tpNoNum = { ...TP_RES, situs_num: '', situs_street: 'EXAMPLE', situs_street_suffix: 'RD' };
  let st = {};
  let c = caps(pid, [land], [tpNoNum]);
  let g = buildGroup(c, pid, st, seedFor(c, pid));
  assert.equal(ent(g, 'property_1')[0].property_type, 'LandParcel');
  assert.deepEqual(rels(g, 'property_has_address'), [['property_1', 'address_1']]);
  const a = ent(g, 'address_1')[0];
  assert.equal(a.street_number, null); assert.equal(a.street_name, 'EXAMPLE'); assert.equal(a.street_suffix_type, 'Rd');
  assert.equal(a.city_name, 'FORT WORTH'); assert.equal(a.postal_code, '76100'); assert.equal(a.state_code, 'TX');
  assert.equal(st.address_option_a_land_no_house_number, 1);
  // not a LandParcel: the lexicon needs a street_number, so no address link (the reason is counted); never retyped
  st = {};
  c = caps(pid, [{ ...RES, Situs_Address: 'EXAMPLE DR' }], [{ ...TP_RES, situs_num: '' }]);
  g = buildGroup(c, pid, st, seedFor(c, pid));
  assert.equal(ent(g, 'property_1')[0].property_type, 'SingleFamily');
  assert.deepEqual(rels(g, 'property_has_address'), []);
  assert.equal(st.address_repair_reason_NO_HOUSE_NUMBER, 1);
  assert.deepEqual(rels(g, 'property_has_location'), [['property_1', 'location_1']]); // the location is always written
});

test('option A: a numbered street with no house number is a street ("0 15TH ST E"); a second bare number is not', () => {
  const hint = { city: 'FORT WORTH', state: 'TX' };
  const a = streetWithoutNumber('0 15TH ST E, FORT WORTH, TX 76100', hint);
  assert.equal(a.street_number, null); assert.equal(a.street_name, '15TH'); assert.equal(a.street_suffix_type, 'St');
  assert.equal(a.street_post_directional_text, 'E'); assert.equal(a.postal_code, '76100');
  assert.equal(streetWithoutNumber('0 111TH ST, ARLINGTON, TX', hint).street_name, '111TH');
  assert.equal(streetWithoutNumber('0 12 EXAMPLE ST', hint), null);
  assert.equal(streetWithoutNumber('0 0 EXAMPLE ST', hint), null);
  assert.equal(streetWithoutNumber('0 FORT WORTH, TX', hint), null);
});

test('improvements: structure, utility and layouts from the True Prodigy improvement files', () => {
  const id = { prop_id: 1234567, prop_val_yr: 2026 };
  const imp = {
    info: [{ ...id, imprv_id: 11, imprv_type_cd: 'ResSFAttac', imprv_type_desc: 'Residential Single Family', imprv_state_cd: 'A' }, { ...id, imprv_id: 12, imprv_type_cd: 'PoolSwimmi', imprv_state_cd: 'A' }],
    detail: [
      { ...id, imprv_id: 11, imprv_det_id: 21, imprv_det_type_cd: 'ResMain', imprv_det_type_desc: 'ResMain', yr_built: 1985, imprv_det_area: 1600 },
      { ...id, imprv_id: 11, imprv_det_id: 22, imprv_det_type_cd: 'ResG', imprv_det_type_desc: 'Garage', yr_built: 1985, imprv_det_area: 400 },
      { ...id, imprv_id: 12, imprv_det_id: 23, imprv_det_type_cd: 'ResSW', imprv_det_type_desc: 'Swimming Pool', yr_built: 2001, imprv_det_area: 0 },
      { ...id, imprv_id: 11, imprv_det_id: 24, imprv_det_type_cd: 'ResAddn', imprv_det_type_desc: 'ResAddn', yr_built: 0, imprv_det_area: 100 },
      { prop_id: 1234567, prop_val_yr: 2025, imprv_id: 11, imprv_det_id: 25, imprv_det_type_cd: 'ResP', yr_built: 1985, imprv_det_area: 50 },
    ],
    attr: [
      { ...id, imprv_id: 11, imprv_det_id: 21, imprv_attr_id: 31, imprv_attr_desc: 'CentralHeatAir', imprv_attr_cd: 'CentralHea' },
      { ...id, imprv_id: 11, imprv_det_id: 21, imprv_attr_id: 32, imprv_attr_desc: 'CentralHeatAir', imprv_attr_cd: 'CentralAir' },
      { ...id, imprv_id: 11, imprv_det_id: 21, imprv_attr_id: 33, imprv_attr_desc: 'ExtCover', imprv_attr_cd: 'Masonry' },
      { ...id, imprv_id: 11, imprv_det_id: 21, imprv_attr_id: 34, imprv_attr_desc: 'Foundation', imprv_attr_cd: 'ConcSlab' },
      { ...id, imprv_id: 11, imprv_det_id: 21, imprv_attr_id: 35, imprv_attr_desc: 'RoofType', imprv_attr_cd: 'Gable' },
      { ...id, imprv_id: 11, imprv_det_id: 22, imprv_attr_id: 36, imprv_attr_desc: 'RoofType', imprv_attr_cd: 'Hip' },
      { ...id, imprv_id: 11, imprv_det_id: 21, imprv_attr_id: 37, imprv_attr_desc: 'Rooms', imprv_attr_cd: 'Bedrooms' },
    ],
  };
  const st = {};
  const g = buildGroup(caps('01234567', [RES], [TP_RES], [], imp), '01234567', st);
  const [s] = ent(g, 'structure_');
  assert.equal(s.attachment_type, 'Attached');
  assert.equal(s.foundation_type, 'Slab on Grade');
  assert.equal(s.foundation_material, 'Poured Concrete');
  assert.equal(s.exterior_wall_material_primary, null); // Masonry: no exact lexicon value
  assert.equal(s.roof_design_type, null); // Gable and Hip disagree
  assert.equal(st.structure_conflict_roof_design_type, 1);
  const [u] = ent(g, 'utility_');
  assert.deepEqual([u.heating_system_type, u.cooling_system_type], ['Central', 'CentralAir']);
  const lay = ent(g, 'layout_');
  assert.deepEqual(lay.map((l) => [l.space_type, l.size_square_feet, l.built_year, l.is_exterior]), [['Living Area', 1600, 1985, false], ['Attached Garage', 400, 1985, false], ['Pool Area', null, 2001, true]]);
  assert.equal(lay[0].livable_area_sq_ft, 1600);
  assert.equal(st.layout_detail_not_mapped_ResAddn, 1); // the 2025 row is not the roll year: skipped
  assert.deepEqual(rels(g, 'property_has_layout').length, 3);
  assert.equal(reqOf(g, 'structure_1').url, SITUS);
  // an input without improvement records (older zips) writes none
  const old = buildGroup(caps('01234567', [RES], [TP_RES]), '01234567', {});
  assert.equal(ent(old, 'structure_').length + ent(old, 'layout_').length + ent(old, 'utility_').length, 0);
});

test('improvements: mapped work names the improvement rows', async () => {
  const id = { prop_id: 1234567, prop_val_yr: 2026 };
  const c = caps('01234567', [RES], [TP_RES], [], { info: [], detail: [{ ...id, imprv_id: 1, imprv_det_id: 2, imprv_det_type_cd: 'ResMain', yr_built: 1990, imprv_det_area: 1000 }],
    attr: [{ ...id, imprv_id: 1, imprv_det_id: 2, imprv_attr_id: 3, imprv_attr_desc: 'CentralHeatAir', imprv_attr_cd: 'CentralAir' }] });
  const g = buildGroup(c, '01234567', {});
  const util = g.mapped.filter((m) => m.entity === 'utility_1');
  assert.deepEqual(util.map((m) => [m.path.join('/'), m.fields]), [['records/improvement_detail_attr/rows/0', ['cooling_system_type']]]);
  assert.ok(g.mapped.some((m) => m.entity === 'layout_1' && m.path.join('/') === 'records/improvement_detail/rows/0'));
});

test('history: earlier certified rolls add tax years and earlier deeds with their buyers', async () => {
  const { pdLine, PD_HEADER } = await import('./fixtures.mjs');
  const HURL = 'https://www.tad.org/content/data-download/PropertyData_2019%28Certified%29.ZIP';
  const y = (yr, over = {}) => pdLine({ ...RES, Appraisal_Year: String(yr), Land_Value: String(yr), Improvement_Value: '1', Total_Value: String(yr + 1), Appraised_Value: String(yr + 1), ...over });
  const c = caps('01234567', [RES], [TP_RES]);
  c['cama-history'] = { parcel_identifier: '01234567', source: { 2017: { request: { method: 'GET', url: HURL } }, 2018: { request: { method: 'GET', url: HURL } }, 2019: { request: { method: 'GET', url: HURL } }, 2026: { request: { method: 'GET', url: HURL } } },
    records: {
      2017: { header: PD_HEADER, rows: [y(2017, { Owner_Name: 'ROE SAM', Deed_Date: '2010-05-01', Instrument_No: 'D210000009' })] },
      2018: { header: PD_HEADER, rows: [y(2018, { Owner_Name: 'ROE SAM', Deed_Date: '2010-05-01', Instrument_No: 'D210000009' })] },
      2019: { header: PD_HEADER, rows: [y(2019)] }, // the current owner's deed already: no extra sale
      2026: { header: PD_HEADER, rows: [y(2026)] }, // the current roll's year: ignored
    } };
  const st = {};
  const g = buildGroup(c, '01234567', st);
  const taxes = ent(g, 'tax_').map((t) => t.tax_year).sort();
  assert.deepEqual(taxes, [2017, 2018, 2019, 2026]);
  assert.equal(ent(g, 'tax_').find((t) => t.tax_year === 2018).property_land_amount, 2018);
  const sh = ent(g, 'sales_history_').map((s) => s.ownership_transfer_date);
  assert.deepEqual(sh, ['2019-04-02', '2010-05-01']);
  assert.deepEqual(ent(g, 'deed_').map((d) => d.instrument_number), ['D219000001', 'D210000009']);
  assert.deepEqual(rels(g, 'sales_history_has_person'), [['sales_history_1', 'person_1'], ['sales_history_2', 'person_2']]);
  assert.equal(ent(g, 'person_')[1].last_name, 'Roe');
  assert.equal(reqOf(g, 'sales_history_2').url, HURL);
  assert.equal(st.sales_from_history, 1);
  // stories from the latest supplemental row
  const SH = 'RP|AppraisalYear|AccountNumber|NumberofStories';
  c['cama-history'].supplemental_source = { 'PropertyDataSupplemental_R_2025(Certified).ZIP': { request: { method: 'GET', url: HURL } } };
  c['cama-history'].supplemental = { 'PropertyDataSupplemental_R_2025(Certified).ZIP': { header: SH, rows: ['R|2025|01234567|2'] } };
  const g2 = buildGroup(c, '01234567', {});
  assert.equal(ent(g2, 'structure_')[0].number_of_stories, 2);
  assert.ok(g2.mapped.some((m) => m.entity === 'structure_1' && m.path.join('/') === 'supplemental/PropertyDataSupplemental_R_2025(Certified).ZIP/rows/0'));
});
