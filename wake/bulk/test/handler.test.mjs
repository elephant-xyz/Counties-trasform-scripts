// node --test wake/bulk/test/*.test.mjs
// Synthetic fixtures only: made-up names, streets and numbers laid out like the raw Wake files (no real records).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seedColumns, buildGroup, handler, REG, seedFiles, layerPageRequest, gisSite, cardSite, cardField, cardPin, billField, owner, hubDate, serialDate, CARD, BILL, CAMA, GIS, mailingOfLines, classifyGis } from '../handler.js';
import { parseCsvLine } from '../split.mjs';

const URLS = {
  extract: 'https://services.wake.gov/realdata_extracts/RealEstData11252026.zip',
  bills: 'https://services.wake.gov/collection_extracts/Real_Estate_Full853_11242026.zip',
  roll_2023: 'https://services.wake.gov/realdata_extracts/Real_Est_Data_Final_Dec2023.xlsx',
  roll_2019: 'https://services.wake.gov/realdata_extracts/Real_Est_Data_Final_Nov2019.xlsx',
  qualified_sales: 'https://services.wake.gov/realdata_extracts/Qualified_Sales_Past_24Months.xlsx',
};

/** A 711-character extract card with the given fields (CARD layout, 1-based). */
function card(f) {
  const a = Array(711).fill(' ');
  for (const [k, v] of Object.entries(f)) {
    const [s, w] = CARD[k]; const t = String(v);
    assert.ok(t.length <= w, `${k} wider than ${w}`);
    const padded = /^(reid|card|cards|stnum|landSalePrice|saleTotal|bldg|land|units|heated|acres)$/.test(k) ? t.padStart(w, k === 'reid' || k === 'card' || k === 'cards' ? '0' : ' ') : t.padEnd(w, ' ');
    for (let i = 0; i < w; i++) a[s - 1 + i] = padded[i];
  }
  return a.join('');
}
/** An 853-character tax bill line (BILL layout, 0-based). */
function bill(f) {
  const a = Array(853).fill('0');
  for (const [k, v] of Object.entries(f)) { const [s, w] = BILL[k]; const t = String(v).padStart(w, '0'); for (let i = 0; i < w; i++) a[s + i] = t[i]; }
  return a.join('');
}
const hubRow = (o) => ({
  OBJECTID: '1', PIN_NUM: '', REID: '', OWNER: '', ADDR1: '', ADDR2: '', ADDR3: '', DEED_BOOK: '', DEED_PAGE: '', DEED_DATE: '', DEED_ACRES: '',
  BLDG_VAL: '0', LAND_VAL: '0', TOTAL_VALUE_ASSD: '0', BILLING_CLASS_DECODE: 'Individual', PROPDESC: '', HEATEDAREA: '', STNAME: '', STYPE: '', STPRE: '',
  STSUF: '', STNUM: '', STMISC: '', SITE_ADDRESS: '', CITY_DECODE: '', YEAR_BUILT: '', TOTSALPRICE: '', SALE_DATE: '', TYPE_USE_DECODE: '',
  DESIGN_STYLE_DECODE: '', LAND_CLASS_DECODE: '', TOTUNITS: '0', ZIPNUM: '', SHAPEAREA: '', ...o,
});
function gisProp(pin, reid, hub, offset = 2000) {
  const desc = { kind: 'gis', parcel_identifier: pin, request_identifier: pin, request: layerPageRequest(offset), site: gisSite(hub) };
  return { key: pin, reids: [reid], seed: desc };
}
const LAYER = 'https://maps.wakegov.com/arcgis/rest/services/Property/Parcels/MapServer/0/query';
const types = (r) => r.relationships.reduce((m, x) => ((m[x.type] = (m[x.type] || 0) + 1), m), {});
const byName = (r) => Object.fromEntries(r.entities.map((e) => [e.name, e.obj]));
// lexicon #225: an entity's request is the source_http_request_<n> its <class>_has_source_http_request link points to
const reqOf = (r, name) => { const l = r.relationships.find((x) => x.from === name && x.type.endsWith('_has_source_http_request')); return l && byName(r)[l.to]; };

test('layouts: card and bill fields, PIN, dates', () => {
  const c = card({ reid: '0001234', card: '1', pin: '0123.45 67 8901 000' });
  assert.equal(cardField(c, 'reid'), '0001234');
  assert.deepEqual(cardPin(c), { pin: '0123678901', ext: '000' });
  const b = bill({ reid: '0001234', tax_year: '2026', total_billed: '000001234.50' });
  assert.equal(billField(b, 'reid'), '0001234');
  assert.equal(hubDate('2024/12/16 00:00:00+00'), '2024-12-16');
  assert.equal(hubDate(725673600000), '1992-12-30');
  assert.equal(serialDate('44104'), '2020-09-30');
  assert.deepEqual(parseCsvLine('1,"DOE, JANE",,x'), ['1', 'DOE, JANE', '', 'x']);
});

test('owner names: company, person, unparsed', () => {
  assert.deepEqual(owner('EXAMPLE HOLDINGS LLC'), { kind: 'company', name: 'EXAMPLE HOLDINGS LLC' });
  assert.deepEqual(owner('SAMPLE, ALEX QUINN'), { kind: 'person', last_name: 'Sample', first_name: 'Alex', middle_name: 'Quinn', suffix_name: null });
  assert.equal(owner('SAMPLE, A1'), null);
  assert.equal(owner(''), null);
});

test('Seed: GIS parcel uses its layer page; account uses the extract download', () => {
  const hub = hubRow({ SITE_ADDRESS: '100 TESTING LN', CITY_DECODE: 'CARY', ZIPNUM: '27511' });
  const s = seedFiles({ kind: 'gis', parcel_identifier: '0000000001', request_identifier: '0000000001', request: layerPageRequest(4000), site: gisSite(hub) });
  assert.deepEqual(s.parcel, { parcel_identifier: '0000000001' }); // lexicon #225: no request fields on the Seed
  assert.deepEqual(s.request.multiValueQueryString.resultOffset, ['4000']);
  assert.equal('source_http_request' in s.address || 'request_identifier' in s.address, false);
  assert.equal(s.address.unnormalized_address, '100 TESTING LN, CARY, NC 27511');
  assert.equal(s.address.city_name, 'CARY');
  const c = card({ reid: '0007777', card: '1', stnum: '12', stname: 'SAMPLE', stype: 'CT', stmisc: '204', city: 'RAL', zip: '27601', pin: '0123.45 67 8901 004' });
  assert.equal(cardSite(c).unnormalized_address, '12 SAMPLE CT 204, RALEIGH, NC 27601');
});

