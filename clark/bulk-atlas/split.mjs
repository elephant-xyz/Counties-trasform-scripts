#!/usr/bin/env node
// Clark County, NV: the input zip of every parcel for clark/bulk-atlas/handler.js, in the form of the 17 Dec trial
// (runs/elephant-splits/trial-clark-pages-20261217/), with the parcel's rows of the bulk layer captures added.
//
//   node clark/bulk-atlas/split.mjs --source split=<dir> --source pages=<dir> [--source xapo=<dir>]
//        [--source assessor=<dir>] --out <dir> [--tmp <dir>] [--parcels <file>] [--limit N]
//
// --source split=<dir>     the Clark split zips (<APN>.zip: Seed, source_http_request.json, captures recipe and
//                          atlas-county-group), e.g. runs/elephant-splits/spl-81d8dc79…/outputs/zips/
// --source pages=<dir>     the per-parcel page captures, prepare/nv/clark/appraisal/properties/ (<APN>/<captureId>/
//                          capture.zip holding captures/gis.html and captures/accela.html; the last captureId is used)
// --source xapo=<dir>      an arcgis-layer bulk capture (raw/<page>.json.gz + receipts.ndjson) of the address points,
//                          prepare/nv/clark/gis-accela-xapo-points/bulk/<captureId>/ (rows keyed by `parcel`)
// --source assessor=<dir>  the same for the Assessor extract, prepare/nv/clark/assessor-extract/bulk/<captureId>/
//                          (GISMO/Address/MapServer/2, rows keyed by `APN`)
// --out                    <out>/<APN>.zip and <out>/split-summary.json
//
// Each zip: the split zip's address.json, parcel.json and source_http_request.json byte for byte; captures.json with
// the recipe and the published group inline (`inline`), its `seed` kept, and the listed page captures gis, accela, xapo,
// assessor (a parcel without rows in a layer gets no capture of it). A layer row is written as {attributes, request},
// request = its page's lexicon source_http_request from receipts.ndjson. The layers are first bucketed on disk by the
// first three APN digits (--tmp, default <out>/.tmp), so memory holds one bucket at a time. Same inputs, same bytes.
// Works as a Transform split (county-pipeline `split.splitter`: dir clark/bulk-atlas, entry split.mjs). Node 20+, no
// dependencies. add_pages.py does the layer step alone on zips that already have gis and accela.
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { deflateRawSync, gunzipSync, inflateRawSync } from 'node:zlib';

