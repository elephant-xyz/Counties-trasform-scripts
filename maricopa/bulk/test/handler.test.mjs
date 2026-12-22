// node --test maricopa/bulk/test/*.test.mjs — synthetic fixtures only (invented parcels, names and addresses).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { landFacts, buildGroup, handler, seedFiles, situsKey, pointKey, classify, outerRings, stateplaneToLatLon, parkCodes, patios, parseSTR, sourceRequest, startsWithHouseNumber, ownersOf, mailingAddress, rollSaleMonth, requestClassOf } from '../handler.js';
import { pipeRows, commercialRecord, commercialApn, parcelFeatures, COMMERCIAL_FIELDS, COMPONENT_FIELDS } from '../split.mjs';
import { zipFiles, zipEntries, zipMemberStream } from '../zip.mjs';

const URL_SECURED = 'https://www.arcgis.com/sharing/rest/content/items/936bbba512bf4c368618cc6e79e64668/data';
const URL_RES = 'https://www.arcgis.com/sharing/rest/content/items/e22983d41d91490d90965544b718a120/data';
const URL_COM = 'https://www.arcgis.com/sharing/rest/content/items/12ce08cf4d264f9d97bb7ef4d6eb9944/data';
const URL_SALES = 'https://www.arcgis.com/sharing/rest/content/items/f3484c72a938497286adc4e5de7e9963/data';
const URL_LAND = 'https://www.arcgis.com/sharing/rest/content/items/efa5c41c405e432e9162459ad2589d16/data';
const URL_GIS = 'https://www.arcgis.com/sharing/rest/content/items/c937f17330f64e64abd41976fc8bb17f/data';
const PAGE = 'https://services.arcgis.com/x/ArcGIS/rest/services/Parcel_Data_View/FeatureServer/0/query?where=OBJECTID+%3E%3D+1&f=json';
const PTS = 'https://gis.maricopa.gov/arcgis/rest/services/GIO/PermittingSupport/MapServer/0/query?where=1%3D1&f=json';
const src = (url, at = '2026-11-24T00:00:00.000Z') => ({ request: { method: 'GET', url }, captured_at: at });

const SECURED = {
  FolioKey: '99900001', OwnerName: 'EXAMPLE OWNER', MailingAddress1: '1 MAIL ST', SitusAddress: '1234 E EXAMPLE RD', SitusUnitNumber: '', SitusCity: 'Phoenix',
  SitusPostalCode: '85001', PropertyType: 'RESIDENTIAL', DeedNumber: '20200000001', DeedDate: '03152020', DeedType: 'WD', LandValue: '50000',
  ImprovementValue: '200000', FCV: '250000', AssessedFCV: '25000', LPV: '180000', AssessedLPV: '18000', PUC: '0131', Lot: '12', Parcel_Block: '',
  Parcel_Tract: '', LivingArea: '1800', TotalSqFt: '7200', ConstrYear: '1999', PoolSize: '0', SalePrice: '300000', SaleDate: '032020', MCR_Key: '1',
  MCR_Name: 'EXAMPLE ESTATES', NumUnits: '', TaxAreaCode: '1',
};
const RESIDENTIAL = {
  ParcelNumber: '99900001', ProportionComplete: '1.00', Class: 'CLASS R3', StoryCount: '2', AirConditioningType: 'RF - REFRIGERATION', HeatingType: 'Yes',
  BathroomFixtures: '9', ExteriorWallMaterial: 'FS - FRAME STUCCO', RoofMaterial: 'CT - CONCRETE TILE', RoofStyle: '', ConstructionYear: '1999',
  TotalLivingSqFt: '1800', '1stFloor': '1000', '2ndFloor': '800', '3rdFloor': '0', Basement: '0', ParkCode: 'G2-450 ; C1-200', Patios: 'CV-300 ; UC-120',
  PoolSqFt: '400',
};
// a 100 ft square near Phoenix, clockwise (an outer ring in a shapefile)
const SQUARE = { type: 15, parts: [0], points: [[630000, 880000], [630000, 880100], [630100, 880100], [630100, 880000], [630000, 880000]] };
const gisRec = (apn, extra = {}) => ({ record_number: 1, deleted: false, attributes: { APN: apn, STR: '32 2N 2E', ...extra }, shape: SQUARE });

function caps(o = {}) {
  const s = { ...SECURED, ...(o.secured || {}) };
  const apn = s.FolioKey;
  return {
    cama: {
      parcel_identifier: apn,
      source: { secured: src(URL_SECURED), residential: src(URL_RES), commercial: src(URL_COM) },
      records: { secured: [s], residential: o.residential === undefined ? [] : o.residential, commercial: o.commercial || [], apartment: [] },
    },
    'sales-affidavits': { parcel_identifier: apn, source: src(URL_SALES), records: o.sales || [] },
    'gis-parcels': { parcel_identifier: apn, source: src(URL_GIS), records: o.gis || [gisRec(apn)] },
    'gis-parcel-values': { parcel_identifier: apn, source: src(PAGE.split('?')[0]), records: o.values || [] },
    'gis-address-points': { parcel_identifier: apn, source: src(PTS.split('?')[0]), records: o.points || [] },
    ...(o.land ? { 'land-components': { parcel_identifier: apn, source: src(URL_LAND), records: o.land } } : {}),
  };
}
const byName = (g) => Object.fromEntries(g.entities.map((e) => [e.name, e.obj]));
const rels = (g, type) => g.relationships.filter((r) => r.type === type);
// lexicon #225: an entity's request is the source_http_request entity it links to
const reqOf = (g, name) => { const r = g.relationships.find((x) => x.from === name && x.type.endsWith('_has_source_http_request')); return r ? byName(g)[r.to] : undefined; };

