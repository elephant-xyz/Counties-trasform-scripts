// node --test hillsborough/bulk/test/*.test.mjs — the County handler on synthetic captures.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { siteAddress, mailingAddress, buildGroup, linkRequests, requestKey, handler, seedFiles, trs, siteStreet, dorCode, dbfDate, epochDate, requestClassOf, documentStem, owner, homeKey,
  SALES_REQUEST, PARCELS, OWNERS, EXEMPTIONS, SALES, rollYear, isSource } from '../handler.js';
import { parcelRow, saleRecord, pageRequest, rollRequest, rollRecord, earlyRollRecord } from './fixtures.mjs';

const P0 = pageRequest(0, 1, 2001);
const meta = (over = {}) => ({ settings: { tax_year: 2026, owner_name_style: { comma: false, order: 'LAST FIRST' } }, property: { key: '153323ZZZ000000000200A', homes_at_street_address: 1 }, registered: null, ...over });
const caps = ({ row = parcelRow(), owners = [], exemptions = [], sales = [] } = {}) => ({
  [PARCELS]: [{ request: P0, rows: [row] }],
  ...(owners.length ? { [OWNERS]: [{ request: pageRequest(5, 1, 2001), rows: owners }] } : {}),
  ...(exemptions.length ? { [EXEMPTIONS]: [{ request: pageRequest(3, 1, 2001, 'OBJECTID,FOLIO,STRAP,EX_CODE,EX_DSC,EX_YEAR,EX_VALUE'), rows: exemptions }] } : {}),
  ...(sales.length ? { [SALES]: [{ request: SALES_REQUEST, rows: sales }] } : {}),
});
const byName = (g) => Object.fromEntries(g.entities.map((e) => [e.name, e.obj]));
const relsOf = (g, t) => g.relationships.filter((r) => r.type === t).map((r) => [r.from, r.to]);

test('small helpers', () => {
  assert.deepEqual(trs('153323ZZZ000000000200A'), { range: '15E', township: '33S', section: '23' });
  assert.deepEqual(trs(' '), {});
  assert.equal(siteStreet({ SITE_ADDR: '0 EGMONT KEY' }), 'EGMONT KEY');
  assert.equal(siteStreet({ SITE_ADDR: '0' }), null);
  assert.equal(siteStreet({ SITE_ADDR: '10 OAK ST' }), '10 OAK ST');
  assert.equal(dorCode('0100'), '01'); assert.equal(dorCode('8600'), '86'); assert.equal(dorCode('01'), null); assert.equal(dorCode(null), null);
  assert.equal(dbfDate('20250207'), '2025-02-07'); assert.equal(dbfDate('20250231'), null); assert.equal(dbfDate('18990101'), null); assert.equal(dbfDate(''), null);
  assert.equal(epochDate(Date.UTC(2025, 1, 7)), '2025-02-07'); assert.equal(epochDate(null), null); assert.equal(epochDate(-2208988800001), null);
  assert.equal(requestClassOf('tax_exemption_2'), 'tax_exemption'); assert.equal(requestClassOf('mailing_address_1'), 'normalized_address');
  assert.equal(requestClassOf('address_1'), 'normalized_address'); assert.equal(requestClassOf('location'), 'location');
  assert.equal(requestClassOf('tax_jurisdiction_1'), 'tax_jurisdiction'); assert.equal(requestClassOf('property'), 'property');
  assert.equal(requestClassOf('layout_12'), 'layout'); assert.equal(requestClassOf('structure_2'), 'structure');
  assert.throws(() => requestClassOf('utility_1'));
  assert.equal(rollYear('hcpa-roll-2025'), 2025); assert.equal(rollYear('hcpa-roll-25'), null); assert.equal(rollYear(SALES), null);
  assert.ok(isSource('hcpa-roll-2019')); assert.ok(isSource(PARCELS)); assert.ok(!isSource('hcpa-land'));
  assert.equal(documentStem('hcpa-parcels-0000001'), 'source_document_hcpa_parcels_0000001');
  assert.deepEqual(owner('SMITH JOHN A'), { kind: 'person', last_name: 'Smith', first_name: 'John', middle_name: 'A', suffix_name: null });
  assert.equal(owner('** CONFIDENTIAL **'), null);
});

