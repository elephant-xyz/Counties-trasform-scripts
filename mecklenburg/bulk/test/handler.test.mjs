// node --test mecklenburg/bulk/test/*.test.mjs
// Synthetic fixtures only: invented parcels, names and addresses shaped like the county layers' rows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGroup, seedFiles, handler, repairSiteAddress, mailingAddress, siteText, nyDate, ownerOf, granteeOf, propertyType, structureForm, heating, legalRef, saleType, parcelRows, USAGE } from '../handler.js';
import { arcgisRequest } from '../split.mjs';

const URL = (layer, lo) => `https://meckgis.mecklenburgcountync.gov/server/rest/services/${layer}/query?where=objectid%20%3E%3D%20${lo}%20AND%20objectid%20%3C%20${lo + 2000}&outFields=*&returnGeometry=false&f=json`;
const page = (layer, n) => ({ request: arcgisRequest(URL(layer, n * 2000 + 1)), time: '2026-11-26T08:00:00Z', sha256: 'a'.repeat(64) });
const cap = (pid, layer, rows) => ({
  parcel_identifier: pid,
  source: { request: null, captured_at: '2026-11-26T08:00:00Z', prepare_key: 'prepare/nc/mecklenburg/x/bulk/0/', pages: { '00001': page(layer, 1) } },
  records: rows.map((attributes) => ({ page: '00001', attributes })),
});

const MIDNIGHT_EDT = Date.UTC(2011, 4, 27, 4); // 2011-05-27 local midnight
const MIDNIGHT_EST = Date.UTC(1993, 2, 30, 5); // 1993-03-30 local midnight

function gisRow(pid, over = {}) {
  return {
    objectid_1: 1, parcelid: pid, landuse_description: 'SINGLE FAMILY RESIDENTIAL', lusecode: 'R100', condo_town_flag: 0, vacorimprov: 'IMP',
    legaldesc: 'L1 M1-1', yearid: 2026, totlandval: 50000, totalbldgval: 150000, totalvalue: 200000, totmarkval: 200000, heatedarea: 1800,
    totalac: 0.25, landunit: 'ACRE', gisacres: 0.2512, taxmundist: 'CHARLOTTE', taxspecdist: 'NA', address: '100 EXAMPLE DR CHARLOTTE NC', loccity: 'CHARLOTTE',
    xcoord: '35.2', ycoord: '-80.8', bldgtype: 'SINGLE FAMILY RESIDENTIAL', resunits: 1, yearbuilt: 1999, effyearblt: 2005, finarea: 1800, totalarea: 2300,
    extwall: 'FACE BRICK', foundation: 'CRAWL SPACE', interwall: 'DRYWALL / SHEETROCK', roofcover: 'ARCHITECTURAL SHINGLE', frame: 'WOOD FRAME',
    storyheight: '2.0 STORY', heat: 'FORCED AIR - DUCTED', heatfuel: 'GAS', bedrooms: 3, fullbath: 2, halfbath: 1, threequabath: 0,
    ownrlstnme: 'SAMPLE', ownrfrstnme: 'ALEX Q', ownr2lstnme: '', ownr2frstnme: '', mailaddr1: '1 TEST WAY', mailaddr2: '', city: 'CHARLOTTE', state: 'NC', zipcode: '28200',
    saledate: MIDNIGHT_EDT, saleprice: 250000, deed_book: '26500', deed_page: '100', typeofdeed: 'WD', naldesc: 'Qualified', validsale: ' ',
    ...over,
  };
}
function camaRow(pid, over = {}) {
  return {
    objectid: 1, parcelid: pid, yearid: 2026, landuse_description: 'SINGLE FAMILY RESIDENTIAL', location_address: '100 EXAMPLE DR CHARLOTTE NC', locationcity: 'CHARLOTTE',
    gis2: '35.2', gis1: '-80.8', owner1lastname: 'SAMPLE', owner1firstname: 'ALEX Q', owner2lastname: 'SAMPLE', owner2firstname: 'JORDAN', owner3lastname: null, owner3firstname: null,
    billingaddress: '1 TEST WAY', billingaddress2: '', city: 'CHARLOTTE', state: 'NC', zipcode: '28200', saledate: MIDNIGHT_EDT, saleprice: 250000,
    deed_book: '26500', deed_page: '100', cde_typeofdeed: 'WD', naldesc: 'Qualified', salesvalidity: ' ', ...over,
  };
}
const saleRow = (pid, over) => ({ objectid: 1, parcelid: pid, transferid: 1, saleprice: 0, saledate: MIDNIGHT_EST, deeddescription: 'WARRANTY DEED', legalreference: '07000-001', naldesc: ' ', salesvalidity: ' ', grantee: 'EXAMPLE CASEY J', ...over });
const addrPoint = (pid, over) => ({ num_parent_parcel: pid, address: '100 EXAMPLE DR', cde_zip1: '28205', nme_po_city: 'CHARLOTTE', ...over });

function caps(pid, { gis = [gisRow(pid)], cama = [camaRow(pid)], sales = [], points = [] } = {}) {
  const c = {};
  if (gis.length) c['gis-parcels'] = cap(pid, 'TaxParcel_camadata/FeatureServer/0', gis);
  if (cama.length) c.cama = cap(pid, 'CamaDataTables/FeatureServer/3', cama);
  if (sales.length) c['gis-sales'] = cap(pid, 'TaxParcelSales/FeatureServer/0', sales);
  if (points.length) c['gis-master-address'] = cap(pid, 'MasterAddressPoints/FeatureServer/0', points);
  return c;
}
const byName = (g) => Object.fromEntries(g.entities.map((e) => [e.name, e.obj]));
const relsOf = (g, type) => g.relationships.filter((r) => r.type === type);

test('dates: local midnight under EDT and EST', () => {
  assert.equal(nyDate(MIDNIGHT_EDT), '2011-05-27');
  assert.equal(nyDate(MIDNIGHT_EST), '1993-03-30');
  assert.equal(nyDate(Date.UTC(1959, 5, 2, 4)), '1959-06-02');
  assert.equal(nyDate(null), null);
});

test('request: ArcGIS page URL becomes GET + multiValueQueryString', () => {
  const r = arcgisRequest(URL('TaxParcel_camadata/FeatureServer/0', 1));
  assert.equal(r.method, 'GET');
  assert.equal(r.url, 'https://meckgis.mecklenburgcountync.gov/server/rest/services/TaxParcel_camadata/FeatureServer/0/query');
  assert.deepEqual(r.multiValueQueryString.where, ['objectid >= 1 AND objectid < 2001']);
});

