// node --test harris/bulk/test/*.test.mjs
// Exemptions (hcad-jur-exempt capture: HCAD Real_jur_exempt.zip). Synthetic fixtures only.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { gzipSync } from 'node:zlib';
import { buildGroup, exemptionsOf, handler, EXEMPT, SOURCE } from '../handler.js';
import { split } from '../split.mjs';

const REQ = { method: 'GET', url: 'https://download.hcad.org/data/CAMA/2026/Real_acct_owner.zip' };
const EX = { method: 'GET', url: 'https://download.hcad.org/data/CAMA/2026/Real_jur_exempt.zip' };
const ID = '0999990000001';
const HEAD = 'acct yr mailto str_num str str_sfx str_unit site_addr_1 site_addr_2 site_addr_3 state_class yr_impr bld_ar land_ar acreage land_val bld_val ag_val assessed_val tot_mkt_val tot_rcn_val prior_land_val prior_bld_val prior_ag_val prior_tot_mkt_val lgl_1 lgl_2 lgl_3 lgl_4 jurs'.split(' ');
const acct = (over = {}) => Object.assign(Object.fromEntries(HEAD.map((h) => [h, ' '])), {
  acct: `${ID}            `, yr: '2026', str_num: '100', str: 'SAMPLE', str_sfx: 'ST', site_addr_1: '100 SAMPLE ST',
  site_addr_2: 'HOUSTON', site_addr_3: '77002', state_class: 'A1', land_ar: '6000', acreage: '0.1377', land_val: '50000',
  bld_val: '150000', assessed_val: '190000', tot_mkt_val: '200000', lgl_1: 'LT 1 BLK 2', jurs: '001 061',
}, over);
const cap = (over = {}) => ({ parcel_identifier: ID, source: { request: REQ, captured_at: '2026-12-18T07:11:25.000Z' },
  records: { real_acct: [acct(over)], permits: [], parcel_tieback: [], jurisdictions: [{ Code: '001', Description: 'HOUSTON ISD' }, { Code: '061', Description: 'CITY OF HOUSTON' }] } });
const ex = (tax_district, exempt_cat, exempt_val, acctNo = ID) => ({ acct: acctNo, tax_district, exempt_cat, exempt_val });
const val = (tax_district, taxable_val) => ({ acct: ID, tax_district, tp_cd: 'T', pct_district: '1.0000', appraised_val: '200000', taxable_val });
const rate = (tax_dist, exempt_cd, curr) => ({ RP_TYPE: 'Real', tax_dist, name: 'X', exempt_cd, prop: '0.9', curr, exempt_val: '0', exempt_rate: '0' });
const ecap = (records, id = ID) => ({ parcel_identifier: id, source: { request: EX, captured_at: '2026-12-22T10:10:05.000Z' }, records });
const sample = () => ecap({
  jur_exempt: [ex('001', 'RES', '140000'), ex('001', 'V14', '60000'), ex('061', 'RES', '40000'), ex('061', 'NONE', ''), ex('061', 'TOT', '1000'), ex('001', 'RES', '140000')],
  jur_value: [val('001', '0'), val('061', '159000')],
  rates: [rate('001', 'RES', '0.842100'), rate('061', 'APR', '0.519190')],
});
const byName = (g) => Object.fromEntries(g.entities.map((e) => [e.name, e.obj]));
const rels = (g, type) => g.relationships.filter((r) => r.type === type).map((r) => [r.from, r.to]);

test('exemptionsOf: one per unit and category; NONE and exact duplicates not written; type only where the lexicon has it', () => {
  const stats = {};
  const e = exemptionsOf(sample(), ID, stats);
  assert.deepEqual(e.map((x) => [x.district, x.obj]), [
    ['001', { exemption_type: 'Homestead', exemption_value: 140000, taxable_value_amount: 0, tax_rate: 0.8421 }],
    ['001', { exemption_type: 'Wid/Vet/Dis', exemption_value: 60000, taxable_value_amount: 0, tax_rate: 0.8421 }],
    ['061', { exemption_type: 'Homestead', exemption_value: 40000, taxable_value_amount: 159000, tax_rate: 0.51919 }],
    ['061', { exemption_type: null, exemption_value: 1000, taxable_value_amount: 159000, tax_rate: 0.51919 }],
  ]);
  assert.deepEqual(stats, { exemption_not_written_none: 1, exemption_type_null_TOT: 1, exemption_not_written_duplicate: 1 });
  // no value / no rate row: the field is left out (the lexicon types them as numbers, not null)
  const bare = exemptionsOf(ecap({ jur_exempt: [ex('001', 'OVR', ' ')] }), ID);
  assert.deepEqual(bare[0].obj, { exemption_type: 'Senior' });
  assert.throws(() => exemptionsOf(ecap({ jur_exempt: [ex('001', 'RES', '1', '0999990000002')] }), ID), /jur_exempt row for account/);
});