test('seedFiles: the statewide Seed form from a layer 0 row', () => {
  const s = seedFiles(parcelRow({ SITE_ADDR: '0 EGMONT KEY', SITE_CITY: 'ST PETERSBURG', SITE_ZIP: '33715' }));
  assert.deepEqual(s.parcel, { parcel_identifier: '153323ZZZ000000000200A' });
  assert.deepEqual(s.address, { unnormalized_address: 'EGMONT KEY, ST PETERSBURG, FL 33715', county_name: 'Hillsborough', city_name: 'ST PETERSBURG', state_code: 'FL', postal_code: '33715', country_code: 'US', range: '15E', township: '33S', section: '23' });
  assert.equal(seedFiles(parcelRow({ SITE_ADDR: '0' })).address.unnormalized_address, null);
});

test('homeKey: homes only, with a house number', () => {
  assert.equal(homeKey(parcelRow()), '123||OAK|Ave||33602');
  assert.equal(homeKey(parcelRow({ DOR_C: '0000' })), null);
  assert.equal(homeKey(parcelRow({ SITE_ADDR: 'OAK AVE' })), null);
});

test('property, address_1, lot, tax and structure from the layer 0 row', () => {
  const g = buildGroup(caps(), meta());
  const e = byName(g);
  assert.deepEqual(e.property, {
    source_http_request: P0, parcel_identifier: '153323ZZZ000000000200A', property_type: 'SingleFamily', property_usage_type: 'Residential',
    property_legal_description_text: 'LOT 1 BLOCK 2', build_status: 'Improved', property_structure_built_year: 1990, property_effective_built_year: 2000,
    livable_floor_area: '1800', number_of_units: 1, subdivision: 'OAK PARK', zoning: 'RS-60',
  });
  assert.equal(e.address_1.street_number, '123'); assert.equal(e.address_1.street_name, 'OAK'); assert.equal(e.address_1.street_suffix_type, 'Ave');
  assert.equal(e.address_1.postal_code, '33602'); assert.equal(e.address_1.city_name, 'TAMPA');
  // lexicon #238: township / range / section are on the location, not the address
  for (const k of ['township', 'range', 'section', 'block']) assert.ok(!(k in e.address_1), k);
  assert.deepEqual(e.location, { source_http_request: P0, township: '33S', range: '15E', section: '23', block: null });
  assert.deepEqual(relsOf(g, 'property_has_location'), [['property', 'location']]);
  assert.deepEqual([e.lot.lot_area_sqft, e.lot.lot_size_acre, e.lot.lot_type], [8712, 0.2, 'LessThanOrEqualToOneQuarterAcre']);
  assert.deepEqual(e.tax_1, { source_http_request: P0, tax_year: 2026, property_market_value_amount: 300000, property_assessed_value_amount: 250000, property_taxable_value_amount: 200000, property_exemption_amount: 50000, property_land_amount: 100000, property_building_amount: 200000, monthly_tax_amount: null, period_start_date: null, period_end_date: null });
  assert.equal(e.structure.number_of_buildings, 1); assert.equal(e.structure.number_of_stories, 1);
  assert.deepEqual(relsOf(g, 'property_has_parcel'), [['property', 'parcel']]);
  assert.deepEqual(relsOf(g, 'property_has_address'), [['property', 'address_1']]);
});