test('residential: Seed, property, lot, tax, structure, utility, rooms, owners, address_1', () => {
  const pid = '10000001';
  const c = caps(pid, { points: [addrPoint(pid)] });
  const seed = seedFiles(c, pid);
  assert.deepEqual(seed.parcel, { parcel_identifier: pid }); // lexicon #225: the Seed's request is seed.request
  assert.equal(seed.request.method, 'GET');
  assert.ok(!('source_http_request' in seed.address) && !('request_identifier' in seed.address));
  assert.equal(seed.address.unnormalized_address, '100 EXAMPLE DR CHARLOTTE NC');
  assert.equal(seed.address.city_name, 'CHARLOTTE');
  assert.equal(seed.address.latitude, 35.2);
  const g = buildGroup(c, pid, {});
  const e = byName(g);
  // lexicon #225: no entity carries the request; each is linked to a source_http_request entity
  for (const [n, o] of Object.entries(e)) assert.ok(!('request_identifier' in o) && !('source_http_request' in o), n);
  // lexicon #238: address_1 is a normalized_address; the Seed's address is not linked from the County group
  for (const [n, cls] of [['parcel', 'parcel'], ['property', 'property'], ['lot', 'lot'], ['tax_1', 'tax'], ['address_1', 'normalized_address'],
    ['location', 'location'], ['mailing_address_1', 'normalized_address']]) {
    const r = g.relationships.find((x) => x.from === n && x.type.endsWith('_has_source_http_request'));
    assert.ok(r && e[r.to].url && r.type === `${cls}_has_source_http_request`, n);
  }
  assert.equal(g.relationships.find((x) => x.from === 'address' || x.to === 'address'), undefined);
  for (const k of ['township', 'range', 'section', 'block']) {
    assert.ok(!(k in e.address_1), k);
    assert.equal(e.location[k], null, k);
  }
  assert.deepEqual(relsOf(g, 'property_has_location').map((r) => [r.from, r.to]), [['property', 'location']]);
  // the mailing address is a normalized_address too: its street split by the shared rules, city / state / ZIP columns
  assert.deepEqual([e.mailing_address_1.street_number, e.mailing_address_1.street_name, e.mailing_address_1.street_suffix_type,
    e.mailing_address_1.city_name, e.mailing_address_1.state_code, e.mailing_address_1.postal_code], ['1', 'TEST', 'Way', 'CHARLOTTE', 'NC', '28200']);
  assert.ok(!('unnormalized_address' in e.mailing_address_1));
  assert.equal(e.property.property_type, 'SingleFamily');
  assert.equal(e.property.property_usage_type, 'Residential');
  assert.equal(e.property.structure_form, 'SingleFamilyDetached');
  assert.equal(e.property.livable_floor_area, '1800');
  assert.equal(e.property.number_of_units, 1);
  assert.equal(e.lot.lot_size_acre, 0.25);
  assert.equal(e.lot.lot_area_sqft, 10890);
  assert.equal(e.tax_1.property_market_value_amount, 200000);
  assert.equal(e.tax_jurisdiction_1.jurisdiction_name, 'CHARLOTTE');
  assert.equal(e.structure.exterior_wall_material_primary, 'Brick');
  assert.equal(e.structure.number_of_stories, 2);
  assert.equal(e.utility.heating_system_type, 'GasFurnace');
  assert.equal(relsOf(g, 'property_has_layout').length, 6); // 3 bedrooms, 2 full, 1 half
  assert.equal(e.address_1.street_name, 'EXAMPLE');
  assert.equal(e.address_1.postal_code, '28205');
  assert.equal(e.person_owner_1.first_name, 'Alex');
  assert.equal(e.person_owner_1.middle_name, 'Q');
  assert.equal(relsOf(g, 'person_has_mailing_address').length, 2);
  // the latest sale (no TaxParcelSales row) is written from the ownership block, owners as buyers
  assert.equal(e.sales_history_1.ownership_transfer_date, '2011-05-27');
  assert.equal(e.sales_history_1.sale_type, 'TypicallyMotivated');
  assert.equal(e.deed_1.deed_type, 'Warranty Deed');
  assert.equal(relsOf(g, 'sales_history_has_person').length, 2);
});

test('multi-sale: transfer chain, latest sale merged, duplicate rows read once', () => {
  const pid = '10000002';
  const sales = [
    saleRow(pid, { transferid: 1, saleprice: 120000, grantee: 'EXAMPLE CASEY J' }),
    saleRow(pid, { objectid: 2, transferid: 2, saledate: MIDNIGHT_EDT, saleprice: 250000, legalreference: '26500-100', deeddescription: 'DEED STAMPS', grantee: 'SAMPLE ALEX Q' }),
    saleRow(pid, { objectid: 3, transferid: 2, saledate: MIDNIGHT_EDT, saleprice: 250000, legalreference: '26500-100', deeddescription: 'DEED STAMPS', grantee: 'SAMPLE ALEX Q' }),
    saleRow(pid, { objectid: 4, transferid: 3, saledate: Date.UTC(2000, 0, 3, 5), legalreference: '11000-5', deeddescription: 'QUIT CLAIM', naldesc: 'TRANSACTION IS BETWEEN RELATIVES OR RELATED PARTY', salesvalidity: 'E', grantee: 'EXAMPLE HOLDINGS LLC' }),
  ];
  const stats = {};
  const g = buildGroup(caps(pid, { sales }), pid, stats);
  const e = byName(g);
  assert.equal(stats.sales_row_duplicate, 1);
  assert.equal(relsOf(g, 'property_has_sales_history').length, 3);
  assert.deepEqual(g.entities.filter((x) => x.name.startsWith('sales_history_')).map((x) => x.obj.ownership_transfer_date), ['1993-03-30', '2000-01-03', '2011-05-27']);
  assert.equal(e.sales_history_1.purchase_price_amount, 120000);
  assert.equal(e.sales_history_2.sale_type, undefined);
  assert.equal(e.company_buyer_1.name, 'EXAMPLE HOLDINGS LLC');
  assert.equal(e.person_buyer_1.last_name, 'Example');
  // the matched latest transfer: deed type from the Assessor code, current owners (2) as buyers, no grantee entity
  const latest = relsOf(g, 'sales_history_has_person').filter((r) => r.from === 'sales_history_3');
  assert.equal(latest.length, 2);
  const deed3 = relsOf(g, 'sales_history_has_deed').find((r) => r.from === 'sales_history_3');
  assert.equal(e[deed3.to].deed_type, 'Warranty Deed');
  assert.equal(e[deed3.to].book, '26500');
});

