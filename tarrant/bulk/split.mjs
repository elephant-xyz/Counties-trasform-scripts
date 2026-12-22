#!/usr/bin/env node
// Tarrant County, TX: split the raw archived TAD files into one `elephant-cli package` input zip per account.
//
//   node tarrant/bulk/split.mjs --source cama=<dir> --source gis-parcels=<dir> --source registered-seeds=<dir>
//                               --out <dir> [--parcels <file>] [--limit N] [--buckets 256] [--tmp <dir>]
//                               [--expect-group-cid <cid>] [--new-seeds]
//
// --source cama=<dir>         local copy of s3://elephant-oracle-prepare/prepare/tx/tarrant/cama/ (or its bulk/
//                             folder): the capture folders holding PropertyData.zip and TP_All_Taxing_Units.zip,
//                             each with its receipt.json
// --source gis-parcels=<dir>  local copy of .../gis-parcels/ (one capture: ids.json.gz, pages/page-NNNN.json.gz and
//                             their .receipt.json)
// --source registered-seeds=<dir>  the Seeds of the published Atlas County group (receipt.json +
//                             registered-seeds.ndjson.gz, _shared/registered-seeds/build.py; archived at
//                             prepare/tx/tarrant/registered-seeds/<county group cid>/), built with --geometry.
//                             Required: without it every parcel would get a new property ID. The receipt must be
//                             Tarrant's (county tarrant-tx); at least 95% of its accounts must be in PropertyData.
// --source cama-history=<dir> optional: local copy of .../tarrant/cama-history/bulk/ (one capture per earlier certified
//                             roll, PropertyData_<YYYY>(Certified).ZIP, TAD's legacy PropertyData layout); each parcel
//                             account's rows of each year go in captures/cama-history.json
//                             {parcel_identifier, source: {<year>: provenance}, records: {<year>: {header, rows}},
//                             supplemental_source, supplemental: {<file>: {header, rows}}} (the latest year's
//                             PropertyDataSupplemental_<R|C>_<YYYY>(Certified).ZIP rows)
// --expect-group-cid          the Atlas County group CID the lookup must have been built from (receipt.source.cid)
// --new-seeds                 run without the lookup (tests only: every Seed is built anew); needs --limit or --parcels
// --parcels                   only these accounts (first column of each line; padded to TAD's 8 digits)
// --limit                     at most N accounts (the first N real-property accounts of PropertyData, in file order)
// --out                       <out>/<account>.zip per account and <out>/split-summary.json
//
// The parcels are the real-property accounts of PropertyData(Delimited).txt (RP = R or C), as in the County publish.
// Every archived file is checked against its capture receipt's sha256, and every ArcGIS page body against its page
// receipt, before it is used. Each source is streamed once (the 14 GB True Prodigy APPRAISAL_INFO member is inflated
// as a stream) into gzip hash buckets on disk, then the zips are written bucket by bucket: memory holds one bucket.
// Records are kept verbatim: PropertyData lines (with the header line), APPRAISAL_INFO lines, ArcGIS features. The
// Seed (parcel.json, address.json) is the registered Seed for an account in the published group, else the handler's
// own seedFor(); either way without request_identifier and source_http_request (lexicon #225, so every property CID is
// a new one), and the Seed's request (the parcel's) is written as source_http_request.json. The account's published boundaries (geometry objects) go in captures/registered-geometry.json
// and the handler writes them in place of the OD_Parcels ones; an account without published geometry falls back to
// OD_Parcels. Accounts of the lookup that PropertyData no longer has are listed in <out>/registered-not-in-raw.txt.
// Same inputs, same bytes.
//
// Each zip: parcel.json, address.json, source_http_request.json, captures.json ({captures: [{name, path,
//                              ...provenance}], seed: {registered, property_cid (the published one this Seed
//                              replaces), source: the lookup's receipt source and sha256, address_request: the
//                              Seed address's own request when it is not the parcel's (the situs file)}}),
//   captures/cama.json         {parcel_identifier, source: {property_data, appraisal_info, improvement_info,
//                                improvement_detail, improvement_detail_attr}, records: {property_data: {header,
//                                rows: [line]}, appraisal_info: {rows: [line]}, improvement_info: {rows: [line]},
//                                improvement_detail: {rows: [line]}, improvement_detail_attr: {rows: [line]}}}
//   captures/gis-parcels.json  {parcel_identifier, source, records: [{page, request, attributes, geometry}]}
//   captures/registered-geometry.json  {parcel_identifier, property_cid, source, geometry: [object]} (published
//                              boundaries; only for a registered Seed whose property has geometry in the group)
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, mkdirSync, readFileSync, writeFileSync, rmSync, openSync, readSync, closeSync, fstatSync, existsSync, readdirSync, statSync } from 'node:fs';
import { once } from 'node:events';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { createGzip, createGunzip, createInflateRaw, gunzipSync } from 'node:zlib';
import { Transform } from 'node:stream';
import { StringDecoder } from 'node:string_decoder';
import { zipFiles } from './zip.mjs';
import { seedFor, pad, bareSeed } from './handler.js';
import { openRegisteredSeeds, registeredSeeds, chooseSeed, cidOf } from './registered-seeds.mjs';