test('Seed: published address rule, unit, lot; no situs -> null address', () => {
  const req = { method: 'GET', url: URL_SECURED };
  const a = seedFiles(SECURED, req);
  assert.deepEqual(a.parcel, { parcel_identifier: '99900001' });
  assert.deepEqual(a.request, req);
  assert.equal('source_http_request' in a.address || 'request_identifier' in a.address, false);
  assert.equal(a.address.unnormalized_address, '1234 E EXAMPLE RD, PHOENIX, AZ 85001');
  assert.equal(a.address.city_name, 'PHOENIX'); assert.equal(a.address.postal_code, '85001'); assert.equal(a.address.lot, '12');
  assert.equal('block' in a.address, false);
  const u = seedFiles({ ...SECURED, SitusUnitNumber: '# 104' }, req);
  assert.equal(u.address.unnormalized_address, '1234 E EXAMPLE RD #104, PHOENIX, AZ 85001'); assert.equal(u.address.unit_identifier, '104');
  const v = seedFiles({ ...SECURED, SitusAddress: '', Lot: '', Parcel_Block: 'B' }, req);
  assert.deepEqual(v.address, { unnormalized_address: null, block: 'B' });
  assert.equal(situsKey(SECURED), '1234 E EXAMPLE RD|PHOENIX|85001');
  assert.equal(pointKey({ PropertyFullStreetAddress: '1234 E EXAMPLE RD', PropertyCity: 'PHOENIX', PropertyZipCode: '85001' }), situsKey(SECURED));
});

test('residential: property, structure, utility, outdoor layouts, taxes, lot, geometry, located address', () => {
  const g = buildGroup(caps({
    residential: [RESIDENTIAL],
    values: [{ page: 'pages/p-00001.json.gz', request: { method: 'GET', url: PAGE }, attributes: { OBJECTID: 7, APN: '99900001', ParcelValuationYear: 2026, FullCashValue: 240000, LandFullCashValue: 48000, ImprovementFullCashValue: 192000, AssessedLimitedPropertyValue: 17000 } }],
    points: [{ page: 'pages/0000.json', request: { method: 'GET', url: PTS }, attributes: { PropertyFullStreetAddress: '1234 E EXAMPLE RD' }, geometry: { x: -112.01234567, y: 33.45678912 } }],
  }), '99900001');
  const e = byName(g);
  assert.equal(e.property.property_type, 'SingleFamily'); assert.equal(e.property.structure_form, 'SingleFamilyDetached');
  assert.equal(e.property.livable_floor_area, '1800'); assert.equal(e.property.build_status, 'Improved'); assert.equal(e.property.subdivision, 'EXAMPLE ESTATES');
  assert.equal(e.structure.exterior_wall_material_primary, 'Stucco'); assert.equal(e.structure.primary_framing_material, 'Wood Frame');
  assert.equal(e.structure.roof_covering_material, 'Concrete Tile'); assert.equal(e.structure.number_of_stories, 2);
  assert.equal(e.structure.finished_base_area, 1000); assert.equal(e.structure.finished_upper_story_area, 800);
  assert.equal(reqOf(g, 'structure').url, URL_RES);
  assert.equal(e.utility.plumbing_fixture_count, 9);
  const lays = g.entities.filter((x) => x.name.startsWith('layout_')).map((x) => [x.obj.space_type, x.obj.space_type_index, x.obj.size_square_feet]);
  assert.deepEqual(lays, [['Carport', '1', 200], ['Patio', '1', 300], ['Patio', '2', 120], ['Pool Area', '1', 400]]); // garage: attachment not stated
  assert.deepEqual([e.tax_1.tax_year, e.tax_1.property_market_value_amount, e.tax_1.property_assessed_value_amount], [2027, 250000, 18000]);
  assert.deepEqual([e.tax_2.tax_year, e.tax_2.property_market_value_amount, e.tax_2.property_land_amount], [2026, 240000, 48000]);
  assert.deepEqual(reqOf(g, 'tax_2'), sourceRequest(PAGE));
  assert.equal(reqOf(g, 'tax_2').url.includes('?'), false);
  assert.equal(e.lot.lot_area_sqft, 7200); assert.equal(e.lot.lot_type, 'LessThanOrEqualToOneQuarterAcre');
  assert.equal(e.geometry_1.polygon.length, 5); assert.equal(reqOf(g, 'geometry_1').url, URL_GIS);
  assert.ok(e.geometry_1.polygon[0].latitude > 33 && e.geometry_1.polygon[0].latitude < 34);
  assert.equal(e.address_1.street_number, '1234'); assert.equal(e.address_1.street_pre_directional_text, 'E');
  assert.equal(e.address_1.street_name, 'EXAMPLE'); assert.equal(e.address_1.street_suffix_type, 'Rd');
  // lexicon #238: address_1 is a normalized_address; section/township/range, lot, block and the point are on the location
  for (const k of ['section', 'township', 'range', 'block', 'lot', 'latitude', 'longitude']) assert.equal(k in e.address_1, false, k);
  assert.deepEqual([e.location.section, e.location.township, e.location.range, e.location.lot], ['32', '2N', '2E', '12']);
  assert.deepEqual([e.location.latitude, e.location.longitude], [33.4567891, -112.0123457]);
  assert.equal(e.address_1.county_name, 'Maricopa');
  assert.equal(rels(g, 'property_has_address').length, 1);
  assert.deepEqual(rels(g, 'property_has_location').map((r) => r.to), ['location']);
  assert.equal(rels(g, 'location_has_source_http_request').length, 1);
  // address_1 and the owners' mailing address
  assert.equal(rels(g, 'normalized_address_has_source_http_request').length, 2);
  assert.deepEqual(rels(g, 'parcel_has_geometry')[0].from, 'parcel');
});

