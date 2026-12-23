// node --test harris/bulk/test/*.test.mjs
// Synthetic, sanitized fixtures only: no real owner names or mailing addresses.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { gzipSync } from 'node:zlib';
import { buildGroup, handler, seedFiles, jurisdictionType, day, notAPermit, classify, startsWithHouseNumber, unitMarkedText } from '../handler.js';
import { withBlock } from '../sync-address.mjs';
import { split } from '../split.mjs';

const URL_ = 'https://download.hcad.org/data/CAMA/2026/Real_acct_owner.zip';
const REQ = { method: 'GET', url: URL_ };
const HEAD = 'acct yr mailto mail_addr_1 mail_addr_2 mail_city mail_state mail_zip mail_country undeliverable str_pfx str_num str_num_sfx str str_sfx str_sfx_dir str_unit site_addr_1 site_addr_2 site_addr_3 state_class school_dist map_facet key_map Neighborhood_Code Neighborhood_Grp Market_Area_1 Market_Area_1_Dscr Market_Area_2 Market_Area_2_Dscr econ_area econ_bld_class center_code yr_impr yr_annexed splt_dt dsc_cd nxt_bld bld_ar land_ar acreage Cap_acct shared_cad land_val bld_val x_features_val ag_val assessed_val tot_appr_val tot_mkt_val prior_land_val prior_bld_val prior_x_features_val prior_ag_val prior_tot_appr_val prior_tot_mkt_val new_construction_val tot_rcn_val value_status noticed notice_dt protested certified_date rev_dt rev_by new_own_dt lgl_1 lgl_2 lgl_3 lgl_4 jurs'.split(' ');
const PERMIT_HEAD = 'acct id agency_id status dscr dor_cd permit_type permit_tp_descr property_tp issue_date yr site_num site_pfx site_str site_tp site_sfx site_apt'.split(' ');
const JUR = [
  { Code: '001', Description: 'HOUSTON ISD' }, { Code: '040', Description: 'HARRIS COUNTY' }, { Code: '041', Description: 'HARRIS CO FLOOD CNTRL' },
  { Code: '043', Description: 'HARRIS CO HOSP DIST' }, { Code: '048', Description: 'HOUSTON CITY COLLEGE' }, { Code: '061', Description: 'CITY OF HOUSTON' },
];

// A real_acct row as the file has it (padded text); the fields the handler reads are set, the rest blank.
function acct(over = {}) {
  const o = Object.fromEntries(HEAD.map((h) => [h, ' ']));
  Object.assign(o, {
    acct: '0999990000001            ', yr: '2026', mailto: 'SAMPLE OWNER', str_num: '100', str: 'SAMPLE', str_sfx: 'ST', str_unit: ' ',
    site_addr_1: '100 SAMPLE ST', site_addr_2: 'HOUSTON', site_addr_3: '77002', state_class: 'A1', yr_impr: '1990', bld_ar: '1800',
    land_ar: '6000', acreage: '0.1377', land_val: '50000', bld_val: '150000', ag_val: '0', assessed_val: '190000', tot_mkt_val: '200000',
    tot_rcn_val: '210000', prior_land_val: '48000', prior_bld_val: '140000', prior_ag_val: '0', prior_tot_mkt_val: '188000',
    lgl_1: 'LT 1 BLK 2', lgl_2: 'SAMPLE ADDITION', lgl_3: ' ', lgl_4: ' ', jurs: '001 040 041 043 048 061',
  }, over);
  return o;
}
function permit(over = {}) {
  const o = Object.fromEntries(PERMIT_HEAD.map((h) => [h, ' ']));
  return Object.assign(o, { acct: '0999990000001', id: '1234567', agency_id: '061 ', status: 'C', permit_type: '11', issue_date: '03/15/2024', yr: '2025' }, over);
}
const cap = (row, { permits = [] } = {}) => ({
  parcel_identifier: row.acct.trim(),
  source: { request: REQ },
  records: { real_acct: [row], permits, parcel_tieback: [], jurisdictions: JUR },
});
const byName = (g) => Object.fromEntries(g.entities.map((e) => [e.name, e.obj]));
const types = (g) => g.relationships.map((r) => r.type);

