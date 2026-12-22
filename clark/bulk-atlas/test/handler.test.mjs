// node --test clark/bulk-atlas/test/*.test.mjs
// The generic bulk/test/handler.test.mjs suite, run on Clark's copy of the handler, with the lexicon #238 and option A
// cases, the inline-captures input and the address-repair block check.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { buildGroup, clarkPages, handler, legalUnit, owner, parseRoll, parseSales, startsWithHouseNumber, transformRows } from '../handler.js';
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

test('handler: reads the captures, writes entities then relationships, never the Seed; refuses another parcel\'s capture', async () => {
  const c = caps({ sales: [saleLine({ book: '1234', page: '56', date: '03/01/2019', price: '5000' })], roll26: [rollLine()] });
  const calls = [];
  const ctx = (input, cc) => ({
    input, readCapture: async (n) => JSON.stringify(cc[n]),
    writeJson: async (n) => calls.push(['json', n]), writeRelationship: async (r) => calls.push(['rel', r.type]),
  });
  await handler(ctx({ parcel: { parcel_identifier: PID }, address: {}, source_http_request: STATE_REQ, captures: { captures: Object.keys(c).map((name) => ({ name })) } }, c));
  const firstRel = calls.findIndex((x) => x[0] === 'rel');
  assert.ok(firstRel > 0 && calls.slice(firstRel).every((x) => x[0] === 'rel'));
  assert.ok(!calls.some((x) => x[1] === 'parcel' || x[1] === 'address'));
  assert.ok(calls.some((x) => x[1] === 'source_http_request_1'));
  assert.ok(calls.some((x) => x[1] === 'parcel_has_source_http_request') && !calls.some((x) => x[1] === 'address_has_source_http_request'));
  assert.ok(calls.some((x) => x[1] === 'property_has_location') && calls.some((x) => x[1] === 'normalized_address_has_source_http_request'));
  await assert.rejects(handler(ctx({ parcel: { parcel_identifier: 'OTHER' }, captures: { captures: Object.keys(c).map((name) => ({ name })) } }, c)), /is for/);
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

// Clark source pages: captures/gis.html (AssessorMapv2 polygon feature) and captures/accela.html (AccelaPoints roll rows)
const GIS_URL = 'https://maps.clarkcountynv.gov/arcgis/rest/services/GISMO/AssessorMapv2/FeatureServer/1/query?where=1%3D1&resultOffset=668000&f=geojson';
const ROLL_URL = 'https://maps.clarkcountynv.gov/arcgis/rest/services/Accela/AccelaPoints/MapServer/0/query?where=1%3D1&resultOffset=188000&f=json';
const gisPage = ({ apn = PID, label = 707, assr = 0 } = {}) => ({ feature: { type: 'Feature', properties: { APN: apn, Label_Class: label, PARCELTYPE: 1, ASSR_ACRES: assr } }, source_url: GIS_URL });
const rollRow = (over = {}) => ({ attributes: { parcelNumber: PID, primaryParcelFlag: 'Y', isPrimary: 'Y', legalDesc: 'MAR-A-LAGO 2 PLAT BOOK 60 PAGE 45 UNIT 2138 BLDG 29    ',
  subdivision: 'MAR-A-LAGO 2                                      ', township: '20   ', range: '60   ', section_: '16   ', lot: '2138', block: '29', parcelArea: 0,
  ownerFullName: 'AN OLD OWNER', mailAddress1: '1 OLD ST', address: '3125 N BUFFALO DR', city: 'LAS VEGAS', zoning: 'CITY', ...over }, source_url: ROLL_URL });
function clarkCaps({ propertyType = 'Condominium', legal = 'MAR-A-LAGO 2 PLAT BOOK 60 PAGE 45 UNIT 2138 BLDG 29', situs = '3125 N BUFFALO DR, LAS VEGAS, NV 89128', lot = false } = {}) {
  const { recipe, caps: c } = atlasCaps({ unnormalized: situs });
  const g = c.atlas.records[0];
  g.entities.PR = { request_identifier: PID, property_type: propertyType, property_legal_description_text: legal };
  g.seed.address.city_name = 'LAS VEGAS'; g.seed.address.state_code = 'NV'; g.seed.address.postal_code = '89128'; delete g.seed.address.county_name;
  if (lot) { g.entities.L = { request_identifier: PID, lot_area_sqft: 8712, lot_size_acre: 0.2 }; g.relationships.property_has_lot = ['PR', 'L']; }
  return { recipe, c };
}
const build = (opts, pages) => { const { recipe, c } = clarkCaps(opts); const stats = {}; return { g: buildGroup(recipe, c, PID, stats, null, clarkPages(pages, PID, stats)), stats }; };
const ent = (g, n) => (g.entities.find((e) => e.name === n) || {}).obj;

test('legalUnit: UNIT after the subdivision or plat reference; a subdivision named UNIT n is not the unit; LOT is flagged', () => {
  assert.deepEqual(legalUnit('MAR-A-LAGO 2 PLAT BOOK 60 PAGE 45 UNIT 2138 BLDG 29', 'MAR-A-LAGO 2'), { unit: '2138', from: 'UNIT' });
  assert.deepEqual(legalUnit('OWENS CONDO UNIT 4 PLAT BOOK 60 PAGE 68 UNIT 5 BLDG 170', 'OWENS CONDO UNIT 4'), { unit: '5', from: 'UNIT' });
  assert.deepEqual(legalUnit('OWENS CONDO UNIT 4 PLAT BOOK 60 PAGE 68 UNIT 5 BLDG 170'), { unit: '5', from: 'UNIT' });
  assert.deepEqual(legalUnit('DESERT SHADOW CONDO PLAT BOOK 136 PAGE 81 UNIT G4 BLDG D'), { unit: 'G4', from: 'UNIT' });
  assert.deepEqual(legalUnit('SILVER STREAM PLAT BOOK 37 PAGE 38 LOT 11 BLOCK 6', 'SILVER STREAM'), { unit: '11', from: 'LOT' });
  assert.equal(legalUnit('SUNRISE VALLEY UNIT 2 PLAT BOOK 12 PAGE 3', 'SUNRISE VALLEY UNIT 2'), null);
  assert.equal(legalUnit('PARCEL MAP FILE 109 PAGE 1 LOT A'.replace(' PAGE 1 LOT A', '')), null);
  assert.equal(legalUnit(null), null);
});

test('Clark pages: a condo unit gets the Condominium estate and its legal-description unit in address_1', () => {
  const { g, stats } = build({}, { gis: JSON.stringify(gisPage()), accela: JSON.stringify([rollRow()]) });
  assert.equal(ent(g, 'property_1').ownership_estate_type, 'Condominium');
  assert.equal(ent(g, 'property_1').subdivision, 'MAR-A-LAGO 2');
  assert.equal(ent(g, 'address_1').unit_identifier, '2138');
  assert.equal(ent(g, 'address_1').street_name, 'BUFFALO');
  assert.equal(stats.address_unit_from_legal_UNIT, 1);
  assert.ok(g.relationships.some((r) => r.type === 'property_has_address'));
  // location from the roll row, citing the roll page
  assert.deepEqual({ ...ent(g, 'location') }, { township: '20', range: '60', section: '16', block: '29', lot: '2138' });
  const locReq = g.relationships.find((r) => r.from === 'location' && r.type === 'location_has_source_http_request');
  assert.equal(ent(g, locReq.to).multiValueQueryString.resultOffset[0], '188000');
  // the roll's stale owner and mailing fields are never written
  assert.ok(!g.entities.some((e) => /^(person|company|mailing_address)/.test(e.name)));
});

test('Clark pages: an older condo plat names the unit LOT n; LOT is not a unit for a non-condo', () => {
  const legal = 'SILVER STREAM PLAT BOOK 37 PAGE 38 LOT 11 BLOCK 6';
  const row = rollRow({ legalDesc: legal, subdivision: 'SILVER STREAM', lot: '11', block: '6' });
  const { g, stats } = build({ legal, situs: '5845 W ROCHELLE AVE, LAS VEGAS, NV 89103' }, { gis: JSON.stringify(gisPage()), accela: JSON.stringify([row]) });
  assert.equal(ent(g, 'address_1').unit_identifier, '11');
  assert.equal(stats.address_unit_from_legal_LOT, 1);
  const land = build({ propertyType: 'LandParcel', legal, situs: '5845 W ROCHELLE AVE, LAS VEGAS, NV 89103' }, { gis: JSON.stringify(gisPage({ label: 703 })), accela: JSON.stringify([row]) });
  assert.equal(ent(land.g, 'property_1').ownership_estate_type, undefined);
  assert.equal(ent(land.g, 'address_1').unit_identifier, null);
});

test('Clark pages: Label_Class 707 marks a condo even when the published type is not Condominium; no unit found leaves no address', () => {
  const row = rollRow({ legalDesc: 'SOME CONDO PLAT BOOK 1 PAGE 2', subdivision: 'SOME CONDO' });
  const { g, stats } = build({ propertyType: 'Unit', legal: 'SOME CONDO PLAT BOOK 1 PAGE 2' }, { gis: JSON.stringify(gisPage({ label: 707 })), accela: JSON.stringify([row]) });
  assert.equal(ent(g, 'property_1').ownership_estate_type, 'Condominium');
  assert.equal(stats.address_repair_reason_UNIT_REQUIRED_NOT_FOUND, 1);
  assert.ok(!g.relationships.some((r) => r.type === 'property_has_address'));
});

test('Clark pages: lot from the roll acres only when the published group has none; nothing from pages that are absent', () => {
  const pages = (area) => ({ gis: JSON.stringify(gisPage({ label: 703 })), accela: JSON.stringify([rollRow({ parcelArea: area, legalDesc: 'X PLAT BOOK 1 PAGE 2 LOT 3', subdivision: 'X' })]) });
  const opts = { propertyType: 'LandParcel', legal: 'X PLAT BOOK 1 PAGE 2 LOT 3', situs: '1 MAIN ST, LAS VEGAS, NV 89128' };
  const { g, stats } = build(opts, pages(0.22));
  const lot = ent(g, 'lot');
  assert.equal(lot.lot_size_acre, 0.22); assert.equal(lot.lot_area_sqft, 9583); assert.equal(lot.lot_type, 'LessThanOrEqualToOneQuarterAcre');
  assert.equal(lot.view, null); assert.equal(stats.lot_from_roll_acres, 1);
  const lotReq = g.relationships.find((r) => r.from === 'lot' && r.type === 'lot_has_source_http_request');
  assert.equal(ent(g, lotReq.to).url, 'https://maps.clarkcountynv.gov/arcgis/rest/services/Accela/AccelaPoints/MapServer/0/query');
  assert.equal(ent(build(opts, pages(0)).g, 'lot'), undefined);
  const kept = build({ ...opts, lot: true }, pages(0.22)).g;
  assert.equal(ent(kept, 'lot_1').lot_size_acre, 0.2); assert.equal(ent(kept, 'lot'), undefined);
  // no pages: the published group alone, as before
  const { recipe, c } = clarkCaps(opts);
  const bare = buildGroup(recipe, c, PID, {});
  assert.equal(ent(bare, 'property_1').subdivision, undefined); assert.equal(ent(bare, 'lot'), undefined);
  assert.deepEqual(ent(bare, 'location'), { township: null, range: null, section: null, block: null });
});

test('Clark pages: a page for another parcel is refused; an unreadable page is counted and skipped', () => {
  assert.throws(() => clarkPages({ gis: JSON.stringify(gisPage({ apn: '99999999999' })) }, PID), /is for 99999999999/);
  assert.throws(() => clarkPages({ accela: JSON.stringify([rollRow({ parcelNumber: '99999999999' })]) }, PID), /is for 99999999999/);
  const stats = {};
  assert.deepEqual(clarkPages({ gis: '<html>', accela: '[]' }, PID, stats), { gis: null, roll: null });
  assert.equal(stats.page_unreadable_gis, 1);
});

test('the address-repair block is the synced master', () => {
  const text = readFileSync(path.join(import.meta.dirname, '..', 'handler.js'), 'utf8');
  assert.equal(withBlock(text), text);
});
