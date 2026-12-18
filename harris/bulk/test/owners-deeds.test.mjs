// node --test harris/bulk/test/*.test.mjs
// Owners (owners.txt) and transfers (deeds.txt). Synthetic, sanitized fixtures only: no real owner names.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { gzipSync } from 'node:zlib';
import { buildGroup, harrisOwner, deedDay, transfersOf, ownersOf } from '../handler.js';
import { split } from '../split.mjs';

const REQ = { method: 'GET', url: 'https://download.hcad.org/data/CAMA/2026/Real_acct_owner.zip' };
const ID = '0999990000001';
const HEAD = 'acct yr mailto str_num str str_sfx str_unit site_addr_1 site_addr_2 site_addr_3 state_class yr_impr bld_ar land_ar acreage land_val bld_val ag_val assessed_val tot_mkt_val tot_rcn_val prior_land_val prior_bld_val prior_ag_val prior_tot_mkt_val lgl_1 lgl_2 lgl_3 lgl_4 jurs'.split(' ');
const acct = (over = {}) => Object.assign(Object.fromEntries(HEAD.map((h) => [h, ' '])), {
  acct: `${ID}            `, yr: '2026', mailto: 'SAMPLE OWNER', str_num: '100', str: 'SAMPLE', str_sfx: 'ST', site_addr_1: '100 SAMPLE ST',
  site_addr_2: 'HOUSTON', site_addr_3: '77002', state_class: 'A1', yr_impr: '1990', bld_ar: '1800', land_ar: '6000', acreage: '0.1377',
  land_val: '50000', bld_val: '150000', ag_val: '0', assessed_val: '190000', tot_mkt_val: '200000', tot_rcn_val: '0',
  prior_land_val: '0', prior_bld_val: '0', prior_ag_val: '0', prior_tot_mkt_val: '0', lgl_1: 'LT 1 BLK 2', jurs: '061',
}, over);
// rows as the split carries them: header -> untrimmed field text
const own = (ln, name, over = {}) => ({ acct: ID, ln_num: String(ln), name, aka: ' ', pct_own: '1.0000', ...over });
const deed = (dos, clerk, deedId, over = {}) => ({ acct: ID, dos, clerk_yr: dos.slice(-4), clerk_id: clerk, deed_id: String(deedId), ...over });
const cap = ({ owners, deeds, capturedAt = '2026-12-18T07:11:25.000Z' } = {}) => ({
  parcel_identifier: ID,
  source: { request: REQ, ...(capturedAt ? { captured_at: capturedAt } : {}) },
  records: { real_acct: [acct()], permits: [], parcel_tieback: [], jurisdictions: [{ Code: '061', Description: 'CITY OF HOUSTON' }],
    ...(owners ? { owners } : {}), ...(deeds ? { deeds } : {}) },
});
const byName = (g) => Object.fromEntries(g.entities.map((e) => [e.name, e.obj]));
const rels = (g, type) => g.relationships.filter((r) => r.type === type).map((r) => [r.from, r.to]);

const OWNERS = [
  own(2, 'SAMPLE HOLDINGS LLC'),
  own(1, 'DOE JANE Q'),
  own(3, 'CONFIDENTIAL'),          // confidentiality mask
  own(4, 'DOE JANE Q'),            // the same owner again
  own(5, 'CURRENT OWNER'),         // placeholder
  own(6, 'SAMPLETON ROAD MUD'),    // Texas organisation word
  own(7, 'ROE RICHARD JR'),
  own(8, 'SAMPLE'),                // one word: not a name
];

test('owners: ln_num order, person or company, de-duplicated; masks and placeholders skipped', () => {
  assert.deepEqual(harrisOwner('DOE JANE Q'), { o: { kind: 'person', last_name: 'Doe', first_name: 'Jane', middle_name: 'Q', suffix_name: null } });
  assert.deepEqual(harrisOwner('SAMPLETON ROAD MUD'), { o: { kind: 'company', name: 'SAMPLETON ROAD MUD' } });
  assert.deepEqual(harrisOwner('SAMPLE PROTECTED HOLDINGS LLC').o.kind, 'company'); // a company, not a mask
  assert.deepEqual(harrisOwner('CONFIDENTIAL'), { why: 'mask' });
  assert.deepEqual(harrisOwner('UNKNOWN OWNERS'), { why: 'unparsed' });
  assert.deepEqual(harrisOwner('   '), { why: 'blank' });
  // a 33+ character name is not cut (HCAD's field is 50 characters)
  assert.equal(harrisOwner('SAMPLEWORTHINGTON-SMYTHE BARTHOLOMEW').o.first_name, 'Bartholomew');
  const stats = {};
  const kept = ownersOf(OWNERS, ID, stats);
  assert.deepEqual(kept.map((k) => k.o.kind === 'person' ? `${k.o.last_name},${k.o.first_name}` : k.o.name),
    ['Doe,Jane', 'SAMPLE HOLDINGS LLC', 'SAMPLETON ROAD MUD', 'Roe,Richard']);
  assert.deepEqual(stats, { owner_not_written_mask: 1, owner_not_written_duplicate: 1, owner_not_written_unparsed: 2 });
  assert.throws(() => ownersOf([own(1, 'DOE JANE', { acct: '0999990000002' })], ID), /owner row for account/);
});

