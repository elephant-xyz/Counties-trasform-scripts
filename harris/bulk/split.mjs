#!/usr/bin/env node
// Harris County, TX (harris-tx): raw HCAD files -> one `elephant-cli package` input zip per real property account.
//
//   node harris/bulk/split.mjs --source hcad-real-acct-owner=<dir> [--source hcad-parcels=<dir>] --out <dir>
//     [--parcels <file>] [--limit N] [--buckets N]
//
// --source  a local copy of the Oracle prepare capture folder
//           s3://elephant-oracle-prepare/prepare/tx/harris/hcad-real-acct-owner/bulk/<captureId>/ (receipt.json and the
//           files it lists), or a folder holding exactly one such capture folder. Every file is checked against the
//           receipt's sha256 before it is read.
// --source hcad-parcels=<dir>  optional: the parcel shapes capture
//           s3://elephant-oracle-prepare/prepare/tx/harris/hcad-parcels/bulk/<captureId>/ (receipt.json, Parcels.zip, and
//           derived/parcels.ndjson.gz + derived/parcels.summary.json written from it by prepare_parcels.py). The
//           receipt's files are checked against their sha256 and the summary must name the receipt's Parcels.zip.
// --source hcad-jur-exempt=<dir>  optional: the exemptions capture
//           s3://elephant-oracle-prepare/prepare/tx/harris/hcad-jur-exempt/bulk/<captureId>/ (receipt.json, Real_jur_exempt.zip
//           and its members jur_exempt.txt.gz, jur_value.txt.gz, jur_tax_dist_exempt_value_rate.txt, jur_exemption_dscr.txt),
//           every receipt file checked against its sha256.
// --source hcad-building-land=<dir>  optional: the buildings capture
//           s3://elephant-oracle-prepare/prepare/tx/harris/hcad-building-land/bulk/<captureId>/ (receipt.json, Real_building_land.zip,
//           Code_description_real.zip and the members building_res, building_other, structural_elem1, structural_elem2,
//           fixtures, extra_features as .txt.gz), every receipt file checked against its sha256.
// --out     folder for <account>.zip (13-digit HCAD account number)
// --parcels optional newline-delimited account allowlist; --limit N keeps the first N accounts (roll order) after it
//
// Each zip: parcel.json and address.json (the Seed, by handler.js seedFiles from the account's real_acct row, so the
// property ID is the one the published conversion gave), captures.json (each capture's name, path and provenance:
// request, capture time, prepare key, sha256 of the archived members) and captures/hcad-real-acct-owner.json:
//   { parcel_identifier, source, records: { real_acct: [row], permits: [rows], parcel_tieback: [rows],
//     jurisdictions: [rows of desc_r_12 for the codes the account's jurs and permits name],
//     owners: [rows of owners.txt], deeds: [rows of deeds.txt] } }
// with every row exactly as in the file (header -> field text, untrimmed). With hcad-parcels, an account that has GIS
// features also gets captures/hcad-parcels.json: { parcel_identifier, source, records: { parcels: [{fid, hcad_num,
// polygons}] } }, each line of parcels.ndjson.gz whose hcad_num is the account, as written. With hcad-jur-exempt, an account
// with exemption rows gets captures/hcad-jur-exempt.json: { parcel_identifier, source, records: { jur_exempt: [rows],
// jur_value: [rows], rates: [rows of jur_tax_dist_exempt_value_rate.txt for the account's taxing units] } }. parcel_tieback rows are listed for both
// of the accounts they tie (`acct` and `related_acct`). owners.txt and deeds.txt are in captures from 18 Dec 2026 on
// (9703b77b...); a capture without them (01fc4b0c..., 13 Nov) still splits, with no owners/deeds key, and says so.
//
// Memory stays bounded: each file is streamed once (gunzip + lines) into hash buckets on disk, then the zips are
// written bucket by bucket; only one bucket is held in memory. No dependencies beyond Node 22.
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, mkdtempSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createGunzip } from 'node:zlib';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import os from 'node:os';
import path from 'node:path';
import { seedFiles, sourceRequest, str, SOURCE, PARCELS, EXEMPT, BUILDINGS } from './handler.js';
import { zipFiles } from './zip.mjs';

