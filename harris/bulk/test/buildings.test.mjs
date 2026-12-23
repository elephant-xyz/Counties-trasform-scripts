// node --test harris/bulk/test/*.test.mjs
// Building detail (hcad-building-land capture: HCAD Real_building_land.zip). Synthetic fixtures only.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { gzipSync } from 'node:zlib';
import { buildGroup, buildingsOf, handler, BUILDINGS, SOURCE } from '../handler.js';
import { split } from '../split.mjs';

const REQ = { method: 'GET', url: 'https://download.hcad.org/data/CAMA/2026/Real_acct_owner.zip' };
const BL = { method: 'GET', url: 'https://download.hcad.org/data/CAMA/2026/Real_building_land.zip' };
const ID = '0999990000001';
const HEAD = 'acct yr mailto str_num str str_sfx str_unit site_addr_1 site_addr_2 site_addr_3 state_class yr_impr bld_ar land_ar acreage land_val bld_val ag_val assessed_val tot_mkt_val tot_rcn_val prior_land_val prior_bld_val prior_ag_val prior_tot_mkt_val lgl_1 lgl_2 lgl_3 lgl_4 jurs'.split(' ');
const acct = (over = {}) => Object.assign(Object.fromEntries(HEAD.map((h) => [h, ' '])), {
  acct: `${ID}            `, yr: '2026', str_num: '100', str: 'SAMPLE', str_sfx: 'ST', site_addr_1: '100 SAMPLE ST',
  site_addr_2: 'HOUSTON', site_addr_3: '77002', state_class: 'A1', yr_impr: '2004', bld_ar: '2500', land_ar: '6000', acreage: '0.1377', land_val: '50000',
  bld_val: '150000', assessed_val: '190000', tot_mkt_val: '200000', lgl_1: 'LT 1 BLK 2', jurs: '061',
}, over);
const cap = () => ({ parcel_identifier: ID, source: { request: REQ, captured_at: '2026-12-18T07:11:25.000Z' },
  records: { real_acct: [acct()], permits: [], parcel_tieback: [], jurisdictions: [{ Code: '061', Description: 'CITY OF HOUSTON' }] } });
const res = (bld_num, over = {}) => ({ acct: `${ID}            `, property_use_cd: 'A1', bld_num, structure_dscr: 'Residential', dscr: 'Good', date_erected: '2004', heat_ar: '2537', ...over });
const other = (bld_num, over = {}) => ({ acct: `${ID}            `, property_use_cd: 'F1', bld_num, structure_dscr: 'Masonry Bearing', date_erected: '1990', heat_ar: '0', ...over });
const el = (bld_num, type, category_dscr) => ({ acct: ID, bld_num, code: '1', adj: '0', type: `${type} `, type_dscr: 'x', category_dscr, dor_cd: 'A1' });
const fx = (bld_num, type, units) => ({ acct: ID, bld_num, type: `${type} `, type_dscr: 'x', units });
const xf = (cd, count = '1') => ({ acct: ID, bld_num: '0', count, grade: '4', cd: `${cd}  `, s_dscr: 'x', l_dscr: 'x', cat: 'PL', dscr: 'x', note: ' ', uts: '1' });
const bcap = (records, id = ID) => ({ parcel_identifier: id, source: { request: BL, captured_at: '2026-12-22T13:24:01.000Z' },
  records: { building_res: [], building_other: [], structural_elem1: [], structural_elem2: [], fixtures: [], extra_features: [], ...records } });
const house = () => bcap({
  building_res: [res('1')],
  structural_elem1: [el('1', 'FND', 'Slab'), el('1', 'XWR', 'Brick / Veneer'), el('1', 'HAC', 'Central Heat/AC'), el('1', 'CDU', 'Average')],
  fixtures: [fx('1', 'RMB', '3.00'), fx('1', 'RMF', '2.00'), fx('1', 'RMH', '1.00'), fx('1', 'RMT', '8.00'), fx('1', 'STC', '2.00')],
  extra_features: [xf('RRP5'), xf('RRG1'), xf('RSP1'), xf('CPA1'), xf('RRS1', '2')],
});
const byName = (g) => Object.fromEntries(g.entities.map((e) => [e.name, e.obj]));
const rels = (g, type) => g.relationships.filter((r) => r.type === type).map((r) => [r.from, r.to]);

