#!/usr/bin/env node
// Hillsborough County, FL (hillsborough-fl): the raw HCPA sources archived in Oracle prepare -> one
// `elephant-cli package` input zip per parcel.
//
//   node hillsborough/bulk/split.mjs --source hcpa-parcels=<dir> --source hcpa-owners=<dir>
//        --source hcpa-exemptions=<dir> --source hcpa-sales=<dir> [--source registered-seeds=<dir>]
//        --out <dir> [--parcels <file>] [--limit N] [--shard i/n] [--buckets N] [--tmp <dir>]
//        [--tax-year 2026] [--expect-group-cid <Atlas County group cid>]
//
// --source  a local copy of an Oracle prepare capture folder (receipt.json and the files it lists), or a folder of them:
//             hcpa-parcels     prepare/fl/hillsborough/hcpa-parcels/bulk/<id>/      layer 0 (Parcels), every column
//             hcpa-owners      prepare/fl/hillsborough/hcpa-owners/bulk/<id>/       layer 5 (Owners)
//             hcpa-exemptions  prepare/fl/hillsborough/hcpa-exemptions/bulk/<id>/   layer 3 (Exemptions)
//             hcpa-sales       prepare/fl/hillsborough/hcpa-sales/bulk/<id>/        allsales_<date>.zip (allsales.dbf)
//             hcpa-roll-<YYYY> optional, any number: prepare/fl/hillsborough/hcpa-roll-<YYYY>/bulk/<id>/, the HCPA
//                              October parcel archive <YYYY>_10_parcels.zip (downloads page, _shapefile_archives; its
//                              <YYYY>_10_parcel*.dbf holds that roll year's values). Its receipt's `request` must be the download
//                              postback ({method: POST, url, headers, body}): it becomes the capture's request.
//             hcpa-roll-history optional, instead of (or with other years than) hcpa-roll-<YYYY> sources:
//                              prepare/fl/hillsborough/hcpa-roll-history/bulk/<id>/, one folder holding several roll
//                              archives, each in its own hcpa-roll-<YYYY>/ subfolder exactly as its own capture (zip +
//                              receipt.json), plus a receipt (source hcpa-roll-history) listing every
//                              hcpa-roll-<YYYY>/receipt.json with its sha256. Each year is then read and checked as the
//                              hcpa-roll-<YYYY> source it holds (Transform takes at most 20 sources per split).
//             registered-seeds optional: prepare/fl/hillsborough/registered-seeds/<county group cid>/, the published
//                              Seeds and boundaries (_shared/registered-seeds/build.py --geometry --requests)
//           The three ArcGIS sources are collect_arcgis.py page archives: pages/oid_<start>_<end>.json.gz (the raw
//           response, gzipped) and manifest.jsonl (each page's exact request). Every file is checked against its
//           receipt's sha256 before it is read; a folder holding several captures of one source is refused.
// --parcels optional allowlist of STRAPs (first column of each line); --shard i/n keeps the parcels whose STRAP hash
//           is i mod n; --limit N stops after N zips. --buckets (default 64) and --tmp (default <out>/.buckets) are
//           the on-disk grouping: no source is sorted by parcel, so every record goes through a hash bucket first.
// --tax-year the roll year of layer 0's values (JUST, ASD_VAL, TAX_VAL, LAND, BLDG, EXF); default 2026.
// --expect-group-cid  refuse a registered-seeds lookup built from another Atlas County group.
//
// A parcel is a STRAP of layer 0. Owners (layer 5) and sales (allsales.dbf) are keyed by FOLIO and joined through
// layer 0's FOLIO -> STRAP; exemptions (layer 3) carry the STRAP. A record whose key is not in layer 0 is counted
// (split-summary.json), not written.
//
// Each zip: parcel.json, address.json (the Seed: the registered one when the lookup has the STRAP, else seedFiles()),
// source_http_request.json (the request of the layer 0 page holding the parcel's row), captures.json and one capture
// per archived page or file the parcel has rows in, `captures/<source>-<page>.json`:
//   { parcel_identifier, source, request, page: {file, sha256, prepare_key, ...}, rows: [record as archived] }
// (an ArcGIS feature's attributes; an allsales.dbf record with its fields trimmed). With --embed-captures each one
// becomes a source_document, linked from its own request by the handler. Same inputs, same bytes. Node 22, no
// dependencies.
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, openSync, readSync, closeSync, fstatSync } from 'node:fs';
import { once } from 'node:events';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { createGunzip, createGzip, createInflateRaw, gunzipSync } from 'node:zlib';
import { COUNTY, PARCELS, OWNERS, EXEMPTIONS, SALES, REGISTERED, SALES_REQUEST, rollYear, rollLayout, seedFiles, homeKey, styleEvidence, nameStyle } from './handler.js';
import { openRegisteredSeeds, registeredSeeds, chooseSeed } from './registered-seeds.mjs';
import { zipFiles } from './zip.mjs';

