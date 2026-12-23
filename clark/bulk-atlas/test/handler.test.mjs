// node --test clark/bulk-atlas/test/*.test.mjs
// The generic bulk/test/handler.test.mjs suite, run on Clark's copy of the handler, with the lexicon #238 and option A
// cases, the inline-captures input and the address-repair block check.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { buildGroup, clarkOwner, clarkOwners, clarkPages, handler, owner, parseRoll, parseSales, situsUnit, startsWithHouseNumber, transformRows } from '../handler.js';
import { withBlock } from '../sync-address.mjs';

const SRC = (n) => JSON.parse(readFileSync(path.join(import.meta.dirname, '..', '..', '..', 'bulk', 'sources', `${n}.json`), 'utf8'));
const SALES = SRC('dcpao-sales-fixed').fields.sale;
const ROLL = SRC('dcpao-roll-pipe').fields.roll;
const PID = '0001230000R';
const STATE_REQ = { method: 'GET', url: 'https://example.test/FeatureServer/0/query', multiValueQueryString: { where: ['OBJECTID>=1 AND OBJECTID<501'] } };

const pad = (s, n) => String(s).padEnd(n).slice(0, n);
function saleLine({ pid = PID, seq = '1', book = '', page = '', ins = 'WD', date = '', price = '' }) {
  return `00003${pad(pid, 12)}${pad(seq, 5)}${pad('A BUYER', 50)}${pad(book, 8)}${pad(page, 8)}${pad('11', 2)}V${pad(ins, 2)}CD${pad(date, 25)}${pad('', 25)}${price}`;
}
function rollLine({ assessed = 100, building = 40, market = 150, school = 90, taxable = 80 } = {}) {
  const f = Array(30).fill(''); f[0] = '00001'; f[1] = PID; f[22] = assessed; f[23] = building; f[24] = market; f[25] = school; f[26] = taxable;
  return f.join('|');
}
const landLine = (v) => { const f = Array(12).fill(''); f[0] = '00012'; f[1] = PID; f[10] = v; return f.join('|'); };

// A statewide layer row, the attributes transformRows reads
function stateRow(over = {}) {
  return {
    request: STATE_REQ,
    attributes: { OBJECTID: 7, CO_NO: 26, PARCEL_ID: PID, ASMNT_YR: 2026, DOR_UC: '001', JV: 150, AV_NSD: 100, TV_NSD: 80, TV_SD: 90, LND_VAL: 60,
      LND_SQFOOT: 8000, NO_BULDNG: 1, ACT_YR_BLT: 1990, EFF_YR_BLT: 1995, TOT_LVG_AR: 1500, NO_RES_UNT: 1, S_LEGAL: 'LOT 1  BLK 2',
      PHY_ADDR1: '1 MAIN ST', PHY_CITY: 'JACKSONVILLE', PHY_ZIPCD: 32202, OWN_NAME: 'DOE JOHN A', OWN_ADDR1: '1 MAIN ST', OWN_CITY: 'JACKSONVILLE',
      OWN_STATE_: 'FL', OWN_ZIPCD: 32202, SALE_YR1: 2019, SALE_MO1: '3', SALE_PRC1: 5000, OR_BOOK1: '01234', OR_PAGE1: '0056', SALE_YR2: 0, ...over },
    geometry: { rings: [[[-81.6, 30.3], [-81.6, 30.31], [-81.59, 30.31], [-81.59, 30.3], [-81.6, 30.3]]] },
  };
}
const RECIPE = {
  county: 'test-fl',
  handler: {
    base: { step: 'fl-statewide-parcels', source: 'state', county_name: 'Duval', owner_name_style: { comma: false, order: 'LAST FIRST' } },
    overlays: [{ step: 'appraiser-sales', source: 'sales' }, { step: 'certified-roll', sources: ['roll25', 'roll26'] }],
  },
  sources: { state: { type: 'fl-statewide-parcels', fields: null }, sales: { type: 'dcpao-sales-fixed', fields: { sale: SALES } },
    roll25: { type: 'dcpao-roll-pipe', fields: { roll: ROLL } }, roll26: { type: 'dcpao-roll-pipe', fields: { roll: ROLL } } },
};
const caps = ({ rows = [stateRow()], sales = [], roll25 = [], roll26 = [] } = {}) => ({
  recipe: RECIPE,
  state: { parcel_identifier: PID, records: rows },
  sales: { parcel_identifier: PID, source: { request: { method: 'GET', url: 'https://example.test/sales.zip?language=en' }, file_date: '2026-11-02' }, records: sales },
  roll25: { parcel_identifier: PID, source: { request: { method: 'GET', url: 'https://example.test/roll25.zip?language=en' }, tax_year: 2025 }, records: roll25 },
  roll26: { parcel_identifier: PID, source: { request: { method: 'GET', url: 'https://example.test/roll26.zip?language=en' }, tax_year: 2026 }, records: roll26 },
});
const objs = (g, prefix) => g.entities.filter((e) => e.name.startsWith(prefix)).map((e) => e.obj);
// lexicon #225: an entity's request is the source_http_request entity it links to
const reqOf = (g, name) => { const r = g.relationships.find((x) => x.from === name && x.type.endsWith('_has_source_http_request')); return r && g.entities.find((e) => e.name === r.to).obj; };
const reqUrls = (g, prefix) => g.entities.filter((e) => e.name.startsWith(prefix)).map((e) => reqOf(g, e.name).url);

test('owner: companies, LAST FIRST people, and masks', () => {
  assert.deepEqual(owner('ACME HOLDINGS LLC'), { kind: 'company', name: 'ACME HOLDINGS LLC' });
  assert.deepEqual(owner('DOE JOHN A'), { kind: 'person', last_name: 'Doe', first_name: 'John', middle_name: 'A', suffix_name: null });
  assert.deepEqual(owner('JOHN A DOE', { comma: false, order: 'FIRST LAST' }).last_name, 'Doe');
  assert.equal(owner('CONFIDENTIAL'), null);
});

test('statewide row -> the County files of county-repair-job transforms/fl-statewide', () => {
  const { files, cty } = transformRows([stateRow()], PID, { name: 'Duval' }, { comma: false, order: 'LAST FIRST' });
  assert.equal(files['property.json'].property_type, 'SingleFamily');
  assert.equal(files['property.json'].property_legal_description_text, 'LOT 1 BLK 2');
  assert.equal(files['address.json'].unnormalized_address, '1 MAIN ST, JACKSONVILLE, FL 32202');
  assert.equal(files['address.json'].county_name, 'Duval');
  assert.deepEqual(files['sales_history_1.json'].ownership_transfer_date, '2019-03-01');
  assert.deepEqual(files['deed_1.json'], { source_http_request: STATE_REQ, book: '01234', page: '0056' });
  assert.equal(files['sales_history_2.json'].ownership_transfer_date, null); // the current owner's undated sale
  assert.equal(files['person_1.json'].last_name, 'Doe');
  assert.equal(files['geometry_1.json'].polygon.length, 5);
  assert.deepEqual(Object.keys(cty), ['property_has_parcel', 'property_has_address', 'property_has_lot', 'property_has_tax', 'sales_history_has_person',
    'person_has_mailing_address', 'property_has_sales_history', 'sales_history_has_deed', 'property_has_structure', 'parcel_has_geometry']);
  // a masked owner writes no person
  assert.equal(transformRows([stateRow({ OWN_NAME: 'CONFIDENTIAL' })], PID, { name: 'Duval' }).files['person_1.json'], undefined);
});

