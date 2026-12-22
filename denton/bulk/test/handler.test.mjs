// Unit tests for denton/bulk (handler.js, split.mjs, gdb.mjs) on synthetic fixtures: every name, address and
// number below is made up. Run: node --test denton/bulk/test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';
import { buildGroup, seedFromRecord, handler, toWgs84, polygonOf, parseOwner, nightlyRecord, nightlyAccount, mapUse, date10, mailingColumns, mailingAddressOf } from '../handler.js';
import { jsonArrayElements, xlsxRows, zipFiles, zipEntries, split } from '../split.mjs';
import { buildEmbedded } from '../../../_shared/address-repair/sync.mjs';
import { propertySeedCid, loadRegisteredSeeds, cidOf } from '../registered-seeds.mjs';
import { gzipSync } from 'node:zlib';

const HERE = import.meta.dirname;
const CERT = { method: 'GET', url: 'https://dentoncad.net/data/_uploaded/files/datafiles/2026/CertifiedDataJSON/2026%20CERTIFIED%20DATA%20-%20JSON.zip' };
const ROLL = { method: 'GET', url: 'https://dentoncad.net/data/_uploaded/files/datafiles/Roll%20Corrections/2025_35.zip' };
const GIS = { method: 'GET', url: 'https://dentoncad.net/data/_uploaded/files/datafiles/gis/WebMap_Update_OLD/nightly_geodatabase.gdb.zip' };
const NIGHTLY = { method: 'GET', url: 'https://dentoncad.net/data/_uploaded/files/datafiles/gis/nightly_appraisals.zip' };

// ---------------------------------------------------------------- synthetic DCAD certified records
const unit = (id, code, name, type) => ({ taxingUnitID: id, taxingUnitCode: code, taxingUnitName: name, taxingUnitType: type });
const UNITS = [unit(1, 'C99', 'SAMPLE CITY OF', 'City'), unit(2, 'CAD', 'DENTON CENTRAL APPRAISAL DISTRICT', 'Appraisal District'),
  unit(3, 'G01', 'DENTON COUNTY', 'County'), unit(4, 'S99', 'SAMPLE ISD', 'School')];
const feature = (name, code) => ({ featureName: name, featureCode: code, featurePresent: 1 });
function record(over = {}) {
  return {
    pID: 101, propType: 'R', pYear: 2026, pRollCorr: 0, geometry: '[33.1, -97.1]',
    propertyLegalDescription: [{ legalDescription: 'SAMPLE ADDN BLK A LOT 1' }],
    propertyIdentification: [{ geoID: 'X' }],
    propertyCharacteristics: [{ zoning: null, condoUnit: null }],
    propertyProfile: [{ stateCd: 'A1', stateCodes: 'A1', imprvMainArea: 1800, imprvTotalArea: 2300, imprvUnits: 1, imprvStories: 1,
      imprvActualYearBuilt: 1999, imprvEffYearBuilt: 2001, landTotalAcres: 0.2, landTotalSqft: 8712, landSizeEffectiveFront: 66, landSizeEffectiveDepth: 132 }],
    situses: [{ primarySitus: 1, streetNum: '100', streetPrefix: null, streetName: 'EXAMPLE', streetSuffix: 'LN', streetSecondary: null, city: 'SAMPLETOWN', state: 'TX', zip: '75000' }],
    deeds: [
      { deedID: 1, deedType: 'WD', deedDt: '2001-05-01 00:00:00', volume: '1000', page: '0020', instrumentNum: null, book: null },
      { deedID: 2, deedType: 'SWD', deedDt: '2015-07-09 00:00:00', volume: null, page: null, instrumentNum: '2015-12345', book: null },
      { deedID: 3, deedType: 'WD', deedDt: '0015-01-01 00:00:00', volume: null, page: null, instrumentNum: '0015-1', book: null },
    ],
    sales: [{ saleID: 9, deedID: 2, saleDt: '2015-06-30 00:00:00', salePrice: 250000, confidentialSale: 0 }],
    taxingunits: UNITS,
    owners: [{ ownerID: 7, name: 'DOE, JANE Q', addrFreeForm1: '1 TEST RD', addrFreeForm2: null, addrFreeForm3: 'NOWHERE, TX 75000',
      ownerValue: [{ ownerAppraisedValue: 300000, ownerNetAppraisedValue: 290000, ownerTaxLimitationValue: 10000, ownerSUValue: 0 }],
      ownerTaxable: [
        { taxingUnitID: 1, taxableValue: 270000, exemptions: [{ exemptionCode: 'HS', totalExemptionAmount: 20000 }] },
        { taxingUnitID: 2, taxableValue: 290000, exemptions: [] },
        { taxingUnitID: 3, taxableValue: 280000, exemptions: [{ exemptionCode: 'HS', totalExemptionAmount: 6000 }, { exemptionCode: 'HS', totalExemptionAmount: 4000 }] },
        { taxingUnitID: 4, taxableValue: 150000, exemptions: [{ exemptionCode: 'HS', totalExemptionAmount: 140000 }, { exemptionCode: 'OV65', totalExemptionAmount: 0 }] },
      ] }],
    valuations: [
      { details: { 'cost-local': { improvements: [{ imprvType: 'R', exteriorWall: 'BRICK', details: [
        { imprvDetailType: 'MA', area: 1800, features: [feature('Bedrooms', '3'), feature('Plumbing', '2.5'), feature('Foundation', 'SLAB'), feature('Heating/Cooling', 'CHCA'), feature('Roof Covering', 'Composition Shingle')] },
        { imprvDetailType: 'AG', area: 420, features: [] },
        { imprvDetailType: 'PL', area: 300, features: [] },
      ] }] } } },
      { isPrimary: 1, value: 300000, landValue: 80000, structureValue: 220000 },
    ],
    ...over,
  };
}
const caps = (rec, extra = {}) => ({ cama: { parcel_identifier: String(rec.pID), source: { request: CERT }, records: [rec] }, ...extra });
const seedOf = (rec, req = CERT) => seedFromRecord(rec, req);
function run(rec, extra = {}, isNightly = false) {
  const c = isNightly ? extra : caps(rec, extra);
  const seed = seedOf(isNightly ? nightlyRecord(extra['cama-nightly'].records[0]) : rec, isNightly ? NIGHTLY : CERT);
  const stats = {};
  const { entities, relationships } = buildGroup(c, String(isNightly ? nightlyRecord(extra['cama-nightly'].records[0]).pID : rec.pID), seed, stats);
  const byName = Object.fromEntries(entities.map((e) => [e.name, e.obj]));
  const rels = (type) => relationships.filter((r) => r.type === type);
  // the request an entity is linked to by <class>_has_source_http_request (lexicon #225)
  const req = (n) => { const r = relationships.find((x) => x.from === n && x.type.endsWith('_has_source_http_request')); return r && byName[r.to]; };
  return { byName, rels, req, relationships, stats, seed };
}
const names = (byName, prefix) => Object.keys(byName).filter((n) => n.startsWith(prefix));