test('buildingsOf: exact element values only; rooms one per unit; site features and solar from extra_features', () => {
  const stats = {};
  const b = buildingsOf(bcap({
    building_res: [res('1')],
    structural_elem1: [el('1', 'FND', 'Piers 8 ft or Greater'), el('1', 'XWR', 'Frame / Concrete Blk'), el('1', 'HAC', 'Central Heat')],
    fixtures: [fx('1', 'RMB', '2.50'), fx('1', 'RMF', '1.00'), fx('9', 'RMB', '1.00')],
    extra_features: [xf('RRP9'), xf('CPA1')],
  }), ID, stats);
  assert.equal(b.buildings.length, 1);
  assert.deepEqual(b.buildings[0].structure, { foundation_type: 'Pier and Beam' }); // the mixed wall stays null
  assert.deepEqual(b.buildings[0].utility, { heating_system_type: 'Central' });
  assert.deepEqual(b.buildings[0].rooms.map((r) => r.type), ['Full Bathroom']); // 2.50 bedrooms is not a count
  assert.deepEqual(b.extras.map((x) => [x.type, x.fields]), [['Hot Tub / Spa Area', { spa_type: 'Heated' }]]);
  assert.equal(b.solar, null);
  assert.deepEqual(stats, { element_not_mapped_XWR: 1, fixture_units_not_a_count_RMB: 1, fixture_building_unknown: 1, buildings: 1 });
  assert.throws(() => buildingsOf(bcap({ building_res: [res('1', { acct: '0999990000002' })] }), ID), /building_res row for account/);
  // HCAD's count is the account's number of extra_features rows (89 rows, each count 89): one layout per row, not 30 each
  const many = buildingsOf(bcap({ extra_features: [xf('CRP1', '3'), xf('CRP3', '3'), xf('CSC1', '3')] }), ID);
  assert.deepEqual(many.extras.map((x) => x.type), ['Open Porch', 'Open Porch', 'Outdoor Pool']);
});

test('buildGroup: one building -> property structure, utility, rooms; site layouts; citing Real_building_land.zip', () => {
  const seedLink = { names: ['parcel'], request: REQ };
  const plain = buildGroup(cap(), ID, {}, seedLink);
  const g = buildGroup(cap(), ID, {}, seedLink, null, null, null, house());
  const e = byName(g);
  assert.equal(e.structure.foundation_type, 'Slab on Grade');
  assert.equal(e.structure.exterior_wall_material_primary, 'Brick');
  assert.equal(e.structure.number_of_stories, 2);
  assert.equal(e.structure.number_of_buildings, 1);
  assert.equal(e.structure.roof_covering_material, null); // HCAD gives no roof
  assert.deepEqual([e.utility.heating_system_type, e.utility.cooling_system_type, e.utility.solar_panel_present, e.utility.solar_panel_type],
    ['Central', 'CentralAir', true, 'Photovoltaic']);
  assert.deepEqual(rels(g, 'property_has_structure'), [['property', 'structure']]);
  assert.deepEqual(rels(g, 'property_has_utility'), [['property', 'utility']]);
  const layouts = g.entities.filter((x) => x.name.startsWith('layout_')).map((x) => [x.obj.space_type, x.obj.space_type_index, x.obj.is_exterior, x.obj.pool_type]);
  assert.deepEqual(layouts, [['Bedroom', '1', false, null], ['Bedroom', '2', false, null], ['Bedroom', '3', false, null], ['Full Bathroom', '1', false, null],
    ['Full Bathroom', '2', false, null], ['Half Bathroom / Powder Room', '1', false, null], ['Outdoor Pool', '1', true, 'Concrete'],
    ['Detached Garage', '1', true, null], ['Shed', '1', true, null]]); // one per extra_features row: count is not repeated
  assert.equal(rels(g, 'property_has_layout').length, 9);
  const bl = g.entities.find((x) => x.name.startsWith('source_http_request_') && x.obj.url === BL.url).name;
  assert.deepEqual([...new Set(rels(g, 'structure_has_source_http_request').map((r) => r[1]))], [bl]);
  assert.equal(rels(g, 'layout_has_source_http_request').length, 9);
  const strip = (x) => ({ entities: x.entities.filter((v) => !/^(structure|utility|layout)/.test(v.name) && !v.name.startsWith('source_http_request')),
    relationships: x.relationships.filter((r) => !/(structure|utility|layout|source_http_request)/.test(r.type)) });
  assert.deepEqual(strip(g), strip(plain));
});

