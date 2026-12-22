#!/usr/bin/env node
// Fulton County, GA: raw archived sources -> one `elephant-cli package` input zip per parcel (fulton/bulk/handler.js).
//
//   node fulton/bulk/split.mjs --source cama=<dir> --source gis-parcels=<dir> \
//     --source gis-address-points=<dir> --source gis-county-boundary=<dir> \
//     --source gis-tax-2026=<dir> --source gis-tax-history=<dir> --out <dir> \
//     [--source gis-parcel-geometry=<dir>] [--parcels <file>] [--limit N] [--buckets 64]
//
// Each <dir> is a local copy of one Oracle prepare capture folder (receipt.json and the files it lists), e.g.
// s3://elephant-oracle-prepare/prepare/ga/fulton/cama/bulk/<captureId>/. Every file is checked against its receipt's
// sha256 before it is read. The sources are streamed once each into hash buckets on disk keyed by ParcelID, then the
// zips are written bucket by bucket, so memory holds one bucket (no multi-GB file is ever loaded whole).
//
// Each zip (named <ParcelID with unsafe characters as _>.zip):
//   parcel.json, address.json    the Seed, from the parcel's Tax_Parcels row (handler.js seedFor)
//   source_http_request.json     the Seed's request (lexicon #225: not a field of parcel/address)
//   captures.json                {captures: [{name, path, source}]}: one capture per source with its provenance
//   captures/<source>.json       {parcel_identifier, source, records}: the parcel's rows exactly as in the file; the
//                                paged sources (the tax layers, the optional geometry read) also carry requests[i],
//                                the page request that returned records[i]
// The anchor is gis-parcels (the Seed needs its address): a ParcelID found only in other sources gets no zip and is
// counted in split-summary.json. Same inputs, same bytes.
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, mkdirSync, readFileSync, writeFileSync, rmSync, openSync, readSync, closeSync, fstatSync, existsSync } from 'node:fs';
import { once } from 'node:events';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { createGunzip, createInflateRaw, deflateRawSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { seedFor } from './handler.js';

export const SOURCES = ['cama', 'gis-parcels', 'gis-address-points', 'gis-county-boundary', 'gis-tax-2026', 'gis-tax-history'];
// The tax layers (paged ArcGIS dumps): features.jsonl.gz holds one feature's attributes per line in the order served,
// requests.jsonl one line per page ({firstLine, lineCount, request}), so every row keeps the exact request it came from.
export const TAX_SOURCES = ['gis-tax-2026', 'gis-tax-history'];
// Optional: the Tax_Parcels layer 0 read with geometry (the Seed's own pages: outSR=4326, returnGeometry=true), in the
// same paged form, each line a feature's attributes plus its `geometry`. Given, the parcels get their boundary.
export const OPTIONAL_SOURCES = ['gis-parcel-geometry'];
export const PAGED_SOURCES = [...TAX_SOURCES, 'gis-parcel-geometry'];
// CAMA members (Tax_CAMAInfo.zip) -> record group in captures/cama.json
export const CAMA_MEMBERS = {
  'Tax_ParcelSupplement.txt': 'supplement',
  'Tax_Sales.txt': 'sales',
  'Tax_StructureResidential.txt': 'residential',
  'Tax_StructureCommercial.txt': 'commercial',
  'Tax_StructureApartment.txt': 'apartment',
};

// ---------------------------------------------------------------- zip (read: members as streams; write: deterministic)
function zipEntries(file) {
  const fd = openSync(file, 'r');
  try {
    const size = fstatSync(fd).size;
    const tail = Buffer.alloc(Math.min(size, 65557));
    readSync(fd, tail, 0, tail.length, size - tail.length);
    const eocd = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    if (eocd < 0) throw new Error(`${file}: not a zip`);
    const count = tail.readUInt16LE(eocd + 10); const cdSize = tail.readUInt32LE(eocd + 12); const cdOffset = tail.readUInt32LE(eocd + 16);
    if (cdOffset === 0xffffffff || count === 0xffff) throw new Error(`${file}: zip64 archives are not supported`);
    const cd = Buffer.alloc(cdSize); readSync(fd, cd, 0, cdSize, cdOffset);
    const entries = [];
    for (let p = 0, i = 0; i < count; i++) {
      const nlen = cd.readUInt16LE(p + 28); const xlen = cd.readUInt16LE(p + 30); const clen = cd.readUInt16LE(p + 32);
      entries.push({ name: cd.toString('utf8', p + 46, p + 46 + nlen), method: cd.readUInt16LE(p + 10),
        csize: cd.readUInt32LE(p + 20), usize: cd.readUInt32LE(p + 24), offset: cd.readUInt32LE(p + 42) });
      p += 46 + nlen + xlen + clen;
    }
    const local = Buffer.alloc(30);
    for (const e of entries) { readSync(fd, local, 0, 30, e.offset); e.dataStart = e.offset + 30 + local.readUInt16LE(26) + local.readUInt16LE(28); }
    return entries;
  } finally { closeSync(fd); }
}
function memberStream(zipPath, m) {
  const raw = createReadStream(zipPath, { start: m.dataStart, end: m.dataStart + Math.max(m.csize, 1) - 1 });
  if (m.method === 8) return raw.pipe(createInflateRaw());
  if (m.method === 0) return raw;
  throw new Error(`${zipPath}: ${m.name} uses compression method ${m.method}`);
}
const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
function crc32(buf) { let c = -1; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ -1) >>> 0; }
// files: [[name, string], ...]; deflate, fixed 1980-01-01 timestamps
export function zipFiles(files) {
  const locals = []; const central = []; let offset = 0;
  for (const [name, content] of files) {
    const data = Buffer.from(content, 'utf8'); const packed = deflateRawSync(data, { level: 6 });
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
  const cdBuf = Buffer.concat(central); const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cdBuf.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cdBuf, end]);
}