test('handler.js carries the exact generated _shared/address-repair block', () => {
  const t = readFileSync(path.join(HERE, '..', 'handler.js'), 'utf8');
  assert.ok(t.includes(buildEmbedded()), 'run the block copy from _shared/address-repair/sync.mjs buildEmbedded() again');
  assert.ok(Buffer.byteLength(t) < 1024 * 1024);
});

test('Seed: the published rule (pID, primary situs, in-county point)', () => {
  const { parcel, address, request } = seedOf(record());
  assert.deepEqual(parcel, { parcel_identifier: '101' });
  assert.deepEqual(address, { unnormalized_address: '100 EXAMPLE LN, SAMPLETOWN, TX 75000', latitude: 33.1, longitude: -97.1 });
  assert.deepEqual(request, CERT);
  assert.equal(seedOf(record({ geometry: '[40.0, -97.1]' })).address.latitude, null); // outside the county: no point
  assert.equal(seedOf(record({ situses: [] })).address, null); // DCAD has no situs: no Seed address
});

test('lexicon #225: no entity carries request_identifier or source_http_request; each is linked to one request entity', () => {
  const { byName, relationships, req } = run(record());
  for (const [n, o] of Object.entries(byName)) assert.ok(!('request_identifier' in o) && !('source_http_request' in o), n);
  assert.deepEqual(names(byName, 'source_http_request_'), ['source_http_request_1']);
  for (const n of ['parcel', 'property', 'lot', 'tax_2026', 'address_1', 'location_1', 'person_1', 'mailing_address_person_1', 'geometry_point']) assert.deepEqual(req(n), CERT, n);
  // lexicon #238: the Seed's address is no class of the County group, so it is not linked
  assert.equal(relationships.some((r) => r.from === 'address' || r.to === 'address'), false);
  const types = new Set(relationships.filter((r) => r.to === 'source_http_request_1').map((r) => r.type));
  for (const t of ['parcel', 'normalized_address', 'location', 'property', 'tax', 'tax_jurisdiction', 'person', 'geometry', 'layout']) assert.ok(types.has(`${t}_has_source_http_request`), t);
});

test('residential: property, lot, structure, utility, layouts, 2026 tax, sales, deeds, owner', () => {
  const { byName, rels, stats } = run(record());
  const p = byName.property;
  assert.equal(p.property_type, 'SingleFamily'); assert.equal(p.structure_form, 'SingleFamilyDetached'); assert.equal(p.build_status, 'Improved');
  assert.equal(p.livable_floor_area, '1800'); assert.equal(p.number_of_units_type, 'One');
  assert.equal(byName.lot.lot_type, 'LessThanOrEqualToOneQuarterAcre');
  assert.equal(byName.structure.exterior_wall_material_primary, 'Brick');
  assert.equal(byName.structure.foundation_type, 'Slab on Grade');
  assert.equal(byName.structure.roof_material_type, 'Composition'); assert.equal(byName.structure.roof_covering_material, null);
  assert.equal(byName.utility.cooling_system_type, 'CentralAir');
  const spaces = names(byName, 'layout_').map((n) => byName[n].space_type).sort();
  assert.deepEqual(spaces, ['Attached Garage', 'Bedroom', 'Bedroom', 'Bedroom', 'Full Bathroom', 'Full Bathroom', 'Half Bathroom / Powder Room', 'Outdoor Pool']);
  const t = byName.tax_2026;
  assert.equal(t.property_market_value_amount, 300000); assert.equal(t.property_assessed_value_amount, 290000);
  assert.equal(t.homestead_cap_loss_amount, 10000); assert.equal(t.county_taxable_value_amount, 280000);
  assert.equal(t.city_taxable_value_amount, 270000); assert.equal(t.school_taxable_value_amount, 150000);
  assert.equal(names(byName, 'tax_jurisdiction_2026_').length, 3); // the appraisal district is not a taxing jurisdiction
  const ex = names(byName, 'tax_exemption_2026_').map((n) => byName[n]);
  assert.deepEqual(ex.map((e) => e.exemption_value).sort((a, b) => a - b), [10000, 20000, 140000]); // calc types summed, zero dropped
  // the deed dated year 15 is dropped (DATE-Q), the sale price comes from the non-confidential sale on its deed
  assert.equal(names(byName, 'sales_history_').length, 2);
  assert.equal(byName.sales_history_2.purchase_price_amount, 250000);
  assert.equal(byName.deed_1.deed_type, 'Warranty Deed'); assert.equal(byName.deed_2.instrument_number, '2015-12345');
  assert.equal(stats.warn_deed_date_invalid_not_written, 1);
  assert.equal(byName.person_1.first_name, 'Jane'); assert.equal(byName.person_1.middle_name, 'Q');
  assert.deepEqual(rels('sales_history_has_person')[0], { type: 'sales_history_has_person', name: 'relationship_sales_history_has_person_1', from: 'sales_history_2', to: 'person_1' });
  // lexicon #238: the mailing and site addresses are normalized_address; the location is required
  assert.deepEqual(byName.mailing_address_person_1, { street_number: '1', street_pre_directional_text: null, street_name: 'TEST', street_suffix_type: 'Rd',
    street_post_directional_text: null, unit_identifier: null, city_name: 'NOWHERE', state_code: 'TX', postal_code: '75000', plus_four_postal_code: null,
    country_code: 'US', route_number: null });
  assert.equal(byName.address_1.street_name, 'EXAMPLE'); assert.equal(byName.address_1.street_number, '100');
  for (const k of ['unnormalized_address', 'township', 'range', 'section', 'block']) assert.equal(k in byName.address_1, false, k);
  assert.equal(rels('property_has_address')[0].to, 'address_1');
  assert.equal(rels('property_has_location')[0].to, 'location_1');
  assert.deepEqual(byName.location_1, { township: null, range: null, section: null, block: null });
});