test('condo unit: Condominium estate with a unit; no unit in the Seed or the master points: address written, estate and form held', () => {
  const pid = '10000003';
  const gis = [gisRow(pid, { landuse_description: 'CONDOMINIUM', lusecode: 'R300', condo_town_flag: 1, bldgtype: 'RESIDENTIAL CONDOMINIUM < 7 STORIES', address: '200 TOWER ST CHARLOTTE NC', legaldesc: 'UNIT 12 TOWER CONDOS' })];
  const stats = {};
  const g = buildGroup(caps(pid, { gis, cama: [camaRow(pid, { location_address: '200 TOWER ST CHARLOTTE NC', landuse_description: 'CONDOMINIUM' })] }), pid, stats);
  const e = byName(g);
  // decision of 22 Dec, as Clark #997 / Cobb #1009: the unit-less postal address is written and the condo markers the
  // lexicon ties to a unit are held; property_type and usage are kept; the legal's UNIT 12 is never taken
  assert.equal(e.property.property_type, 'Condominium');
  assert.equal(e.property.ownership_estate_type, null);
  assert.equal(e.property.structure_form, null);
  assert.equal(e.address_1.street_number, '200');
  assert.equal(e.address_1.unit_identifier ?? null, null);
  assert.equal(relsOf(g, 'property_has_address').length, 1);
  assert.equal(stats.condo_estate_held_no_unit, 1);
  assert.equal(stats.address_repair_reason_UNIT_REQUIRED_NOT_FOUND, undefined);
  const g2 = buildGroup(caps(pid, { gis, cama: [camaRow(pid, { location_address: '200 TOWER ST UNIT 5 CHARLOTTE NC' })] }), pid, {});
  assert.equal(byName(g2).address_1.unit_identifier, '5');
  assert.equal(byName(g2).property.ownership_estate_type, 'Condominium');
  assert.equal(byName(g2).property.structure_form, 'ApartmentUnit');
});

test('condo-type buildings on a non-condo lot: not an apartment unit, site address linked', () => {
  const pid = '10000013';
  const bld = (i, over = {}) => gisRow(pid, { objectid_1: i, bldgtype: 'RESIDENTIAL CONDOMINIUM < 7 STORIES', resunits: 1, address: null, ...over });
  const gis = [bld(1, { finarea: 2600 }), bld(2, { finarea: 2900 })];
  const stats = {};
  const g = buildGroup(caps(pid, { gis, cama: [camaRow(pid, { location_address: '210 EXAMPLE RD CHARLOTTE NC' })] }), pid, stats);
  const e = byName(g);
  assert.equal(e.property.property_type, 'SingleFamily');
  assert.equal(e.property.ownership_estate_type, undefined);
  assert.equal(e.property.structure_form, undefined);
  assert.equal(e.address_1.street_number, '210');
  assert.equal(e.address_1.unit_identifier ?? null, null);
  assert.equal(relsOf(g, 'property_has_address').length, 1);
  assert.equal(stats.address_repair_reason_UNIT_REQUIRED_NOT_FOUND, undefined);
});

test('repairSiteAddress: structure_form ApartmentUnit or Loft needs a unit, as the lexicon does; with none anywhere it is held', () => {
  const seed = { address: { unnormalized_address: '210 EXAMPLE RD CHARLOTTE NC', city_name: 'CHARLOTTE', source_http_request: null, request_identifier: '10000014' } };
  for (const structure_form of ['ApartmentUnit', 'Loft']) {
    const stats = {}; const prop = { property_type: 'Condominium', structure_form, ownership_estate_type: 'Condominium' };
    assert.equal(repairSiteAddress(seed, prop, [], stats).street_number, '210');
    assert.deepEqual([prop.structure_form, prop.ownership_estate_type, stats.condo_estate_held_no_unit], [null, null, 1]);
    // a property_type Unit needs its unit whatever the estate or form: refused, nothing held
    const s2 = {}; const unit = { property_type: 'Unit', structure_form, ownership_estate_type: 'Condominium' };
    assert.equal(repairSiteAddress(seed, unit, [], s2), null);
    assert.deepEqual([unit.structure_form, unit.ownership_estate_type, s2.address_repair_reason_UNIT_REQUIRED_NOT_FOUND], [structure_form, 'Condominium', 1]);
    // master points naming a unit at this street address (not this parcel's one): refused, nothing held
    const s3 = {}; const p3 = { property_type: 'Condominium', structure_form, ownership_estate_type: 'Condominium' };
    const pts = [{ attributes: { address: '210 EXAMPLE RD 1', txt_addr_unit: '1' } }, { attributes: { address: '210 EXAMPLE RD 2', txt_addr_unit: '2' } }];
    assert.equal(repairSiteAddress(seed, p3, pts, s3), null);
    assert.deepEqual([p3.ownership_estate_type, s3.address_repair_reason_UNIT_REQUIRED_NOT_FOUND], ['Condominium', 1]);
  }
  assert.equal(repairSiteAddress(seed, { property_type: 'SingleFamily', structure_form: 'SingleFamilyDetached' }, [], {}).street_number, '210');
});

test('vacant land: no building, no structure or rooms; square-foot land unit', () => {
  const pid = '10000004';
  const blank = { bldgtype: ' ', yearbuilt: null, effyearblt: null, finarea: null, totalarea: null, bedrooms: null, fullbath: null, halfbath: null, extwall: ' ', heat: ' ', heatfuel: ' ' };
  const gis = [gisRow(pid, { ...blank, landuse_description: 'WASTELAND, SLIVERS, GULLIES, ROCK OUTCROP', vacorimprov: 'VAC', totalac: 21780, landunit: 'SQUARE FEET', heatedarea: 0, address: null })];
  const g = buildGroup(caps(pid, { gis, cama: [camaRow(pid, { location_address: null, locationcity: 'UNINC' })] }), pid, {});
  const e = byName(g);
  assert.equal(e.property.property_type, 'LandParcel');
  assert.equal(e.property.build_status, 'VacantLand');
  assert.equal(e.property.property_usage_type, null);
  assert.equal(e.structure, undefined);
  assert.equal(relsOf(g, 'property_has_layout').length, 0);
  assert.equal(e.lot.lot_area_sqft, 21780);
  assert.equal(e.lot.lot_size_acre, 0.5);
  assert.equal(seedFiles(caps(pid, { gis, cama: [camaRow(pid, { location_address: null, locationcity: 'UNINC' })] }), pid).address.unnormalized_address, null);
});

test('unimproved vacant land is a LandParcel and keeps a street-only site address; with a building or as a condo it keeps its type', () => {
  const pid = '10000014';
  const blank = { bldgtype: ' ', yearbuilt: null, effyearblt: null, finarea: null, totalarea: null, bedrooms: null, fullbath: null, halfbath: null, extwall: ' ', heat: ' ', heatfuel: ' ' };
  const run = (over, camaOver = {}) => {
    const gis = [gisRow(pid, { ...blank, vacorimprov: 'VAC', totalbldgval: 0, heatedarea: 0, address: 'EXAMPLE DR CHARLOTTE NC', ...over })];
    const c = caps(pid, { gis, cama: [camaRow(pid, { location_address: 'EXAMPLE DR CHARLOTTE NC', ...camaOver })] });
    const stats = {};
    const g = buildGroup(c, pid, stats, seedFiles(c, pid));
    return { g, e: byName(g), stats };
  };
  const v = run({});
  assert.equal(v.e.property.property_type, 'LandParcel');
  assert.equal(v.e.property.build_status, 'VacantLand');
  assert.equal(v.e.property.property_usage_type, USAGE['SINGLE FAMILY RESIDENTIAL']);
  assert.equal(v.stats.vacant_land_typed_land_parcel, 1);
  assert.equal(relsOf(v.g, 'property_has_address').length, 1);
  assert.equal(v.e.address_1.street_number, null);
  assert.equal(v.e.address_1.street_name, 'EXAMPLE');
  // improved, or vacant-flagged with a building value: the land use's type, and no street-only link
  for (const over of [{ vacorimprov: 'IMP' }, { totalbldgval: 1000 }]) {
    const r = run(over);
    assert.equal(r.e.property.property_type, 'SingleFamily');
    assert.equal(relsOf(r.g, 'property_has_address').length, 0);
  }
  // a vacant condominium keeps its type
  assert.equal(run({ landuse_description: 'CONDOMINIUM', condo_town_flag: 1 }, { landuse_description: 'CONDOMINIUM' }).e.property.property_type, 'Condominium');
});