test('Seed: the published conversion\'s parcel and address', () => {
  const s = seedFiles(acct(), REQ);
  // lexicon #225: no request_identifier or source_http_request on the Seed; its request is source_http_request.json
  assert.deepEqual(s.parcel, { parcel_identifier: '0999990000001' });
  assert.deepEqual(s.request, REQ);
  assert.deepEqual(s.address, { unnormalized_address: '100 SAMPLE ST, HOUSTON, TX 77002', city_name: 'HOUSTON', postal_code: '77002', state_code: 'TX', country_code: 'US' });
  // no situs number: the record stays, with no address text
  assert.equal(seedFiles(acct({ str_num: '0', site_addr_1: '0 SAMPLE ST' }), REQ).address.unnormalized_address, null);
  assert.equal(seedFiles(acct({ str_num: ' ', site_addr_1: ' ', site_addr_2: ' ', site_addr_3: ' ' }), REQ).address.unnormalized_address, null);
});

test('residential: property, lot, both tax years, jurisdictions, structured address', () => {
  const g = buildGroup(cap(acct()), '0999990000001');
  const e = byName(g);
  assert.equal(e.property.property_type, 'SingleFamily');
  assert.equal(e.property.build_status, 'Improved');
  assert.equal(e.property.livable_floor_area, '1800');
  assert.equal(e.property.property_structure_built_year, 1990);
  assert.equal(e.property.property_legal_description_text, 'LT 1 BLK 2 SAMPLE ADDITION');
  assert.deepEqual([e.lot.lot_area_sqft, e.lot.lot_size_acre, e.lot.lot_type], [6000, 0.1377, 'LessThanOrEqualToOneQuarterAcre']);
  assert.deepEqual([e.tax_1.tax_year, e.tax_1.property_market_value_amount, e.tax_1.property_assessed_value_amount, e.tax_1.building_replacement_cost_amount], [2026, 200000, 190000, 210000]);
  assert.deepEqual([e.tax_2.tax_year, e.tax_2.property_land_amount, e.tax_2.property_building_amount, e.tax_2.property_market_value_amount], [2025, 48000, 140000, 188000]);
  assert.equal(e.tax_2.property_assessed_value_amount, undefined); // the roll has no prior assessed value: not invented
  const jurs = g.entities.filter((x) => x.name.startsWith('tax_jurisdiction_')).map((x) => [x.obj.jurisdiction_name, x.obj.jurisdiction_type]);
  assert.deepEqual(jurs, [['HOUSTON ISD', 'Independent School District'], ['HARRIS COUNTY', 'County'], ['HARRIS CO FLOOD CNTRL', null],
    ['HARRIS CO HOSP DIST', 'Hospital District'], ['HOUSTON CITY COLLEGE', 'Community College District'], ['CITY OF HOUSTON', 'Municipal']]);
  assert.ok(g.relationships.filter((r) => r.type === 'tax_has_tax_jurisdiction').every((r) => r.from === 'tax_1'));
  assert.equal(e.address_1.street_number, '100');
  assert.equal(e.address_1.street_name, 'SAMPLE');
  assert.equal(e.address_1.postal_code, '77002');
  assert.deepEqual(g.relationships.find((r) => r.type === 'property_has_address'), { type: 'property_has_address', name: 'relationship_property_has_address_1', from: 'property', to: 'address_1' });
  assert.deepEqual(g.relationships.find((r) => r.type === 'property_has_parcel'), { type: 'property_has_parcel', name: 'relationship_property_has_parcel_1', from: 'property', to: 'parcel' });
});