test('residential GIS parcel: property, lot, tax years, sales with deeds, person owner, address_1', () => {
  const hub = hubRow({
    PIN_NUM: '0000000002', REID: '0000002', OWNER: 'SAMPLE, ALEX QUINN', ADDR1: '1 MAIL ST', ADDR2: 'CARY NC 27511', DEED_BOOK: '012345', DEED_PAGE: '00678',
    DEED_DATE: '2021/05/04 00:00:00+00', SALE_DATE: '2021/05/04 00:00:00+00', TOTSALPRICE: '450000', DEED_ACRES: '0.3', SHAPEAREA: '13000.4',
    BLDG_VAL: '300000', LAND_VAL: '100000', TOTAL_VALUE_ASSD: '400000', HEATEDAREA: '2100', YEAR_BUILT: '1999', TOTUNITS: '1', TYPE_USE_DECODE: 'SINGLFAM',
    LAND_CLASS_DECODE: 'Residential Less Than 10 Acres', DESIGN_STYLE_DECODE: 'Ranch', PROPDESC: 'LO1 SAMPLE SUB', SITE_ADDRESS: '200 TESTING LN',
    STNUM: '200', STNAME: 'TESTING', STYPE: 'LN', CITY_DECODE: 'CARY', ZIPNUM: '27511',
  });
  const prop = gisProp('0000000002', '0000002', hub);
  const cama = {
    parcel_identifier: '0000000002',
    cards: [card({ reid: '0000002', card: '1', landSaleDate: '2015-02-01', landSalePrice: '90000' })],
    bills: [bill({ account: '0000000002', tax_year: '2026', year_for: '2026', billing_type: '000000', reid: '0000002', building_value: '300000', land_value: '100000', total_real_value: '400000', net_billable_value: '400000', total_billed: '000003650.25' }),
      bill({ account: '0000000002', tax_year: '2025', year_for: '2025', reid: '0000002' })],
    roll_2023: [{ reid: '0000002', card: '01', bldg_value: '250000', land_value: '80000', total_sale_price: '450000', total_sale_date: '44320', land_sale_price: '0', land_sale_date: '', deed_book: '12345', deed_page: '678', deed_date: '44320' }],
    roll_2019: [{ reid: '0000002', card: '01', bldg_value: '200000', land_value: '60000', total_sale_price: '310000', total_sale_date: '41000', land_sale_price: '', land_sale_date: '', deed_book: '9000', deed_page: '12', deed_date: '41000' }],
    qualified_sales: [{ REID: '0000002', SALE_DATE: '44320', SALE_PRICE: '450000', SALE_DEED_BOOK: '012345', SALE_DEED_PAGE: '00678' }],
  };
  const stats = {};
  const r = buildGroup(prop, { parcel_identifier: '0000000002', hub: [hub], layer: [], features: [] }, cama, URLS, stats);
  const t = types(r); const e = byName(r);
  assert.equal(e.property.property_type, 'SingleFamily');
  assert.equal(e.property.livable_floor_area, '2100');
  assert.equal(e.property.property_structure_built_year, 1999);
  assert.equal(e.lot.lot_area_sqft, 13000);
  assert.equal(e.structure.architectural_style_type, 'Ranch');
  // tax: current (no year), 2023, 2019, 2026 bill (the 2025 bill is not a 2026 bill)
  assert.equal(t.property_has_tax, 4);
  const bill26 = r.entities.find((x) => x.obj.tax_year === 2026);
  assert.equal(bill26.obj.yearly_tax_amount, 3650.25);
  assert.deepEqual(reqOf(r, bill26.name), { method: 'GET', url: URLS.bills });
  // every entity linked to its request; the Seed's and the GIS records to the layer page; one entity per request
  assert.ok(r.entities.every((x) => !('source_http_request' in x.obj) && !('request_identifier' in x.obj)));
  for (const x of r.entities) if (!/^source_http_request_/.test(x.name)) assert.ok(reqOf(r, x.name), `${x.name} not linked`);
  for (const n of ['parcel', 'property', 'address_1', 'location']) assert.deepEqual(reqOf(r, n), prop.seed.request);
  // lexicon #238: the Seed's address is no class of the County group, so it is not linked
  assert.equal(r.relationships.some((x) => x.from === 'address' || x.to === 'address'), false);
  assert.equal(r.relationships.find((x) => x.from === 'address_1' && x.type.endsWith('_has_source_http_request')).type, 'normalized_address_has_source_http_request');
  assert.equal(r.relationships.find((x) => x.from === 'location' && x.type.endsWith('_has_source_http_request')).type, 'location_has_source_http_request');
  const reqs = r.entities.filter((x) => /^source_http_request_/.test(x.name)).map((x) => JSON.stringify(x.obj));
  assert.equal(new Set(reqs).size, reqs.length);
  // sales: 2021 (GIS, deed), 2015 land sale (L), 2012 roll 2019 package sale (deed); Q and 2023 roll repeat 2021
  assert.equal(t.property_has_sales_history, 3);
  assert.equal(t.sales_history_has_deed, 2);
  assert.equal(stats.qualified_sale_skip_same_date, 1);
  assert.equal(t.sales_history_has_person, 1);
  assert.equal(t.person_has_mailing_address, 1);
  assert.equal(e.person_1.last_name, 'Sample');
  assert.equal(e.address_1.street_name, 'TESTING');
  assert.equal(e.address_1.street_suffix_type, 'Ln');
  assert.equal(e.address_1.county_name, 'Wake');
  for (const k of ['township', 'range', 'section', 'block', 'lot', 'unnormalized_address']) assert.equal(k in e.address_1, false, k);
  // township/range/section/block moved to the property's location; Wake gives none of them
  assert.equal(t.property_has_location, 1);
  assert.deepEqual(e.location, { township: null, range: null, section: null, block: null });
  // the mailing address is a normalized_address: ADDR1 the street, ADDR2 "CITY ST ZIP"
  assert.deepEqual(e.mailing_address_1, { street_number: '1', street_name: 'MAIL', street_pre_directional_text: null,
    street_post_directional_text: null, street_suffix_type: 'St', unit_identifier: null, city_name: 'CARY', state_code: 'NC',
    postal_code: '27511', plus_four_postal_code: null, country_code: 'US', route_number: null });
  assert.equal(stats.mailing_address_written, 1);
});