test('commercial: LandParcel, company owner, care-of line skipped, no rooms from fixture counts', () => {
  const pid = '10000005';
  const gis = [gisRow(pid, { landuse_description: 'COMMERCIAL', lusecode: 'C700', bldgtype: 'RETAIL FREESTANDING', resunits: 0, bedrooms: 0, fullbath: 6, halfbath: 2, heat: 'PACKAGE ROOF', heatfuel: 'ELECTRIC', foundation: 'SLAB-COMMMERCIAL' })];
  const cama = [camaRow(pid, { landuse_description: 'COMMERCIAL', owner1lastname: 'EXAMPLE RETAIL LLC', owner1firstname: null, owner2lastname: 'C/O EXAMPLE MANAGEMENT', owner2firstname: null })];
  const stats = {};
  const g = buildGroup(caps(pid, { gis, cama }), pid, stats);
  const e = byName(g);
  assert.equal(e.property.property_type, 'LandParcel');
  assert.equal(e.property.property_usage_type, 'Commercial');
  assert.equal(e.structure.foundation_type, 'Slab on Grade');
  assert.equal(e.utility.heating_system_type, null);
  assert.equal(e.utility.heating_fuel_type, 'Electric');
  assert.equal(relsOf(g, 'property_has_layout').length, 0);
  assert.equal(stats.room_counts_not_rooms_of_one_dwelling, 1);
  assert.equal(e.company_owner_1.name, 'EXAMPLE RETAIL LLC');
  assert.equal(stats.owner_line_care_of, 1);
  assert.equal(relsOf(g, 'company_has_mailing_address').length, 1);
});

test('multi-building: one Building layout per building row, units summed, exact duplicate rows read once', () => {
  const pid = '10000006';
  const apt = (i, over = {}) => gisRow(pid, { objectid_1: i, landuse_description: 'MULTI FAMILY', lusecode: 'A500', bldgtype: 'APARTMENT-GARDEN <=3 STORIES', resunits: 12, bedrooms: 24, fullbath: 12, finarea: 11000 + i, address: `${300 + i} EXAMPLE DR CHARLOTTE NC`, ...over });
  const gis = [apt(1), apt(2), apt(2, { objectid_1: 9 }), gisRow(pid, { objectid_1: 3, landuse_description: 'MULTI FAMILY', bldgtype: 'CLUB-LODGE', resunits: 0, bedrooms: null, fullbath: null, halfbath: null, finarea: 2500, heat: 'HEAT PUMP' })];
  const stats = {};
  const g = buildGroup(caps(pid, { gis }), pid, stats);
  const e = byName(g);
  assert.equal(stats.gis_parcel_row_exact_duplicate, 1);
  assert.equal(e.property.property_type, 'Apartment');
  assert.equal(e.property.structure_form, 'MultiFamily5Plus');
  assert.equal(e.property.number_of_units, 24);
  assert.equal(e.structure, undefined);
  const buildings = g.entities.filter((x) => x.obj.space_type === 'Building');
  assert.equal(buildings.length, 3);
  assert.deepEqual(buildings.map((b) => b.obj.building_number), [1, 2, 3]);
  assert.equal(relsOf(g, 'layout_has_structure').length, 3);
  assert.equal(relsOf(g, 'layout_has_utility').length, 3);
  assert.equal(g.entities.filter((x) => x.obj.space_type === 'Bedroom').length, 0); // apartment totals are not rooms
});

test('dwelling rooms under buildings, implausible counts not turned into rooms', () => {
  const pid = '10000007';
  const gis = [gisRow(pid, { objectid_1: 1 }), gisRow(pid, { objectid_1: 2, bldgtype: 'TOWNHOUSE', bedrooms: 2, fullbath: 1, halfbath: 0, finarea: 900 })];
  const g = buildGroup(caps(pid, { gis }), pid, {});
  assert.equal(relsOf(g, 'layout_has_layout').length, 6 + 3);
  assert.ok(g.entities.some((x) => x.obj.space_type_index === '2.1'));
  const stats = {};
  const g2 = buildGroup(caps('10000008', { gis: [gisRow('10000008', { bedrooms: 334 })], cama: [camaRow('10000008')] }), '10000008', stats);
  assert.equal(relsOf(g2, 'property_has_layout').length, 0);
  assert.equal(stats.room_counts_implausible, 1);
});

test('parcel only in cama: built from the Assessor row', () => {
  const pid = '10000009';
  const cama = [camaRow(pid, { landusecode: 'R100', legaldescription: 'L2 M1-1', txt_vacantorimproved: 'IMP', totallandvalue: 40000, totalbuildingvalue: 0, totalvalue: 40000, totalmarketvalue: 40000, landsize: 1, landunitdescription: 'ACRE', tax_mundist: 'MATTHEWS', tax_specialdist: 'NA' })];
  const stats = {};
  const g = buildGroup(caps(pid, { gis: [], cama }), pid, stats);
  const e = byName(g);
  assert.equal(stats.parcel_without_gis_parcels_row, 1);
  assert.equal(e.property.property_legal_description_text, 'L2 M1-1');
  assert.equal(e.tax_1.property_land_amount, 40000);
  assert.equal(e.lot.lot_size_acre, 1);
});