test('buildGroup: several buildings -> Building layouts, each with its structure, utility and rooms', () => {
  const g = buildGroup(cap(), ID, {}, null, null, null, null, bcap({
    building_res: [res('1')], building_other: [other('2')],
    structural_elem1: [el('1', 'FND', 'Crawl Space'), el('1', 'HAC', 'Central Heat/AC')],
    structural_elem2: [el('2', 'XWC', 'Concr Block'), el('2', 'CLG', 'Central / Forced'), el('1', 'XWC', 'Concr Block')], // elem2 bld 1 is no residential element
    fixtures: [fx('1', 'RMB', '2.00')],
    extra_features: [xf('RSP1')],
  }));
  const e = byName(g);
  assert.deepEqual([e.layout_1.space_type, e.layout_1.building_number, e.layout_1.built_year, e.layout_1.heated_area_sq_ft], ['Building', 1, 2004, 2537]);
  assert.deepEqual([e.layout_4.space_type, e.layout_4.building_number, e.layout_4.built_year, e.layout_4.heated_area_sq_ft], ['Building', 2, 1990, undefined]);
  assert.deepEqual([e.layout_2.space_type, e.layout_2.space_type_index, e.layout_2.building_number], ['Bedroom', '1.1', 1]);
  assert.equal(e.structure_1.foundation_type, 'Crawl Space');
  assert.equal(e.structure_1.exterior_wall_material_primary, null);
  assert.equal(e.structure_2.exterior_wall_material_primary, 'Concrete Block');
  assert.deepEqual(rels(g, 'layout_has_structure'), [['layout_1', 'structure_1'], ['layout_4', 'structure_2']]);
  assert.deepEqual(rels(g, 'layout_has_utility'), [['layout_1', 'utility_1'], ['layout_4', 'utility_2']]);
  assert.deepEqual(rels(g, 'layout_has_layout'), [['layout_1', 'layout_2'], ['layout_1', 'layout_3']]);
  assert.equal(e.utility.solar_panel_present, true);
  assert.deepEqual(rels(g, 'property_has_utility'), [['property', 'utility']]);
  assert.ok(!g.relationships.some((r) => r.type === 'property_has_structure'));
});

test('mapped work: building fields are recorded from their rows in the hcad-building-land capture', () => {
  const calls = [];
  buildGroup(cap(), ID, {}, null, (capture, keys, o) => calls.push({ capture, keys: keys.join('.'), ...o }), null, null, house());
  const got = calls.filter((c) => c.capture === BUILDINGS && c.entity === 'structure').map((c) => `${c.field} <- ${c.keys}`);
  assert.deepEqual(got, ['foundation_type <- records.structural_elem1.0.type', 'foundation_type <- records.structural_elem1.0.category_dscr',
    'exterior_wall_material_primary <- records.structural_elem1.1.type', 'exterior_wall_material_primary <- records.structural_elem1.1.category_dscr',
    'number_of_stories <- records.fixtures.4.units']);
});

test('handler: reads hcad-building-land when captures.json lists it', async () => {
  const run = async (listed, b) => {
    const written = [];
    await handler({
      input: { parcel: { parcel_identifier: ID }, source_http_request: REQ, captures: { captures: listed.map((name) => ({ name, path: `captures/${name}.json` })) } },
      readCapture: async (n) => JSON.stringify(n === BUILDINGS ? b : cap()),
      writeJson: async (n) => { written.push(n); }, writeRelationship: async () => {},
    });
    return written;
  };
  assert.ok((await run([SOURCE, BUILDINGS], house())).includes('structure'));
  assert.ok(!(await run([SOURCE])).includes('structure'));
  await assert.rejects(run([SOURCE, BUILDINGS], bcap({}, '0999990000002')), /hcad-building-land is for/);
});