const ARCGIS = [PARCELS, OWNERS, EXEMPTIONS];

// ===================================== archived files =====================================
function sha256File(file) {
  return new Promise((resolve, reject) => {
    const h = createHash('sha256');
    createReadStream(file).on('data', (d) => h.update(d)).on('end', () => resolve(h.digest('hex'))).on('error', reject);
  });
}

/** The one capture folder (holding receipt.json) at or directly under dir. */
export function captureDir(dir, source) {
  if (existsSync(path.join(dir, 'receipt.json'))) return dir;
  const found = readdirSync(dir).sort().map((n) => path.join(dir, n)).filter((p) => statSync(p).isDirectory() && existsSync(path.join(p, 'receipt.json')));
  if (found.length !== 1) throw new Error(`${source}: expected one capture folder with a receipt.json under ${dir}, found ${found.length}`);
  return found[0];
}

/**
 * The hcpa-roll-<YYYY> sources held in one hcpa-roll-history capture: its receipt lists each year's
 * hcpa-roll-<YYYY>/receipt.json (sha256-checked here); each year folder is then opened as its own capture.
 */
export async function rollHistorySources(dir) {
  const cap = await openCapture(dir, ROLL_HISTORY);
  const sources = {};
  for (const f of cap.files.values()) {
    const m = /^(hcpa-roll-\d{4})\/receipt\.json$/.exec(f.name);
    if (!m) throw new Error(`${cap.dir}/receipt.json: ${f.name} is not an hcpa-roll-<YYYY>/receipt.json`);
    sources[m[1]] = path.dirname(f.file);
  }
  if (!Object.keys(sources).length) throw new Error(`${cap.dir}/receipt.json: lists no roll archive`);
  const unlisted = readdirSync(cap.dir).filter((n) => statSync(path.join(cap.dir, n)).isDirectory() && !sources[n]);
  if (unlisted.length) throw new Error(`${cap.dir}: folders not in the receipt: ${unlisted.join(', ')}`);
  return { cap, sources };
}

/** A capture's receipt and its files, every listed file present and checked against its sha256. */
export async function openCapture(dir, source) {
  const d = captureDir(dir, source);
  const receipt = JSON.parse(readFileSync(path.join(d, 'receipt.json'), 'utf8'));
  if (receipt.schema !== 'oracle.prepare-receipt.v1') throw new Error(`${d}/receipt.json: not an Oracle prepare receipt`);
  if (receipt.source !== source) throw new Error(`${d}/receipt.json: source ${receipt.source}, expected ${source}`);
  const files = new Map();
  for (const f of receipt.files || []) {
    const file = path.join(d, f.name);
    if (!existsSync(file)) throw new Error(`${file}: listed in the receipt, missing`);
    const sha = await sha256File(file);
    if (sha !== f.sha256) throw new Error(`${file}: sha256 ${sha} is not the receipt's ${f.sha256}`);
    files.set(f.name, { ...f, file });
  }
  const prefix = `prepare/${receipt.state}/${receipt.county}/${receipt.source}/${receipt.kind}/${receipt.captureId}/`;
  return { dir: d, receipt, files, prefix };
}

