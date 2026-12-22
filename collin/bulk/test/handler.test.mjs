// node --test collin/bulk/test/*.test.mjs — synthetic roll rows and GIS features only (no real owners or addresses).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gzipSync, inflateRawSync } from 'node:zlib';
import os from 'node:os';
import path from 'node:path';
import { buildGroup, seedFiles, classify, owner, isParcel, handler, ENTITIES, MAP_POLYGON_POINTS } from '../handler.js';
import { split } from '../split.mjs';

const PAGE_REQ = { method: 'GET', url: 'https://data.texas.gov/resource/5tkr-3759.json', multiValueQueryString: { $order: ['propid'], $limit: ['5000'], $where: ["propid > '100'"] } };
const GIS_REQ = { method: 'GET', url: 'https://services2.arcgis.com/x/arcgis/rest/services/CCAD_Parcel_Feature_Set/FeatureServer/4/query', multiValueQueryString: { where: ['OBJECTID>0'], f: ['json'] } };

function row(over = {}) {
  return {
    propyear: '2026', propid: '9001', geoid: 'R-0000-000-0000-1', proptype: 'Real', propsubtype: 'Residential', propcategorycode: 'A',
    legalabssubname: 'TEST ADDITION', legalabssubblock: 'A', legalabssublot: '1', legaldescription: 'TEST ADDITION, BLK A, LOT 1',
    udipropflag: false, entitycodes: 'GCN,JCN,CPL,SPL', exemptcodes: 'HS',
    situsbldgnum: '100', situsstreetname: 'EXAMPLE', situsstreetsuffix: 'DR', situscity: 'PLANO', situszip: '75000',
    situsconcat: '100 EXAMPLE DR , PLANO, TX 75000',
    ownername: 'DOE JOHN', owneraddrline1: '1 TEST WAY', owneraddrcity: 'PLANO', owneraddrstate: 'TX', owneraddrzip: '75000-1234',
    deedtypecd: 'WD', deednum: '20200101000000001', deedeffdate: '2020-01-01T00:00:00.000',
    imprvyearbuilt: '2001', imprvmainarea: '2000', landsizeacres: '0.2', landsizesqft: '8712.00',
    currvalyear: '2026', currvalimprv: '300000', currvalland: '100000', currvalmarket: '400000', currvalassessed: '380000', currvalhscaploss: '20000',
    prevvalyear: '2025', prevvalimprv: '290000', prevvalland: '90000', prevvalmarket: '380000', prevvalassessed: '360000', prevvalhscaploss: '20000',
    ...over,
  };
}
const square = (x, y, d = 0.001) => [[x, y], [x, y + d], [x + d, y + d], [x + d, y], [x, y]]; // clockwise in lon/lat = outer
const cap = (r) => ({ parcel_identifier: r.propid, source: { request: PAGE_REQ }, records: [r] });
const gisCap = (pid, rings) => ({ parcel_identifier: pid, source: {}, records: rings.map((rr, i) => ({ page: 1, request: GIS_REQ, feature: { attributes: { OBJECTID: i + 1, propID: Number(pid) }, geometry: { rings: rr } } })) });
const byName = (g) => Object.fromEntries(g.entities.map((e) => [e.name, e.obj]));
const relTypes = (g) => g.relationships.reduce((m, r) => ((m[r.type] = (m[r.type] || 0) + 1), m), {});