test('vacant, condo without a unit, unknown use, no values', () => {
  // unimproved vacant land is a LandParcel (lexicon #238 deprecated VacantLand); build_status keeps that it is vacant
  const v = byName(buildGroup(caps({ row: parcelRow({ DOR_C: '0000', ACT: null, tBLDGS: 0, BLDG: 0, EXF: 0 }) }), meta())).property;
  assert.deepEqual([v.property_type, v.build_status, v.property_usage_type], ['LandParcel', 'VacantLand', 'Residential']);
  // a vacant-class parcel with an improvement (building value, built year) keeps its type
  const vi = byName(buildGroup(caps({ row: parcelRow({ DOR_C: '0000', ACT: 1990, tBLDGS: 0, BLDG: 5000, EXF: 0 }) }), meta())).property;
  assert.equal(vi.property_type, 'VacantLand');
  const stats = {};
  // a condo whose site address has no unit: the address is written without one and the Condominium estate is held
  // (decision of 22 Dec, as Clark #997 / Cobb #1009); property_type and usage are kept; the legal's unit is never taken
  const c = buildGroup(caps({ row: parcelRow({ DOR_C: '0400', LEGAL1: 'EXAMPLE CONDOMINIUM UNIT 204' }) }), meta(), stats);
  assert.equal(byName(c).property.property_type, 'Condominium');
  assert.equal(byName(c).property.property_usage_type, 'Residential');
  assert.equal(byName(c).property.ownership_estate_type, null);
  assert.equal(byName(c).address_1.unit_identifier, null); assert.equal(byName(c).address_1.street_number, '123');
  assert.deepEqual(relsOf(c, 'property_has_address'), [['property', 'address_1']]);
  assert.equal(stats.condo_estate_held_no_unit, 1); assert.equal(stats.address_repair_reason_UNIT_REQUIRED_NOT_FOUND, undefined);
  // with a unit in the site address the estate is kept
  const cu = buildGroup(caps({ row: parcelRow({ DOR_C: '0400', SITE_ADDR: '123 OAK AVE UNIT 5' }) }), meta(), {});
  assert.equal(byName(cu).property.ownership_estate_type, 'Condominium'); assert.equal(byName(cu).address_1.unit_identifier, '5');
  // a condo on a street address shared by 2 or more homes (decision D3) still needs its unit: no address, estate kept
  const cs = {}; const csg = buildGroup(caps({ row: parcelRow({ DOR_C: '0400' }) }), meta({ property: { key: 'x', homes_at_street_address: 2 } }), cs);
  assert.equal(byName(csg).property.ownership_estate_type, 'Condominium'); assert.equal(byName(csg).address_1, undefined);
  assert.equal(cs.address_repair_reason_UNIT_REQUIRED_NOT_FOUND, 1); assert.equal(cs.condo_estate_held_no_unit, undefined);
  const shared = {}; buildGroup(caps(), meta({ property: { key: 'x', homes_at_street_address: 2 } }), shared);
  assert.equal(shared.address_repair_reason_UNIT_REQUIRED_NOT_FOUND, 1);
  const u = buildGroup(caps({ row: parcelRow({ DOR_C: 'XX00', JUST: null }) }), meta(), {});
  assert.equal(byName(u).property.property_type, 'LandParcel'); assert.equal(byName(u).tax_1, undefined);
  assert.throws(() => buildGroup(caps(), meta({ settings: {} })), /tax_year/);
});

test('residential common area: LandParcel only when unimproved; a pool or clubhouse keeps the type', () => {
  const st = {};
  const g = buildGroup(caps({ row: parcelRow({ DOR_C: '0900', ACT: null, tBLDGS: 0, BLDG: 0, EXF: 0, SITE_ADDR: '0 EGMONT KEY RD', SITE_CITY: 'Tampa', SITE_ZIP: '33602' }) }), meta(), st);
  const c = byName(g);
  assert.deepEqual([c.property.property_type, c.property.property_usage_type], ['LandParcel', 'ResidentialCommonElementsAreas']);
  assert.equal(st.property_type_land_parcel_unimproved, 1);
  // a street with no house number: linked with street_number null (option A), which needs a LandParcel
  assert.deepEqual(relsOf(g, 'property_has_address'), [['property', 'address_1']]);
  assert.equal(c.address_1.street_number, null);
  const pool = byName(buildGroup(caps({ row: parcelRow({ DOR_C: '0900', ACT: null, tBLDGS: 0, BLDG: 0, EXF: 12000 }) }), meta())).property;
  assert.equal(pool.property_type, 'ResidentialCommonElementsAreas');
});

test('exemptions hang off the tax row through one county jurisdiction', () => {
  const g = buildGroup(caps({ exemptions: [{ STRAP: 'x', EX_CODE: 'HX', EX_VALUE: 25000 }, { STRAP: 'x', EX_CODE: 'ZZ', EX_VALUE: 25000 }] }), meta());
  const e = byName(g);
  assert.equal(e.tax_jurisdiction_1.jurisdiction_name, 'Hillsborough County');
  assert.equal(e.tax_exemption_1.exemption_type, 'Homestead'); assert.equal(e.tax_exemption_1.exemption_value, 25000); assert.equal(e.tax_exemption_2.exemption_type, undefined);
  assert.deepEqual(relsOf(g, 'tax_has_tax_jurisdiction'), [['tax_1', 'tax_jurisdiction_1']]);
  assert.equal(relsOf(g, 'tax_jurisdiction_has_tax_exemption').length, 2);
});