const MEMBERS = { real_acct: 'real_acct.txt.gz', permits: 'hcad-permits.txt.gz', parcel_tieback: 'parcel_tieback.txt.gz', jurisdictions: 'desc_r_12_real_jurisdictions.txt' };
// Not in every capture: split without them when the receipt does not list them.
const OPTIONAL = { owners: 'owners.txt.gz', deeds: 'deeds.txt.gz' };
const HEADERS = { owners: 'acct,ln_num,name,aka,pct_own', deeds: 'acct,dos,clerk_yr,clerk_id,deed_id' };

function sha256File(file) {
  return new Promise((resolve, reject) => {
    const h = createHash('sha256');
    createReadStream(file).on('data', (d) => h.update(d)).on('end', () => resolve(h.digest('hex'))).on('error', reject);
  });
}

/** The capture folder (holding receipt.json) at or directly under dir. */
export function captureDir(dir) {
  if (existsSync(path.join(dir, 'receipt.json'))) return dir;
  const subs = readdirSync(dir).map((n) => path.join(dir, n)).filter((p) => statSync(p).isDirectory() && existsSync(path.join(p, 'receipt.json')));
  if (subs.length !== 1) throw new Error(`${dir}: expected one capture folder with receipt.json, found ${subs.length}`);
  return subs[0];
}

/** Verifies the capture against its receipt; returns { dir, receipt, provenance }. */
export async function openCapture(dir0) {
  const dir = captureDir(dir0);
  const receipt = JSON.parse(readFileSync(path.join(dir, 'receipt.json'), 'utf8'));
  if (receipt.source !== SOURCE) throw new Error(`${dir}: receipt is for source ${receipt.source}, not ${SOURCE}`);
  const files = {};
  for (const f of receipt.files) {
    const sha = await sha256File(path.join(dir, f.name));
    if (sha !== f.sha256) throw new Error(`${path.join(dir, f.name)}: sha256 ${sha} is not the receipt's ${f.sha256}`);
    files[f.name] = { bytes: f.bytes, sha256: f.sha256 };
  }
  for (const m of Object.values(MEMBERS)) if (!files[m]) throw new Error(`${dir}: the receipt lists no ${m}`);
  const members = { ...MEMBERS };
  const missing = [];
  for (const [k, m] of Object.entries(OPTIONAL)) if (files[m]) members[k] = m; else missing.push(m);
  let zipReceipt = null;
  if (files['Real_acct_owner.zip.receipt.json']) zipReceipt = JSON.parse(readFileSync(path.join(dir, 'Real_acct_owner.zip.receipt.json'), 'utf8'));
  const provenance = {
    request: sourceRequest(receipt.request.url),
    captured_at: receipt.capturedAt,
    archived_at: receipt.archivedAt,
    prepare_key: `prepare/${receipt.state}/${receipt.county}/${receipt.source}/${receipt.kind}/${receipt.captureId}/`,
    ...(zipReceipt ? { download: { sha256: zipReceipt.sha256, bytes: zipReceipt.bytes, last_modified: zipReceipt.headers?.['last-modified'] ?? null, fetched_at: zipReceipt.fetched_at } } : {}),
    members: Object.fromEntries(Object.entries(members).map(([k, m]) => [k, { file: m, sha256: files[m].sha256 }])),
  };
  return { dir, receipt, provenance, members, missing };
}

const EXEMPT_MEMBERS = { jur_exempt: 'jur_exempt.txt.gz', jur_value: 'jur_value.txt.gz', rates: 'jur_tax_dist_exempt_value_rate.txt', dscr: 'jur_exemption_dscr.txt' };
const EXEMPT_HEADERS = { jur_exempt: 'acct,tax_district,exempt_cat,exempt_val', jur_value: 'acct,tax_district,tp_cd,pct_district,appraised_val,taxable_val',
  rates: 'RP_TYPE,tax_dist,name,exempt_cd,prop,curr,exempt_val,exempt_rate', dscr: 'exempt_cat,exemption_dscr' };