test('residential: Seed is structured, County group carries every roll fact', () => {
  const r = row();
  const s = seedFiles(r, PAGE_REQ);
  assert.equal(s.structured, true);
  // lexicon #225: the Seed carries neither field; its request is source_http_request.json
  assert.deepEqual(s.parcel, { parcel_identifier: '9001' });
  assert.deepEqual(s.request, PAGE_REQ);
  assert.equal('source_http_request' in s.address || 'request_identifier' in s.address, false);
  assert.equal(s.address.street_suffix_type, 'Dr');
  assert.equal(s.address.county_name, 'Collin');
  const st = {};
  const g = buildGroup(cap(r), gisCap('9001', [[square(-96.7, 33.0)]]), '9001', st);
  const e = byName(g);
  assert.equal(e.property.property_type, 'SingleFamily');
  assert.equal(e.property.livable_floor_area, '2000');
  assert.equal(e.property.property_structure_built_year, 2001);
  assert.equal(e.lot.lot_type, 'LessThanOrEqualToOneQuarterAcre');
  assert.equal(e.tax_1.tax_year, 2026); assert.equal(e.tax_2.tax_year, 2025);
  assert.equal(e.tax_1.homestead_cap_loss_amount, 20000);
  assert.equal(e.person_1.last_name, 'Doe'); assert.equal(e.person_1.first_name, 'John');
  assert.equal(e.mailing_address_1.plus_four_postal_code, '1234');
  assert.equal(e.deed_1.deed_type, 'Warranty Deed');
  assert.equal(e.sales_history_1.ownership_transfer_date, '2020-01-01');
  assert.equal(e.geometry_1.polygon.length, 5);
  const rt = relTypes(g);
  assert.equal(rt.property_has_address, 1);
  // lexicon #238: the structured Seed's parts are copied into a normalized_address; the Seed's address is not linked
  assert.equal(g.relationships.find((x) => x.type === 'property_has_address').to, 'address_1');
  assert.deepEqual(e.address_1, { street_number: '100', street_name: 'EXAMPLE', street_pre_directional_text: null,
    street_post_directional_text: null, street_suffix_type: 'Dr', unit_identifier: null, city_name: 'PLANO', state_code: 'TX',
    postal_code: '75000', plus_four_postal_code: null, county_name: 'Collin', country_code: 'US', route_number: null });
  // township/range/section/block moved to the property's location (block and lot from the legal columns)
  assert.equal(rt.property_has_location, 1);
  assert.deepEqual(e.location, { township: null, range: null, section: null, block: 'A', lot: '1' });
  // the mailing address is a normalized_address too: street parts, no one-line text
  assert.equal(e.mailing_address_1.street_number, '1'); assert.equal(e.mailing_address_1.street_name, 'TEST');
  assert.equal(e.mailing_address_1.street_suffix_type, 'Way'); assert.equal(e.mailing_address_1.city_name, 'PLANO');
  assert.equal('unnormalized_address' in e.mailing_address_1, false);
  assert.equal(rt.tax_has_tax_jurisdiction, 4);
  // HS is offered by each of these four entities in the 2026 entity list
  const offering = ['GCN', 'JCN', 'CPL', 'SPL'].filter((c) => ENTITIES[c][2].split(/[,\s]+/).includes('HS')).length;
  assert.equal(rt.tax_jurisdiction_has_tax_exemption, offering);
  assert.equal(st.address_structured_seed, 1);
});

test('undivided-interest house (A + udipropflag): SingleFamily like any A account, no unit needed, address linked', () => {
  // a share of a whole lot and house ("LOT 1; UDI 2025, Undivided Interest 50%"), not a unit of a building
  const r = row({ propid: '9002', udipropflag: true, udigroupid: '9990', udiinterestpct: '50.0000000000',
    legaldescription: 'TEST ADDITION, BLK A, LOT 1; UDI 2025, Undivided Interest 50.0000000000%' });
  assert.deepEqual(classify(r), classify(row()));
  const st = {};
  const g = buildGroup(cap(r), null, '9002', st);
  assert.equal(byName(g).property.property_type, 'SingleFamily');
  assert.equal(byName(g).property.structure_form, 'SingleFamilyDetached');
  assert.equal(relTypes(g).property_has_address, 1);
  assert.equal(st.address_repair_reason_UNIT_REQUIRED_NOT_FOUND, undefined);
});

test('vacant land (a LandParcel since lexicon #238) without a house number: unnormalized Seed, no invented number', () => {
  const r = row({ propid: '9004', propcategorycode: 'C1', currvalimprv: '0', situsbldgnum: undefined, situsstreetsuffix: undefined, situsstreetname: 'COUNTY ROAD 1', situsconcat: 'COUNTY ROAD 1 , PLANO, TX 75000', imprvyearbuilt: undefined, imprvmainarea: undefined });
  const s = seedFiles(r, PAGE_REQ);
  assert.equal(s.structured, false);
  assert.equal(s.address.unnormalized_address, 'COUNTY ROAD 1 , PLANO, TX 75000');
  const st = {};
  const g = buildGroup(cap(r), null, '9004', st);
  const e = byName(g);
  assert.equal(e.property.property_type, 'LandParcel');
  assert.equal(e.property.build_status, 'VacantLand');
  assert.equal(e.property.property_usage_type, 'Residential');
  assert.equal('property_structure_built_year' in e.property, false);
  // Option A: the street is kept with street_number null; nothing is invented
  assert.equal(st.address_option_a_land_no_house_number, 1);
  assert.equal(relTypes(g).property_has_address, 1);
  assert.deepEqual([e.address_1.street_number, e.address_1.street_name], [null, 'COUNTY ROAD 1']);
  assert.equal(relTypes(g).property_has_location, 1);
  assert.equal(st.geometry_none, 1);
  // a C account with an improvement value keeps its type, which needs a house number: no address
  const imp = buildGroup(cap(row({ ...r, currvalimprv: '5000' })), null, '9004', {});
  assert.equal(byName(imp).property.property_type, 'VacantLand');
  assert.equal(relTypes(imp).property_has_address, undefined);
});