// ---- zip member streaming (zip64 aware; from bulk/split.mjs) ----
function zipEntries(file) {
  const fd = openSync(file, 'r');
  try {
    const size = fstatSync(fd).size;
    const tail = Buffer.alloc(Math.min(size, 65557));
    readSync(fd, tail, 0, tail.length, size - tail.length);
    const eocd = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    if (eocd < 0) throw new Error(`${file}: not a zip`);
    let count = tail.readUInt16LE(eocd + 10); let cdSize = tail.readUInt32LE(eocd + 12); let cdOffset = tail.readUInt32LE(eocd + 16);
    if (cdOffset === 0xffffffff || count === 0xffff) {
      const loc = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x06, 0x07]));
      const z64 = Buffer.alloc(56); readSync(fd, z64, 0, 56, Number(tail.readBigUInt64LE(loc + 8)));
      count = Number(z64.readBigUInt64LE(32)); cdSize = Number(z64.readBigUInt64LE(40)); cdOffset = Number(z64.readBigUInt64LE(48));
    }
    const cd = Buffer.alloc(cdSize); readSync(fd, cd, 0, cdSize, cdOffset);
    const entries = [];
    for (let p = 0, i = 0; i < count; i++) {
      const method = cd.readUInt16LE(p + 10);
      let csize = cd.readUInt32LE(p + 20); let usize = cd.readUInt32LE(p + 24);
      const nlen = cd.readUInt16LE(p + 28); const xlen = cd.readUInt16LE(p + 30); const clen = cd.readUInt16LE(p + 32);
      let offset = cd.readUInt32LE(p + 42);
      const name = cd.toString('utf8', p + 46, p + 46 + nlen);
      for (let x = p + 46 + nlen; x < p + 46 + nlen + xlen;) { // zip64 extra field
        const id = cd.readUInt16LE(x); const len = cd.readUInt16LE(x + 2); let q = x + 4;
        if (id === 1) {
          if (usize === 0xffffffff) { usize = Number(cd.readBigUInt64LE(q)); q += 8; }
          if (csize === 0xffffffff) { csize = Number(cd.readBigUInt64LE(q)); q += 8; }
          if (offset === 0xffffffff) { offset = Number(cd.readBigUInt64LE(q)); q += 8; }
        }
        x += 4 + len;
      }
      entries.push({ name, method, csize, usize, offset });
      p += 46 + nlen + xlen + clen;
    }
    const local = Buffer.alloc(30);
    for (const e of entries) { readSync(fd, local, 0, 30, e.offset); e.dataStart = e.offset + 30 + local.readUInt16LE(26) + local.readUInt16LE(28); }
    return entries;
  } finally { closeSync(fd); }
}
function memberStream(zipPath, member) {
  if (member.csize === 0) return null;
  const raw = createReadStream(zipPath, { start: member.dataStart, end: member.dataStart + member.csize - 1 });
  if (member.method === 8) return raw.pipe(createInflateRaw());
  if (member.method === 0) return raw;
  throw new Error(`${zipPath}: ${member.name} uses compression method ${member.method}`);
}

// True Prodigy improvement members: [bucket kind, records key, member name]
const IMPROVEMENT_MEMBERS = [
  ['ii', 'improvement_info', /_APPRAISAL_IMPROVEMENT_INFO\.TXT$/],
  ['id', 'improvement_detail', /_APPRAISAL_IMPROVEMENT_DETAIL\.TXT$/],
  ['ia', 'improvement_detail_attr', /_APPRAISAL_IMPROVEMENT_DETAIL_ATTR\.TXT$/],
];