test('condo unit account (no polygon): Seed from the extract, unit required and found', () => {
  const c1 = card({ owner1: 'EXAMPLE TRUST', mail1: 'PO BOX 1', mail3: 'RALEIGH NC 27601', reid: '0007777', card: '1', cards: '1', stnum: '12', stname: 'SAMPLE', stype: 'CT', stmisc: '204', city: 'RAL', zip: '27601', pin: '0123.45 67 8901 004', landClass: 'N', typeUse: '01', bldg: '150000', land: '0', heated: '900', yearBuilt: '2005', saleDate: '2019-03-01', saleTotal: '180000', deedBook: '017000', deedPage: '00100', deedDate: '2019-03-01', desc: 'UNIT 204 SAMPLE CONDOS' });
  const desc = { kind: 'account', parcel_identifier: '0123678901', request_identifier: '0007777', request: { method: 'GET', url: URLS.extract }, site: cardSite(c1) };
  const r = buildGroup({ key: '0007777', reids: ['0007777'], seed: desc }, { parcel_identifier: '0007777', hub: [], layer: [], features: [] }, { parcel_identifier: '0007777', cards: [c1], bills: [], roll_2023: [], roll_2019: [], qualified_sales: [] }, URLS);
  const e = byName(r); const t = types(r);
  assert.equal(e.property.property_type, 'Condominium');
  assert.equal(e.property.ownership_estate_type, 'Condominium');
  assert.equal(e.property.parcel_identifier, '0123678901');
  assert.equal(e.address_1.unit_identifier, '204');
  assert.equal(t.sales_history_has_company, 1);
  assert.equal(e.sales_history_1.purchase_price_amount, 180000);
  assert.equal(e.deed_1.book, '017000');
});

test('condo unit with no unit in its situs or STMISC: the one unit of its address points; several units give none', () => {
  const c1 = card({ owner1: 'EXAMPLE TRUST', mail1: 'PO BOX 1', mail3: 'RALEIGH NC 27601', reid: '0007778', card: '1', cards: '1', stnum: '14', stname: 'SAMPLE', stype: 'CT', city: 'RAL', zip: '27601', pin: '0123.45 67 8901 005', landClass: 'N', typeUse: '01', bldg: '150000', land: '0', desc: 'UNIT B SAMPLE CONDOS' });
  const desc = { kind: 'account', parcel_identifier: '0123678901', request_identifier: '0007778', request: { method: 'GET', url: URLS.extract }, site: cardSite(c1) };
  const PREQ = { method: 'GET', url: 'https://maps.wakegov.com/arcgis/rest/services/EnerGov/portal/MapServer/0/query', multiValueQueryString: { where: ['OBJECTID > 0'] } };
  const pt = (misc, num = 14) => ({ attributes: { OBJECTID: 1, PIN_NUM: '0123678901', ST_NUM: num, ST_NAME: 'SAMPLE', ST_TYPE: 'CT', ST_MISC: misc }, request: PREQ });
  const run = (points) => { const stats = {}; const r = buildGroup({ key: '0007778', reids: ['0007778'], seed: desc }, { parcel_identifier: '0007778', hub: [], layer: [], features: [] },
    { parcel_identifier: '0007778', cards: [c1], bills: [], roll_2023: [], roll_2019: [], qualified_sales: [] }, URLS, stats, null, null, null, points && { parcel_identifier: '0007778', points }); return { e: byName(r), t: types(r), stats, r }; };
  // no unit in the situs, STMISC or any address point (or no gis-address-points capture at all): the address is written
  // without a unit and the Condominium estate is held (decision of 22 Dec, as Clark #997 / Cobb #1009); the legal
  // description's "UNIT B" is never taken
  for (const points of [null, [], [pt('', 14)], [pt('C', 16)]]) {
    const held = run(points);
    assert.equal(held.t.property_has_address, 1, JSON.stringify(points));
    assert.equal(held.e.address_1.unit_identifier, null);
    assert.equal(held.e.address_1.street_number, '14');
    assert.equal(held.e.property.property_type, 'Condominium');
    assert.equal(held.e.property.property_usage_type, 'Residential');
    assert.equal(held.e.property.ownership_estate_type, null);
    assert.equal(held.stats.condo_estate_held_no_unit, 1);
    assert.equal(held.stats.address_repair_reason_UNIT_REQUIRED_NOT_FOUND, undefined);
  }
  const one = run([pt('B'), pt('C', 16)]);
  assert.equal(one.t.property_has_address, 1);
  assert.equal(one.e.address_1.unit_identifier, 'B');
  assert.equal(one.e.address_1.street_number, '14');
  assert.equal(one.stats.address_unit_from_address_point, 1);
  // address_1 cites the Seed's request and the address-point page it took the unit from
  const reqOf = (name) => one.r.relationships.filter((x) => x.from === name && x.type.endsWith('_has_source_http_request')).map((x) => one.e[x.to]);
  assert.ok(reqOf('address_1').some((q) => q.url === PREQ.url));
  assert.equal(one.e.property.ownership_estate_type, 'Condominium');
  assert.equal(one.stats.condo_estate_held_no_unit, undefined);
  // several units at the street address: units exist, just not which is this parcel's: no address, the estate is kept
  const several = run([pt('B'), pt('C')]);
  assert.equal(several.t.property_has_address, undefined);
  assert.equal(several.stats.address_point_units_several, 1);
  assert.equal(several.e.property.ownership_estate_type, 'Condominium');
  assert.equal(several.stats.condo_estate_held_no_unit, undefined);
  // a capture for another property is refused
  assert.throws(() => buildGroup({ key: '0007778', reids: ['0007778'], seed: desc }, null, { parcel_identifier: '0007778', cards: [c1], bills: [], roll_2023: [], roll_2019: [], qualified_sales: [] }, URLS, {}, null, null, null, { parcel_identifier: 'X', points: [] }), /is for X/);
});

test('a non-residential condo unit (property_type Unit) with no unit anywhere still gets no address; its estate is kept', () => {
  const c1 = card({ owner1: 'EXAMPLE LLC', mail1: 'PO BOX 1', mail3: 'CARY NC 27513', reid: '0007779', card: '1', cards: '1', stnum: '20', stname: 'SAMPLE', stype: 'CT', city: 'CAR', zip: '27513', pin: '0123.45 67 8901 006', landClass: 'O', typeUse: '48', bldg: '150000', land: '0' });
  const desc = { kind: 'account', parcel_identifier: '0123678902', request_identifier: '0007779', request: { method: 'GET', url: URLS.extract }, site: cardSite(c1) };
  const stats = {};
  const r = buildGroup({ key: '0007779', reids: ['0007779'], seed: desc }, null, { parcel_identifier: '0007779', cards: [c1], bills: [], roll_2023: [], roll_2019: [], qualified_sales: [] }, URLS, stats);
  const e = byName(r); const t = types(r);
  assert.equal(e.property.property_type, 'Unit');
  assert.equal(e.property.ownership_estate_type, 'Condominium');
  assert.equal(t.property_has_address, undefined);
  assert.equal(stats.address_repair_reason_UNIT_REQUIRED_NOT_FOUND, 1);
  assert.equal(stats.condo_estate_held_no_unit, undefined);
});