test('names, deeds, sale types, classes', () => {
  assert.deepEqual(ownerOf('SAMPLE', 'ALEX Q JR'), { kind: 'person', first_name: 'Alex', last_name: 'Sample', middle_name: 'Q', suffix_name: 'Jr.' });
  assert.equal(ownerOf('EXAMPLE CENTER OF GREATER', 'TOWN').kind, 'company');
  assert.equal(ownerOf('EXAMPLE CENTER OF GREATER', 'TOWN').name, 'EXAMPLE CENTER OF GREATER TOWN');
  assert.equal(ownerOf('C/O SOMEONE', null).kind, 'care_of');
  assert.deepEqual(granteeOf('SAMPLE,ALEX Q'), { kind: 'person', first_name: 'Alex', last_name: 'Sample', middle_name: 'Q', suffix_name: null });
  assert.equal(granteeOf('SAMPLE PAT R/T/U/A').kind, 'unparsed');
  assert.deepEqual(legalRef('20560 -985'), { book: '20560', page: '985' });
  assert.equal(legalRef('25825-'), null);
  assert.equal(saleType(' ', ' '), 'TypicallyMotivated');
  assert.equal(saleType('PROBATE', 'PB'), 'ProbateSale');
  assert.equal(saleType('FORECLOSURE', 'FC'), null);
  assert.equal(propertyType('MULTI FAMILY DUPLEX/TRIPLEX', 'DUPLEX-TRIPLEX-QUADRAPLEX', 2), 'Duplex');
  assert.equal(propertyType('TOWN HOUSE SFR', 'TOWNHOUSE', 1), 'Townhouse');
  // lexicon #238: common areas and right of way / wasteland are land parcels (the deprecated types are not written)
  assert.equal(propertyType('CONDOMINIUM COMMON AREA', null, 0), 'LandParcel');
  assert.equal(propertyType('SINGLE FAMILY RESIDENTIAL - COMMON', null, 0), 'LandParcel');
  assert.equal(propertyType('RIGHT OF WAY', null, 0), 'LandParcel');
  assert.equal(propertyType('WASTELAND, SLIVERS, GULLIES, ROCK OUTCROP', null, 0), 'LandParcel');
  assert.equal(propertyType('MOBILE HOME SUBDIVISION', 'MANUFACTURED HOME-SINGLEWIDE', 1), 'ManufacturedHousingSingleWide');
  assert.equal(structureForm('DUPLEX-TRIPLEX-QUADRAPLEX', 3), 'Triplex');
  assert.equal(heating('FORCED AIR - DUCTED', 'ELECTRIC'), 'ElectricFurnace');
  assert.equal(USAGE['HOTEL/MOTEL > 6 FLOORS'], 'Hotel');
});

test('parcelRows: objectid_1 order', () => {
  const pid = '10000010';
  const rows = parcelRows({ 'gis-parcels': cap(pid, 'x', [gisRow(pid, { objectid_1: 5, finarea: 1 }), gisRow(pid, { objectid_1: 2, finarea: 2 })]) });
  assert.deepEqual(rows.map((r) => r.attributes.objectid_1), [2, 5]);
});

test('handler: reads captures through ctx and writes entities and relationships', async () => {
  const pid = '10000011';
  const c = caps(pid);
  const written = { json: [], rel: [] };
  const listed = { captures: Object.keys(c).map((n) => ({ name: n, path: `captures/${n}.json` })) };
  const { parcel, address, request } = seedFiles(c, pid);
  const ctx = {
    input: { parcel, address, source_http_request: request, captures: listed },
    readCapture: async (n) => JSON.stringify(c[n]),
    writeJson: async (name, obj) => written.json.push(name),
    writeRelationship: async (r) => written.rel.push(r.type),
  };
  await handler(ctx);
  assert.ok(written.json.includes('property'));
  assert.ok(written.rel.includes('property_has_parcel'));
  await assert.rejects(handler({ ...ctx, input: { parcel, captures: { captures: [] } } }), /neither gis-parcels nor cama/);
  // the Seed of the input zip is required and must be this parcel's: no Seed is rebuilt from the rows
  await assert.rejects(handler({ ...ctx, input: { parcel, captures: listed } }), /the input Seed is not the Seed of 10000011/);
  await assert.rejects(handler({ ...ctx, input: { address, captures: listed } }));
  await assert.rejects(handler({ ...ctx, input: { parcel: { ...parcel, parcel_identifier: '10000099' }, address, captures: listed } }), /capture gis-parcels is for 10000011, not 10000099/);
});

// A registered Seed as the published group has it: "<street>, <unit> <city> NC", the city in city_name.
const regSeed = (pid, text, city) => ({
  parcel: { parcel_identifier: pid, request_identifier: pid, source_http_request: { method: 'GET', url: 'https://example.invalid/q' } },
  address: { country_code: 'US', request_identifier: pid, source_http_request: { method: 'GET', url: 'https://example.invalid/q' }, state_code: 'NC', unnormalized_address: text, ...(city ? { city_name: city } : {}) },
});

test('siteText: the registered Seed text forms', () => {
  assert.deepEqual(siteText({ unnormalized_address: '100 EXAMPLE DR CHARLOTTE NC', city_name: 'CHARLOTTE' }), { text: '100 EXAMPLE DR CHARLOTTE NC', city: 'CHARLOTTE', street: '100 EXAMPLE DR', unit: null, rejected: null });
  assert.deepEqual(siteText({ unnormalized_address: '100 EXAMPLE LN, 4B CORNELIUS NC', city_name: 'CORNELIUS' }), { text: '100 EXAMPLE LN UNIT 4B CORNELIUS NC', city: 'CORNELIUS', street: '100 EXAMPLE LN', unit: '4B', rejected: null });
  assert.deepEqual(siteText({ unnormalized_address: '7 SAMPLE RD UNINC NC -28078' }), { text: '7 SAMPLE RD UNINC NC 28078', city: 'UNINC', street: '7 SAMPLE RD', unit: null, rejected: null });
  // one letter: a unit only when a master address point names it at this street address
  const pt = (address, unit) => ({ attributes: { address, txt_addr_unit: unit } });
  const a = { unnormalized_address: '100 EXAMPLE LN, A CORNELIUS NC', city_name: 'CORNELIUS' };
  assert.deepEqual(siteText(a, [pt('100 EXAMPLE LN A', 'A')]), { text: '100 EXAMPLE LN UNIT A CORNELIUS NC', city: 'CORNELIUS', street: '100 EXAMPLE LN', unit: 'A', rejected: null });
  assert.deepEqual(siteText(a), { text: '100 EXAMPLE LN CORNELIUS NC', city: 'CORNELIUS', street: '100 EXAMPLE LN', unit: null, rejected: 'A' });
  assert.equal(siteText(a, [pt('100 EXAMPLE LN B', 'B'), pt('101 EXAMPLE LN A', 'A')]).unit, null);
  // words and directions after the comma are no unit
  for (const w of ['REAR', 'FRONT', 'LOT', 'BLDG', 'EXT', 'W', 'NE']) {
    const s = siteText({ unnormalized_address: `100 EXAMPLE LN, ${w} CORNELIUS NC`, city_name: 'CORNELIUS' }, [pt('100 EXAMPLE LN', null)]);
    assert.deepEqual([s.text, s.unit, s.rejected], ['100 EXAMPLE LN CORNELIUS NC', null, w], w);
  }
  assert.equal(siteText({ unnormalized_address: '9 ODD PL, SOMEWHERE' }).street, '9 ODD PL');
  // the county's "(n)" marker of a repeated street name is dropped from the street, never folded into it
  assert.deepEqual(siteText({ unnormalized_address: '6739 EXAMPLE RD (2) CHARLOTTE NC', city_name: 'CHARLOTTE' }),
    { text: '6739 EXAMPLE RD CHARLOTTE NC', city: 'CHARLOTTE', street: '6739 EXAMPLE RD', unit: null, rejected: null, marker: '2' });
  assert.deepEqual(siteText({ unnormalized_address: '636 EXAMPLE ST (3), 4B CHARLOTTE NC -28202', city_name: 'CHARLOTTE' }),
    { text: '636 EXAMPLE ST UNIT 4B CHARLOTTE NC 28202', city: 'CHARLOTTE', street: '636 EXAMPLE ST', unit: '4B', rejected: null, marker: '3' });
  assert.equal(siteText({ unnormalized_address: 'EXAMPLE RD (2) UNINC NC' }).text, 'EXAMPLE RD UNINC NC');
  // a bracket anywhere else is left to the rules (which refuse it)
  assert.equal(siteText({ unnormalized_address: '472 EXAMPLE LN(472,474 CHARLOTTE NC', city_name: 'CHARLOTTE' }).marker, undefined);
});