test('condo unit: estate type and the unit in the repaired address', () => {
  const rec = record({ pID: 202, propertyProfile: [{ ...record().propertyProfile[0], stateCd: 'A4', stateCodes: 'A4' }],
    situses: [{ primarySitus: 1, streetNum: '5', streetName: 'SAMPLE', streetSuffix: 'CT', streetSecondary: 'UNIT 12', city: 'SAMPLETOWN', state: 'TX', zip: '75000' }] });
  const { byName } = run(rec);
  assert.equal(byName.property.property_type, 'Condominium'); assert.equal(byName.property.ownership_estate_type, 'Condominium');
  assert.equal(byName.address_1.unit_identifier, '12');
});

test('vacant land: no structure, no layouts', () => {
  const rec = record({ pID: 303, propertyProfile: [{ stateCd: 'C1', stateCodes: 'C1', landTotalAcres: 1.5, landTotalSqft: 65340 }], valuations: [{ isPrimary: 1, value: 50000, landValue: 50000, structureValue: 0 }] });
  const { byName } = run(rec);
  assert.equal(byName.property.property_type, 'LandParcel'); assert.equal(byName.property.build_status, 'VacantLand');
  assert.equal(byName.structure, undefined); assert.equal(names(byName, 'layout_').length, 0);
  assert.equal(byName.lot.lot_type, 'GreaterThanOneQuarterAcre');
});

test('commercial, several buildings: no bathrooms from commercial plumbing counts, every building detail kept', () => {
  const imp = (type, dt, f) => ({ imprvType: type, exteriorWall: 'METAL', details: [{ imprvDetailType: dt, area: 5000, features: f }] });
  const rec = record({ pID: 404, propertyProfile: [{ stateCd: 'F1', stateCodes: 'F1', imprvMainArea: 15000, imprvUnits: 0 }],
    valuations: [{ isPrimary: 1, value: 1, landValue: 1, structureValue: 0, details: { 'cost-local': { improvements: [
      imp('C', 'C-MA', [feature('Plumbing', '12')]), imp('C', 'C-MA', [feature('Plumbing', '4')]), imp('I', 'CP', []) ] } } }] });
  const { byName } = run(rec);
  assert.equal(byName.property.property_type, 'Building'); assert.equal(byName.property.property_usage_type, 'Commercial');
  assert.equal(byName.structure.exterior_wall_material_primary, 'Metal Siding');
  assert.deepEqual(names(byName, 'layout_').map((n) => byName[n].space_type), ['Carport']);
});

test('several sales: a sale with no deed of the record is its own sale, a confidential price is not written', () => {
  const rec = record({ pID: 505, sales: [
    { saleID: 1, deedID: 2, saleDt: '2015-06-30', salePrice: 250000, confidentialSale: 1 },
    { saleID: 2, deedID: null, saleDt: '2020-02-02 00:00:00', salePrice: 400000, confidentialSale: 0 }] });
  const { byName } = run(rec);
  const sh = names(byName, 'sales_history_').map((n) => byName[n]);
  assert.deepEqual(sh.map((x) => x.ownership_transfer_date), ['2001-05-01', '2015-07-09', '2020-02-02']);
  assert.equal(sh[1].purchase_price_amount, undefined);
  assert.equal(sh[2].purchase_price_amount, 400000);
  assert.equal(byName.deed_3, undefined);
});

test('owners: companies and unclear names', () => {
  assert.deepEqual(parseOwner('SAMPLE HOLDINGS LLC'), ['company', 'SAMPLE HOLDINGS LLC']);
  assert.deepEqual(parseOwner('ROE, JOHN & MARY'), ['persons', [{ first_name: 'John', last_name: 'Roe', middle_name: null, suffix_name: null }, { first_name: 'Mary', last_name: 'Roe', middle_name: null, suffix_name: null }]]);
  assert.deepEqual(parseOwner('ROE, JOHN, JR'), [null, null]);
});

// ---------------------------------------------------------------- legacy roll lines
function fixedLine(len, fields) {
  const b = Buffer.alloc(len, ' ');
  for (const [start, width, v, pad = '0'] of fields) b.write(String(v).padStart(width, pad), start - 1, 'latin1');
  return b.toString('latin1');
}
test('certified roll: tax row, taxing units and exemption amounts of that year', () => {
  const info = fixedLine(9923, [[1, 12, 101], [13, 5, 'R', ' '], [18, 5, 2025], [23, 12, 3], [1796, 15, 50000], [1811, 15, 0], [1826, 15, 200000], [1841, 15, 0],
    [1856, 15, 0], [1871, 15, 0], [1886, 15, 0], [1901, 15, 0], [1916, 15, 250000], [1931, 15, 5000], [1946, 15, 245000], [4214, 14, 250000], [9068, 15, 0]]);
  const ent = (code, name, taxable, hs) => fixedLine(3142, [[1, 12, 101], [13, 5, 2025], [18, 12, 3], [30, 12, 7], [42, 12, 1], [54, 10, code.padEnd(10), ' '], [64, 50, name.padEnd(50), ' '],
    [149, 15, 245000], [164, 15, taxable], [299, 15, hs], [314, 15, 0], [329, 15, 0], [344, 15, 0], [359, 15, 0], [1134, 15, 0]]);
  const roll = { parcel_identifier: '101', source: { request: ROLL, tax_year: 2025 }, records: [
    { file: 'APPRAISAL_INFO', line: info },
    { file: 'APPRAISAL_ENTITY_INFO', line: ent('G01', 'DENTON COUNTY', 235000, 10000) },
    { file: 'APPRAISAL_ENTITY_INFO', line: ent('CAD', 'DENTON CENTRAL APPRAISAL DISTRICT', 245000, 0) }] };
  const { byName, req } = run(record(), { 'cama-roll-2025': roll });
  const t = byName.tax_2025;
  assert.deepEqual(req('tax_2025'), ROLL);
  assert.equal(t.property_market_value_amount, 250000); assert.equal(t.property_assessed_value_amount, 245000);
  assert.equal(t.property_land_amount, 50000); assert.equal(t.property_building_amount, 200000);
  assert.equal(t.homestead_cap_loss_amount, 5000); assert.equal(t.county_taxable_value_amount, 235000);
  assert.deepEqual(names(byName, 'tax_jurisdiction_2025_').map((n) => byName[n].jurisdiction_name), ['DENTON COUNTY']);
  assert.equal(byName.tax_exemption_2025_1_1.exemption_type, 'Homestead'); assert.equal(byName.tax_exemption_2025_1_1.exemption_value, 10000);
});

