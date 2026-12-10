// node --test duval/bulk/test/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { structuresOf, utilitiesOf, layoutsOf, buildingGroup } from '../handler.js';

const P = 'TEST000001R';
const REQ = { method: 'GET', url: 'https://example.test/roll.zip', multiValueQueryString: {} };
const base = { source_http_request: REQ };
const bldg = (n, code = '0101', desc = 'SFR 1 STORY', heated = 1500) => `00005|${P}|${n}|${code}|${desc}|01|4|03|1990|1990|1.00|100000|${heated}`;
const el = (n, code, v, detail, share = '1.00') => `00006|${P}|${n}|${code}|${v}|${detail}|${share}`;
const attr = (n, code, label, v) => `00007|${P}|${n}|${code}|${label}|${v}`;
const area = (n, code, desc, gross, eff, heated) => `00008|${P}|${n}|${code}|${desc}|${gross}|${eff}|${heated}`;
const xf = (n, code, desc, len, wid, units) => `00011|${P}|${n}|${code}|${desc}|3|${len}|${wid}|${units}|10.00|2000|2000|1000`;
const house = (n = 1, code = '0101', desc = 'SFR 1 STORY') => [
  bldg(n, code, desc),
  el(n, 'EW', '20', '20 Face Brick'), el(n, 'EW', '8', '8 Horizontal Lap'), el(n, 'RS', '3', '3 Gable or Hip'),
  el(n, 'RC', '3', '3 Asph/Comp Shng'), el(n, 'IW', '5', '5 Drywall'), el(n, 'IF', '14', '14 Carpet', '0.75'),
  el(n, 'IF', '11', '11 Cer Clay Tile', '0.25'), el(n, 'HF', '4', '4 Electric'), el(n, 'HT', '4', '4 Forced-Ducted'),
  el(n, 'AC', '3', '3 Central'), el(n, 'FR', '4', '4 D-Wood Frame'),
  attr(n, 'SH', 'Stories', '2.00'), attr(n, 'BR', 'Bedrooms', '3.00'), attr(n, 'BT', 'Baths', '2.50'), attr(n, 'WH', 'Avg Story Height', '9.00'),
  area(n, 'BAS', 'Base Area', 1000, 1000, 1000), area(n, 'FUA', 'Finished upper story 1', 500, 475, 500), area(n, 'FGR', 'Finished Garage', 400, 200, 0),
];

test('structure: page rules on roll element rows, every field present', () => {
  const [s] = structuresOf(house(), base);
  assert.deepEqual(s.source_http_request, REQ); // the request of base (buildGroup links it, lexicon #225)
  assert.equal(s.exterior_wall_material_primary, 'Brick');
  assert.equal(s.exterior_wall_material_secondary, 'Wood Trim'); // Horizontal Lap -> Fiber Cement Siding -> Wood Trim
  assert.equal(s.roof_design_type, 'Combination');
  assert.equal(s.roof_covering_material, 'Architectural Asphalt Shingle');
  assert.equal(s.roof_material_type, 'Composition');
  assert.equal(s.interior_wall_surface_material_primary, 'Drywall');
  assert.equal(s.flooring_material_primary, 'Carpet');
  assert.equal(s.flooring_material_secondary, 'Ceramic Tile');
  assert.equal(s.primary_framing_material, 'Wood Frame');
  assert.equal(s.finished_base_area, 1000);
  assert.equal(s.finished_upper_story_area, 500);
  assert.equal(s.number_of_stories, 2);
  assert.equal(s.ceiling_height_average, 9);
  assert.equal(s.number_of_buildings, 1);
  assert.equal(s.attachment_type, null);
  assert.equal(s.roof_date, null);
  assert.ok('window_screen_material' in s && s.window_screen_material === null);
  assert.equal(Object.keys(s).length, 63); // 62 page fields + source_http_request (no request_identifier since lexicon #225)
});