test('vacant land: no transfer, no owner without a transfer; unimproved land with no house number is a LandParcel with a numberless address', () => {
  const hub = hubRow({ PIN_NUM: '0000000003', REID: '0000003', LAND_CLASS_DECODE: 'Vacant', LAND_VAL: '50000', TOTAL_VALUE_ASSD: '50000', DEED_ACRES: '12.5', SITE_ADDRESS: '0 SAMPLE RD', STNUM: '0', STNAME: 'SAMPLE', STYPE: 'RD' });
  const stats = {};
  const r = buildGroup(gisProp('0000000003', '0000003', hub), { parcel_identifier: '0000000003', hub: [hub], layer: [], features: [] }, null, URLS, stats);
  const e = byName(r); const t = types(r);
  // lexicon #238: VacantLand is deprecated; unimproved vacant land is a LandParcel, build_status keeps VacantLand
  assert.equal(e.property.property_type, 'LandParcel');
  assert.equal(e.property.build_status, 'VacantLand');
  assert.equal(e.lot.lot_type, 'GreaterThanOneQuarterAcre');
  assert.equal(t.property_has_sales_history, undefined);
  assert.equal(t.property_has_address, 1);
  assert.equal(e.address_1.street_number, null); assert.equal(e.address_1.street_name, 'SAMPLE');
  assert.equal(stats.address_option_a_land_no_house_number, 1);
  assert.equal(t.property_has_location, 1);
});

test('vacant or HOA land is a LandParcel only when unimproved; a vacant-classed parcel with a building keeps its type', () => {
  const g = (o) => classifyGis({ LAND_CLASS_DECODE: '', TYPE_USE_DECODE: '', DESIGN_STYLE_DECODE: '', BLDG_VAL: '0', ...o });
  assert.deepEqual([g({ LAND_CLASS_DECODE: 'HOA' }).property_type, g({ LAND_CLASS_DECODE: 'HOA' }).property_usage_type], ['LandParcel', 'ResidentialCommonElementsAreas']);
  assert.equal(g({ LAND_CLASS_DECODE: 'Vacant' }).property_type, 'LandParcel');
  assert.equal(g({ LAND_CLASS_DECODE: 'Vacant' }).build_status, 'VacantLand');
  assert.equal(g({ LAND_CLASS_DECODE: 'Vacant', BLDG_VAL: '5000' }).property_type, 'VacantLand');
  assert.equal(g({ LAND_CLASS_DECODE: 'HOA', BLDG_VAL: '5000' }).property_type, 'ResidentialCommonElementsAreas');
});

test('a street-type word the shared rules keep in the name (CRSG) agrees with the source parts STNAME + STYPE', () => {
  const hub = hubRow({ PIN_NUM: '0000000006', REID: '0000006', LAND_CLASS_DECODE: 'Residential', TYPE_USE_DECODE: 'SINGLFAM', BLDG_VAL: '300000',
    SITE_ADDRESS: '8920 SAMPLE RIDGE CRSG', STNUM: '8920', STNAME: 'SAMPLE RIDGE', STYPE: 'CRSG', CITY_DECODE: 'KNIGHTDALE', ZIPNUM: '27545' });
  const stats = {};
  const r = buildGroup(gisProp('0000000006', '0000006', hub), { parcel_identifier: '0000000006', hub: [hub], layer: [], features: [] }, null, URLS, stats);
  const e = byName(r);
  assert.equal(types(r).property_has_address, 1);
  assert.deepEqual([e.address_1.street_number, e.address_1.street_name, e.address_1.street_suffix_type], ['8920', 'SAMPLE RIDGE CRSG', null]);
  assert.equal(stats.address_repair_disagrees_with_source_parts, undefined);
});

test('option A: a LandParcel situs with a street but no house number keeps its address, street_number null', () => {
  const hub = hubRow({ PIN_NUM: '0000000005', REID: '0000005', LAND_CLASS_DECODE: 'Commercial', TYPE_USE_DECODE: 'WAREHSE', BLDG_VAL: '1000', SITE_ADDRESS: '0 SAMPLE RD', STNUM: '0', STNAME: 'SAMPLE', STYPE: 'RD', CITY_DECODE: 'CARY', ZIPNUM: '27511' });
  const stats = {};
  const r = buildGroup(gisProp('0000000005', '0000005', hub), { parcel_identifier: '0000000005', hub: [hub], layer: [], features: [] }, null, URLS, stats);
  const e = byName(r); const t = types(r);
  assert.equal(e.property.property_type, 'LandParcel');
  assert.equal(t.property_has_address, 1);
  assert.equal(stats.address_option_a_land_no_house_number, 1);
  assert.equal(e.address_1.street_number, null); assert.equal(e.address_1.street_name, 'SAMPLE'); assert.equal(e.address_1.street_suffix_type, 'Rd');
  assert.equal(e.address_1.city_name, 'CARY'); assert.equal(e.address_1.postal_code, '27511');
});

test('mailing address lines: PO box, care-of and foreign lines are not written, and counted', () => {
  const stats = {};
  assert.equal(mailingOfLines([{ text: 'PO BOX 1', at: [] }, { text: 'RALEIGH NC 27601', at: [] }], stats), null);
  assert.equal(mailingOfLines([{ text: 'C/O SAMPLE', at: [] }, { text: '1 MAIL ST', at: [] }, { text: 'CARY NC 27511', at: [] }], stats), null);
  assert.equal(mailingOfLines([{ text: '1 MAIL ST', at: [] }, { text: 'TORONTO ON M5V 1A1', at: [] }], stats), null);
  assert.deepEqual(stats, { mailing_address_not_written_NO_HOUSE_NUMBER: 1, mailing_address_not_written_SEVERAL_LINES: 1, mailing_address_not_written_NO_CITY_STATE_ZIP_LINE: 1 });
  const m = mailingOfLines([{ text: '9 SAMPLE AVE APT 2', at: [] }, { text: 'DURHAM NC 27701-1234', at: [] }], stats);
  assert.equal(m.fields.unit_identifier, '2'); assert.equal(m.fields.plus_four_postal_code, '1234'); assert.equal(m.fields.city_name, 'DURHAM');
});

test('commercial parcel with a company owner, and an address the split would misread is not written', () => {
  const hub = hubRow({ PIN_NUM: '0000000004', REID: '0000004', OWNER: 'EXAMPLE PROPERTIES LLC', DEED_BOOK: '010000', DEED_PAGE: '00001', DEED_DATE: '2010/01/15 00:00:00+00', TYPE_USE_DECODE: 'OFC GROSS', LAND_CLASS_DECODE: 'Commercial', BLDG_VAL: '900000', SITE_ADDRESS: '300 WEST SAMPLE RIDGE RD', STNUM: '300', STNAME: 'WEST SAMPLE RIDGE', STYPE: 'RD' });
  const stats = {};
  const r = buildGroup(gisProp('0000000004', '0000004', hub), { parcel_identifier: '0000000004', hub: [hub], layer: [], features: [] }, null, URLS, stats);
  const e = byName(r); const t = types(r);
  assert.equal(e.property.property_usage_type, 'OfficeBuilding');
  assert.equal(e.company_1.name, 'EXAMPLE PROPERTIES LLC');
  assert.equal(t.sales_history_has_deed, 1);
  assert.equal(t.property_has_address, undefined);
  assert.equal(stats.address_repair_disagrees_with_source_parts, 1);
});

