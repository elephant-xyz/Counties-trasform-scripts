#!/usr/bin/env node
// Gwinnett County, GA: the raw tax digest capture -> one `elephant-cli package` input zip per parcel.
//
//   node gwinnett/bulk/split.mjs --source tax-digest=<dir> --out <dir> [--parcels <file>] [--limit N] [--buckets N] [--tmp <dir>]
//
// <dir> is a local copy of an oracle-prepare archive folder
// (s3://elephant-oracle-prepare/prepare/ga/gwinnett/tax-digest/bulk/<captureId>/): receipt.json and its files
// "2026 Property Ownership.tsv" (the 2026 digest roll, one row per real-property parcel: the anchor and the Seed),
// "CamaFull_Improv.tsv" (0..n building rows per parcel) and "CamaFull_Land.tsv" (0..1 land row per parcel). Each file
// is checked against the receipt's sha256 before it is read.
//
// Each zip (<PIN, non [A-Za-z0-9._-] -> _>.zip):
//   parcel.json, address.json   the Seed, from the roll row by handler.js seedOf (no request fields since lexicon #225)
//   source_http_request.json    the Seed's request (the tax digest download)
//   captures.json               { captures: [{ name: 'tax-digest', path, source }] } (source = the provenance)
//   captures/tax-digest.json    { parcel_identifier, source, records: [{ table, file, line, row }] }: the parcel's rows
//                               as they are in the files (every column, as text), roll first, then the improvement
//                               rows (ordered by PropExt, file order within one PropExt), then the land row
//
// Bounded memory: every file is streamed once into hash buckets on disk (JSON lines), then the zips are written bucket
// by bucket; memory holds one bucket (~1/N of the 325 MB of rows). --limit N keeps the first N roll parcels (after
// --parcels), found by one extra pass over the roll. Standard Node 22 built-ins only.
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { deflateRawSync } from 'node:zlib';
import path from 'node:path';
import { seedOf, TABLES } from './handler.js';

const SOURCE = 'tax-digest';
const KEY = { ownership: 'PIN', improvement: 'PIN', land: 'PIN' };

// ---- deterministic zip (deflate, fixed 1980-01-01 timestamps; same as bulk/zip.mjs) ----
const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
function crc32(buf) { let c = -1; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ -1) >>> 0; }
export function zipFiles(files) {
  const locals = []; const central = []; let offset = 0;
  for (const [name, content] of files) {
    const data = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
    const packed = deflateRawSync(data, { level: 6 });
    const nameBuf = Buffer.from(name, 'utf8'); const crc = crc32(data);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(0x0800, 6); head.writeUInt16LE(8, 8);
    head.writeUInt16LE(0, 10); head.writeUInt16LE(0x21, 12);
    head.writeUInt32LE(crc, 14); head.writeUInt32LE(packed.length, 18); head.writeUInt32LE(data.length, 22);
    head.writeUInt16LE(nameBuf.length, 26); head.writeUInt16LE(0, 28);
    locals.push(head, nameBuf, packed);
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(20, 4); cd.writeUInt16LE(20, 6); cd.writeUInt16LE(0x0800, 8); cd.writeUInt16LE(8, 10);
    cd.writeUInt16LE(0, 12); cd.writeUInt16LE(0x21, 14);
    cd.writeUInt32LE(crc, 16); cd.writeUInt32LE(packed.length, 20); cd.writeUInt32LE(data.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28); cd.writeUInt32LE(offset, 42);
    central.push(cd, nameBuf);
    offset += 30 + nameBuf.length + packed.length;
  }
  const cdBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cdBuf.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cdBuf, end]);
}

const str = (v) => (v == null ? null : String(v).replace(/\s+/g, ' ').trim() || null);
export const zipName = (pid) => `${pid.replace(/[^A-Za-z0-9._-]/g, '_')}.zip`;

async function sha256File(file) {
  const h = createHash('sha256');
  for await (const chunk of createReadStream(file)) h.update(chunk);
  return h.digest('hex');
}