test('condo unit: unit carried into address_1; a condo without a unit keeps its address without the estate (as Clark #997)', () => {
  const g = buildGroup(caps({ secured: { PUC: '0710', SitusUnitNumber: '204' } }), '99900001');
  const e = byName(g);
  assert.equal(e.property.property_type, 'Condominium'); assert.equal(e.property.ownership_estate_type, 'Condominium');
  assert.equal(e.address_1.unit_identifier, '204');
  // no unit in the situs (and none on the address point): the address is written without one, the estate is held
  const stats = {};
  const h = byName(buildGroup(caps({ secured: { PUC: '0710' } }), '99900001', stats));
  assert.equal(h.property.property_type, 'Condominium'); assert.equal(h.property.property_usage_type, 'Residential');
  assert.equal(h.property.ownership_estate_type, undefined);
  assert.equal(h.address_1.unit_identifier, null); assert.ok(h.address_1.street_name);
  assert.equal(stats.condo_estate_held_no_unit, 1);
  assert.equal(stats.address_repair_reason_UNIT_REQUIRED_NOT_FOUND, undefined);
  // another condo use code is held the same way; a single-family home is untouched
  const t = {}; assert.equal(byName(buildGroup(caps({ secured: { PUC: '0720' } }), '99900001', t)).property.ownership_estate_type, undefined);
  assert.equal(t.condo_estate_held_no_unit, 1);
  const sf = {}; buildGroup(caps({ secured: { PUC: '0131' } }), '99900001', sf);
  assert.equal(sf.condo_estate_held_no_unit, undefined);
});

test('vacant land without situs: VacantLand, no address_1, no structure', () => {
  const stats = {};
  const g = buildGroup(caps({ secured: { PUC: '0010', PropertyType: 'VACANT', SitusAddress: '', ImprovementValue: '0', LivingArea: '0', ConstrYear: '', DeedType: 'PL' } }), '99900001', stats);
  const e = byName(g);
  assert.equal(e.property.property_type, 'VacantLand'); assert.equal(e.property.property_usage_type, 'Residential'); assert.equal(e.property.build_status, 'VacantLand');
  assert.equal(e.address_1, undefined); assert.equal(e.structure, undefined); assert.equal(stats.address_repair_reason_NO_ADDRESS_TEXT, 1);
  assert.equal(stats.roll_deed_plat_skipped, 1); assert.equal(e.sales_history_1, undefined);
});

test('option A: a LandParcel situs with a street but no house number gets its address with street_number null; others no link', () => {
  const land = (over) => caps({ secured: { PUC: '0020', PropertyType: 'VACANT', SitusAddress: 'W EXAMPLE RD', ImprovementValue: '0', LivingArea: '0', ConstrYear: '', ...over } });
  const find = (puc) => { const st = {}; const g = buildGroup(land({ PUC: puc }), '99900001', st); return { g, e: byName(g), st }; };
  const lp = find('8020'); // a use code the published table makes a LandParcel
  assert.equal(lp.e.property.property_type, 'LandParcel');
  assert.equal(lp.e.address_1.street_number, null); assert.equal(lp.e.address_1.street_name, 'EXAMPLE');
  assert.equal(lp.e.address_1.street_pre_directional_text, 'W'); assert.equal(lp.e.address_1.street_suffix_type, 'Rd');
  assert.equal(rels(lp.g, 'property_has_address').length, 1);
  assert.equal(lp.st.address_repaired_land_parcel_no_street_number, 1);
  assert.equal(rels(lp.g, 'property_has_location').length, 1);
  // VacantLand needs a street number in the live schema: no link, the reason counted
  const st = {};
  const v = buildGroup(land({ PUC: '0010' }), '99900001', st);
  assert.equal(byName(v).property.property_type, 'VacantLand');
  assert.equal(rels(v, 'property_has_address').length, 0); assert.equal(st.address_repair_reason_NO_HOUSE_NUMBER, 1);
  assert.equal(rels(v, 'property_has_location').length, 1);
});

test('option A: a numbered street (0 5TH ST) is the street name; a real house number never is', () => {
  const run = (SitusAddress, PUC = '8020') => {
    const st = {};
    const g = buildGroup(caps({ secured: { PUC, PropertyType: 'VACANT', SitusAddress, ImprovementValue: '0', LivingArea: '0', ConstrYear: '' } }), '99900001', st);
    return { g, e: byName(g), st };
  };
  const a = run('0 5TH ST');
  assert.equal(a.e.property.property_type, 'LandParcel');
  assert.deepEqual([a.e.address_1.street_number, a.e.address_1.street_name, a.e.address_1.street_suffix_type], [null, '5TH', 'St']);
  assert.equal(a.st.address_repaired_land_parcel_no_street_number, 1);
  for (const [u, want] of [['0 1ST AVE', '1ST'], ['0 W 42ND ST', '42ND'], ['0 113TH AVE', '113TH']]) assert.equal(run(u).e.address_1?.street_name, want, u);
  // a leading number that is not an ordinal street name is a house number: never taken as the street
  for (const u of ['0 123 MAIN ST', '0 5 ST', '0 2ST']) {
    const r = run(u);
    assert.equal(rels(r.g, 'property_has_address').length, 0, u); assert.equal(r.st.address_repair_reason_NO_HOUSE_NUMBER, 1, u);
  }
  assert.equal(startsWithHouseNumber('5TH ST'), false); assert.equal(startsWithHouseNumber('123 5TH ST'), true);
  // option A stays limited to LandParcel
  assert.equal(rels(run('0 5TH ST', '0010').g, 'property_has_address').length, 0);
});

