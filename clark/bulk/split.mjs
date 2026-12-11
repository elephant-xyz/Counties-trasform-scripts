#!/usr/bin/env node
// Clark County, NV (clark-nv): raw Clark County Assessor sources -> one `elephant-cli package` input zip per parcel.
//
//   node clark/bulk/split.mjs --source assessor-parcels=<dir> --source assessor-roll=<dir>
//                             [--source assessor-parcel-page=<dir>] [--source seed-anchor=<dir>]
//                             --out <dir> [--parcels <file>] [--limit N] [--shard i/n] [--buckets N] [--tmp <dir>]
//
// --source  a local copy of an Oracle prepare capture folder (receipt.json + the collector's files), a folder holding
//           such capture folders, or a collector output folder itself:
//             assessor-parcels      s3://elephant-oracle-prepare/prepare/nv/clark/assessor-parcels/bulk/<id>/
//                                   GISMO/AssessorMapv2/FeatureServer/1, Esri JSON pages (outSR 4326) + receipts.ndjson
//             assessor-roll         s3://elephant-oracle-prepare/prepare/nv/clark/assessor-roll/bulk/<id>/
//                                   Accela/AccelaPoints/MapServer/0, JSON pages + receipts.ndjson
//             assessor-parcel-page  optional: s3://elephant-oracle-prepare/prepare/nv/clark/assessor-parcel-page/bulk/<id>/
//                                   ParcelDetail.aspx pages + manifest.json (Oracle document-list collector)
//             seed-anchor           optional: s3://elephant-oracle-prepare/prepare/nv/clark/parcels/2026-12-06/, the
//                                   published per-parcel input zips. Only parcel.json and address.json are read, and only
//                                   when they name the same parcel (see README "Seed").
//           Every page is checked against the sha256 its collector recorded (receipts.ndjson / manifest.json), and
//           against receipt.json when the folder is an archived capture.
// --out     folder for <APN>.zip and split-summary.json
// --parcels optional newline-delimited APN allowlist; --shard i/n keeps every n-th parcel (sorted) from the i-th;
//           --limit N keeps the first N after those.
// --buckets N (default 64) / --tmp <dir> (default <out>/.tmp): the rows are spread over N bucket files by APN, then
//           each bucket is grouped in memory, so memory holds one bucket at a time. The bucket files are removed.
//
// A parcel is a polygon of the parcel layer (as published). Each zip: parcel.json, address.json (the Seed, without
// request fields since lexicon #225), source_http_request.json (the Seed's request), captures.json ({captures,
// provenance, property}) and one capture per source row or page:
//   captures/assessor-parcels-<OID>.json      { parcel_identifier, request_url, attributes, geometry }
//   captures/assessor-roll-<OBJECTID>.json    { parcel_identifier, request_url, attributes }
//   captures/assessor-parcel-page.html        the page as served
// with every attribute and geometry exactly as the layer returned it. No dependencies beyond Node 22.
import { appendFileSync, closeSync, createReadStream, existsSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, fstatSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';
import { createInterface } from 'node:readline';
import path from 'node:path';
import { seedFiles, COUNTY, PARCELS, ROLL, PAGE, ANCHOR } from './handler.js';
import { zipFiles } from './zip.mjs';

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

// ===================================== source folders =====================================
/** Folders at or directly under dir that hold a collector index (receipts.ndjson or manifest.json). */
export function collectorDirs(dir, index) {
  if (existsSync(path.join(dir, index))) return [dir];
  return readdirSync(dir).sort().map((n) => path.join(dir, n)).filter((p) => statSync(p).isDirectory() && existsSync(path.join(p, index)));
}

/** The archive receipt of a capture folder (or null), with every listed file's sha256 checked. */
function archiveReceipt(dir) {
  const f = path.join(dir, 'receipt.json');
  if (!existsSync(f)) return null;
  const receipt = JSON.parse(readFileSync(f, 'utf8'));
  const sha = new Map((receipt.files || []).map((e) => [e.name, e.sha256]));
  return {
    receipt, sha,
    prepare_prefix: `prepare/${receipt.state}/${receipt.county}/${receipt.source}/${receipt.kind}/${receipt.captureId}/`,
  };
}

/** A file of a capture folder, checked against the collector's sha256 and the archive receipt's. */
function checkedFile(dir, name, collectorSha, arch) {
  const file = path.join(dir, name);
  const buf = readFileSync(file);
  const got = sha256(buf);
  if (collectorSha && got !== collectorSha) throw new Error(`${file}: sha256 ${got} is not the collector's ${collectorSha}`);
  if (arch && arch.sha.has(name) && arch.sha.get(name) !== got) throw new Error(`${file}: sha256 ${got} is not the archive receipt's`);
  if (arch && !arch.sha.has(name)) throw new Error(`${file}: not listed in ${path.join(dir, 'receipt.json')}`);
  return buf;
}

/** ArcGIS layer pages of the arcgis-layer collector: [{dir, file, url, sha256, rows}] in page order, one per file. */
export function layerPages(dirs) {
  const pages = [];
  for (const dir of dirs) {
    const arch = archiveReceipt(dir);
    const seen = new Set();
    const lines = readFileSync(path.join(dir, 'receipts.ndjson'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
    for (const r of lines.filter((x) => x.status === 200).sort((x, y) => x.file.localeCompare(y.file))) {
      if (seen.has(r.file)) continue;
      seen.add(r.file);
      pages.push({ dir, file: r.file, url: r.url, sha256: r.sha256, rows: r.rows, arch });
    }
  }
  return pages;
}

/** The pages of the document-list collector by APN: Map(APN -> {dir, file, url, sha256, arch}). */
export function detailPages(dirs) {
  const out = new Map();
  for (const dir of dirs) {
    const arch = archiveReceipt(dir);
    for (const e of JSON.parse(readFileSync(path.join(dir, 'manifest.json'), 'utf8'))) {
      if (!e.present) continue;
      const apn = new URL(e.url).searchParams.get('hdnParcel');
      if (!apn) throw new Error(`${dir}/manifest.json: ${e.url} names no parcel (hdnParcel)`);
      out.set(apn, { dir, file: e.file, url: e.url, sha256: e.sha256, fetchedAt: e.fetchedAt, arch });
    }
  }
  return out;
}

// ---------- seed-anchor zips (small, single-disk, no zip64) ----------
function zipMembers(file) {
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
    const out = new Map();
    for (let i = 0, p = 0; i < count; i++) {
      const method = cd.readUInt16LE(p + 10), csize = cd.readUInt32LE(p + 20);
      const nl = cd.readUInt16LE(p + 28), xl = cd.readUInt16LE(p + 30), cl = cd.readUInt16LE(p + 32), lho = cd.readUInt32LE(p + 42);
      const name = cd.toString('utf8', p + 46, p + 46 + nl);
      const lh = Buffer.alloc(30);
      readSync(fd, lh, 0, 30, lho);
      const start = lho + 30 + lh.readUInt16LE(26) + lh.readUInt16LE(28);
      const b = Buffer.alloc(csize);
      readSync(fd, b, 0, csize, start);
      out.set(name, method === 0 ? b : method === 8 ? inflateRawSync(b) : (() => { throw new Error(`${file}/${name}: method ${method}`); })());
      p += 46 + nl + xl + cl;
    }
    return out;
  } finally { closeSync(fd); }
}

const bare = ({ source_http_request, request_identifier, ...fields }) => fields;
/** The published Seed of one parcel from a seed-anchor folder ({parcel, address} as stored), or null. */
export function anchorSeed(dir, id) {
  const f = path.join(dir, `${id}.zip`);
  if (!existsSync(f)) return null;
  const m = zipMembers(f);
  if (!m.has('parcel.json') || !m.has('address.json')) return null;
  return { parcel: JSON.parse(m.get('parcel.json').toString('utf8')), address: JSON.parse(m.get('address.json').toString('utf8')) };
}

// ===================================== split =====================================
export function parseArgs(argv) {
  const a = { sources: {}, out: null, parcels: null, limit: null, shard: null, buckets: 64, tmp: null };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i], v = argv[i + 1];
    if (k === '--source') { const j = v.indexOf('='); a.sources[v.slice(0, j)] = v.slice(j + 1); i++; }
    else if (k === '--out') { a.out = v; i++; }
    else if (k === '--parcels') { a.parcels = v; i++; }
    else if (k === '--limit') { a.limit = Number(v); i++; }
    else if (k === '--shard') { const [x, n] = v.split('/').map(Number); if (!(n > 0 && x >= 0 && x < n)) throw new Error('--shard i/n'); a.shard = [x, n]; i++; }
    else if (k === '--buckets') { a.buckets = Number(v); i++; }
    else if (k === '--tmp') { a.tmp = v; i++; }
    else throw new Error(`unknown option ${k}`);
  }
  if (!a.sources[PARCELS] || !a.sources[ROLL] || !a.out) throw new Error(`usage: split.mjs --source ${PARCELS}=<dir> --source ${ROLL}=<dir> [--source ${PAGE}=<dir>] [--source ${ANCHOR}=<dir>] --out <dir> [--parcels <file>] [--limit N] [--shard i/n] [--buckets N] [--tmp <dir>]`);
  for (const n of Object.keys(a.sources)) if (![PARCELS, ROLL, PAGE, ANCHOR].includes(n)) throw new Error(`unknown source ${n} (Clark uses ${PARCELS}, ${ROLL} and optionally ${PAGE}, ${ANCHOR})`);
  if (a.limit != null && !(Number.isInteger(a.limit) && a.limit > 0)) throw new Error('--limit must be a positive integer');
  if (!(Number.isInteger(a.buckets) && a.buckets > 0 && a.buckets <= 4096)) throw new Error('--buckets must be 1..4096');
  return a;
}