test('structure: townhouse is Attached; Sheet Vinyl is dropped like the page; a building without elements gets no record', () => {
  const lines = [...house(1, '0105', 'TOWNHOUSE'), bldg(2, '4808', 'UTILITY BLDG', 0)];
  const ss = structuresOf(lines.map((l) => l.replace('14 Carpet', '8 Sheet Vinyl')), base);
  assert.equal(ss.length, 1);
  assert.equal(ss[0].attachment_type, 'Attached');
  assert.equal(ss[0].number_of_buildings, 2);
  assert.equal(ss[0].flooring_material_primary, null);
});

test('structure: condo unit with no elements gets the page fallback (gross base area)', () => {
  const lines = [bldg(1, '0401', 'CONDOMINIUM', 940), area(1, 'BAS', 'Base Area', 950, 940, 940), `00009|${P}|1|XXXX|2210|100000|AV|1|2|2|940|0.00`];
  const [s] = structuresOf(lines, base);
  assert.equal(s.finished_base_area, 950);
  assert.equal(s.number_of_buildings, 1);
  assert.deepEqual(utilitiesOf(lines, base), []);
  const { layouts } = layoutsOf(lines, base, 'Residential');
  assert.deepEqual(layouts.map((l) => l.space_type), ['Building', 'Primary Bedroom', 'Bedroom', 'Primary Bathroom', 'Full Bathroom', 'Living Area']);
});

test('no buildings: nothing', () => {
  const lines = [`00001|${P}|01`, xf(0, 'PVCC1', 'Pav Conc', 0, 0, 500)];
  assert.deepEqual(structuresOf(lines, base), []);
  assert.deepEqual(utilitiesOf(lines, base), []);
  assert.deepEqual(layoutsOf(lines, base, null).layouts, []);
  assert.deepEqual(buildingGroup(lines, base, null).entities, []);
});

test('utility: heating, fuel, cooling, condensing unit; smart features of its own building only', () => {
  const lines = [...house(1), ...house(2).map((l) => l.replace('3 Central', '2 Wall Unit')), xf(2, 'FPPR7', 'Firep Prf', 0, 0, 1), xf(1, 'SOLR5', 'Solar Pnl', 0, 0, 1)];
  const [u1, u2] = utilitiesOf(lines, base);
  assert.equal(u1.heating_system_type, 'Central');
  assert.equal(u1.heating_fuel_type, 'Electric');
  assert.equal(u1.cooling_system_type, 'CentralAir');
  assert.equal(u1.hvac_condensing_unit_present, 'Yes');
  assert.equal(u1.smart_home_features, null);
  assert.equal(u1.solar_panel_present, true);
  assert.equal(u2.cooling_system_type, 'WindowAirConditioner');
  assert.equal(u2.hvac_condensing_unit_present, 'No');
  assert.deepEqual(u2.smart_home_features, ['Fireplace']);
  assert.equal(u2.solar_panel_present, false);
  assert.equal(Object.keys(u1).length, 42); // no request_identifier since lexicon #225
});

test('layout: building, rooms, floors, extra features, indexes and links', () => {
  const lines = [...house(1), xf(1, 'SCPR2', 'Scr Porch', 12, 28, 336), xf(1, 'POLR3', 'Pool', 0, 0, 450)];
  const { layouts, links, buildingIndexOf, capped } = layoutsOf(lines, base, 'Residential');
  assert.equal(capped, false);
  const t = layouts.map((l) => `${l.space_type}:${l.space_type_index}`);
  assert.deepEqual(t, ['Building:1', 'Primary Bedroom:1.1', 'Bedroom:1.1', 'Bedroom:1.2', 'Primary Bathroom:1.1', 'Full Bathroom:1.1',
    'Half Bathroom / Powder Room:1.1', 'Living Area:1.1', 'Living Area:1.2', 'Screened Porch:1.1', 'Outdoor Pool:1.1']);
  const b = layouts[0];
  assert.equal(b.total_area_sq_ft, 1900); // the page's Total row = sum of the area rows
  assert.equal(b.livable_area_sq_ft, 1500);
  assert.equal(b.adjustable_area_sq_ft, 1675);
  assert.equal(b.building_number, 1);
  assert.deepEqual(layouts.map((l) => l.space_index), layouts.map((_, i) => i + 1));
  assert.equal(layouts[7].heated_area_sq_ft, 1000);
  assert.equal(layouts[8].heated_area_sq_ft, 500);
  assert.equal(layouts[9].size_square_feet, 336);
  assert.equal(layouts[9].is_exterior, true);
  assert.equal(layouts[9].is_finished, false);
  assert.deepEqual(buildingIndexOf, { 1: 0 });
  assert.deepEqual(links, layouts.slice(1).map((_, i) => [0, i + 1]));
  assert.deepEqual(layouts[0].source_http_request, REQ);
});