// ---------------------------------------------------------------- receipts and provenance
function sha256File(file) {
  return new Promise((resolve, reject) => {
    const h = createHash('sha256');
    createReadStream(file).on('data', (d) => h.update(d)).on('end', () => resolve(h.digest('hex'))).on('error', reject);
  });
}
async function readCapture(name, dir) {
  const receiptPath = path.join(dir, 'receipt.json');
  if (!existsSync(receiptPath)) throw new Error(`${dir}: no receipt.json`);
  const receipt = JSON.parse(readFileSync(receiptPath, 'utf8'));
  if (receipt.source !== name) throw new Error(`${dir}: receipt is for source ${receipt.source}, not ${name}`);
  for (const f of receipt.files || []) {
    const sha = await sha256File(path.join(dir, f.name));
    if (sha !== f.sha256) throw new Error(`${path.join(dir, f.name)}: sha256 ${sha} is not the receipt's ${f.sha256}`);
  }
  const source = {
    request: receipt.request || null,
    captured_at: receipt.capturedAt || null,
    prepare_key: `prepare/${receipt.state}/${receipt.county}/${receipt.source}/${receipt.kind}/${receipt.captureId}/`,
    capture_id: receipt.captureId,
    tool: receipt.tool || null,
    files: (receipt.files || []).map((f) => ({ name: f.name, sha256: f.sha256, bytes: f.bytes })),
  };
  return { receipt, source };
}