test('sales: every allsales record, plus layer 0 sales the file does not have; owners on the newest sale', () => {
  const g = buildGroup(caps({
    sales: [saleRecord(), saleRecord({ S_DATE: '20100301', S_AMT: '100.00', QU: 'U', REA_CD: '2B', S_TYPE: 'QC', OR_BK: '00000', DOC_NUM: '' }), saleRecord({ S_DATE: 'bad' })],
    owners: [{ FOLIO: '0000010000', OWNER_NUM: 2, OWNER_NAME: 'DOE JANE' }, { FOLIO: '0000010000', OWNER_NUM: 1, OWNER_NAME: 'DOE JOHN Q' }, { FOLIO: '0000010000', OWNER_NUM: 3, OWNER_NAME: 'ACME HOLDINGS LLC' }],
  }), meta());
  const e = byName(g);
  // newest first: the layer 0 sale of 2026-11-02 (not in the September file), then 2015 (in both: written once), then 2010
  assert.deepEqual([e.sales_history_1, e.sales_history_2, e.sales_history_3].map((s) => [s.ownership_transfer_date, s.purchase_price_amount, s.sale_type, s.source_http_request.method]),
    [['2026-11-02', 410000, 'TypicallyMotivated', 'GET'], ['2015-06-01', 200000, 'TypicallyMotivated', 'POST'], ['2010-03-01', 100, 'ShortSale', 'POST']]);
  assert.equal(e.sales_history_4, undefined);
  assert.deepEqual(e.deed_1, { source_http_request: P0, instrument_number: '2026500001', deed_type: 'Warranty Deed' });
  assert.deepEqual(e.deed_2, { source_http_request: SALES_REQUEST, book: '23000', page: '0100', instrument_number: '2015100001', deed_type: 'Warranty Deed' });
  assert.deepEqual(e.deed_3, { source_http_request: SALES_REQUEST, deed_type: 'Quitclaim Deed' });
  assert.deepEqual([e.person_1.first_name, e.person_2.first_name, e.company_1.name], ['John', 'Jane', 'ACME HOLDINGS LLC']);
  assert.deepEqual(relsOf(g, 'sales_history_has_person'), [['sales_history_1', 'person_1'], ['sales_history_1', 'person_2']]);
  assert.deepEqual(relsOf(g, 'company_has_mailing_address'), [['company_1', 'mailing_address_1']]);
  // lexicon #238: a normalized_address, the street line split by the shared rules
  assert.deepEqual(e.mailing_address_1, { source_http_request: P0, street_number: '100', street_pre_directional_text: null, street_name: 'MAIN', street_suffix_type: 'St',
    street_post_directional_text: null, unit_identifier: null, city_name: 'TAMPA', state_code: 'FL', postal_code: '33602', plus_four_postal_code: null, country_code: 'US', route_number: null });
});

test('owners: layer 0 OWNER when layer 5 has none; none when masked; undated holding without sales', () => {
  const g = buildGroup(caps({ row: parcelRow({ SALE1_DATE: null, SALE2_DATE: null }) }), meta());
  const e = byName(g);
  assert.deepEqual(e.sales_history_1, { source_http_request: P0, ownership_transfer_date: null });
  assert.deepEqual(relsOf(g, 'sales_history_has_person'), [['sales_history_1', 'person_1']]);
  const m = {}; const masked = byName(buildGroup(caps({ row: parcelRow({ OWNER: '** CONFIDENTIAL **' }) }), meta(), m));
  assert.equal(masked.person_1, undefined); assert.equal(masked.mailing_address_1, undefined); assert.equal(m.owner_masked, 1);
  const f = byName(buildGroup(caps({ row: parcelRow({ COUNTRY: 'CANADA', STATE: 'ON', ZIP: 'M5V 2T6', CITY: 'TORONTO' }) }), meta())).mailing_address_1;
  // a foreign address: the US rules do not split its street; only its city is kept
  assert.deepEqual(f, { source_http_request: P0, street_number: null, street_pre_directional_text: null, street_name: null, street_suffix_type: null,
    street_post_directional_text: null, unit_identifier: null, city_name: 'TORONTO', state_code: null, postal_code: null, plus_four_postal_code: null, country_code: null, route_number: null });
});

test('registered boundaries are written verbatim and cite their published request', () => {
  const poly = { polygon: [{ latitude: 27.1, longitude: -82.1 }, { latitude: 27.2, longitude: -82.1 }, { latitude: 27.2, longitude: -82.2 }, { latitude: 27.1, longitude: -82.1 }] };
  const req = { method: 'GET', url: 'https://example.test/statewide', multiValueQueryString: { where: ['1=1'] } };
  const g = buildGroup(caps(), meta({ registered: { property_cid: 'x', geometry: [poly], requests: { geometry: [req] } } }));
  assert.deepEqual(byName(g).geometry_1, { ...poly, source_http_request: req });
  assert.deepEqual(relsOf(g, 'parcel_has_geometry'), [['parcel', 'geometry_1']]);
});