const BUILDING_MEMBERS = { building_res: 'building_res.txt.gz', building_other: 'building_other.txt.gz', structural_elem1: 'structural_elem1.txt.gz',
  structural_elem2: 'structural_elem2.txt.gz', fixtures: 'fixtures.txt.gz', extra_features: 'extra_features.txt.gz' };

/** Verifies the buildings capture (every receipt file against its sha256; the members the split reads). */
export async function openBuildings(dir0) {
  const dir = captureDir(dir0);
  const receipt = JSON.parse(readFileSync(path.join(dir, 'receipt.json'), 'utf8'));
  if (receipt.source !== BUILDINGS) throw new Error(`${dir}: receipt is for source ${receipt.source}, not ${BUILDINGS}`);
  const files = {};
  for (const f of receipt.files) {
    const sha = await sha256File(path.join(dir, f.name));
    if (sha !== f.sha256) throw new Error(`${path.join(dir, f.name)}: sha256 ${sha} is not the receipt's ${f.sha256}`);
    files[f.name] = f;
  }
  for (const m of Object.values(BUILDING_MEMBERS)) if (!files[m]) throw new Error(`${dir}: the receipt lists no ${m}`);
  let zipReceipt = null;
  if (files['Real_building_land.zip.receipt.json']) zipReceipt = JSON.parse(readFileSync(path.join(dir, 'Real_building_land.zip.receipt.json'), 'utf8'));
  const provenance = {
    request: sourceRequest(receipt.request.url),
    captured_at: receipt.capturedAt,
    archived_at: receipt.archivedAt,
    prepare_key: `prepare/${receipt.state}/${receipt.county}/${receipt.source}/${receipt.kind}/${receipt.captureId}/`,
    ...(zipReceipt ? { download: { sha256: zipReceipt.sha256, bytes: zipReceipt.bytes, last_modified: zipReceipt.headers?.['last-modified'] ?? null, fetched_at: zipReceipt.fetched_at } } : {}),
    members: Object.fromEntries(Object.entries(BUILDING_MEMBERS).map(([k, m]) => [k, { file: m, sha256: files[m].sha256 }])),
  };
  return { dir, provenance };
}

/** Verifies the exemptions capture (every receipt file against its sha256; the members the split reads). */
export async function openExempt(dir0) {
  const dir = captureDir(dir0);
  const receipt = JSON.parse(readFileSync(path.join(dir, 'receipt.json'), 'utf8'));
  if (receipt.source !== EXEMPT) throw new Error(`${dir}: receipt is for source ${receipt.source}, not ${EXEMPT}`);
  const files = {};
  for (const f of receipt.files) {
    const sha = await sha256File(path.join(dir, f.name));
    if (sha !== f.sha256) throw new Error(`${path.join(dir, f.name)}: sha256 ${sha} is not the receipt's ${f.sha256}`);
    files[f.name] = f;
  }
  for (const m of Object.values(EXEMPT_MEMBERS)) if (!files[m]) throw new Error(`${dir}: the receipt lists no ${m}`);
  let zipReceipt = null;
  if (files['Real_jur_exempt.zip.receipt.json']) zipReceipt = JSON.parse(readFileSync(path.join(dir, 'Real_jur_exempt.zip.receipt.json'), 'utf8'));
  const provenance = {
    request: sourceRequest(receipt.request.url),
    captured_at: receipt.capturedAt,
    archived_at: receipt.archivedAt,
    prepare_key: `prepare/${receipt.state}/${receipt.county}/${receipt.source}/${receipt.kind}/${receipt.captureId}/`,
    ...(zipReceipt ? { download: { sha256: zipReceipt.sha256, bytes: zipReceipt.bytes, last_modified: zipReceipt.headers?.['last-modified'] ?? null, fetched_at: zipReceipt.fetched_at } } : {}),
    members: Object.fromEntries(Object.entries(EXEMPT_MEMBERS).map(([k, m]) => [k, { file: m, sha256: files[m].sha256 }])),
  };
  return { dir, provenance };
}

const SHAPES = 'derived/parcels.ndjson.gz', SHAPES_SUMMARY = 'derived/parcels.summary.json';