test('the base group alone: repairs site address into address_1 while keeping Seed untouched (repair_address: false: no address link)', () => {
  const recipe = { ...RECIPE, handler: { ...RECIPE.handler, overlays: [] } };
  const stats = {};
  const g = buildGroup(recipe, caps(), PID, stats);
  assert.ok(!g.entities.some((e) => e.name === 'parcel' || e.name === 'address'));
  const site = g.entities.find((e) => e.name === 'address_1');
  assert.ok(site, 'structured address_1 emitted');
  assert.equal(site.obj.street_number, '1');
  assert.equal(site.obj.street_name, 'MAIN');
  assert.equal(site.obj.street_suffix_type, 'St');
  assert.equal(site.obj.city_name, 'JACKSONVILLE');
  assert.equal(site.obj.state_code, 'FL');
  assert.equal(site.obj.postal_code, '32202');
  assert.equal(site.obj.unnormalized_address, undefined);
  assert.equal(stats.address_repaired, 1);
  assert.deepEqual(g.relationships.find((r) => r.type === 'property_has_address'), { type: 'property_has_address', name: 'relationship_property_has_address_1', from: 'property_1', to: 'address_1' });
  assert.equal(g.relationships.find((r) => r.type === 'person_has_mailing_address').to, 'mailing_address_1');
  // lexicon #238: township/range/section/block are on the location, not on address_1
  for (const k of ['township', 'range', 'section', 'block']) assert.equal(k in site.obj, false, k);
  const loc = g.entities.find((e) => e.name === 'location');
  assert.ok(loc, 'location emitted');
  for (const k of ['township', 'range', 'section', 'block']) assert.ok(k in loc.obj, k);
  assert.deepEqual(g.relationships.find((r) => r.type === 'property_has_location'), { type: 'property_has_location', name: 'relationship_property_has_location_1', from: 'property_1', to: 'location' });
  assert.ok(!g.relationships.some((r) => r.from === 'address' || r.to === 'address'));

  // repair_address: false: the Seed address is no County class since #238, so the property has no address link
  const rawStats = {};
  const raw = buildGroup({ ...RECIPE, handler: { ...RECIPE.handler, overlays: [], repair_address: false } }, caps(), PID, rawStats);
  assert.ok(!raw.entities.some((e) => e.name === 'address_1'));
  assert.equal(raw.relationships.find((r) => r.type === 'property_has_address'), undefined);
  assert.equal(rawStats.seed_address_unlinked_property_has_address, 1);
  assert.ok(raw.relationships.some((r) => r.type === 'property_has_location'));

  // Condo missing unit identifier omits property_has_address (keeping Seed untouched) and records UNIT_REQUIRED_NOT_FOUND.
  const condoStats = {};
  const condoCaps = caps({ rows: [stateRow({ DOR_UC: '04' })] });
  const cg = buildGroup(recipe, condoCaps, PID, condoStats);
  assert.equal(condoStats.address_repair_reason_UNIT_REQUIRED_NOT_FOUND, 1);
  assert.equal(cg.relationships.find((r) => r.type === 'property_has_address'), undefined);

  // Situs with no house number omits property_has_address (keeping Seed untouched) and records NO_HOUSE_NUMBER.
  const noNumStats = {};
  const noNumCaps = caps({ rows: [stateRow({ PHY_ADDR1: 'RACE TRACK RD', PHY_CITY: 'ODESSA', PHY_ZIPCD: '33556' })] });
  const ng = buildGroup(recipe, noNumCaps, PID, noNumStats);
  assert.equal(noNumStats.address_repair_reason_NO_HOUSE_NUMBER, 1);
  assert.equal(ng.relationships.find((r) => r.type === 'property_has_address'), undefined);
  assert.ok(ng.relationships.some((r) => r.type === 'property_has_location'));
});

test('option A: a LandParcel situs with a street but no house number gets its address with street_number null', () => {
  const { recipe, caps: c } = atlasCaps({ unnormalized: 'RACE TRACK RD, ODESSA, FL 33556' });
  const stats = {};
  const g = buildGroup(recipe, c, PID, stats);
  const site = g.entities.find((e) => e.name === 'address_1');
  assert.ok(site, 'address_1 emitted');
  assert.deepEqual([site.obj.street_number, site.obj.street_name, site.obj.street_suffix_type, site.obj.city_name, site.obj.postal_code],
    [null, 'RACE TRACK', 'Rd', 'ODESSA', '33556']);
  assert.equal(stats.address_repaired_land_parcel_no_street_number, 1);
  assert.ok(g.relationships.some((r) => r.type === 'property_has_address' && r.to === 'address_1'));
  // any other property type: no link, the reason counted
  const c2 = atlasCaps({ unnormalized: 'RACE TRACK RD, ODESSA, FL 33556' });
  c2.caps.atlas.records[0].entities.PR = { request_identifier: PID, property_type: 'VacantLand' };
  const st2 = {};
  const g2 = buildGroup(c2.recipe, c2.caps, PID, st2);
  assert.equal(g2.relationships.find((r) => r.type === 'property_has_address'), undefined);
  assert.equal(st2.address_repair_reason_NO_HOUSE_NUMBER, 1);
  // a situs with no street at all ("0"): no link
  const st3 = {};
  const g3 = buildGroup(atlasCaps({ unnormalized: '0, ODESSA, FL 33556' }).recipe, atlasCaps({ unnormalized: '0, ODESSA, FL 33556' }).caps, PID, st3);
  assert.equal(g3.relationships.find((r) => r.type === 'property_has_address'), undefined);
});

test('option A: a numbered street (0 5TH ST) is the street name; a real house number never is', () => {
  const run = (unnormalized, type = 'LandParcel') => {
    const { recipe, caps: c } = atlasCaps({ unnormalized });
    c.atlas.records[0].entities.PR = { request_identifier: PID, property_type: type };
    const stats = {};
    const g = buildGroup(recipe, c, PID, stats);
    return { site: g.entities.find((e) => e.name === 'address_1')?.obj, linked: g.relationships.some((r) => r.type === 'property_has_address'), stats };
  };
  const a = run('0 5TH ST, ODESSA, FL 33556');
  assert.ok(a.linked);
  assert.deepEqual([a.site.street_number, a.site.street_name, a.site.street_suffix_type, a.site.city_name, a.site.postal_code],
    [null, '5TH', 'St', 'ODESSA', '33556']);
  assert.equal(a.stats.address_repaired_land_parcel_no_street_number, 1);
  for (const [u, want] of [['0 1ST AVE, ODESSA, FL 33556', '1ST'], ['0 W 42ND ST, ODESSA, FL 33556', '42ND'], ['0 112TH ST, ODESSA, FL 33556', '112TH']]) {
    assert.equal(run(u).site?.street_name, want, u);
  }
  // a leading number that is not an ordinal street name is a house number: never taken as the street
  for (const u of ['0 123 MAIN ST, ODESSA, FL 33556', '0 5 ST, ODESSA, FL 33556', '0 2ST, ODESSA, FL 33556']) {
    const r = run(u);
    assert.ok(!r.linked, u);
    assert.equal(r.stats.address_repair_reason_NO_HOUSE_NUMBER, 1, u);
  }
  assert.equal(startsWithHouseNumber('5TH ST'), false);
  assert.equal(startsWithHouseNumber('123 5TH ST'), true);
  // the ordinal check is case-insensitive: a lowercase situs keeps its no-number address
  assert.equal(startsWithHouseNumber('5th St'), false);
  assert.equal(startsWithHouseNumber('2nd ave'), false);
  assert.equal(startsWithHouseNumber('2st ave'), true);
  assert.deepEqual([run('0 5th St, ODESSA, FL 33556').site?.street_number, run('0 5th St, ODESSA, FL 33556').site?.street_name], [null, '5TH']);
  // option A stays limited to LandParcel
  assert.ok(!run('0 5TH ST, ODESSA, FL 33556', 'VacantLand').linked);
});