test('lexicon #238: address_1 is a normalized_address; township/range/section/block are on the location', () => {
  const g = buildGroup(cap(acct()), '0999990000001', {}, { names: ['parcel'], request: REQ });
  const e = byName(g);
  for (const k of ['township', 'range', 'section', 'block', 'unnormalized_address']) assert.ok(!(k in e.address_1), k);
  assert.deepEqual(Object.keys(e.address_1).sort(), ['city_name', 'country_code', 'plus_four_postal_code', 'postal_code', 'route_number',
    'state_code', 'street_name', 'street_number', 'street_post_directional_text', 'street_pre_directional_text', 'street_suffix_type', 'unit_identifier']);
  assert.deepEqual(e.location, { township: null, range: null, section: null, block: null });
  assert.deepEqual(g.relationships.find((r) => r.type === 'property_has_location'), { type: 'property_has_location', name: 'relationship_property_has_location_1', from: 'property', to: 'location' });
  const src = (from) => g.relationships.find((r) => r.from === from && r.to === 'source_http_request_1').type;
  assert.equal(src('address_1'), 'normalized_address_has_source_http_request');
  assert.equal(src('location'), 'location_has_source_http_request');
  assert.ok(!g.relationships.some((r) => r.type.startsWith('address_')));
  // every account gets a location, with or without a repairable address
  const vacant = buildGroup(cap(acct({ str_num: '0', site_addr_1: '0 SAMPLE ST' })), '0999990000001');
  assert.ok(types(vacant).includes('property_has_location') && !types(vacant).includes('property_has_address'));
});

test('condo unit: unit kept from the situs text; a condo without a unit keeps its address, estate held (as Clark #997)', () => {
  const unit = acct({ acct: '0999990000002', state_class: 'Z4', str_unit: '305', site_addr_1: '100 SAMPLE ST 305' });
  const g = buildGroup(cap(unit), '0999990000002');
  const e = byName(g);
  assert.equal(e.property.property_type, 'Condominium');
  assert.equal(e.property.ownership_estate_type, 'Condominium');
  assert.equal(e.address_1.unit_identifier, '305');
  assert.equal(seedFiles(unit, REQ).address.unit_identifier, '305');
  const stats = {};
  const g2 = buildGroup(cap(acct({ acct: '0999990000003', state_class: 'Z4' })), '0999990000003', stats);
  const e2 = byName(g2);
  assert.ok(types(g2).includes('property_has_address'));
  assert.equal(e2.address_1.unit_identifier, null);
  assert.equal(e2.property.property_type, 'Condominium'); assert.equal(e2.property.property_usage_type, 'Residential');
  assert.equal(e2.property.ownership_estate_type, undefined);
  assert.equal(e2.property.structure_form, undefined, 'ApartmentUnit came from the Z4 class alone');
  assert.equal(stats.condo_estate_held_no_unit, 1);
  assert.equal(stats.address_repair_reason_UNIT_REQUIRED_NOT_FOUND, undefined);
  // a Z3 condo townhouse keeps its TownhouseRowhouse form; only the estate is held
  const z3 = byName(buildGroup(cap(acct({ acct: '0999990000005', state_class: 'Z3' })), '0999990000005'));
  assert.equal(z3.property.structure_form, 'TownhouseRowhouse'); assert.equal(z3.property.ownership_estate_type, undefined);
  // str_unit given but not in the situs text: not held (the unit is in the source), so no address as before
  const s3 = {};
  const g3 = buildGroup(cap(acct({ acct: '0999990000006', state_class: 'Z4', str_unit: '12' })), '0999990000006', s3);
  assert.equal(byName(g3).property.ownership_estate_type, 'Condominium'); assert.equal(s3.condo_estate_held_no_unit, undefined);
});