test("the source's own unit field (STMISC) is taken when the situs text has none and the rest agrees; codes that are not units still refuse", () => {
  const site = (o, pin) => {
    const hub = hubRow({ PIN_NUM: pin, REID: pin.slice(3), LAND_CLASS_DECODE: 'Commercial', BLDG_VAL: '100000', TYPE_USE_DECODE: 'OFC GROSS', CITY_DECODE: 'CARY', ZIPNUM: '27511',
      SITE_ADDRESS: '100 SAMPLE CIR', STNUM: '100', STNAME: 'SAMPLE', STYPE: 'CIR', ...o });
    const stats = {};
    const r = buildGroup(gisProp(pin, pin.slice(3), hub), { parcel_identifier: pin, hub: [hub], layer: [], features: [] }, null, URLS, stats);
    return { e: byName(r), t: types(r), stats };
  };
  for (const unit of ['2', 'D', '12B']) {
    const { e, t, stats } = site({ STMISC: unit }, '0000000041');
    assert.equal(t.property_has_address, 1, unit);
    assert.equal(e.address_1.unit_identifier, unit);
    assert.equal(e.address_1.street_number, '100'); assert.equal(e.address_1.street_name, 'SAMPLE');
    assert.equal(stats.address_unit_from_source_parts, 1);
  }
  // MC (a condominium's master card) and E (a post-direction) are not unit values: refused as before
  for (const code of ['MC', 'E']) {
    const { t, stats } = site({ STMISC: code }, '0000000042');
    assert.equal(t.property_has_address, undefined, code);
    assert.equal(stats.address_repair_disagrees_with_source_parts, 1, code);
  }
  // the unit is taken only with the rest of the address agreeing: a different house number still refuses
  const other = site({ STMISC: '2', STNUM: '102' }, '0000000043');
  assert.equal(other.t.property_has_address, undefined);
  assert.equal(other.stats.address_repair_disagrees_with_source_parts, 1);
  // a situs with its own unit that differs from STMISC still refuses (the situs is not overwritten)
  const diff = site({ STMISC: '2', SITE_ADDRESS: '100 SAMPLE CIR UNIT 3' }, '0000000044');
  assert.equal(diff.t.property_has_address, undefined);
});

test('multi-building account: heated area and units summed over the cards', () => {
  const base = { reid: '0008888', cards: '2', stnum: '5', stname: 'SAMPLE', stype: 'AVE', city: 'CAR', zip: '27513', pin: '0123.45 67 0000 000', landClass: 'C', typeUse: '48', bldg: '800000', land: '200000', acres: '1.5' };
  const cards = [card({ ...base, card: '2', heated: '3000', units: '2' }), card({ ...base, card: '1', heated: '5000', units: '3', yearBuilt: '1988' })];
  const desc = { kind: 'account', parcel_identifier: '0123670000', request_identifier: '0008888', request: { method: 'GET', url: URLS.extract }, site: cardSite(cards[1]) };
  const r = buildGroup({ key: '0008888', reids: ['0008888'], seed: desc }, null, { parcel_identifier: '0008888', cards, bills: [], roll_2023: [], roll_2019: [], qualified_sales: [] }, URLS);
  const e = byName(r);
  assert.equal(e.property.livable_floor_area, '8000');
  assert.equal(e.property.number_of_units, 5);
  assert.equal(e.property.property_structure_built_year, 1988);
  assert.equal(e.tax_1.property_assessed_value_amount, 1000000);
  assert.equal(e.lot.lot_size_acre, 1.5);
});

test('one building card: structure, utility and the bathrooms of one dwelling, from the card codes', () => {
  const hub = hubRow({ PIN_NUM: '0000000031', REID: '0000031', TYPE_USE_DECODE: 'SINGLFAM', DESIGN_STYLE_DECODE: 'Ranch', BLDG_VAL: '200000', STNUM: '31', STNAME: 'TESTING', STYPE: 'LN', SITE_ADDRESS: '31 TESTING LN', CITY_DECODE: 'CARY', ZIPNUM: '27511' });
  const c = card({ reid: '0000031', card: '1', cards: '1', typeUse: '01', yearBuilt: '1995', heated: '1800', storyHeight: 'C', style: 'G', foundation: 'A', extWall: 'Z', heat: 'K', air: 'B', bath: 'D', utilities: 'ALL', bathFixtures: '0' });
  const stats = {};
  const r = buildGroup(gisProp('0000000031', '0000031', hub), { parcel_identifier: '0000000031', hub: [hub], layer: [], features: [] },
    { parcel_identifier: '0000000031', cards: [c], bills: [], roll_2023: [], roll_2019: [], qualified_sales: [] }, URLS, stats);
  const e = byName(r); const t = types(r);
  assert.equal(e.structure.number_of_stories, 2);
  assert.equal(e.structure.architectural_style_type, 'Ranch');
  assert.equal(e.structure.foundation_type, 'Full Basement');
  assert.equal(e.structure.exterior_wall_material_primary, 'Vinyl Siding');
  assert.equal(e.structure.primary_framing_material, null);
  assert.equal(e.structure.number_of_buildings, 1);
  assert.equal(e.utility.heating_system_type, 'HeatPump');
  assert.equal(e.utility.cooling_system_type, 'CentralAir');
  assert.equal(e.utility.water_source_type, 'Public');
  assert.equal(e.utility.sewer_type, 'Public');
  assert.equal(e.utility.public_utility_type, null); // ALL: several utilities, no one value
  assert.equal(t.property_has_layout, 3);
  assert.deepEqual(r.entities.filter((x) => x.name.startsWith('layout_')).map((x) => [x.obj.space_type, x.obj.space_type_index]),
    [['Full Bathroom', '1'], ['Full Bathroom', '2'], ['Half Bathroom / Powder Room', '3']]);
  assert.deepEqual(reqOf(r, 'structure'), { method: 'GET', url: URLS.extract }); // card records carry the extract download
});

test('building codes that name no single lexicon value stay null and are counted', () => {
  const hub = hubRow({ PIN_NUM: '0000000032', REID: '0000032', TYPE_USE_DECODE: 'SINGLFAM', BLDG_VAL: '1' });
  const c = card({ reid: '0000032', card: '1', typeUse: '01', yearBuilt: '1970', storyHeight: 'H', foundation: 'D', extWall: 'D', heat: 'J', air: 'H', bath: 'G', utilities: 'E' });
  const stats = {};
  const r = buildGroup(gisProp('0000000032', '0000032', hub), { parcel_identifier: '0000000032', hub: [hub], layer: [], features: [] },
    { parcel_identifier: '0000000032', cards: [c], bills: [], roll_2023: [], roll_2019: [], qualified_sales: [] }, URLS, stats);
  const e = byName(r);
  for (const k of ['number_of_stories', 'foundation_type', 'exterior_wall_material_primary', 'primary_framing_material']) assert.equal(e.structure[k] ?? null, null, k);
  assert.equal(e.utility.heating_system_type, null);
  assert.equal(e.utility.public_utility_type, 'ElectricityAvailable');
  assert.equal(e.utility.water_source_type, null); // electric only: no public water or sewer named
  assert.equal(types(r).property_has_layout, undefined); // G LIMITED PLBG: no rooms
  assert.equal(stats.story_height_unmapped_H, 1);
  assert.equal(stats.foundation_unmapped_D, 1);
  assert.equal(stats.exterior_wall_unmapped_D, 1);
});