test('Duval polygon repeats: consecutive identical vertices are deduplicated in outerRings', () => {
  const baseRow = stateRow();
  const ring = baseRow.geometry.rings[0];
  const repeated = { ...baseRow, geometry: { rings: [[ring[0], ring[1], ring[1], ring[2], ring[3], ring[4]]] } };
  const { files: a } = transformRows([baseRow], PID, { name: 'Duval' }, { comma: false, order: 'LAST FIRST' });
  const { files: b } = transformRows([repeated], PID, { name: 'Duval' }, { comma: false, order: 'LAST FIRST' });
  assert.deepEqual(b['geometry_1.json'].polygon, a['geometry_1.json'].polygon);
  assert.equal(b['geometry_1.json'].polygon.length, 5);
});

test('Hillsborough overlays: hcpa-sales deduplicates base sales and hcpa-exemptions adds tax_jurisdiction & tax_exemption', () => {
  const hcpaSalesType = JSON.parse(readFileSync(new URL('../../../bulk/sources/hcpa-sales-dbf.json', import.meta.url), 'utf8'));
  const hcpaExType = JSON.parse(readFileSync(new URL('../../../bulk/sources/hcpa-exemptions-arcgis.json', import.meta.url), 'utf8'));
  const recipe = {
    county: 'hillsborough-fl',
    handler: {
      base: { step: 'fl-statewide-parcels', source: 'fl-statewide-parcels', county_name: 'Hillsborough', owner_name_style: { comma: false, order: 'LAST FIRST' } },
      overlays: [
        { step: 'hcpa-sales', source: 'hcpa-sales' },
        { step: 'hcpa-exemptions', source: 'hcpa-exemptions' },
      ],
    },
    sources: {
      'fl-statewide-parcels': { type: 'fl-statewide-parcels', fields: null },
      'hcpa-sales': { type: 'hcpa-sales-dbf', fields: hcpaSalesType.fields },
      'hcpa-exemptions': { type: 'hcpa-exemptions-arcgis', fields: hcpaExType.fields },
    },
  };
  const c = {
    recipe,
    'fl-statewide-parcels': { parcel_identifier: PID, source: {}, records: [stateRow()] },
    'hcpa-sales': {
      parcel_identifier: PID,
      source: { request: { url: 'https://downloads.hcpafl.org', method: 'POST' } },
      records: [
        { FOLIO: '0000010000', S_DATE: '20190315', S_AMT: '5000', DOC_NUM: 'D1', OR_BK: '1234', OR_PG: '56', S_TYPE: 'WD', QU: 'Q', REA_CD: '' }, // matches base 2019-03 / 5000 -> skipped
        { FOLIO: '0000010000', S_DATE: '20210610', S_AMT: '310000', DOC_NUM: 'D2', OR_BK: '2222', OR_PG: '99', S_TYPE: 'WD', QU: 'Q', REA_CD: '' },
      ],
    },
    'hcpa-exemptions': {
      parcel_identifier: PID,
      source: {},
      records: [
        { attributes: { OBJECTID: 42, STRAP: PID, EX_CODE: 'HX', EX_VALUE: 25000 }, request: STATE_REQ },
        { attributes: { OBJECTID: 43, STRAP: PID, EX_CODE: 'ZZ', EX_VALUE: 1000 }, request: STATE_REQ },
      ],
    },
  };
  const stats = {};
  const g = buildGroup(recipe, c, PID, stats);
  assert.equal(stats.hcpa_sales_skipped_already_published, 1);
  assert.equal(stats.hcpa_sales_written, 1);
  assert.equal(stats.hcpa_deeds_written, 1);
  assert.equal(stats.hcpa_exemptions_written, 2);
  assert.equal(stats.hcpa_exemption_type_null, 1);
  const newSale = objs(g, 'sales_history_').find((s) => s.ownership_transfer_date === '2021-06-10');
  assert.equal(newSale.sale_type, 'TypicallyMotivated');
  const jur = objs(g, 'tax_jurisdiction_');
  assert.equal(jur.length, 1);
  assert.equal(jur[0].jurisdiction_name, 'Hillsborough County');
  const exs = objs(g, 'tax_exemption_');
  assert.equal(exs.length, 2);
  assert.equal(exs[0].exemption_type, 'Homestead');
  assert.equal(exs[1].exemption_type, undefined);
});

test('Miami-Dade DOR NAL fallback and ROLL_RECORD_WITHHELD rule', () => {
  const recipe = {
    county: 'miami-dade-fl',
    handler: {
      base: {
        step: 'fl-statewide-parcels', source: 'fl-statewide-parcels', fallback_source: 'dor-nal',
        county_name: 'Miami Dade', owner_name_style: { comma: false, order: 'FIRST LAST' }, nal_withheld: true,
      },
      overlays: [],
    },
    sources: {
      'fl-statewide-parcels': { type: 'fl-statewide-parcels', fields: null },
      'dor-nal': { type: 'fl-dor-nal-csv', fields: null },
    },
  };
  const nalRow = { ...stateRow({ PHY_ADDR1: '100 OCEAN DR APT 5', PHY_CITY: 'MIAMI BEACH', PHY_ZIPCD: '33139', OWN_NAME: 'JANE DOE' }), geometry: null, source: 'nal', withheld: true };
  const c = {
    recipe,
    'fl-statewide-parcels': { parcel_identifier: PID, source: {}, records: [] },
    'dor-nal': { parcel_identifier: PID, source: {}, records: [nalRow] },
  };
  const stats = {};
  const g = buildGroup(recipe, c, PID, stats);
  assert.equal(stats.base_fallback_used, 1);
  assert.equal(objs(g, 'person_').length, 0, 'withheld NAL parcel suppresses owner');
  assert.equal(objs(g, 'address_').length, 0, 'withheld NAL parcel suppresses situs address');
});

test('sales overlay: a base sale proven by the file is replaced; file rows added after the base rows', () => {
  const stats = {};
  const g = buildGroup(RECIPE, caps({ sales: [
    saleLine({ seq: '1', book: '1234', page: '56', ins: 'WD', date: '3/14/2019', price: '5000' }),
    saleLine({ seq: '2', book: '1234', page: '56', ins: 'WD', date: '3/14/2019', price: '5000' }), // exact duplicate
    saleLine({ seq: '3', book: '0', page: '0', ins: 'PB', date: '01/01/2000', price: '0' }), // plat book
    saleLine({ seq: '4', ins: 'QC', date: '13/45/2001', price: '0' }), // nothing to write
    saleLine({ seq: '5', book: '777', page: '8', ins: 'XX', date: '12/31/2030', price: '100' }), // after the file date, unknown code
    '00003short',
  ] }), PID, stats);
  const sales = objs(g, 'sales_history_');
  assert.deepEqual(sales.map((s) => s.ownership_transfer_date), [null, '2019-03-14', null]); // owner's undated sale stays, base dated one replaced
  assert.deepEqual(sales.map((s) => s.purchase_price_amount), [undefined, 5000, 100]);
  assert.deepEqual(objs(g, 'deed_').map((d) => [d.book, d.page, d.deed_type]), [['1234', '56', 'Warranty Deed'], ['777', '8', undefined]]);
  assert.equal(stats.base_dated_sales_superseded, 1);
  assert.equal(stats.base_deeds_superseded, 1);
  assert.equal(stats.sales_exact_duplicate_rows_not_written, 1);
  assert.equal(stats.sales_not_a_transfer_rows_not_written, 1);
  assert.equal(stats.sales_rows_with_nothing_to_write, 1);
  assert.equal(stats.sale_date_after_file_date_nulled, 1);
  assert.equal(stats.deed_type_unmapped_XX, 1);
  assert.equal(stats.sales_unparsed, 1);
});