/** The pages of a collect_arcgis.py capture, in OBJECTID order: [{name, file, sha256, request, oid_start, oid_end_exclusive, row_count, fetched_at}]. */
export function arcgisPages(cap) {
  const man = cap.files.get('manifest.jsonl');
  if (!man) throw new Error(`${cap.dir}: no manifest.jsonl in the receipt`);
  const pages = [];
  for (const line of readFileSync(man.file, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const r = JSON.parse(line);
    if (!r.ok || r.http_status !== 200) continue;
    const name = `pages/${path.basename(r.file)}`;
    const f = cap.files.get(name);
    if (!f) throw new Error(`${cap.dir}: manifest page ${name} is not in the receipt`);
    pages.push({ name, file: f.file, sha256: f.sha256, response_sha256: r.sha256, request: r.source_http_request, oid_start: r.oid_start, oid_end_exclusive: r.oid_end_exclusive, row_count: r.row_count, fetched_at: r.fetched_at });
  }
  pages.sort((a, b) => a.oid_start - b.oid_start);
  const names = new Set(pages.map((p) => p.name));
  for (const n of cap.files.keys()) if (n.startsWith('pages/') && !names.has(n)) throw new Error(`${cap.dir}: page ${n} has no manifest line`);
  for (let i = 1; i < pages.length; i++) if (pages[i].oid_start === pages[i - 1].oid_start) throw new Error(`${cap.dir}: page ${pages[i].name} listed twice in the manifest`);
  return pages;
}

/** The features of one archived page (the raw response); checks the body against the manifest's sha256 and row count. */
export function pageFeatures(page) {
  const body = gunzipSync(readFileSync(page.file));
  if (createHash('sha256').update(body).digest('hex') !== page.response_sha256) throw new Error(`${page.file}: response sha256 is not the manifest's`);
  const d = JSON.parse(body.toString('utf8'));
  if (d.error) throw new Error(`${page.file}: an ArcGIS error response`);
  const feats = d.features || [];
  if (page.row_count != null && feats.length !== page.row_count) throw new Error(`${page.file}: ${feats.length} features, the manifest says ${page.row_count}`);
  return feats;
}

// ---------- allsales.dbf in its zip (streamed: 680 MB uncompressed) ----------
function zipMembers(file) {
  const fd = openSync(file, 'r');
  try {
    const size = fstatSync(fd).size;
    const tail = Buffer.alloc(Math.min(size, 65557));
    readSync(fd, tail, 0, tail.length, size - tail.length);
    const e = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    if (e < 0) throw new Error(`${file}: not a zip`);
    const count = tail.readUInt16LE(e + 10); const cdSize = tail.readUInt32LE(e + 12); const cdOff = tail.readUInt32LE(e + 16);
    const cd = Buffer.alloc(cdSize); readSync(fd, cd, 0, cdSize, cdOff);
    const out = [];
    for (let i = 0, p = 0; i < count; i++) {
      const method = cd.readUInt16LE(p + 10); const csize = cd.readUInt32LE(p + 20);
      const nl = cd.readUInt16LE(p + 28); const xl = cd.readUInt16LE(p + 30); const cl = cd.readUInt16LE(p + 32); const lho = cd.readUInt32LE(p + 42);
      const name = cd.toString('utf8', p + 46, p + 46 + nl);
      const lh = Buffer.alloc(30); readSync(fd, lh, 0, 30, lho);
      out.push({ name, method, csize, start: lho + 30 + lh.readUInt16LE(26) + lh.readUInt16LE(28) });
      p += 46 + nl + xl + cl;
    }
    return out;
  } finally { closeSync(fd); }
}
/** Every record of a dBASE III file streamed from a zip member: yields {FIELD: trimmed latin1 text}. */
export async function* dbfRecords(file, member) {
  const raw = createReadStream(file, { start: member.start, end: member.start + member.csize - 1, highWaterMark: 1 << 20 });
  const stream = member.method === 0 ? raw : member.method === 8 ? raw.pipe(createInflateRaw()) : null;
  if (!stream) throw new Error(`${file}/${member.name}: compression method ${member.method}`);
  let buf = Buffer.alloc(0); let fields = null; let count = 0; let headerLen = 0; let recordLen = 0; let seen = 0; let skipped = false;
  for await (const chunk of stream) {
    buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
    if (!fields) {
      if (buf.length < 32) continue;
      count = buf.readUInt32LE(4); headerLen = buf.readUInt16LE(8); recordLen = buf.readUInt16LE(10);
      if (buf.length < headerLen) continue;
      fields = [];
      for (let p = 32; p + 32 <= headerLen && buf[p] !== 0x0d; p += 32) {
        const z = buf.indexOf(0, p); const end = z >= 0 && z < p + 11 ? z : p + 11;
        fields.push({ name: buf.toString('latin1', p, end), len: buf[p + 16] });
      }
      buf = buf.subarray(headerLen); skipped = true;
    }
    if (!skipped) continue;
    let off = 0;
    for (; off + recordLen <= buf.length && seen < count; off += recordLen) {
      const flag = buf[off];
      if (flag === 0x1a) { seen = count; break; }
      seen++;
      if (flag === 0x2a) continue; // deleted
      const row = {}; let p = off + 1;
      for (const f of fields) { row[f.name] = buf.toString('latin1', p, p + f.len).trim(); p += f.len; }
      yield row;
    }
    buf = buf.subarray(off);
    if (seen >= count) { stream.destroy(); break; }
  }
  if (seen < count) throw new Error(`${file}/${member.name}: ${seen} of ${count} records`);
}

// ===================================== grouping =====================================
const fnv = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h; };