test('deeds: one dated sale per distinct (dos, clerk_id), oldest first; bad, future and duplicate rows skipped', () => {
  assert.equal(deedDay('10/31/2012'), '2012-10-31');
  assert.equal(deedDay('02/30/2015'), null);
  assert.equal(deedDay('13/01/2010'), null);
  assert.equal(deedDay('01/01/1799'), null);
  assert.equal(deedDay('2012-10-31'), null);
  const rows = [
    deed('06/20/2018', 'RP-2018-000001', 2),
    deed('10/31/2012', '05123400', 1),
    deed('06/20/2018', 'RP-2018-000001', 3),   // exact duplicate of (dos, clerk_id)
    deed('01/05/2027', 'RP-2027-000009', 4),   // after the capture day
    deed('13/01/2010', 'X', 5),                // not a date
    deed('06/20/2018', 'RP-2018-000002', 1),   // same day, lower deed_id: first
    deed('03/03/2003', ' ', 6),                // no instrument: a sale without a deed
  ];
  const stats = {};
  const t = transfersOf(rows, ID, '2026-12-18', stats);
  assert.deepEqual(t.map((d) => [d.date, d.clerk_id]), [['2003-03-03', null], ['2012-10-31', '05123400'], ['2018-06-20', 'RP-2018-000002'], ['2018-06-20', 'RP-2018-000001']]);
  assert.deepEqual(stats, { deed_not_written_duplicate: 1, deed_not_written_future_date: 1, deed_not_written_bad_date: 1 });

  const g = buildGroup(cap({ owners: OWNERS, deeds: rows }), ID, {}, { names: ['parcel', 'address'], request: REQ });
  const e = byName(g);
  assert.deepEqual([1, 2, 3, 4].map((i) => e[`sales_history_${i}`].ownership_transfer_date), ['2003-03-03', '2012-10-31', '2018-06-20', '2018-06-20']);
  assert.equal(e.sales_history_5, undefined);
  assert.equal(e.deed_1, undefined); // the 2003 transfer has no instrument number
  assert.deepEqual([2, 3, 4].map((i) => e[`deed_${i}`].instrument_number), ['05123400', 'RP-2018-000002', 'RP-2018-000001']);
  assert.deepEqual(Object.keys(e.sales_history_2).sort(), ['ownership_transfer_date']); // no price: Texas is a non-disclosure state
  assert.deepEqual(rels(g, 'property_has_sales_history'), [1, 2, 3, 4].map((i) => ['property', `sales_history_${i}`]));
  assert.deepEqual(rels(g, 'sales_history_has_deed'), [2, 3, 4].map((i) => [`sales_history_${i}`, `deed_${i}`]));
  // the owners hang on the latest dated transfer
  assert.deepEqual(rels(g, 'sales_history_has_person'), [['sales_history_4', 'person_1'], ['sales_history_4', 'person_2']]);
  assert.deepEqual(rels(g, 'sales_history_has_company'), [['sales_history_4', 'company_1'], ['sales_history_4', 'company_2']]);
  assert.deepEqual(e.person_1, { first_name: 'Jane', last_name: 'Doe', middle_name: 'Q', prefix_name: null, suffix_name: null, birth_date: null, us_citizenship_status: null, veteran_status: null });
  assert.equal(e.person_2.suffix_name, 'Jr.');
  assert.deepEqual(e.company_1, { name: 'SAMPLE HOLDINGS LLC', sunbiz_document_number: null });
  assert.equal(g.stats.sales_history_dated, 4);
  assert.equal(g.stats.owner_written_person, 2);
  assert.equal(g.stats.owner_written_company, 2);
});