test('layout: commercial baths are fixtures; office usage turns living areas into offices', () => {
  const lines = [bldg(1, '1701', 'OFFICE 1-2 STY', 3000), attr(1, 'BT', 'Baths', '6.00'), area(1, 'BAS', 'Base Area', 3000, 3000, 3000)];
  const { layouts } = layoutsOf(lines, base, 'OfficeBuilding');
  assert.deepEqual(layouts.map((l) => l.space_type), ['Building', 'Office Room']);
});

test('layout: feature of a building parents under that building; several buildings are indexed in order', () => {
  const lines = [...house(1), ...house(2), xf(2, 'DKWR2', 'Deck Wd', 10, 20, 200)];
  const { layouts, links, buildingIndexOf } = layoutsOf(lines, base, 'Residential');
  const deck = layouts.findIndex((l) => l.space_type === 'Deck');
  assert.equal(layouts.filter((l) => l.space_type === 'Deck').length, 1); // DKWR2 matched twice in the page: one layout
  assert.deepEqual(links.find(([, c]) => c === deck), [buildingIndexOf[2], deck]);
  assert.equal(layouts[buildingIndexOf[2]].space_type_index, '2');
});

test('layout cap: over 400 records keeps the Building layouts only', () => {
  const lines = [];
  for (let n = 1; n <= 60; n += 1) lines.push(...house(n));
  const res = layoutsOf(lines, base, 'Residential');
  assert.equal(res.capped, true);
  assert.equal(res.layouts.length, 60);
  assert.ok(res.layouts.every((l) => l.space_type === 'Building'));
  assert.deepEqual(res.links, []);
});

test('buildingGroup: relationships and file-budget tiers (one property_has_structure at most)', () => {
  const one = buildingGroup(house(1), base, 'Residential');
  assert.equal(one.stats.tier, 1);
  const types = one.relationships.map((r) => r.type);
  assert.deepEqual([...new Set(types)], ['property_has_layout', 'layout_has_layout', 'layout_has_structure', 'layout_has_utility']);
  assert.equal(one.relationships[0].from, 'property');

  const many = []; for (let n = 1; n <= 30; n += 1) many.push(...house(n));
  // files count each entity twice: the entity and its source_http_request link (lexicon #225)
  const t2 = buildingGroup(many, base, 'Residential', { maxFiles: 300 });
  assert.equal(t2.stats.tier, 2);
  assert.equal(t2.stats.files, 270);
  assert.equal(buildingGroup(many, base, 'Residential', { maxFiles: 269 }).stats.tier, 3);
  const t3 = buildingGroup(many, base, 'Residential', { maxFiles: 100 });
  assert.equal(t3.stats.tier, 3);
  assert.equal(t3.stats.layouts, 30);
  assert.equal(t3.relationships.filter((r) => r.type === 'property_has_structure').length, 1);
  assert.equal(t3.entities.find((e) => e.name === 'structure_1').obj.number_of_buildings, 30);
  const t4 = buildingGroup(many, base, 'Residential', { maxFiles: 10 });
  assert.equal(t4.stats.tier, 4);
  assert.equal(t4.stats.files, 3);
  for (const g of [one, t2, t3, t4]) assert.ok(g.stats.files <= 400 && g.relationships.filter((r) => r.type === 'property_has_structure').length <= 1);
});