test('linkRequests: one entity per request, each linked to its own pages only', () => {
  const g = buildGroup(caps({ sales: [saleRecord()] }), meta());
  const linked = linkRequests(g, P0, new Map([[requestKey(P0), ['source_document_hcpa_parcels_0000001']], [requestKey(SALES_REQUEST), ['source_document_hcpa_sales']]]));
  const reqs = linked.entities.filter((e) => /^source_http_request_\d+$/.test(e.name));
  assert.equal(reqs.length, 2);
  assert.ok(linked.entities.every((e) => !('source_http_request' in e.obj)));
  const docLinks = linked.relationships.filter((r) => r.type === 'source_http_request_has_source_document').map((r) => [linked.entities.find((e) => e.name === r.from).obj.method, r.to]);
  assert.deepEqual(docLinks, [['GET', 'source_document_hcpa_parcels_0000001'], ['POST', 'source_document_hcpa_sales']]);
  assert.ok(linked.relationships.some((r) => r.type === 'parcel_has_source_http_request' && r.from === 'parcel'));
  // lexicon #238: the Seed's address is not linked from the County group
  assert.ok(!linked.relationships.some((r) => r.from === 'address' || r.to === 'address'));
  assert.ok(linked.relationships.some((r) => r.type === 'normalized_address_has_source_http_request' && r.from === 'address_1'));
  assert.ok(linked.relationships.some((r) => r.type === 'location_has_source_http_request' && r.from === 'location'));
  assert.throws(() => linkRequests({ entities: [{ name: 'lot', obj: { request_identifier: 'x' } }], relationships: [] }, null), /request_identifier/);
});

test('handler: reads every listed capture, writes the group, refuses another parcel\'s capture', async () => {
  const pid = '153323ZZZ000000000200A';
  const files = {
    'hcpa-parcels-0000001': { parcel_identifier: pid, source: PARCELS, request: P0, rows: [parcelRow()] },
    'hcpa-sales': { parcel_identifier: pid, source: SALES, request: SALES_REQUEST, rows: [saleRecord()] },
  };
  const written = {}; const rels = [];
  const ctx = (over = {}) => ({
    input: { parcel: { parcel_identifier: pid }, address: {}, source_http_request: P0, captures: { ...meta(), captures: Object.keys(files).map((name) => ({ name, path: `captures/${name}.json` })), property: { key: pid } }, ...over },
    readCapture: async (n) => JSON.stringify(files[n]), writeJson: async (n, o) => { written[n] = o; }, writeRelationship: async (r) => { rels.push(r); },
  });
  await handler(ctx());
  assert.equal(written.property.parcel_identifier, pid);
  assert.deepEqual(rels.filter((r) => r.type === 'source_http_request_has_source_document').map((r) => r.to).sort(), ['source_document_hcpa_parcels_0000001', 'source_document_hcpa_sales']);
  await assert.rejects(handler(ctx({ parcel: { parcel_identifier: 'other' } })), /captures.json is for/);
  files['hcpa-sales'].parcel_identifier = 'other';
  await assert.rejects(handler(ctx()), /is for other/);
  files['hcpa-sales'].parcel_identifier = pid; files['hcpa-sales'].source = 'nope';
  await assert.rejects(handler(ctx()), /unknown source/);
});