test('sales overlay: a base sale whose deed is not in the file is kept', () => {
  const stats = {};
  const g = buildGroup(RECIPE, caps({ sales: [saleLine({ book: '9999', page: '1', date: '01/02/2003', price: '7' })] }), PID, stats);
  assert.equal(stats.base_dated_sales_kept, 1);
  assert.ok(objs(g, 'deed_').some((d) => d.book === '01234'));
});

test('roll overlay: replaces the base row only when it reproduces every base value; one row per roll year', () => {
  let stats = {};
  let g = buildGroup(RECIPE, caps({ roll26: [rollLine(), landLine('40'), landLine('n/a'), landLine('20')], roll25: [rollLine({ assessed: 95 })] }), PID, stats);
  assert.deepEqual(objs(g, 'tax_').map((t, i) => [t.tax_year, t.property_land_amount, reqUrls(g, 'tax_')[i]]),
    [[2025, undefined, 'https://example.test/roll25.zip'], [2026, 60, 'https://example.test/roll26.zip']]);
  assert.equal(stats.tax_2026_base_row_superseded_by_identical_richer_certified_row, 1);
  stats = {};
  g = buildGroup(RECIPE, caps({ roll26: [rollLine({ market: 151 })] }), PID, stats);
  assert.deepEqual(reqUrls(g, 'tax_'), [STATE_REQ.url]);
  assert.equal(stats.tax_2026_base_row_kept_certified_differs_not_added, 1);
  assert.equal(stats.tax_2025_parcel_not_in_roll, 1);
});

test('lexicon #225: published entities lose the request fields; one entity per distinct request, every entity linked', () => {
  const { recipe, caps: c } = atlasCaps({ deedType: 'Warranty Deed', unnormalized: '1 MAIN ST, ODESSA, FL 33556' });
  const req = { method: 'GET', url: 'https://example.test/FeatureServer/0/query' };
  const g = buildGroup(recipe, c, PID, {}, { names: ['parcel'], request: req });
  for (const e of g.entities) assert.ok(!('request_identifier' in e.obj) && !('source_http_request' in e.obj), e.name);
  assert.deepEqual(g.entities.filter((e) => e.name.startsWith('source_http_request_')), [{ name: 'source_http_request_1', obj: req }]);
  // the published property and sale had no request: they are not linked; the deed and the repaired address are
  assert.equal(reqOf(g, 'property_1'), undefined); assert.equal(reqOf(g, 'sales_history_1'), undefined);
  assert.deepEqual(reqOf(g, 'deed_1'), req); assert.deepEqual(reqOf(g, 'address_1'), req);
  assert.deepEqual(reqOf(g, 'parcel'), req); assert.equal(reqOf(g, 'address'), undefined); // the Seed address: no County class since #238
  assert.deepEqual(reqOf(g, 'location'), req);
  // a published Seed address citing another request (Clark's address points): address_1 and location cite it; the parcel gets the input's
  const other = { method: 'GET', url: 'https://example.test/AddressPoints/MapServer/0/query' };
  const c2 = atlasCaps({ deedType: 'Warranty Deed', unnormalized: '1 MAIN ST, ODESSA, FL 33556' });
  c2.caps.atlas.records[0].entities.A = { ...c2.caps.atlas.records[0].entities.A, source_http_request: other };
  const g2 = buildGroup(c2.recipe, c2.caps, PID, {}, { names: ['parcel'], request: req });
  assert.deepEqual(reqOf(g2, 'parcel'), req); assert.deepEqual(reqOf(g2, 'address_1'), other); assert.deepEqual(reqOf(g2, 'location'), other);
  assert.equal(g.relationships.find((r) => r.from === 'deed_1' && r.type.endsWith('_has_source_http_request')).type, 'deed_has_source_http_request');
});

test('parsers read the layouts of the source types', () => {
  assert.deepEqual(parseSales([saleLine({ book: '1', page: '2', date: '1/2/2003', price: '9' })], SALES, {}),
    [{ book: '1', page: '2', ins: 'WD', date: '1/2/2003', price: '9' }]);
  const r = parseRoll([rollLine({ assessed: 1 }), landLine('10.5'), rollLine({ assessed: 2 })], ROLL);
  assert.equal(r.row[22], '2'); assert.equal(r.land, 10.5);
});

test('handler: reads the captures, writes the parcel, entities then relationships, never the Seed address; refuses another parcel\'s capture', async () => {
  const c = caps({ sales: [saleLine({ book: '1234', page: '56', date: '03/01/2019', price: '5000' })], roll26: [rollLine()] });
  const calls = [];
  const ctx = (input, cc) => ({
    input, readCapture: async (n) => JSON.stringify(cc[n]),
    writeJson: async (n) => calls.push(['json', n]), writeRelationship: async (r) => calls.push(['rel', r.type]),
  });
  await handler(ctx({ parcel: { parcel_identifier: PID }, address: {}, source_http_request: STATE_REQ, captures: { captures: Object.keys(c).map((name) => ({ name })) } }, c));
  const firstRel = calls.findIndex((x) => x[0] === 'rel');
  assert.ok(firstRel > 0 && calls.slice(firstRel).every((x) => x[0] === 'rel'));
  // elephant-cli transform stages no Seed: the parcel the group links is written first, once; the Seed address never
  assert.deepEqual(calls[0], ['json', 'parcel']);
  assert.equal(calls.filter((x) => x[1] === 'parcel').length, 1);
  assert.ok(!calls.some((x) => x[1] === 'address'));
  assert.ok(calls.some((x) => x[1] === 'source_http_request_1'));
  assert.ok(calls.some((x) => x[1] === 'parcel_has_source_http_request') && !calls.some((x) => x[1] === 'address_has_source_http_request'));
  assert.ok(calls.some((x) => x[1] === 'property_has_location') && calls.some((x) => x[1] === 'normalized_address_has_source_http_request'));
  await assert.rejects(handler(ctx({ parcel: { parcel_identifier: 'OTHER' }, captures: { captures: Object.keys(c).map((name) => ({ name })) } }, c)), /is for/);
  await assert.rejects(handler(ctx({ parcel: null, captures: { captures: Object.keys(c).map((name) => ({ name })) } }, c)), /parcel/);
  const bad = { ...c, recipe: { ...RECIPE, handler: { ...RECIPE.handler, base: { ...RECIPE.handler.base, sample_detail: true } } } };
  await assert.rejects(handler(ctx({ parcel: { parcel_identifier: PID }, captures: { captures: Object.keys(c).map((name) => ({ name })) } }, bad)), /not ported/);
});

test('handler: recipe and sources inline in captures.json are used; only the gis and accela pages are read', async () => {
  const { recipe, caps: c } = atlasCaps({ unnormalized: '1 MAIN ST, ODESSA, FL 33556' });
  const calls = []; const read = [];
  await handler({
    input: { parcel: { parcel_identifier: PID }, source_http_request: STATE_REQ, captures: { captures: [{ name: 'gis', path: 'captures/gis.html' }, { name: 'other', path: 'captures/other.html' }], inline: { recipe, atlas: c.atlas } } },
    readCapture: async (n) => { read.push(n); return JSON.stringify(gisPage({ label: 703 })); },
    writeJson: async (n) => calls.push(['json', n]), writeRelationship: async (r) => calls.push(['rel', r.type]),
  });
  assert.deepEqual(read, ['gis']);
  assert.ok(calls.some((x) => x[1] === 'address_1') && calls.some((x) => x[1] === 'location'));
  assert.ok(calls.some((x) => x[1] === 'property_has_address') && calls.some((x) => x[1] === 'property_has_location'));
});