test('N/A situs: the Seed treats it as empty; address_1 comes from the Residential Master row, citing it', () => {
  const NA = { SitusAddress: 'N/A', SitusUnitNumber: 'N/A', SitusCity: 'N/A', SitusPostalCode: 'N/A' };
  const req = { method: 'GET', url: URL_SECURED };
  assert.deepEqual(seedFiles({ ...SECURED, ...NA }, req).address, { unnormalized_address: null, lot: '12' });
  assert.equal(situsKey({ ...SECURED, ...NA }), null);
  assert.equal(seedFiles({ ...SECURED, SitusUnitNumber: 'N/A' }, req).address.unnormalized_address, '1234 E EXAMPLE RD, PHOENIX, AZ 85001');
  const RES = { ...RESIDENTIAL, SitusStreetNum: '5726', SitusStreetDir: 'W', SitusStreetName: 'MONTEROSA', SitusStreetType: 'ST', SitusStreetPostDir: '',
    SitusSuite: '', SitusCity: 'PHOENIX', SitusZipCode: '85031' };
  const stats = {};
  const g = buildGroup(caps({ secured: NA, residential: [RES] }), '99900001', stats);
  const e = byName(g);
  assert.deepEqual([e.address_1.street_number, e.address_1.street_pre_directional_text, e.address_1.street_name, e.address_1.street_suffix_type,
    e.address_1.unit_identifier, e.address_1.city_name, e.address_1.state_code, e.address_1.postal_code], ['5726', 'W', 'MONTEROSA', 'St', null, 'PHOENIX', 'AZ', '85031']);
  assert.equal(reqOf(g, 'address_1').url, URL_RES);
  assert.equal(stats.address_from_residential_master, 1);
  assert.equal(rels(g, 'property_has_address').length, 1);
  // the Secured Master's situs comes first; with neither, no address (nothing invented)
  assert.equal(byName(buildGroup(caps({ residential: [RES] }), '99900001')).address_1.street_name, 'EXAMPLE');
  const st2 = {};
  const h = buildGroup(caps({ secured: NA, residential: [{ ...RES, SitusStreetNum: 'N/A', SitusStreetName: 'N/A' }] }), '99900001', st2);
  assert.equal(rels(h, 'property_has_address').length, 0); assert.equal(st2.address_repair_reason_NO_ADDRESS_TEXT, 1);
  assert.equal(rels(buildGroup(caps({ secured: NA }), '99900001'), 'property_has_address').length, 0);
});

const comRow = (imp, area, stories, cls, year = '2001') => ({
  fields: { ...Object.fromEntries(COMMERCIAL_FIELDS.map((k) => [k, ''])), 'Parcel Book': '999', 'Parcel Map': '00', 'Parcel Item': '001', 'Improvement ID': imp,
    'Total Floor Area': area, 'Ground Floor Area': area, 'Number of Stories': stories, 'Structure Class': cls, 'Construction Year': year, 'Completion Percent': '1.00' },
  components: [],
});

test('commercial: one Building layout per improvement with floor area; one structure with the building count', () => {
  const stats = {};
  const g = buildGroup(caps({ secured: { PUC: '1500', PropertyType: 'COMMERCIAL' }, commercial: [comRow('000201', '5000', '2', 'C'), comRow('000101', '12000', '2', 'C', '1985'), comRow('000301', '0', '0', 'S')] }), '99900001', stats);
  const e = byName(g);
  assert.equal(e.property.property_usage_type, 'OfficeBuilding');
  const bn = g.entities.filter((x) => x.obj.space_type === 'Building');
  const b = bn.map((x) => x.obj);
  assert.deepEqual(b.map((x) => [x.building_number, x.total_area_sq_ft, x.built_year]), [[1, 12000, 1985], [2, 5000, 2001]]);
  assert.equal(b[0].is_finished, true); assert.equal(reqOf(g, bn[0].name).url, URL_COM);
  assert.equal(e.structure.number_of_buildings, 2); assert.equal(e.structure.number_of_stories, 2); assert.equal(e.structure.primary_framing_material, 'Masonry');
  assert.equal(stats.commercial_improvement_without_floor_area, 1);
  const mixed = byName(buildGroup(caps({ commercial: [comRow('000101', '100', '1', 'D'), comRow('000102', '100', '2', 'S')] }), '99900001'));
  assert.equal(mixed.structure.number_of_stories, undefined); assert.equal(mixed.structure.primary_framing_material, null);
});