test('several building cards: one Building layout each, with its structure, utility and rooms', () => {
  const base = { reid: '0008899', cards: '2', stnum: '7', stname: 'SAMPLE', stype: 'AVE', city: 'CAR', zip: '27513', pin: '0123.45 67 0009 000', bldg: '300000', land: '100000' };
  const cards = [card({ ...base, card: '1', typeUse: '01', yearBuilt: '1950', heated: '1400', storyHeight: 'A', extWall: 'A', heat: 'A', air: 'A', bath: 'A' }),
    card({ ...base, card: '2', typeUse: '72', yearBuilt: '2001', heated: '900', storyHeight: 'A', extWall: 'O', heat: 'D', bath: 'B' })];
  const desc = { kind: 'account', parcel_identifier: '0123670009', request_identifier: '0008899', request: { method: 'GET', url: URLS.extract }, site: cardSite(cards[0]) };
  const r = buildGroup({ key: '0008899', reids: ['0008899'], seed: desc }, null, { parcel_identifier: '0008899', cards, bills: [], roll_2023: [], roll_2019: [], qualified_sales: [] }, URLS);
  const e = byName(r); const t = types(r);
  assert.equal(t.property_has_structure, undefined);
  assert.equal(t.property_has_layout, 2);
  assert.equal(t.layout_has_structure, 2);
  assert.equal(t.layout_has_utility, 2);
  assert.equal(t.layout_has_layout, 3); // 1 bath + 1 1/2 bath
  const b1 = r.entities.find((x) => x.obj.space_type === 'Building' && x.obj.building_number === 1).obj;
  assert.deepEqual([b1.built_year, b1.heated_area_sq_ft, b1.space_type_index], [1950, 1400, '1']);
  assert.equal(e.structure_1.primary_framing_material, 'Wood Frame');
  assert.equal(e.structure_2.exterior_wall_material_primary, 'Metal Siding');
  assert.equal(e.utility_2.heating_system_type, 'Electric');
  assert.deepEqual(r.entities.filter((x) => /^2\.\d$/.test(x.obj.space_type_index ?? '')).map((x) => x.obj.space_type), ['Full Bathroom', 'Half Bathroom / Powder Room']);
});

test('handler: reads the captures through ctx and writes entities and relationships', async () => {
  const hub = hubRow({ PIN_NUM: '0000000005', REID: '0000005', LAND_CLASS_DECODE: 'Vacant', SITE_ADDRESS: '7 SAMPLE WAY', STNUM: '7', STNAME: 'SAMPLE', STYPE: 'WAY', CITY_DECODE: 'APEX', ZIPNUM: '27502' });
  const prop = gisProp('0000000005', '0000005', hub);
  const files = { [GIS]: { parcel_identifier: '0000000005', hub: [hub], layer: [], features: [] }, [CAMA]: { parcel_identifier: '0000000005', cards: [], bills: [], roll_2023: [], roll_2019: [], qualified_sales: [] } };
  const out = {}; const rels = [];
  const ctx = {
    input: { parcel: { parcel_identifier: '0000000005' }, source_http_request: prop.seed.request, captures: { captures: [{ name: GIS }, { name: CAMA }], provenance: { [CAMA]: { files: Object.fromEntries(Object.entries(URLS).map(([k, v]) => [k, { request_url: v }])) } }, property: prop } },
    readCapture: async (n) => JSON.stringify(files[n]),
    writeJson: async (n, o) => { out[n] = o; },
    writeRelationship: async (r) => { rels.push(r); },
  };
  await handler(ctx);
  assert.ok(out.property && out.address_1);
  assert.ok(rels.some((r) => r.type === 'property_has_parcel' && r.to === 'parcel'));
  assert.ok(rels.some((r) => r.type === 'parcel_has_source_http_request' && r.from === 'parcel' && out[r.to]));
  ctx.input.parcel = { parcel_identifier: 'other' };
  await assert.rejects(handler(ctx), /not other/);
});

test('geometry: the published boundary is written verbatim (but for the request fields); a raw feature only without one', async () => {
  const hub = hubRow({ PIN_NUM: '0000000006', REID: '0000006', LAND_CLASS_DECODE: 'Vacant', SITE_ADDRESS: '6 SAMPLE WAY', CITY_DECODE: 'APEX', ZIPNUM: '27502' });
  const geometry = [{ source_http_request: layerPageRequest(0), request_identifier: '0000000006', polygon: [{ latitude: 35.1, longitude: -78.1 }, { latitude: 35.2, longitude: -78.1 }, { latitude: 35.2, longitude: -78.2 }, { latitude: 35.1, longitude: -78.1 }], latitude: null, longitude: null }];
  const files = { [GIS]: { parcel_identifier: '0000000006', hub: [hub], layer: [], features: [] }, [CAMA]: null, [REG]: { parcel_identifier: '0000000006', geometry } };
  const out = {}; const rels = [];
  const ctx = {
    input: { parcel: { parcel_identifier: '0000000006' }, captures: { captures: [{ name: GIS }, { name: REG }], provenance: {}, property: gisProp('0000000006', '0000006', hub) } },
    readCapture: async (n) => JSON.stringify(files[n]),
    writeJson: async (n, o) => { out[n] = o; },
    writeRelationship: async (r) => { rels.push(r); },
  };
  await handler(ctx);
  // lexicon #225: request_identifier dropped, source_http_request a link
  const { source_http_request: geoReq, request_identifier, ...geoFields } = geometry[0];
  assert.deepEqual(out.geometry_1, geoFields);
  assert.ok(rels.some((r) => r.type === 'geometry_has_source_http_request' && r.from === 'geometry_1' && JSON.stringify(out[r.to]) === JSON.stringify(geoReq)));
  assert.ok(rels.some((r) => r.type === 'parcel_has_geometry' && r.from === 'parcel' && r.to === 'geometry_1'));
  // The published boundary wins over a captured feature, which is not added next to it.
  const feature = { source_url: `${LAYER}?where=PIN_NUM%3D'0000000006'&f=geojson`, feature: { type: 'Feature', properties: hub, geometry: { type: 'Polygon', coordinates: [[[-78.3, 35.3], [-78.3, 35.4], [-78.4, 35.4], [-78.3, 35.3]]] } } };
  const stats = {};
  const r = buildGroup(gisProp('0000000006', '0000006', hub), { parcel_identifier: '0000000006', hub: [hub], layer: [], features: [feature] }, null, URLS, stats, files[REG]);
  const geos = r.entities.filter((e) => e.name.startsWith('geometry_'));
  assert.deepEqual(geos.map((e) => e.obj), [geoFields]);
  assert.equal(stats.geometry_raw_feature_skipped, 1);
  // no published boundary: the captured feature
  const r2 = buildGroup(gisProp('0000000006', '0000006', hub), { parcel_identifier: '0000000006', hub: [hub], layer: [], features: [feature] }, null, URLS, {}, { parcel_identifier: '0000000006', geometry: [] });
  const g2 = r2.entities.filter((e) => e.name.startsWith('geometry_'));
  assert.equal(g2.length, 1);
  assert.notDeepEqual(g2[0].obj, geoFields);
});