// An atlas-county-group base: one published County group re-emitted (bulk/published_base.py)
function atlasCaps({ deedType = null, unnormalized = null } = {}) {
  const req = { method: 'GET', url: 'https://example.test/FeatureServer/0/query' };
  const seedAddress = { request_identifier: PID, source_http_request: req, city_name: 'ODESSA', state_code: 'FL', postal_code: '33556', country_code: 'US', county_name: 'Hillsborough', unnormalized_address: unnormalized };
  const deed = { request_identifier: PID, source_http_request: req, book: '1', page: '2', deed_type: deedType };
  const group = {
    seed: { address_cid: 'A', parcel_cid: 'P', address: seedAddress, parcel: { parcel_identifier: PID, request_identifier: PID } },
    entities: { A: seedAddress, P: { parcel_identifier: PID }, PR: { request_identifier: PID, property_type: 'LandParcel' }, S: { request_identifier: PID, ownership_transfer_date: '2020-01-02' }, D: deed },
    relationships: { property_has_address: ['PR', 'A'], property_has_parcel: ['PR', 'P'], property_has_sales_history: ['PR', 'S'], sales_history_has_deed: ['S', 'D'], property_has_lot: null },
  };
  const recipe = { county: 'test-fl', handler: { base: { step: 'atlas-county-group', source: 'atlas' }, overlays: [] }, sources: { atlas: { type: 'atlas-county-group' } } };
  return { recipe, caps: { recipe, atlas: { parcel_identifier: PID, records: [group] } } };
}

test('atlas-county-group: a published null deed_type is dropped; a set one is kept', () => {
  const { recipe, caps: c } = atlasCaps({ deedType: null, unnormalized: '1 MAIN ST, ODESSA, FL 33556' });
  const deed = objs(buildGroup(recipe, c, PID), 'deed_')[0];
  assert.ok(deed);
  assert.equal('deed_type' in deed, false);
  assert.equal(deed.book, '1');
  const kept = atlasCaps({ deedType: 'Warranty Deed', unnormalized: '1 MAIN ST, ODESSA, FL 33556' });
  assert.equal(objs(buildGroup(kept.recipe, kept.caps, PID), 'deed_')[0].deed_type, 'Warranty Deed');
});

test('atlas-county-group: a seed address with no street and no unnormalized_address is not linked from the property', () => {
  const { recipe, caps: c } = atlasCaps({ deedType: 'Warranty Deed', unnormalized: null });
  const stats = {};
  const g = buildGroup(recipe, c, PID, stats);
  assert.equal(stats.address_repair_reason_NO_SITE_ADDRESS, 1);
  assert.equal(g.relationships.find((r) => r.type === 'property_has_address'), undefined);
  assert.ok(!g.entities.some((e) => e.name === 'address' || e.name === 'address_1'));
});

test('atlas-county-group: a published mailing address with a null county_name is re-emitted without it, nothing else lost', () => {
  const req = { method: 'GET', url: 'https://example.test/FeatureServer/0/query' };
  const mail = (county) => ({ request_identifier: PID, source_http_request: req, unnormalized_address: '421 W VIOLET ST, TAMPA, FL 33603', city_name: 'TAMPA', state_code: 'FL', postal_code: '33603', country_code: null, county_name: county, range: null, section: null, township: null });
  const run = (kind, county) => {
    const { recipe, caps: c } = atlasCaps({ deedType: 'Warranty Deed', unnormalized: '1 MAIN ST, ODESSA, FL 33556' });
    const g = c.atlas.records[0];
    g.entities.O = kind === 'company' ? { request_identifier: PID, source_http_request: req, name: 'ACME LLC' } : { request_identifier: PID, source_http_request: req, first_name: 'Ann', last_name: 'Lee' };
    g.entities.M = mail(county);
    g.relationships[`sales_history_has_${kind}`] = [['S', 'O']];
    g.relationships[`${kind}_has_mailing_address`] = [['O', 'M']];
    const out = buildGroup(recipe, c, PID);
    const rel = out.relationships.find((r) => r.type === `${kind}_has_mailing_address`);
    return out.entities.find((e) => e.name === rel.to).obj;
  };
  // lexicon #225: the published request fields are not written (the request is linked)
  const bare = ({ request_identifier, source_http_request, ...rest }) => rest;
  for (const kind of ['person', 'company']) {
    const { county_name, ...rest } = bare(mail(null));
    assert.deepEqual(run(kind, null), rest);
  }
  // a set county_name is kept as published
  assert.deepEqual(run('person', 'Hillsborough'), bare(mail('Hillsborough')));
});

// Clark source pages: captures/gis.html (AssessorMapv2 polygon feature), captures/accela.html (AccelaPoints roll rows),
// captures/assessor.html (Assessor extract rows, GISMO/Address/MapServer/2)
const GIS_URL = 'https://maps.clarkcountynv.gov/arcgis/rest/services/GISMO/AssessorMapv2/FeatureServer/1/query?where=1%3D1&resultOffset=668000&f=geojson';
const ROLL_URL = 'https://maps.clarkcountynv.gov/arcgis/rest/services/Accela/AccelaPoints/MapServer/0/query?where=1%3D1&resultOffset=188000&f=json';
const EXT_URL = 'https://maps.clarkcountynv.gov/arcgis/rest/services/GISMO/Address/MapServer/2/query?where=APN+IN+%28%270001230000R%27%29&outFields=*&f=json';
const gisPage = ({ apn = PID, label = 707, assr = 0 } = {}) => ({ feature: { type: 'Feature', properties: { APN: apn, Label_Class: label, PARCELTYPE: 1, ASSR_ACRES: assr } }, source_url: GIS_URL });
const rollRow = (over = {}) => ({ attributes: { parcelNumber: PID, primaryParcelFlag: 'Y', isPrimary: 'Y', legalDesc: 'MAR-A-LAGO 2 PLAT BOOK 60 PAGE 45 UNIT 2138 BLDG 29    ',
  subdivision: 'MAR-A-LAGO 2                                      ', township: '20   ', range: '60   ', section_: '16   ', lot: '2138', block: '29', parcelArea: 0,
  ownerFullName: 'AN OLD OWNER', mailAddress1: '1 OLD ST', address: '3125 N BUFFALO DR', city: 'LAS VEGAS', zoning: 'CITY', ...over }, source_url: ROLL_URL });
// the extract row of 138-16-517-156 (22 Dec 2026), APN replaced
const extRow = (over = {}) => ({ attributes: { APN: PID, owner: 'BEAN STEPHANIE N', owner2: null, strno: 3125, strdir: 'N ', strname: 'BUFFALO', strtype: 'DR  ', strunit: 'UT 2138     ',
  subname: 'MAR-A-LAGO 2      ', STATELANDUSE: '21.170.C', CONSTYR: 1998, DOCNO: '20211130 00003270', DOCDATE: '2021-11-30', SALEPRICE: 232000, SALEDATE: '202111', LANDACRES: 0.0,
  LANDVAL: 17500, CEVAL: 137, IMPVAL: 27346, TOTVAL: 44983, EXMPTVAL: 0, FISCALYEAR: '2028', LYFISCALYEAR: '2027', LYLANDVAL: 18900, LYIMPVAL: 26719, LYCEVAL: 113, LYTOTVAL: 45619,
  LYEXMPTVAL: 0, MAIL_ADDRESS1: '3125 N BUFFALO DR  # 2138', ...over }, source_url: EXT_URL });