test('multi-sale: affidavit plus a later roll deed; the roll owners buy the roll deed, the grantees the affidavit', () => {
  const sale = { PARCELNUMBER: '99900001', SALEPRICE: '210000', DEEDNUMBER: '150000001', DEEDDATE_MMDDYYYY: '06012015', DEEDTYPE: 'SD', ASSESSORCODE: 'X', GRANTEEOWNERNAME: 'EXAMPLE PERSON' };
  const g = buildGroup(caps({ secured: { OwnerName: 'EXAMPLE HOLDINGS LLC', SaleDate: '2020-03-01' }, sales: [sale] }), '99900001');
  const e = byName(g);
  assert.deepEqual([e.sales_history_1.ownership_transfer_date, e.sales_history_1.purchase_price_amount, e.sales_history_1.sale_type], ['2015-06-01', 210000, 'TypicallyMotivated']);
  assert.equal(reqOf(g, 'sales_history_1').url, URL_SALES); assert.equal(e.deed_1.deed_type, 'Special Warranty Deed');
  // the roll's SaleDate is YYYY-MM-DD in the file (MMYYYY in its spec): its price is the deed's when the months agree
  assert.deepEqual([e.sales_history_2.ownership_transfer_date, e.sales_history_2.purchase_price_amount, e.sales_history_2.sale_type], ['2020-03-15', 300000, undefined]);
  assert.equal(reqOf(g, 'sales_history_2').url, URL_SECURED); assert.equal(reqOf(g, 'company_owner_1').url, URL_SECURED);
  assert.equal(e.deed_2.deed_type, 'Warranty Deed'); assert.equal(e.deed_2.instrument_number, '20200000001');
  assert.equal(e.company_owner_1.name, 'EXAMPLE HOLDINGS LLC');
  assert.deepEqual(rels(g, 'sales_history_has_company').map((r) => [r.from, r.to]), [['sales_history_2', 'company_owner_1']]);
  // the affidavit's grantee "EXAMPLE PERSON" is a person (LAST FIRST)
  assert.deepEqual([e.person_buyer_1.first_name, e.person_buyer_1.last_name], ['Person', 'Example']); assert.equal(reqOf(g, 'person_buyer_1').url, URL_SALES);
  assert.deepEqual(rels(g, 'sales_history_has_person').map((r) => [r.from, r.to]), [['sales_history_1', 'person_buyer_1']]);
  // the owners' mailing address, linked from each owner
  assert.deepEqual(rels(g, 'company_has_mailing_address').map((r) => [r.from, r.to]), [['company_owner_1', 'mailing_address_1']]);
  assert.equal(rels(g, 'sales_history_has_deed').length, 2);
  // the same transfer in both files is written once; its buyers are the roll's owners (full names, not the cut grantee)
  const g2 = buildGroup(caps({ secured: { OwnerName: 'HERNANDEZ DONALD M/RITA C' }, sales: [{ ...sale, DEEDNUMBER: '200000001', DEEDDATE_MMDDYYYY: '03152020', GRANTEEOWNERNAME: 'HERNANDEZ DONALD' }] }), '99900001');
  const same = byName(g2);
  assert.equal(same.sales_history_2, undefined);
  assert.deepEqual(rels(g2, 'sales_history_has_person').map((r) => [r.from, byName(g2)[r.to].first_name]), [['sales_history_1', 'Donald'], ['sales_history_1', 'Rita']]);
  assert.equal(same.person_buyer_1, undefined);
  // a roll sale price is used only when the roll sale month is the deed's month (both date forms)
  for (const sd of ['012019', '2019-01-01']) assert.equal(byName(buildGroup(caps({ secured: { SaleDate: sd } }), '99900001')).sales_history_1.purchase_price_amount, undefined);
  assert.equal(byName(buildGroup(caps({ secured: { SaleDate: '032020' } }), '99900001')).sales_history_1.purchase_price_amount, 300000);
  // a grantee that fills the 45-character column: its last part may be cut and is not written
  const cut = 'SYED ANEEQ HUMAMI/MOHAMMED YOUNUS/AHMED FATIM';
  const st = {};
  const g3 = buildGroup(caps({ secured: { DeedDate: '01012010' }, sales: [{ ...sale, GRANTEEOWNERNAME: cut }] }), '99900001', st);
  assert.deepEqual(g3.entities.filter((x) => x.name.startsWith('person_buyer_')).map((x) => x.obj.last_name), ['Syed']);
  assert.equal(st.grantee_not_written_cut_at_column_width, 1);
  // owners whose deed is not written (a plat) are not written
  const st4 = {};
  const g4 = byName(buildGroup(caps({ secured: { DeedType: 'PL' } }), '99900001', st4));
  assert.equal(g4.person_owner_1, undefined); assert.equal(st4.owners_not_written_no_sale_of_their_deed, 1);
});

test('land components: zoning on the property, sewer and water on the one utility, each citing its files', () => {
  const LAND = { PARCELNUMBER: '99900001', CITYZONE1: 'R1-6', CITYZONE2: '', CITYZONE3: '', CITYZONE4: '', SEWERUTILITY: '1', SEPTICUTILITY: '0', WATERUTILITY: '1', WELLUTILITY: '0' };
  const g = buildGroup(caps({ residential: [RESIDENTIAL], land: [LAND] }), '99900001');
  const e = byName(g);
  assert.equal(e.property.zoning, 'R1-6');
  assert.deepEqual(rels(g, 'property_has_source_http_request').map((r) => e[r.to].url).sort(), [URL_LAND, URL_SECURED].sort());
  assert.deepEqual([e.utility.plumbing_fixture_count, e.utility.sewer_type, e.utility.water_source_type], [9, 'Public', 'Public']);
  assert.deepEqual(rels(g, 'utility_has_source_http_request').map((r) => e[r.to].url).sort(), [URL_LAND, URL_RES].sort());
  assert.equal(rels(g, 'property_has_utility').length, 1);
  // no residential row: a utility from the land file alone; septic and well; a parcel in two zones gets no zoning
  const st = {};
  const g2 = buildGroup(caps({ land: [{ ...LAND, CITYZONE2: 'C-2', SEWERUTILITY: '0', SEPTICUTILITY: '1', WATERUTILITY: '0', WELLUTILITY: '1' }] }), '99900001', st);
  const e2 = byName(g2);
  assert.equal(e2.property.zoning, undefined); assert.equal(st.zoning_not_written_several_zones, 1);
  assert.deepEqual([e2.utility.plumbing_fixture_count, e2.utility.sewer_type, e2.utility.water_source_type], [undefined, 'Septic', 'Well']);
  assert.deepEqual(rels(g2, 'utility_has_source_http_request').map((r) => e2[r.to].url), [URL_LAND]);
  assert.deepEqual(rels(g2, 'property_has_source_http_request').map((r) => e2[r.to].url), [URL_SECURED]);
  // both flags of a pair (or neither): null
  assert.deepEqual(landFacts({ ...LAND, SEPTICUTILITY: '1', WATERUTILITY: '0' }), { zones: 1, zoning: 'R1-6', sewer_type: null, water_source_type: null });
  // without the capture nothing changes
  assert.equal(byName(buildGroup(caps({}), '99900001')).utility, undefined);
});