test('option A: a LandParcel situs with a street but no house number keeps its address, street_number null', () => {
  const r = row({ propid: '9014', propcategorycode: 'D1', currvalimprv: '0', situsbldgnum: undefined, situsstreetsuffix: 'RD', situsstreetname: 'EXAMPLE', situsconcat: 'EXAMPLE RD , PLANO, TX 75000', imprvyearbuilt: undefined, imprvmainarea: undefined });
  assert.equal(seedFiles(r, PAGE_REQ).structured, false);
  const st = {};
  const g = buildGroup(cap(r), null, '9014', st);
  const e = byName(g);
  assert.equal(e.property.property_type, 'LandParcel');
  assert.equal(st.address_option_a_land_no_house_number, 1);
  assert.equal(st.address_repair_reason_NO_HOUSE_NUMBER, undefined);
  assert.equal(g.relationships.find((x) => x.type === 'property_has_address').to, 'address_1');
  assert.equal(e.address_1.street_number, null); assert.equal(e.address_1.street_name, 'EXAMPLE');
  assert.equal(e.address_1.street_suffix_type, 'Rd'); assert.equal(e.address_1.postal_code, '75000');
  // no street name at all: nothing to write, the reason is kept
  const st2 = {};
  const g2 = buildGroup(cap(row({ propid: '9015', propcategorycode: 'D1', currvalimprv: '0', situsbldgnum: undefined, situsstreetsuffix: undefined, situsstreetname: undefined, situsconcat: undefined })), null, '9015', st2);
  assert.equal(relTypes(g2).property_has_address, undefined);
  assert.equal(st2.address_repair_reason_NO_ADDRESS_TEXT, 1);
});

test('unmapped suffix: the shared rules split the line; a split that disagrees with the roll parts is refused', () => {
  const r = row({ propid: '9005', situsstreetsuffix: 'PLACE', situsconcat: '100 EXAMPLE PLACE , PLANO, TX 75000' });
  assert.equal(seedFiles(r, PAGE_REQ).structured, false);
  const st = {};
  const g = buildGroup(cap(r), null, '9005', st);
  assert.equal(st.address_repaired, 1);
  const a = byName(g).address_1;
  assert.equal(a.street_name, 'EXAMPLE'); assert.equal(a.street_number, '100'); assert.equal(a.county_name, 'Collin');
  // lettered avenue: roll says street name "E", suffix AVE; a split that reads E as a direction is not written
  const r2 = row({ propid: '9006', situsstreetname: 'E', situsstreetsuffix: 'AVE', situsconcat: '100 E AVE , PLANO, TX 75000' });
  const st2 = {};
  const g2 = buildGroup(cap(r2), null, '9006', st2);
  assert.equal(relTypes(g2).property_has_address, undefined);
  assert.equal(st2.address_repair_disagrees_with_roll_parts, 1);
});

test("apostrophe in the street name: the roll's KAREN'S agrees with the shared split's KARENS (address written)", () => {
  const r = row({ propid: '9010', situsstreetname: "KAREN'S", situsstreetsuffix: 'CT', situsconcat: "100 KAREN'S CT , PLANO, TX 75000" });
  const st = {};
  const g = buildGroup(cap(r), null, '9010', st);
  assert.equal(st.address_repair_disagrees_with_roll_parts, undefined);
  assert.equal(relTypes(g).property_has_address, 1);
  assert.equal(byName(g).address_1.street_name, 'KARENS');
});

test('commercial with company owner, book/page deed and two parcel polygons (hole dropped)', () => {
  const r = row({ propid: '9007', propsubtype: 'Commercial', propcategorycode: 'F1', ownername: 'EXAMPLE HOLDINGS LLC', deedbook: '1234', deedpage: '567', deedtypecd: 'SWD', exemptcodes: undefined, imprvunits: '12' });
  const hole = [...square(-96.7005, 33.0005, 0.0002)].reverse();
  const st = {};
  const g = buildGroup(cap(r), gisCap('9007', [[square(-96.7, 33.0), hole], [square(-96.69, 33.0)]]), '9007', st);
  const e = byName(g);
  assert.equal(e.property.property_type, 'Building');
  assert.equal(e.property.property_usage_type, 'Commercial');
  assert.equal(e.property.number_of_units, 12);
  assert.equal(e.company_1.name, 'EXAMPLE HOLDINGS LLC');
  assert.equal(e.deed_1.book, '1234'); assert.equal(e.deed_1.page, '567'); assert.equal(e.deed_1.deed_type, 'Special Warranty Deed');
  assert.equal(relTypes(g).parcel_has_geometry, 2);
  assert.equal(st.geometry_hole_not_written, 1);
  assert.equal(relTypes(g).tax_jurisdiction_has_tax_exemption, undefined);
});

test('mobile home, joint owners, no prior year, no deed', () => {
  const r = row({ propid: '9008', proptype: 'Mobile Home', propcategorycode: 'M1', ownername: 'DOE JOHN & JANE', prevvalyear: undefined, deedeffdate: undefined, deednum: undefined, deedtypecd: undefined });
  const st = {};
  const g = buildGroup(cap(r), null, '9008', st);
  const e = byName(g);
  assert.equal(e.property.property_type, 'MobileHome');
  assert.equal(e.tax_2, undefined);
  assert.equal(e.sales_history_1, undefined);
  assert.equal(st.owner_no_deed, 1);
  // no deed: both owners (one surname) are linked to the property itself
  assert.deepEqual([e.person_1.first_name, e.person_1.last_name, e.person_2.first_name, e.person_2.last_name], ['John', 'Doe', 'Jane', 'Doe']);
  assert.equal(relTypes(g).person_has_property, 2);
  assert.equal(relTypes(g).sales_history_has_person, undefined);
});