test('condo unit with no designator: HCAD str_unit marks the unit for the shared rules; unit lists still fail', () => {
  const st = {};
  const e = byName(buildGroup(cap(acct({ acct: '0999990000011', state_class: 'Z4', str_num: '4900', str: 'FLOYD', str_sfx: ' ', str_unit: '9', site_addr_1: '4900 FLOYD 9' })), '0999990000011', st));
  assert.equal(e.address_1.street_number, '4900'); assert.equal(e.address_1.street_name, 'FLOYD'); assert.equal(e.address_1.unit_identifier, '9');
  assert.equal(st.address_unit_from_str_unit, 1);
  const e2 = byName(buildGroup(cap(acct({ acct: '0999990000012', state_class: 'Z4', str_num: '2929', str: 'BUFFALO SPEEDWAY', str_sfx: ' ', str_unit: 'A611', site_addr_1: '2929 BUFFALO SPEEDWAY A611' })), '0999990000012'));
  assert.equal(e2.address_1.street_name, 'BUFFALO SPEEDWAY'); assert.equal(e2.address_1.unit_identifier, 'A611');
  // two units in str_unit: still no address (a unit list is not one address)
  const s3 = {};
  const g3 = buildGroup(cap(acct({ acct: '0999990000013', state_class: 'Z4', str_num: '1600', str: 'POST OAK', str_sfx: 'BLVD', str_unit: '1702 & 1703', site_addr_1: '1600 POST OAK BLVD 1702 & 1703' })), '0999990000013', s3);
  assert.ok(!types(g3).includes('property_has_address')); assert.equal(s3.address_unit_from_str_unit, undefined);
  // an address that parses as written is unchanged (str_unit not at the end of the situs: not used)
  assert.equal(unitMarkedText({ unnormalized_address: '100 SAMPLE ST 305, HOUSTON, TX 77002', unit_identifier: '305' }), '100 SAMPLE ST UNIT 305, HOUSTON, TX 77002');
  assert.equal(unitMarkedText({ unnormalized_address: '100 SAMPLE ST, HOUSTON, TX 77002', unit_identifier: '12' }), null);
});

test('vacant land: no building fields, no address text, new account without prior values', () => {
  const row = acct({ acct: '0999990000004', state_class: 'C1', str_num: '0', site_addr_1: '0 SAMPLE ST', yr_impr: '0', bld_ar: '0', bld_val: '0',
    tot_rcn_val: '0', land_ar: '43560', acreage: '1.0000', prior_land_val: '0', prior_bld_val: '0', prior_tot_mkt_val: '0' });
  const g = buildGroup(cap(row), '0999990000004');
  const e = byName(g);
  // lexicon #238: unimproved vacant land is a LandParcel (VacantLand is deprecated); build_status keeps VacantLand
  assert.equal(e.property.property_type, 'LandParcel');
  assert.equal(e.property.build_status, 'VacantLand');
  assert.equal(e.property.area_under_air, undefined);
  assert.equal(e.property.property_structure_built_year, undefined);
  assert.equal(e.lot.lot_type, 'GreaterThanOneQuarterAcre');
  assert.equal(e.tax_2, undefined);
  assert.equal(e.tax_1.building_replacement_cost_amount, undefined);
  // option A: the street with street_number null
  assert.ok(types(g).includes('property_has_address'));
  assert.equal(e.address_1.street_number, null); assert.equal(e.address_1.street_name, 'SAMPLE');
});

test('option A: a LandParcel with a street but no situs number gets its address with street_number null; others no link', () => {
  const land = (over) => acct({ acct: '0999990000009', state_class: 'D2', str_num: '0', site_addr_1: '0 FM 1960 RD E', yr_impr: '0', bld_ar: '0', bld_val: '0', ...over });
  const stats = {};
  const g = buildGroup(cap(land()), '0999990000009', stats);
  const e = byName(g);
  assert.equal(e.property.property_type, 'LandParcel');
  assert.deepEqual(e.address_1, { street_number: null, street_pre_directional_text: null,
    street_name: 'FM 1960', street_suffix_type: 'Rd', street_post_directional_text: 'E', unit_identifier: null, city_name: 'HOUSTON',
    state_code: 'TX', postal_code: '77002', plus_four_postal_code: null, country_code: 'US', route_number: null });
  assert.ok(types(g).includes('property_has_address'));
  assert.equal(stats.address_repaired_land_parcel_no_street_number, 1);
  // no street name at all ("0"): nothing to write
  const s2 = {};
  assert.ok(!types(buildGroup(cap(land({ site_addr_1: '0' })), '0999990000009', s2)).includes('property_has_address'));
  assert.equal(s2.address_land_parcel_no_street_name, 1);
  // a vacant class (C1) with no building is a LandParcel too: linked
  const g3 = buildGroup(cap(land({ state_class: 'C1' })), '0999990000009');
  assert.equal(byName(g3).property.property_type, 'LandParcel');
  assert.ok(types(g3).includes('property_has_address'));
  // a vacant class with a building keeps VacantLand, which needs a street number: no link
  const g4 = buildGroup(cap(land({ state_class: 'C1', bld_val: '5000' })), '0999990000009');
  assert.equal(byName(g4).property.property_type, 'VacantLand');
  assert.ok(!types(g4).includes('property_has_address'));
});