// elephant-cli package --record-work: ctx.map(capture, keys, {entity, field, class?}) records where a field was read.
test('mapped work: each field maps to the columns it was read from; output unchanged', async () => {
  const pid = '153323ZZZ000000000200A';
  const files = {
    'hcpa-parcels-0000001': { parcel_identifier: pid, source: PARCELS, request: P0, rows: [parcelRow({ OWNER: 'SMITH JOHN A' })] },
    'hcpa-exemptions-0000001': { parcel_identifier: pid, source: EXEMPTIONS, request: pageRequest(3, 1, 2001), rows: [{ STRAP: pid, EX_CODE: 'HX', EX_VALUE: 25000 }] },
    'hcpa-sales': { parcel_identifier: pid, source: SALES, request: SALES_REQUEST, rows: [saleRecord()] },
  };
  const at = (doc, keys) => keys.reduce((v, k) => (v == null ? undefined : v[k]), doc);
  const run = async (withMap) => {
    const written = {}; const calls = [];
    const ctx = {
      input: { parcel: { parcel_identifier: pid }, address: {}, source_http_request: P0, captures: { ...meta(), captures: Object.keys(files).map((name) => ({ name, path: `captures/${name}.json` })), property: { key: pid } } },
      readCapture: async (n) => JSON.stringify(files[n]), writeJson: async (n, o) => { written[n] = o; }, writeRelationship: async () => {},
      ...(withMap ? { map: (capture, keys, target) => { calls.push({ capture, keys, ...target }); return at(files[capture], keys); } } : {}),
    };
    await handler(ctx);
    return { written, calls };
  };
  const { written, calls } = await run(true);
  assert.deepEqual(written, (await run(false)).written);
  for (const m of calls) {
    assert.ok(written[m.entity] && written[m.entity][m.field] != null, `${m.entity}.${m.field} written`);
    assert.notEqual(at(files[m.capture], m.keys), undefined, `${m.capture} ${m.keys.join('.')}`);
  }
  const from = (e, f) => calls.filter((m) => m.entity === e && m.field === f).map((m) => `${m.capture}:${m.keys.at(-1)}`);
  assert.deepEqual(from('property', 'property_type'), ['hcpa-parcels-0000001:DOR_C']);
  assert.deepEqual(from('tax_1', 'property_market_value_amount'), ['hcpa-parcels-0000001:JUST']);
  assert.deepEqual(from('tax_1', 'tax_year'), []); // captures.json settings
  assert.deepEqual(from('tax_exemption_1', 'exemption_value'), ['hcpa-exemptions-0000001:EX_VALUE']);
  assert.deepEqual(from('sales_history_1', 'purchase_price_amount'), ['hcpa-parcels-0000001:SALE1_PRC']); // newest: layer 0 only
  assert.ok(calls.some((m) => m.capture === 'hcpa-sales' && m.keys.at(-1) === 'S_AMT' && m.field === 'purchase_price_amount'));
  assert.deepEqual(from('person_1', 'last_name'), ['hcpa-parcels-0000001:OWNER']);
  assert.deepEqual(from('address_1', 'street_number'), ['hcpa-parcels-0000001:SITE_ADDR']);
  assert.deepEqual(from('address_1', 'county_name'), []); // fixed value
  assert.deepEqual([...new Set(calls.filter((m) => m.entity === 'mailing_address_1').map((m) => m.class))], ['normalized_address']);
  assert.ok(calls.every((m) => !m.entity.startsWith('source_http_request') && !m.entity.startsWith('tax_jurisdiction')));
});

test('siteAddress: a LandParcel with a street but no house number is written with street_number null (option A)', () => {
  const st = {};
  const a = siteAddress(parcelRow({ SITE_ADDR: '0 EGMONT KEY RD', SITE_CITY: 'Tampa', SITE_ZIP: '33602' }), { property_type: 'LandParcel' }, P0, st);
  assert.deepEqual([a.street_number, a.street_name, a.street_suffix_type, a.city_name, a.state_code, a.postal_code], [null, 'EGMONT KEY', 'Rd', 'TAMPA', 'FL', '33602']);
  assert.deepEqual([st.address_repaired, st.address_repaired_land_street_only], [1, 1]);
  // not for anything else: the lexicon needs a street_number there; and never without a street
  for (const property_type of ['SingleFamily', 'VacantLand']) {
    const s2 = {};
    assert.equal(siteAddress(parcelRow({ SITE_ADDR: 'EGMONT KEY RD' }), { property_type }, P0, s2), null);
    assert.equal(s2.address_repair_reason_NO_HOUSE_NUMBER, 1);
  }
  const s3 = {};
  assert.equal(siteAddress(parcelRow({ SITE_ADDR: '0' }), { property_type: 'LandParcel' }, P0, s3), null);
  assert.equal(s3.address_repair_reason_NO_ADDRESS_TEXT, 1);
});

test('mailingAddress: a PO box keeps city, state and ZIP; nothing known writes nothing', () => {
  const st = {};
  const b = mailingAddress({ lines: ['PO BOX 1234', ''], city: 'Tampa', state: 'fl', zip: '33601-1234' }, st);
  assert.deepEqual([b.street_number, b.street_name, b.city_name, b.state_code, b.postal_code, b.country_code], [null, null, 'TAMPA', 'FL', '33601', 'US']);
  assert.equal(st.mailing_address_street_not_split, 1);
  assert.equal(mailingAddress({ lines: ['SOMEWHERE'], city: '', state: '', zip: '' }, st), null);
  assert.equal(st.mailing_address_not_written_nothing_known, 1);
});

