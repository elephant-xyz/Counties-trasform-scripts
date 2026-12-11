#!/usr/bin/env node
// Duval County, FL (duval-fl): raw Duval County Property Appraiser (DCPAO) files -> one `elephant-cli package`
// input zip per parcel.
//
//   node duval/bulk/split.mjs --source appraiser-roll=<dir> --source appraiser-sales=<dir> [--source seed-anchor=<dir>]
//                             --out <dir> [--parcels <file>] [--limit N] [--shard i/n] [--buckets N] [--tmp <dir>]
//
// --source  a local copy of Oracle prepare capture folders (each with its receipt.json), or a folder holding them:
//             appraiser-roll   s3://elephant-oracle-prepare/prepare/fl/duval/appraiser-roll/bulk/
//                              c77f588b...  DCPAO-REAL-ESTATE-PIPE-DELIMITED-TEXT-CERTIFIED-AS-OF-10-13-26.zip (2026 roll)
//                              53dc3db1...  DCPAO-REAL-ESTATE-PIPE-DELIMITED-TEXT-CERTIFIED-AS-OF-10-13-25.zip (2025 roll)
//             appraiser-sales  s3://elephant-oracle-prepare/prepare/fl/duval/appraiser-sales/bulk/
//                              413ca953...  DCPAO-REAL-ESTATE-SALES-FIXED-FORMAT-TEXT-FILE-11-02-2026.zip (sales file)
//                              (40b104bf..., the sales at certification, has no recorded asset URL and is not read)
//             seed-anchor      optional: s3://elephant-oracle-prepare/prepare/fl/duval/parcels/2026-12-06/, the
//                              published per-parcel input zips. Only their parcel.json and address.json are read, and
//                              only when they name the same parcel (see README "Seed"). Nothing else in them is read.
//           Every raw file is checked against its capture's receipt.json sha256. Other capture folders are ignored.
// --out     folder for <parcel>.zip (parcel = the DCPAO RE number, e.g. 0000060030R) and split-summary.json
// --parcels optional newline-delimited parcel allowlist; --shard i/n keeps every n-th parcel (sorted) from the i-th;
//           --limit N keeps the first N after those. --buckets and --tmp are accepted (Transform passes them) and
//           ignored: the DCPAO files are sorted by parcel, so the split is one streaming merge with no temp files.
//
// Each zip: parcel.json, address.json (the Seed, without request fields since lexicon #225), source_http_request.json
// (the Seed's request), captures.json ({captures, provenance, property}) and
//   captures/appraiser-roll.json   { parcel_identifier, roll_2026: [line], roll_2025: [line] }
//   captures/appraiser-sales.json  { parcel_identifier, sales: [line] }
// with every line exactly as in the archived file (latin1 decoded, line ends removed). No dependencies beyond Node 22.
import { createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync, openSync, readSync, closeSync, fstatSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createGunzip, createInflateRaw, inflateRawSync } from 'node:zlib';
import { createInterface } from 'node:readline';
import path from 'node:path';
import { seedFiles, requestOf, rollKey, salesKey, homeKey, isConfidential, ROLL, SALES, ANCHOR, GEOMETRY, COUNTY } from './handler.js';
import { zipFiles } from './zip.mjs';

// ===================================== files =====================================
function sha256File(file) {
  return new Promise((resolve, reject) => {
    const h = createHash('sha256');
    createReadStream(file).on('data', (d) => h.update(d)).on('end', () => resolve(h.digest('hex'))).on('error', reject);
  });
}

/** Capture folders (holding receipt.json) at or directly under dir. */
export function captureDirs(dir) {
  if (existsSync(path.join(dir, 'receipt.json'))) return [dir];
  return readdirSync(dir).sort().map((n) => path.join(dir, n)).filter((p) => statSync(p).isDirectory() && existsSync(path.join(p, 'receipt.json')));
}

/** Every receipt-listed file under dirs whose name matches re, checked against its sha256. */
async function locateAll(dirs, re) {
  const out = [];
  for (const d of dirs) {
    const receipt = JSON.parse(readFileSync(path.join(d, 'receipt.json'), 'utf8'));
    for (const entry of receipt.files || []) {
      if (!re.test(entry.name) || !existsSync(path.join(d, entry.name))) continue;
      const file = path.join(d, entry.name);
      const sha = await sha256File(file);
      if (sha !== entry.sha256) throw new Error(`${file}: sha256 ${sha} is not the receipt's ${entry.sha256}`);
      out.push({
        file, name: entry.name, sha256: sha, captured_at: receipt.capturedAt, request_url: receipt.request?.url ?? null,
        prepare_key: `prepare/${receipt.state}/${receipt.county}/${receipt.source}/${receipt.kind}/${receipt.captureId}/${entry.name}`,
      });
    }
  }
  return out;
}

