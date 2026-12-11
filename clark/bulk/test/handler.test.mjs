import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildGroup, classify, lastSale, outerRings, pageDate, primary, seedAddress, seedFiles, siteAddress, requestOf, handler } from '../handler.js';
import { POLY_LAYER, ROLL_LAYER, pageUrl, detailUrl, polygonRow, rollRow, cwSquare, detailPage, NO_RECORD_PAGE } from './fixtures.mjs';

const APN = '99900000001';
const poly = (v, g) => ({ parcel_identifier: APN, request_url: pageUrl(POLY_LAYER, 0), ...polygonRow(APN, 7, v), ...(g ? { geometry: g } : {}) });
const roll = (v, oid = 9) => ({ parcel_identifier: APN, request_url: pageUrl(ROLL_LAYER, 2000), ...rollRow(APN, oid, v) });
const prop = (extra = {}) => ({ key: APN, seed: { parcel_identifier: APN, request: requestOf(pageUrl(POLY_LAYER, 0)), ...extra } });
const seedAddr = { unnormalized_address: '123 EXAMPLE ST, LAS VEGAS, NV 89101', state_code: 'NV', country_code: 'US', city_name: 'LAS VEGAS', postal_code: '89101' };
const named = (g, n) => g.entities.find((e) => e.name === n)?.obj;
const rels = (g, t) => g.relationships.filter((r) => r.type === t);

test('classify: Label_Class type / usage, improvement value decides build status', () => {
  assert.deepEqual(classify({ Label_Class: 703 }, { improvedValue: 10 }), { property_type: 'LandParcel', build_status: 'Improved' });
  assert.deepEqual(classify({ Label_Class: 703 }, { improvedValue: 0 }), { property_type: 'VacantLand', build_status: 'VacantLand' });
  assert.deepEqual(classify({ Label_Class: 707 }, { improvedValue: 5 }), { property_type: 'Condominium', property_usage_type: 'Residential', build_status: 'Improved' });
  assert.deepEqual(classify({ Label_Class: 725 }, null), { property_type: 'LandParcel' });
  const stats = {};
  classify({ Label_Class: 999 }, null, stats);
  assert.equal(stats.label_class_unmapped_999, 1);
});

test('primary roll row: primary parcel and owner flags first', () => {
  const a = roll({ primaryParcelFlag: 'N', isPrimary: 'Y' }, 1), b = roll({ primaryParcelFlag: 'Y', isPrimary: 'N' }, 2), c = roll({}, 3);
  assert.equal(primary([a, b, c]), c);
  assert.equal(primary([a, b]), b);
  assert.equal(primary([]), null);
});

test('outerRings: clockwise Esri rings reversed (GeoJSON order), holes dropped', () => {
  const outer = cwSquare(-115, 36);
  const hole = [...cwSquare(-115.0004, 36.0004, 0.0002)].reverse();
  const out = outerRings({ rings: [outer, hole] });
  assert.equal(out.length, 1);
  assert.deepEqual(out[0], [...outer].reverse().map(([lon, lat]) => ({ latitude: lat, longitude: lon })));
  assert.deepEqual(outerRings(null), []);
});

test('seed address and seed files from the roll (parcels new since the publish)', () => {
  assert.deepEqual(seedAddress(rollRow(APN, 1).attributes), seedAddr);
  assert.deepEqual(seedAddress({ address: null, city: 'X', zip: '0' }), { unnormalized_address: null });
  assert.deepEqual(seedAddress({ address: '5 A ST', city: 'N. LAS VEGAS', zip: '0' }), { unnormalized_address: '5 A ST, N. LAS VEGAS, NV', state_code: 'NV', country_code: 'US' });
  const s = seedFiles({ parcel_identifier: APN, polygons: [poly()], roll: [roll()] });
  assert.deepEqual(s.parcel, { parcel_identifier: APN });
  assert.equal(s.address.unnormalized_address, seedAddr.unnormalized_address);
  assert.equal(s.request.url, `${POLY_LAYER}/query`);
  assert.throws(() => seedFiles({ parcel_identifier: APN, polygons: [], roll: [] }), /no polygon row/);
});

test('lastSale: price, month and the recording date when it falls in the sale month', () => {
  assert.deepEqual(lastSale(detailPage()), { date: '2021-03-15', price: 250000, type: 'R - Recorded Value' });
  assert.deepEqual(lastSale(detailPage({ rec: 'Jan 02 2020' })), { date: null, price: 250000, type: 'R - Recorded Value' });
  assert.equal(lastSale(detailPage({ price: '', month: '' })), null);
  assert.equal(lastSale(NO_RECORD_PAGE), null);
  assert.equal(lastSale(detailPage({ price: '0' })).price, null);
  assert.equal(pageDate('Feb 30 2021'), null);
  assert.equal(pageDate('Oct 16 2015'), '2015-10-16');
});