test('option A: a numbered street (0 5TH ST) is the street name; a real house number never is', () => {
  const land = (over) => acct({ acct: '0999990000009', state_class: 'D2', str_num: '0', site_addr_1: '0 5TH ST', yr_impr: '0', bld_ar: '0', bld_val: '0', ...over });
  const stats = {};
  const g = buildGroup(cap(land()), '0999990000009', stats);
  const e = byName(g);
  assert.equal(e.property.property_type, 'LandParcel');
  assert.equal(e.address_1.street_number, null);
  assert.equal(e.address_1.street_name, '5TH');
  assert.equal(e.address_1.street_suffix_type, 'St');
  assert.ok(types(g).includes('property_has_address'));
  assert.equal(stats.address_repaired_land_parcel_no_street_number, 1);
  for (const [street, want] of [['1ST', '1ST'], ['W 42ND AVE', '42ND'], ['111TH ST', '111TH'], ['23RD ST', '23RD']]) {
    assert.equal(byName(buildGroup(cap(land({ site_addr_1: `0 ${street}` })), '0999990000009')).address_1.street_name, want, street);
  }
  // a leading number that is not an ordinal street name is a house number: never taken as the street
  for (const street of ['0 123 MAIN ST', '0 5 ST', '0 2ST', '0 12ND ST']) {
    const s2 = {};
    assert.ok(!types(buildGroup(cap(land({ site_addr_1: street })), '0999990000009', s2)).includes('property_has_address'), street);
    assert.equal(s2.address_land_parcel_no_street_name, 1, street);
  }
  assert.equal(startsWithHouseNumber('5TH ST'), false);
  assert.equal(startsWithHouseNumber('123 5TH ST'), true);
  // option A stays limited to LandParcel: an improved single-family account (A1) with no house number gets no link
  assert.ok(!types(buildGroup(cap(land({ state_class: 'A1', bld_val: '100000', bld_ar: '1500' })), '0999990000009')).includes('property_has_address'));
});

test('commercial with several permits: every permit written, field checks and non-permit categories not', () => {
  const row = acct({ acct: '0999990000001', state_class: 'F1', site_addr_1: '200 SAMPLE AVE', str_num: '200' });
  const permits = [
    permit({ id: '2345678', permit_type: '31', issue_date: '01/02/2023' }),
    permit({ id: '1234567', permit_type: '30', issue_date: '12/30/1899' }),
    permit({ id: '3', permit_type: '17', issue_date: '07/09/2017' }),
    permit({ id: '4', agency_id: '000 ' }),          // HCAD field check
    permit({ id: '5', permit_type: '50' }),          // disaster review
    permit({ id: '6', agency_id: '999 ' }),          // agency not in HCAD's table
  ];
  const stats = {};
  const g = buildGroup(cap(row, { permits }), '0999990000001', stats);
  const pis = g.entities.filter((x) => x.name.startsWith('property_improvement_')).map((x) => x.obj);
  assert.equal(byName(g).property.property_usage_type, 'Commercial');
  assert.deepEqual(pis.map((p) => [p.permit_number, p.improvement_type, p.permit_issue_date ?? null]), [
    [null, 'GeneralBuilding', '2017-07-09'],
    ['1234567', 'CommercialConstruction', null],
    ['2345678', 'CommercialConstruction', '2023-01-02'],
  ]);
  assert.equal(pis[0].is_disaster_recovery, true);
  assert.deepEqual([stats.permit_not_written_no_agency, stats.permit_not_written_category_disaster_review, stats.permit_not_written_agency_not_in_hcad_table], [1, 1, 1]);
  assert.equal(g.relationships.filter((r) => r.type === 'property_has_property_improvement').length, 3);
});