class Buckets {
  constructor(dir, n) {
    this.dir = dir; this.n = n; mkdirSync(dir, { recursive: true });
    this.files = [];
    this.out = Array.from({ length: n }, (_, i) => {
      const gz = createGzip({ level: 1 }); const file = createWriteStream(path.join(dir, `b${i}.ndjson.gz`));
      gz.pipe(file); this.files.push(file); return gz;
    });
  }
  async put(pid, rec) {
    const s = this.out[fnv(pid) % this.n];
    if (!s.write(`${JSON.stringify({ pid, ...rec })}\n`)) await once(s, 'drain');
  }
  async close() {
    const closed = this.files.map((f) => new Promise((resolve, reject) => { f.on('error', reject); f.on('close', resolve); }));
    for (const s of this.out) s.end();
    await Promise.all(closed);
  }
  async *read(i) {
    const rl = createInterface({ input: createReadStream(path.join(this.dir, `b${i}.ndjson.gz`)).pipe(createGunzip()), crlfDelay: Infinity });
    for await (const line of rl) if (line) yield JSON.parse(line);
  }
}

// ===================================== split =====================================
export function parseArgs(argv) {
  const a = { sources: {}, out: null, parcels: null, limit: null, shard: null, buckets: 64, tmp: null, taxYear: 2026, expectGroupCid: null };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i]; const v = argv[i + 1];
    if (k === '--source') { const j = v.indexOf('='); a.sources[v.slice(0, j)] = v.slice(j + 1); i++; }
    else if (k === '--out') { a.out = v; i++; }
    else if (k === '--parcels') { a.parcels = v; i++; }
    else if (k === '--limit') { a.limit = Number(v); i++; }
    else if (k === '--shard') { const [x, n] = v.split('/').map(Number); if (!(n > 0 && x >= 0 && x < n)) throw new Error('--shard i/n'); a.shard = [x, n]; i++; }
    else if (k === '--buckets') { a.buckets = Number(v); i++; }
    else if (k === '--tmp') { a.tmp = v; i++; }
    else if (k === '--tax-year') { a.taxYear = Number(v); i++; }
    else if (k === '--expect-group-cid') { a.expectGroupCid = v; i++; }
    else throw new Error(`unknown option ${k}`);
  }
  const need = [PARCELS, OWNERS, EXEMPTIONS, SALES];
  if (!a.out || need.some((n) => !a.sources[n])) throw new Error(`usage: split.mjs ${need.map((n) => `--source ${n}=<dir>`).join(' ')} [--source ${REGISTERED}=<dir>] --out <dir> [--parcels <file>] [--limit N] [--shard i/n]`);
  for (const n of Object.keys(a.sources)) {
    if (![...need, REGISTERED, ROLL_HISTORY].includes(n) && rollYear(n) == null) throw new Error(`unknown source ${n}`);
    if (rollYear(n) != null && rollYear(n) >= a.taxYear) throw new Error(`${n}: a roll archive must be of a year before --tax-year ${a.taxYear}`);
  }
  if (a.limit != null && !(Number.isInteger(a.limit) && a.limit > 0)) throw new Error('--limit must be a positive integer');
  if (!(Number.isInteger(a.buckets) && a.buckets > 0)) throw new Error('--buckets must be a positive integer');
  if (!(Number.isInteger(a.taxYear) && a.taxYear >= 2000 && a.taxYear <= 2100)) throw new Error('--tax-year must be a year');
  return a;
}