// ---------------------------------------------------------------- GIS
test('EPSG:2276 inverse: the projection origin and a known point', () => {
  const [lat, lon] = toWgs84(1968500, 6561666.666666666);
  assert.ok(Math.abs(lat - 31.666666666666668) < 1e-9 && Math.abs(lon + 98.5) < 1e-9);
  const [lat2, lon2] = toWgs84(2400000, 7100000); // about 33.13 N, -97.09 W (Denton County)
  assert.ok(lat2 > 33 && lat2 < 33.3 && lon2 > -97.2 && lon2 < -97);
});
test('GIS polygon: largest outer ring, arcs linearized as GDAL does, closing vertex dropped', () => {
  // a 100 ft square (clockwise) whose east side is a half circle through an interior point
  const x0 = 2400000; const y0 = 7100000;
  const ring = [[x0, y0], [x0, y0 + 100], [x0 + 100, y0 + 100], [x0 + 100, y0], [x0, y0]];
  const geometry = { type: 'polygon', parts: [ring], curve_segments: [{ start: 2, type: 1, values: [x0 + 150, y0 + 50], bits: 0x80 }] };
  const stats = {};
  const poly = polygonOf(geometry, stats);
  assert.equal(stats.gis_arcs_densified, 1);
  assert.equal(poly.length, 4 + 44); // 180 degrees: 45 steps of 4 degrees (7 + an even number) add 44 vertices
  assert.ok(poly.every((p) => Number.isInteger(Math.round(p.latitude * 1e7)) && p.latitude > 33));
  const { byName, rels } = run(record(), { 'gis-parcels': { parcel_identifier: '101', source: { request: GIS }, records: [{ layer: 'Parcels_Certified_2026', attributes: { prop_id: 101 }, geometry }] } });
  assert.equal(byName.geometry_polygon_1.polygon.length, 48);
  // a shallow arc still gets 7 steps (6 vertices)
  const flat = { type: 'polygon', parts: [ring], curve_segments: [{ start: 2, type: 1, values: [x0 + 101, y0 + 50], bits: 0x80 }] };
  assert.equal(polygonOf(flat, {}).length, 4 + 6);
  assert.deepEqual(rels('parcel_has_geometry').map((r) => r.to), ['geometry_point', 'geometry_polygon_1']);
});

// ---------------------------------------------------------------- NIGHTLY-NEW
test('account created after certification: built from its nightly roll row', () => {
  const row = { pid: '900001', propType: 'R', stateCodes: 'A1', legalDescription: 'SAMPLE ADDN BLK B LOT 9', legalAcreage: '0.15', geoID: 'Y',
    cad_zoning: '', imprvActualYearBuilt: '2026', imprvEffYearBuilt: '2026', imprvMainArea: '2100', imprvTotalArea: '2600', landTotalSqft: '6534',
    situsStreetNumb: '9', situsStreetPrefix: '', situsStreetName: 'NEWBUILD', situsStreetSuff: 'WAY', situsCity: 'SAMPLETOWN', situsState: 'TX', situsZip: '75000',
    name: 'SAMPLE HOMES LLC', addrDeliveryLine: '2 TEST RD', addrUnitDesignator: '', addrCity: 'NOWHERE', addrState: 'TX', addrZip: '75000',
    deedID: '77', deedType: 'SW', deedDt: '46000', volume: '', page: '', instrumentNum: '2025-999' };
  const extra = { 'cama-nightly': { parcel_identifier: '900001', source: { request: NIGHTLY }, records: [row] } };
  const { byName, stats, seed, req } = run(null, extra, true);
  assert.equal(seed.address.unnormalized_address, '9 NEWBUILD WAY, SAMPLETOWN, TX 75000'); assert.equal(seed.address.latitude, null);
  assert.equal(req('property').url, NIGHTLY.url);
  assert.equal(byName.sales_history_1.ownership_transfer_date, '2025-12-09'); // day serial 46000
  assert.equal(byName.deed_1.deed_type, 'Special Warranty Deed');
  assert.equal(byName.company_1.name, 'SAMPLE HOMES LLC');
  assert.equal(byName.mailing_address_company_1.street_number, '2'); assert.equal(byName.mailing_address_company_1.city_name, 'NOWHERE');
  assert.equal(names(byName, 'tax_').length, 0); assert.equal(stats.nightly_new_account, 1);
});

test('account created after certification: every nightly roll row of the account (one per owner, per situs)', () => {
  const row = { pid: '900002', propType: 'R', stateCodes: 'A1', legalDescription: 'SAMPLE ADDN BLK C LOT 1', legalAcreage: '0.2', geoID: 'Z',
    cad_zoning: '', imprvActualYearBuilt: '2026', imprvEffYearBuilt: '2026', imprvMainArea: '1800', imprvTotalArea: '2200', landTotalSqft: '8000',
    situsStreetNumb: '10', situsStreetPrefix: '', situsStreetName: 'NEWBUILD', situsStreetSuff: 'WAY', situsCity: 'SAMPLETOWN', situsState: 'TX', situsZip: '75000',
    name: 'SAMPLE HOMES LLC', addrDeliveryLine: '2 TEST RD', addrUnitDesignator: '', addrCity: 'NOWHERE', addrState: 'TX', addrZip: '75000',
    deedID: '78', deedType: 'WD', deedDt: '46000', volume: '', page: '', instrumentNum: '2025-998', OBJECTID: 1, ownerPct: '50' };
  const rows = [row, { ...row, OBJECTID: 2 }, { ...row, OBJECTID: 3, name: 'OTHER LAND LLC', addrDeliveryLine: '3 TEST RD', ownerPct: '50' },
    { ...row, OBJECTID: 4, situsStreetNumb: '12' }];
  const extra = { 'cama-nightly': { parcel_identifier: '900002', source: { request: NIGHTLY }, records: rows } };
  const { byName, seed } = run(null, extra, true);
  assert.equal(seed.address.unnormalized_address, '10 NEWBUILD WAY, SAMPLETOWN, TX 75000'); // the first row, as split.mjs
  assert.deepEqual(names(byName, 'company_').sort(), ['company_1', 'company_2']); // the duplicate row is one owner
  assert.equal(byName.company_2.name, 'OTHER LAND LLC');
  assert.equal(byName.mailing_address_company_2.street_number, '3'); assert.equal(byName.mailing_address_company_2.street_name, 'TEST');
  assert.equal(names(byName, 'deed_').length, 1);
  const rec = nightlyAccount(rows);
  assert.deepEqual(rec.situses.map((x) => [x.streetNum, x.primarySitus]), [['10', 1], ['12', 0]]);
  assert.throws(() => nightlyAccount([row, { ...row, legalDescription: 'ELSEWHERE' }]), /differ in legalDescription/);
  assert.throws(() => buildGroup({ 'cama-nightly': { parcel_identifier: '900002', source: { request: NIGHTLY }, records: [] } }, '900002', seed, {}), /nightly roll rows for 900002/);
});