function clarkCaps({ propertyType = 'Condominium', legal = 'MAR-A-LAGO 2 PLAT BOOK 60 PAGE 45 UNIT 2138 BLDG 29', situs = '3125 N BUFFALO DR, LAS VEGAS, NV 89128', lot = false, sale = null } = {}) {
  const { recipe, caps: c } = atlasCaps({ unnormalized: situs });
  const g = c.atlas.records[0];
  g.entities.PR = { request_identifier: PID, property_type: propertyType, property_legal_description_text: legal };
  g.entities.T = { request_identifier: PID, property_building_amount: 22225, property_land_amount: 16450, tax_year: null };
  g.relationships.property_has_tax = ['PR', 'T'];
  g.seed.address.city_name = 'LAS VEGAS'; g.seed.address.state_code = 'NV'; g.seed.address.postal_code = '89128'; delete g.seed.address.county_name;
  if (sale) { g.entities.S = { request_identifier: PID, ownership_transfer_date: sale.date }; g.entities.D = { request_identifier: PID, instrument_number: sale.docno }; }
  else { delete g.entities.S; delete g.entities.D; delete g.relationships.property_has_sales_history; delete g.relationships.sales_history_has_deed; }
  if (lot) { g.entities.L = { request_identifier: PID, lot_area_sqft: 8712, lot_size_acre: 0.2 }; g.relationships.property_has_lot = ['PR', 'L']; }
  return { recipe, c };
}
const build = (opts, pages) => { const { recipe, c } = clarkCaps(opts); const stats = {}; return { g: buildGroup(recipe, c, PID, stats, null, clarkPages(pages, PID, stats)), stats }; };
// an address point of Accela/ACCELA_XAPO_POINTS (captured 1 Dec 2026), as add_pages.py writes it
const XAPO_REQ = { method: 'GET', url: 'https://maps.clarkcountynv.gov/arcgis/rest/services/Accela/ACCELA_XAPO_POINTS/MapServer/0/query', multiValueQueryString: { where: ['OBJECTID > 188000'], f: ['json'] } };
const pointRow = (over = {}) => ({ attributes: { OBJECTID: 188123, parcel: PID, addressStatus: 'A', houseNumberStart: '3125', unitStart: 'UT 2138', unitEnd: null, streetDirection: 'N', streetName: 'BUFFALO', streetSuffix: 'DR', city: 'LAS VEGAS', zip: '89128', ...over }, request: XAPO_REQ });
const pagesOf = ({ gis = gisPage(), roll = [rollRow()], ext = [extRow()], xapo = null } = {}) => ({
  ...(gis ? { gis: JSON.stringify(gis) } : {}), ...(roll ? { accela: JSON.stringify(roll) } : {}), ...(ext ? { assessor: JSON.stringify(ext) } : {}), ...(xapo ? { xapo: JSON.stringify(xapo) } : {}) });
const ent = (g, n) => (g.entities.find((e) => e.name === n) || {}).obj;
const linked = (g, from, type) => g.relationships.filter((r) => r.from === from && r.type === type).map((r) => ent(g, r.to));

test('situsUnit and clarkOwner read the extract as the Assessor writes it', () => {
  assert.equal(situsUnit('UT 2138     '), '2138'); assert.equal(situsUnit('103         '), '103'); assert.equal(situsUnit('# 4'), '4');
  assert.equal(situsUnit('            '), null); assert.equal(situsUnit(null), null);
  assert.deepEqual(clarkOwner('LAKE NORA ELIZABETH TRS'), { kind: 'person', last_name: 'Lake', first_name: 'Nora', middle_name: 'Elizabeth', suffix_name: null });
  assert.deepEqual(clarkOwner('NELL LIVING TRUST'), { kind: 'company', name: 'NELL LIVING TRUST' });
  assert.deepEqual(clarkOwner('SILVER STREAM PARTNERS L L C'), { kind: 'company', name: 'SILVER STREAM PARTNERS L L C' });
  assert.equal(clarkOwner('   '), null);
  const names = (l) => clarkOwners(l).map((o) => o.name || [o.first_name, o.middle_name, o.last_name].filter(Boolean).join(' '));
  assert.deepEqual(names('SCHROEDL ANTHONY B & NANCY'), ['Anthony B Schroedl', 'Nancy Schroedl']);
  assert.deepEqual(names('WILLIAMS ALAN BLAKE & BARRERA ARIANE MARIE'), ['Alan Blake Williams', 'Ariane Marie Barrera']);
  // a shared multi-word surname is the first owner's whole parsed last name
  assert.deepEqual(names('DE LA CRUZ JUAN & MARIA'), ['Juan De La Cruz', 'Maria De La Cruz']);
  assert.deepEqual(names('DE LEON ANA & JOSE L'), ['Ana De Leon', 'Jose L De Leon']);
  assert.deepEqual(names('RINECK FAMILY TRUST & RINECK RONALD L & BEVERLY J TRS'), ['RINECK FAMILY TRUST & RINECK RONALD L & BEVERLY J TRS']);
});

test('Clark pages: a condo gets the extract unit and the Condominium estate; two fiscal-year tax rows replace the published row', () => {
  const { g, stats } = build({}, pagesOf());
  assert.equal(ent(g, 'address_1').unit_identifier, '2138');
  assert.equal(ent(g, 'address_1').street_name, 'BUFFALO');
  assert.equal(stats.address_unit_from_county_situs, 1); assert.equal(stats.estate_condominium, 1);
  const p = ent(g, 'property_1');
  assert.equal(p.ownership_estate_type, 'Condominium'); assert.equal(p.subdivision, 'MAR-A-LAGO 2'); assert.equal(p.property_structure_built_year, 1998);
  // the property and the address also cite the extract
  assert.ok(linked(g, 'property_1', 'property_has_source_http_request').some((r) => r.url.endsWith('/GISMO/Address/MapServer/2/query')));
  assert.ok(linked(g, 'address_1', 'normalized_address_has_source_http_request').some((r) => r.url.endsWith('/GISMO/Address/MapServer/2/query')));
  assert.deepEqual(objs(g, 'tax_'), [
    { tax_year: 2028, property_land_amount: 17500, property_building_amount: 27483, property_assessed_value_amount: 44983, property_exemption_amount: 0,
      property_taxable_value_amount: 44983, period_start_date: '2027-07-01', period_end_date: '2028-06-30', monthly_tax_amount: null },
    { tax_year: 2027, property_land_amount: 18900, property_building_amount: 26832, property_assessed_value_amount: 45619, property_exemption_amount: 0,
      property_taxable_value_amount: 45619, period_start_date: '2026-07-01', period_end_date: '2027-06-30', monthly_tax_amount: null },
  ]);
  assert.equal(stats.tax_published_row_replaced, 1);
  // location from the roll row, citing the roll page
  assert.deepEqual({ ...ent(g, 'location') }, { township: '20', range: '60', section: '16', block: '29', lot: '2138' });
  assert.equal(linked(g, 'location', 'location_has_source_http_request')[0].multiValueQueryString.resultOffset[0], '188000');
});