// ---------------------------------------------------------------- map: recording what each field was read from
// A stand-in for elephant-cli's ctx.map: reads the value at the keys and remembers the call.
function recorder(caps) {
  const calls = [];
  const map = (capture, keys, target) => {
    calls.push({ capture, keys, ...target });
    return keys.reduce((node, k) => (node == null ? undefined : node[k]), caps[capture]);
  };
  return { map, calls };
}
const recorded = (calls, entity, field) => calls.filter((x) => x.entity === entity && x.field === field).map((x) => [x.capture, ...x.keys].join('.'));
function residential() {
  const hub = hubRow({
    PIN_NUM: '0000000002', REID: '0000002', OWNER: 'SAMPLE, ALEX QUINN', ADDR1: '1 MAIL ST', ADDR2: 'CARY NC 27511', DEED_BOOK: '012345', DEED_PAGE: '00678',
    DEED_DATE: '2021/05/04 00:00:00+00', SALE_DATE: '2021/05/04 00:00:00+00', TOTSALPRICE: '450000', DEED_ACRES: '0.3', SHAPEAREA: '13000.4',
    BLDG_VAL: '300000', LAND_VAL: '100000', TOTAL_VALUE_ASSD: '400000', HEATEDAREA: '2100', YEAR_BUILT: '1999', TOTUNITS: '1', TYPE_USE_DECODE: 'SINGLFAM',
    LAND_CLASS_DECODE: 'Residential Less Than 10 Acres', DESIGN_STYLE_DECODE: 'Ranch', PROPDESC: 'LO1 SAMPLE SUB', SITE_ADDRESS: '200 TESTING LN',
    STNUM: '200', STNAME: 'TESTING', STYPE: 'LN', CITY_DECODE: 'CARY', ZIPNUM: '27511',
  });
  const gis = { parcel_identifier: '0000000002', hub: [hub], layer: [], features: [] };
  const cama = {
    parcel_identifier: '0000000002',
    cards: [card({ reid: '0000002', card: '1', landSaleDate: '2015-02-01', landSalePrice: '90000' })],
    bills: [bill({ account: '0000000002', tax_year: '2025', year_for: '2025', reid: '0000002' }),
      bill({ account: '0000000002', tax_year: '2026', year_for: '2026', billing_type: '000000', reid: '0000002', building_value: '300000', land_value: '100000', total_real_value: '400000', net_billable_value: '400000', total_billed: '000003650.25' })],
    roll_2023: [{ reid: '0000002', card: '01', bldg_value: '250000', land_value: '80000', total_sale_price: '450000', total_sale_date: '44320', land_sale_price: '0', land_sale_date: '', deed_book: '12345', deed_page: '678', deed_date: '44320' }],
    roll_2019: [{ reid: '0000002', card: '01', bldg_value: '200000', land_value: '60000', total_sale_price: '310000', total_sale_date: '41000', land_sale_price: '', land_sale_date: '', deed_book: '9000', deed_page: '12', deed_date: '41000' }],
    qualified_sales: [{ REID: '0000002', SALE_DATE: '44000', SALE_PRICE: '440000', SALE_DEED_BOOK: '012000', SALE_DEED_PAGE: '00600' }],
  };
  const reg = { parcel_identifier: '0000000002', geometry: [{ request_identifier: '0000000002', polygon: [{ latitude: 35.1, longitude: -78.1 }, { latitude: 35.2, longitude: -78.1 }, { latitude: 35.1, longitude: -78.1 }] }] };
  return { prop: gisProp('0000000002', '0000002', hub), gis, cama, reg };
}

test('map: recording changes no entity, value or relationship', () => {
  const { prop, gis, cama, reg } = residential();
  const plain = buildGroup(prop, structuredClone(gis), structuredClone(cama), URLS, {}, structuredClone(reg));
  const { map, calls } = recorder({ [GIS]: gis, [CAMA]: cama, [REG]: reg });
  const mapped = buildGroup(prop, gis, cama, URLS, {}, reg, null, map);
  assert.deepEqual(mapped, plain);
  assert.ok(calls.length > 0);
});