test('prior roll years: one tax per October archive, newest first, no exemption amount (archive EXF is extra features)', () => {
  const c = { ...caps(),
    'hcpa-roll-2024': [{ request: rollRequest('44'), rows: [rollRecord({ JUST: '280000.00000', ASD_VAL: '230000.00000', TAX_VAL: '180000.00000' })] }],
    'hcpa-roll-2025': [{ request: rollRequest('46'), rows: [rollRecord()] }],
    'hcpa-roll-2023': [{ request: rollRequest('42'), rows: [rollRecord({ JUST: '' })] }],
    'hcpa-roll-2020': [{ request: rollRequest('36'), rows: [rollRecord({ JUST: '4.62860400000e+006', LAND: '4.55422400000e+006', BLDG: '0.00000000000e+000', ASD_VAL: '4.62860400000e+006', TAX_VAL: '0.00000000000e+000' })] }],
  };
  const stats = {};
  const g = buildGroup(c, meta(), stats);
  const e = byName(g);
  assert.equal(e.tax_1.tax_year, 2026);
  assert.deepEqual(e.tax_2, { source_http_request: rollRequest('46'), tax_year: 2025, property_market_value_amount: 290000, property_assessed_value_amount: 240000, property_taxable_value_amount: 190000, property_land_amount: 95000, property_building_amount: 190000, monthly_tax_amount: null, period_start_date: null, period_end_date: null });
  assert.equal(e.tax_3.tax_year, 2024); assert.equal(e.tax_3.property_market_value_amount, 280000);
  // dBASE float columns of the older archives
  assert.deepEqual([e.tax_4.tax_year, e.tax_4.property_market_value_amount, e.tax_4.property_land_amount, e.tax_4.property_building_amount, e.tax_4.property_taxable_value_amount], [2020, 4628604, 4554224, 0, 0]);
  assert.ok(!e.tax_5); assert.equal(stats.roll_tax_none, 1); assert.equal(stats.tax_prior_years, 3);
  assert.deepEqual(relsOf(g, 'property_has_tax'), [['property', 'tax_1'], ['property', 'tax_2'], ['property', 'tax_3'], ['property', 'tax_4']]);
  assert.throws(() => buildGroup({ ...caps(), 'hcpa-roll-2026': [{ request: rollRequest('48'), rows: [rollRecord()] }] }, meta()), /not a year before/);
});

test('layout: one building\'s bedrooms and baths hang off the property (2.5 baths = 2 full + 1 half); exterior wall on the structure', () => {
  const stats = {};
  const g = buildGroup(caps({ row: parcelRow({ B1_TYPE: '01', B1_TYPE_DSC: 'SINGLE FAMILY', B1_BEDS: 3, B1_BATHS: 2.5, B1_EXT: '7', B1_EXT_DSC: 'Masonry Frm: Stucco', B1_YRBUILT: 1990, B1_HEATSF: 1800, B1_GROSSSF: 2300 }) }), meta(), stats);
  const e = byName(g);
  const rooms = relsOf(g, 'property_has_layout').map(([, l]) => [e[l].space_type, e[l].space_type_index]);
  assert.deepEqual(rooms, [['Bedroom', '1'], ['Bedroom', '2'], ['Bedroom', '3'], ['Full Bathroom', '1'], ['Full Bathroom', '2'], ['Half Bathroom / Powder Room', '1']]);
  assert.equal(e.layout_1.is_finished, true); assert.equal(e.layout_1.is_exterior, false); assert.equal(e.layout_1.flooring_material_type, null);
  assert.ok(!('building_number' in e.layout_1));
  assert.equal(e.structure.exterior_wall_material_primary, 'Stucco');
  assert.equal(stats.layout_rooms, 6);
  // an unmapped exterior description gives null; no B columns, no layout
  const g2 = buildGroup(caps({ row: parcelRow({ B1_TYPE: '01', B1_BEDS: 0, B1_BATHS: 1.3, B1_EXT_DSC: 'Alum/Vinyl Siding' }) }), meta(), stats);
  const e2 = byName(g2);
  assert.equal(e2.structure.exterior_wall_material_primary, null);
  assert.deepEqual(relsOf(g2, 'property_has_layout').map(([, l]) => e2[l].space_type), ['Full Bathroom']);
  assert.equal(stats.baths_fraction_not_half, 1); assert.equal(stats.exterior_wall_unmapped, 1);
  assert.deepEqual(relsOf(buildGroup(caps(), meta()), 'property_has_layout'), []);
  // a condominium unit (tBLDGS 0) with its building in B1_: a structure with the wall, no building count
  const e3 = byName(buildGroup(caps({ row: parcelRow({ DOR_C: '0400', tBLDGS: 0, B1_TYPE: '08', B1_EXT_DSC: 'Brick' }) }), meta()));
  assert.equal(e3.structure.exterior_wall_material_primary, 'Brick'); assert.ok(!('number_of_buildings' in e3.structure));
  assert.ok(!byName(buildGroup(caps({ row: parcelRow({ DOR_C: '0400', tBLDGS: 0 }) }), meta())).structure);
});