test('buildGroup: tax_exemption linked from its unit\'s tax_jurisdiction, citing Real_jur_exempt.zip; nothing else changes', () => {
  const seedLink = { names: ['parcel'], request: REQ };
  const plain = buildGroup(cap(), ID, {}, seedLink);
  const stats = {};
  const g = buildGroup(cap(), ID, stats, seedLink, null, null, sample());
  const e = byName(g);
  assert.deepEqual(e.tax_exemption_1, { tax_year: 2026, exemption_type: 'Homestead', exemption_value: 140000, taxable_value_amount: 0, tax_rate: 0.8421 });
  assert.equal(e.tax_jurisdiction_1.jurisdiction_name, 'HOUSTON ISD');
  assert.deepEqual(rels(g, 'tax_jurisdiction_has_tax_exemption'), [
    ['tax_jurisdiction_1', 'tax_exemption_1'], ['tax_jurisdiction_1', 'tax_exemption_2'], ['tax_jurisdiction_2', 'tax_exemption_3'], ['tax_jurisdiction_2', 'tax_exemption_4']]);
  const exReq = g.entities.find((x) => x.name.startsWith('source_http_request_') && x.obj.url === EX.url).name;
  assert.deepEqual(rels(g, 'tax_exemption_has_source_http_request').map((r) => r[1]), [exReq, exReq, exReq, exReq]);
  assert.equal(stats.exemption_written, 4);
  const strip = (x) => ({ entities: x.entities.filter((v) => !v.name.startsWith('tax_exemption') && !v.name.startsWith('source_http_request')),
    relationships: x.relationships.filter((r) => !/tax_exemption/.test(r.type) && !/source_http_request/.test(r.type)) });
  assert.deepEqual(strip(g), strip(plain));
  // a unit not among the account's jurs codes, or no 2026 tax row: not written, counted
  const s2 = {};
  buildGroup(cap(), ID, s2, null, null, null, ecap({ jur_exempt: [ex('999', 'RES', '1')] }));
  assert.equal(s2.exemption_unit_not_in_jurs, 1);
  const s3 = {};
  buildGroup(cap({ land_val: ' ', bld_val: ' ', tot_mkt_val: ' ', assessed_val: ' ' }), ID, s3, null, null, null, sample());
  assert.equal(s3.exemption_without_tax_row, 4);
});

test('mapped work: each exemption field is recorded from its row in the hcad-jur-exempt capture', () => {
  const calls = [];
  buildGroup(cap(), ID, {}, null, (capture, keys, o) => calls.push({ capture, keys: keys.join('.'), ...o }), null, sample());
  const got = calls.filter((c) => c.capture === EXEMPT && c.entity === 'tax_exemption_3').map((c) => `${c.field} <- ${c.keys}`);
  assert.deepEqual(got, ['exemption_type <- records.jur_exempt.2.exempt_cat', 'exemption_value <- records.jur_exempt.2.exempt_val',
    'taxable_value_amount <- records.jur_value.1.taxable_val', 'tax_rate <- records.rates.1.curr']);
});

test('handler: reads hcad-jur-exempt when captures.json lists it', async () => {
  const run = async (listed, e) => {
    const written = []; const rs = [];
    await handler({
      input: { parcel: { parcel_identifier: ID }, source_http_request: REQ, captures: { captures: listed.map((name) => ({ name, path: `captures/${name}.json` })) } },
      readCapture: async (n) => JSON.stringify(n === EXEMPT ? e : cap()),
      writeJson: async (n) => { written.push(n); }, writeRelationship: async (r) => { rs.push(r); },
    });
    return { written, rs };
  };
  const a = await run([SOURCE, EXEMPT], sample());
  assert.ok(a.written.includes('tax_exemption_4'));
  assert.ok(a.rs.some((r) => r.type === 'tax_jurisdiction_has_tax_exemption'));
  const b = await run([SOURCE]);
  assert.ok(!b.written.some((n) => n.startsWith('tax_exemption')));
  await assert.rejects(run([SOURCE, EXEMPT], ecap({ jur_exempt: [] }, '0999990000002')), /hcad-jur-exempt is for/);
});