test('owners: joint names are read only when their order is certain', () => {
  const names = (o) => (o.list || []).map((p) => [p.first, p.middle, p.last, p.suffix].filter(Boolean).join(' '));
  assert.deepEqual(names(owner(row({ ownername: 'DOE JOHN & JANE' }))), ['John Doe', 'Jane Doe']);
  assert.deepEqual(names(owner(row({ ownername: 'DOE JOHN A & JANE B' }))), ['John A Doe', 'Jane B Doe']);
  assert.deepEqual(names(owner(row({ ownername: 'ROE SAM C JR & ALEX' }))), ['Sam C Roe Jr.', 'Alex Roe']);
  assert.deepEqual(names(owner(row({ ownername: 'DOE JOHN & JANE K DOE' }))), ['John Doe', 'Jane K Doe']);
  // second owner on ownernameaddtl: natural order when it ends with the first owner's surname, else roll order
  assert.deepEqual(names(owner(row({ ownername: 'DOE JOHN &', ownernameaddtl: 'JANE Q DOE' }))), ['John Doe', 'Jane Q Doe']);
  assert.deepEqual(names(owner(row({ ownername: 'DOE JOHN &', ownernameaddtl: 'DOE JANE' }))), ['John Doe', 'Jane Doe']);
  // not certain: two full words after "&", an addtl name without the surname, life estates, three owners, c/o
  assert.equal(owner(row({ ownername: 'DOE JOHN & JANE ROE' })).kind, 'unmapped');
  assert.equal(owner(row({ ownername: 'DOE JOHN &', ownernameaddtl: 'ROE JANE' })).kind, 'unmapped');
  assert.equal(owner(row({ ownername: 'DOE JOHN & JANE - LE' })).kind, 'unmapped');
  assert.equal(owner(row({ ownername: 'DOE JOHN & JANE & SAM' })).kind, 'unmapped');
  assert.equal(owner(row({ ownername: 'DOE JOHN', ownernameaddtl: 'C/O SAMPLE MGMT' })).kind, 'unmapped');
  assert.equal(owner(row({ ownername: 'DOE JOHN ETAL' })).kind, 'unmapped');
  assert.equal(owner(row({ ownername: 'DOE JOHN' })).kind, 'person');
});

test('layouts: living area of a residential improvement and the pool flag', () => {
  const g = buildGroup(cap(row({ imprvmainarea: '1800', imprvyearbuilt: '1999', imprvpoolflag: true, currvalimprv: '100' })), null, '9001', {});
  const e = byName(g);
  assert.deepEqual([e.layout_1.space_type, e.layout_1.size_square_feet, e.layout_1.livable_area_sq_ft, e.layout_1.built_year, e.layout_1.is_finished], ['Living Area', 1800, 1800, 1999, true]);
  assert.deepEqual([e.layout_2.space_type, e.layout_2.is_exterior, e.layout_2.space_type_index], ['Pool Area', true, '2']);
  assert.equal(relTypes(g).property_has_layout, 2);
  const v = byName(buildGroup(cap(row({ propcategorycode: 'C1', currvalimprv: '0', imprvmainarea: '0', imprvpoolflag: false })), null, '9001', {}));
  assert.equal(v.layout_1, undefined);
});

test('personal and mineral accounts are not parcels; classify table', () => {
  assert.equal(isParcel(row({ proptype: 'Personal' })), false);
  assert.equal(isParcel(row({ proptype: 'Mineral' })), false);
  assert.throws(() => buildGroup(cap(row({ proptype: 'Personal' })), null, '9001'), /not a real-property parcel/);
  assert.equal(classify(row({ propcategorycode: 'B' })).property_type, 'MultipleFamily');
  assert.equal(classify(row({ propcategorycode: 'D1' })).property_usage_type, 'Agricultural');
  assert.equal(classify(row({ propcategorycode: 'J4' })).property_usage_type, 'Utility');
});