test('state codes and dates', () => {
  const w = []; const warn = (k) => w.push(k);
  assert.equal(mapUse({ stateCd: 'B1', imprvUnits: 24, imprvMainArea: 20000 }, warn).ptype, 'MultiFamilyMoreThan10');
  assert.equal(mapUse({ stateCd: 'C1', imprvMainArea: 500 }, warn).build, 'Improved');
  assert.equal(mapUse({ stateCd: 'ZZ' }, warn).usage, 'Unknown');
  assert.deepEqual(w, ['vacant_state_code_with_improvement_area', 'unmapped_state_code']);
  assert.equal(date10('2026-02-30 00:00:00'), null); assert.equal(date10('1999-12-31 00:00:00'), '1999-12-31');
});

test('handler(ctx): reads the captures, writes entities and relationships', async () => {
  const rec = record();
  const seed = seedOf(rec);
  const files = { cama: JSON.stringify(caps(rec).cama) };
  const written = []; const rels = [];
  await handler({ input: { parcel: seed.parcel, address: seed.address, source_http_request: seed.request, captures: { captures: [{ name: 'cama', path: 'captures/cama.json' }] } },
    readCapture: async (n) => files[n], writeJson: async (n, o) => written.push(n), writeRelationship: async (r) => rels.push(r), logger: { info() {} } });
  assert.ok(written.includes('property') && written.includes('tax_2026') && written.includes('address_1'));
  assert.ok(rels.every((r) => r.from && r.to && r.name.startsWith('relationship_')));
  await assert.rejects(handler({ input: { parcel: { parcel_identifier: '999' }, captures: { captures: [{ name: 'cama', path: 'x' }] } }, readCapture: async () => files.cama, writeJson: async () => {}, writeRelationship: async () => {} }));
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

test('map: recording changes no entity, value or relationship', () => {
  for (const rec of [record(), record({ propertyProfile: [{ stateCd: 'C1', landTotalAcres: 1.5 }], valuations: [] })]) {
    const roll = { 'cama-roll-2025': { parcel_identifier: '101', source: { request: ROLL }, records: [
      { file: 'APPRAISAL_INFO', line: '000000000101R    02025' + '0'.repeat(1900) },
    ] } };
    const c = caps(rec, roll);
    const plain = buildGroup(structuredClone(c), '101', seedOf(rec), {});
    const { map, calls } = recorder(c);
    const mapped = buildGroup(c, '101', seedOf(rec), {}, map);
    assert.deepEqual(mapped, plain);
    assert.ok(calls.length > 0);
  }
});

test('map: each filled field is recorded from the keys of the capture it was read from', () => {
  const rec = record();
  const c = caps(rec);
  const { map, calls } = recorder(c);
  const { entities } = buildGroup(c, '101', seedOf(rec), {}, map);
  const byName = Object.fromEntries(entities.map((e) => [e.name, e.obj]));
  assert.deepEqual(recorded(calls, 'property', 'parcel_identifier'), ['cama.records.0.pID']);
  assert.deepEqual(recorded(calls, 'property', 'property_type'), ['cama.records.0.propertyProfile.0.stateCd', 'cama.records.0.propertyProfile.0.stateCodes',
    'cama.records.0.propertyProfile.0.imprvMainArea', 'cama.records.0.propertyProfile.0.imprvUnits']);
  assert.deepEqual(recorded(calls, 'property', 'zoning'), []); // null: nothing mapped
  assert.deepEqual(recorded(calls, 'tax_2026', 'property_market_value_amount'), ['cama.records.0.valuations.1.value']);
  assert.deepEqual(recorded(calls, 'tax_2026', 'city_taxable_value_amount'), ['cama.records.0.owners.0.ownerTaxable.0.taxableValue']);
  assert.deepEqual(recorded(calls, 'structure', 'foundation_type'), ['cama.records.0.valuations.0.details.cost-local.improvements.0.details.0.features.2.featureCode']);
  assert.deepEqual(recorded(calls, 'sales_history_2', 'purchase_price_amount'), ['cama.records.0.sales.0.salePrice']);
  // the street parts are parsed from the joined street line: each is recorded from every street column
  assert.ok(recorded(calls, 'address_1', 'street_name').includes('cama.records.0.situses.0.streetName'));
  assert.ok(recorded(calls, 'address_1', 'street_number').includes('cama.records.0.situses.0.streetName'));
  // every call names a written entity, a field it filled, its class, and keys that hold a value
  for (const x of calls) {
    assert.ok(byName[x.entity] && byName[x.entity][x.field] != null, `${x.entity}.${x.field}`);
    assert.ok(x.keys.reduce((node, k) => node[k], c[x.capture]) != null, x.keys.join('.'));
  }
  const classes = Object.fromEntries(calls.map((x) => [x.entity, x.class]));
  assert.equal(classes.tax_jurisdiction_2026_1, 'tax_jurisdiction'); assert.equal(classes.mailing_address_person_1, 'normalized_address');
  assert.equal(classes.tax_exemption_2026_1_1, 'tax_exemption'); assert.equal(classes.geometry_point, 'geometry');
});

test('map: an account created after certification is recorded from its nightly roll columns', () => {
  const row = { pid: '900003', propType: 'R', stateCodes: 'A1', legalDescription: 'SAMPLE ADDN BLK D LOT 2', legalAcreage: '0.15', geoID: 'Y',
    cad_zoning: 'SF-7', imprvActualYearBuilt: '2026', imprvEffYearBuilt: '2026', imprvMainArea: '2100', imprvTotalArea: '2600', landTotalSqft: '6534',
    situsStreetNumb: '9', situsStreetPrefix: '', situsStreetName: 'NEWBUILD', situsStreetSuff: 'WAY', situsCity: 'SAMPLETOWN', situsState: 'TX', situsZip: '75000',
    name: 'SAMPLE HOMES LLC', addrDeliveryLine: '2 TEST RD', addrUnitDesignator: '', addrCity: 'NOWHERE', addrState: 'TX', addrZip: '75000',
    deedID: '77', deedType: 'SW', deedDt: '46000', volume: '', page: '', instrumentNum: '2025-999' };
  const c = { 'cama-nightly': { parcel_identifier: '900003', source: { request: NIGHTLY }, records: [row] } };
  const { map, calls } = recorder(c);
  buildGroup(c, '900003', seedOf(nightlyRecord(row), NIGHTLY), {}, map);
  assert.deepEqual(recorded(calls, 'property', 'zoning'), ['cama-nightly.records.0.cad_zoning']);
  assert.deepEqual(recorded(calls, 'property', 'property_legal_description_text'), ['cama-nightly.records.0.legalDescription']);
  assert.deepEqual(recorded(calls, 'deed_1', 'instrument_number'), ['cama-nightly.records.0.instrumentNum']);
  assert.deepEqual(recorded(calls, 'address_1', 'street_number'), ['cama-nightly.records.0.situsStreetNumb', 'cama-nightly.records.0.situsStreetName',
    'cama-nightly.records.0.situsStreetSuff']);
});

test('handler(ctx): records through ctx.map when elephant-cli offers it', async () => {
  const rec = record();
  const seed = seedOf(rec);
  const files = { cama: JSON.stringify(caps(rec).cama) };
  const calls = [];
  await handler({ input: { parcel: seed.parcel, address: seed.address, source_http_request: seed.request, captures: { captures: [{ name: 'cama', path: 'captures/cama.json' }] } },
    readCapture: async (n) => files[n], writeJson: async () => {}, writeRelationship: async () => {}, map: (capture, keys, target) => calls.push({ capture, keys, target }), logger: { info() {} } });
  assert.ok(calls.some((x) => x.target.entity === 'property' && x.target.field === 'parcel_identifier'));
});

// ---------------------------------------------------------------- split.mjs
test('JSON array streaming: records split across chunks, braces inside strings', async () => {
  const text = '[\n {"pID": 1, "s": "a } { ] [ \\" x"},\n {"pID": 2, "n": [1, {"k": "}"}]}\n]';
  const chunks = []; for (let i = 0; i < text.length; i += 7) chunks.push(Buffer.from(text.slice(i, i + 7)));
  const out = [];
  for await (const r of jsonArrayElements(chunks)) out.push(JSON.parse(r.toString()));
  assert.deepEqual(out, [{ pID: 1, s: 'a } { ] [ " x' }, { pID: 2, n: [1, { k: '}' }] }]);
});

const sheetXml = (rows) => `<worksheet><sheetData>${rows.map((r, i) => `<row r="${i + 1}">${r.map((v, j) => `<c r="${String.fromCharCode(65 + j)}${i + 1}" t="inlineStr"><is><t>${v}</t></is></c>`).join('')}</row>`).join('')}</sheetData></worksheet>`;
test('xlsx rows: inline strings, entities, empty cells', async () => {
  const xlsx = zipFiles([['xl/worksheets/sheet1.xml', sheetXml([['pid', 'name', 'x'], ['1', 'A &amp; B', ''], ['2', 'C', 'z']])]]);
  const out = []; for await (const r of xlsxRows(xlsx)) out.push(r);
  assert.deepEqual(out, [{ pid: '1', name: 'A & B', x: '' }, { pid: '2', name: 'C', x: 'z' }]);
});

function capture(root, name, file, content, request) {
  const dir = path.join(root, name); mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, file), content);
  const sha256 = createHash('sha256').update(content).digest('hex');
  writeFileSync(path.join(dir, 'receipt.json'), JSON.stringify({ state: 'tx', county: 'denton', source: 'cama', kind: 'bulk', captureId: name, capturedAt: '2026-01-01T00:00:00Z', request, files: [{ name: file, sha256 }] }));
  return dir;
}
test('split: one zip per current public account, CURRENT-ROLL and NIGHTLY-NEW, roll lines joined, deterministic', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'denton-split-'));
  const recs = [record({ pID: 101 }), record({ pID: 102 }), record({ pID: 103, situses: [] }), record({ pID: 104, propertyProfile: [{ stateCd: 'PLAN' }] }),
    record({ pID: 105 }), { pID: 106, propType: 'P' }];
  const cama = capture(root, 'cama', 'cert.zip', zipFiles([['export.json', `[\n${recs.map((r) => JSON.stringify(r, null, 1)).join(',\n')}\n]`]]), CERT);
  const nrow = (pid, extra = []) => [pid, 'R', 'SAMPLE', '0', ...extra];
  const xlsx = zipFiles([['xl/worksheets/sheet1.xml', sheetXml([['pid', 'propType', 'situsStreetName', 'confidential', 'situsCity', 'situsStreetNumb', 'name'],
    nrow('101'), nrow('102'), nrow('103'), nrow('104'), ['105', 'R', 'X', '1'], ['900', 'R', 'FRESH', '0', 'SAMPLETOWN', '1', 'SAMPLE LLC']])]]);
  const nightly = capture(root, 'nightly', 'nightly_appraisals.zip', zipFiles([['nightly_appraisals.xlsx', xlsx]]), NIGHTLY);
  const line = (pid) => `${String(pid).padStart(12, '0')}R    02025${' '.repeat(80)}`;
  const roll = capture(root, 'roll', '2025_35.zip', zipFiles([['x_2025_APPRAISAL_INFO.TXT', `${line(101)}\r\n${line(999)}\r\n`], ['x_2025_APPRAISAL_ENTITY_INFO.TXT', `${line(101)}\r\n`]]), ROLL);
  const out = path.join(root, 'out'); const out2 = path.join(root, 'out2');
  const sources = { cama, 'cama-nightly': nightly, 'cama-roll-2025': roll };
  const s1 = await split({ sources, out, buckets: 3 });
  await split({ sources, out: out2, buckets: 3 });
  const zips = readdirSync(out).filter((f) => f.endsWith('.zip')).sort();
  assert.deepEqual(zips, ['101.zip', '102.zip', '900.zip']);
  assert.deepEqual(s1.stats.skipped, { not_real_property: 1, no_situs: 1, reference_plan: 1, retired_since_certification: 0, confidential_in_current_roll: 1 });
  for (const z of zips) assert.ok(readFileSync(path.join(out, z)).equals(readFileSync(path.join(out2, z))), `${z} is not deterministic`);
  const unzip = (f) => { const buf = readFileSync(f); return Object.fromEntries(zipEntries(f).map((e) => [e.name, inflateRawSync(buf.subarray(e.dataStart, e.dataStart + e.csize)).toString()])); };
  const z101 = unzip(path.join(out, '101.zip'));
  assert.deepEqual(Object.keys(z101), ['parcel.json', 'address.json', 'source_http_request.json', 'captures.json', 'captures/cama.json', 'captures/cama-roll-2025.json']);
  assert.deepEqual(JSON.parse(z101['parcel.json']), { parcel_identifier: '101' });
  assert.deepEqual(JSON.parse(z101['source_http_request.json']), CERT);
  assert.equal(JSON.parse(z101['captures/cama-roll-2025.json']).records.length, 2);
  assert.equal(JSON.parse(z101['captures/cama.json']).records[0].pID, 101);
  const z900 = unzip(path.join(out, '900.zip'));
  assert.deepEqual(Object.keys(z900), ['parcel.json', 'address.json', 'source_http_request.json', 'captures.json', 'captures/cama-nightly.json', 'captures/cama-roll-2025.json']);
  assert.deepEqual(JSON.parse(z900['source_http_request.json']), NIGHTLY);
  assert.equal(JSON.parse(z900['address.json']).unnormalized_address, '1 FRESH, SAMPLETOWN, TX');
});