test('Clark pages: owners from the extract when the published group has none, on the current owner\'s transfer', () => {
  // no published sale: a transfer dated DOCDATE with its deed, priced when SALEDATE is that month
  const { g, stats } = build({}, pagesOf());
  assert.deepEqual(objs(g, 'person_'), [{ first_name: 'Stephanie', last_name: 'Bean', middle_name: 'N', prefix_name: null, suffix_name: null, birth_date: null, us_citizenship_status: null, veteran_status: null }]);
  assert.deepEqual(objs(g, 'sales_history_'), [{ ownership_transfer_date: '2021-11-30', purchase_price_amount: 232000 }]);
  assert.deepEqual(objs(g, 'deed_'), [{ instrument_number: '20211130 00003270' }]);
  assert.equal(stats.owner_transfer_added, 1);
  // a later non-sale document (into a trust): dated, no price; owner2 is a second owner
  const trust = build({}, pagesOf({ ext: [extRow({ owner: 'NELL LIVING TRUST', owner2: 'LAKE NORA ELIZABETH TRS', DOCDATE: '2023-02-01', DOCNO: '20230201 00000001' })] })).g;
  assert.deepEqual(objs(trust, 'sales_history_'), [{ ownership_transfer_date: '2023-02-01' }]);
  assert.deepEqual(objs(trust, 'company_'), [{ name: 'NELL LIVING TRUST', sunbiz_document_number: null }]);
  assert.equal(objs(trust, 'person_')[0].last_name, 'Lake');
  // the published sale whose deed is the current owner's document gets the owners
  const pub = build({ sale: { date: '2021-11-30', docno: '20211130 00003270' } }, pagesOf());
  assert.equal(objs(pub.g, 'sales_history_').length, 1); assert.equal(pub.stats.owner_on_published_sale, 1);
  assert.ok(pub.g.relationships.some((r) => r.type === 'sales_history_has_person' && r.from === 'sales_history_1'));
});

test('Clark pages: a condo with no unit in any capture keeps its address without the estate; no address: estate written', () => {
  const held = build({}, pagesOf({ ext: [extRow({ strunit: '   ' })] }));
  assert.equal(ent(held.g, 'property_1').ownership_estate_type, undefined);
  assert.equal(ent(held.g, 'address_1').unit_identifier, null);
  assert.equal(held.stats.condo_estate_held_no_unit, 1);
  const none = build({ situs: null }, pagesOf({ ext: null }));
  assert.equal(ent(none.g, 'property_1').ownership_estate_type, 'Condominium');
  assert.equal(none.stats.estate_condominium_no_address, 1);
  // a unit of another street is not taken
  const other = build({}, pagesOf({ ext: [extRow({ strno: 9999 })] }));
  assert.equal(ent(other.g, 'address_1').unit_identifier, null); assert.equal(other.stats.condo_estate_held_no_unit, 1);
  // without the extract: Label_Class 707 still marks a condo, held for want of a unit
  const noExt = build({}, pagesOf({ ext: null }));
  assert.equal(noExt.stats.condo_estate_held_no_unit, 1);
  // a home that is no condo is untouched
  const home = build({ propertyType: 'LandParcel' }, pagesOf({ gis: gisPage({ label: 703 }), ext: [extRow({ STATELANDUSE: '20.110', strunit: '' })] }));
  assert.equal(ent(home.g, 'property_1').ownership_estate_type, undefined);
});

test('Clark pages: the Assessor extract or the address points alone still fill the group (no polygon, no roll)', () => {
  const extOnly = build({}, pagesOf({ gis: null, roll: null }));
  assert.equal(ent(extOnly.g, 'address_1').unit_identifier, '2138');
  assert.equal(ent(extOnly.g, 'property_1').ownership_estate_type, 'Condominium');
  assert.ok(extOnly.g.entities.some((e) => e.name.startsWith('tax_') && e.obj.tax_year === 2028));
  const pointsOnly = build({}, pagesOf({ gis: null, roll: null, ext: null, xapo: [pointRow()] }));
  assert.equal(ent(pointsOnly.g, 'address_1').unit_identifier, '2138');
});

test('Clark pages: a parcel Atlas published without a site address takes the county situs (extract, else one address point)', () => {
  // the extract's situs fields, cited by the extract's request; the address point gives the city
  const fromExt = build({ situs: null, propertyType: 'LandParcel' }, pagesOf({ gis: gisPage({ label: 703 }), ext: [extRow({ STATELANDUSE: '20.110', strno: 1405, strdir: null, strname: 'MANASSAS', strtype: 'RDG', strunit: null })],
    xapo: [pointRow({ houseNumberStart: '1405', streetDirection: '', streetName: 'MANASSAS', streetSuffix: 'RDG', unitStart: '', city: 'MESQUITE', zip: '' })] }));
  const a = ent(fromExt.g, 'address_1');
  assert.deepEqual([a.street_number, a.street_name, a.street_suffix_type, a.city_name, a.state_code], ['1405', 'MANASSAS', 'Rdg', 'MESQUITE', 'NV']);
  assert.ok(linked(fromExt.g, 'address_1', 'normalized_address_has_source_http_request').some((r) => r.url === EXT_URL || String(r.url).startsWith(EXT_URL.split('?')[0])));
  assert.equal(fromExt.stats.site_address_from_county_situs, 1);
  // the Seed's other fields stay on the site address
  assert.equal(a.postal_code, '89128');
  assert.ok(fromExt.g.relationships.some((r) => r.type === 'property_has_address' && r.to === 'address_1'));
  // no extract: the one active address point
  const fromPoint = build({ situs: null, propertyType: 'LandParcel' }, pagesOf({ ext: null, xapo: [pointRow({ houseNumberStart: '1130', streetDirection: '', streetName: 'DREAMCATCHER', streetSuffix: 'DR', unitStart: '', city: 'MESQUITE' })] }));
  assert.deepEqual([ent(fromPoint.g, 'address_1').street_number, ent(fromPoint.g, 'address_1').street_name], ['1130', 'DREAMCATCHER']);
  // two different situs among the address points: none is taken, no address is invented
  const two = build({ situs: null, propertyType: 'LandParcel' }, pagesOf({ ext: null, xapo: [pointRow({ unitStart: '' }), pointRow({ houseNumberStart: '9', streetName: 'OTHER', unitStart: '' })] }));
  assert.equal(ent(two.g, 'address_1'), undefined); assert.equal(two.stats.address_repair_reason_NO_SITE_ADDRESS, 1);
  // two units at one street address: none is taken; the same point twice is one situs
  const units = build({ situs: null, propertyType: 'LandParcel' }, pagesOf({ ext: null, xapo: [pointRow({ unitStart: '101' }), pointRow({ unitStart: '102' })] }));
  assert.equal(ent(units.g, 'address_1'), undefined);
  const dup = build({ situs: null, propertyType: 'LandParcel' }, pagesOf({ ext: null, xapo: [pointRow({ unitStart: '101' }), pointRow({ unitStart: '101' })] }));
  assert.equal(ent(dup.g, 'address_1').unit_identifier, '101');
  // a LandParcel whose county situs has house number 0 gets its address without a street number (option A)
  const zero = build({ situs: null, propertyType: 'LandParcel' }, pagesOf({ ext: [extRow({ STATELANDUSE: '12.000', strno: 0, strdir: null, strname: 'RANDON COLE', strtype: 'LN', strunit: null })] }));
  assert.deepEqual([ent(zero.g, 'address_1').street_number, ent(zero.g, 'address_1').street_name], [null, 'RANDON COLE']);
  // a published site address is never replaced by the county situs
  const kept = build({ propertyType: 'LandParcel' }, pagesOf({ ext: [extRow({ STATELANDUSE: '12.000', strno: 1, strname: 'ELSEWHERE', strtype: 'LN', strunit: null })] }));
  assert.equal(ent(kept.g, 'address_1').street_name, 'BUFFALO'); assert.equal(kept.stats.site_address_from_county_situs, undefined);
});