test('lexicon #225: no entity carries the request fields; one source_http_request entity, linked from each entity', () => {
  const g = buildGroup(cap(acct(), { permits: [permit()] }), '0999990000001', {}, { names: ['parcel'], request: REQ });
  for (const e of g.entities) assert.ok(!('request_identifier' in e.obj) && !('source_http_request' in e.obj), e.name);
  const reqs = g.entities.filter((e) => e.name.startsWith('source_http_request_'));
  assert.deepEqual(reqs, [{ name: 'source_http_request_1', obj: REQ }]);
  const linked = g.relationships.filter((r) => r.type.endsWith('_has_source_http_request'));
  const others = g.entities.filter((e) => !e.name.startsWith('source_http_request_')).map((e) => e.name);
  assert.deepEqual(linked.map((r) => r.from).sort(), ['parcel', ...others].sort());
  const cls = (n) => (n === 'address_1' ? 'normalized_address' : n.replace(/_\d+$/, ''));
  assert.ok(linked.every((r) => r.to === 'source_http_request_1' && r.type === `${cls(r.from)}_has_source_http_request`), JSON.stringify(linked));
  // without the Seed's request, the Seed is not linked
  assert.ok(!buildGroup(cap(acct()), '0999990000001').relationships.some((r) => r.from === 'parcel' || r.from === 'address'));
});

test('helpers: dates, classes, jurisdiction types, permit filter', () => {
  assert.equal(day('02/29/2024'), '2024-02-29');
  assert.equal(day('02/30/2024'), null);
  assert.equal(day('12/30/1899'), null);
  assert.deepEqual(classify({ state_class: 'C2', bld_val: '10' }).fields, { property_type: 'VacantLand', property_usage_type: 'Commercial' });
  assert.equal(classify({ state_class: 'XQ' }).unmapped, 'XQ');
  assert.equal(jurisdictionType('HC MUD 491'), 'Utility District');
  assert.equal(jurisdictionType('TIRZ 3 CITY OF JV (070)'), null);
  assert.equal(jurisdictionType('BUNKER HILL VILLAGE'), 'Municipal');
  assert.equal(notAPermit(permit({ permit_type: '09' }), new Map([['061', 'CITY OF HOUSTON']])), 'category_no_permit');
});

test('handler: reads the capture through ctx and writes entities then relationships', async () => {
  const row = acct();
  const written = []; const rels = [];
  const ctx = {
    input: { parcel: { parcel_identifier: '0999990000001' }, address: { unnormalized_address: null }, source_http_request: REQ, captures: { captures: [{ name: 'hcad-real-acct-owner', path: 'captures/hcad-real-acct-owner.json' }] } },
    readCapture: async (n) => { assert.equal(n, 'hcad-real-acct-owner'); return JSON.stringify(cap(row, { permits: [permit()] })); },
    writeJson: async (n, o) => { assert.equal(rels.length, 0); written.push(n); },
    writeRelationship: async (r) => { rels.push(r); },
  };
  await handler(ctx);
  assert.ok(written.includes('property') && written.includes('address_1') && written.includes('location') && written.includes('property_improvement_1') && written.includes('source_http_request_1'));
  assert.ok(rels.some((r) => r.type === 'parcel_has_source_http_request' && r.from === 'parcel' && r.to === 'source_http_request_1'));
  // the Seed's address (unnormalized_address) is no class of the County group since lexicon #238: not linked
  assert.ok(!rels.some((r) => r.from === 'address' || r.to === 'address'));
  for (const r of rels) for (const end of [r.from, r.to]) assert.ok(written.includes(end) || end === 'parcel', end);
  await assert.rejects(handler({ ...ctx, input: { ...ctx.input, parcel: { parcel_identifier: '0999990000009' } } }));
});

