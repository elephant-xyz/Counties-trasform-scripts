#!/usr/bin/env node
// Wake County, NC (wake-nc): raw Wake County captures -> one `elephant-cli package` input zip per property.
//
//   node wake/bulk/split.mjs --source gis-parcels=<dir> --source cama=<dir> --out <dir>
//                            --source registered-seeds=<dir> [--parcels <file>] [--shard i/n] [--limit N] [--buckets N]
//                            [--tmp <dir>] [--expect-group-cid <cid>] [--max-not-in-raw N] [--new-seeds]
//
// --source  a local copy of Oracle prepare capture folders (each with its receipt.json), or a folder holding them:
//             gis-parcels  s3://elephant-oracle-prepare/prepare/nc/wake/gis-parcels/bulk/
//                          ed28bc85...  open-data hub Property.csv (parcels.csv): every layer attribute, no geometry
//                          0d7b5a55...  MapServer layer 0 pages (OBJECTID, PIN_NUM, REID), requests.ndjson,
//                                       published-polygon-reids.txt (REIDs of the parcels published from the layer)
//                          6a2ed8b0...  GeoJSON rows (with geometry) of the 104 parcels added to the layer in Nov 2026
//             cama         s3://elephant-oracle-prepare/prepare/nc/wake/cama/bulk/
//                          7c651bd8...  RealEstData11252026.zip (daily real estate extract, fixed width, one line per
//                                       building card), Qualified_Sales_Past_24Months.xlsx
//                          8c489828...  Real_Estate_Full853_11242026.zip (tax bill file, fixed width), roll_Dec2023.csv.gz
//                                       and roll_Nov2019.csv.gz (the Dec 2023 / Nov 2019 roll workbooks as CSV)
//           Every file read is checked against its capture's receipt.json sha256 (and every layer page against the
//           sha256 its requests.ndjson line recorded). Other capture folders under <dir> are ignored.
//             registered-seeds  s3://elephant-oracle-prepare/prepare/nc/wake/registered-seeds/<county group cid>/
//                          the Seed every property of the published Atlas County group was registered with
//                          (_shared/registered-seeds). A published property's zip gets that Seed (verbatim but for
//                          request_identifier and source_http_request, which lexicon #225 removed, so its property CID
//                          is a new one); only a property the group does not have gets a built Seed.
//                          Required: without it the split refuses to run (--new-seeds builds every Seed; tests only,
//                          with --limit or --parcels). The receipt must be Wake's (county wake-nc), the line count the
//                          receipt's, every parcel_identifier a 10-digit PIN (request_identifier a PIN or 7-digit REID), and at least 95% of the
//                          published properties must have raw records (the whole read, whatever the selection).
//                          It must be built with --geometry (with_geometry > 0). --expect-group-cid: the Atlas County
//                          group CID it must have been built from (required unless --limit or --parcels selects at most
//                          1,000). --max-not-in-raw N (default 100): at most N published properties without raw records,
//                          counting a published layer PIN with no records (it gets no zip); decided county-wide before any zip.
// --out          folder for <id>.zip (id = PIN for a GIS parcel, REID for an account without a polygon)
// --parcels      optional newline-delimited id allowlist; --shard i/n keeps every n-th id (sorted) from the i-th;
//                --limit N keeps the first N ids after those
//
// Each zip: parcel.json, address.json (the Seed, without request fields since lexicon #225), source_http_request.json
// (the Seed's request), captures.json ({captures, provenance, property}) and
//   captures/gis-parcels.json  { parcel_identifier, hub: [CSV row], layer: [{page, request, attributes}], features: [{source_url, feature}] }
//   captures/cama.json         { parcel_identifier, cards: [extract line], bills: [bill line], roll_2023: [row], roll_2019: [row], qualified_sales: [row] }
//   captures/registered-seeds.json  { parcel_identifier, geometry: [published geometry object] } (published boundary, if any)
// with every record exactly as in the archived file. Memory stays bounded: each source is streamed once into hash
// buckets on disk and the zips are written bucket by bucket. No dependencies beyond Node 22.
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, mkdtempSync, openSync, readSync, closeSync, fstatSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createGunzip, createInflateRaw, gunzipSync, inflateRawSync } from 'node:zlib';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { Readable } from 'node:stream';
import os from 'node:os';
import path from 'node:path';
import { seedFiles, gisSite, cardSite, cardField, cardPin, billField, layerPageRequest, requestOf, PAGE_SIZE, TEST_REID, CAMA, GIS, REG, AP, classifyGis, classifyCards, needsUnitOf } from './handler.js';
import { zipFiles } from './zip.mjs';
import { openRegisteredSeeds, registeredSeeds, chooseSeed } from './registered-seeds.mjs';


const str = (v) => (v == null ? null : String(v).replace(/\s+/g, ' ').trim() || null);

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

/** Finds the capture holding `name`, checks the file against the receipt; returns { file, capture, sha256 }. */
async function locate(dirs, name, required = true) {
  for (const d of dirs) {
    const receipt = JSON.parse(readFileSync(path.join(d, 'receipt.json'), 'utf8'));
    const entry = (receipt.files || []).find((f) => f.name === name);
    if (!entry || !existsSync(path.join(d, name))) continue;
    const sha = await sha256File(path.join(d, name));
    if (sha !== entry.sha256) throw new Error(`${path.join(d, name)}: sha256 ${sha} is not the receipt's ${entry.sha256}`);
    return { file: path.join(d, name), dir: d, receipt, sha256: sha, prepare_key: `prepare/${receipt.state}/${receipt.county}/${receipt.source}/${receipt.kind}/${receipt.captureId}/${name}`, captured_at: receipt.capturedAt };
  }
  if (required) throw new Error(`no capture under ${dirs.join(', ')} holds ${name} with a receipt`);
  return null;
}