test('split: hcad-jur-exempt joins each account\'s exemption and value rows and its units\' rate rows; checks the receipt', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'harris-split-exempt-'));
  const tsv = (head, objs) => `${[head.join('\t'), ...objs.map((o) => head.map((h) => o[h]).join('\t'))].join('\r\n')}\r\n`;
  const second = '0999990000002';
  const sha = (b) => createHash('sha256').update(b).digest('hex');
  const writeCapture = (d, files, receipt) => {
    mkdirSync(d, { recursive: true });
    for (const [n, b] of Object.entries(files)) writeFileSync(path.join(d, n), b);
    writeFileSync(path.join(d, 'receipt.json'), JSON.stringify(receipt));
  };
  const acctFiles = {
    'real_acct.txt.gz': gzipSync(tsv(HEAD, [acct(), acct({ acct: second })]).replace(/\r/g, '')),
    'hcad-permits.txt.gz': gzipSync('acct\tid\tagency_id\tpermit_type\tissue_date\n'),
    'parcel_tieback.txt.gz': gzipSync('acct\ttp\tdscr\trelated_acct\tpct\n'),
    'desc_r_12_real_jurisdictions.txt': Buffer.from('Code\tDescription\r\n001\tHOUSTON ISD\r\n061\tCITY OF HOUSTON\r\n', 'latin1'),
  };
  const acctDir = path.join(dir, 'acct');
  writeCapture(acctDir, acctFiles, { source: SOURCE, state: 'tx', county: 'harris', kind: 'bulk', captureId: 'a', capturedAt: '2026-12-18T07:11:25.000Z', request: REQ,
    files: Object.entries(acctFiles).map(([name, b]) => ({ name, bytes: b.length, sha256: sha(b) })) });
  const exFiles = {
    'Real_jur_exempt.zip': Buffer.from('not really a zip'),
    'jur_exempt.txt.gz': gzipSync(tsv(['acct', 'tax_district', 'exempt_cat', 'exempt_val'], [ex('001', 'RES', '140000'), ex('061', 'NONE', ''), ex('061', 'RES', '1', '0999990000009')])),
    'jur_value.txt.gz': gzipSync(tsv(['acct', 'tax_district', 'tp_cd', 'pct_district', 'appraised_val', 'taxable_val'], [val('001', '0'), val('061', '159000')])),
    'jur_tax_dist_exempt_value_rate.txt': Buffer.from(tsv(['RP_TYPE', 'tax_dist', 'name', 'exempt_cd', 'prop', 'curr', 'exempt_val', 'exempt_rate'],
      [rate('001', 'APD', '0.842100'), rate('001', 'RES', '0.842100'), rate('061', 'APD', '0.519190'), rate('061', 'APO', '0.519190'), rate('040', 'RES', '0.3')])),
    'jur_exemption_dscr.txt': Buffer.from('exempt_cat\texemption_dscr\r\nRES\tResidential Homestead\r\n'),
  };
  const exDir = path.join(dir, 'exempt');
  const exReceipt = { source: EXEMPT, state: 'tx', county: 'harris', kind: 'bulk', captureId: 'e', capturedAt: '2026-12-22T10:10:05.000Z', archivedAt: '2026-12-22T10:20:00.000Z',
    request: EX, files: Object.entries(exFiles).map(([name, b]) => ({ name, bytes: b.length, sha256: sha(b) })) };
  writeCapture(exDir, exFiles, exReceipt);

  const out = path.join(dir, 'o1');
  const r = await split({ sources: { [SOURCE]: acctDir, [EXEMPT]: exDir }, out, buckets: 4 });
  assert.equal(r.stats.parcels_written, 2);
  assert.equal(r.stats.accounts_with_exemption_rows, 1);
  assert.equal(r.stats.orphan_jur_exempt_accounts, 1);
  assert.equal(r.exempt.prepare_key, 'prepare/tx/harris/hcad-jur-exempt/bulk/e/');
  const read = (id, name) => execFileSync('unzip', ['-p', path.join(out, `${id}.zip`), name], { encoding: 'utf8' });
  const c = JSON.parse(read(ID, `captures/${EXEMPT}.json`));
  assert.deepEqual(c.records.jur_exempt.map((x) => [x.tax_district, x.exempt_cat]), [['001', 'RES'], ['061', 'NONE']]);
  assert.equal(c.records.jur_value.length, 2);
  // unit 001: its RES row; unit 061: no row of the account's categories, so the unit's first row
  assert.deepEqual(c.records.rates.map((x) => [x.tax_dist, x.exempt_cd]), [['001', 'RES'], ['061', 'APD']]);
  const listed = JSON.parse(read(ID, 'captures.json')).captures;
  assert.deepEqual(listed.map((x) => [x.name, x.request.url]), [[SOURCE, REQ.url], [EXEMPT, EX.url]]);
  assert.ok(!JSON.parse(read(second, 'captures.json')).captures.some((x) => x.name === EXEMPT));

  writeFileSync(path.join(exDir, 'jur_value.txt.gz'), gzipSync('changed'));
  await assert.rejects(split({ sources: { [SOURCE]: acctDir, [EXEMPT]: exDir }, out: path.join(dir, 'o2'), buckets: 4 }), /sha256/);
});