test('mapped work: every written field read from the capture is recorded from where it was read; output unchanged', async () => {
  const permits = [permit({ id: '2345678', permit_type: '31', issue_date: '01/02/2023' }), permit({ id: '3', permit_type: '17', issue_date: '07/09/2017' })];
  const c = cap(acct(), { permits });
  const calls = [];
  const map = (capture, keys, opts) => { calls.push({ capture, keys, ...opts }); };
  const plain = buildGroup(cap(acct(), { permits }), '0999990000001', {}, { names: ['parcel'], request: REQ });
  const g = buildGroup(c, '0999990000001', {}, { names: ['parcel'], request: REQ }, map);
  assert.deepEqual(g, plain);
  const at = (keys) => keys.reduce((o, k) => o[k], c);
  for (const x of calls) {
    assert.equal(x.capture, 'hcad-real-acct-owner');
    const v = at(x.keys);
    assert.ok(v != null && v !== '' && typeof v !== 'object', JSON.stringify(x));
    const e = byName(g)[x.entity];
    assert.ok(e && e[x.field] != null, `${x.entity}.${x.field}`);
    assert.equal(x.class, x.entity.replace(/_\d+$/, ''));
  }
  const pairs = new Set(calls.map((x) => `${x.entity}.${x.field} <- ${x.keys.join('.')}`));
  for (const p of ['property.parcel_identifier <- records.real_acct.0.acct', 'property.property_type <- records.real_acct.0.state_class',
    'property.property_legal_description_text <- records.real_acct.0.lgl_2', 'lot.lot_size_acre <- records.real_acct.0.acreage',
    'tax_1.property_market_value_amount <- records.real_acct.0.tot_mkt_val', 'tax_2.property_land_amount <- records.real_acct.0.prior_land_val',
    'tax_jurisdiction_6.jurisdiction_name <- records.jurisdictions.5.Description', 'property_improvement_1.is_disaster_recovery <- records.permits.1.permit_type',
    'property_improvement_2.permit_number <- records.permits.0.id']) assert.ok(pairs.has(p), p);
  // blank columns are no source values; the Seed-derived address and constants are not recorded
  assert.ok(!pairs.has('property.property_legal_description_text <- records.real_acct.0.lgl_3'));
  assert.ok(!calls.some((x) => x.entity === 'address_1' || x.field === 'permit_required' || x.field === 'monthly_tax_amount'));
  // every field with a value, other than the constants, the Seed-derived address and the requests, is recorded
  const recorded = new Set(calls.map((x) => `${x.entity}.${x.field}`));
  const CONSTANT = new Set(['permit_required']);
  for (const e of g.entities) {
    if (e.name === 'address_1' || e.name.startsWith('source_http_request_')) continue;
    for (const [f, v] of Object.entries(e.obj)) if (v != null && !CONSTANT.has(f)) assert.ok(recorded.has(`${e.name}.${f}`), `${e.name}.${f}`);
  }
  // through the handler: ctx.map is used when present
  const seen = [];
  await handler({
    input: { parcel: { parcel_identifier: '0999990000001' }, captures: { captures: [{ name: 'hcad-real-acct-owner', path: 'x' }] } },
    readCapture: async () => JSON.stringify(c), writeJson: async () => {}, writeRelationship: async () => {}, map: (...a) => seen.push(a),
  });
  assert.equal(seen.length, calls.length);
});

test('the address-repair block is the synced master', () => {
  const text = readFileSync(path.join(import.meta.dirname, '..', 'handler.js'), 'utf8');
  assert.equal(withBlock(text), text);
});