// A text member as UTF-8 text: TAD writes some files as UTF-16LE with a byte-order mark (the 2025 supplemental files),
// the others as single-byte text (read as before: bytes passed through). A UTF-8 BOM is dropped.
function textStream(input) {
  let decoder = null; let first = true;
  return input.pipe(new Transform({
    transform(chunk, _enc, cb) {
      if (first) {
        first = false;
        if (chunk[0] === 0xff && chunk[1] === 0xfe) { decoder = new StringDecoder('utf16le'); chunk = chunk.subarray(2); }
        else if (chunk[0] === 0xef && chunk[1] === 0xbb && chunk[2] === 0xbf) chunk = chunk.subarray(3);
      }
      cb(null, decoder ? Buffer.from(decoder.write(chunk), 'utf8') : chunk);
    },
    flush(cb) { cb(null, decoder ? Buffer.from(decoder.end(), 'utf8') : null); },
  }));
}

// ---- captures ----
const sha256File = async (file) => { const h = createHash('sha256'); for await (const c of createReadStream(file)) h.update(c); return h.digest('hex'); };
const sha256 = (b) => createHash('sha256').update(b).digest('hex');
function findReceipts(dir, depth = 0, out = []) {
  if (existsSync(path.join(dir, 'receipt.json'))) {
    const r = JSON.parse(readFileSync(path.join(dir, 'receipt.json'), 'utf8'));
    if (r.schema === 'oracle.prepare-receipt.v1') out.push({ dir, receipt: r });
  }
  if (depth < 3) for (const n of readdirSync(dir).sort()) { const p = path.join(dir, n); if (n !== 'pages' && statSync(p).isDirectory()) findReceipts(p, depth + 1, out); }
  return out;
}
// The capture whose receipt lists `file`; several -> the latest capturedAt (ties: capture id), recorded in the summary.
function pickCapture(caps, file, label) {
  const c = caps.filter((x) => x.receipt.files.some((f) => f.name === file));
  if (!c.length) throw new Error(`${label}: no capture lists ${file}`);
  c.sort((a, b) => (a.receipt.capturedAt < b.receipt.capturedAt ? 1 : a.receipt.capturedAt > b.receipt.capturedAt ? -1 : a.receipt.captureId < b.receipt.captureId ? -1 : 1));
  return c[0];
}
async function verifyCapture({ dir, receipt }) {
  for (const f of receipt.files) {
    const p = path.join(dir, f.name);
    if (!existsSync(p)) throw new Error(`${p}: listed in ${dir}/receipt.json but missing`);
    const sha = await sha256File(p);
    if (sha !== f.sha256) throw new Error(`${p}: sha256 ${sha} is not the receipt's ${f.sha256}`);
  }
}
const prepareKey = (r, name) => `prepare/${r.state}/${r.county}/${r.source}/${r.kind}/${r.captureId}/${name}`;
// One archived bulk file -> its provenance (capture receipt + the download's own receipt)
function fileProvenance(cap, file, member) {
  const r = cap.receipt; const f = r.files.find((x) => x.name === file);
  const dl = r.files.some((x) => x.name === `${file}.receipt.json`) ? JSON.parse(readFileSync(path.join(cap.dir, `${file}.receipt.json`), 'utf8')) : {};
  return {
    request: dl.request || r.request, capture_id: r.captureId, captured_at: r.capturedAt, fetched_at: dl.fetched_at ?? null,
    last_modified: dl.last_modified ?? null, http_status: dl.status ?? null, prepare_key: prepareKey(r, file), sha256: f.sha256,
    ...(member ? { member } : {}),
  };
}

// ---- hash buckets: gzip JSON lines on disk ----
class Buckets {
  constructor(dir, n) {
    this.dir = dir; this.n = n; rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
    this.files = [];
    this.streams = Array.from({ length: n }, (_, i) => { const gz = createGzip({ level: 1 }); const ws = createWriteStream(this.file(i)); gz.pipe(ws); this.files.push(ws); return gz; });
  }
  file(i) { return path.join(this.dir, `b${String(i).padStart(4, '0')}.jsonl.gz`); }
  index(pid) { let h = 2166136261; for (let i = 0; i < pid.length; i++) { h ^= pid.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) % this.n; }
  async put(pid, kind, value) {
    const s = this.streams[this.index(pid)];
    if (!s.write(JSON.stringify([pid, kind, value]) + '\n')) await once(s, 'drain');
  }
  async close() {
    await Promise.all(this.streams.map((s, i) => { const done = once(this.files[i], 'close'); s.end(); return done; }));
  }
}