// TSV rows of one file: { line, row } with every header column as text (a missing trailing cell is '')
export async function* tsvRows(file) {
  const rl = createInterface({ input: createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity });
  let head = null; let n = 0;
  for await (const line of rl) {
    n++;
    if (!head) { head = line.replace(/^﻿/, '').split('\t'); continue; }
    if (!line) continue;
    const v = line.split('\t');
    if (v.length > head.length) throw new Error(`${path.basename(file)} line ${n}: ${v.length} cells, header has ${head.length}`);
    const row = {};
    for (let i = 0; i < head.length; i++) row[head[i]] = v[i] ?? '';
    yield { line: n, row };
  }
}

// One archived capture folder: provenance and the three files' paths (sha256-checked)
export async function openCapture(dir) {
  const receipt = JSON.parse(readFileSync(path.join(dir, 'receipt.json'), 'utf8'));
  const files = {};
  for (const [table, name] of Object.entries(TABLES)) {
    const f = receipt.files.find((x) => x.name === name);
    if (!f) throw new Error(`${dir}: the receipt lists no ${name}`);
    const sha = await sha256File(path.join(dir, name));
    if (sha !== f.sha256) throw new Error(`${path.join(dir, name)}: sha256 ${sha} is not the receipt's ${f.sha256}`);
    files[table] = { name, sha256: f.sha256, bytes: f.bytes, path: path.join(dir, name) };
  }
  const source = {
    type: 'gwinnett-tax-digest',
    request: receipt.request,
    captured_at: receipt.capturedAt,
    archived_at: receipt.archivedAt,
    archive: `prepare/${receipt.state}/${receipt.county}/${receipt.source}/${receipt.kind}/${receipt.captureId}/`,
    files: Object.fromEntries(Object.entries(files).map(([t, f]) => [t, { file: f.name, sha256: f.sha256, bytes: f.bytes }])),
  };
  return { source, files };
}

const bucketOf = (pid, n) => createHash('md5').update(pid).digest().readUInt32BE(0) % n;
// PropExt order of the converter (String.localeCompare), file order within one PropExt
const impOrder = (a, b) => (str(a.row.PropExt) ?? '').localeCompare(str(b.row.PropExt) ?? '') || a.line - b.line;