test('siteAddress: the Seed text split into a structured address; a condo needs a unit', () => {
  const s = siteAddress(seedAddr, { property_type: 'LandParcel' }, { method: 'GET', url: 'u' });
  assert.equal(s.street_number, '123');
  assert.equal(s.street_name, 'EXAMPLE');
  assert.equal(s.postal_code, '89101');
  assert.equal(s.source_http_request.url, 'u');
  const stats = {};
  assert.equal(siteAddress(seedAddr, { property_type: 'Condominium' }, null, stats), null);
  assert.equal(stats.address_repair_reason_UNIT_REQUIRED_NOT_FOUND, 1);
  assert.equal(siteAddress({ unnormalized_address: null }, {}, null), null);
});

test('buildGroup: County entities, every request linked once, Seed linked to its request', () => {
  const g = buildGroup(prop(), [poly()], [roll()], detailPage(), detailUrl(APN), {}, null, seedAddr);
  assert.deepEqual(named(g, 'property'), { parcel_identifier: APN, property_type: 'LandParcel', property_legal_description_text: 'TEST SUB PLAT BOOK 1 PAGE 2 LOT 3', build_status: 'Improved' });
  assert.equal(named(g, 'lot').lot_size_acre, 0.17);
  assert.equal(named(g, 'lot').lot_area_sqft, 7405);
  assert.deepEqual(named(g, 'tax_1'), { tax_year: null, property_land_amount: 20000, property_building_amount: 50000, monthly_tax_amount: null, period_start_date: null, period_end_date: null });
  assert.deepEqual(named(g, 'sales_history_1'), { ownership_transfer_date: '2021-03-15', purchase_price_amount: 250000 });
  assert.equal(named(g, 'geometry_1').polygon.length, 5);
  assert.equal(named(g, 'address_1').street_name, 'EXAMPLE');
  for (const e of g.entities) assert.ok(!('source_http_request' in e.obj) && !('request_identifier' in e.obj), e.name);
  const reqs = g.entities.filter((e) => e.name.startsWith('source_http_request_'));
  assert.equal(reqs.length, new Set(reqs.map((r) => JSON.stringify(r.obj))).size);
  assert.equal(rels(g, 'parcel_has_source_http_request').length, 1);
  assert.equal(rels(g, 'address_has_source_http_request').length, 2); // the Seed address and address_1
  assert.equal(rels(g, 'sales_history_has_source_http_request').length, 1);
  assert.deepEqual(rels(g, 'property_has_address').map((r) => r.to), ['address_1']);
});

test('buildGroup: no roll row, no page, sliver lot', () => {
  const stats = {};
  const g = buildGroup(prop(), [poly({ ASSR_ACRES: 0.00004, Label_Class: 725 })], [], null, null, stats, null, { unnormalized_address: null });
  assert.deepEqual(named(g, 'property'), { parcel_identifier: APN, property_type: 'LandParcel', property_legal_description_text: null });
  assert.equal(named(g, 'lot').lot_size_acre, 0);
  assert.equal(named(g, 'lot').lot_area_sqft, null);
  assert.equal(named(g, 'tax_1'), undefined);
  assert.equal(named(g, 'address_1'), undefined);
  assert.equal(stats.page_none, 1);
  assert.equal(stats.roll_row_none, 1);
});

test('handler: reads the row captures listed in captures.json and checks their parcel', async () => {
  const files = { 'assessor-parcels-7': JSON.stringify(poly()), 'assessor-roll-9': JSON.stringify(roll()), 'assessor-parcel-page': detailPage() };
  const captures = {
    captures: [{ name: 'assessor-parcels-7', source: 'assessor-parcels' }, { name: 'assessor-roll-9', source: 'assessor-roll' }, { name: 'assessor-parcel-page', source: 'assessor-parcel-page' }],
    provenance: { 'assessor-parcel-page': { request_url: detailUrl(APN) } },
    property: prop(),
  };
  const written = []; const relsOut = [];
  const ctx = {
    input: { captures, parcel: { parcel_identifier: APN }, address: seedAddr, source_http_request: requestOf(pageUrl(POLY_LAYER, 0)) },
    readCapture: async (n) => files[n], writeJson: async (n, o) => written.push(n), writeRelationship: async (r) => relsOut.push(r),
  };
  await handler(ctx);
  assert.ok(written.includes('sales_history_1') && written.includes('tax_1') && written.includes('geometry_1'));
  files['assessor-roll-9'] = JSON.stringify({ ...roll(), parcel_identifier: '99900000002' });
  await assert.rejects(handler(ctx), /is for 99900000002/);
  await assert.rejects(handler({ ...ctx, input: { ...ctx.input, captures: { captures: [] } } }), /not written by clark\/bulk\/split\.mjs/);
});