// ---------------------------------------------------------------- registered Seeds without an address
// pID 1002229 as Atlas published it (counties/TX/denton.json, County group): the public DCAD request, no person data
const PUBLISHED = {
  property_cid: 'baguqeerafvw35bfp4knafx667da6vi6sjnxdza5ono3mrhwzhi5xb2lxpewa',
  parcel: { parcel_identifier: '1002229', request_identifier: '1002229', source_http_request: CERT },
  property: { build_status: 'VacantLand', livable_floor_area: null, number_of_units: null, ownership_estate_type: null,
    parcel_identifier: '1002229', property_effective_built_year: null, property_legal_description_text: 'A1384A WHITE, TR 8(ROW), 0.1459 ACRES',
    property_structure_built_year: null, property_type: 'VacantLand', property_usage_type: 'Unknown', request_identifier: '1002229',
    source_http_request: CERT, structure_form: null, total_area: null, zoning: null },
};
test('registered Seed without an address: the published property CID (property_has_parcel)', () => {
  assert.equal(cidOf(PUBLISHED.property), 'baguqeera5st7o7amebdo5joz2dsdss35ole7vigrom3yofjmrc7455cuzzma');
  assert.equal(cidOf(PUBLISHED.parcel), 'baguqeeraxo2pft252stsiuwquvaqhyeiy3vogs7msihxm3mgnxkdrdzm7l6q');
  assert.equal(propertySeedCid(PUBLISHED.property, PUBLISHED.parcel), PUBLISHED.property_cid);
});