test('map: each filled field is recorded from the keys of the capture it was read from', () => {
  const { prop, gis, cama, reg } = residential();
  const caps = { [GIS]: gis, [CAMA]: cama, [REG]: reg };
  const { map, calls } = recorder(caps);
  const r = buildGroup(prop, gis, cama, URLS, {}, reg, null, map);
  const e = byName(r);
  // the Seed's identifier and site address, from the columns the Seed is made of (it is exactly what they give here)
  assert.deepEqual(recorded(calls, 'property', 'parcel_identifier'), ['gis-parcels.hub.0.PIN_NUM']);
  assert.deepEqual(recorded(calls, 'address_1', 'street_name'), ['gis-parcels.hub.0.SITE_ADDRESS', 'gis-parcels.hub.0.STNAME']);
  assert.deepEqual(recorded(calls, 'address_1', 'postal_code'), ['gis-parcels.hub.0.ZIPNUM']); // SITE_ADDRESS holds no ZIP
  assert.deepEqual(recorded(calls, 'address_1', 'state_code'), []); // fixed
  assert.deepEqual(recorded(calls, 'property', 'livable_floor_area'), ['gis-parcels.hub.0.HEATEDAREA']);
  assert.deepEqual(recorded(calls, 'property', 'property_usage_type'), ['gis-parcels.hub.0.TYPE_USE_DECODE', 'gis-parcels.hub.0.LAND_CLASS_DECODE']);
  assert.deepEqual(recorded(calls, 'lot', 'lot_area_sqft'), ['gis-parcels.hub.0.SHAPEAREA']); // SHAPE.AREA: not in the row
  assert.deepEqual(recorded(calls, 'structure', 'architectural_style_type'), ['gis-parcels.hub.0.DESIGN_STYLE_DECODE']);
  assert.deepEqual(recorded(calls, 'structure', 'attachment_type'), []); // null
  assert.deepEqual(recorded(calls, 'geometry_1', 'polygon'), ['registered-seeds.geometry.0.polygon']);
  assert.deepEqual(recorded(calls, 'person_1', 'last_name'), ['gis-parcels.hub.0.OWNER']);
  assert.deepEqual(recorded(calls, 'mailing_address_1', 'street_name'), ['gis-parcels.hub.0.ADDR1']);
  assert.deepEqual(recorded(calls, 'mailing_address_1', 'postal_code'), ['gis-parcels.hub.0.ADDR2']);
  // the 2026 bill: one fixed-width line, so every field is recorded from the line
  const bill26 = Object.entries(e).find(([n, o]) => n.startsWith('tax_') && o.tax_year === 2026)[0];
  assert.deepEqual(recorded(calls, bill26, 'yearly_tax_amount'), ['cama.bills.1']);
  const roll23 = Object.entries(e).find(([n, o]) => n.startsWith('tax_') && o.tax_year === 2023)[0];
  assert.deepEqual(recorded(calls, roll23, 'property_assessed_value_amount'), ['cama.roll_2023.0.bldg_value', 'cama.roll_2023.0.land_value']);
  const sale = (d) => Object.entries(e).find(([n, o]) => n.startsWith('sales_history_') && o.ownership_transfer_date === d)[0];
  assert.deepEqual(recorded(calls, sale('2021-05-04'), 'ownership_transfer_date'), ['gis-parcels.hub.0.SALE_DATE']);
  assert.deepEqual(recorded(calls, sale('2020-06-18'), 'purchase_price_amount'), ['cama.qualified_sales.0.SALE_PRICE']);
  assert.deepEqual(recorded(calls, sale('2015-02-01'), 'ownership_transfer_date'), ['cama.cards.0']);
  // every call names a written entity, a field it filled, its class, and keys that hold a value
  for (const x of calls) {
    assert.ok(e[x.entity] && e[x.entity][x.field] != null, `${x.entity}.${x.field}`);
    assert.ok(x.keys.reduce((node, k) => node[k], caps[x.capture]) != null, x.keys.join('.'));
  }
  assert.equal(calls.find((x) => x.entity === 'mailing_address_1').class, 'normalized_address');
  assert.equal(calls.find((x) => x.entity === 'address_1').class, 'normalized_address');
  assert.equal(calls.find((x) => x.entity === 'geometry_1').class, 'geometry');
});

test('map: an account with no GIS row is recorded from its card lines (summed fields from every card)', () => {
  const base = { reid: '0008888', cards: '2', stnum: '5', stname: 'SAMPLE', stype: 'AVE', city: 'CAR', zip: '27513', pin: '0123.45 67 0000 000', landClass: 'C', typeUse: '48', bldg: '800000', land: '200000', acres: '1.5' };
  const cards = [card({ ...base, card: '2', heated: '3000', units: '2' }), card({ ...base, card: '1', heated: '5000', units: '3', yearBuilt: '1988' })];
  const desc = { kind: 'account', parcel_identifier: '0123670000', request_identifier: '0008888', request: { method: 'GET', url: URLS.extract }, site: cardSite(cards[1]) };
  const cama = { parcel_identifier: '0008888', cards, bills: [], roll_2023: [], roll_2019: [], qualified_sales: [] };
  const { map, calls } = recorder({ [CAMA]: cama });
  buildGroup({ key: '0008888', reids: ['0008888'], seed: desc }, null, cama, URLS, {}, null, null, map);
  assert.deepEqual(recorded(calls, 'property', 'property_structure_built_year'), ['cama.cards.1']); // card 1 is the second line
  assert.deepEqual(recorded(calls, 'property', 'livable_floor_area'), ['cama.cards.1', 'cama.cards.0']);
  assert.deepEqual(recorded(calls, 'lot', 'lot_size_acre'), ['cama.cards.1']);
  assert.deepEqual(recorded(calls, 'property', 'parcel_identifier'), ['cama.cards.1']);
});

test('map: a registered Seed that differs from today\'s row is not credited to the row\'s Seed columns', () => {
  const { prop, gis, cama } = residential();
  prop.seed = { ...prop.seed, site: { ...prop.seed.site, municipality_name: 'MORRISVILLE' } };
  const { map, calls } = recorder({ [GIS]: gis, [CAMA]: cama });
  const e = byName(buildGroup(prop, gis, cama, URLS, {}, null, null, map));
  assert.ok(e.address_1);
  // only the row's own parts address_1 was checked against, not the Seed's columns
  assert.deepEqual(calls.filter((x) => x.entity === 'address_1').map((x) => x.keys.join('.')), ['hub.0.STNUM', 'hub.0.STNAME']);
  assert.deepEqual(recorded(calls, 'property', 'parcel_identifier'), ['gis-parcels.hub.0.PIN_NUM']);
});

test('handler(ctx): records through ctx.map when elephant-cli offers it', async () => {
  const { prop, gis, cama } = residential();
  const files = { [GIS]: gis, [CAMA]: cama };
  const calls = [];
  await handler({
    input: { parcel: { parcel_identifier: '0000000002' }, source_http_request: prop.seed.request, captures: { captures: [{ name: GIS }, { name: CAMA }], provenance: {}, property: prop } },
    readCapture: async (n) => JSON.stringify(files[n]), writeJson: async () => {}, writeRelationship: async () => {},
    map: (capture, keys, target) => calls.push({ capture, keys, target }),
  });
  assert.ok(calls.some((x) => x.target.entity === 'property' && x.target.field === 'livable_floor_area'));
});

test('Seedless County #240: an account identified by its REID writes the REID and credits the card line', () => {
  const c1 = card({ owner1: 'EXAMPLE TRUST', mail1: 'PO BOX 1', mail3: 'RALEIGH NC 27601', reid: '0007266', card: '1', cards: '1', stnum: '12', stname: 'SAMPLE', stype: 'CT', stmisc: '204', city: 'RAL', zip: '27601', pin: '0795.66 88 94 000', landClass: 'N', typeUse: '01', bldg: '150000', land: '0', heated: '900', yearBuilt: '2005', desc: 'UNIT 204 SAMPLE CONDOS' });
  const desc = { kind: 'account', parcel_identifier: '0007266', request_identifier: '0007266', request: { method: 'GET', url: URLS.extract }, site: cardSite(c1) };
  const cama = { parcel_identifier: '0007266', cards: [c1], bills: [], roll_2023: [], roll_2019: [], qualified_sales: [] };
  const r = buildGroup({ key: '0007266', reids: ['0007266'], seed: desc }, null, cama, URLS);
  assert.equal(byName(r).property.parcel_identifier, '0007266');
  assert.deepEqual(seedColumns(desc, null, [c1], cama).pid, [[cama.cards, 0]]);
});