test('owner names: persons, companies, trustees, co-owners, ETAL', () => {
  const show = (t) => ownersOf(t).map((p) => (p.kind === 'person' ? [p.first_name, p.middle_name, p.last_name, p.suffix_name].filter(Boolean).join(' ') : p.kind === 'company' ? `CO:${p.name}` : `SKIP:${p.reason}`));
  assert.deepEqual(show('HERNANDEZ DONALD M/RITA C'), ['Donald M Hernandez', 'Rita C Hernandez']);
  assert.deepEqual(show('MARTINEZ GERARDO/ADELA'), ['Gerardo Martinez', 'Adela Martinez']);
  assert.deepEqual(show('AGUILAR GABRIEL/MORENO CARLA'), ['Gabriel Aguilar', 'Carla Moreno']); // MORENO: a last name here
  assert.deepEqual(show('BROYLES TIMOTHY A/CATHERINE MARIE'), ['Timothy A Broyles', 'Catherine Marie Broyles']); // CATHERINE: a first name
  assert.deepEqual(show('VERA DAVID R & FRANCES M'), ['David R Vera', 'Frances M Vera']);
  assert.deepEqual(show('LORIA WILLIAM F III/KELLY A'), ['William F Loria III', 'Kelly A Loria']);
  assert.deepEqual(show('KNEALE HEATHER LYNNE TR'), ['Heather Lynne Kneale']); // trustee: the person
  assert.deepEqual(show('AGUILAR MARTIN LOPEZ/PEREZ DE LOPEZ GRACIELA'), ['Martin Lopez Aguilar', 'Graciela Perez De Lopez']);
  assert.deepEqual(show('MIELE SERGIO/DI PUORTO HELLEN'), ['Sergio Miele', 'Hellen Di Puorto']);
  assert.deepEqual(show('DENNIS AND JANET CAPALBO LIVING TRUST'), ['CO:DENNIS AND JANET CAPALBO LIVING TRUST']);
  assert.deepEqual(show('247 HOLDINGS LLC/ETAL'), ['CO:247 HOLDINGS LLC']);
  assert.deepEqual(show('BELL FAMILY LIVING TRUST/BELL JOHN GLEN SR'), ['CO:BELL FAMILY LIVING TRUST', 'John Glen Bell Sr.']);
  assert.deepEqual(show('C&M MEDICAL'), ['CO:C&M MEDICAL']);
  assert.deepEqual(show('GEORGE M GROSSMAN AND BEVERLY R GROSSMAN TR'), ['SKIP:natural_order']);
  // a co-owner whose order is not sure is not written, nor one that would share a last name with it
  assert.deepEqual(show('RAYNOR KARSON/QXZWV MARK/KAREN'), ['Karson Raynor', 'SKIP:co_owner_name_order_unknown', 'SKIP:co_owner_name_order_unknown']);
  assert.deepEqual(ownersOf(''), []);
});

test('owners mailing address: split street, ZIP+4, foreign not written', () => {
  const st = {};
  const m = mailingAddress({ MailingAddress1: '5453 N 87TH DR', MailingAddress2: '', MailingCity: 'GLENDALE', MailingState: 'AZ', MailingPostalCode: '853051234', MailingCountry: 'USA' }, st);
  assert.deepEqual([m.street_number, m.street_pre_directional_text, m.street_name, m.street_suffix_type, m.city_name, m.state_code, m.postal_code, m.plus_four_postal_code, m.country_code],
    ['5453', 'N', '87TH', 'Dr', 'GLENDALE', 'AZ', '85305', '1234', 'US']);
  const po = mailingAddress({ MailingAddress1: 'PO BOX 123', MailingCity: 'PHOENIX', MailingState: 'AZ', MailingPostalCode: '85001', MailingCountry: 'USA' }, st);
  assert.deepEqual([po.street_name, po.city_name, po.postal_code], [null, 'PHOENIX', '85001']);
  assert.equal(mailingAddress({ MailingAddress1: '1 KING ST', MailingCity: 'TORONTO', MailingCountry: 'CANADA' }, st), null);
  assert.equal(st.mailing_address_foreign_not_written, 1);
  assert.equal(rollSaleMonth('2023-09-01'), '2023-09'); assert.equal(rollSaleMonth('092023'), '2023-09'); assert.equal(rollSaleMonth(''), null);
});

test('lexicon #225: no entity carries the request fields; one entity per distinct request, every entity linked', () => {
  const seedReq = { method: 'GET', url: URL_SECURED };
  const g = buildGroup(caps({ residential: [RESIDENTIAL], sales: [{ PARCELNUMBER: '99900001', SALEPRICE: '210000', DEEDNUMBER: '150000001', DEEDDATE_MMDDYYYY: '06012015', DEEDTYPE: 'SD', GRANTEEOWNERNAME: 'EXAMPLE PERSON' }] }), '99900001', {}, { names: ['parcel', 'address'], request: seedReq });
  for (const e of g.entities) assert.ok(!('request_identifier' in e.obj) && !('source_http_request' in e.obj), e.name);
  const reqs = g.entities.filter((e) => e.name.startsWith('source_http_request_'));
  assert.equal(new Set(reqs.map((e) => JSON.stringify(e.obj))).size, reqs.length);
  const others = g.entities.filter((e) => !e.name.startsWith('source_http_request_')).map((e) => e.name);
  for (const n of ['parcel', 'address', ...others]) assert.equal(g.relationships.filter((r) => r.from === n && r.type.endsWith('_has_source_http_request')).length, 1, n);
  assert.deepEqual(reqOf(g, 'parcel'), seedReq); assert.deepEqual(reqOf(g, 'address_1'), seedReq);
  assert.equal(rels(g, 'layout_has_source_http_request').length, g.entities.filter((e) => e.name.startsWith('layout_')).length);
});

test('handler(): reads captures from ctx and writes entities and relationships', async () => {
  const c = caps({ residential: [RESIDENTIAL] });
  const written = {}; const relsOut = [];
  await handler({
    input: { parcel: { parcel_identifier: '99900001' }, address: { unnormalized_address: null }, source_http_request: { method: 'GET', url: URL_SECURED }, captures: { captures: Object.keys(c).map((name) => ({ name, path: `captures/${name}.json` })) } },
    readCapture: async (n) => JSON.stringify(c[n]),
    writeJson: async (n, o) => { written[n] = o; },
    writeRelationship: async (r) => { relsOut.push(r); },
  });
  assert.ok(written.property && written.structure && written.geometry_1);
  assert.ok(relsOut.some((r) => r.type === 'property_has_parcel' && r.to === 'parcel'));
  assert.ok(relsOut.some((r) => r.type === 'parcel_has_source_http_request' && r.from === 'parcel' && written[r.to]));
  // the Seed's address is no class of the County group since lexicon #238: not linked
  assert.ok(!relsOut.some((r) => r.from === 'address' || r.to === 'address'));
  assert.ok(relsOut.some((r) => r.type === 'property_has_location' && written[r.to]));
  await assert.rejects(handler({ input: { parcel: { parcel_identifier: 'X' }, captures: { captures: [] } } }), /lists no cama/);
});