test('condo unit: the unit after the comma of the Seed text, else the one unit of the master address points', () => {
  const pid = '10000021';
  const gis = [gisRow(pid, { landuse_description: 'CONDOMINIUM', condo_town_flag: 1, bldgtype: 'RESIDENTIAL CONDOMINIUM < 7 STORIES' })];
  const c = caps(pid, { gis, points: [addrPoint(pid, { address: '300 TOWER ST 12', txt_addr_unit: '12', cde_zip1: '28202' })] });
  const a = byName(buildGroup(c, pid, {}, regSeed(pid, '300 TOWER ST, 4B CHARLOTTE NC', 'CHARLOTTE'))).address_1;
  assert.deepEqual([a.street_number, a.unit_identifier, a.city_name], ['300', '4B', 'CHARLOTTE']);
  const stats = {};
  const b = byName(buildGroup(c, pid, stats, regSeed(pid, '300 TOWER ST CHARLOTTE NC', 'CHARLOTTE'))).address_1;
  assert.deepEqual([b.unit_identifier, b.postal_code], ['12', '28202']);
  assert.equal(stats.address_unit_from_master_address, 1);
  // a word after the comma that is no unit: counted, and no unit is borrowed (it would contradict the Seed)
  const s3 = {};
  assert.equal(byName(buildGroup(c, pid, s3, regSeed(pid, '300 TOWER ST, REAR CHARLOTTE NC', 'CHARLOTTE'))).address_1, undefined);
  assert.deepEqual([s3.address_word_after_comma_not_a_unit, s3.address_repair_reason_UNIT_REQUIRED_NOT_FOUND, s3.address_unit_from_master_address], [1, 1, undefined]);
  // "300 TOWER ST, B" with only a master point for unit A: B is unconfirmed, and A is not borrowed
  const cA = caps(pid, { gis, points: [addrPoint(pid, { address: '300 TOWER ST A', txt_addr_unit: 'A' })] });
  const s5 = {};
  assert.equal(byName(buildGroup(cA, pid, s5, regSeed(pid, '300 TOWER ST, B CHARLOTTE NC', 'CHARLOTTE'))).address_1, undefined);
  assert.deepEqual([s5.address_word_after_comma_not_a_unit, s5.address_repair_reason_UNIT_REQUIRED_NOT_FOUND, s5.address_unit_from_master_address], [1, 1, undefined]);
  // "300 TOWER ST, A" confirmed by that point: unit A
  assert.equal(byName(buildGroup(cA, pid, {}, regSeed(pid, '300 TOWER ST, A CHARLOTTE NC', 'CHARLOTTE'))).address_1.unit_identifier, 'A');
  // a master point at the address without a unit: no unit is borrowed
  const c4 = caps(pid, { gis, points: [addrPoint(pid, { address: '300 TOWER ST 12', txt_addr_unit: '12' }), addrPoint(pid, { address: '300 TOWER ST' })] });
  const s4 = {};
  assert.equal(byName(buildGroup(c4, pid, s4, regSeed(pid, '300 TOWER ST CHARLOTTE NC', 'CHARLOTTE'))).address_1, undefined);
  assert.equal(s4.address_repair_reason_UNIT_REQUIRED_NOT_FOUND, 1);
  // two units at the address: none chosen
  const c2 = caps(pid, { gis, points: [addrPoint(pid, { address: '300 TOWER ST 12', txt_addr_unit: '12' }), addrPoint(pid, { address: '300 TOWER ST 14', txt_addr_unit: '14' })] });
  const s2 = {};
  assert.equal(byName(buildGroup(c2, pid, s2, regSeed(pid, '300 TOWER ST CHARLOTTE NC', 'CHARLOTTE'))).address_1, undefined);
  assert.equal(s2.address_repair_reason_UNIT_REQUIRED_NOT_FOUND, 1);
});

test('registered Seed and geometry: the Seed given is repaired, the published geometry written verbatim', async () => {
  const pid = '10000022';
  const geometry = [{ polygon: [{ latitude: 35.2, longitude: -80.8 }, { latitude: 35.3, longitude: -80.8 }, { latitude: 35.2, longitude: -80.8 }], request_identifier: pid, source_http_request: { method: 'GET', url: 'https://example.invalid/q' } }];
  const c = { ...caps(pid), 'registered-seeds': { parcel_identifier: pid, source: { cid: 'bxyz' }, property_cid: 'bseed', geometry } };
  const seed = regSeed(pid, '102 OTHER DR UNINC NC');
  const g = buildGroup(c, pid, {}, seed);
  const e = byName(g);
  // the published geometry as it was, but for request_identifier and source_http_request (lexicon #225: linked)
  assert.deepEqual(e.geometry_1, { polygon: geometry[0].polygon });
  assert.deepEqual(relsOf(g, 'parcel_has_geometry').map((r) => [r.from, r.to]), [['parcel', 'geometry_1']]);
  const gr = relsOf(g, 'geometry_has_source_http_request');
  assert.deepEqual([gr.length, gr[0].from, e[gr[0].to]], [1, 'geometry_1', geometry[0].source_http_request]);
  assert.deepEqual([e.address_1.street_number, e.address_1.street_name, e.address_1.city_name ?? null], ['102', 'OTHER', null]);
  // handler: the Seed comes from ctx.input
  const written = {};
  await handler({
    input: { parcel: seed.parcel, address: seed.address, captures: { captures: Object.keys(c).map((n) => ({ name: n, path: `captures/${n}.json` })) } },
    readCapture: async (n) => JSON.stringify(c[n]),
    writeJson: async (name, obj) => { written[name] = obj; },
    writeRelationship: async () => {},
  });
  assert.equal(written.address_1.street_name, 'OTHER');
  assert.deepEqual(written.geometry_1, { polygon: geometry[0].polygon });
});