export async function split({ dir, out, parcels = null, limit = null, buckets = 64, tmp = null }) {
  const started = Date.now();
  const { source, files } = await openCapture(dir);
  let keep = parcels ? new Set(parcels) : null;
  if (limit != null) {
    const chosen = new Set();
    for await (const { row } of tsvRows(files.ownership.path)) {
      const pid = str(row.PIN);
      if (!pid || (keep && !keep.has(pid))) continue;
      chosen.add(pid);
      if (chosen.size >= limit) break;
    }
    keep = chosen;
  }
  tmp = tmp || path.join(out, '.split-tmp');
  rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true }); mkdirSync(out, { recursive: true });
  const stats = { rows: {}, rows_without_pin: {}, parcels_written: 0, bytes_written: 0, roll_pins_duplicated: [],
    improvement_pins_not_on_roll: 0, land_pins_not_on_roll: 0, parcels_with_improvements: 0, parcels_with_land: 0 };
  // pass 1: every file into the buckets
  const writers = Array.from({ length: buckets }, (_, i) => createWriteStream(path.join(tmp, `${i}.jsonl`)));
  for (const table of Object.keys(TABLES)) {
    stats.rows[table] = 0; stats.rows_without_pin[table] = 0;
    for await (const { line, row } of tsvRows(files[table].path)) {
      const pid = str(row[KEY[table]]);
      if (!pid) { stats.rows_without_pin[table]++; continue; }
      if (keep && !keep.has(pid)) continue;
      stats.rows[table]++;
      const w = writers[bucketOf(pid, buckets)];
      if (!w.write(JSON.stringify([pid, table, line, row]) + '\n')) await once(w, 'drain');
    }
  }
  await Promise.all(writers.map((w) => new Promise((res, rej) => w.end((e) => (e ? rej(e) : res())))));
  // pass 2: one bucket at a time
  const found = new Set();
  for (let i = 0; i < buckets; i++) {
    const per = new Map();
    const rl = createInterface({ input: createReadStream(path.join(tmp, `${i}.jsonl`), { encoding: 'utf8' }), crlfDelay: Infinity });
    for await (const l of rl) {
      if (!l) continue;
      const [pid, table, line, row] = JSON.parse(l);
      const p = per.get(pid) ?? per.set(pid, { ownership: [], improvement: [], land: [] }).get(pid);
      p[table].push({ line, row });
    }
    for (const pid of [...per.keys()].sort()) {
      const p = per.get(pid);
      if (!p.ownership.length) {
        if (p.improvement.length) stats.improvement_pins_not_on_roll++;
        if (p.land.length) stats.land_pins_not_on_roll++;
        continue;
      }
      if (p.ownership.length > 1) { stats.roll_pins_duplicated.push(pid); continue; }
      found.add(pid);
      p.improvement.sort(impOrder);
      if (p.improvement.length) stats.parcels_with_improvements++;
      if (p.land.length) stats.parcels_with_land++;
      const records = [];
      for (const table of ['ownership', 'improvement', 'land']) {
        for (const r of p[table]) records.push({ table, file: TABLES[table], line: r.line, row: r.row });
      }
      const { parcel, address, request } = seedOf(p.ownership[0].row, source.request);
      const capPath = `captures/${SOURCE}.json`;
      const zip = zipFiles([
        ['parcel.json', JSON.stringify(parcel)],
        ['address.json', JSON.stringify(address)],
        ['source_http_request.json', JSON.stringify(request)],
        ['captures.json', JSON.stringify({ captures: [{ name: SOURCE, path: capPath, source }] })],
        [capPath, JSON.stringify({ parcel_identifier: pid, source, records })],
      ]);
      writeFileSync(path.join(out, zipName(pid)), zip);
      stats.parcels_written++; stats.bytes_written += zip.length;
    }
  }
  rmSync(tmp, { recursive: true, force: true });
  if (keep) stats.parcels_requested_not_on_roll = [...keep].filter((p) => !found.has(p)).sort();
  stats.seconds = Math.round((Date.now() - started) / 100) / 10;
  const summary = { county: 'gwinnett-ga', source, stats };
  writeFileSync(path.join(out, 'split-summary.json'), JSON.stringify(summary, null, 2) + '\n');
  return summary;
}

if (process.argv[1] && import.meta.filename === path.resolve(process.argv[1])) {
  const argv = process.argv.slice(2);
  const opts = { sources: {} };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]; const v = argv[i + 1];
    if (a === '--source') { const [k, ...d] = v.split('='); opts.sources[k] = d.join('='); i++; }
    else if (a === '--out') { opts.out = v; i++; }
    else if (a === '--parcels') { opts.parcels = v; i++; }
    else if (a === '--limit') { opts.limit = Number(v); i++; }
    else if (a === '--buckets') { opts.buckets = Number(v); i++; }
    else if (a === '--tmp') { opts.tmp = v; i++; }
    else { console.error(`unknown argument ${a}`); process.exit(2); }
  }
  const dir = opts.sources[SOURCE];
  const extra = Object.keys(opts.sources).filter((k) => k !== SOURCE);
  if (!dir || !opts.out || extra.length) {
    console.error('usage: split.mjs --source tax-digest=<dir> --out <dir> [--parcels <file>] [--limit N] [--buckets N] [--tmp <dir>]');
    process.exit(2);
  }
  if (opts.limit != null && !(Number.isInteger(opts.limit) && opts.limit > 0)) { console.error('--limit must be a positive integer'); process.exit(2); }
  const parcels = opts.parcels && existsSync(opts.parcels)
    ? readFileSync(opts.parcels, 'utf8').split('\n').map((s) => str(s)).filter(Boolean) : null;
  if (opts.parcels && !parcels) { console.error(`${opts.parcels} not found`); process.exit(2); }
  const summary = await split({ dir, out: opts.out, parcels, limit: opts.limit ?? null, buckets: opts.buckets || 64, tmp: opts.tmp });
  console.log(JSON.stringify(summary.stats));
}