// ---------------------------------------------------------------- record readers (each yields [ParcelID|null, record])
async function* tsvRows(stream) {
  let header = null;
  for await (const line of createInterface({ input: stream, crlfDelay: Infinity })) {
    if (line === '') continue;
    const cells = line.split('\t');
    if (!header) { header = cells; continue; }
    if (cells.length !== header.length) throw new Error(`row with ${cells.length} cells, header has ${header.length}`);
    yield Object.fromEntries(header.map((h, i) => [h, cells[i]]));
  }
}
async function* jsonLines(file) {
  const input = file.endsWith('.gz') ? createReadStream(file).pipe(createGunzip()) : createReadStream(file);
  for await (const line of createInterface({ input, crlfDelay: Infinity })) if (line.trim()) yield JSON.parse(line);
}
// A tax capture's pages: requests.jsonl in line order, checked to cover features.jsonl.gz line by line, no gap.
// The request is kept as the page was asked for (method, query string, URL), in the Seed request's key order.
function taxPages(dir, receipt) {
  const names = (receipt.files || []).map((f) => f.name);
  if (!names.includes('features.jsonl.gz') || !names.includes('requests.jsonl')) throw new Error(`${dir}: a paged capture needs features.jsonl.gz and requests.jsonl`);
  const pages = readFileSync(path.join(dir, 'requests.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  let next = 0;
  for (const p of pages) {
    if (p.firstLine !== next) throw new Error(`${dir}: page at line ${p.firstLine}, expected ${next}`);
    const r = p.request || {};
    if (!r.url || !r.multiValueQueryString) throw new Error(`${dir}: page at line ${p.firstLine} has no request`);
    p.request = { method: r.method || 'GET', multiValueQueryString: Object.fromEntries(Object.keys(r.multiValueQueryString).sort().map((k) => [k, r.multiValueQueryString[k]])), url: r.url };
    next += p.lineCount;
  }
  return { pages, lines: next };
}

// ray casting over every ring (holes and islands count by parity), WGS84 lon/lat
export function pointInRings(x, y, rings) {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i]; const [xj, yj] = ring[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

const bucketOf = (key, n) => { let h = 0x811c9dc5; for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h % n; };
// ParcelIDs are kept exactly as the files write them (some hold two spaces, e.g. "17 0047  LL1149")
const pidOf = (v) => (v == null || String(v).trim() === '' ? null : String(v));

export async function split({ sources, out, parcels = null, limit = Infinity, buckets = 64, log = () => {} }) {
  for (const n of SOURCES) if (!sources[n]) throw new Error(`--source ${n}=<dir> is required`);
  for (const n of Object.keys(sources)) if (!SOURCES.includes(n) && !OPTIONAL_SOURCES.includes(n)) throw new Error(`unknown source ${n}`);
  const used = [...SOURCES, ...OPTIONAL_SOURCES.filter((n) => sources[n])];
  const paged = PAGED_SOURCES.filter((n) => sources[n]);
  const started = Date.now();
  mkdirSync(out, { recursive: true });
  const tmp = path.join(out, '.buckets'); rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true });
  const caps = {};
  for (const n of used) { caps[n] = await readCapture(n, sources[n]); log(`${n}: receipt and sha256 checked`); }
  const stats = { rows: {}, rows_without_parcel_id: {}, parcels_written: 0, bytes_written: 0 };

  // county boundary (small): attributes and rings
  const bFile = caps['gis-county-boundary'].receipt.files[0].name;
  const boundary = JSON.parse(readFileSync(path.join(sources['gis-county-boundary'], bFile), 'utf8'));
  const county = (boundary.features || []).find((f) => f.attributes && f.attributes.GEOID === '13121');
  if (!county) throw new Error('county boundary has no GEOID 13121 feature');
  const rings = county.geometry.rings;
  const fileDate = (() => { const m = /files dated (\d{4}-\d{2}-\d{2})/.exec(caps.cama.receipt.notes || ''); return m ? m[1] : null; })();
  caps.cama.source.file_date = fileDate;

  // pass 1: stream every source into buckets of [pid, group, record]
  const writers = new Map();
  const writer = (n, i) => { const k = `${n}.${i}`; if (!writers.has(k)) writers.set(k, createWriteStream(path.join(tmp, k))); return writers.get(k); };
  const put = async (n, pid, group, rec) => {
    stats.rows[n] = (stats.rows[n] || 0) + 1;
    if (!pid) { stats.rows_without_parcel_id[n] = (stats.rows_without_parcel_id[n] || 0) + 1; return; }
    const w = writer(n, bucketOf(pid, buckets));
    if (!w.write(`${JSON.stringify([pid, group, rec])}\n`)) await once(w, 'drain');
  };
  // gis-parcels: also every OBJECTID, for the Seed's page
  const oids = [];
  for (const f of caps['gis-parcels'].receipt.files) {
    for await (const r of jsonLines(path.join(sources['gis-parcels'], f.name))) { oids.push(r.OBJECTID); await put('gis-parcels', pidOf(r.ParcelID), null, r); }
  }
  log(`gis-parcels: ${stats.rows['gis-parcels']} rows`);
  for (const f of caps['gis-address-points'].receipt.files) {
    for await (const r of jsonLines(path.join(sources['gis-address-points'], f.name))) {
      const inCounty = Number.isFinite(r._x) && Number.isFinite(r._y) ? pointInRings(r._x, r._y, rings) : false;
      await put('gis-address-points', pidOf(r.ParcelID), inCounty, r);
    }
  }
  log(`gis-address-points: ${stats.rows['gis-address-points']} rows`);
  // tax layers: each row with its page (index into pages)
  const taxPagesOf = {};
  for (const n of paged) {
    const { pages, lines } = taxPages(sources[n], caps[n].receipt);
    taxPagesOf[n] = pages;
    let line = 0; let p = 0;
    for await (const r of jsonLines(path.join(sources[n], 'features.jsonl.gz'))) {
      while (p < pages.length && line >= pages[p].firstLine + pages[p].lineCount) p++;
      if (p >= pages.length) throw new Error(`${n}: line ${line} is on no page of requests.jsonl`);
      await put(n, pidOf(r.ParcelID), p, r);
      line++;
    }
    if (line !== lines) throw new Error(`${n}: ${line} feature lines, requests.jsonl covers ${lines}`);
    log(`${n}: ${stats.rows[n] || 0} rows on ${pages.length} pages`);
  }
  const camaZip = path.join(sources.cama, caps.cama.receipt.files[0].name);
  const members = zipEntries(camaZip);
  for (const [member, group] of Object.entries(CAMA_MEMBERS)) {
    const m = members.find((e) => e.name === member);
    if (!m) throw new Error(`${camaZip}: no ${member}`);
    for await (const r of tsvRows(memberStream(camaZip, m))) await put('cama', pidOf(r.ParcelID), group, r);
    log(`cama ${member}: done`);
  }
  for (const w of writers.values()) { w.end(); await once(w, 'finish'); }

  // the Seed's page: rank in OBJECTID order
  const sorted = [...oids].sort((a, b) => a - b);
  for (let i = 1; i < sorted.length; i++) if (sorted[i] === sorted[i - 1]) throw new Error(`OBJECTID ${sorted[i]} twice in gis-parcels`);
  const rank = new Map(sorted.map((o, i) => [o, i]));

  // pass 2: per bucket, per anchor parcel
  const countyRecord = county.attributes;
  const provenance = Object.fromEntries(used.map((n) => [n, caps[n].source]));
  const found = new Set(); const orphans = {}; let dupAnchor = 0;
  const readBucket = (n, i) => {
    const m = new Map(); const f = path.join(tmp, `${n}.${i}`);
    if (!existsSync(f)) return m;
    for (const line of readFileSync(f, 'utf8').split('\n')) {
      if (!line) continue;
      const [k, g, rec] = JSON.parse(line);
      (m.get(k) ?? m.set(k, []).get(k)).push([g, rec]);
    }
    return m;
  };
  outer: for (let i = 0; i < buckets; i++) {
    const per = Object.fromEntries(['gis-parcels', 'gis-address-points', 'cama', ...paged].map((n) => [n, readBucket(n, i)]));
    for (const n of ['gis-address-points', 'cama', ...paged]) for (const k of per[n].keys()) if (!per['gis-parcels'].has(k)) orphans[n] = (orphans[n] || 0) + 1;
    for (const pid of [...per['gis-parcels'].keys()].sort()) {
      if (parcels && !parcels.has(pid)) continue;
      if (stats.parcels_written >= limit) break outer;
      found.add(pid);
      const anchor = per['gis-parcels'].get(pid).map(([, r]) => r);
      if (anchor.length > 1) dupAnchor++;
      const seed = seedFor(anchor[0], rank.get(anchor[0].OBJECTID));
      const pts = (per['gis-address-points'].get(pid) || []).map(([inCounty, r]) => ({ inCounty, r }));
      const camaRecs = Object.fromEntries(Object.values(CAMA_MEMBERS).map((g) => [g, []]));
      for (const [g, r] of per.cama.get(pid) || []) camaRecs[g].push(r);
      const body = {
        cama: { parcel_identifier: pid, source: provenance.cama, records: camaRecs },
        'gis-parcels': { parcel_identifier: pid, source: provenance['gis-parcels'], records: anchor, seed },
        'gis-address-points': { parcel_identifier: pid, source: provenance['gis-address-points'], records: pts.map((p) => p.r) },
        'gis-county-boundary': { parcel_identifier: pid, source: provenance['gis-county-boundary'], records: [countyRecord],
          point_in_county: Object.fromEntries(pts.map((p) => [String(p.r.OBJECTID), p.inCounty])) },
      };
      for (const n of paged) {
        const rows = per[n].get(pid) || [];
        body[n] = { parcel_identifier: pid, source: provenance[n], records: rows.map(([, r]) => r), requests: rows.map(([p]) => taxPagesOf[n][p].request) };
      }
      const captures = used.map((n) => ({ name: n, path: `captures/${n}.json`, source: provenance[n] }));
      const zip = zipFiles([['parcel.json', JSON.stringify(seed.parcel)], ['address.json', JSON.stringify(seed.address)],
        ['source_http_request.json', JSON.stringify(seed.request)], ['captures.json', JSON.stringify({ captures })], ...used.map((n) => [`captures/${n}.json`, JSON.stringify(body[n])])]);
      writeFileSync(path.join(out, `${pid.replace(/[^A-Za-z0-9._-]/g, '_')}.zip`), zip);
      stats.parcels_written++; stats.bytes_written += zip.length;
    }
  }
  rmSync(tmp, { recursive: true, force: true });
  stats.parcel_ids_only_in = orphans;
  stats.parcel_ids_twice_in_gis_parcels = dupAnchor;
  if (parcels) stats.parcels_requested_not_found = [...parcels].filter((p) => !found.has(p)).sort();
  stats.seconds = Math.round((Date.now() - started) / 100) / 10;
  const summary = { county: 'fulton-ga', sources: provenance, stats };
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
  if (!a.out) {
    console.error('usage: node fulton/bulk/split.mjs --source cama=<dir> --source gis-parcels=<dir> --source gis-address-points=<dir> --source gis-county-boundary=<dir> --source gis-tax-2026=<dir> --source gis-tax-history=<dir> [--source gis-parcel-geometry=<dir>] --out <dir> [--parcels <file>] [--limit N] [--buckets N]');
    process.exit(2);
  }
  const parcels = a.parcels ? new Set(readFileSync(a.parcels, 'utf8').split('\n').map((s) => s.trim()).filter(Boolean)) : null;
  const summary = await split({ sources: a.source, out: a.out, parcels, limit: a.limit ? Number(a.limit) : Infinity,
    buckets: Number(a.buckets || 64), log: (m) => console.error(m) });
  console.log(JSON.stringify(summary.stats));
}