/** Verifies the parcel shapes capture (receipt files, and the prepared file names the receipt's Parcels.zip). */
export async function openShapes(dir0) {
  const dir = captureDir(dir0);
  const receipt = JSON.parse(readFileSync(path.join(dir, 'receipt.json'), 'utf8'));
  if (receipt.source !== PARCELS) throw new Error(`${dir}: receipt is for source ${receipt.source}, not ${PARCELS}`);
  const files = {};
  for (const f of receipt.files) {
    const sha = await sha256File(path.join(dir, f.name));
    if (sha !== f.sha256) throw new Error(`${path.join(dir, f.name)}: sha256 ${sha} is not the receipt's ${f.sha256}`);
    files[f.name] = f;
  }
  if (!files['Parcels.zip']) throw new Error(`${dir}: the receipt lists no Parcels.zip`);
  const summary = JSON.parse(readFileSync(path.join(dir, SHAPES_SUMMARY), 'utf8'));
  if (summary.source_sha256 !== files['Parcels.zip'].sha256) throw new Error(`${SHAPES} was not prepared from the receipt's Parcels.zip (${summary.source_sha256})`);
  if (summary.crs_out !== 'EPSG:4326') throw new Error(`${SHAPES} is in ${summary.crs_out}, not EPSG:4326`);
  let zipReceipt = null;
  if (files['Parcels.zip.receipt.json']) zipReceipt = JSON.parse(readFileSync(path.join(dir, 'Parcels.zip.receipt.json'), 'utf8'));
  const provenance = {
    request: sourceRequest(receipt.request.url),
    captured_at: receipt.capturedAt,
    archived_at: receipt.archivedAt,
    prepare_key: `prepare/${receipt.state}/${receipt.county}/${receipt.source}/${receipt.kind}/${receipt.captureId}/`,
    ...(zipReceipt ? { download: { sha256: zipReceipt.sha256, bytes: zipReceipt.bytes, last_modified: zipReceipt.headers?.['last-modified'] ?? null, fetched_at: zipReceipt.fetched_at } } : {}),
    prepared: { file: SHAPES, sha256: await sha256File(path.join(dir, SHAPES)), layer: summary.layer, crs_in: summary.crs_in, crs_out: summary.crs_out,
      features: summary.features, script: 'harris/bulk/prepare_parcels.py' },
  };
  return { dir, provenance, summary };
}

/** parcels.ndjson.gz: one GIS feature per line, {fid, hcad_num, polygons: [[[lon, lat], ...], ...]}. */
export async function* shapeRows(file) {
  for await (const [n, l] of tsv(file)) {
    if (!l) continue;
    const o = JSON.parse(l);
    if (!Number.isInteger(o.fid) || typeof o.hcad_num !== 'string' || !Array.isArray(o.polygons)) throw new Error(`${SHAPES} line ${n}: not a feature`);
    yield o;
  }
}

/** Tab-separated lines with a header (latin1) -> { header, rows: async iterable of [lineNo, fields[]] }. */
async function* tsv(file) {
  const raw = createReadStream(file);
  const input = /\.gz$/.test(file) ? raw.pipe(createGunzip()) : raw;
  input.setEncoding('latin1');
  const rl = createInterface({ input, crlfDelay: Infinity });
  let n = 0;
  for await (const l of rl) { n++; yield [n, l]; }
}

const toObj = (head, r) => Object.fromEntries(head.map((h, i) => [h, r[i]]));

/** real_acct.txt rows as header -> text objects. One known row has a tab inside `mailto`: those 2 fields are rejoined. */
export async function* realAcctRows(file) {
  let head = null;
  for await (const [n, l] of tsv(file)) {
    if (!head) { head = l.split('\t').map((s) => s.trim()); continue; }
    if (!l) continue;
    let r = l.split('\t');
    if (r.length === head.length + 1) r = [r[0], r[1], `${r[2]}\t${r[3]}`, ...r.slice(4)];
    if (r.length !== head.length) throw new Error(`real_acct.txt line ${n}: ${r.length} fields, expected ${head.length}`);
    const o = toObj(head, r);
    if (!/^\d{13}$/.test(o.acct.trim()) || !/^\d{4}$/.test(o.yr.trim())) throw new Error(`real_acct.txt line ${n}: bad acct/yr`);
    if (str(o.site_addr_3) && !/^\d{5}/.test(str(o.site_addr_3))) throw new Error(`real_acct.txt line ${n}: misaligned row`);
    yield o;
  }
}