function lookup(root, entries, { tamper = false } = {}) {
  const dir = path.join(root, 'registered-seeds'); mkdirSync(dir, { recursive: true });
  const gz = gzipSync(entries.map((e) => JSON.stringify(e)).join('\n') + '\n');
  writeFileSync(path.join(dir, 'registered-seeds.ndjson.gz'), gz);
  const sha256 = createHash('sha256').update(tamper ? Buffer.from('x') : gz).digest('hex');
  writeFileSync(path.join(dir, 'receipt.json'), JSON.stringify({ kind: 'registered-seeds', county: 'denton-tx', seed: 'property_has_parcel',
    source: { cid: 'test' }, files: [{ name: 'registered-seeds.ndjson.gz', sha256 }] }));
  return dir;
}
const entryFor = (pid) => {
  const parcel = { parcel_identifier: pid, request_identifier: pid, source_http_request: CERT };
  const property = { parcel_identifier: pid, request_identifier: pid, source_http_request: CERT, property_type: 'VacantLand', zoning: null };
  return { parcel_identifier: pid, request_identifier: pid, property_cid: propertySeedCid(property, parcel), seed: 'property_has_parcel', parcel, property };
};
test('registered Seeds lookup: sha256 and every property CID are checked', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'denton-reg-'));
  const { byPid } = await loadRegisteredSeeds(lookup(root, [{ parcel_identifier: '1002229', request_identifier: '1002229', seed: 'property_has_parcel', ...PUBLISHED }]));
  assert.equal(byPid.get('1002229').property_cid, PUBLISHED.property_cid);
  await assert.rejects(loadRegisteredSeeds(lookup(mkdtempSync(path.join(tmpdir(), 'denton-reg-')), [entryFor('5')], { tamper: true })), /sha256/);
  const wrong = { ...entryFor('5'), property_cid: PUBLISHED.property_cid };
  await assert.rejects(loadRegisteredSeeds(lookup(mkdtempSync(path.join(tmpdir(), 'denton-reg-')), [wrong])), /does not give its property CID/);
});

test('handler with a registered property Seed: no property written, the County group links from the staged property', async () => {
  const rec = record({ pID: 103, situses: [] });
  const e = entryFor('103');
  const files = { cama: JSON.stringify(caps(rec).cama) };
  const written = []; const rels = [];
  await handler({ input: { parcel: e.parcel, address: null, property: e.property, captures: { captures: [{ name: 'cama', path: 'captures/cama.json' }] } },
    readCapture: async (n) => files[n], writeJson: async (n) => written.push(n), writeRelationship: async (r) => rels.push(r), logger: { info() {} } });
  assert.ok(!written.includes('property') && !written.includes('address_1'));
  assert.ok(written.includes('lot') && written.includes('tax_2026'));
  for (const t of ['property_has_parcel', 'property_has_lot', 'property_has_tax']) assert.ok(rels.some((r) => r.type === t && r.from === 'property'), t);
  // the same account without a registered Seed still writes its property
  const plain = run(rec);
  assert.ok(plain.byName.property);
  await assert.rejects(handler({ input: { parcel: e.parcel, address: seedOf(record()).address, property: e.property, captures: { captures: [] } },
    readCapture: async () => '', writeJson: async () => {}, writeRelationship: async () => {} }), /both an address and a registered property Seed/);
});