test('lexicon #225: no entity carries the request fields; one entity per distinct request, every entity linked', () => {
  const g = buildGroup(cap(row()), gisCap('9001', [[square(-96.7, 33.0)]]), '9001', {}, { names: ['parcel'], request: PAGE_REQ });
  for (const e of g.entities) assert.ok(!('request_identifier' in e.obj) && !('source_http_request' in e.obj), e.name);
  const reqs = g.entities.filter((e) => e.name.startsWith('source_http_request_'));
  assert.equal(new Set(reqs.map((e) => JSON.stringify(e.obj))).size, reqs.length);
  const by = byName(g);
  const reqOf = (n) => by[g.relationships.find((r) => r.from === n && r.type.endsWith('_has_source_http_request')).to];
  const others = g.entities.filter((e) => !e.name.startsWith('source_http_request_')).map((e) => e.name);
  for (const n of ['parcel', ...others]) assert.equal(g.relationships.filter((r) => r.from === n && r.type.endsWith('_has_source_http_request')).length, 1, n);
  assert.deepEqual(reqOf('parcel'), PAGE_REQ); assert.deepEqual(reqOf('property'), PAGE_REQ); assert.deepEqual(reqOf('geometry_1'), GIS_REQ);
  const j = others.find((n) => n.startsWith('tax_jurisdiction_'));
  assert.equal(g.relationships.find((r) => r.from === j && r.type.endsWith('_has_source_http_request')).type, 'tax_jurisdiction_has_source_http_request');
  assert.equal(reqOf(j).multiValueQueryString.year[0], '2026');
  const x = others.find((n) => n.startsWith('tax_exemption_'));
  if (x) assert.equal(g.relationships.find((r) => r.from === x && r.type.endsWith('_has_source_http_request')).type, 'tax_exemption_has_source_http_request');
  for (const n of ['address_1', 'mailing_address_1']) assert.equal(g.relationships.find((r) => r.from === n && r.type.endsWith('_has_source_http_request')).type, 'normalized_address_has_source_http_request');
  assert.equal(g.relationships.find((r) => r.from === 'location' && r.type.endsWith('_has_source_http_request')).type, 'location_has_source_http_request');
  assert.deepEqual(reqOf('address_1'), PAGE_REQ); assert.deepEqual(reqOf('location'), PAGE_REQ);
});

test('handler writes entities and relationships through ctx', async () => {
  const r = row();
  const written = []; const rels = [];
  const caps = { cama: JSON.stringify(cap(r)), 'gis-parcels': JSON.stringify(gisCap('9001', [[square(-96.7, 33.0)]])) };
  await handler({
    input: { parcel: { parcel_identifier: '9001' }, address: {}, source_http_request: PAGE_REQ, captures: { captures: [{ name: 'cama' }, { name: 'gis-parcels' }] } },
    readCapture: async (n) => caps[n], writeJson: async (n, o) => written.push(n), writeRelationship: async (x) => rels.push(x),
  });
  assert.ok(written.includes('property') && written.includes('geometry_1') && written.includes('source_http_request_1'));
  assert.ok(rels.some((x) => x.type === 'parcel_has_source_http_request' && x.from === 'parcel'));
  assert.ok(rels.some((x) => x.type === 'normalized_address_has_source_http_request' && x.from === 'address_1'));
  assert.ok(rels.some((x) => x.type === 'property_has_location' && x.to === 'location'));
  // the Seed's address is no class of the County group since lexicon #238
  assert.equal(rels.some((x) => x.from === 'address' || x.to === 'address'), false);
  for (const x of rels) assert.match(x.name, /^[a-z0-9_]+$/);
  for (const n of written) assert.match(n, /^[a-z0-9_]+$/);
});

// ---- split ----
function writeCapture(root, source, pages, id = 'cap1') {
  const dir = path.join(root, source, id); mkdirSync(path.join(dir, 'pages'), { recursive: true });
  const files = []; const lines = [];
  pages.forEach((body, i) => {
    const name = `pages/${String(i + 1).padStart(5, '0')}.json.gz`;
    const raw = Buffer.from(JSON.stringify(body));
    const gz = gzipSync(raw);
    writeFileSync(path.join(dir, name), gz);
    files.push({ name, sha256: createHash('sha256').update(gz).digest('hex') });
    lines.push(JSON.stringify({ page: i + 1, request: source === 'cama' ? PAGE_REQ : GIS_REQ, sha256: createHash('sha256').update(raw).digest('hex'), fetched_at: '2026-01-01T00:00:00Z' }));
  });
  const rj = `${lines.join('\n')}\n`;
  writeFileSync(path.join(dir, 'receipts.jsonl'), rj);
  files.push({ name: 'receipts.jsonl', sha256: createHash('sha256').update(rj).digest('hex') });
  writeFileSync(path.join(dir, 'receipt.json'), JSON.stringify({ state: 'tx', county: 'collin', source, kind: 'bulk', captureId: id, capturedAt: 'x', archivedAt: 'y', files }));
  return dir;
}
function unzipEntry(buf, want) {
  let o = 0;
  while (buf.readUInt32LE(o) === 0x04034b50) {
    const csize = buf.readUInt32LE(o + 18), nlen = buf.readUInt16LE(o + 26), xlen = buf.readUInt16LE(o + 28), method = buf.readUInt16LE(o + 8);
    const name = buf.slice(o + 30, o + 30 + nlen).toString(); const data = buf.slice(o + 30 + nlen + xlen, o + 30 + nlen + xlen + csize);
    if (name === want) return (method === 8 ? inflateRawSync(data) : data).toString();
    o += 30 + nlen + xlen + csize;
  }
  return null;
}