test('owners without a usable deed: one undated sales_history carries them', () => {
  for (const deeds of [undefined, [], [deed('01/05/2027', 'RP-2027-000009', 1)]]) {
    const g = buildGroup(cap({ owners: [own(1, 'DOE JANE Q'), own(2, 'SAMPLE HOLDINGS LLC')], deeds }), ID);
    const e = byName(g);
    assert.deepEqual(e.sales_history_1, { ownership_transfer_date: null });
    assert.equal(e.sales_history_2, undefined);
    assert.deepEqual(rels(g, 'property_has_sales_history'), [['property', 'sales_history_1']]);
    assert.deepEqual(rels(g, 'sales_history_has_person'), [['sales_history_1', 'person_1']]);
    assert.deepEqual(rels(g, 'sales_history_has_company'), [['sales_history_1', 'company_1']]);
    assert.equal(g.stats.sales_history_undated, 1);
  }
  // only masks: no owner, so no sales_history
  const g = buildGroup(cap({ owners: [own(1, 'CONFIDENTIAL')] }), ID);
  assert.ok(!g.entities.some((x) => /^(sales_history|person|company)/.test(x.name)));
});

test('a capture without owners.txt / deeds.txt: the group is as before (no sales, no owners)', () => {
  const g = buildGroup(cap(), ID);
  assert.ok(!g.entities.some((x) => /^(sales_history|deed|person|company)/.test(x.name)));
  // deeds need the capture day to tell a future date
  assert.throws(() => buildGroup(cap({ deeds: [deed('10/31/2012', '05123400', 1)], capturedAt: null }), ID), /captured_at/);
  assert.doesNotThrow(() => buildGroup(cap({ deeds: [], capturedAt: null }), ID));
});

test('lexicon #225 and mapped work: request links, no request fields; every value recorded from its row', () => {
  const owners = [own(1, 'DOE JANE Q'), own(2, 'SAMPLE HOLDINGS LLC')];
  const deeds = [deed('10/31/2012', '05123400', 1), deed('06/20/2018', 'RP-2018-000001', 2)];
  const c = cap({ owners, deeds });
  const calls = [];
  const g = buildGroup(c, ID, {}, { names: ['parcel', 'address'], request: REQ }, (capture, keys, o) => calls.push({ keys: keys.join('.'), ...o }));
  assert.deepEqual(g, buildGroup(cap({ owners, deeds }), ID, {}, { names: ['parcel', 'address'], request: REQ }));
  for (const x of g.entities) assert.ok(!('source_http_request' in x.obj) && !('request_identifier' in x.obj), x.name);
  for (const n of ['sales_history_1', 'sales_history_2', 'deed_1', 'deed_2', 'person_1', 'company_1']) {
    const cls = n.replace(/_\d+$/, '');
    assert.deepEqual(rels(g, `${cls}_has_source_http_request`).filter(([f]) => f === n), [[n, 'source_http_request_1']], n);
  }
  const pairs = new Set(calls.map((x) => `${x.entity}.${x.field} <- ${x.keys}`));
  for (const p of ['sales_history_1.ownership_transfer_date <- records.deeds.0.dos', 'sales_history_2.ownership_transfer_date <- records.deeds.1.dos',
    'deed_2.instrument_number <- records.deeds.1.clerk_id', 'person_1.first_name <- records.owners.0.name', 'person_1.last_name <- records.owners.0.name',
    'person_1.middle_name <- records.owners.0.name', 'company_1.name <- records.owners.1.name']) assert.ok(pairs.has(p), p);
  assert.ok(calls.filter((x) => /^(sales_history|deed|person|company)/.test(x.entity)).every((x) => x.class === x.entity.replace(/_\d+$/, '')));
  // null fields (suffix, sunbiz number) are not recorded
  assert.ok(!pairs.has('person_1.suffix_name <- records.owners.0.name'));
});