test('repairSiteAddress: a LandParcel with a street but no house number links the street with no number', () => {
  const seed = (t) => ({ address: { unnormalized_address: t, source_http_request: null, request_identifier: '10000015' } });
  const stats = {};
  const a = repairSiteAddress(seed('NANTZ RD UNINC NC -28031'), { property_type: 'LandParcel' }, [], stats);
  assert.deepEqual([a.street_number, a.street_name, a.street_suffix_type, a.city_name, a.state_code, a.postal_code, a.unit_identifier], [null, 'NANTZ', 'Rd', null, 'NC', '28031', null]);
  assert.deepEqual([stats.address_repaired, stats.address_repaired_land_street_only], [1, 1]);
  assert.equal(repairSiteAddress({ address: { ...seed('8TH ST CHARLOTTE NC').address, city_name: 'CHARLOTTE' } }, { property_type: 'LandParcel' }, [], {}).street_name, '8TH');
  // anything else without a house number stays unlinked: the lexicon needs a street_number for it
  for (const property_type of ['VacantLand', 'ResidentialCommonElementsAreas', 'SingleFamily']) {
    const s = {};
    assert.equal(repairSiteAddress(seed('NANTZ RD UNINC NC'), { property_type }, [], s), null);
    assert.equal(s.address_repair_reason_NO_HOUSE_NUMBER, 1);
  }
  // a zero house number is no house number (option A, Mykyta 18 Dec): the street is linked without it
  const s0 = {};
  const z = repairSiteAddress(seed('0 CHERYL LN UNINC NC'), { property_type: 'LandParcel' }, [], s0);
  assert.deepEqual([z.street_number, z.street_name, z.street_suffix_type, z.state_code], [null, 'CHERYL', 'Ln', 'NC']);
  assert.deepEqual([s0.address_zero_house_number_dropped, s0.address_repaired_land_street_only], [1, 1]);
  // ...but only for a LandParcel
  const s1 = {};
  assert.equal(repairSiteAddress(seed('0 CHERYL CR UNINC NC'), { property_type: 'SingleFamily' }, [], s1), null);
  assert.equal(s1.address_repair_reason_NO_HOUSE_NUMBER, 1);
});

test('repairSiteAddress: a "(n)" repeated-street marker is dropped; ZIP from the master points at the plain street', () => {
  const seed = (t) => ({ address: { unnormalized_address: t, city_name: 'CHARLOTTE', source_http_request: null, request_identifier: '10000017' } });
  const pt = { attributes: { address: '6739 EXAMPLE RD', txt_addr_unit: null, cde_zip1: '28213', nme_po_city: 'CHARLOTTE' } };
  const s = {};
  const a = repairSiteAddress(seed('6739 EXAMPLE RD (2) CHARLOTTE NC'), { property_type: 'SingleFamily' }, [pt], s);
  assert.deepEqual([a.street_number, a.street_name, a.street_suffix_type, a.unit_identifier, a.city_name, a.postal_code], ['6739', 'EXAMPLE', 'Rd', null, 'CHARLOTTE', '28213']);
  assert.deepEqual([s.address_street_marker_dropped, s.address_repaired, s.address_postal_code_from_master_address], [1, 1, 1]);
  // a street-only text: a LandParcel keeps the street; anything else still needs a house number
  assert.deepEqual([repairSiteAddress(seed('EXAMPLE RD (2) CHARLOTTE NC'), { property_type: 'LandParcel' }, [], {}).street_name], ['EXAMPLE']);
  const s2 = {};
  assert.equal(repairSiteAddress(seed('EXAMPLE RD (2) CHARLOTTE NC'), { property_type: 'SingleFamily' }, [], s2), null);
  assert.equal(s2.address_repair_reason_NO_HOUSE_NUMBER, 1);
});

test('repairSiteAddress: a street-only LandParcel link is skipped when the street would come out wrong', () => {
  const seed = (t, c) => ({ address: { unnormalized_address: t, ...(c ? { city_name: c } : {}), source_http_request: null, request_identifier: '10000016' } });
  for (const [t, c] of [['N C 73 HY UNINC NC'], ['W T HARRIS BV CHARLOTTE NC', 'CHARLOTTE'], ['WEST BV CHARLOTTE NC', 'CHARLOTTE'], ['NORTHEAST PY UNINC NC']]) {
    const s = {};
    assert.equal(repairSiteAddress(seed(t, c), { property_type: 'LandParcel' }, [], s), null, t);
    assert.deepEqual([s.address_land_street_only_unclear, s.address_repair_reason_NO_HOUSE_NUMBER], [1, 1], t);
  }
  assert.equal(repairSiteAddress(seed('PARK RD UNINC NC'), { property_type: 'LandParcel' }, [], {}).street_name, 'PARK');
  assert.equal(repairSiteAddress(seed('W CATAWBA AV UNINC NC'), { property_type: 'LandParcel' }, [], {}).street_name, 'CATAWBA');
});

// ---------------------------------------------------------------- map: recording what each field was read from
// A stand-in for elephant-cli's ctx.map: reads the value at the keys and remembers the call.
function recorder(c) {
  const calls = [];
  const map = (capture, keys, target) => {
    calls.push({ capture, keys, ...target });
    return keys.reduce((node, k) => (node == null ? undefined : node[k]), c[capture]);
  };
  return { map, calls };
}
const recorded = (calls, entity, field) => calls.filter((x) => x.entity === entity && x.field === field).map((x) => [x.capture, ...x.keys].join('.'));
const mapFixture = () => {
  const pid = '10000031';
  const sales = [saleRow(pid, { transferid: 1, saleprice: 120000, grantee: 'EXAMPLE CASEY J' })];
  const c = caps(pid, { sales, points: [addrPoint(pid)] });
  c['registered-seeds'] = { parcel_identifier: pid, geometry: [{ request_identifier: pid, polygon: [{ latitude: 35.1, longitude: -80.1 }, { latitude: 35.2, longitude: -80.1 }, { latitude: 35.1, longitude: -80.1 }] }] };
  return { pid, c, seed: regSeed(pid, '100 EXAMPLE DR UNINC NC', null) };
};

test('map: recording changes no entity, value or relationship', () => {
  const { pid, c, seed } = mapFixture();
  const plain = buildGroup(structuredClone(c), pid, {}, seed);
  const { map, calls } = recorder(c);
  assert.deepEqual(buildGroup(c, pid, {}, seed, map), plain);
  assert.ok(calls.length > 0);
});