// rejoin: a row cut by a line break inside a field (HCAD extra_features.txt has 198) is rejoined with that break
// when its two pieces make exactly one row; anything else still fails.
async function* plainRows(file, name, check, header = null, rejoin = false) {
  let head = null; let held = null;
  for await (const [n, l] of tsv(file)) {
    const line = l.replace(/\r$/, '');
    if (!head) {
      head = line.split('\t').map((s) => s.trim());
      if (header && head.join() !== header) throw new Error(`${name} header ${head.join()}, expected ${header}`);
      continue;
    }
    let r;
    if (held) {
      const more = line.split('\t');
      if (held.r.length + more.length - 1 !== head.length) throw new Error(`${name} line ${held.n}: ${held.r.length} fields, expected ${head.length}`);
      r = [...held.r.slice(0, -1), `${held.r[held.r.length - 1]}\r\n${more[0]}`, ...more.slice(1)];
      held = null;
    } else {
      if (!line) continue;
      r = line.split('\t');
      if (rejoin && r.length < head.length) { held = { r, n }; continue; }
    }
    if (r.length !== head.length) throw new Error(`${name} line ${n}: ${r.length} fields, expected ${head.length}`);
    const o = toObj(head, r);
    check(o, n);
    yield o;
  }
  if (held) throw new Error(`${name} line ${held.n}: ${held.r.length} fields, expected ${head.length}`);
}

function parseArgs(argv) {
  const a = { sources: {}, out: null, parcels: null, limit: null, buckets: 256, tmp: null };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i], v = argv[i + 1];
    if (k === '--source') { const [n, d] = v.split('='); a.sources[n] = d; i++; }
    else if (k === '--out') { a.out = v; i++; }
    else if (k === '--parcels') { a.parcels = v; i++; }
    else if (k === '--limit') { a.limit = Number(v); i++; }
    else if (k === '--buckets') { a.buckets = Number(v); i++; }
    else if (k === '--tmp') { a.tmp = v; i++; }
    else throw new Error(`unknown option ${k}`);
  }
  if (!a.sources[SOURCE] || !a.out) throw new Error(`usage: split.mjs --source ${SOURCE}=<dir> [--source ${PARCELS}=<dir>] [--source ${EXEMPT}=<dir>] [--source ${BUILDINGS}=<dir>] --out <dir> [--parcels <file>] [--limit N]`);
  for (const n of Object.keys(a.sources)) if (![SOURCE, PARCELS, EXEMPT, BUILDINGS].includes(n)) throw new Error(`unknown source ${n} (Harris has ${SOURCE}, ${PARCELS}, ${EXEMPT} and ${BUILDINGS})`);
  if (a.limit != null && !(a.limit > 0)) throw new Error('--limit must be a positive number');
  return a;
}

const bucketOf = (k, n) => createHash('md5').update(k).digest().readUInt32BE(0) % n;

