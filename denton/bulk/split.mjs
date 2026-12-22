#!/usr/bin/env node
// Denton County, TX (DCAD): split the raw archived official files into one `elephant-cli package` input zip per
// parcel, for denton/bulk/handler.js. Node 22, built-ins only.
//
//   node denton/bulk/split.mjs --source cama=<dir> [--source cama-nightly=<dir>] [--source cama-roll-<yyyy>=<dir> ...]
//                              [--source gis-parcels=<dir>] [--source registered-seeds=<dir>]
//                              --out <dir> [--parcels <file>] [--limit <N>] [--buckets <N>] [--no-situs skip|null-address]
//
// Each <dir> is a local copy of one Oracle prepare capture folder (receipt.json and the file it lists), as under
// s3://elephant-oracle-prepare/prepare/tx/denton/<source>/bulk/<captureId>/. Every file is checked against its
// receipt's sha256 before it is read.
//
//   cama              (required, the anchor) DCAD's certified Prodigy JSON export, e.g. 2026_CERTIFIED_DATA_-_JSON.zip:
//                     one JSON array of accounts (21 GB inflated), streamed; one record per real-property account
//   cama-roll-<yyyy>  DCAD's certified/corrected roll of that year in the TP Legacy 8.0.x fixed-width layout (e.g.
//                     2025_35.zip): the parcel's APPRAISAL_INFO.TXT and APPRAISAL_ENTITY_INFO.TXT lines, streamed
//   cama-nightly      DCAD's nightly appraisal roll nightly_appraisals.zip (one .xlsx): with it, only accounts still in
//                     the current roll and not confidential there are written (CURRENT-ROLL), and the roll's public
//                     accounts created after certification are added from their nightly row (NIGHTLY-NEW)
//   gis-parcels       DCAD's nightly_geodatabase.gdb.zip: the parcel's features of layer Parcels_Certified_2026
//                     (--gis-layer to change), read with the built-in File Geodatabase reader (gdb.mjs)
//   registered-seeds  registered-seeds.py's lookup (prepare/tx/denton/registered-seeds/<county group cid>/): the
//                     Seed Atlas registered for each property it published without an address (no situs)
//
// --parcels  only these DCAD pIDs (first column of each line); --limit  stop after N parcels of the anchor (a quick
// sample: the first N real-property accounts in file order). The anchor decides which parcels get a zip: real
// property (propType R), not DCAD's builder plan reference accounts. An account without a situs street or city has
// no Seed address. With registered-seeds, an account Atlas published that way gets its registered Seed: the published
// property.json and parcel.json without request_identifier and source_http_request (lexicon #225, so a new property
// CID) and no address.json, which `elephant-cli package --property-seed` builds into a property_has_parcel Seed.
// Otherwise it is skipped and listed in split-summary.json, or with --no-situs null-address written with an
// address.json whose unnormalized_address is null.
//
// Each zip: parcel.json and address.json (the Seed, handler.js seedFromRecord: the rule Atlas published), or for a
// registered Seed without an address parcel.json and property.json, then source_http_request.json (the Seed's
// request, lexicon #225), captures.json,
// and captures/<source>.json = {parcel_identifier, source, records} with the parcel's records as they are in the file
// (a JSON record re-serialized without whitespace; a roll line verbatim with its file name; a GIS feature's attributes
// and stored shape). `source` is the capture's provenance: request, capture time, prepare key, file, sha256, member.
//
// Memory stays bounded: each source streams once into gzip hash buckets on disk (<out>/.buckets), then the zips are
// written bucket by bucket (--buckets, default 512: with all eleven rolls a whole-county run puts ~100 GB of verbatim
// lines through the buckets, so one bucket holds ~200 MB). Same inputs, same bytes.
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, mkdirSync, readFileSync, writeFileSync, rmSync, openSync, readSync, closeSync, fstatSync, existsSync } from 'node:fs';
import { once } from 'node:events';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { createInflateRaw, createGzip, createGunzip, deflateRawSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { readTable, catalog, tableFile } from './gdb.mjs';
import { seedFromRecord, nightlyRecord, REFERENCE_PLAN_RE } from './handler.js';
import { loadRegisteredSeeds } from './registered-seeds.mjs';

// ---------------------------------------------------------------- zip (read)
export function zipEntries(file) {
  const fd = openSync(file, 'r');
  try {
    const size = fstatSync(fd).size;
    const tail = Buffer.alloc(Math.min(size, 65557));
    readSync(fd, tail, 0, tail.length, size - tail.length);
    const eocd = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    if (eocd < 0) throw new Error(`${file}: not a zip`);
    let count = tail.readUInt16LE(eocd + 10); let cdSize = tail.readUInt32LE(eocd + 12); let cdOffset = tail.readUInt32LE(eocd + 16);
    if (cdOffset === 0xffffffff || count === 0xffff || cdSize === 0xffffffff) {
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
      for (let x = p + 46 + nlen; x < p + 46 + nlen + xlen;) {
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
function memberStream(zipPath, m) {
  if (m.csize === 0) return null;
  const raw = createReadStream(zipPath, { start: m.dataStart, end: m.dataStart + m.csize - 1, highWaterMark: 1 << 20 });
  if (m.method === 8) return raw.pipe(createInflateRaw({ chunkSize: 1 << 20 }));
  if (m.method === 0) return raw;
  throw new Error(`${zipPath}: ${m.name} uses compression method ${m.method}`);
}
async function memberBuffer(zipPath, m) {
  const st = memberStream(zipPath, m);
  if (!st) return Buffer.alloc(0);
  const chunks = [];
  for await (const c of st) chunks.push(c);
  return Buffer.concat(chunks);
}

// ---------------------------------------------------------------- zip (write): deterministic, fixed 1980-01-01 times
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

// ---------------------------------------------------------------- streaming JSON array -> records
// Yields the bytes of each top-level element of a JSON array (`[ {...}, {...} ]`), tracking strings and depth, so
// a record is never held with more than itself in memory.
export async function* jsonArrayElements(stream) {
  let depth = 0; let inStr = false; let esc = false; let inRec = false; let parts = [];
  for await (const chunk of stream) {
    let start = inRec ? 0 : -1;
    for (let i = 0; i < chunk.length; i++) {
      const c = chunk[i];
      if (inStr) {
        if (esc) esc = false;
        else if (c === 0x5c) esc = true;
        else if (c === 0x22) inStr = false;
        continue;
      }
      if (c === 0x22) { inStr = true; continue; }
      if (c === 0x7b || c === 0x5b) {
        depth++;
        if (depth === 2) { start = i; inRec = true; parts = []; }
      } else if (c === 0x7d || c === 0x5d) {
        if (depth === 2) {
          parts.push(chunk.subarray(start, i + 1));
          const rec = Buffer.concat(parts);
          parts = []; inRec = false; start = -1;
          yield rec;
        }
        depth--;
      }
    }
    if (inRec) parts.push(Buffer.from(chunk.subarray(start)));
  }
  if (depth !== 0 || inRec) throw new Error('JSON array ended inside a record');
}

// ---------------------------------------------------------------- xlsx rows (inline strings / numbers)
const XML_ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unxml = (s) => s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_, e) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : XML_ENT[e]));
const colIndex = (ref) => { let n = 0; for (const ch of ref.replace(/\d+$/, '')) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };
// Yields each data row of the first worksheet of an .xlsx held in `buf` as {header: cell text} (first row = header).
// Only inline-string and value cells are supported (a shared-strings workbook is refused).
export async function* xlsxRows(buf, sheet = 'xl/worksheets/sheet1.xml') {
  const tmpEntries = zipEntriesOfBuffer(buf);
  if (tmpEntries.some((e) => e.name === 'xl/sharedStrings.xml')) throw new Error('xlsx with a shared strings table is not supported');
  const e = tmpEntries.find((x) => x.name === sheet);
  if (!e) throw new Error(`xlsx: no ${sheet}`);
  const { Readable } = await import('node:stream');
  const raw = Readable.from([buf.subarray(e.dataStart, e.dataStart + e.csize)]);
  const st = e.method === 8 ? raw.pipe(createInflateRaw({ chunkSize: 1 << 20 })) : raw;
  st.setEncoding('utf8');
  let text = ''; let header = null;
  const cellRe = /<c r="([A-Z]+)\d+"[^>]*?(?:\/>|>([\s\S]*?)<\/c>)/g;
  for await (const chunk of st) {
    text += chunk;
    let end;
    while ((end = text.indexOf('</row>')) >= 0) {
      const row = text.slice(text.indexOf('<row', 0), end); text = text.slice(end + 6);
      const cells = [];
      for (const m of row.matchAll(cellRe)) {
        const inner = m[2] || '';
        const tv = /<t[^>]*>([\s\S]*?)<\/t>/.exec(inner); const vv = /<v>([\s\S]*?)<\/v>/.exec(inner);
        cells[colIndex(m[1])] = unxml(tv ? tv[1] : vv ? vv[1] : '');
      }
      if (!header) { header = cells.map((c) => c ?? ''); continue; }
      const o = {};
      header.forEach((h, i) => { o[h] = cells[i] ?? ''; });
      yield o;
    }
  }
}
function zipEntriesOfBuffer(buf) {
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) throw new Error('not a zip');
  const count = buf.readUInt16LE(eocd + 10); let p = buf.readUInt32LE(eocd + 16);
  const out = [];
  for (let i = 0; i < count; i++) {
    const method = buf.readUInt16LE(p + 10); const csize = buf.readUInt32LE(p + 20);
    const nlen = buf.readUInt16LE(p + 28); const xlen = buf.readUInt16LE(p + 30); const clen = buf.readUInt16LE(p + 32);
    const offset = buf.readUInt32LE(p + 42); const name = buf.toString('utf8', p + 46, p + 46 + nlen);
    const dataStart = offset + 30 + buf.readUInt16LE(offset + 26) + buf.readUInt16LE(offset + 28);
    out.push({ name, method, csize, dataStart });
    p += 46 + nlen + xlen + clen;
  }
  return out;
}

// ---------------------------------------------------------------- sources
function sha256File(file) {
  return new Promise((resolve, reject) => {
    const h = createHash('sha256');
    createReadStream(file, { highWaterMark: 1 << 20 }).on('data', (d) => h.update(d)).on('end', () => resolve(h.digest('hex'))).on('error', reject);
  });
}
async function openCapture(dir, { verify = true } = {}) {
  const receipt = JSON.parse(readFileSync(path.join(dir, 'receipt.json'), 'utf8'));
  const f = receipt.files.find((x) => /\.zip$/i.test(x.name));
  if (!f) throw new Error(`${dir}: the receipt lists no zip`);
  const file = path.join(dir, f.name);
  if (verify) {
    const sha = await sha256File(file);
    if (sha !== f.sha256) throw new Error(`${file}: sha256 ${sha} is not the receipt's ${f.sha256}`);
  }
  const source = { request: receipt.request, captured_at: receipt.capturedAt, capture_id: receipt.captureId,
    archive: `prepare/${receipt.state}/${receipt.county}/${receipt.source}/${receipt.kind}/${receipt.captureId}/`, file: f.name, sha256: f.sha256 };
  return { receipt, file, source };
}

// pID of a fixed-width roll line (cols 1-12, zero padded)
const rollKey = (line) => { const k = line.slice(0, 12).trim().replace(/^0+(?=\d)/, ''); return /^\d+$/.test(k) && k !== '0' ? k : null; };

// ---------------------------------------------------------------- buckets
const bucketOf = (key, n) => { let h = 0x811c9dc5; for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h % n; };
class Buckets {
  constructor(dir, name, n) {
    this.n = n; this.files = Array.from({ length: n }, (_, i) => { const gz = createGzip({ level: 1 }); gz.pipe(createWriteStream(path.join(dir, `${name}.${i}.gz`))); return gz; });
  }
  async put(key, text) { const w = this.files[bucketOf(key, this.n)]; if (!w.write(`${JSON.stringify(key)}\t${text}\n`)) await once(w, 'drain'); }
  async close() { await Promise.all(this.files.map((w) => new Promise((r) => { w.on('finish', r); w.end(); }))); await new Promise((r) => setTimeout(r, 50)); }
}
// one bucket file -> Map(pid -> [record text]); read line by line (a bucket can be larger than one JS string)
async function readBucket(dir, name, i) {
  const m = new Map(); const f = path.join(dir, `${name}.${i}.gz`);
  if (!existsSync(f)) return m;
  const rl = createInterface({ input: createReadStream(f).pipe(createGunzip()), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line) continue;
    const tab = line.indexOf('\t');
    const k = JSON.parse(line.slice(0, tab));
    (m.get(k) ?? m.set(k, []).get(k)).push(line.slice(tab + 1));
  }
  return m;
}

// ---------------------------------------------------------------- split
export async function split({ sources, out, parcels = null, limit = null, buckets = 512, noSitus = 'skip', gisLayer = 'Parcels_Certified_2026', verify = true, log = () => {} }) {
  if (!sources.cama) throw new Error('--source cama=<dir> is required (the anchor)');
  for (const n of Object.keys(sources)) if (!/^(cama|cama-nightly|cama-roll-\d{4}|gis-parcels|registered-seeds)$/.test(n)) throw new Error(`unknown source ${n} (cama, cama-nightly, cama-roll-<yyyy>, gis-parcels, registered-seeds)`);
  if (!['skip', 'null-address'].includes(noSitus)) throw new Error('--no-situs is skip or null-address');
  mkdirSync(out, { recursive: true });
  const tmp = path.join(out, '.buckets'); rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true });
  const started = Date.now();
  const stats = { parcels_written: 0, bytes_written: 0, records: {}, skipped: {} };
  const provenance = {};
  const keep = new Set(); // anchor parcels that get a zip
  const rank = (n) => (n === 'cama-nightly' ? 0 : n === 'cama' ? 1 : 2);
  const names = Object.keys(sources).filter((n) => n !== 'registered-seeds').sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  const skippedIds = { no_situs: [], reference_plan: [], retired_since_certification: [], confidential_in_current_roll: [] };
  // pid -> the Seed Atlas registered without an address (property_has_parcel)
  const registered = sources['registered-seeds'] ? await loadRegisteredSeeds(sources['registered-seeds']) : null;
  const registeredUsed = new Set();
  const nightly = sources['cama-nightly'] ? new Map() : null; // pid -> confidential in DCAD's current (nightly) roll
  const certified = new Set(); // every real-property pID of the certified export
  const keepSeed = (rec, request) => { // the anchor's rules for a parcel that would get a zip
    const pid = String(rec.pID);
    const prof = (rec.propertyProfile || [])[0] || {};
    if (REFERENCE_PLAN_RE.test(String(prof.stateCd || '').trim().toUpperCase())) { skippedIds.reference_plan.push(pid); return false; }
    // the published property's Seed wins: its property ID is what permits and the other groups are joined on
    if (registered && registered.byPid.has(pid)) { registeredUsed.add(pid); return true; }
    const seed = seedFromRecord(rec, request);
    if (!seed.address && noSitus === 'skip') { skippedIds.no_situs.push(pid); return false; }
    return true;
  };
  const nightlyNewIds = new Set();
  // NIGHTLY-NEW: current, public accounts of the nightly roll that the certified export does not have
  let capped = false;
  async function nightlyNew() {
    if (capped) { stats.nightly_new_not_checked_limit_reached = true; return; }
    for (let i = 0; i < buckets && !(limit && keep.size >= limit); i++) {
      for (const [pid, rows] of await readBucket(tmp, 'cama-nightly', i)) {
        if (certified.has(pid) || (parcels && !parcels.has(pid))) continue;
        const rec = nightlyRecord(JSON.parse(rows[0]));
        if (!keepSeed(rec, provenance['cama-nightly'].request)) continue;
        keep.add(pid); nightlyNewIds.add(pid);
        if (limit && keep.size >= limit) break;
      }
    }
    stats.nightly_new = nightlyNewIds.size;
  }
  for (const n of names) {
    const { file, source } = await openCapture(sources[n], { verify });
    const entries = zipEntries(file);
    const b = new Buckets(tmp, n, buckets);
    const st = stats.records[n] = { read: 0, kept: 0, other_parcels: 0 };
    if (n === 'cama') {
      const member = entries.filter((e) => /\.json$/i.test(e.name));
      if (member.length !== 1) throw new Error(`${source.file}: ${member.length} JSON members`);
      source.member = member[0].name;
      const seen = new Set();
      for await (const bytes of jsonArrayElements(memberStream(file, member[0]))) {
        st.read++;
        const rec = JSON.parse(bytes.toString('utf8'));
        if (rec.propType !== 'R') { stats.skipped.not_real_property = (stats.skipped.not_real_property || 0) + 1; continue; }
        const pid = String(rec.pID);
        if (parcels && !parcels.has(pid)) { certified.add(pid); st.other_parcels++; continue; }
        if (seen.has(pid)) throw new Error(`${source.member}: pID ${pid} appears twice`);
        seen.add(pid);
        certified.add(pid);
        if (nightly && !nightly.has(pid)) { skippedIds.retired_since_certification.push(pid); continue; }
        if (nightly && nightly.get(pid)) { skippedIds.confidential_in_current_roll.push(pid); continue; }
        if (!keepSeed(rec, source.request)) continue;
        keep.add(pid); st.kept++;
        await b.put(pid, JSON.stringify(rec));
        if (limit && keep.size >= limit) { capped = true; break; }
        if (st.read % 50000 === 0) log(`cama: ${st.read} records read`);
      }
    } else if (n === 'cama-nightly') {
      // DCAD's nightly appraisal roll (an .xlsx inside the zip): which accounts are current, which are confidential,
      // and the row of each account created after certification (NIGHTLY-NEW)
      const xl = entries.filter((e) => /\.xlsx$/i.test(e.name));
      if (xl.length !== 1) throw new Error(`${source.file}: ${xl.length} xlsx members`);
      source.member = xl[0].name;
      for await (const row of xlsxRows(await memberBuffer(file, xl[0]))) {
        st.read++;
        if (row.propType !== 'R' || !/^\d+$/.test(String(row.pid).trim())) continue;
        const pid = String(row.pid).trim();
        const conf = String(row.confidential).trim() === '1' || String(row.name).trim().toUpperCase() === 'CONFIDENTIAL';
        nightly.set(pid, conf);
        if (conf) continue;
        if (parcels && !parcels.has(pid)) { st.other_parcels++; continue; }
        st.kept++;
        await b.put(pid, JSON.stringify(row));
      }
    } else if (n.startsWith('cama-roll-')) {
      const year = n.slice(-4);
      const want = [['APPRAISAL_INFO', /(^|[_/])APPRAISAL_INFO\.TXT$/i], ['APPRAISAL_ENTITY_INFO', /(^|[_/])APPRAISAL_ENTITY_INFO\.TXT$/i]];
      source.tax_year = Number(year); source.members = {};
      for (const [kind, re] of want) {
        const m = entries.filter((e) => re.test(e.name));
        if (m.length !== 1) throw new Error(`${source.file}: ${m.length} members match ${kind}`);
        const y = /(\d{4})_APPRAISAL/i.exec(m[0].name);
        if (y && y[1] !== year) throw new Error(`${source.file}: ${m[0].name} is the ${y[1]} roll, not ${year}`);
        source.members[kind] = m[0].name;
        const rl = createInterface({ input: memberStream(file, m[0]).setEncoding('latin1'), crlfDelay: Infinity });
        for await (const line of rl) {
          st.read++;
          const k = rollKey(line);
          if (!k || !keep.has(k)) { st.other_parcels++; continue; }
          st.kept++;
          await b.put(k, JSON.stringify({ file: kind, line }));
        }
      }
    } else if (n === 'gis-parcels') {
      const dirOf = (e) => e.name.replace(/[^/]*$/, '');
      const cat = entries.find((e) => /\.gdb\/a00000001\.gdbtable$/i.test(e.name));
      if (!cat) throw new Error(`${source.file}: no File Geodatabase catalog`);
      const gdb = dirOf(cat);
      const get = async (nm) => { const e = entries.find((x) => x.name === gdb + nm); if (!e) throw new Error(`${source.file}: no ${gdb}${nm}`); return memberBuffer(file, e); };
      const tables = catalog(await get('a00000001.gdbtable'), await get('a00000001.gdbtablx'));
      const t = tables.find((x) => x.name === gisLayer);
      if (!t) throw new Error(`${source.file}: no layer ${gisLayer}`);
      const tf = tableFile(t.id);
      const table = readTable(await get(`${tf}.gdbtable`), await get(`${tf}.gdbtablx`));
      Object.assign(source, { member: `${gdb}${tf}.gdbtable`, layer: gisLayer, srs: table.srs });
      for (const row of table.rows()) {
        st.read++;
        const v = row.attributes.prop_id;
        const k = v == null || !Number.isFinite(Number(v)) || Number(v) <= 0 ? null : String(Math.trunc(Number(v)));
        if (!k || !keep.has(k)) { st.other_parcels++; continue; }
        st.kept++;
        await b.put(k, JSON.stringify({ layer: gisLayer, attributes: row.attributes, geometry: row.geometry }));
      }
    }
    await b.close();
    provenance[n] = source;
    if (n === 'cama' && nightly) await nightlyNew();
    log(`${n}: ${st.kept} of ${st.read} records kept`);
  }
  // pass 2: per bucket, each anchor parcel with every source's records
  const found = new Set();
  for (let i = 0; i < buckets; i++) {
    const per = {};
    for (const n of names) per[n] = await readBucket(tmp, n, i);
    const pids = [...new Set([...per.cama.keys(), ...[...nightlyNewIds].filter((p) => bucketOf(p, buckets) === i)])].sort();
    for (const pid of pids) {
      found.add(pid);
      const isNew = nightlyNewIds.has(pid);
      const seed = isNew ? seedFromRecord(nightlyRecord(JSON.parse(per['cama-nightly'].get(pid)[0])), provenance['cama-nightly'].request)
        : seedFromRecord(JSON.parse(per.cama.get(pid)[0]), provenance.cama.request);
      const reg = registeredUsed.has(pid) ? registered.byPid.get(pid) : null;
      const address = seed.address || { unnormalized_address: null, latitude: null, longitude: null };
      if (reg) { stats.registered_seed_written = (stats.registered_seed_written || 0) + 1; if (seed.address) stats.registered_seed_situs_now = (stats.registered_seed_situs_now || 0) + 1; }
      // lexicon #225: the registered Seed's request_identifier and source_http_request are no longer fields; its
      // request goes to source_http_request.json like a built Seed's (so the property CID is a new one)
      const bare = ({ source_http_request, request_identifier, ...fields }) => fields;
      const seedFiles = reg ? [['parcel.json', JSON.stringify(bare(reg.parcel))], ['property.json', JSON.stringify(bare(reg.property))]]
        : [['parcel.json', JSON.stringify(seed.parcel)], ['address.json', JSON.stringify(address)]];
      seedFiles.push(['source_http_request.json', JSON.stringify(reg ? reg.parcel.source_http_request : seed.request)]);
      const captures = []; const body = [];
      for (const n of names) {
        if (n === 'cama-nightly' && !isNew) continue; // the nightly row is the base of new accounts only
        if (n === 'cama' && isNew) continue;
        captures.push({ name: n, path: `captures/${n}.json` });
        body.push([`captures/${n}.json`, `{"parcel_identifier":${JSON.stringify(pid)},"source":${JSON.stringify(provenance[n])},"records":[${(per[n].get(pid) || []).join(',')}]}`]);
      }
      const zip = zipFiles([...seedFiles, ['captures.json', JSON.stringify({ captures })], ...body]);
      writeFileSync(path.join(out, `${pid}.zip`), zip);
      stats.parcels_written++; stats.bytes_written += zip.length;
    }
  }
  rmSync(tmp, { recursive: true, force: true });
  for (const [k, v] of Object.entries(skippedIds)) stats.skipped[k] = v.length;
  if (parcels) stats.parcels_requested_not_written = [...parcels].filter((p) => !found.has(p)).sort((a, b) => a - b);
  stats.seconds = Math.round((Date.now() - started) / 100) / 10;
  if (registered) stats.registered_seeds = { listed: registered.byPid.size, used: registeredUsed.size, receipt: registered.receipt.source };
  const summary = { county: 'denton-tx', sources: provenance, no_situs: noSitus, stats, skipped_parcels: skippedIds };
  writeFileSync(path.join(out, 'split-summary.json'), `${JSON.stringify(summary, null, 1)}\n`);
  return summary;
}