test('split with registered-seeds: an account with no situs that Atlas published gets its registered Seed, no address.json', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'denton-split-reg-'));
  const recs = [record({ pID: 101 }), record({ pID: 103, situses: [] }), record({ pID: 107, situses: [] })];
  const cama = capture(root, 'cama', 'cert.zip', zipFiles([['export.json', `[\n${recs.map((r) => JSON.stringify(r)).join(',\n')}\n]`]]), CERT);
  const reg = lookup(root, [entryFor('103')]);
  const out = path.join(root, 'out');
  const s1 = await split({ sources: { cama, 'registered-seeds': reg }, out, buckets: 2 });
  assert.deepEqual(readdirSync(out).filter((f) => f.endsWith('.zip')).sort(), ['101.zip', '103.zip']);
  assert.deepEqual(s1.skipped_parcels.no_situs, ['107']);
  assert.equal(s1.stats.registered_seed_written, 1);
  assert.equal(s1.stats.registered_seeds.used, 1);
  const unzip = (f) => { const buf = readFileSync(f); return Object.fromEntries(zipEntries(f).map((z) => [z.name, inflateRawSync(buf.subarray(z.dataStart, z.dataStart + z.csize)).toString()])); };
  const z103 = unzip(path.join(out, '103.zip'));
  assert.deepEqual(Object.keys(z103), ['parcel.json', 'property.json', 'source_http_request.json', 'captures.json', 'captures/cama.json']);
  // lexicon #225: the registered Seed without request_identifier and source_http_request (a new property CID)
  assert.deepEqual(JSON.parse(z103['parcel.json']), { parcel_identifier: '103' });
  assert.deepEqual(JSON.parse(z103['property.json']), { parcel_identifier: '103', property_type: 'VacantLand', zoning: null });
  assert.deepEqual(JSON.parse(z103['source_http_request.json']), CERT);
  // an account with a situs keeps its address Seed, byte for byte as without the lookup
  const plainOut = path.join(root, 'plain');
  await split({ sources: { cama }, out: plainOut, buckets: 2 });
  assert.ok(readFileSync(path.join(out, '101.zip')).equals(readFileSync(path.join(plainOut, '101.zip'))));
});

test('map: a mailing address is recorded from the columns mailingAddressOf reads (free-form lines win)', () => {
  assert.deepEqual(mailingColumns({ addrFreeForm1: 'PO BOX 10', addrDeliveryLine: '99 OLD RD', addrCity: 'X' }), ['addrFreeForm1']);
  assert.deepEqual(mailingColumns({ addrFreeForm1: ' ', addrDeliveryLine: '99 OLD RD', addrCity: 'X', addrZip: '' }), ['addrDeliveryLine', 'addrCity']);
});

test('lexicon #238 option A: a LandParcel situs without a house number keeps its address, street_number null', () => {
  const profile = (stateCd) => [{ ...record().propertyProfile[0], stateCd, stateCodes: stateCd, imprvMainArea: 0, imprvTotalArea: 0, imprvUnits: 0 }];
  const situs = (o) => [{ ...record().situses[0], streetNum: null, ...o }];
  let r = run(record({ pID: 301, propertyProfile: profile('D1'), situses: situs({ streetPrefix: 'N', streetSuffix: 'RD' }) }));
  assert.equal(r.byName.property.property_type, 'LandParcel');
  assert.equal(r.rels('property_has_address')[0].to, 'address_1');
  assert.equal(r.byName.address_1.street_number, null); assert.equal(r.byName.address_1.street_name, 'EXAMPLE');
  assert.equal(r.byName.address_1.street_pre_directional_text, 'N'); assert.equal(r.byName.address_1.street_suffix_type, 'Rd');
  assert.equal(r.byName.address_1.city_name, 'SAMPLETOWN'); assert.equal(r.byName.address_1.postal_code, '75000');
  assert.equal(r.stats.address_option_a_land_no_house_number, 1);
  // an ordinal street name ("6TH ST") is the street, not a house number: the land keeps its address
  r = run(record({ pID: 305, propertyProfile: profile('C1'), situses: situs({ streetName: '6TH', streetPrefix: null, streetSuffix: 'ST' }) }));
  assert.equal(r.rels('property_has_address')[0].to, 'address_1');
  assert.equal(r.byName.address_1.street_number, null); assert.equal(r.byName.address_1.street_name, '6TH');
  assert.equal(r.byName.address_1.street_suffix_type, 'St');
  // two ordinal streets are not one street: no address
  r = run(record({ pID: 306, propertyProfile: profile('C1'), situses: situs({ streetName: '2ND & 3RD', streetPrefix: null, streetSuffix: 'ST' }) }));
  assert.equal(r.rels('property_has_address').length, 0);
  // not a LandParcel: the lexicon needs a street_number, so no address link (the reason is counted); never retyped
  r = run(record({ pID: 302, situses: situs({}) }));
  assert.equal(r.byName.property.property_type, 'SingleFamily');
  assert.equal(r.rels('property_has_address').length, 0); assert.equal(r.stats.address_repair_reason_NO_HOUSE_NUMBER, 1);
  assert.equal(r.rels('property_has_location').length, 1);
  // land with a city but no street: no street_name, so no address; the city is never read as a street
  r = run(record({ pID: 303, propertyProfile: profile('D1'), situses: situs({ streetName: null, streetSuffix: null }) }));
  assert.equal(r.rels('property_has_address').length, 0); assert.equal(r.stats.address_repair_reason_NO_HOUSE_NUMBER, 1);
  // no Seed address at all (DCAD has no situs): counted, the location is still written
  r = run(record({ pID: 304, situses: [] }));
  assert.equal(r.rels('property_has_address').length, 0); assert.equal(r.stats.address_repair_reason_NO_ADDRESS_TEXT, 1);
  assert.equal(r.rels('property_has_location').length, 1);
});

test('lexicon #238 mailing address: free-form lines or the delivery line, US street addresses only', () => {
  const st = {};
  assert.equal(mailingAddressOf({ addrFreeForm1: '4 SAMPLE AVE', addrFreeForm3: 'AUSTIN, TX 78701' }, st).city_name, 'AUSTIN');
  assert.equal(mailingAddressOf({ addrDeliveryLine: '5 SAMPLE AVE', addrUnitDesignator: 'APT 2', addrCity: 'AUSTIN', addrState: 'TEXAS', addrZip: '78701-1234' }, st).unit_identifier, '2');
  assert.equal(mailingAddressOf({ addrFreeForm1: 'PO BOX 10', addrFreeForm2: 'AUSTIN, TX 78701' }, st), null);
  assert.equal(mailingAddressOf({ addrFreeForm1: '1 MAIN ST', addrFreeForm2: 'TORONTO ON M5S 2B7', addrFreeForm3: 'CANADA' }, st), null);
  assert.equal(mailingAddressOf({ addrDeliveryLine: '1 MAIN ST', addrCity: 'TORONTO', addrState: 'ONTARIO' }, st), null);
  assert.equal(st.mailing_address_written, 2); assert.equal(st.mailing_address_not_written_NO_HOUSE_NUMBER, 1);
  assert.equal(st.mailing_address_not_written_NOT_US_STATE + (st.mailing_address_not_written_UNPARSEABLE || 0), 2);
});