export async function split(opts) {
  const started = Date.now();
  const { dir, provenance, members, missing } = await openCapture(opts.sources[SOURCE]);
  const file = (k) => path.join(dir, members[k]);
  const optional = Object.keys(OPTIONAL).filter((k) => members[k]);
  const shapes = opts.sources[PARCELS] ? await openShapes(opts.sources[PARCELS]) : null;
  const exempt = opts.sources[EXEMPT] ? await openExempt(opts.sources[EXEMPT]) : null;
  const buildings = opts.sources[BUILDINGS] ? await openBuildings(opts.sources[BUILDINGS]) : null;
  for (const m of missing) console.error(`split: ${m} is not in capture ${provenance.prepare_key}: no ${m.replace(/\.txt\.gz$/, '')} rows in the zips`);
  const allow = opts.parcels ? new Set(readFileSync(opts.parcels, 'utf8').split(/\r?\n/).map((s) => s.trim()).filter(Boolean)) : null;
  mkdirSync(opts.out, { recursive: true });
  const tmp = mkdtempSync(path.join(opts.tmp || os.tmpdir(), 'harris-split-'));
  const stats = { real_acct_rows: 0, accounts_selected: 0, permit_rows: 0, permit_rows_kept: 0, tieback_rows: 0, tieback_rows_kept: 0, parcels_written: 0, bytes_written: 0, orphan_permit_accounts: 0, orphan_tieback_accounts: 0 };
  for (const k of optional) Object.assign(stats, { [`${k}_rows`]: 0, [`${k}_rows_kept`]: 0, [`orphan_${k}_accounts`]: 0 });
  if (missing.length) stats.missing_members = missing;
  if (buildings) for (const k of Object.keys(BUILDING_MEMBERS)) Object.assign(stats, { [`${k}_rows`]: 0, [`${k}_rows_kept`]: 0 });
  if (buildings) Object.assign(stats, { orphan_building_accounts: 0, accounts_with_building_rows: 0 });
  if (exempt) Object.assign(stats, { jur_exempt_rows: 0, jur_exempt_rows_kept: 0, jur_value_rows: 0, jur_value_rows_kept: 0, orphan_jur_exempt_accounts: 0, accounts_with_exemption_rows: 0 });
  if (shapes) Object.assign(stats, { gis_features: 0, gis_features_without_account: 0, gis_features_kept: 0, orphan_parcels_accounts: 0, accounts_with_shape: 0 });
  try {
    const outs = Array.from({ length: opts.buckets }, (_, i) => createWriteStream(path.join(tmp, `b${i}`)));
    const put = async (k, kind, row) => {
      const s = outs[bucketOf(k, opts.buckets)];
      if (!s.write(`${JSON.stringify([k, kind, row])}\n`)) await once(s, 'drain');
    };
    // 1. accounts (the anchor): selection by --parcels / --limit
    const selected = allow || opts.limit ? new Set() : null;
    for await (const o of realAcctRows(file('real_acct'))) {
      stats.real_acct_rows++;
      const k = o.acct.trim();
      if (allow && !allow.has(k)) continue;
      if (opts.limit && selected.size >= opts.limit) continue;
      if (selected) selected.add(k);
      stats.accounts_selected++;
      await put(k, 'real_acct', o);
    }
    // 2. permits and tiebacks of those accounts
    for await (const o of plainRows(file('permits'), 'permits.txt', (r, n) => { if (!/^\d{13}$/.test(r.acct.trim())) throw new Error(`permits.txt line ${n}: bad acct`); })) {
      stats.permit_rows++;
      const k = o.acct.trim();
      if (selected && !selected.has(k)) continue;
      stats.permit_rows_kept++;
      await put(k, 'permits', o);
    }
    for await (const o of plainRows(file('parcel_tieback'), 'parcel_tieback.txt', (r, n) => { if (!/^\d{13}$/.test(r.acct.trim())) throw new Error(`parcel_tieback.txt line ${n}: bad acct`); })) {
      stats.tieback_rows++;
      const keys = [...new Set([o.acct.trim(), (o.related_acct || '').trim()].filter((k) => /^\d{13}$/.test(k)))];
      for (const k of keys) {
        if (selected && !selected.has(k)) continue;
        stats.tieback_rows_kept++;
        await put(k, 'parcel_tieback', o);
      }
    }
    // owners and deeds of those accounts (captures that have them)
    for (const k of optional) {
      const name = members[k].replace(/\.gz$/, '');
      const check = (r, n) => { if (!/^\d{13}$/.test(r.acct.trim())) throw new Error(`${name} line ${n}: bad acct`); };
      for await (const o of plainRows(file(k), name, check, HEADERS[k])) {
        stats[`${k}_rows`]++;
        const key = o.acct.trim();
        if (selected && !selected.has(key)) continue;
        stats[`${k}_rows_kept`]++;
        await put(key, k, o);
      }
    }
    // GIS features (parcel shapes) of those accounts; a feature with no HCAD number is no account's
    if (shapes) {
      for await (const o of shapeRows(path.join(shapes.dir, SHAPES))) {
        stats.gis_features++;
        const k = o.hcad_num.trim();
        if (!/^\d{13}$/.test(k)) { stats.gis_features_without_account++; continue; }
        if (selected && !selected.has(k)) continue;
        stats.gis_features_kept++;
        await put(k, 'parcels', o);
      }
      if (stats.gis_features !== shapes.summary.features) throw new Error(`${SHAPES}: ${stats.gis_features} features, the summary says ${shapes.summary.features}`);
    }
    // exemption rows (jur_exempt.txt, one per taxing unit and category) and per-unit values (jur_value.txt)
    if (exempt) {
      for (const k of ['jur_exempt', 'jur_value']) {
        const name = EXEMPT_MEMBERS[k].replace(/\.gz$/, '');
        const check = (r, n) => { if (!/^\d{13}$/.test(r.acct.trim())) throw new Error(`${name} line ${n}: bad acct`); };
        for await (const o of plainRows(path.join(exempt.dir, EXEMPT_MEMBERS[k]), name, check, EXEMPT_HEADERS[k])) {
          stats[`${k}_rows`]++;
          const key = o.acct.trim();
          if (selected && !selected.has(key)) continue;
          stats[`${k}_rows_kept`]++;
          await put(key, k, o);
        }
      }
    }
    // building rows (Real_building_land.zip members), each file as written
    if (buildings) {
      for (const [k, m] of Object.entries(BUILDING_MEMBERS)) {
        const name = m.replace(/\.gz$/, '');
        const check = (r, n) => { if (!/^\d{13}$/.test(r.acct.trim())) throw new Error(`${name} line ${n}: bad acct`); };
        for await (const o of plainRows(path.join(buildings.dir, m), name, check, null, true)) {
          stats[`${k}_rows`]++;
          const key = o.acct.trim();
          if (selected && !selected.has(key)) continue;
          stats[`${k}_rows_kept`]++;
          await put(key, k, o);
        }
      }
    }
    await Promise.all(outs.map((s) => new Promise((res, rej) => s.end((e) => (e ? rej(e) : res())))));
    // 3. the jurisdiction code table (small)
    const jur = new Map();
    for await (const o of plainRows(file('jurisdictions'), 'desc_r_12_real_jurisdictions.txt', () => {})) jur.set(o.Code.trim(), o);
    // the tax rate table (small): rows per taxing unit
    const rates = new Map();
    if (exempt) {
      for await (const o of plainRows(path.join(exempt.dir, EXEMPT_MEMBERS.rates), EXEMPT_MEMBERS.rates, () => {}, EXEMPT_HEADERS.rates)) {
        const k = o.tax_dist.trim();
        if (!rates.has(k)) rates.set(k, []);
        rates.get(k).push(o);
      }
    }

    // 4. zips, bucket by bucket
    const found = new Set();
    for (let i = 0; i < opts.buckets; i++) {
      const per = new Map();
      for (const line of readFileSync(path.join(tmp, `b${i}`), 'utf8').split('\n')) {
        if (!line) continue;
        const [k, kind, row] = JSON.parse(line);
        let g = per.get(k);
        if (!g) per.set(k, (g = { real_acct: [], permits: [], parcel_tieback: [], parcels: [], jur_exempt: [], jur_value: [], ...Object.fromEntries(Object.keys(BUILDING_MEMBERS).map((b) => [b, []])), ...Object.fromEntries(optional.map((o) => [o, []])) }));
        g[kind].push(row);
      }
      for (const pid of [...per.keys()].sort()) {
        const g = per.get(pid);
        if (!g.real_acct.length) {
          if (g.permits.length) stats.orphan_permit_accounts++;
          if (g.parcel_tieback.length) stats.orphan_tieback_accounts++;
          for (const o of optional) if (g[o].length) stats[`orphan_${o}_accounts`]++;
          if (g.parcels.length) stats.orphan_parcels_accounts++;
          if (g.jur_exempt.length) stats.orphan_jur_exempt_accounts++;
          if (Object.keys(BUILDING_MEMBERS).some((b) => g[b].length)) stats.orphan_building_accounts++;
          continue;
        }
        if (g.real_acct.length > 1) throw new Error(`account ${pid} has ${g.real_acct.length} real_acct rows`);
        found.add(pid);
        const a = g.real_acct[0];
        const codes = new Set([...(str(a.jurs) || '').split(' '), ...g.permits.map((p) => str(p.agency_id))].filter(Boolean));
        const { parcels, jur_exempt, jur_value, building_res, building_other, structural_elem1, structural_elem2, fixtures, extra_features, ...rest } = g;
        const bRecords = { building_res, building_other, structural_elem1, structural_elem2, fixtures, extra_features };
        const records = { ...rest, jurisdictions: [...codes].sort().filter((c) => jur.has(c)).map((c) => jur.get(c)) };
        const { parcel, address, request } = seedFiles(a, provenance.request);
        // each capture names its own request, so elephant-cli (--embed-captures) links each source_document to the
        // request it was fetched with, not to every request the handler wrote
        const captures = [{ name: SOURCE, path: `captures/${SOURCE}.json`, request: provenance.request }];
        const prov = { [SOURCE]: provenance };
        const extra = [];
        if (shapes && parcels.length) {
          captures.push({ name: PARCELS, path: `captures/${PARCELS}.json`, request: shapes.provenance.request });
          prov[PARCELS] = shapes.provenance;
          parcels.sort((x, y) => x.fid - y.fid);
          extra.push([`captures/${PARCELS}.json`, JSON.stringify({ parcel_identifier: pid, source: shapes.provenance, records: { parcels } })]);
          stats.accounts_with_shape++;
        }
        if (exempt && jur_exempt.length) {
          captures.push({ name: EXEMPT, path: `captures/${EXEMPT}.json`, request: exempt.provenance.request });
          prov[EXEMPT] = exempt.provenance;
          // per taxing unit, the rate rows of the account's own categories, or the unit's first row when none is listed
          // (`curr`, the unit's current rate, is the same on every row of a unit)
          const units = [...new Set(jur_exempt.map((r) => r.tax_district.trim()))].sort();
          const rateRows = units.flatMap((u) => {
            const all = rates.get(u) || [];
            const cats = new Set(jur_exempt.filter((r) => r.tax_district.trim() === u).map((r) => r.exempt_cat.trim()));
            const own = all.filter((r) => cats.has(r.exempt_cd.trim()));
            return own.length ? own : all.slice(0, 1);
          });
          extra.push([`captures/${EXEMPT}.json`, JSON.stringify({ parcel_identifier: pid, source: exempt.provenance, records: { jur_exempt, jur_value, rates: rateRows } })]);
          stats.accounts_with_exemption_rows++;
        }
        if (buildings && Object.values(bRecords).some((v) => v.length)) {
          captures.push({ name: BUILDINGS, path: `captures/${BUILDINGS}.json`, request: buildings.provenance.request });
          prov[BUILDINGS] = buildings.provenance;
          extra.push([`captures/${BUILDINGS}.json`, JSON.stringify({ parcel_identifier: pid, source: buildings.provenance, records: bRecords })]);
          stats.accounts_with_building_rows++;
        }
        const zip = zipFiles([
          ['parcel.json', JSON.stringify(parcel)],
          ['address.json', JSON.stringify(address)],
          ['source_http_request.json', JSON.stringify(request)],
          ['captures.json', JSON.stringify({ captures, provenance: prov })],
          [`captures/${SOURCE}.json`, JSON.stringify({ parcel_identifier: pid, source: provenance, records })],
          ...extra,
        ]);
        writeFileSync(path.join(opts.out, `${pid}.zip`), zip);
        stats.parcels_written++; stats.bytes_written += zip.length;
      }
    }
    if (allow) stats.parcels_requested_not_in_roll = [...allow].filter((p) => !found.has(p)).sort();
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  stats.seconds = Math.round((Date.now() - started) / 100) / 10;
  return { county: 'harris-tx', source: provenance, ...(shapes ? { shapes: shapes.provenance } : {}), ...(exempt ? { exempt: exempt.provenance } : {}), ...(buildings ? { buildings: buildings.provenance } : {}), stats };
}

if (process.argv[1] === import.meta.filename) {
  const opts = parseArgs(process.argv.slice(2));
  const summary = await split(opts);
  writeFileSync(path.join(opts.out, 'split-summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
  console.log(JSON.stringify(summary.stats));
}