function args(argv) {
  const a = { source: {} };
  for (let i = 0; i < argv.length; i += 2) {
    const k = argv[i].replace(/^--/, ''); const v = argv[i + 1];
    if (v === undefined) throw new Error(`--${k} needs a value`);
    if (k === 'source') { const at = v.indexOf('='); a.source[v.slice(0, at)] = v.slice(at + 1); } else a[k] = v;
  }
  return a;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const a = args(process.argv.slice(2));
  if (!a.source.cama || !a.out) {
    console.error('usage: node denton/bulk/split.mjs --source cama=<dir> [--source cama-roll-<yyyy>=<dir> ...] [--source gis-parcels=<dir>] [--source registered-seeds=<dir>] --out <dir> [--parcels <file>] [--limit N] [--buckets N] [--no-situs skip|null-address] [--gis-layer <name>]');
    process.exit(2);
  }
  const parcels = a.parcels ? new Set(readFileSync(a.parcels, 'utf8').split('\n').map((l) => l.split(/[\t,\s]/)[0].trim()).filter(Boolean)) : null;
  const summary = await split({ sources: a.source, out: a.out, parcels, limit: a.limit ? Number(a.limit) : null, buckets: Number(a.buckets || 512),
    noSitus: a['no-situs'] || 'skip', gisLayer: a['gis-layer'] || 'Parcels_Certified_2026', log: (m) => console.error(m) });
  console.log(JSON.stringify(summary.stats));
}