test('map: each filled field is recorded from the keys of the capture it was read from', () => {
  const { pid, c, seed } = mapFixture();
  const { map, calls } = recorder(c);
  const e = byName(buildGroup(c, pid, {}, seed, map));
  assert.deepEqual(recorded(calls, 'property', 'parcel_identifier'), ['gis-parcels.records.0.attributes.parcelid']);
  assert.deepEqual(recorded(calls, 'property', 'property_usage_type'), ['gis-parcels.records.0.attributes.landuse_description']);
  assert.deepEqual(recorded(calls, 'property', 'livable_floor_area'), ['gis-parcels.records.0.attributes.heatedarea']);
  assert.deepEqual(recorded(calls, 'lot', 'lot_size_acre'), ['gis-parcels.records.0.attributes.totalac', 'gis-parcels.records.0.attributes.landunit']);
  assert.deepEqual(recorded(calls, 'tax_1', 'property_market_value_amount'), ['gis-parcels.records.0.attributes.totmarkval']);
  assert.deepEqual(recorded(calls, 'tax_jurisdiction_1', 'jurisdiction_name'), ['gis-parcels.records.0.attributes.taxmundist']);
  assert.deepEqual(recorded(calls, 'structure', 'roof_covering_material'), ['gis-parcels.records.0.attributes.roofcover']);
  assert.deepEqual(recorded(calls, 'utility', 'heating_system_type'), ['gis-parcels.records.0.attributes.heat', 'gis-parcels.records.0.attributes.heatfuel']);
  assert.deepEqual(recorded(calls, 'layout_1', 'space_type'), ['gis-parcels.records.0.attributes.bedrooms']);
  assert.deepEqual(recorded(calls, 'person_owner_1', 'last_name'), ['cama.records.0.attributes.owner1lastname']);
  assert.deepEqual(recorded(calls, 'geometry_1', 'polygon'), ['registered-seeds.geometry.0.polygon']);
  // UNINC: the postal city and ZIP of address_1 come from the master address point
  assert.deepEqual(recorded(calls, 'address_1', 'postal_code'), ['gis-master-address.records.0.attributes.cde_zip1']);
  assert.deepEqual(recorded(calls, 'address_1', 'city_name'), ['gis-master-address.records.0.attributes.nme_po_city']);
  assert.deepEqual(recorded(calls, 'address_1', 'street_name'), []); // a registered Seed text that is not today's cama text
  const older = Object.entries(e).find(([n, o]) => n.startsWith('sales_history_') && o.ownership_transfer_date === '1993-03-30')[0];
  assert.deepEqual(recorded(calls, older, 'ownership_transfer_date'), ['gis-sales.records.0.attributes.saledate']);
  for (const x of calls) {
    assert.ok(e[x.entity] && e[x.entity][x.field] != null, `${x.entity}.${x.field}`);
    assert.ok(x.keys.reduce((node, k) => node[k], c[x.capture]) != null, x.keys.join('.'));
  }
  assert.equal(calls.find((x) => x.entity === 'mailing_address_1').class, 'normalized_address');
  assert.equal(calls.find((x) => x.entity === 'tax_jurisdiction_1').class, 'tax_jurisdiction');
  assert.equal(calls.find((x) => x.entity === 'person_owner_1').class, 'person');
});

test('map: a Seed that is what the rows give is recorded from the column its text was read from', () => {
  const { pid, c } = mapFixture();
  const seed = seedFiles(c, pid);
  const { map, calls } = recorder(c);
  buildGroup(c, pid, {}, seed, map);
  assert.deepEqual(recorded(calls, 'address_1', 'street_name'), ['cama.records.0.attributes.location_address']);
  assert.deepEqual(recorded(calls, 'address_1', 'city_name'), ['cama.records.0.attributes.location_address', 'cama.records.0.attributes.locationcity']);
  assert.deepEqual(recorded(calls, 'address_1', 'state_code'), ['cama.records.0.attributes.location_address']); // "... CHARLOTTE NC"
});

test('map: a ZIP+4 at the end of the Seed text is recorded from that text', () => {
  const { pid, c } = mapFixture();
  c.cama.records[0].attributes.location_address = '100 EXAMPLE DR, CHARLOTTE NC 28205-1234';
  const seed = seedFiles(c, pid);
  const { map, calls } = recorder(c);
  const e = byName(buildGroup(c, pid, {}, seed, map));
  assert.equal(e.address_1.plus_four_postal_code, '1234');
  assert.deepEqual(recorded(calls, 'address_1', 'plus_four_postal_code'), ['cama.records.0.attributes.location_address']);
  assert.deepEqual(recorded(calls, 'address_1', 'state_code'), ['cama.records.0.attributes.location_address']);
  for (const x of calls.filter((x) => x.entity === 'address_1')) assert.ok(e.address_1[x.field] != null, x.field);
});

test('handler(ctx): records through ctx.map when elephant-cli offers it', async () => {
  const { pid, c, seed } = mapFixture();
  const calls = [];
  await handler({ input: { parcel: seed.parcel, address: seed.address, source_http_request: seed.request, captures: { captures: Object.keys(c).map((name) => ({ name })) } },
    readCapture: async (n) => JSON.stringify(c[n]), writeJson: async () => {}, writeRelationship: async () => {},
    map: (capture, keys, target) => calls.push({ capture, keys, target }) });
  assert.ok(calls.some((x) => x.target.entity === 'property' && x.target.field === 'property_usage_type'));
});

test('mailingAddress: the street line split by the shared rules; city, state and ZIP from their columns; nothing invented', () => {
  const st = {};
  const a = mailingAddress({ lines: ['C/O EXAMPLE TRUST', '4500 N SAMPLE RD STE 200'], city: 'Charlotte', state: 'nc', zip: '28211-1234' }, st);
  assert.deepEqual([a.street_number, a.street_pre_directional_text, a.street_name, a.street_suffix_type, a.unit_identifier, a.city_name, a.state_code, a.postal_code],
    ['4500', 'N', 'SAMPLE', 'Rd', '200', 'CHARLOTTE', 'NC', '28211']);
  assert.equal(st.mailing_address_street_split, 1);
  // a PO box is no street: street parts null, city / state / ZIP kept
  const b = mailingAddress({ lines: ['PO BOX 1234', ''], city: 'CHARLOTTE', state: 'NC', zip: '28200' }, st);
  assert.deepEqual([b.street_number, b.street_name, b.city_name, b.state_code, b.postal_code, b.country_code], [null, null, 'CHARLOTTE', 'NC', '28200', null]);
  assert.equal(st.mailing_address_street_not_split, 1);
  // every normalized_address key is present
  assert.deepEqual(Object.keys(b).sort(), ['city_name', 'country_code', 'plus_four_postal_code', 'postal_code', 'route_number', 'state_code', 'street_name',
    'street_number', 'street_post_directional_text', 'street_pre_directional_text', 'street_suffix_type', 'unit_identifier']);
  // a value failing the lexicon pattern is left null; with nothing known no address is written
  assert.equal(mailingAddress({ lines: ['PO BOX 1'], city: 'ST. LOUIS', state: 'MO', zip: '' }).city_name, null);
  assert.equal(mailingAddress({ lines: ['SOMEWHERE ABROAD'], city: '', state: '', zip: '' }, st), null);
  assert.equal(st.mailing_address_not_written_nothing_known, 1);
});