// ---- zip (small, non-zip64 zips), as bexar/registered-seeds/reseed.mjs ----
const CRC = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
/** [[name, Buffer], ...] in central-directory order. */
export function readZip(buf) {
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) throw new Error('not a zip');
  const count = buf.readUInt16LE(eocd + 10);
  const out = [];
  for (let p = buf.readUInt32LE(eocd + 16), i = 0; i < count; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('bad central directory');
    const method = buf.readUInt16LE(p + 10); const csize = buf.readUInt32LE(p + 20);
    const nlen = buf.readUInt16LE(p + 28); const xlen = buf.readUInt16LE(p + 30); const clen = buf.readUInt16LE(p + 32);
    const offset = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nlen);
    const start = offset + 30 + buf.readUInt16LE(offset + 26) + buf.readUInt16LE(offset + 28);
    const raw = buf.subarray(start, start + csize);
    if (method !== 0 && method !== 8) throw new Error(`${name}: compression method ${method}`);
    if (!name.endsWith('/')) out.push([name, method === 8 ? inflateRawSync(raw) : Buffer.from(raw)]);
    p += 46 + nlen + xlen + clen;
  }
  return out;
}
/** Deterministic zip (deflate, 1980-01-01 timestamps). */
export function writeZip(files) {
  const locals = []; const central = []; let offset = 0;
  for (const [name, content] of files) {
    const data = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
    const packed = deflateRawSync(data, { level: 6 });
    const nameBuf = Buffer.from(name, 'utf8'); const crc = crc32(data);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(0x0800, 6); head.writeUInt16LE(8, 8);
    head.writeUInt16LE(0, 10); head.writeUInt16LE(0x21, 12);
    head.writeUInt32LE(crc, 14); head.writeUInt32LE(packed.length, 18); head.writeUInt32LE(data.length, 22);
    head.writeUInt16LE(nameBuf.length, 26);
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

// ---- layers ----
export const LAYER_KEYS = { xapo: 'parcel', assessor: 'APN' };
const bucketOf = (apn) => (/^\d{3}/.test(apn) ? apn.slice(0, 3) : '_');
/** A receipt's request ({method, url, params}) -> lexicon source_http_request. */
export function lexiconRequest(req) {
  const mv = {};
  for (const [k, v] of Object.entries(req.params || {})) mv[k] = Array.isArray(v) ? v.map(String) : [String(v)];
  return { method: req.method || 'GET', url: req.url, multiValueQueryString: mv };
}
/** Writes <tmp>/<layer>/<bucket>.ndjson lines `{"apn", "row"}` (row = {attributes, request}); returns row count. */
export function bucketLayer(name, dir, tmp) {
  const key = LAYER_KEYS[name];
  const receipts = new Map();
  for (const line of readFileSync(path.join(dir, 'receipts.ndjson'), 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const r = JSON.parse(line); receipts.set(Number(r.page), JSON.stringify(lexiconRequest(r.request)));
  }
  const out = path.join(tmp, name); rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
  const pending = new Map(); let rows = 0; let held = 0;
  const flush = () => { for (const [b, lines] of pending) appendFileSync(path.join(out, `${b}.ndjson`), lines.join('')); pending.clear(); held = 0; };
  const pages = readdirSync(path.join(dir, 'raw')).filter((f) => /^\d+\.json\.gz$/.test(f)).sort();
  for (const f of pages) {
    const page = Number(f.split('.')[0]);
    const req = receipts.get(page);
    if (!req) throw new Error(`${name}: ${f} has no receipt`);
    const doc = JSON.parse(gunzipSync(readFileSync(path.join(dir, 'raw', f))).toString('utf8'));
    for (const feat of doc.features || []) {
      const a = feat.attributes || {};
      const apn = String(a[key] ?? '').trim();
      if (!apn) continue;
      const b = bucketOf(apn);
      if (!pending.has(b)) pending.set(b, []);
      pending.get(b).push(`{"apn":${JSON.stringify(apn)},"row":{"attributes":${JSON.stringify(a)},"request":${req}}}\n`);
      rows++; if (++held >= 50000) flush();
    }
  }
  flush();
  return rows;
}
function loadBucket(tmp, name, bucket) {
  const m = new Map();
  const f = path.join(tmp, name, `${bucket}.ndjson`);
  if (!existsSync(f)) return m;
  for (const line of readFileSync(f, 'utf8').split('\n')) {
    if (!line) continue;
    const i = line.indexOf(',"row":');
    const apn = JSON.parse(line.slice(7, i));
    const row = line.slice(i + 7, -1);
    if (!m.has(apn)) m.set(apn, []);
    m.get(apn).push(row);
  }
  return m;
}

// ---- one parcel ----
/** The input zip's files for one parcel: [[name, Buffer|string], ...]. */
export function buildInput(apn, splitFiles, pageFiles, layerRows) {
  const get = (files, n) => files.find(([x]) => x === n)?.[1];
  const caps = JSON.parse(get(splitFiles, 'captures.json'));
  const inline = {};
  for (const c of caps.captures || []) {
    const b = get(splitFiles, c.path);
    if (!b) throw new Error(`${apn}: ${c.path} missing`);
    inline[c.name] = JSON.parse(b);
  }
  const files = []; const listed = [];
  for (const n of ['address.json', 'parcel.json', 'source_http_request.json']) { const b = get(splitFiles, n); if (b) files.push([n, b]); }
  for (const n of ['gis', 'accela']) {
    const b = pageFiles && get(pageFiles, `captures/${n}.html`);
    if (b) { files.push([`captures/${n}.html`, b]); listed.push({ name: n, path: `captures/${n}.html` }); }
  }
  for (const [n, rows] of Object.entries(layerRows)) {
    if (!rows || !rows.length) continue;
    files.push([`captures/${n}.html`, `[${rows.join(',')}]`]); listed.push({ name: n, path: `captures/${n}.html` });
  }
  files.push(['captures.json', JSON.stringify({ captures: listed, ...(caps.seed ? { seed: caps.seed } : {}), inline })]);
  return files;
}
function pageZip(pagesDir, apn) {
  const d = path.join(pagesDir, apn);
  if (!existsSync(d)) return null;
  const ids = readdirSync(d).filter((x) => existsSync(path.join(d, x, 'capture.zip'))).sort();
  return ids.length ? readZip(readFileSync(path.join(d, ids[ids.length - 1], 'capture.zip'))) : null;
}

function parseArgs(argv) {
  const a = { sources: {}, out: null, tmp: null, parcels: null, limit: null };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const v = () => { const x = argv[++i]; if (x === undefined) throw new Error(`${k} needs a value`); return x; };
    if (k === '--source') { const [n, ...d] = v().split('='); a.sources[n] = d.join('='); }
    else if (k === '--out') a.out = v();
    else if (k === '--tmp') a.tmp = v();
    else if (k === '--parcels') a.parcels = v();
    else if (k === '--limit') a.limit = Number(v());
    else throw new Error(`unknown argument ${k}`);
  }
  if (!a.sources.split || !a.out) throw new Error('usage: split.mjs --source split=<dir> --source pages=<dir> [--source xapo=<dir>] [--source assessor=<dir>] --out <dir>');
  for (const n of Object.keys(a.sources)) if (!['split', 'pages', ...Object.keys(LAYER_KEYS)].includes(n)) throw new Error(`unknown source ${n}`);
  return a;
}

export async function main(argv) {
  const a = parseArgs(argv);
  mkdirSync(a.out, { recursive: true });
  const tmp = a.tmp || path.join(a.out, '.tmp');
  const layers = Object.keys(LAYER_KEYS).filter((n) => a.sources[n]);
  const summary = { zips: 0, pages: 0, no_pages: 0, layer_rows: {}, with_layer: {}, errors: [] };
  for (const n of layers) { summary.layer_rows[n] = bucketLayer(n, a.sources[n], tmp); summary.with_layer[n] = 0; }
  let apns = readdirSync(a.sources.split).filter((f) => f.endsWith('.zip')).map((f) => f.slice(0, -4)).sort();
  if (a.parcels) { const want = new Set(readFileSync(a.parcels, 'utf8').split('\n').map((l) => l.split(/[\s,]/)[0]).filter(Boolean)); apns = apns.filter((x) => want.has(x)); }
  if (a.limit) apns = apns.slice(0, a.limit);
  let bucket = null; let rows = {};
  for (const apn of apns) {
    const b = bucketOf(apn);
    if (b !== bucket) { bucket = b; rows = Object.fromEntries(layers.map((n) => [n, loadBucket(tmp, n, b)])); }
    try {
      const pages = a.sources.pages ? pageZip(a.sources.pages, apn) : null;
      summary[pages ? 'pages' : 'no_pages']++;
      const lr = Object.fromEntries(layers.map((n) => [n, rows[n].get(apn)]));
      for (const n of layers) if (lr[n]) summary.with_layer[n]++;
      const files = buildInput(apn, readZip(readFileSync(path.join(a.sources.split, `${apn}.zip`))), pages, lr);
      writeFileSync(path.join(a.out, `${apn}.zip`), writeZip(files));
      summary.zips++;
    } catch (e) {
      summary.errors.push(`${apn}: ${e.message}`);
      if (summary.errors.length > 100) throw new Error(`too many errors, first: ${summary.errors[0]}`);
    }
  }
  if (!a.tmp) rmSync(tmp, { recursive: true, force: true });
  writeFileSync(path.join(a.out, 'split-summary.json'), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify({ ...summary, errors: summary.errors.length }));
  if (summary.errors.length) throw new Error(`${summary.errors.length} parcels failed, first: ${summary.errors[0]}`);
}

if (process.argv[1] === import.meta.filename) {
  main(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exit(1); });
}