test('split: one zip per real parcel with Seed, provenance and verbatim rows; personal accounts skipped', async () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'collin-test-'));
  const rows = [row(), row({ propid: '9010', proptype: 'Personal', propcategorycode: 'L1' }), row({ propid: '9011', situsunit: '4' })];
  const camaDir = writeCapture(root, 'cama', [rows]);
  const gisDir = writeCapture(root, 'gis-parcels', [{ features: [{ attributes: { OBJECTID: 1, propID: 9001 }, geometry: { rings: [square(-96.7, 33.0)] } }, { attributes: { OBJECTID: 2, propID: null }, geometry: { rings: [] } }] }]);
  const out = path.join(root, 'out');
  const res = await split({ sources: { cama: camaDir, 'gis-parcels': gisDir }, out, parcels: null, limit: null, buckets: 4, tmp: root });
  assert.equal(res.stats.parcels_written, 2);
  assert.equal(res.stats.roll_not_a_parcel.Personal, 1);
  assert.deepEqual(readdirSync(out).sort(), ['9001.zip', '9011.zip']);
  const z = readFileSync(path.join(out, '9001.zip'));
  assert.deepEqual(JSON.parse(unzipEntry(z, 'parcel.json')), seedFiles(rows[0], PAGE_REQ).parcel);
  assert.deepEqual(JSON.parse(unzipEntry(z, 'address.json')), seedFiles(rows[0], PAGE_REQ).address);
  assert.deepEqual(JSON.parse(unzipEntry(z, 'source_http_request.json')), PAGE_REQ);
  const c = JSON.parse(unzipEntry(z, 'captures/cama.json'));
  assert.deepEqual(c.records, [rows[0]]);
  assert.equal(c.source.prepare_key, 'prepare/tx/collin/cama/bulk/cap1/');
  const g = JSON.parse(unzipEntry(z, 'captures/gis-parcels.json'));
  assert.equal(g.records.length, 1);
  assert.deepEqual(JSON.parse(unzipEntry(z, 'captures.json')).captures.map((x) => x.name), ['cama', 'gis-parcels']);
  // a tampered page is refused
  writeFileSync(path.join(camaDir, 'pages/00001.json.gz'), gzipSync(Buffer.from('[]')));
  await assert.rejects(split({ sources: { cama: camaDir }, out, buckets: 2, tmp: root }), /sha256/);
});

test('a repeated exemption code (roll exemptcodes "HS,HS") writes each exemption once, as "HS" does', () => {
  const once = buildGroup(cap(row({ exemptcodes: 'HS' })), null, '9001');
  const twice = buildGroup(cap(row({ exemptcodes: 'HS,HS' })), null, '9001');
  const names = twice.entities.map((e) => e.name);
  assert.equal(new Set(names).size, names.length);
  assert.deepEqual(twice.entities, once.entities);
  assert.deepEqual(twice.relationships, once.relationships);
  assert.ok(names.includes('tax_exemption_gcn_hs'));
});

// ---------------------------------------------------------------- mapped work (elephant-cli map, package --record-work)
// A map that records its calls and returns the value at the keys, as elephant-cli's does for a JSON capture.
function recorder(caps) {
  const calls = [];
  const map = (capture, keys, target) => { calls.push({ capture, keys, ...target }); return keys.reduce((n, k) => (n == null ? undefined : n[k]), caps[capture]); };
  return { calls, map };
}
const at = (calls, entity, field) => calls.filter((c) => c.entity === entity && c.field === field).map((c) => `${c.capture}:${c.keys.join('.')}`);

