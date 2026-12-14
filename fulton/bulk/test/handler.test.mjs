// Fulton raw-source handler and splitter on small synthetic fixtures (no real owner, address or parcel data).
//   node --test fulton/bulk/test/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { buildCounty, handler, seedFor, seedRequest, saleDate, MAP_LIMIT } from '../handler.js';
import { split, zipFiles, pointInRings } from '../split.mjs';
import { embed } from '../embed-address.mjs';

const CAMA_URL = 'https://gis.fultoncountyga.gov/Data/OpenData/Data/Tax_CAMAData/TXT/Tax_CAMAInfo.zip';
const camaSource = { request: { method: 'GET', url: CAMA_URL }, file_date: '2026-02-26' };
const BOUNDARY = { parcel_identifier: null, records: [{ GEOID: '13121', NAME: 'Fulton County' }], point_in_county: {} };

function caps(pid, { res = [], com = [], apt = [], sales = [], supp = null, points = [], inCounty = true } = {}) {
  return {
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
  assert.deepEqual(reqOf('address'), seedRequest(0));
  assert.deepEqual(reqOf('address_1'), seedRequest(0));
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
  assert.equal(e.address_1.latitude, 33.7);
  assert.deepEqual(relTypes(out), { property_has_parcel: 1, property_has_structure: 1, property_has_utility: 1, property_has_layout: 7, property_has_address: 1 });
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
  assert.equal(e.address_1.latitude, undefined);
});

test('vacant land: LandParcel, no structure/utility/rooms; "0" house number gets no structured address', () => {
  const pid = '01 000100010003';
  const out = buildCounty(caps(pid, { supp: { ParcelID: pid, Water: 'Well', Sewer: 'Septic/Approved' } }), seedOf(pid, '0 SAMPLE RD'));
  const e = byName(out);
  assert.equal(e.property.property_type, 'LandParcel');
  assert.equal(e.structure_1, undefined);
  assert.equal(e.utility_1, undefined);
  assert.equal(e.address_1, undefined);
  assert.equal(out.stats.address_repair_reason_NO_HOUSE_NUMBER, 1);
  assert.deepEqual(relTypes(out), { property_has_parcel: 1 });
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

test('handler: reads the captures, writes entities and relationships, refuses a capture of another parcel', async () => {
  const pid = '01 000100010009';
  const seed = seedOf(pid, '800 SAMPLE DR');
  const c = { ...caps(pid, { res: [resCard({ ParcelID: pid })] }), 'gis-parcels': { parcel_identifier: pid, records: [], seed } };
  const files = {}; const rels = [];
  const ctx = (cs) => ({ input: { parcel: seed.parcel, source_http_request: seed.request, captures: { captures: Object.keys(cs).map((name) => ({ name })) } },
    readCapture: async (n) => JSON.stringify(cs[n]), writeJson: async (n, o) => { files[n] = o; }, writeRelationship: async (r) => { rels.push(r); } });
  await handler(ctx(c));
  assert.ok(files.property && files.structure_1 && files.address_1);
  assert.ok(rels.every((r) => r.from && r.to && (files[r.from] || ['parcel', 'address'].includes(r.from)) && (files[r.to] || r.to === 'parcel')));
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
  assert.deepEqual(JSON.parse(z['captures.json']).captures.map((c) => c.name), ['cama', 'gis-parcels', 'gis-address-points', 'gis-county-boundary']);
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
  assert.deepEqual(at(calls, 'address_1', 'latitude'), []);
  assert.deepEqual(at(calls, 'address_1', 'county_name'), ['gis-county-boundary:records.0.NAME']);
  // the Seed's values (parcel ID, the street split from its address text) and fixed values are not mapped
  assert.equal(calls.some((x) => ['parcel_identifier', 'street_name', 'street_number', 'state_code', 'is_finished', 'space_type_index'].includes(x.field)), false);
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