/**
 * A recorded request in the lexicon's source_http_request form: the query string moves from the URL to
 * multiValueQueryString, and the URL loses a bare trailing slash (the lexicon's URL pattern allows neither).
 */
export function lexiconRequest(req) {
  const u = new URL(req.url);
  const q = {};
  for (const [k, v] of u.searchParams) (q[k] = q[k] || []).push(v);
  const url = `${u.origin}${u.pathname === '/' ? '' : u.pathname.replace(/\/$/, '')}`;
  return { method: req.method, url, ...(Object.keys(q).length ? { multiValueQueryString: q } : {}), ...(req.headers ? { headers: req.headers } : {}), ...(req.body != null ? { body: req.body } : {}) };
}

const pageNo = (p) => String(p.oid_start).padStart(7, '0');
export const ROLL_HISTORY = 'hcpa-roll-history';

export async function split(opts) {
  const started = Date.now();
  const caps = {};
  // hcpa-roll-history: its years become hcpa-roll-<YYYY> sources (each checked as its own capture below)
  const sources = { ...opts.sources };
  let history = null;
  if (sources[ROLL_HISTORY]) {
    history = await rollHistorySources(sources[ROLL_HISTORY]);
    delete sources[ROLL_HISTORY];
    for (const [n, d] of Object.entries(history.sources)) {
      if (sources[n]) throw new Error(`${n}: given both on its own and in ${ROLL_HISTORY}`);
      if (rollYear(n) >= opts.taxYear) throw new Error(`${n} (in ${ROLL_HISTORY}): a roll archive must be of a year before --tax-year ${opts.taxYear}`);
      sources[n] = d;
    }
  }
  for (const n of [PARCELS, OWNERS, EXEMPTIONS, SALES]) caps[n] = await openCapture(sources[n], n);
  const pages = Object.fromEntries(ARCGIS.map((n) => [n, arcgisPages(caps[n])]));
  const salesZip = [...caps[SALES].files.values()].filter((f) => /^allsales_\d\d_\d\d_\d{4}\.zip$/.test(f.name));
  if (salesZip.length !== 1) throw new Error(`${caps[SALES].dir}: expected one allsales_<MM>_<DD>_<YYYY>.zip, found ${salesZip.length}`);
  const dbf = zipMembers(salesZip[0].file).find((m) => /(^|\/)allsales\.dbf$/i.test(m.name));
  if (!dbf) throw new Error(`${salesZip[0].file}: no allsales.dbf`);
  // prior roll years: one October parcel archive each (<YYYY>_10_parcels.zip holding one .dbf)
  const rolls = [];
  for (const n of Object.keys(sources).filter((x) => rollYear(x) != null).sort()) {
    const cap = await openCapture(sources[n], n);
    const y = rollYear(n);
    const zips = [...cap.files.values()].filter((f) => new RegExp(`^${y}_10_parcels\\.zip$`, 'i').test(f.name));
    if (zips.length !== 1) throw new Error(`${cap.dir}: expected one ${y}_10_parcels.zip, found ${zips.length}`);
    // the parcel table (<YYYY>_10_parcel[s][_4_public].dbf; 2022: `2022_10 parcels_4_GOV.dbf`, with a space); some archives
    // also hold <YYYY>_10_historic.dbf (old lot lines)
    const members = zipMembers(zips[0].file).filter((m) => new RegExp(`(^|/)${y}_10[ _]parcel[^/]*\\.dbf$`, 'i').test(m.name));
    if (members.length !== 1) throw new Error(`${zips[0].file}: expected one ${y}_10_parcel*.dbf, found ${members.length}`);
    const req = cap.receipt.request;
    if (!req || req.method !== 'POST' || !req.url || !/__EVENTTARGET=/.test(String(req.body || ''))) throw new Error(`${cap.dir}/receipt.json: request is not the downloads page postback`);
    caps[n] = cap;
    rolls.push({ n, year: y, zip: zips[0], dbf: members[0], request: lexiconRequest(req) });
  }
  let lookup = null;
  if (sources[REGISTERED]) {
    lookup = openRegisteredSeeds(sources[REGISTERED], { county: COUNTY, ...(opts.expectGroupCid ? { groupCid: opts.expectGroupCid } : {}) });
    if (lookup.receipt.with_geometry == null) throw new Error('the registered Seeds lookup was built without --geometry (Hillsborough carries the published boundaries)');
    if (!lookup.receipt.with_requests) throw new Error('the registered Seeds lookup was built without --requests (the boundaries cite their published request)');
  }
  const allow = opts.parcels ? new Set(readFileSync(opts.parcels, 'utf8').split(/\r?\n/).map((l) => l.trim().split(/[\s,]/)[0]).filter(Boolean)) : null;
  const keep = (pid) => (!allow || allow.has(pid)) && (!opts.shard || fnv(pid) % opts.shard[1] === opts.shard[0]);

  const stats = {
    layer0_rows: 0, layer0_parcels: 0, layer0_rows_without_strap: 0, layer0_strap_with_several_rows: 0,
    owners_rows: 0, owners_rows_without_parcel: 0, exemptions_rows: 0, exemptions_rows_without_parcel: 0,
    sales_records: 0, sales_records_without_parcel: 0, registered_entries: 0, registered_not_in_layer0: 0, registered_not_in_layer0_examples: [],
    parcels_written: 0, bytes_written: 0, seed_registered: 0, seed_new: 0, seed_new_examples: [], with_geometry: 0, captures_written: 0,
  };
  const provenance = {};
  for (const n of [PARCELS, OWNERS, EXEMPTIONS, SALES, ...rolls.map((r) => r.n)]) {
    const r = caps[n].receipt;
    provenance[n] = { prepare_prefix: caps[n].prefix, capture_id: r.captureId, captured_at: r.capturedAt, tool: r.tool ?? null, request_url: r.request?.url ?? null };
  }
  if (history) provenance[ROLL_HISTORY] = { prepare_prefix: history.cap.prefix, capture_id: history.cap.receipt.captureId, years: Object.keys(history.sources).sort() };
  if (lookup) provenance[REGISTERED] = { atlas: lookup.receipt.source, built_at: lookup.receipt.built_at, properties: lookup.receipt.properties };

  // Pass 1, layer 0: the parcel list, FOLIO -> STRAP, homes per street address (shared address rules: two or more
  // homes at one street address need a unit).
  const folioToStrap = new Map(); const strapRows = new Map(); const homes = new Map(); const homeOf = new Map();
  for (const p of pages[PARCELS]) {
    for (const f of pageFeatures(p)) {
      const a = f.attributes || {};
      stats.layer0_rows++;
      const pid = a.STRAP ? String(a.STRAP).trim() : '';
      if (!pid) { stats.layer0_rows_without_strap++; continue; }
      strapRows.set(pid, (strapRows.get(pid) || 0) + 1);
      if (a.FOLIO) folioToStrap.set(String(a.FOLIO).trim(), pid);
      const hk = homeKey(a);
      if (hk) { homes.set(hk, (homes.get(hk) || 0) + 1); if (keep(pid)) homeOf.set(pid, hk); }
    }
  }
  stats.layer0_parcels = strapRows.size;
  stats.layer0_strap_with_several_rows = [...strapRows.values()].filter((n) => n > 1).length;
  stats.street_addresses_with_several_homes = [...homes.values()].filter((n) => n > 1).length;

  // Pass 2: every record of a kept parcel into its bucket; the owner-name style over every owner name of the county.
  const tmp = opts.tmp || path.join(opts.out, '.buckets');
  rmSync(tmp, { recursive: true, force: true });
  const buckets = new Buckets(tmp, opts.buckets);
  const ev = { comma: 0, plain: 0, given_first: 0, given_second: 0 };
  for (const n of ARCGIS) {
    for (const [pi, p] of pages[n].entries()) {
      for (const f of pageFeatures(p)) {
        const a = f.attributes || {};
        let pid;
        if (n === PARCELS) pid = a.STRAP ? String(a.STRAP).trim() : '';
        else if (n === OWNERS) { stats.owners_rows++; styleEvidence(a.OWNER_NAME, ev); pid = folioToStrap.get(String(a.FOLIO ?? '').trim()); if (!pid) { stats.owners_rows_without_parcel++; continue; } }
        else { stats.exemptions_rows++; pid = a.STRAP ? String(a.STRAP).trim() : ''; if (!strapRows.has(pid)) { stats.exemptions_rows_without_parcel++; continue; } }
        if (pid && keep(pid)) await buckets.put(pid, { s: n, p: pi, a });
      }
    }
  }
  for await (const r of dbfRecords(salesZip[0].file, dbf)) {
    stats.sales_records++;
    const pid = folioToStrap.get(r.FOLIO);
    if (!pid) { stats.sales_records_without_parcel++; continue; }
    if (keep(pid)) await buckets.put(pid, { s: SALES, a: r });
  }
  for (const roll of rolls) {
    stats[`${roll.n}_records`] = 0;
    stats[`${roll.n}_records_without_parcel`] = 0;
    for await (const r of dbfRecords(roll.zip.file, roll.dbf)) {
      if (!stats[`${roll.n}_records`]) {
        // refuse an archive whose columns are neither known layout, rather than write captures the handler cannot read
        const L = rollLayout(r);
        if (!L || !Object.prototype.hasOwnProperty.call(r, 'STRAP')) throw new Error(`${roll.zip.file}/${roll.dbf.name}: unknown column layout (${Object.keys(r).join(', ')})`);
        stats[`${roll.n}_layout`] = L.name;
      }
      stats[`${roll.n}_records`]++;
      const pid = r.STRAP;
      if (!pid || !strapRows.has(pid)) { stats[`${roll.n}_records_without_parcel`]++; continue; }
      if (keep(pid)) await buckets.put(pid, { s: roll.n, a: r });
    }
  }
  if (lookup) {
    for await (const e of registeredSeeds(lookup.file, lookup.receipt.properties)) {
      stats.registered_entries++;
      const pid = e.parcel_identifier;
      if (!strapRows.has(pid)) { stats.registered_not_in_layer0++; if (stats.registered_not_in_layer0_examples.length < 50) stats.registered_not_in_layer0_examples.push(pid); continue; }
      if (keep(pid)) await buckets.put(pid, { s: REGISTERED, e });
    }
  }
  await buckets.close();
  const ownerStyle = nameStyle(ev);
  const settings = { tax_year: opts.taxYear, owner_name_style: ownerStyle, owner_name_style_evidence: ev };

  // Pass 3: one zip per parcel of layer 0, bucket by bucket.
  mkdirSync(opts.out, { recursive: true });
  const pageMeta = (n, p) => ({ file: p.name, sha256: p.sha256, prepare_key: `${caps[n].prefix}${p.name}`, oid_start: p.oid_start, oid_end_exclusive: p.oid_end_exclusive, fetched_at: p.fetched_at });
  outer: for (let b = 0; b < opts.buckets; b++) {
    const by = new Map();
    for await (const r of buckets.read(b)) { if (!by.has(r.pid)) by.set(r.pid, []); by.get(r.pid).push(r); }
    for (const pid of [...by.keys()].sort()) {
      const recs = by.get(pid);
      const own = recs.filter((r) => r.s === PARCELS);
      if (!own.length) continue; // no layer 0 row (cannot happen: other sources are joined through layer 0)
      const entry = recs.find((r) => r.s === REGISTERED)?.e ?? null;
      const first = own[0];
      const seedReq = pages[PARCELS][first.p].request;
      const seed = chooseSeed(entry, seedFiles(first.a));
      if (seed.registered) stats.seed_registered++;
      else { stats.seed_new++; if (stats.seed_new_examples.length < 50) stats.seed_new_examples.push(pid); }
      // one capture per archived page (ArcGIS sources) or file (allsales.dbf) holding the parcel's rows
      const groups = new Map();
      for (const r of recs) {
        if (r.s === REGISTERED) continue;
        const name = r.s === SALES || rollYear(r.s) != null ? r.s : `${r.s}-${pageNo(pages[r.s][r.p])}`;
        if (!groups.has(name)) groups.set(name, { s: r.s, p: r.p, rows: [] });
        groups.get(name).rows.push(r.a);
      }
      const names = [...groups.keys()].sort((x, y) => {
        const o = (n) => { const i = [PARCELS, OWNERS, EXEMPTIONS, SALES].indexOf(groups.get(n).s); return i >= 0 ? i : 4; };
        return o(x) - o(y) || (x < y ? -1 : x > y ? 1 : 0);
      });
      const files = []; const captures = [];
      for (const name of names) {
        const g = groups.get(name);
        const roll = rolls.find((x) => x.n === g.s);
        const body = roll
          ? { parcel_identifier: pid, source: g.s, request: roll.request, page: { file: roll.zip.name, member: roll.dbf.name, sha256: roll.zip.sha256, prepare_key: `${caps[g.s].prefix}${roll.zip.name}` }, rows: g.rows }
          : g.s === SALES
          ? { parcel_identifier: pid, source: SALES, request: SALES_REQUEST, page: { file: salesZip[0].name, member: dbf.name, sha256: salesZip[0].sha256, prepare_key: `${caps[SALES].prefix}${salesZip[0].name}` }, rows: g.rows }
          : { parcel_identifier: pid, source: g.s, request: pages[g.s][g.p].request, page: pageMeta(g.s, pages[g.s][g.p]), rows: g.rows };
        captures.push({ name, path: `captures/${name}.json`, type: 'json' });
        files.push([`captures/${name}.json`, JSON.stringify(body)]);
      }
      const geometry = seed.registered && seed.registered.geometry && seed.registered.geometry.length ? seed.registered.geometry : null;
      if (geometry) stats.with_geometry++;
      const meta = {
        captures, settings, provenance,
        property: { key: pid, seed_from: seed.registered ? 'registered' : 'layer0', homes_at_street_address: homeOf.has(pid) ? homes.get(homeOf.get(pid)) : 1, layer0_rows: own.length },
        registered: seed.registered ? { property_cid: seed.registered.property_cid, ...(geometry ? { geometry, requests: { geometry: (seed.registered.requests && seed.registered.requests.geometry) || [] } } : {}) } : null,
      };
      const zip = zipFiles([
        ['parcel.json', JSON.stringify(seed.parcel)],
        ['address.json', JSON.stringify(seed.address)],
        ['source_http_request.json', JSON.stringify(seedReq)],
        ['captures.json', JSON.stringify(meta)],
        ...files,
      ]);
      writeFileSync(path.join(opts.out, `${pid}.zip`), zip);
      stats.parcels_written++; stats.bytes_written += zip.length; stats.captures_written += captures.length;
      if (opts.limit && stats.parcels_written >= opts.limit) break outer;
    }
  }
  rmSync(tmp, { recursive: true, force: true });
  if (allow) {
    const written = new Set(readdirSync(opts.out).filter((n) => n.endsWith('.zip')).map((n) => n.slice(0, -4)));
    stats.parcels_requested_not_written = [...allow].filter((p) => !written.has(p)).sort().slice(0, 1000);
  }
  stats.owner_name_style = ownerStyle;
  stats.seconds = Math.round((Date.now() - started) / 100) / 10;
  return { county: COUNTY, provenance, stats };
}

if (process.argv[1] === import.meta.filename) {
  const opts = parseArgs(process.argv.slice(2));
  const summary = await split(opts);
  writeFileSync(path.join(opts.out, 'split-summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
  console.log(JSON.stringify(summary.stats));
}