test('split: carries each account\'s owners.txt and deeds.txt rows; a capture without them still splits', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'harris-split-od-'));
  const tsv = (head, objs) => `${[head.join('\t'), ...objs.map((o) => head.map((h) => o[h]).join('\t'))].join('\r\n')}\r\n`;
  const OH = ['acct', 'ln_num', 'name', 'aka', 'pct_own'], DH = ['acct', 'dos', 'clerk_yr', 'clerk_id', 'deed_id'];
  const second = '0999990000002';
  const base = {
    'real_acct.txt.gz': gzipSync(tsv(HEAD, [acct(), acct({ acct: `${second}            ` })])),
    'hcad-permits.txt.gz': gzipSync('acct\tid\tagency_id\tpermit_type\tissue_date\n'),
    'parcel_tieback.txt.gz': gzipSync('acct\ttp\tdscr\trelated_acct\tpct\n'),
    'desc_r_12_real_jurisdictions.txt': Buffer.from('Code\tDescription\r\n061\tCITY OF HOUSTON\r\n', 'latin1'),
  };
  const od = {
    'owners.txt.gz': gzipSync(Buffer.from(tsv(OH, [own(1, 'DOE JANE Q'), own(2, 'SAMPLE HOLDINGS LLC'), own(1, 'ROE RICHARD', { acct: second }), own(1, 'NOBODY HERE', { acct: '0999990000009' })]), 'latin1')),
    'deeds.txt.gz': gzipSync(Buffer.from(tsv(DH, [deed('10/31/2012', '05123400', 1), deed('06/20/2018', 'RP-2018-000001', 2)]), 'latin1')),
  };
  const capture = (name, files) => {
    const d = path.join(dir, name); mkdirSync(d, { recursive: true });
    for (const [n, b] of Object.entries(files)) writeFileSync(path.join(d, n), b);
    writeFileSync(path.join(d, 'receipt.json'), JSON.stringify({ source: 'hcad-real-acct-owner', state: 'tx', county: 'harris', kind: 'bulk', captureId: name,
      capturedAt: '2026-12-18T07:11:25.000Z', request: REQ,
      files: Object.entries(files).map(([n, b]) => ({ name: n, bytes: b.length, sha256: createHash('sha256').update(b).digest('hex') })) }));
    return d;
  };
  const withOd = capture('new', { ...base, ...od });
  const out = path.join(dir, 'o1');
  const r = await split({ sources: { 'hcad-real-acct-owner': withOd }, out, buckets: 4 });
  assert.equal(r.stats.parcels_written, 2);
  assert.deepEqual([r.stats.owners_rows, r.stats.owners_rows_kept, r.stats.orphan_owners_accounts], [4, 4, 1]); // no --parcels: every row kept
  assert.deepEqual([r.stats.deeds_rows, r.stats.deeds_rows_kept], [2, 2]);
  assert.equal(r.stats.missing_members, undefined);
  const unz = (z, f) => JSON.parse(execFileSync('unzip', ['-p', path.join(out, z), f]).toString());
  const c1 = unz(`${ID}.zip`, 'captures/hcad-real-acct-owner.json');
  assert.deepEqual(c1.records.owners.map((o) => o.name), ['DOE JANE Q', 'SAMPLE HOLDINGS LLC']);
  assert.deepEqual(c1.records.deeds.map((d) => d.clerk_id), ['05123400', 'RP-2018-000001']);
  assert.equal(c1.records.deeds[0].deed_id, '1'); // the CR of the CRLF line is not kept
  assert.equal(c1.source.members.owners.file, 'owners.txt.gz');
  assert.equal(c1.source.captured_at, '2026-12-18T07:11:25.000Z');
  const c2 = unz(`${second}.zip`, 'captures/hcad-real-acct-owner.json');
  assert.deepEqual([c2.records.owners.length, c2.records.deeds.length], [1, 0]);
  // the zip's capture goes through the handler: dated sales with deeds, owners on the latest
  const g = buildGroup(c1, ID);
  assert.deepEqual(rels(g, 'sales_history_has_person'), [['sales_history_2', 'person_1']]);
  assert.equal(byName(g).deed_2.instrument_number, 'RP-2018-000001');

  // the older capture (no owners.txt / deeds.txt): still splits, says so, no owners/deeds keys
  const old = capture('old', base);
  const r2 = await split({ sources: { 'hcad-real-acct-owner': old }, out: path.join(dir, 'o2'), buckets: 4 });
  assert.equal(r2.stats.parcels_written, 2);
  assert.deepEqual(r2.stats.missing_members, ['owners.txt.gz', 'deeds.txt.gz']);
  const c3 = JSON.parse(execFileSync('unzip', ['-p', path.join(dir, 'o2', `${ID}.zip`), 'captures/hcad-real-acct-owner.json']).toString());
  assert.ok(!('owners' in c3.records) && !('deeds' in c3.records));

  // a wrong header is refused
  const bad = capture('bad', { ...base, 'owners.txt.gz': gzipSync('acct\tname\tln_num\taka\tpct_own\r\n'), 'deeds.txt.gz': od['deeds.txt.gz'] });
  await assert.rejects(split({ sources: { 'hcad-real-acct-owner': bad }, out: path.join(dir, 'o3'), buckets: 4 }), /owners\.txt header/);
  assert.ok(readFileSync(path.join(out, `${ID}.zip`)).length > 0);
});