// ---- main ----
function parseArgs(argv) {
  const a = { sources: {}, buckets: 256 };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i]; const v = argv[i + 1];
    if (k === '--source') { const [n, ...d] = v.split('='); a.sources[n] = d.join('='); i++; }
    else if (k === '--out') { a.out = v; i++; }
    else if (k === '--parcels') { a.parcels = v; i++; }
    else if (k === '--limit') { a.limit = Number(v); i++; }
    else if (k === '--buckets') { a.buckets = Number(v); i++; }
    else if (k === '--tmp') { a.tmp = v; i++; }
    else if (k === '--expect-group-cid') { a.expectGroupCid = v; i++; }
    else if (k === '--new-seeds') a.newSeeds = true;
    else throw new Error(`unknown argument ${k}`);
  }
  if (!a.out || !a.sources.cama || !a.sources['gis-parcels']) throw new Error('usage: split.mjs --source cama=<dir> --source gis-parcels=<dir> --source registered-seeds=<dir> --out <dir> [--parcels f] [--limit N] [--expect-group-cid cid] [--new-seeds]');
  if (a.limit != null && !(Number.isInteger(a.limit) && a.limit > 0)) throw new Error('--limit must be a positive integer');
  return a;
}

export async function split(args) {
  if (!args.sources['registered-seeds'] && !args.newSeeds) throw new Error('--source registered-seeds=<dir> is required (it keeps the published property IDs; --new-seeds builds every Seed anew, for tests only)');
  if (args.sources['registered-seeds'] && args.newSeeds) throw new Error('--new-seeds and --source registered-seeds exclude each other');
  if (args.newSeeds && !args.limit && !args.parcels) throw new Error('--new-seeds needs --limit or --parcels (it is for tests; a full run must keep the published property IDs)');
  const t0 = Date.now();
  const log = (m) => process.stderr.write(`[split ${((Date.now() - t0) / 1000).toFixed(0)}s] ${m}\n`);
  const cama = findReceipts(args.sources.cama).filter((c) => c.receipt.source === 'cama');
  const pdCap = pickCapture(cama, 'PropertyData.zip', 'cama');
  const tpCap = pickCapture(cama, 'TP_All_Taxing_Units.zip', 'cama');
  const gis = findReceipts(args.sources['gis-parcels']).filter((c) => c.receipt.source === 'gis-parcels');
  if (gis.length !== 1) throw new Error(`gis-parcels: expected one capture, found ${gis.length}`);
  const gisCap = gis[0];
  for (const c of [pdCap, tpCap, gisCap]) { log(`verify ${c.dir}`); await verifyCapture(c); }
  const lookup = args.sources['registered-seeds'] ? openRegisteredSeeds(args.sources['registered-seeds'], { county: 'tarrant-tx', groupCid: args.expectGroupCid }) : null;
  if (lookup && lookup.receipt.with_geometry == null) throw new Error('the registered Seeds lookup was built without --geometry (Tarrant carries the published boundaries)');
  const seedSource = lookup ? { ...lookup.receipt.source, sha256: lookup.receipt.files.find((f) => f.name === 'registered-seeds.ndjson.gz').sha256 } : null;

  const allow = args.parcels ? new Set(readFileSync(args.parcels, 'utf8').split('\n').map((l) => l.split(/[\t,\s]/)[0].trim()).filter(Boolean).map(pad)) : null;
  const tmp = args.tmp || path.join(args.out, '.buckets');
  mkdirSync(args.out, { recursive: true });
  const buckets = new Buckets(tmp, args.buckets);
  const summary = { captures: {}, property_data_rows_by_rp: {}, accounts: 0, accounts_with_several_rows: 0, appraisal_info_rows_read: 0, appraisal_info_rows_kept: 0, accounts_with_appraisal_info: 0, gis_pages: 0, gis_features: 0, gis_features_kept: 0, accounts_with_geometry: 0, zips: 0, missing_from_allowlist: [], registered_seeds: seedSource, lookup_entries: 0, lookup_in_raw: 0, seed_registered: 0, seed_new: 0, registered_not_in_raw: 0, geometry_registered: 0, geometry_from_gis: 0, geometry_none: 0 };

  // 1. PropertyData: the parcel list (RP R or C) and its rows.
  const pdZip = path.join(pdCap.dir, 'PropertyData.zip');
  const pdMember = zipEntries(pdZip).find((e) => /^PropertyData.*\.txt$/i.test(e.name));
  if (!pdMember) throw new Error(`${pdZip}: no PropertyData member`);
  const provenance = { property_data: fileProvenance(pdCap, 'PropertyData.zip', pdMember.name) };
  let header = null; const accounts = new Map(); const byGisLink = new Map(); const rawAll = new Set();
  for await (const line of createInterface({ input: memberStream(pdZip, pdMember), crlfDelay: Infinity })) {
    if (!line) continue;
    if (header == null) { header = line; continue; }
    const f = line.split('|');
    summary.property_data_rows_by_rp[f[0]] = (summary.property_data_rows_by_rp[f[0]] || 0) + 1;
    if (f[0] !== 'R' && f[0] !== 'C') continue;
    const pid = pad(f[2]);
    rawAll.add(pid);
    let n = accounts.get(pid);
    if (n == null) {
      if (allow && !allow.has(pid)) continue;
      if (args.limit && accounts.size >= args.limit) continue;
      n = 0;
      const gl = f[53] == null ? '' : f[53].trim(); // GIS_Link
      if (gl) { const l = byGisLink.get(gl); if (l) l.push(pid); else byGisLink.set(gl, [pid]); }
    }
    accounts.set(pid, n + 1);
    await buckets.put(pid, 'pd', line);
  }
  if (!header || header.split('|')[53] !== 'GIS_Link' || header.split('|')[2] !== 'Account_Num') throw new Error('PropertyData header is not the expected layout');
  summary.accounts = accounts.size;
  summary.accounts_with_several_rows = [...accounts.values()].filter((n) => n > 1).length;
  if (allow) summary.missing_from_allowlist = [...allow].filter((p) => !accounts.has(p)).sort();
  log(`PropertyData: ${accounts.size} accounts`);

  // 2. True Prodigy APPRAISAL_INFO: every row of a parcel account, verbatim.
  const tpZip = path.join(tpCap.dir, 'TP_All_Taxing_Units.zip');
  const tpMember = zipEntries(tpZip).find((e) => /_APPRAISAL_INFO\.TXT$/.test(e.name));
  if (!tpMember) throw new Error(`${tpZip}: no *_APPRAISAL_INFO.TXT member`);
  provenance.appraisal_info = fileProvenance(tpCap, 'TP_All_Taxing_Units.zip', tpMember.name);
  const withTp = new Set();
  for await (const line of createInterface({ input: memberStream(tpZip, tpMember), crlfDelay: Infinity })) {
    if (!line) continue;
    summary.appraisal_info_rows_read++;
    if (summary.appraisal_info_rows_read % 200000 === 0) log(`APPRAISAL_INFO: ${summary.appraisal_info_rows_read} rows`);
    const id = Number(line.slice(0, 12));
    if (!Number.isFinite(id)) continue;
    const pid = pad(String(id));
    if (!accounts.has(pid)) continue;
    summary.appraisal_info_rows_kept++; withTp.add(pid);
    await buckets.put(pid, 'tp', line);
  }
  summary.accounts_with_appraisal_info = withTp.size;
  log(`APPRAISAL_INFO: ${summary.appraisal_info_rows_kept} rows for ${withTp.size} accounts`);
  // 2b. True Prodigy improvements (file #7 IMPROVEMENT_INFO, #8 IMPROVEMENT_DETAIL, #9 IMPROVEMENT_DETAIL_ATTR): every
  // row of a parcel account, verbatim (prop_id in cols 1-12, as in APPRAISAL_INFO). A member the archived zip does not
  // hold is counted in the summary (improvement_members_missing) and its records stay empty.
  summary.improvement_members_missing = [];
  const tpEntries = zipEntries(tpZip);
  for (const [kind, key, re] of IMPROVEMENT_MEMBERS) {
    const member = tpEntries.find((e) => re.test(e.name));
    if (!member) { summary.improvement_members_missing.push(key); continue; }
    provenance[key] = fileProvenance(tpCap, 'TP_All_Taxing_Units.zip', member.name);
    let read = 0; let kept = 0; const acc = new Set();
    const input = memberStream(tpZip, member);
    if (input) {
      for await (const line of createInterface({ input, crlfDelay: Infinity })) {
        if (!line) continue;
        read++;
        const id = Number(line.slice(0, 12));
        if (!Number.isFinite(id)) continue;
        const pid = pad(String(id));
        if (!accounts.has(pid)) continue;
        kept++; acc.add(pid);
        await buckets.put(pid, kind, line);
      }
    }
    summary[`${key}_rows_read`] = read; summary[`${key}_rows_kept`] = kept; summary[`accounts_with_${key}`] = acc.size;
    log(`${member.name}: ${kept} rows for ${acc.size} accounts`);
  }

  // 2c. Earlier certified rolls (--source cama-history: one capture per PropertyData_<YYYY>(Certified).ZIP, the same
  // PropertyData layout): every R/C row of a parcel account, verbatim, by roll year. Optional.
  const history = {}; const supplemental = {};
  if (args.sources['cama-history']) {
    const hcaps = findReceipts(args.sources['cama-history']).filter((c) => c.receipt.source === 'cama-history');
    const byYear = new Map();
    for (const c of hcaps) for (const f of c.receipt.files) { const m = /^PropertyData_(\d{4})\(Certified\)\.ZIP$/i.exec(f.name); if (m) (byYear.get(m[1]) || byYear.set(m[1], []).get(m[1])).push([c, f.name]); }
    if (!byYear.size) throw new Error(`${args.sources['cama-history']}: no PropertyData_<YYYY>(Certified).ZIP capture`);
    for (const year of [...byYear.keys()].sort()) {
      const [c, file] = byYear.get(year).sort((a, b) => (a[0].receipt.capturedAt < b[0].receipt.capturedAt ? 1 : -1))[0]; // latest capture of the year
      log(`verify ${c.dir}`); await verifyCapture(c);
      const z = path.join(c.dir, file);
      const member = zipEntries(z).find((e) => /\.txt$/i.test(e.name));
      if (!member) throw new Error(`${z}: no .txt member`);
      let hdr = null; let read = 0; let kept = 0;
      for await (const line of createInterface({ input: textStream(memberStream(z, member)), crlfDelay: Infinity })) {
        if (!line) continue;
        if (hdr == null) { hdr = line; const h = hdr.split('|'); if (h[0] !== 'RP' || h[2] !== 'Account_Num' || h[1] !== 'Appraisal_Year') throw new Error(`${z}: header is not the PropertyData layout`); continue; }
        read++;
        const f = line.split('|');
        if (f[0] !== 'R' && f[0] !== 'C') continue;
        const pid = pad(f[2]);
        if (!accounts.has(pid)) continue;
        kept++;
        await buckets.put(pid, 'hist', [year, line]);
      }
      history[year] = { ...fileProvenance(c, file, member.name), header: hdr };
      summary[`history_${year}_rows_read`] = read; summary[`history_${year}_rows_kept`] = kept;
      log(`${file}: ${kept} rows of parcel accounts`);
    }
    summary.history_years = Object.keys(history);
    // the latest year's supplemental files (R and C; P and M are not parcels): every row of a parcel account, verbatim
    const sup = new Map();
    for (const c of hcaps) for (const f of c.receipt.files) { const m = /^PropertyDataSupplemental_([RC])_(\d{4})\(Certified\)\.ZIP$/i.exec(f.name); if (m) (sup.get(m[2]) || sup.set(m[2], []).get(m[2])).push([c, f.name]); }
    if (sup.size) {
      const year = [...sup.keys()].sort().at(-1);
      for (const [c, file] of sup.get(year).sort((a, b) => (a[1] < b[1] ? -1 : 1))) {
        log(`verify ${c.dir}`); await verifyCapture(c);
        const z = path.join(c.dir, file);
        const member = zipEntries(z).find((e) => /\.txt$/i.test(e.name));
        if (!member) throw new Error(`${z}: no .txt member`);
        let hdr = null; let kept = 0;
        for await (const line of createInterface({ input: textStream(memberStream(z, member)), crlfDelay: Infinity })) {
          if (!line) continue;
          if (hdr == null) { hdr = line; const h = hdr.split('|'); if (h[2] !== 'AccountNumber' || !h.includes('NumberofStories')) throw new Error(`${z}: header is not the supplemental layout`); continue; }
          const f = line.split('|');
          if (f[0] !== 'R' && f[0] !== 'C') continue;
          const pid = pad(f[2]);
          if (!accounts.has(pid)) continue;
          kept++;
          await buckets.put(pid, 'sup', [file, line]);
        }
        supplemental[file] = { ...fileProvenance(c, file, member.name), year, header: hdr };
        summary[`supplemental_${file}_rows_kept`] = kept;
      }
    }
  }

  // 3. OD_Parcels pages (in page order): every feature whose TAXPIN is a parcel's GIS_Link.
  const pageDir = path.join(gisCap.dir, 'pages');
  const pages = readdirSync(pageDir).filter((f) => f.endsWith('.receipt.json')).sort();
  const withGeo = new Set();
  for (const f of pages) {
    const rec = JSON.parse(readFileSync(path.join(pageDir, f), 'utf8'));
    const page = `pages/${f.replace('.receipt.json', '')}`;
    const body = gunzipSync(readFileSync(path.join(pageDir, f.replace('.receipt.json', '.json.gz'))));
    if (sha256(body) !== rec.sha256) throw new Error(`${page}: body sha256 does not match its page receipt`);
    summary.gis_pages++;
    for (const ft of JSON.parse(body.toString('utf8')).features || []) {
      summary.gis_features++;
      const pin = String(ft.attributes.TAXPIN ?? '').trim();
      const pids = pin ? byGisLink.get(pin) : null;
      if (!pids) continue;
      summary.gis_features_kept++;
      for (const pid of pids) { withGeo.add(pid); await buckets.put(pid, 'gis', { page, request: rec.request, response_sha256: rec.sha256, fetched_at: rec.fetched_at, attributes: ft.attributes, geometry: ft.geometry ?? null }); }
    }
  }
  summary.accounts_with_geometry = withGeo.size;
  const gr = gisCap.receipt;
  const gisSource = { request: gr.request, capture_id: gr.captureId, captured_at: gr.capturedAt, prepare_prefix: prepareKey(gr, ''), pages: pages.length };
  summary.captures = { ...provenance, gis_parcels: gisSource, ...(Object.keys(history).length ? { cama_history: Object.fromEntries(Object.entries(history).map(([y, { header: _h, ...p }]) => [y, p])) } : {}) };
  log(`OD_Parcels: ${summary.gis_features_kept} features for ${withGeo.size} accounts`);

  // 4. Registered Seeds: one line per published account; one the selected PropertyData accounts no longer have is
  // listed (not with --limit, which cannot tell).
  const notInRaw = []; const seedAddressChanged = [];
  if (lookup) {
    for await (const entry of registeredSeeds(lookup.file, lookup.receipt.properties)) {
      const pid = entry.parcel_identifier;
      if (pid == null || pad(pid) !== pid) throw new Error(`registered Seeds lookup: parcel_identifier ${JSON.stringify(pid)} is not an 8-digit TAD account`);
      summary.lookup_entries++;
      if (rawAll.has(pid)) summary.lookup_in_raw++;
      if (!accounts.has(pid)) { if (!args.limit && (!allow || allow.has(pid))) notInRaw.push(pid); continue; }
      await buckets.put(pid, 'seed', entry);
    }
    // Every published account is checked against the whole roll (also with --parcels / --limit): a lookup of another
    // county or a roll of another layout matches almost nothing.
    if (summary.lookup_in_raw < (args.minLookupInRaw ?? 0.95) * summary.lookup_entries) throw new Error(`registered Seeds lookup: only ${summary.lookup_in_raw} of ${summary.lookup_entries} accounts are in PropertyData (under 95%)`);
    log(`registered Seeds: ${summary.lookup_in_raw} of ${summary.lookup_entries} in PropertyData; ${notInRaw.length} selected published accounts not in it`);
  }
  await buckets.close();

  // 5. Zips, bucket by bucket.
  for (let i = 0; i < buckets.n; i++) {
    const per = new Map();
    for await (const line of createInterface({ input: createReadStream(buckets.file(i)).pipe(createGunzip()), crlfDelay: Infinity })) {
      if (!line) continue;
      const [pid, kind, v] = JSON.parse(line);
      let g = per.get(pid); if (!g) per.set(pid, (g = { pd: [], tp: [], ii: [], id: [], ia: [], gis: [], seed: [], hist: [], sup: [] }));
      g[kind].push(v);
    }
    for (const pid of [...per.keys()].sort()) {
      const g = per.get(pid);
      const caps = {
        cama: { parcel_identifier: pid, source: provenance, records: { property_data: { header, rows: g.pd }, appraisal_info: { rows: g.tp },
          ...Object.fromEntries(IMPROVEMENT_MEMBERS.filter(([, key]) => provenance[key]).map(([kind, key]) => [key, { rows: g[kind] }])) } },
        'gis-parcels': { parcel_identifier: pid, source: gisSource, records: g.gis },
      };
      if (g.seed.length > 1) throw new Error(`${pid}: ${g.seed.length} registered Seeds in the lookup`);
      const built = seedFor(caps, pid);
      const chosen = chooseSeed(g.seed[0], built);
      // lexicon #225: the Seed is written without request_identifier and source_http_request (a registered Seed too,
      // so its property CID is a new one); its request (the parcel's) is the input's source_http_request.json
      const seed = { ...chosen, parcel: bareSeed(chosen.parcel), address: bareSeed(chosen.address),
        request: chosen.registered ? chosen.registered.parcel.source_http_request : built.request,
        addressRequest: chosen.registered ? chosen.registered.address.source_http_request : built.addressRequest };
      // the address's own request (the situs file), when it is not the parcel's: captures.json seed.address_request
      const addressRequest = seed.addressRequest && JSON.stringify(seed.addressRequest) !== JSON.stringify(seed.request) ? seed.addressRequest : null;
      if (seed.registered) summary.seed_registered++; else summary.seed_new++;
      // the registered Seed's address is not the roll's (situs changed): the handler's address_1 follows the roll
      if (seed.registered && cidOf(seed.address) !== cidOf(built.address)) seedAddressChanged.push(pid);
      const captures = [
        { name: 'cama', path: 'captures/cama.json', provenance: Object.values(provenance) },
        { name: 'gis-parcels', path: 'captures/gis-parcels.json', provenance: [{ ...gisSource, pages: [...new Set(g.gis.map((x) => x.page))] }] },
      ];
      // Published boundaries win; OD_Parcels only for an account the group has none for.
      const regGeo = seed.registered && seed.registered.geometry && seed.registered.geometry.length ? seed.registered.geometry : null;
      const extra = [];
      if (Object.keys(history).length) {
        const records = {};
        for (const y of Object.keys(history)) records[y] = { header: history[y].header, rows: g.hist.filter(([yr]) => yr === y).map(([, l]) => l) };
        const source = Object.fromEntries(Object.entries(history).map(([y, { header: _h, ...prov }]) => [y, prov]));
        const supRecords = {}; const supSource = {};
        for (const [file, { header, ...prov }] of Object.entries(supplemental)) { supRecords[file] = { header, rows: g.sup.filter(([f]) => f === file).map(([, l]) => l) }; supSource[file] = prov; }
        captures.push({ name: 'cama-history', path: 'captures/cama-history.json', provenance: [...Object.values(source), ...Object.values(supSource)] });
        extra.push(['captures/cama-history.json', JSON.stringify({ parcel_identifier: pid, source, records, ...(Object.keys(supplemental).length ? { supplemental_source: supSource, supplemental: supRecords } : {}) })]);
      }
      if (regGeo) {
        captures.push({ name: 'registered-geometry', path: 'captures/registered-geometry.json', provenance: [seedSource] });
        extra.push(['captures/registered-geometry.json', JSON.stringify({ parcel_identifier: pid, property_cid: seed.registered.property_cid, source: seedSource, geometry: regGeo })]);
        summary.geometry_registered++;
      } else if (g.gis.length) summary.geometry_from_gis++;
      else summary.geometry_none++;
      writeFileSync(path.join(args.out, `${pid}.zip`), zipFiles([
        ['parcel.json', JSON.stringify(seed.parcel)], ['address.json', JSON.stringify(seed.address)],
        ['source_http_request.json', JSON.stringify(seed.request)],
        ['captures.json', JSON.stringify({ captures, seed: { registered: !!seed.registered, property_cid: seed.registered ? seed.registered.property_cid : null, source: seedSource, ...(addressRequest ? { address_request: addressRequest } : {}) } })],
        ['captures/cama.json', JSON.stringify(caps.cama)], ['captures/gis-parcels.json', JSON.stringify(caps['gis-parcels'])],
        ...extra,
      ]));
      summary.zips++;
    }
  }
  rmSync(tmp, { recursive: true, force: true });
  summary.registered_not_in_raw = notInRaw.length;
  summary.seed_address_not_current_roll = seedAddressChanged.length;
  if (lookup) writeFileSync(path.join(args.out, 'seed-address-not-current-roll.txt'), seedAddressChanged.map((p) => `${p}\n`).join(''));
  if (lookup) writeFileSync(path.join(args.out, 'registered-not-in-raw.txt'), notInRaw.sort().map((p) => `${p}\n`).join(''));
  summary.seconds = Math.round((Date.now() - t0) / 1000);
  writeFileSync(path.join(args.out, 'split-summary.json'), JSON.stringify(summary, null, 1) + '\n');
  log(`wrote ${summary.zips} zips`);
  return summary;
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  split(parseArgs(process.argv.slice(2))).catch((e) => { console.error(e.stack || String(e)); process.exit(1); });
}