test('split: verifies the receipt, groups each account\'s rows, writes the Seed, deterministic', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'harris-split-test-'));
  const cap = path.join(dir, 'capture', 'abc'); mkdirSync(cap, { recursive: true });
  const rows = [acct(), acct({ acct: '0999990000002', state_class: 'Z4', str_unit: '305', site_addr_1: '100 SAMPLE ST 305' }), acct({ acct: '0999990000004', state_class: 'C1', str_num: '0', site_addr_1: '0 SAMPLE ST' })];
  const tsv = (head, objs) => `${[head.join('\t'), ...objs.map((o) => head.map((h) => o[h]).join('\t'))].join('\n')}\n`;
  const files = {
    'real_acct.txt.gz': gzipSync(tsv(HEAD, rows)),
    'hcad-permits.txt.gz': gzipSync(tsv(PERMIT_HEAD, [permit(), permit({ id: '7654321' }), permit({ acct: '0999990000008' })])),
    'parcel_tieback.txt.gz': gzipSync('acct\ttp\tdscr\trelated_acct\tpct\n0999990000002            \tUM\tUndivided Interest Master\t0999990000004            \t1.000000\n'),
    'desc_r_12_real_jurisdictions.txt': Buffer.from(`Code\tDescription\r\n${JUR.map((j) => `${j.Code}\t${j.Description}`).join('\r\n')}\r\n`, 'latin1'),
  };
  for (const [n, b] of Object.entries(files)) writeFileSync(path.join(cap, n), b);
  const receipt = { source: 'hcad-real-acct-owner', state: 'tx', county: 'harris', kind: 'bulk', captureId: 'abc', capturedAt: '2026-11-13T00:00:00Z', request: REQ,
    files: Object.entries(files).map(([name, b]) => ({ name, bytes: b.length, sha256: createHash('sha256').update(b).digest('hex') })) };
  writeFileSync(path.join(cap, 'receipt.json'), JSON.stringify(receipt));
  const out1 = path.join(dir, 'o1'), out2 = path.join(dir, 'o2');
  const r = await split({ sources: { 'hcad-real-acct-owner': path.join(dir, 'capture') }, out: out1, buckets: 4 });
  await split({ sources: { 'hcad-real-acct-owner': path.join(dir, 'capture') }, out: out2, buckets: 4 });
  assert.equal(r.stats.parcels_written, 3);
  assert.equal(r.stats.orphan_permit_accounts, 1);
  const zips = readdirSync(out1).sort();
  assert.deepEqual(zips, ['0999990000001.zip', '0999990000002.zip', '0999990000004.zip']);
  for (const z of zips) assert.deepEqual(readFileSync(path.join(out1, z)), readFileSync(path.join(out2, z)));
  const unz = (z, f) => JSON.parse(execFileSync('unzip', ['-p', path.join(out1, z), f]).toString());
  const c1 = unz('0999990000001.zip', 'captures/hcad-real-acct-owner.json');
  assert.equal(c1.records.permits.length, 2);
  assert.equal(c1.records.real_acct[0].acct, '0999990000001            '); // verbatim, untrimmed
  assert.deepEqual(unz('0999990000001.zip', 'address.json'), seedFiles(rows[0], REQ).address);
  assert.deepEqual(unz('0999990000001.zip', 'parcel.json'), { parcel_identifier: '0999990000001' });
  assert.deepEqual(unz('0999990000001.zip', 'source_http_request.json'), REQ);
  assert.equal(unz('0999990000002.zip', 'captures/hcad-real-acct-owner.json').records.parcel_tieback.length, 1);
  assert.equal(unz('0999990000004.zip', 'captures/hcad-real-acct-owner.json').records.parcel_tieback.length, 1);
  assert.equal(unz('0999990000001.zip', 'captures.json').captures[0].name, 'hcad-real-acct-owner');
  // a file that does not match its receipt is refused
  writeFileSync(path.join(cap, 'hcad-permits.txt.gz'), gzipSync('changed'));
  await assert.rejects(split({ sources: { 'hcad-real-acct-owner': cap }, out: path.join(dir, 'o3'), buckets: 4 }), /sha256/);
});