test('split: hcad-building-land joins each account\'s building rows; a row cut by a line break is rejoined; checks the receipt', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'harris-split-bld-'));
  const sha = (b) => createHash('sha256').update(b).digest('hex');
  const tsvRows = (head, objs) => `${[head.join('\t'), ...objs.map((o) => head.map((h) => o[h]).join('\t'))].join('\r\n')}\r\n`;
  const writeCapture = (d, files, receipt) => {
    mkdirSync(d, { recursive: true });
    for (const [n, b] of Object.entries(files)) writeFileSync(path.join(d, n), b);
    writeFileSync(path.join(d, 'receipt.json'), JSON.stringify(receipt));
  };
  const second = '0999990000002';
  const acctFiles = {
    'real_acct.txt.gz': gzipSync(`${[HEAD.join('\t'), ...[acct(), acct({ acct: second })].map((o) => HEAD.map((h) => o[h]).join('\t'))].join('\n')}\n`),
    'hcad-permits.txt.gz': gzipSync('acct\tid\tagency_id\tpermit_type\tissue_date\n'),
    'parcel_tieback.txt.gz': gzipSync('acct\ttp\tdscr\trelated_acct\tpct\n'),
    'desc_r_12_real_jurisdictions.txt': Buffer.from('Code\tDescription\r\n061\tCITY OF HOUSTON\r\n', 'latin1'),
  };
  const acctDir = path.join(dir, 'acct');
  writeCapture(acctDir, acctFiles, { source: SOURCE, state: 'tx', county: 'harris', kind: 'bulk', captureId: 'a', capturedAt: '2026-12-18T07:11:25.000Z', request: REQ,
    files: Object.entries(acctFiles).map(([name, b]) => ({ name, bytes: b.length, sha256: sha(b) })) });
  const RES = ['acct', 'property_use_cd', 'bld_num', 'structure_dscr', 'dscr', 'date_erected', 'heat_ar'];
  const EL = ['acct', 'bld_num', 'code', 'adj', 'type', 'type_dscr', 'category_dscr', 'dor_cd'];
  const FX = ['acct', 'bld_num', 'type', 'type_dscr', 'units'];
  const XF = ['acct', 'bld_num', 'count', 'grade', 'cd', 's_dscr', 'l_dscr', 'cat', 'dscr', 'note', 'uts'];
  // a tank row whose l_dscr ends in a line break, as in HCAD's file
  const xfText = tsvRows(XF, [xf('RRP5')]) + `${ID}\t0\t1\t4\tCKGK\tTank\tTanks - 30,000 Gal\r\n\tMS\tMiscellaneous\t \t1.00\r\n`;
  const bFiles = {
    'Real_building_land.zip': Buffer.from('not really a zip'),
    'building_res.txt.gz': gzipSync(tsvRows(RES, [res('1')])),
    'building_other.txt.gz': gzipSync(tsvRows(RES, [])),
    'structural_elem1.txt.gz': gzipSync(tsvRows(EL, [el('1', 'FND', 'Slab'), el('0999990000009', 'FND', 'Slab')].map((r, i) => (i ? { ...r, acct: '0999990000009', bld_num: '1' } : r)))),
    'structural_elem2.txt.gz': gzipSync(tsvRows(EL, [])),
    'fixtures.txt.gz': gzipSync(tsvRows(FX, [fx('1', 'RMB', '3.00')])),
    'extra_features.txt.gz': gzipSync(xfText),
  };
  const bDir = path.join(dir, 'bld');
  writeCapture(bDir, bFiles, { source: BUILDINGS, state: 'tx', county: 'harris', kind: 'bulk', captureId: 'b', capturedAt: '2026-12-22T13:24:01.000Z', archivedAt: '2026-12-22T13:40:00.000Z',
    request: BL, files: Object.entries(bFiles).map(([name, b]) => ({ name, bytes: b.length, sha256: sha(b) })) });
  const out = path.join(dir, 'o1');
  const r = await split({ sources: { [SOURCE]: acctDir, [BUILDINGS]: bDir }, out, buckets: 4 });
  assert.equal(r.stats.parcels_written, 2);
  assert.equal(r.stats.accounts_with_building_rows, 1);
  assert.equal(r.stats.orphan_building_accounts, 1);
  assert.equal(r.stats.extra_features_rows, 2);
  assert.equal(r.buildings.prepare_key, 'prepare/tx/harris/hcad-building-land/bulk/b/');
  const read = (id, name) => execFileSync('unzip', ['-p', path.join(out, `${id}.zip`), name], { encoding: 'utf8' });
  const c = JSON.parse(read(ID, `captures/${BUILDINGS}.json`));
  assert.equal(c.records.building_res.length, 1);
  assert.deepEqual(c.records.extra_features.map((x) => x.l_dscr), ['x', 'Tanks - 30,000 Gal\r\n']);
  assert.equal(c.records.extra_features[1].cat, 'MS');
  assert.deepEqual(JSON.parse(read(ID, 'captures.json')).captures.map((x) => x.name), [SOURCE, BUILDINGS]);
  assert.ok(!JSON.parse(read(second, 'captures.json')).captures.some((x) => x.name === BUILDINGS));
  writeFileSync(path.join(bDir, 'fixtures.txt.gz'), gzipSync('changed'));
  await assert.rejects(split({ sources: { [SOURCE]: acctDir, [BUILDINGS]: bDir }, out: path.join(dir, 'o2'), buckets: 4 }), /sha256/);
});