// a fake elephant-cli map: records each call; resolves the keys in the capture as map does
function fakeMap(c) {
  const calls = [];
  const map = (capture, keys, opts) => {
    let v = c[capture];
    for (const k of keys) { assert.ok(v != null && typeof v === 'object' && k in v, `${capture} ${JSON.stringify(keys)}`); v = v[k]; }
    calls.push({ capture, keys, ...opts });
    return v;
  };
  return { map, calls };
}
const SALE = { PARCELNUMBER: '99900001', SALEPRICE: '210000', DEEDNUMBER: '150000001', DEEDDATE_MMDDYYYY: '06012015', DEEDTYPE: 'SD', GRANTEEOWNERNAME: 'EXAMPLE HOLDINGS LLC' };
const mappedFixtures = () => [
  caps({ residential: [RESIDENTIAL], sales: [SALE], secured: { OwnerName: 'EXAMPLE TRUST LLC' },
    land: [{ PARCELNUMBER: '99900001', CITYZONE1: 'R1-6', SEWERUTILITY: '1', SEPTICUTILITY: '0', WATERUTILITY: '1', WELLUTILITY: '0' }],
    values: [{ page: 'pages/p-00001.json.gz', request: { method: 'GET', url: PAGE }, attributes: { OBJECTID: 7, APN: '99900001', ParcelValuationYear: 2026, FullCashValue: 240000, LandFullCashValue: 48000, ImprovementFullCashValue: 192000, AssessedLimitedPropertyValue: 17000 } }],
    points: [{ page: 'pages/0000.json', request: { method: 'GET', url: PTS }, attributes: { PropertyFullStreetAddress: '1234 E EXAMPLE RD' }, geometry: { x: -112.01234567, y: 33.45678912 } }] }),
  caps({ secured: { PUC: '1500', PropertyType: 'COMMERCIAL' }, commercial: [comRow('000201', '5000', '2', 'C'), comRow('000101', '12000', '2', 'C', '1985')] }),
];

test('mapped work: the output is the same with map; every filled field read from a capture is recorded from it', () => {
  for (const c of mappedFixtures()) {
    const seedLink = { names: ['parcel'], request: { method: 'GET', url: URL_SECURED } };
    const plain = buildGroup(c, '99900001', {}, seedLink);
    const { map, calls } = fakeMap(c);
    const mapped = buildGroup(c, '99900001', {}, seedLink, map);
    assert.deepEqual(mapped, plain);
    const objs = byName(mapped);
    for (const k of calls) {
      assert.ok(objs[k.entity], k.entity);
      assert.notEqual(objs[k.entity][k.field], null, `${k.entity}.${k.field}`);
      assert.equal(k.class, requestClassOf(k.entity));
    }
    const recorded = new Set(calls.map((k) => `${k.entity}.${k.field}`));
    // fields that are constants, the Seed's, or nulls are not recorded; every other filled field is
    const notRead = /^(address_1\..*|.*\.(is_exterior|monthly_tax_amount|period_start_date|period_end_date|sunbiz_document_number)|tax_1\.tax_year)$/;
    for (const { name, obj } of mapped.entities) {
      if (name.startsWith('source_http_request_')) continue;
      for (const [f, v] of Object.entries(obj)) {
        if (v == null || notRead.test(`${name}.${f}`) || (f === 'is_finished' && obj.space_type !== 'Building')) continue; // outdoor spaces: never finished
        assert.ok(recorded.has(`${name}.${f}`), `${name}.${f} not recorded`);
      }
    }
  }
  const [res] = mappedFixtures();
  const { map, calls } = fakeMap(res);
  buildGroup(res, '99900001', {}, null, map);
  const at = (e, f) => calls.filter((k) => k.entity === e && k.field === f).map((k) => `${k.capture}:${k.keys.join('.')}`);
  assert.deepEqual(at('structure', 'finished_upper_story_area'), ['cama:records.residential.0.2ndFloor']);
  assert.deepEqual(at('location', 'latitude'), ['gis-address-points:records.0.geometry.y']);
  assert.deepEqual(at('geometry_1', 'polygon'), ['gis-parcels:records.0.shape.parts.0']);
  assert.deepEqual(at('tax_2', 'tax_year'), ['gis-parcel-values:records.0.attributes.ParcelValuationYear']);
  assert.deepEqual(at('company_owner_1', 'name'), ['cama:records.secured.0.OwnerName']);
  assert.deepEqual(at('mailing_address_1', 'street_name'), ['cama:records.secured.0.MailingAddress1']);
  assert.deepEqual(at('property', 'zoning'), ['land-components:records.0.CITYZONE1']);
  assert.deepEqual(at('utility', 'sewer_type'), ['land-components:records.0.SEWERUTILITY', 'land-components:records.0.SEPTICUTILITY']);
  assert.deepEqual(at('address_1', 'street_name'), []);
});

test('mapped work: handler() passes ctx.map and writes the same files', async () => {
  const c = mappedFixtures()[0];
  const run = async (map) => {
    const written = {}; const relsOut = [];
    await handler({
      input: { parcel: { parcel_identifier: '99900001' }, address: { unnormalized_address: null }, source_http_request: { method: 'GET', url: URL_SECURED }, captures: { captures: Object.keys(c).map((name) => ({ name, path: `captures/${name}.json` })) } },
      readCapture: async (n) => JSON.stringify(c[n]), writeJson: async (n, o) => { written[n] = o; }, writeRelationship: async (r) => { relsOut.push(r); }, ...(map ? { map } : {}),
    });
    return { written, relsOut };
  };
  const calls = [];
  const withMap = await run((capture, keys, opts) => { calls.push({ capture, keys, ...opts }); });
  assert.deepEqual(withMap, await run(null));
  assert.ok(calls.some((k) => k.entity === 'property' && k.field === 'parcel_identifier' && k.capture === 'cama'));
});