/** The download request recorded in a "<file>.receipt.json" beside an archived file. */
async function downloadUrl(dirs, name) {
  const r = await locate(dirs, `${name}.receipt.json`, false);
  return r ? JSON.parse(readFileSync(r.file, 'utf8')).request?.url ?? null : null;
}

// ---------- zip members (single-disk zips, no zip64) ----------
function zipEntries(file) {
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
  const raw = createReadStream(file, { start: entry.start, end: entry.start + entry.csize - 1 });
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
/** Lines of the one text member of a zip (latin1). */
function zipLines(file) {
  const entries = zipEntries(file).filter((e) => !e.name.endsWith('/'));
  if (entries.length !== 1) throw new Error(`${file}: expected one member, found ${entries.length}`);
  return { member: entries[0].name, lines: createInterface({ input: memberStream(file, entries[0]).setEncoding('latin1'), crlfDelay: Infinity }) };
}

// ---------- CSV ----------
export function parseCsvLine(line) {
  const out = []; let cur = ''; let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c;
    } else if (c === '"') q = true;
    else if (c === ',') { out.push(cur); cur = ''; } else cur += c;
  }
  out.push(cur);
  return out;
}
/** Rows of a CSV (optionally gzipped) as objects keyed by the header; quoted line breaks are kept. */
async function* csvRows(file) {
  let input = createReadStream(file);
  if (file.endsWith('.gz')) input = input.pipe(createGunzip());
  let head = null; let pending = null;
  for await (let line of createInterface({ input, crlfDelay: Infinity })) {
    if (pending != null) { line = `${pending}\n${line}`; pending = null; }
    if (((line.match(/"/g) || []).length) % 2) { pending = line; continue; }
    if (head == null) { head = parseCsvLine(line.replace(/^﻿/, '')); continue; }
    if (!line) continue;
    const v = parseCsvLine(line);
    yield Object.fromEntries(head.map((h, i) => [h, v[i] ?? '']));
  }
}

// ---------- xlsx (first sheet, streamed) ----------
const unxml = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d))).replace(/&amp;/g, '&');
const colIndex = (ref) => { let n = 0; for (const ch of ref) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
async function* xlsxRows(file) {
  const entries = zipEntries(file);
  const byName = new Map(entries.map((e) => [e.name, e]));
  const ss = byName.has('xl/sharedStrings.xml') ? memberBuffer(file, byName.get('xl/sharedStrings.xml')).toString('utf8') : '';
  const strings = [];
  for (const m of ss.matchAll(/<si>([\s\S]*?)<\/si>/g)) strings.push(unxml([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join('')));
  const sheet = byName.get('xl/worksheets/sheet1.xml');
  if (!sheet) throw new Error(`${file}: no xl/worksheets/sheet1.xml`);
  let buf = ''; let head = null;
  const rowOf = (xml) => {
    const out = [];
    for (const m of xml.matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const t = (m[2].match(/\bt="(\w+)"/) || [])[1]; const body = m[3] || '';
      let v = '';
      if (t === 'inlineStr') v = unxml([...body.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join(''));
      else { const vv = (body.match(/<v>([\s\S]*?)<\/v>/) || [])[1]; v = vv == null ? '' : t === 's' ? strings[Number(vv)] : unxml(vv); }
      out[colIndex(m[1])] = v;
    }
    return Array.from(out, (x) => x ?? '');
  };
  for await (const chunk of memberStream(file, sheet).setEncoding('utf8')) {
    buf += chunk;
    let s;
    while ((s = buf.indexOf('<row')) >= 0) {
      const e = buf.indexOf('</row>', s);
      const selfClose = buf.slice(s, buf.indexOf('>', s) + 1).endsWith('/>');
      if (selfClose && buf.indexOf('>', s) >= 0) { buf = buf.slice(buf.indexOf('>', s) + 1); continue; }
      if (e < 0) break;
      const r = rowOf(buf.slice(s, e));
      buf = buf.slice(e + 6);
      if (!r.length || r.every((x) => x === '')) continue;
      if (!head) { head = r; continue; }
      yield Object.fromEntries(head.map((h, i) => [h, r[i] ?? '']));
    }
    if (buf.length > 1 << 20 && buf.indexOf('<row') < 0) buf = buf.slice(-16);
  }
}

// ===================================== split =====================================
export function parseArgs(argv) {
  const a = { sources: {}, out: null, parcels: null, limit: null, shard: null, buckets: 256, tmp: null, newSeeds: false };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i], v = argv[i + 1];
    if (k === '--source') { const j = v.indexOf('='); a.sources[v.slice(0, j)] = v.slice(j + 1); i++; }
    else if (k === '--out') { a.out = v; i++; }
    else if (k === '--parcels') { a.parcels = v; i++; }
    else if (k === '--limit') { a.limit = Number(v); i++; }
    else if (k === '--buckets') { a.buckets = Number(v); i++; }
    else if (k === '--shard') { const [x, n] = v.split('/').map(Number); if (!(n > 0 && x >= 0 && x < n)) throw new Error('--shard i/n'); a.shard = [x, n]; i++; }
    else if (k === '--tmp') { a.tmp = v; i++; }
    else if (k === '--expect-group-cid') { a.expectGroupCid = v; i++; }
    else if (k === '--max-not-in-raw') { a.maxNotInRaw = Number(v); i++; }
    else if (k === '--new-seeds') a.newSeeds = true;
    else throw new Error(`unknown option ${k}`);
  }
  if (!a.sources[GIS] || !a.sources[CAMA] || !a.out) throw new Error(`usage: split.mjs --source ${GIS}=<dir> --source ${CAMA}=<dir> --out <dir> --source ${REG}=<dir> [--parcels <file>] [--limit N]`);
  if (!a.sources[REG] && !a.newSeeds) throw new Error(`--source ${REG}=<dir> is required (the published Seeds keep every published property ID); --new-seeds only for tests`);
  if (a.newSeeds && !a.limit && !a.parcels) throw new Error('--new-seeds needs --limit or --parcels (it is for tests; a full run must keep the published property IDs)');
  for (const n of Object.keys(a.sources)) if (![GIS, CAMA, REG, AP].includes(n)) throw new Error(`unknown source ${n} (Wake uses ${GIS}, ${CAMA}, ${REG} and ${AP}; see README for the others)`);
  if (a.limit != null && !(a.limit > 0)) throw new Error('--limit must be a positive number');
  return a;
}

const bucketOf = (k, n) => createHash('md5').update(k).digest().readUInt32BE(0) % n;
const prov = (x, extra = {}) => (x ? { prepare_key: x.prepare_key, sha256: x.sha256, captured_at: x.captured_at, ...extra } : null);

/**
 * The split's key of a published property: its PIN when it was published from the layer (request identifier = PIN),
 * else the key its REID's records go to (the first GIS PIN carrying the REID, or the REID's own account key).
 */
export function registeredKey(e, reidKey) {
  return /^\d{10}$/.test(e.request_identifier) ? e.request_identifier : reidKey.get(e.request_identifier) ?? e.request_identifier;
}

/**
 * The Seed written to a zip: { parcel, address, request }. The registered one when the published group has the
 * property (its fields verbatim but for request_identifier and source_http_request, which lexicon #225 removed, so
 * the property CID is a new one; its request is `request`), else the one built from the raw rows. The split writes
 * `request` as source_http_request.json. The handler reads the Seed's identifiers, request and kind (layer page: GIS
 * row; extract: cards) from desc, so desc is set from the Seed actually written.
 */
const bare = ({ source_http_request, request_identifier, ...fields }) => fields;
export function zipSeed(desc, entry, stats = {}) {
  const built = seedFiles(desc);
  const { parcel: p0, address: a0, registered } = chooseSeed(entry, built);
  const bump = (k) => { stats[k] = (stats[k] || 0) + 1; };
  if (!registered) { bump('seed_new'); return built; }
  bump('seed_registered');
  const parcel = bare(p0); const address = bare(a0); const request = p0.source_http_request;
  if (canon(parcel) !== canon(built.parcel) || canon(address) !== canon(built.address) || canon(request) !== canon(built.request)) bump('seed_registered_differs_from_raw');
  const kind = /MapServer/.test(request?.url ?? '') ? 'gis' : 'account';
  if (kind !== desc.kind) bump('seed_registered_kind_differs');
  Object.assign(desc, { kind, parcel_identifier: parcel.parcel_identifier, request_identifier: p0.request_identifier, request });
  return { parcel, address, request };
}

/** A lookup line's identifiers must be in the form the split keys on: parcel_identifier a 10-digit PIN,
 * request_identifier a PIN (published from the layer) or a 7-digit REID (published from the extract). */
export function checkRegistered(e) {
  if (typeof e.parcel_identifier !== 'string' || !/^\d{10}$/.test(e.parcel_identifier)) throw new Error(`registered Seeds lookup: parcel_identifier ${JSON.stringify(e.parcel_identifier)} is not a 10-digit PIN`);
  if (typeof e.request_identifier !== 'string' || !/^(\d{10}|\d{7})$/.test(e.request_identifier)) throw new Error(`registered Seeds lookup: request_identifier ${JSON.stringify(e.request_identifier)} is not a 10-digit PIN or 7-digit REID`);
}

/**
 * A run must name the Atlas group (--expect-group-cid) unless it is small: --limit of at most 1,000 or --parcels listing
 * at most 1,000 IDs. Neither given, --limit over 1,000 or --parcels over 1,000 IDs: required.
 */
export function needsGroupCid(opts) {
  if (!opts.limit && !opts.parcels) return true;
  if (opts.limit && opts.limit > 1000) return true;
  return !!opts.parcels && readFileSync(opts.parcels, 'utf8').split(/\r?\n/).filter((s) => s.trim()).length > 1000;
}

/** The registered Seeds lookup of the Wake group (receipt checked), built with --geometry. */
export function openLookup(dir, groupCid) {
  const reg = openRegisteredSeeds(dir, { county: 'wake-nc', groupCid });
  if (!reg.receipt.with_geometry) throw new Error('the registered Seeds lookup was built without --geometry (Wake carries the published boundaries)');
  return reg;
}

/**
 * First read of the lookup: checks every line (identifiers, line count), that at least `min` (95%) of the published
 * properties have raw records and that at most `maxNotInRaw` (100) have none; returns the published layer PINs and REIDs (for ownKeys).
 */
export async function scanRegistered(reg, keys, reidKey, stats, min = 0.95, maxNotInRaw = 100) {
  const layerPub = new Set(); const reidPub = []; const requestIds = [];
  for await (const e of registeredSeeds(reg.file, reg.receipt.properties)) {
    checkRegistered(e);
    requestIds.push(e.request_identifier);
    stats.lookup_entries++;
    if (keys.has(registeredKey(e, reidKey))) stats.lookup_in_raw++;
    if (/^\d{10}$/.test(e.request_identifier)) layerPub.add(e.request_identifier); else reidPub.push(e.request_identifier);
  }
  checkNotInRaw(stats.lookup_entries, stats.lookup_entries - stats.lookup_in_raw, min, maxNotInRaw);
  return { layerPub, reidPub, requestIds };
}

/**
 * The keys of published properties (by request_identifier) whose key has no hub row, no captured feature and no
 * extract card: pass 3 writes no zip for them ("layer PIN with no records"). Computed over every key, before the
 * selection, so each --shard / --parcels run checks the county-wide count. Returns { keys, entries }: the keys, and
 * the number of published properties on them (two on one key both get no zip).
 */
export function registeredWithoutRecords(requestIds, keys, reidKey, hub, added, accounts) {
  const noRecords = (k) => !hub.has(k) && !added.has(k) && !keys.get(k).reids.some((r) => accounts.has(r));
  const hit = requestIds.map((r) => registeredKey({ request_identifier: r }, reidKey)).filter((k) => keys.has(k) && noRecords(k));
  return { keys: new Set(hit), entries: hit.length };
}

/**
 * Of `entries` published properties, `gone` get no zip: a lookup of another county or a read of another layout matches
 * almost nothing (at least `min`, 95%, must), and more than `maxNotInRaw` (100) gone needs a person.
 */
export function checkNotInRaw(entries, gone, min = 0.95, maxNotInRaw = 100) {
  if (entries - gone < (min ?? 0.95) * entries) throw new Error(`registered Seeds lookup: only ${entries - gone} of ${entries} published properties have raw records (under 95%)`);
  if (gone > (maxNotInRaw ?? 100)) throw new Error(`registered Seeds lookup: ${gone} published properties have no raw records (over --max-not-in-raw ${maxNotInRaw ?? 100})`);
}

/** Gives each published REID whose key is a PIN published from the layer its own key again; returns those REIDs. */
export function ownKeys(reidKey, keys, layerPub, reidPub) {
  const moved = [];
  for (const r of reidPub) {
    const k = reidKey.get(r);
    if (!k || k === r || !layerPub.has(k)) continue;
    reidKey.set(r, r); keys.get(k).reids = keys.get(k).reids.filter((x) => x !== r); keys.set(r, { key: r, reids: [r] });
    moved.push(r);
  }
  return moved;
}

/**
 * parcel.json of the zip for key k (Seedless County, lexicon #240): the record's identity is its zip key, unique per zip:
 * the PIN of a GIS parcel, the REID of an extract account (accounts such as condominium units share their land PIN,
 * which the archive's identity cannot repeat). Counts the zips whose Seed PIN is not their key.
 */
export function zipParcel(k, seedParcel, stats = {}) {
  if (seedParcel.parcel_identifier !== k) stats.identity_key_not_seed_pin = (stats.identity_key_not_seed_pin ?? 0) + 1;
  return { ...seedParcel, parcel_identifier: k };
}

/** A receipt request ({method, url, params}) -> lexicon source_http_request. */
export const lexiconRequest = (r) => ({ method: r.method || 'GET', url: r.url,
  multiValueQueryString: Object.fromEntries(Object.entries(r.params || {}).map(([k, v]) => [k, Array.isArray(v) ? v.map(String) : [String(v)]])) });
const apKey = (pin, num, name) => `${pin}|${String(Number(num))}|${String(name ?? '').toUpperCase().replace(/\s+/g, ' ').trim()}`;
/**
 * Wake's address points (Oracle arcgis-layer capture of maps.wakegov.com EnerGov/portal/MapServer/0: raw/<page>.json.gz
 * and receipts.ndjson). Every page is checked against receipt.json and its response sha256 against receipts.ndjson.
 * Only points with a unit (ST_MISC) are kept, keyed by PIN + house number + street name: Map key -> [{attributes, request}].
 */
export async function loadAddressPoints(dirs, stats = {}) {
  const rec = await locate(dirs, 'receipts.ndjson');
  const lines = readFileSync(rec.file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const out = new Map(); stats.address_points = 0; stats.address_points_with_unit = 0;
  for (const line of lines) {
    const name = `raw/${String(line.page).padStart(5, '0')}.json.gz`;
    const loc = await locate([rec.dir], name);
    const body = gunzipSync(readFileSync(loc.file));
    const sha = createHash('sha256').update(body).digest('hex');
    if (sha !== line.sha256) throw new Error(`${name}: response sha256 ${sha} is not the receipts.ndjson ${line.sha256}`);
    const doc = JSON.parse(body.toString('utf8'));
    if (doc.error) throw new Error(`${name}: ArcGIS error`);
    const request = lexiconRequest(line.request);
    for (const f of doc.features || []) {
      const a = f.attributes; stats.address_points++;
      if (!str(a.ST_MISC) || !str(a.PIN_NUM) || a.ST_NUM == null || !str(a.ST_NAME)) continue;
      stats.address_points_with_unit++;
      const k = apKey(str(a.PIN_NUM), a.ST_NUM, a.ST_NAME);
      (out.get(k) ?? out.set(k, []).get(k)).push({ attributes: a, request });
    }
  }
  return { points: out, prov: prov(rec, { pages: lines.length }) };
}

/**
 * The address points a property's zip carries: only for a property that needs a unit on its address (a condominium
 * unit), the points with a unit at its own PIN, house number and street name (GIS row STNUM / STNAME, else card 1's).
 * attrs: the GIS row (or null); cards: the property's extract cards.
 */
export function addressPointsFor(points, attrs, cards) {
  const c1 = cards[0] ?? null;
  const pc = attrs ? { pin: str(attrs.PIN_NUM), num: str(attrs.STNUM), name: str(attrs.STNAME), cls: classifyGis(attrs) }
    : c1 ? { pin: cardPin(c1)?.pin, num: str(cardField(c1, 'stnum')), name: str(cardField(c1, 'stname')), cls: classifyCards(cards.filter((c) => cardField(c, 'reid') === cardField(c1, 'reid'))).prop } : null;
  if (!(pc && pc.pin && pc.num && /^\d+$/.test(pc.num) && pc.name && needsUnitOf(pc.cls))) return null;
  return points.get(apKey(pc.pin, pc.num, pc.name)) ?? null;
}

export async function split(opts) {
  if (opts.newSeeds && !opts.limit && !opts.parcels) throw new Error('--new-seeds needs --limit or --parcels (it is for tests; a full run must keep the published property IDs)');
  if (opts.sources[REG] && !opts.expectGroupCid && needsGroupCid(opts)) throw new Error('a full run (or --limit / --parcels over 1,000) needs --expect-group-cid <cid> (the Atlas County group the lookup must have been built from)');
  if (opts.maxNotInRaw != null && !(Number.isInteger(opts.maxNotInRaw) && opts.maxNotInRaw >= 0)) throw new Error('--max-not-in-raw must be a whole number');
  const started = Date.now();
  const gdirs = captureDirs(opts.sources[GIS]); const cdirs = captureDirs(opts.sources[CAMA]);
  const F = {
    hub: await locate(gdirs, 'parcels.csv'),
    layerReq: await locate(gdirs, 'requests.ndjson'),
    ppr: await locate(gdirs, 'published-polygon-reids.txt'),
    added: await locate(gdirs, 'rows.ndjson', false),
    extract: await locate(cdirs, 'RealEstData11252026.zip'),
    bills: await locate(cdirs, 'Real_Estate_Full853_11242026.zip'),
    roll_2023: await locate(cdirs, 'roll_Dec2023.csv.gz'),
    roll_2019: await locate(cdirs, 'roll_Nov2019.csv.gz'),
    qualified_sales: await locate(cdirs, 'Qualified_Sales_Past_24Months.xlsx'),
  };
  const URL_OF = {
    extract: await downloadUrl(cdirs, 'RealEstData11252026.zip'),
    bills: await downloadUrl(cdirs, 'Real_Estate_Full853_11242026.zip'),
    roll_2023: await downloadUrl(cdirs, 'Real_Est_Data_Final_Dec2023.xlsx'),
    roll_2019: await downloadUrl(cdirs, 'Real_Est_Data_Final_Nov2019.xlsx'),
    qualified_sales: await downloadUrl(cdirs, 'Qualified_Sales_Past_24Months.xlsx'),
  };
  for (const [k, v] of Object.entries(URL_OF)) if (!v) throw new Error(`no download receipt for the ${k} file`);
  const reg = opts.sources[REG] ? openLookup(opts.sources[REG], opts.expectGroupCid) : null;
  const apStats = {};
  const ap = opts.sources[AP] ? await loadAddressPoints(captureDirs(opts.sources[AP]), apStats) : null;
  const stats = { layer_features: 0, hub_rows: 0, added_features: 0, extract_lines: 0, extract_accounts: 0, extract_test_accounts: 0, properties: 0, properties_gis: 0, properties_account: 0, seed_gis: 0, seed_account: 0, seed_offset_from_hub: 0, seed_offset_from_layer: 0, seed_registered: 0, seed_new: 0, seed_registered_differs_from_raw: 0, seed_registered_kind_differs: 0, registered_seeds: 0, registered_not_in_raw: 0, lookup_entries: 0, lookup_in_raw: 0, registered_reid_own_key: [], registered_geometry_properties: 0, reids_on_several_pins: 0, pins_without_records_not_written: [], pins_duplicating_account_seed_not_written: [], parcels_written: 0, bytes_written: 0 };

  // ---------- pass 1: index ----------
  // layer pages (MapServer layer 0, OBJECTID order, 2,000 per page): PIN -> { oid, reid, page, request }
  const layer = new Map(); const layerPages = [];
  const reqLines = readFileSync(F.layerReq.file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  for (let i = 0; i < reqLines.length; i++) {
    const name = `pages/${String(i).padStart(4, '0')}.json.gz`;
    const loc = await locate([F.layerReq.dir], name);
    const body = gunzipSync(readFileSync(loc.file));
    const sha = createHash('sha256').update(body).digest('hex');
    if (sha !== reqLines[i].sha256) throw new Error(`${name}: response sha256 ${sha} is not the requests.ndjson ${reqLines[i].sha256}`);
    const doc = JSON.parse(body.toString('utf8'));
    if (doc.error) throw new Error(`${name}: ArcGIS error`);
    layerPages.push({ page: i, file: name, request_url: reqLines[i].url, fetched_at: reqLines[i].fetched_at, response_sha256: sha });
    for (const f of doc.features || []) {
      const a = f.attributes; const pin = str(a.PIN_NUM);
      stats.layer_features++;
      if (!pin) continue;
      if (layer.has(pin)) throw new Error(`PIN ${pin} twice in the layer pages`);
      layer.set(pin, [a.OBJECTID, str(a.REID), i]); // [OBJECTID, REID, page]: kept small, the county has 440,000
    }
  }
  const ppr = new Set(readFileSync(F.ppr.file, 'utf8').split(/\s+/).filter(Boolean));
  // hub rows: PIN -> { pos (OBJECTID - 1: the export keeps the layer's OBJECTID order), reid }
  const hub = new Map();
  for await (const r of csvRows(F.hub.file)) {
    stats.hub_rows++;
    const pin = str(r.PIN_NUM); if (!pin) continue;
    if (hub.has(pin)) throw new Error(`PIN ${pin} twice in the hub export`);
    hub.set(pin, [Number(r.OBJECTID) - 1, str(r.REID)]); // [position, REID]
  }
  // layer rank (OBJECTID order) of a PIN the hub export does not have
  const layerRanks = new Map([...layer.keys()].sort((x, y) => layer.get(x)[0] - layer.get(y)[0]).map((p, i) => [p, i]).filter(([p]) => !hub.has(p)));
  const layerRankOf = (p) => layerRanks.get(p);
  const added = new Map();
  if (F.added) for (const l of readFileSync(F.added.file, 'utf8').split('\n')) {
    if (!l) continue;
    const r = JSON.parse(l); const p = r.feature.properties; stats.added_features++;
    added.set(str(p.PIN_NUM), { reid: str(p.REID), properties: p, source_url: r.source_url });
  }
  // GIS PINs and the REID each carries
  const pinReid = new Map();
  for (const [p, v] of layer) pinReid.set(p, v[1]);
  for (const [p, v] of added) if (!pinReid.has(p)) pinReid.set(p, v.reid);
  for (const [p, v] of hub) pinReid.set(p, v[1] ?? pinReid.get(p) ?? null);
  const order = (p) => (layer.has(p) ? layer.get(p)[0] : 1e12 + (hub.get(p)?.[0] ?? 0));
  const reidPins = new Map();
  for (const [p, r] of pinReid) if (r) (reidPins.get(r) ?? reidPins.set(r, []).get(r)).push(p);
  for (const ps of reidPins.values()) { ps.sort((a, b) => order(a) - order(b) || (a < b ? -1 : 1)); if (ps.length > 1) stats.reids_on_several_pins++; }
  // extract: accounts, and card 1 of each account the Seed or the attributes may need
  const needCard1 = (r) => !reidPins.has(r) || !ppr.has(r) || reidPins.get(r).some((p) => !hub.has(p));
  const card1 = new Map(); const accounts = new Set();
  {
    const { lines } = zipLines(F.extract.file);
    for await (const line of lines) {
      if (!line) continue;
      stats.extract_lines++;
      if (line.length !== 711) throw new Error(`extract line ${stats.extract_lines}: ${line.length} characters, the layout ends at 711`);
      const r = str(cardField(line, 'reid'));
      if (!/^\d{7}$/.test(r)) throw new Error(`extract line ${stats.extract_lines}: REID ${r}`);
      if (r >= TEST_REID) { if (!accounts.has(`T${r}`)) { accounts.add(`T${r}`); stats.extract_test_accounts++; } continue; }
      if (!accounts.has(r)) { accounts.add(r); stats.extract_accounts++; }
      if (needCard1(r)) { const c = card1.get(r); if (!c || Number(cardField(line, 'card')) < Number(cardField(c, 'card'))) card1.set(r, line); }
    }
  }
  // ---------- keys and Seeds ----------
  let noRecordKeys = new Set();
  const reidKey = new Map(); // REID -> property id its extract / roll / bill records go to
  const keys = new Map();    // id -> { key, reids, seedDesc }
  for (const [p, r] of pinReid) {
    keys.set(p, { key: p, reids: [] });
  }
  for (const [r, ps] of reidPins) { reidKey.set(r, ps[0]); keys.get(ps[0]).reids.push(r); }
  for (const r of accounts) {
    if (r.startsWith('T') || reidKey.has(r)) continue;
    reidKey.set(r, r); keys.set(r, { key: r, reids: [r] });
  }
  // Every published property keeps its own zip: a REID published as its own (extract) property whose records now go
  // to a GIS PIN that was itself published from the layer gets its own account key again, as when it was published.
  if (reg) {
    const { layerPub, reidPub, requestIds } = await scanRegistered(reg, keys, reidKey, stats, opts.minLookupInRaw, opts.maxNotInRaw);
    stats.registered_reid_own_key = ownKeys(reidKey, keys, layerPub, reidPub);
    // Published properties that will get no zip: gone from the raw read, or a layer PIN with no records. Decided here,
    // county-wide and before any zip is written, whatever --shard / --parcels / --limit select.
    const none = registeredWithoutRecords(requestIds, keys, reidKey, hub, added, accounts);
    noRecordKeys = none.keys;
    stats.registered_layer_pin_no_records = none.entries;
    checkNotInRaw(stats.lookup_entries, stats.lookup_entries - stats.lookup_in_raw + none.entries, opts.minLookupInRaw, opts.maxNotInRaw);
  }
  const accountSeed = (r, fallbackPin) => {
    const c = card1.get(r);
    return { kind: 'account', parcel_identifier: (c && cardPin(c)?.pin) || fallbackPin, request_identifier: r, request: { method: 'GET', url: URL_OF.extract }, site: c ? cardSite(c) : {} };
  };
  const seedOf = (k) => {
    if (!/^\d{10}$/.test(k) || !pinReid.has(k)) { stats.seed_account++; return accountSeed(k, null); }
    const r = pinReid.get(k);
    // The account Seed is the REID's: only on the PIN its records go to. A second PIN of the same REID gets its own
    // GIS Seed, so two zips never share a Seed (one property CID).
    if (r && !ppr.has(r) && card1.has(r) && reidKey.get(r) === k) { stats.seed_account++; return accountSeed(r, k); }
    let offset;
    if (hub.has(k)) { offset = Math.floor(hub.get(k)[0] / PAGE_SIZE) * PAGE_SIZE; stats.seed_offset_from_hub++; }
    else { offset = Math.floor(layerRankOf(k) / PAGE_SIZE) * PAGE_SIZE; stats.seed_offset_from_layer++; }
    stats.seed_gis++;
    return { kind: 'gis', parcel_identifier: k, request_identifier: k, request: layerPageRequest(offset), site: null };
  };

  // A PIN whose REID's records went to another PIN (a retired PIN still in the hub export while the layer carries
  // the REID's new PIN) would get an account Seed identical to that PIN's (same card PIN, same REID) and no records
  // of its own: a duplicate of that property, not a property. Counted and listed, not written. A published property
  // on such a PIN is listed in registered_not_in_raw (reason "retired PIN duplicating an account Seed"), so leaving
  // it out is visible, not silent.
  const dupSeed = new Set();
  for (const [p, r] of pinReid) if (r && !ppr.has(r) && card1.has(r) && reidKey.get(r) !== p) dupSeed.add(p);
  stats.pins_duplicating_account_seed_not_written = [...dupSeed].sort();

  // selection
  let ids = [...keys.keys()].sort();
  const allow = opts.parcels ? new Set(readFileSync(opts.parcels, 'utf8').split(/\r?\n/).map((s) => s.trim()).filter(Boolean)) : null;
  if (allow) ids = ids.filter((k) => allow.has(k));
  if (opts.shard) ids = ids.filter((_, i) => i % opts.shard[1] === opts.shard[0]);
  if (opts.limit) ids = ids.slice(0, opts.limit);
  const selected = new Set(ids);
  const want = (k) => k != null && selected.has(k);
  const regKey = (e) => registeredKey(e, reidKey);
  const notInRaw = []; // published properties the raw read has no key for (whole lookup, whatever the selection)

  mkdirSync(opts.out, { recursive: true });
  const tmp = mkdtempSync(path.join(opts.tmp || os.tmpdir(), 'wake-split-'));
  try {
    const outs = Array.from({ length: opts.buckets }, (_, i) => createWriteStream(path.join(tmp, `b${i}`)));
    const put = async (k, kind, rec) => {
      const s = outs[bucketOf(k, opts.buckets)];
      if (!s.write(`${JSON.stringify([k, kind, rec])}\n`)) await once(s, 'drain');
    };
    // ---------- pass 2: records into buckets ----------
    for (const lp of layerPages) {
      const doc = JSON.parse(gunzipSync(readFileSync(path.join(F.layerReq.dir, lp.file))).toString('utf8'));
      for (const f of doc.features || []) { const p = str(f.attributes.PIN_NUM); if (want(p)) await put(p, 'layer', { page: lp.page, request: requestOf(lp.request_url), attributes: f.attributes }); }
    }
    if (F.added) for (const l of readFileSync(F.added.file, 'utf8').split('\n')) {
      if (!l) continue;
      const r = JSON.parse(l); const p = str(r.feature.properties.PIN_NUM);
      if (want(p)) await put(p, 'feature_full', { source_url: r.source_url, feature: r.feature });
    }
    for await (const r of csvRows(F.hub.file)) { const p = str(r.PIN_NUM); if (want(p)) await put(p, 'hub', r); }
    {
      const { lines } = zipLines(F.extract.file);
      for await (const line of lines) { if (!line) continue; const k = reidKey.get(str(cardField(line, 'reid'))); if (want(k)) await put(k, 'card', line); }
    }
    {
      const { lines } = zipLines(F.bills.file);
      for await (const line of lines) { if (!line) continue; if (line.length !== 853) throw new Error(`bill line of ${line.length} characters`); const k = reidKey.get(str(billField(line, 'reid'))); if (want(k)) await put(k, 'bill', line); }
    }
    for (const key of ['roll_2023', 'roll_2019']) for await (const r of csvRows(F[key].file)) { const k = reidKey.get(str(r.reid)); if (want(k)) await put(k, key, r); }
    for await (const r of xlsxRows(F.qualified_sales.file)) { const k = reidKey.get(str(r.REID)); if (want(k)) await put(k, 'qualified_sales', r); }
    if (reg) for await (const e of registeredSeeds(reg.file, reg.receipt.properties)) {
      stats.registered_seeds++;
      const k = regKey(e);
      if (!keys.has(k)) notInRaw.push({ key: k, parcel_identifier: e.parcel_identifier, request_identifier: e.request_identifier, property_cid: e.property_cid, reason: 'no raw records' });
      else if (want(k)) await put(k, 'registered', e);
    }
    await Promise.all(outs.map((s) => new Promise((res, rej) => s.end((e) => (e ? rej(e) : res())))));

    // ---------- pass 3: zips, bucket by bucket ----------
    const camaProv = {
      files: Object.fromEntries(['extract', 'bills', 'roll_2023', 'roll_2019', 'qualified_sales'].map((k) => [k, prov(F[k], { request_url: URL_OF[k], file: path.basename(F[k].file),
        ...(k.startsWith('roll_') ? { note: 'CSV of the roll workbook (card, values, sales, deed columns), converted at capture; the workbook itself is archived in pieces in the same prefix' } : {}) })])),
    };
    const gisProv = {
      hub: prov(F.hub, { note: 'Wake open-data hub Property.csv download (no request URL archived)' }),
      layer: prov(F.layerReq, { pages: layerPages.length }),
      published_polygon_reids: prov(F.ppr),
      added_features: prov(F.added),
    };
    const regProv = reg ? { ...reg.receipt.source, file: path.basename(reg.file), sha256: reg.receipt.files.find((f) => f.name === path.basename(reg.file)).sha256, properties: reg.receipt.properties } : null;
    for (let i = 0; i < opts.buckets; i++) {
      const per = new Map();
      for (const line of readFileSync(path.join(tmp, `b${i}`), 'utf8').split('\n')) {
        if (!line) continue;
        const [k, kind, rec] = JSON.parse(line);
        let g = per.get(k);
        if (!g) per.set(k, (g = { layer: [], feature_full: [], hub: [], card: [], bill: [], roll_2023: [], roll_2019: [], qualified_sales: [], registered: [] }));
        if (g[kind]) g[kind].push(rec);
      }
      for (const k of [...per.keys()].sort()) {
        const g = per.get(k); const info = keys.get(k);
        // A PIN of the Nov 26 layer pages with no hub row, no captured feature and no extract card of its own has
        // nothing to transform (only OBJECTID, PIN and REID): counted and listed, not written.
        if (!g.hub.length && !g.feature_full.length && !g.card.length) {
          stats.pins_without_records_not_written.push(k);
          if (g.registered.length && !noRecordKeys.has(k)) throw new Error(`${k}: a published property with no records that the county-wide count missed`);
          for (const e of g.registered) notInRaw.push({ key: k, parcel_identifier: e.parcel_identifier, request_identifier: e.request_identifier, property_cid: e.property_cid, reason: 'layer PIN with no records' });
          continue;
        }
        if (dupSeed.has(k)) {
          for (const e of g.registered) notInRaw.push({ key: k, parcel_identifier: e.parcel_identifier, request_identifier: e.request_identifier, property_cid: e.property_cid, reason: 'retired PIN duplicating an account Seed' });
          continue;
        }
        // One zip per key: two published properties on one key cannot both be written (none left in the Dec 2026
        // group after registered_reid_own_key); if it happens the run stops rather than drop a published property.
        if (g.registered.length > 1) throw new Error(`${k}: ${g.registered.length} published properties (${g.registered.map((e) => e.request_identifier).join(', ')}) on one key`);
        const desc = seedOf(k);
        if (desc.kind === 'gis') {
          const attrs = g.hub[0] ?? g.feature_full[0]?.feature.properties ?? null;
          const c1 = info.reids.length ? g.card.find((c) => str(cardField(c, 'reid')) === info.reids[0]) : null;
          desc.site = attrs ? gisSite(attrs) : c1 ? cardSite(c1) : {};
        }
        const seedOut = zipSeed(desc, g.registered[0], stats);
        // Seedless County (lexicon #240): the county archive identifies a record by parcel_identifier, and Wake numbers
        // accounts (REID) apart from land parcels (PIN): condominium units, leaseholds and air rights share their land
        // PIN. The record's identity is its zip key: the PIN for a GIS parcel, the REID for an extract account. The land
        // PIN of an account stays in its extract card (captures/cama.json); #240 has no other field for it.
        const parcel = zipParcel(k, seedOut.parcel, stats);
        const { address, request } = seedOut;
        desc.parcel_identifier = k;
        const property = { key: k, reids: info.reids, seed: { ...desc, site: Object.fromEntries(Object.entries(address).filter(([x]) => !['source_http_request', 'request_identifier'].includes(x))) } };
        const gisCap = { parcel_identifier: k, hub: g.hub, layer: g.layer, features: g.feature_full };
        g.card.sort((a, b) => (cardField(a, 'reid') + cardField(a, 'card')).localeCompare(cardField(b, 'reid') + cardField(b, 'card')));
        const camaCap = { parcel_identifier: k, cards: g.card, bills: g.bill, roll_2023: g.roll_2023, roll_2019: g.roll_2019, qualified_sales: g.qualified_sales };
        // The published boundary of a registered property, carried over verbatim (the handler writes it in place of
        // a captured feature).
        const geometry = g.registered[0]?.geometry;
        if (geometry?.length) stats.registered_geometry_properties++;
        // A property that needs a unit on its address (a condominium unit): the address points with a unit at its own
        // PIN, house number and street name (the handler takes the unit only when there is exactly one).
        const points = ap ? addressPointsFor(ap.points, g.hub[0] ?? g.feature_full[0]?.feature.properties ?? null, g.card) : null;
        if (points) stats.properties_with_address_points = (stats.properties_with_address_points ?? 0) + 1;
        const captures = [{ name: GIS, path: `captures/${GIS}.json` }, { name: CAMA, path: `captures/${CAMA}.json` }, ...(geometry?.length ? [{ name: REG, path: `captures/${REG}.json` }] : []),
          ...(points ? [{ name: AP, path: `captures/${AP}.json` }] : [])];
        const meta = { captures, provenance: { [GIS]: gisProv, [CAMA]: camaProv, ...(reg ? { [REG]: regProv } : {}), ...(points ? { [AP]: ap.prov } : {}) }, property };
        const zip = zipFiles([
          ['parcel.json', JSON.stringify(parcel)],
          ['address.json', JSON.stringify(address)],
          ['source_http_request.json', JSON.stringify(request)],
          ['captures.json', JSON.stringify(meta)],
          [`captures/${GIS}.json`, JSON.stringify(gisCap)],
          [`captures/${CAMA}.json`, JSON.stringify(camaCap)],
          ...(geometry?.length ? [[`captures/${REG}.json`, JSON.stringify({ parcel_identifier: k, geometry })]] : []),
          ...(points ? [[`captures/${AP}.json`, JSON.stringify({ parcel_identifier: k, points })]] : []),
        ]);
        writeFileSync(path.join(opts.out, `${k}.zip`), zip);
        stats.parcels_written++; stats.bytes_written += zip.length;
        if (desc.kind === 'gis') stats.properties_gis++; else stats.properties_account++;
      }
    }
    stats.properties = keys.size;
    stats.registered_not_in_raw = notInRaw.length;
    if (allow) stats.parcels_requested_not_written = [...allow].filter((p) => !selected.has(p)).sort();
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  Object.assign(stats, apStats);
  stats.seconds = Math.round((Date.now() - started) / 100) / 10;
  return { county: 'wake-nc', stats, registered_not_in_raw: notInRaw };
}

/** Key-order-independent JSON (the Seed's CID does not depend on key order). */
export function canon(v) {
  if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`;
  return JSON.stringify(v);
}

if (process.argv[1] === import.meta.filename) {
  const opts = parseArgs(process.argv.slice(2));
  const summary = await split(opts);
  writeFileSync(path.join(opts.out, 'split-summary.json'), `${JSON.stringify({ county: summary.county, stats: summary.stats }, null, 2)}\n`);
  writeFileSync(path.join(opts.out, 'registered-not-in-raw.ndjson'), summary.registered_not_in_raw.map((x) => `${JSON.stringify(x)}\n`).join(''));
  console.log(JSON.stringify(summary.stats));
}