const bucketOf = (apn, n) => { let h = 0; for (let i = 0; i < apn.length; i++) h = (h * 31 + apn.charCodeAt(i)) >>> 0; return h % n; };
const provOf = (pages, source) => {
  const arch = [...new Set(pages.map((p) => p.arch?.prepare_prefix).filter(Boolean))];
  return { source, pages: pages.length, ...(arch.length ? { prepare_prefixes: arch } : {}) };
};

export async function split(opts) {
  const started = Date.now();
  const allow = opts.parcels ? new Set(readFileSync(opts.parcels, 'utf8').split(/\r?\n/).map((s) => s.trim()).filter(Boolean)) : null;
  const polyPages = layerPages(collectorDirs(opts.sources[PARCELS], 'receipts.ndjson'));
  const rollPages = layerPages(collectorDirs(opts.sources[ROLL], 'receipts.ndjson'));
  if (!polyPages.length) throw new Error(`no receipted pages under ${opts.sources[PARCELS]}`);
  if (!rollPages.length) throw new Error(`no receipted pages under ${opts.sources[ROLL]}`);
  const detail = opts.sources[PAGE] ? detailPages(collectorDirs(opts.sources[PAGE], 'manifest.json')) : new Map();
  const anchorDir = opts.sources[ANCHOR] ?? null;
  const stats = {
    polygon_pages: polyPages.length, polygon_rows: 0, polygon_rows_without_apn: 0, parcels: 0,
    roll_pages: rollPages.length, roll_rows: 0, roll_rows_without_apn: 0, roll_apns: 0, roll_apns_without_polygon: 0,
    parcels_with_roll_row: 0, parcels_without_roll_row: 0, parcels_with_page: 0, detail_pages: detail.size,
    parcels_considered: 0, parcels_written: 0, bytes_written: 0,
    seed_raw: 0, seed_anchor_used: 0, seed_anchor_missing: 0, seed_anchor_other_parcel: 0,
  };

  // Pass 1: every row to its APN's bucket file (one JSON line: [source, apn, oid, request_url, attributes, geometry]).
  const tmp = opts.tmp ? path.join(opts.tmp, `clark-split-${process.pid}`) : path.join(opts.out, '.tmp');
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  mkdirSync(opts.out, { recursive: true });
  const n = opts.buckets;
  const pending = Array.from({ length: n }, () => []);
  const flush = (b) => { if (pending[b].length) { appendFileSync(path.join(tmp, `b${b}.ndjson`), pending[b].join('')); pending[b] = []; } };
  const put = (apn, line) => { const b = bucketOf(apn, n); pending[b].push(line); if (pending[b].length >= 2000) flush(b); };
  const rollApns = new Set();
  const polyApns = new Set();
  for (const [source, pages, apnField, oidField] of [[PARCELS, polyPages, 'APN', 'OID'], [ROLL, rollPages, 'parcelNumber', 'OBJECTID']]) {
    for (const pg of pages) {
      const body = JSON.parse(checkedFile(pg.dir, pg.file, pg.sha256, pg.arch).toString('utf8'));
      for (const f of body.features ?? []) {
        const at = f.attributes ?? {};
        const apn = typeof at[apnField] === 'string' ? at[apnField].trim() : null;
        stats[source === PARCELS ? 'polygon_rows' : 'roll_rows']++;
        if (!apn) { stats[source === PARCELS ? 'polygon_rows_without_apn' : 'roll_rows_without_apn']++; continue; }
        (source === PARCELS ? polyApns : rollApns).add(apn);
        if (allow && !allow.has(apn)) continue;
        put(apn, `${JSON.stringify([source, apn, at[oidField], pg.url, at, source === PARCELS ? f.geometry ?? null : null])}\n`);
      }
    }
  }
  for (let b = 0; b < n; b++) flush(b);
  stats.parcels = polyApns.size;
  stats.roll_apns = rollApns.size;
  for (const a of rollApns) if (!polyApns.has(a)) stats.roll_apns_without_polygon++;
  for (const a of polyApns) if (rollApns.has(a)) stats.parcels_with_roll_row++; else stats.parcels_without_roll_row++;

  // Parcels in sorted order: the shard and limit choose which are written.
  const order = [...polyApns].filter((a) => !allow || allow.has(a)).sort();
  const chosen = new Set();
  order.forEach((apn, r) => { if (!opts.shard || r % opts.shard[1] === opts.shard[0]) chosen.add(apn); });
  if (opts.limit) { const keep = [...chosen].slice(0, opts.limit); chosen.clear(); keep.forEach((a) => chosen.add(a)); }

  const provenance = {
    [PARCELS]: provOf(polyPages, 'https://maps.clarkcountynv.gov/arcgis/rest/services/GISMO/AssessorMapv2/FeatureServer/1'),
    [ROLL]: provOf(rollPages, 'https://maps.clarkcountynv.gov/arcgis/rest/services/Accela/AccelaPoints/MapServer/0'),
  };

  // Pass 2: one bucket at a time.
  for (let b = 0; b < n; b++) {
    const f = path.join(tmp, `b${b}.ndjson`);
    if (!existsSync(f)) continue;
    const by = new Map();
    const rl = createInterface({ input: createReadStream(f), crlfDelay: Infinity });
    for await (const line of rl) {
      if (!line) continue;
      const [source, apn, oid, url, attributes, geometry] = JSON.parse(line);
      if (!chosen.has(apn)) continue;
      const g = by.get(apn) ?? by.set(apn, { [PARCELS]: [], [ROLL]: [] }).get(apn);
      g[source].push({ oid, row: { parcel_identifier: apn, request_url: url, attributes, ...(source === PARCELS ? { geometry } : {}) } });
    }
    for (const [apn, g] of [...by].sort(([x], [y]) => (x < y ? -1 : 1))) {
      if (!g[PARCELS].length) continue;
      stats.parcels_considered++;
      for (const s of [PARCELS, ROLL]) g[s].sort((x, y) => x.oid - y.oid);
      let { parcel, address, request } = seedFiles({ parcel_identifier: apn, polygons: g[PARCELS].map((x) => x.row), roll: g[ROLL].map((x) => x.row) });
      let seedFrom = 'raw'; let addressRequest = null;
      if (anchorDir) {
        const a = anchorSeed(anchorDir, apn);
        if (!a) stats.seed_anchor_missing++;
        else if (a.parcel.parcel_identifier !== apn || (a.parcel.request_identifier != null && a.parcel.request_identifier !== apn)) stats.seed_anchor_other_parcel++;
        else if (!a.parcel.source_http_request) stats.seed_anchor_missing++;
        else { ({ parcel, address } = { parcel: bare(a.parcel), address: bare(a.address) }); request = a.parcel.source_http_request; addressRequest = a.address.source_http_request ?? null; seedFrom = 'anchor'; }
      }
      stats[seedFrom === 'anchor' ? 'seed_anchor_used' : 'seed_raw']++;
      const page = detail.get(apn);
      if (page) stats.parcels_with_page++;
      const captures = [
        ...g[PARCELS].map((x) => ({ name: `${PARCELS}-${x.oid}`, path: `captures/${PARCELS}-${x.oid}.json`, source: PARCELS })),
        ...g[ROLL].map((x) => ({ name: `${ROLL}-${x.oid}`, path: `captures/${ROLL}-${x.oid}.json`, source: ROLL })),
        ...(page ? [{ name: PAGE, path: `captures/${PAGE}.html`, source: PAGE }] : []),
      ];
      const meta = {
        captures,
        provenance: { ...provenance, ...(page ? { [PAGE]: { request_url: page.url, fetched_at: page.fetchedAt, sha256: page.sha256, ...(page.arch ? { prepare_key: `${page.arch.prepare_prefix}${page.file}` } : {}) } } : {}) },
        property: { key: apn, seed_from: seedFrom, seed: { parcel_identifier: parcel.parcel_identifier, request, ...(addressRequest ? { address_request: addressRequest } : {}) } },
      };
      const zip = zipFiles([
        ['parcel.json', JSON.stringify(parcel)],
        ['address.json', JSON.stringify(address)],
        ['source_http_request.json', JSON.stringify(request)],
        ['captures.json', JSON.stringify(meta)],
        ...g[PARCELS].map((x) => [`captures/${PARCELS}-${x.oid}.json`, JSON.stringify(x.row)]),
        ...g[ROLL].map((x) => [`captures/${ROLL}-${x.oid}.json`, JSON.stringify(x.row)]),
        ...(page ? [[`captures/${PAGE}.html`, checkedFile(page.dir, page.file, page.sha256, page.arch)]] : []),
      ]);
      writeFileSync(path.join(opts.out, `${apn}.zip`), zip);
      stats.parcels_written++; stats.bytes_written += zip.length;
    }
  }
  rmSync(tmp, { recursive: true, force: true });

  // Published parcels that are not polygons any more (retired since the publish): listed, not written.
  if (anchorDir) {
    const gone = readdirSync(anchorDir).filter((x) => x.endsWith('.zip')).map((x) => x.slice(0, -4)).filter((a) => !polyApns.has(a) && (!allow || allow.has(a))).sort();
    stats.published_not_in_parcel_layer = gone.length;
    writeFileSync(path.join(opts.out, 'published-not-in-parcel-layer.txt'), gone.length ? `${gone.join('\n')}\n` : '');
  }
  if (allow) {
    const written = new Set(readdirSync(opts.out).filter((x) => x.endsWith('.zip')).map((x) => x.slice(0, -4)));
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