test('code tables and parsers', () => {
  assert.equal(classify('0300').property_type, 'MultipleFamily');
  assert.equal(classify('0342').number_of_units_type, 'Four');
  assert.equal(classify('0712').property_type, 'Timeshare');
  assert.equal(classify('9600').property_type, 'VacantLand');
  assert.deepEqual(parkCodes('G2-461 ; O1-102'), [{ type: 'G', vehicles: 2, sqft: 461 }, { type: 'O', vehicles: 1, sqft: 102 }]);
  assert.deepEqual(patios('CV-721 ; UC-284'), [{ type: 'CV', sqft: 721 }, { type: 'UC', sqft: 284 }]);
  assert.deepEqual(parseSTR('7 1N 1E'), { section: '7', township: '1N', range: '1E' });
  const [lat, lon] = stateplaneToLatLon(700000, 0); // the projection origin, then the datum shift (about a metre)
  assert.ok(Math.abs(lat - 31) < 2e-5 && Math.abs(lon + 111.9166667) < 2e-5);
  const hole = { parts: [0, 5], points: [...SQUARE.points, [630010, 880010], [630090, 880010], [630090, 880090], [630010, 880090], [630010, 880010]] };
  assert.equal(outerRings(hole).length, 1); // the counter-clockwise ring is a hole
});

// ----------------------------------------------- split helpers -----------------------------------------------
test('pipeRows rejoins a record broken by a line break and rejects a wrong width', async () => {
  const text = 'A|B|C\r\n1|two\nlines|3\r\n4|5|6\r\n';
  const rows = [];
  for await (const { head, rec } of pipeRows(Readable.from([Buffer.from(text, 'latin1')]), 't')) rows.push([head, rec]);
  assert.deepEqual(rows.map((r) => r[1]), [['1', 'two\nlines', '3'], ['4', '5', '6']]);
  await assert.rejects(async () => { for await (const _ of pipeRows(Readable.from([Buffer.from('A|B\n1|2|3\n')]), 't')); }, /3 fields, expected 2/);
});

test('commercialRecord names the file spec columns and drops blank component slots', () => {
  const rec = ['', '', '105', '25', '021', 'D', '2', '', '000201', ...Array(23).fill('x'), '1', '494', 'S', '71', '', '71', 'Pe', '1', '0', '0.00', '100', '987360   ', ...Array(119 * 12).fill('')];
  const o = commercialRecord(rec);
  assert.equal(commercialApn(o.fields), '10525021D'); assert.equal(o.fields['Improvement ID'], '000201');
  assert.equal(o.components.length, 1); assert.equal(o.components[0].slot, 1); assert.equal(o.components[0].Cost, '987360   ');
  assert.equal(Object.keys(o.components[0]).length, COMPONENT_FIELDS.length + 1);
});

test('zip reader and parcelFeatures read a PolygonZ shapefile with its DBF in step', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'maricopa-test-'));
  try {
    // DBF: one C(10) APN field, one C(10) STR field, 2 records
    const fields = [['APN', 10], ['STR', 10]];
    const headLen = 32 + 32 * fields.length + 1, recLen = 1 + 20;
    const h = Buffer.alloc(headLen); h[0] = 3; h.writeUInt32LE(2, 4); h.writeUInt16LE(headLen, 8); h.writeUInt16LE(recLen, 10);
    fields.forEach(([n, l], i) => { h.write(n, 32 + 32 * i, 'latin1'); h[32 + 32 * i + 11] = 67; h[32 + 32 * i + 16] = l; });
    h[headLen - 1] = 0x0d;
    const recs = [['99900001', '7 1N 1E'], ['99900002', '8 1N 1E']].map(([a, s]) => Buffer.from(` ${a.padEnd(10)}${s.padEnd(10)}`, 'latin1'));
    // SHP: two PolygonZ records of one 5-point ring
    const shpRec = (no) => {
      const nq = 5, body = Buffer.alloc(44 + 4 + 16 * nq + 16 + 8 * nq);
      body.writeInt32LE(15, 0); body.writeInt32LE(1, 36); body.writeInt32LE(nq, 40); body.writeInt32LE(0, 44);
      SQUARE.points.forEach(([x, y], k) => { body.writeDoubleLE(x, 48 + 16 * k); body.writeDoubleLE(y + no, 56 + 16 * k); });
      const rh = Buffer.alloc(8); rh.writeUInt32BE(no, 0); rh.writeUInt32BE(body.length / 2, 4);
      return Buffer.concat([rh, body]);
    };
    const zip = path.join(dir, 'Parcels.zip');
    writeFileSync(zip, zipFiles([['Parcels_All.cpg', 'UTF-8'], ['Parcels_All.dbf', Buffer.concat([h, ...recs])], ['Parcels_All.shp', Buffer.concat([Buffer.alloc(100), shpRec(1), shpRec(2)])]]));
    assert.deepEqual(zipEntries(zip).map((e) => e.name), ['Parcels_All.cpg', 'Parcels_All.dbf', 'Parcels_All.shp']);
    let t = ''; for await (const c of zipMemberStream(zip, 'Parcels_All.cpg')) t += c; assert.equal(t, 'UTF-8');
    const out = []; for await (const f of parcelFeatures(zip)) out.push(f);
    assert.deepEqual(out.map((f) => [f.record_number, f.attributes.APN, f.attributes.STR, f.shape.type, f.shape.points.length, f.shape.points[0][1]]),
      [[1, '99900001', '7 1N 1E', 15, 5, 880001], [2, '99900002', '8 1N 1E', 15, 5, 880002]]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