test('mapped work: map changes nothing written; every filled field read from the roll or GIS is recorded at its source', () => {
  const r = row({ propid: '9010', propsubtype: 'Commercial', propcategorycode: 'F1', ownername: 'EXAMPLE HOLDINGS LLC', imprvunits: '4' });
  const caps = { cama: cap(r), 'gis-parcels': gisCap('9010', [[square(-96.7, 33.0)]]) };
  const plain = buildGroup(caps.cama, caps['gis-parcels'], '9010', {}, null);
  const { calls, map } = recorder(caps);
  const mapped = buildGroup(caps.cama, caps['gis-parcels'], '9010', {}, null, map);
  assert.deepEqual(mapped.entities, plain.entities);
  assert.deepEqual(mapped.relationships, plain.relationships);
  // every recorded source holds a value, on an entity that is written, for a field it is written with
  const written = byName(mapped);
  for (const c of calls) {
    assert.ok(written[c.entity] && written[c.entity][c.field] != null, `${c.entity}.${c.field}`);
    const v = c.keys.reduce((n, k) => n[k], caps[c.capture]);
    assert.ok(v !== undefined && v !== null && v !== '', `${c.capture} ${c.keys.join('.')}`);
  }
  assert.deepEqual(at(calls, 'property', 'livable_floor_area'), ['cama:records.0.imprvmainarea']);
  assert.deepEqual(at(calls, 'property', 'property_type'), ['cama:records.0.proptype', 'cama:records.0.propcategorycode', 'cama:records.0.currvalimprv']);
  assert.deepEqual(at(calls, 'tax_1', 'period_start_date'), ['cama:records.0.currvalyear']);
  assert.deepEqual(at(calls, 'tax_2', 'property_land_amount'), ['cama:records.0.prevvalland']);
  assert.deepEqual(at(calls, 'tax_jurisdiction_gcn', 'jurisdiction_name'), ['cama:records.0.entitycodes']);
  assert.deepEqual(at(calls, 'company_1', 'name'), ['cama:records.0.ownername']);
  assert.deepEqual(at(calls, 'mailing_address_1', 'postal_code'), ['cama:records.0.owneraddrzip']);
  assert.deepEqual(at(calls, 'mailing_address_1', 'street_name'), ['cama:records.0.owneraddrline1']);
  assert.deepEqual(at(calls, 'address_1', 'street_number'), ['cama:records.0.situsbldgnum']);
  assert.deepEqual(at(calls, 'location', 'block'), ['cama:records.0.legalabssubblock']);
  assert.deepEqual(at(calls, 'geometry_1', 'polygon'), ['gis-parcels:records.0.feature.geometry.rings.0']);
  assert.equal(calls.find((c) => c.entity === 'tax_jurisdiction_gcn').class, 'tax_jurisdiction');
  assert.equal(calls.find((c) => c.entity === 'mailing_address_1').class, 'normalized_address');
  assert.equal(calls.find((c) => c.entity === 'location').class, 'location');
  // the Seed's entities and fixed values are not mapped
  assert.equal(calls.some((c) => ['parcel', 'address'].includes(c.entity)), false);
  assert.equal(calls.some((c) => c.field === 'county_name' || c.field === 'country_code'), false);
});

test('mapped work: polygons over MAP_POLYGON_POINTS points are written but not recorded', () => {
  // a clockwise outer ring of MAP_POLYGON_POINTS + 1 points
  const ring = [...Array(MAP_POLYGON_POINTS).keys()].map((i) => [-96.7 + i * 1e-6, 33.0 + 1e-3]).concat([[-96.7, 33.0]]);
  ring.push(ring[0]);
  const caps = { cama: cap(row({ propid: '9011' })), 'gis-parcels': gisCap('9011', [[ring]]) };
  const st = {};
  const { calls, map } = recorder(caps);
  const g = buildGroup(caps.cama, caps['gis-parcels'], '9011', st, null, map);
  assert.ok(byName(g).geometry_1);
  assert.equal(calls.some((c) => c.entity.startsWith('geometry')), false);
  assert.equal(st.work_polygon_points_over_limit_not_recorded, 1);
});

test('mapped work: handler passes ctx.map', async () => {
  const r = row({ propid: '9012' });
  const caps = { cama: cap(r) };
  const { calls, map } = recorder(caps);
  await handler({ input: { parcel: { parcel_identifier: '9012' }, address: {}, source_http_request: PAGE_REQ, captures: { captures: [{ name: 'cama' }] } },
    readCapture: async (n) => JSON.stringify(caps[n]), writeJson: async () => {}, writeRelationship: async () => {}, map });
  assert.ok(calls.length > 20);
});

test('mapped work: a repaired one-line situs (address_1) is recorded from situsconcat and the roll columns it used', () => {
  // unmapped suffix: the Seed is the one-line situs, split into address_1 (see the "unmapped suffix" test above)
  const r = row({ propid: '9013', situsstreetsuffix: 'XYZ', situsconcat: '100 EXAMPLE DR , PLANO, TX 75000' });
  const caps = { cama: cap(r) };
  const { calls, map } = recorder(caps);
  const g = buildGroup(caps.cama, null, '9013', {}, null, map);
  const e = byName(g);
  if (!e.address_1) return assert.fail('no address_1');
  assert.deepEqual(at(calls, 'address_1', 'street_name'), ['cama:records.0.situsconcat']);
  assert.equal(at(calls, 'address_1', 'block').length, 0); // block moved to location (lexicon #238)
  for (const c of calls.filter((x) => x.entity === 'address_1')) assert.ok(e.address_1[c.field] != null, c.field);
});