test('layout: several buildings get one Building layout each, with their rooms and exterior wall structure under it', () => {
  const g = buildGroup(caps({ row: parcelRow({ tBLDGS: 2,
    B1_TYPE: '01', B1_BEDS: 2, B1_BATHS: 1, B1_YRBUILT: 1985, B1_HEATSF: 1200, B1_GROSSSF: 1500, B1_EXT_DSC: 'Concrete Block',
    B2_TYPE: '01', B2_BEDS: 1, B2_BATHS: 1, B2_YRBUILT: 2001, B2_HEATSF: 400, B2_GROSSSF: 450, B2_EXT_DSC: 'Wood/Masonry Siding' }) }), meta());
  const e = byName(g);
  const blds = relsOf(g, 'property_has_layout').map(([, l]) => l);
  assert.deepEqual(blds.map((l) => [e[l].space_type, e[l].space_type_index, e[l].building_number, e[l].built_year, e[l].livable_area_sq_ft, e[l].total_area_sq_ft]),
    [['Building', '1', 1, 1985, 1200, 1500], ['Building', '2', 2, 2001, 400, 450]]);
  const under = (b) => relsOf(g, 'layout_has_layout').filter(([f]) => f === b).map(([, l]) => [e[l].space_type, e[l].space_type_index, e[l].building_number]);
  assert.deepEqual(under(blds[0]), [['Bedroom', '1.1', 1], ['Bedroom', '1.2', 1], ['Full Bathroom', '1.1', 1]]);
  assert.deepEqual(under(blds[1]), [['Bedroom', '2.1', 2], ['Full Bathroom', '2.1', 2]]);
  assert.deepEqual(relsOf(g, 'layout_has_structure').map(([f, s]) => [f, e[s].exterior_wall_material_primary]), [[blds[0], 'Concrete Block']]);
  assert.equal(e.structure.exterior_wall_material_primary, null);
  // every layout and structure is linked to the layer 0 page it was read from
  const linked = linkRequests(g, null);
  assert.equal(linked.relationships.filter((r) => r.type === 'layout_has_source_http_request').length, 7);
  assert.equal(linked.relationships.filter((r) => r.type === 'structure_has_source_http_request').length, 2);
});

test('prior roll years, early archive layout (2004-2007): market MARKET_VAL, taxable TAX_VALUE, nothing else', () => {
  const c = { ...caps(),
    'hcpa-roll-2025': [{ request: rollRequest('46'), rows: [rollRecord()] }],
    'hcpa-roll-2004': [{ request: rollRequest('04'), rows: [earlyRollRecord()] }],
    'hcpa-roll-2005': [{ request: rollRequest('06'), rows: [earlyRollRecord({ MARKET_VAL: '' })] }],
  };
  const stats = {};
  const e = byName(buildGroup(c, meta(), stats));
  assert.equal(e.tax_2.tax_year, 2025);
  assert.deepEqual(e.tax_3, { source_http_request: rollRequest('04'), tax_year: 2004, property_market_value_amount: 247069, property_taxable_value_amount: 222069, property_land_amount: null, property_building_amount: null, monthly_tax_amount: null, period_start_date: null, period_end_date: null });
  assert.ok(!e.tax_4); assert.equal(stats.roll_tax_none, 1); assert.equal(stats.tax_prior_years, 2); assert.equal(stats.tax_prior_years_early_layout, 1);
  // 2008: current columns without ASD_VAL -> no assessed value, and no citation of a missing column
  const r8 = { request: rollRequest('12'), rows: [(({ ASD_VAL, ...r }) => r)(rollRecord())] };
  const g8 = buildGroup({ ...caps(), 'hcpa-roll-2008': [r8] }, meta(), {}, new Map([[r8, 'hcpa-roll-2008']]));
  const t8 = byName(g8).tax_2;
  assert.deepEqual(g8.mapped.filter((m) => m.capture === 'hcpa-roll-2008').map((m) => m.path[2]), ['JUST', 'TAX_VAL', 'LAND', 'BLDG']);
  assert.deepEqual([t8.tax_year, t8.property_market_value_amount, t8.property_assessed_value_amount, t8.property_taxable_value_amount], [2008, 290000, undefined, 190000]);
  // a row of neither layout is refused, not skipped
  assert.throws(() => buildGroup({ ...caps(), 'hcpa-roll-2004': [{ request: rollRequest('04'), rows: [{ STRAP: '153323ZZZ000000000200A', VALUE: '1' }] }] }, meta()), /unknown archive layout/);
});