test('Clark pages: a published placeholder site address (no street) takes the county situs; a repairable one never does', () => {
  // Atlas published `0, NORTH LAS VEGAS, NV`: the shared rules cannot repair it, the extract has the parcel's situs
  const ph = build({ situs: '0, NORTH LAS VEGAS, NV', propertyType: 'SingleFamily' }, pagesOf({ gis: gisPage({ label: 703 }), ext: [extRow({ STATELANDUSE: '20.110', strno: 2200, strdir: null, strname: 'BASSLER', strtype: 'ST', strunit: null })] }));
  const a = ent(ph.g, 'address_1');
  assert.deepEqual([a.street_number, a.street_name, a.street_suffix_type, a.state_code], ['2200', 'BASSLER', 'St', 'NV']);
  assert.equal(ph.stats.site_address_from_county_situs_seed_unrepaired, 1);
  assert.ok(ph.g.relationships.some((r) => r.type === 'property_has_address' && r.to === 'address_1'));
  // placeholder and no situs in the pages: still no address, none invented
  const none = build({ situs: '0, NORTH LAS VEGAS, NV', propertyType: 'SingleFamily' }, pagesOf({ gis: gisPage({ label: 703 }), ext: [extRow({ STATELANDUSE: '20.110', strno: null, strdir: null, strname: null, strtype: null, strunit: null })] }));
  assert.equal(ent(none.g, 'address_1'), undefined); assert.equal(none.stats.site_address_from_county_situs_seed_unrepaired, undefined);
});

test('Clark pages: a situs unit needs the same direction and suffix, from an active address point', () => {
  // the published situs is 3125 N BUFFALO DR; a point on S BUFFALO DR or BUFFALO AVE gives no unit
  for (const over of [{ streetDirection: 'S' }, { streetSuffix: 'AVE' }]) {
    const r = build({}, pagesOf({ ext: [extRow({ strunit: '   ' })], xapo: [pointRow(over)] }));
    assert.equal(ent(r.g, 'address_1').unit_identifier, null, JSON.stringify(over));
  }
  const otherDir = build({}, pagesOf({ ext: [extRow({ strdir: 'S ' })] }));
  assert.equal(ent(otherDir.g, 'address_1').unit_identifier, null);
  // a retired address point gives no unit
  const retired = build({}, pagesOf({ ext: [extRow({ strunit: '   ' })], xapo: [pointRow({ addressStatus: 'R' })] }));
  assert.equal(ent(retired.g, 'address_1').unit_identifier, null);
});

test('Clark pages: the address point unit comes first; several units at one street address give none', () => {
  const { g, stats } = build({}, pagesOf({ ext: [extRow({ strunit: 'UT 9999' })], xapo: [pointRow()] }));
  assert.equal(ent(g, 'address_1').unit_identifier, '2138'); assert.equal(stats.estate_condominium, 1);
  assert.ok(linked(g, 'address_1', 'normalized_address_has_source_http_request').some((r) => r.url.endsWith('/ACCELA_XAPO_POINTS/MapServer/0/query')));
  // no extract: the address point alone gives the condo its unit and estate
  const pts = build({}, pagesOf({ ext: null, xapo: [pointRow(), pointRow({ houseNumberStart: '3127', unitStart: '' })] }));
  assert.equal(ent(pts.g, 'address_1').unit_identifier, '2138'); assert.equal(ent(pts.g, 'property_1').ownership_estate_type, 'Condominium');
  const many = build({}, pagesOf({ ext: null, xapo: [pointRow(), pointRow({ unitStart: 'UT 2139' })] }));
  assert.equal(many.stats.situs_units_several, 1); assert.equal(ent(many.g, 'address_1').unit_identifier, null);
  assert.equal(ent(many.g, 'property_1').ownership_estate_type, undefined);
});

test('Clark pages: lot from the extract acres, else the roll acres, only when the published group has none', () => {
  const opts = { propertyType: 'LandParcel', situs: '1 MAIN ST, LAS VEGAS, NV 89128' };
  const ext = (acres) => [extRow({ LANDACRES: acres, strno: 1, strname: 'MAIN', strunit: '', STATELANDUSE: '20.110' })];
  const { g, stats } = build(opts, pagesOf({ gis: gisPage({ label: 703 }), roll: [rollRow({ parcelArea: 0.25 })], ext: ext(0.22) }));
  const lot = ent(g, 'lot');
  assert.equal(lot.lot_size_acre, 0.22); assert.equal(lot.lot_area_sqft, 9583); assert.equal(lot.lot_type, 'LessThanOrEqualToOneQuarterAcre');
  assert.equal(lot.view, null); assert.equal(stats.lot_from_extract_acres, 1);
  assert.equal(linked(g, 'lot', 'lot_has_source_http_request')[0].url, 'https://maps.clarkcountynv.gov/arcgis/rest/services/GISMO/Address/MapServer/2/query');
  const roll = build(opts, pagesOf({ gis: gisPage({ label: 703 }), roll: [rollRow({ parcelArea: 1.5 })], ext: ext(0) }));
  assert.equal(ent(roll.g, 'lot').lot_size_acre, 1.5); assert.equal(ent(roll.g, 'lot').lot_type, 'GreaterThanOneQuarterAcre'); assert.equal(roll.stats.lot_from_roll_acres, 1);
  assert.equal(ent(build(opts, pagesOf({ roll: [rollRow({ parcelArea: 0 })], ext: ext(0) })).g, 'lot'), undefined);
  const kept = build({ ...opts, lot: true }, pagesOf({ ext: ext(0.22) })).g;
  assert.equal(ent(kept, 'lot_1').lot_size_acre, 0.2); assert.equal(ent(kept, 'lot'), undefined);
  // no pages: the published group alone, as before
  const { recipe, c } = clarkCaps(opts);
  const bare = buildGroup(recipe, c, PID, {});
  assert.equal(ent(bare, 'property_1').subdivision, undefined); assert.equal(ent(bare, 'lot'), undefined);
  assert.deepEqual(objs(bare, 'tax_'), [{ property_building_amount: 22225, property_land_amount: 16450, tax_year: null }]);
  assert.deepEqual(ent(bare, 'location'), { township: null, range: null, section: null, block: null });
});

test('Clark pages: a page for another parcel is refused; an unreadable page is counted and skipped; the roll owner is never written', () => {
  assert.throws(() => clarkPages({ gis: JSON.stringify(gisPage({ apn: '99999999999' })) }, PID), /is for 99999999999/);
  assert.throws(() => clarkPages({ accela: JSON.stringify([rollRow({ parcelNumber: '99999999999' })]) }, PID), /is for 99999999999/);
  assert.throws(() => clarkPages({ assessor: JSON.stringify([extRow({ APN: '99999999999' })]) }, PID), /is for 99999999999/);
  const stats = {};
  assert.deepEqual(clarkPages({ gis: '<html>', accela: '[]' }, PID, stats), { gis: null, roll: null, extract: null, points: [] });
  assert.throws(() => clarkPages({ xapo: JSON.stringify([pointRow({ parcel: '99999999999' })]) }, PID), /is for 99999999999/);
  assert.equal(stats.page_unreadable_gis, 1);
  const { g } = build({}, pagesOf({ ext: null }));
  assert.ok(!g.entities.some((e) => /^(person|company|mailing_address)/.test(e.name)));
});

test('handler: the listed gis, accela and assessor pages are read in a non-inline input too', async () => {
  const { recipe, c } = clarkCaps();
  const files = { recipe: JSON.stringify(recipe), atlas: JSON.stringify(c.atlas), ...pagesOf() };
  const calls = [];
  await handler({
    input: { parcel: { parcel_identifier: PID }, source_http_request: STATE_REQ, captures: { captures: Object.keys(files).map((name) => ({ name })) } },
    readCapture: async (n) => files[n],
    writeJson: async (n, o) => calls.push(['json', n, o]), writeRelationship: async (r) => calls.push(['rel', r.type]),
  });
  assert.equal(calls.find((x) => x[1] === 'address_1')[2].unit_identifier, '2138');
  assert.equal(calls.find((x) => x[1] === 'property_1')[2].ownership_estate_type, 'Condominium');
});

test('the address-repair block is the synced master', () => {
  const text = readFileSync(path.join(import.meta.dirname, '..', 'handler.js'), 'utf8');
  assert.equal(withBlock(text), text);
});