test('history: earlier rolls add tax years and earlier deeds with their owners; legacy export adds stories, bedrooms, bathrooms', () => {
  const HREQ = { method: 'GET', url: 'https://data.texas.gov/resource/vffy-snc6.json' };
  const h = (yr, over) => ({ year: String(yr), capture: 0, page: 1, request: HREQ, row: row({ propyear: String(yr), currvalyear: String(yr), prevvalyear: String(yr - 1), currvalmarket: String(yr * 100), prevvalmarket: String((yr - 1) * 100), ...over }) });
  const history = { parcel_identifier: '9001', records: [
    h(2025, {}), // same deed as the current roll: no extra sale
    h(2024, { ownername: 'ROE SAM & ALEX', deednum: '20150101000000002', deedeffdate: '2015-01-01T00:00:00.000', deedtypecd: 'SWD' }),
    h(2023, { ownername: 'ROE SAM & ALEX', deednum: '20150101000000002', deedeffdate: '2015-01-01T00:00:00.000', deedtypecd: 'SWD' }),
  ] };
  const legacy = { parcel_identifier: '9001', records: [{ prop_id: 9001, beds: '3', baths: '2.5', stories: 2 }] };
  const st = {};
  const g = buildGroup(cap(row()), null, '9001', st, null, null, { history, legacy });
  const e = byName(g);
  const years = Object.entries(e).filter(([k]) => /^tax_\d+$/.test(k)).map(([, v]) => v.tax_year).sort();
  assert.deepEqual(years, [2022, 2023, 2024, 2025, 2026]);
  // 2025 comes from the current roll's previous-year values, 2024 from the 2024 roll's own values
  assert.equal(Object.values(e).find((v) => v.tax_year === 2024).property_market_value_amount, 202400);
  assert.equal(relTypes(g).property_has_sales_history, 2);
  assert.deepEqual([e.sales_history_2.ownership_transfer_date, e.deed_2.instrument_number, e.deed_2.deed_type], ['2015-01-01', '20150101000000002', 'Special Warranty Deed']);
  assert.deepEqual([e.person_2.first_name, e.person_2.last_name, e.person_3.first_name], ['Sam', 'Roe', 'Alex']);
  assert.equal(relTypes(g).sales_history_has_person, 3);
  assert.equal(e.structure.number_of_stories, 2);
  const spaces = Object.entries(e).filter(([k]) => /^layout_\d+$/.test(k)).map(([, v]) => v.space_type);
  assert.deepEqual(spaces, ['Living Area', 'Bedroom', 'Bedroom', 'Bedroom', 'Full Bathroom', 'Full Bathroom', 'Half Bathroom / Powder Room']);
  // not a whole number of rooms: not read
  const g2 = byName(buildGroup(cap(row()), null, '9001', {}, null, null, { legacy: { records: [{ prop_id: 9001, beds: '2.5', baths: '4.5.5', stories: 0 }] } }));
  assert.equal(Object.keys(g2).filter((k) => /^layout_/.test(k)).length, 1);
  assert.equal(g2.structure, undefined);
  assert.throws(() => buildGroup(cap(row()), null, '9001', {}, null, null, { legacy: { records: [{ prop_id: 1 }] } }), /legacy-export row for 1/);
});

test('split: earlier yearly rolls and the legacy-export extract go into their own captures, verbatim', async () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'collin-test-'));
  const camaDir = writeCapture(root, 'cama', [[row(), row({ propid: '9011' })]]);
  writeCapture(root, 'cama-history', [[row({ propyear: '2024', propid: '9001' }), row({ propyear: '2024', propid: '7777' })]], 'y2024');
  writeCapture(root, 'cama-history', [[row({ propyear: '2025', propid: '9001' })]], 'y2025');
  const ldir = path.join(root, 'legacy', 'x'); mkdirSync(ldir, { recursive: true });
  const lgz = gzipSync(Buffer.from([{ prop_id: 9001, beds: '3' }, { prop_id: 5, beds: '1' }].map((r) => JSON.stringify(r)).join('\n') + '\n'));
  writeFileSync(path.join(ldir, 'ad_public.ndjson.gz'), lgz);
  writeFileSync(path.join(ldir, 'receipt.json'), JSON.stringify({ state: 'tx', county: 'collin', source: 'legacy-export-extract', kind: 'bulk', captureId: 'x', files: [{ name: 'ad_public.ndjson.gz', sha256: createHash('sha256').update(lgz).digest('hex') }], derivedFrom: { member: 'AD_Public.mdb' } }));
  const out = path.join(root, 'out');
  const res = await split({ sources: { cama: camaDir, 'cama-history': path.join(root, 'cama-history'), 'legacy-export': path.join(root, 'legacy') }, out, buckets: 2, tmp: root });
  assert.deepEqual(res.stats.history_years, ['2024', '2025']);
  assert.equal(res.stats.history_rows_kept, 2);
  const z = readFileSync(path.join(out, '9001.zip'));
  const h = JSON.parse(unzipEntry(z, 'captures/cama-history.json'));
  assert.deepEqual(h.records.map((r) => r.year), ['2024', '2025']);
  assert.equal(h.records[0].row.propyear, '2024');
  assert.deepEqual(JSON.parse(unzipEntry(z, 'captures/legacy-export.json')).records, [{ prop_id: 9001, beds: '3' }]);
  assert.deepEqual(JSON.parse(unzipEntry(z, 'captures.json')).captures.map((x) => x.name), ['cama', 'cama-history', 'legacy-export']);
  assert.deepEqual(JSON.parse(unzipEntry(readFileSync(path.join(out, '9011.zip')), 'captures/cama-history.json')).records, []);
});