// ---------- zip members (single-disk zips, no zip64) ----------
export function zipEntries(file) {
  const fd = openSync(file, 'r');
  try {
    const size = fstatSync(fd).size;
    const tailLen = Math.min(size, 65557);
    const tail = Buffer.alloc(tailLen);
    readSync(fd, tail, 0, tailLen, size - tailLen);
    let e = -1;
    for (let i = tailLen - 22; i >= 0; i--) if (tail.readUInt32LE(i) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error(`${file}: no end of central directory`);
    const count = tail.readUInt16LE(e + 10), cdSize = tail.readUInt32LE(e + 12), cdOff = tail.readUInt32LE(e + 16);
    const cd = Buffer.alloc(cdSize);
    readSync(fd, cd, 0, cdSize, cdOff);
    const out = [];
    for (let i = 0, p = 0; i < count; i++) {
      if (cd.readUInt32LE(p) !== 0x02014b50) throw new Error(`${file}: bad central directory`);
      const method = cd.readUInt16LE(p + 10), csize = cd.readUInt32LE(p + 20), usize = cd.readUInt32LE(p + 24);
      const nl = cd.readUInt16LE(p + 28), xl = cd.readUInt16LE(p + 30), cl = cd.readUInt16LE(p + 32), lho = cd.readUInt32LE(p + 42);
      const name = cd.toString('utf8', p + 46, p + 46 + nl);
      const lh = Buffer.alloc(30);
      readSync(fd, lh, 0, 30, lho);
      const start = lho + 30 + lh.readUInt16LE(26) + lh.readUInt16LE(28);
      out.push({ name, method, csize, usize, start });
      p += 46 + nl + xl + cl;
    }
    return out;
  } finally { closeSync(fd); }
}
function memberStream(file, entry) {
  const raw = createReadStream(file, { start: entry.start, end: entry.start + entry.csize - 1, highWaterMark: 1 << 20 });
  if (entry.method === 0) return raw;
  if (entry.method === 8) return raw.pipe(createInflateRaw());
  throw new Error(`${file}/${entry.name}: compression method ${entry.method}`);
}
function memberBuffer(file, entry) {
  const fd = openSync(file, 'r');
  try {
    const b = Buffer.alloc(entry.csize);
    readSync(fd, b, 0, entry.csize, entry.start);
    return entry.method === 0 ? b : inflateRawSync(b);
  } finally { closeSync(fd); }
}
/** Lines of the one text member of a zip (latin1: the DCPAO files are plain ASCII with a few latin1 bytes). */
function zipLines(file) {
  const entries = zipEntries(file).filter((e) => !e.name.endsWith('/'));
  if (entries.length !== 1) throw new Error(`${file}: expected one member, found ${entries.length}`);
  const rl = createInterface({ input: memberStream(file, entries[0]).setEncoding('latin1'), crlfDelay: Infinity });
  // Take the async iterator now: readline starts reading at once, and lines emitted before an iterator is attached
  // would be lost (three files are opened together and consumed in turns by the merge).
  const it = rl[Symbol.asyncIterator]();
  return { member: entries[0].name, lines: { [Symbol.asyncIterator]: () => it } };
}

/** Lines of a gzipped text file (the registered-geometry capture: one JSON line per parcel, sorted by parcel). */
function gzLines(file) {
  const rl = createInterface({ input: createReadStream(file, { highWaterMark: 1 << 20 }).pipe(createGunzip()).setEncoding('utf8'), crlfDelay: Infinity });
  const it = rl[Symbol.asyncIterator]();
  return { [Symbol.asyncIterator]: () => it };
}
const geoKey = (line) => line.match(/^\{"parcel_identifier":"([^"]+)"/)?.[1] ?? null;

/**
 * Groups the lines of a parcel-sorted file by parcel: yields [parcel, lines] in file order. Throws when a parcel
 * comes back after another one (the merge below relies on every file being sorted by parcel the same way).
 */
async function* groups(lines, keyOf, label, isRecord = (l) => /^\d{5}/.test(l)) {
  let cur = null, buf = [], n = 0;
  for await (const line of lines) {
    n++;
    if (!line.trim()) continue;
    // A line that does not start with a record type continues the record before it (the sales file has a few
    // grantor names with a line break): it stays with that parcel, as archived.
    if (!isRecord(line)) {
      if (cur === null) throw new Error(`${label} line ${n}: a continuation line before any record`);
      buf.push(line.replace(/\r+$/, ''));
      continue;
    }
    const k = keyOf(line);
    if (!k) throw new Error(`${label} line ${n}: no parcel number`);
    if (k !== cur) {
      if (cur !== null) {
        if (k < cur) throw new Error(`${label} line ${n}: parcel ${k} after ${cur}; the file is not sorted by parcel`);
        yield [cur, buf];
      }
      cur = k; buf = [];
    }
    buf.push(line.replace(/\r+$/, ''));
  }
  if (cur !== null) yield [cur, buf];
}

/** Merge cursor over one grouped file. */
class Cursor {
  constructor(it) { this.it = it; this.cur = null; this.done = false; }
  async next() { const r = await this.it.next(); if (r.done) { this.done = true; this.cur = null; } else this.cur = r.value; }
  get key() { return this.done ? null : this.cur[0]; }
  /** Lines of parcel k if the cursor is on it (and advance), else []. */
  async take(k) { if (this.key !== k) return []; const v = this.cur[1]; await this.next(); return v; }
}

const bare = ({ source_http_request, request_identifier, ...fields }) => fields;
/** Reads the published Seed (parcel.json, address.json) of one parcel from a seed-anchor folder, or null. */
export function anchorSeed(dir, id) {
  const f = path.join(dir, `${id}.zip`);
  if (!existsSync(f)) return null;
  const e = new Map(zipEntries(f).map((x) => [x.name, x]));
  if (!e.has('parcel.json') || !e.has('address.json')) return null;
  return { parcel: JSON.parse(memberBuffer(f, e.get('parcel.json')).toString('utf8')), address: JSON.parse(memberBuffer(f, e.get('address.json')).toString('utf8')) };
}

/** Key-order-independent JSON (the Seed's CID does not depend on key order). */
export function canon(v) {
  if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`;
  return JSON.stringify(v);
}

// ===================================== split =====================================
export function parseArgs(argv) {
  const a = { sources: {}, out: null, parcels: null, limit: null, shard: null };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i], v = argv[i + 1];
    if (k === '--source') { const j = v.indexOf('='); a.sources[v.slice(0, j)] = v.slice(j + 1); i++; }
    else if (k === '--out') { a.out = v; i++; }
    else if (k === '--parcels') { a.parcels = v; i++; }
    else if (k === '--limit') { a.limit = Number(v); i++; }
    else if (k === '--shard') { const [x, n] = v.split('/').map(Number); if (!(n > 0 && x >= 0 && x < n)) throw new Error('--shard i/n'); a.shard = [x, n]; i++; }
    else if (k === '--buckets' || k === '--tmp') i++; // accepted, not needed (sorted streaming merge)
    else throw new Error(`unknown option ${k}`);
  }
  if (!a.sources[ROLL] || !a.sources[SALES] || !a.out) throw new Error(`usage: split.mjs --source ${ROLL}=<dir> --source ${SALES}=<dir> [--source ${ANCHOR}=<dir>] [--source ${GEOMETRY}=<dir>] --out <dir> [--parcels <file>] [--limit N] [--shard i/n]`);
  for (const n of Object.keys(a.sources)) if (![ROLL, SALES, ANCHOR, GEOMETRY].includes(n)) throw new Error(`unknown source ${n} (Duval uses ${ROLL}, ${SALES} and optionally ${ANCHOR}, ${GEOMETRY})`);
  if (a.limit != null && !(Number.isInteger(a.limit) && a.limit > 0)) throw new Error('--limit must be a positive integer');
  return a;
}

const prov = (x) => ({ file: x.name, prepare_key: x.prepare_key, sha256: x.sha256, captured_at: x.captured_at, request_url: x.request_url });

export async function split(opts) {
  const started = Date.now();
  const rolls = await locateAll(captureDirs(opts.sources[ROLL]), /^DCPAO-REAL-ESTATE-PIPE-DELIMITED-TEXT-CERTIFIED-AS-OF-\d\d-\d\d-\d\d\.zip$/);
  const roll = {};
  for (const r of rolls) roll[`roll_20${r.name.match(/-(\d\d)\.zip$/)[1]}`] = r;
  const salesFile = (await locateAll(captureDirs(opts.sources[SALES]), /^DCPAO-REAL-ESTATE-SALES-FIXED-FORMAT-TEXT-FILE-\d\d-\d\d-\d{4}\.zip$/))[0];
  if (!roll.roll_2026) throw new Error(`no 2026 certified roll (CERTIFIED-AS-OF-10-13-26) with a receipt under ${opts.sources[ROLL]}`);
  if (!roll.roll_2025) throw new Error(`no 2025 certified roll (CERTIFIED-AS-OF-10-13-25) with a receipt under ${opts.sources[ROLL]}`);
  if (!salesFile) throw new Error(`no DCPAO sales file (SALES-FIXED-FORMAT-TEXT-FILE) with a receipt under ${opts.sources[SALES]}`);
  for (const f of [roll.roll_2026, roll.roll_2025, salesFile]) if (!f.request_url) throw new Error(`${f.file}: its receipt records no download request`);
  const anchorDir = opts.sources[ANCHOR] ?? null;
  const geoFile = opts.sources[GEOMETRY] ? (await locateAll(captureDirs(opts.sources[GEOMETRY]), /^duval-registered-geometry\.ndjson\.gz$/))[0] : null;
  if (opts.sources[GEOMETRY] && !geoFile) throw new Error(`no duval-registered-geometry.ndjson.gz with a receipt under ${opts.sources[GEOMETRY]}`);

  const allow = opts.parcels ? new Set(readFileSync(opts.parcels, 'utf8').split(/\r?\n/).map((s) => s.trim()).filter(Boolean)) : null;
  const stats = {
    roll_2026_parcels: 0, roll_2025_parcels: 0, sales_parcels: 0, parcels_considered: 0, parcels_written: 0, bytes_written: 0,
    not_in_roll_2026_not_written: 0, not_in_roll_2026_examples: [], seed_raw: 0, seed_anchor_used: 0, seed_anchor_missing: 0,
    seed_anchor_differs_from_raw: 0, seed_anchor_other_parcel: 0, seed_anchor_skipped_confidential: 0, parcels_with_registered_geometry: 0, parcels_without_registered_geometry: 0,
  };
  const provenance = {
    [ROLL]: { roll_2026: prov(roll.roll_2026), roll_2025: prov(roll.roll_2025) },
    [SALES]: { sales: prov(salesFile) },
    ...(geoFile ? { [GEOMETRY]: { geometry: prov(geoFile) } } : {}),
    ...(anchorDir ? { [ANCHOR]: { note: 'published per-parcel input zips (prepare/fl/duval/parcels/2026-12-06/); only parcel.json and address.json are read, and only when they name the same parcel' } } : {}),
  };

  // Pass 1 (2026 roll only): homes per street address over the whole county. The shared rules require a unit when
  // two or more homes share one street address; a single parcel cannot see that on its own.
  const homes = new Map();
  for await (const [, lines] of groups(zipLines(roll.roll_2026.file).lines, rollKey, roll.roll_2026.name)) {
    const hk = homeKey(lines);
    if (hk) homes.set(hk, (homes.get(hk) ?? 0) + 1);
  }
  stats.street_addresses_with_several_homes = [...homes.values()].filter((n) => n > 1).length;

  const cursors = {
    roll_2026: new Cursor(groups(zipLines(roll.roll_2026.file).lines, rollKey, roll.roll_2026.name)),
    roll_2025: new Cursor(groups(zipLines(roll.roll_2025.file).lines, rollKey, roll.roll_2025.name)),
    sales: new Cursor(groups(zipLines(salesFile.file).lines, salesKey, salesFile.name)),
    ...(geoFile ? { geometry: new Cursor(groups(gzLines(geoFile.file), geoKey, geoFile.name, () => true)) } : {}),
  };
  for (const c of Object.values(cursors)) await c.next();
  mkdirSync(opts.out, { recursive: true });

  // Parcels in (shard-)sorted order; the shard / limit apply to parcels of the 2026 roll, the county's parcel list.
  let rank = 0;
  for (;;) {
    const keys = Object.values(cursors).map((c) => c.key).filter((k) => k != null);
    if (!keys.length) break;
    const k = keys.reduce((m, x) => (x < m ? x : m));
    const g = { roll_2026: await cursors.roll_2026.take(k), roll_2025: await cursors.roll_2025.take(k), sales: await cursors.sales.take(k), geometry: cursors.geometry ? await cursors.geometry.take(k) : [] };
    if (g.roll_2026.length) stats.roll_2026_parcels++;
    if (g.roll_2025.length) stats.roll_2025_parcels++;
    if (g.sales.length) stats.sales_parcels++;
    // A parcel that is not on the 2026 roll (retired, split or merged before the 2026 certification) is not a
    // property of today's county: counted, not written.
    if (!g.roll_2026.length) {
      stats.not_in_roll_2026_not_written++;
      if (stats.not_in_roll_2026_examples.length < 20) stats.not_in_roll_2026_examples.push(k);
      continue;
    }
    if (allow && !allow.has(k)) continue;
    const r = rank++;
    if (opts.shard && r % opts.shard[1] !== opts.shard[0]) continue;
    if (opts.limit && stats.parcels_considered >= opts.limit) {
      if (!allow) break; // nothing after this can be written
      continue;
    }
    stats.parcels_considered++;

    const desc = { parcel_identifier: k, request: requestOf(roll.roll_2026.request_url), roll_2026: g.roll_2026 };
    let { parcel, address, request } = seedFiles(desc);
    let seedFrom = 'raw';
    // A parcel the 2026 roll marks confidential never takes a published Seed (it could carry the address).
    if (anchorDir && isConfidential(g.roll_2026)) stats.seed_anchor_skipped_confidential++;
    else if (anchorDir) {
      const a = anchorSeed(anchorDir, k);
      if (!a) stats.seed_anchor_missing++;
      else if (a.parcel.parcel_identifier !== k || (a.parcel.request_identifier != null && a.parcel.request_identifier !== k)) stats.seed_anchor_other_parcel++;
      else {
        // lexicon #225: the published Seed's fields but request_identifier and source_http_request (so the property
        // CID is a new one); its request is source_http_request.json
        const anchored = { parcel: bare(a.parcel), address: bare(a.address), request: a.parcel.source_http_request ?? request };
        if (canon(anchored.parcel) !== canon(parcel) || canon(anchored.address) !== canon(address) || canon(anchored.request) !== canon(request)) stats.seed_anchor_differs_from_raw++;
        ({ parcel, address, request } = anchored); seedFrom = 'anchor';
      }
    }
    if (seedFrom === 'anchor') stats.seed_anchor_used++; else stats.seed_raw++;
    const hk = homeKey(g.roll_2026);
    const property = {
      key: k, seed_from: seedFrom, homes_at_street_address: hk ? homes.get(hk) ?? 1 : 1,
      seed: { parcel_identifier: parcel.parcel_identifier, request },
    };
    const geometries = g.geometry.flatMap((l) => JSON.parse(l).geometries);
    if (geoFile) { if (geometries.length) stats.parcels_with_registered_geometry++; else stats.parcels_without_registered_geometry++; }
    const captures = [{ name: ROLL, path: `captures/${ROLL}.json` }, { name: SALES, path: `captures/${SALES}.json` },
      ...(geometries.length ? [{ name: GEOMETRY, path: `captures/${GEOMETRY}.json` }] : [])];
    const zip = zipFiles([
      ['parcel.json', JSON.stringify(parcel)],
      ['address.json', JSON.stringify(address)],
      ['source_http_request.json', JSON.stringify(request)],
      ['captures.json', JSON.stringify({ captures, provenance, property })],
      [`captures/${ROLL}.json`, JSON.stringify({ parcel_identifier: k, roll_2026: g.roll_2026, roll_2025: g.roll_2025 })],
      [`captures/${SALES}.json`, JSON.stringify({ parcel_identifier: k, sales: g.sales })],
      ...(geometries.length ? [[`captures/${GEOMETRY}.json`, JSON.stringify({ parcel_identifier: k, geometries })]] : []),
    ]);
    writeFileSync(path.join(opts.out, `${k}.zip`), zip);
    stats.parcels_written++; stats.bytes_written += zip.length;
  }
  if (allow) {
    const written = new Set(readdirSync(opts.out).filter((n) => n.endsWith('.zip')).map((n) => n.slice(0, -4)));
    stats.parcels_requested_not_written = [...allow].filter((p) => !written.has(p)).sort().slice(0, 1000);
  }
  stats.seconds = Math.round((Date.now() - started) / 100) / 10;
  return { county: COUNTY, stats };
}

if (process.argv[1] === import.meta.filename) {
  const opts = parseArgs(process.argv.slice(2));
  const summary = await split(opts);
  writeFileSync(path.join(opts.out, 'split-summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
  console.log(JSON.stringify(summary.stats));
}
