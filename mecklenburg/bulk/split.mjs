#!/usr/bin/env node
// Mecklenburg County, NC (mecklenburg-nc): raw county GIS / Assessor layers -> one `elephant-cli package` input zip
// per parcel.
//
//   node mecklenburg/bulk/split.mjs --source gis-parcels=<dir> --source cama=<dir> --source gis-sales=<dir> \
//     --source gis-master-address=<dir> [--source taxbill=<dir>] --source registered-seeds=<dir> --out <dir> \
//     [--parcels <file>] [--limit N] [--buckets N] [--tmp <dir>] [--expect-group-cid <cid>] [--max-not-in-raw N] [--new-seeds]
//
// --source  a local copy of one Oracle prepare capture folder (receipt.json, manifest.ndjson, pages/*.json.gz), or a
//           folder holding exactly one such capture folder:
//             gis-parcels         prepare/nc/mecklenburg/gis-parcels/bulk/31f096222897d871edefea3abae07029bc217b092b2280f9147321a42c48cd83/
//             cama                prepare/nc/mecklenburg/cama/bulk/06dbdc53127f7d1e3e13fba4b67a31342acbe7957b0e1fbd2330e35646cb18f6/
//             gis-sales           prepare/nc/mecklenburg/gis-sales/bulk/f669cf031c5b8c2f86e0a690a02860c0a9fb0153a04ca3ed53a6fb04a962ea78/
//             gis-master-address  prepare/nc/mecklenburg/gis-master-address/bulk/5212448d5c8f6e2ff550457283643240b0d3835c49cb6bb7ee132f12f3408a99/
//           taxbill (optional) is the folder prepare/nc/mecklenburg/taxbill/ (properties/<parcel>/<captureId>/).
//           registered-seeds is the lookup of the published Atlas County group's Seeds
//             (prepare/nc/mecklenburg/registered-seeds/<county group cid>/: receipt.json + registered-seeds.ndjson.gz,
//             built with --geometry by _shared/registered-seeds/build.py).
//           Every file is checked against its receipt's sha256 before it is read; gis-parcels, cama and
//           registered-seeds are required (--new-seeds runs without the lookup, for tests only: every Seed is new;
//           it needs --limit or --parcels). The lookup's receipt must be Mecklenburg's (county mecklenburg-nc), its
//           line count the receipt's, every parcel_identifier in the split's own form, and at least 95% of its
//           parcels in gis-parcels or cama (the whole roll, whatever the selection).
// --expect-group-cid  the Atlas County group CID the lookup must have been built from (receipt.source.cid); required
//           unless --limit or --parcels selects at most 1,000. The lookup must be built
//           with --geometry (with_geometry > 0).
// --max-not-in-raw N  at most N published parcels missing from gis-parcels and cama (default 100; 0 on 26 Nov 2026)
// --out     folder for <parcel>.zip
// --parcels optional newline-delimited parcel ID allowlist; --limit N keeps the first N parcels (gis-parcels page
//           order, then parcels only in cama) after it
//
// Each zip: parcel.json and address.json (the Seed: the registered Seed for a parcel in the published group, without
// request_identifier and source_http_request since lexicon #225, else built by handler.js seedFiles from the parcel's
// own rows), source_http_request.json (the Seed's request), captures.json (each capture's name, path and
// provenance; registered-seeds: the lookup's receipt source) and captures/<source>.json:
//   { parcel_identifier, source: { request, captured_at, archived_at, prepare_key, capture_id, pages: { <page>:
//     { request, time, sha256 } } }, records: [{ page, attributes }] }
// holding every row of that parcel exactly as in the archived query page (attributes untouched), with the page it
// came from; taxbill: records [{ file, request, html }]. Joins: gis-parcels/cama/gis-sales `parcelid`,
// gis-master-address `num_parent_parcel`, registered-seeds `parcel_identifier`. captures/registered-seeds.json (a
// registered parcel only): { parcel_identifier, source, property_cid, geometry: [the published geometry objects] }.
//
// Memory stays bounded: each page is read once and every row is appended to one of --buckets hash buckets on disk;
// then the zips are written bucket by bucket (one bucket in memory). No dependencies beyond Node 22.
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, mkdtempSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { once } from 'node:events';
import os from 'node:os';
import path from 'node:path';
import { seedFiles, str } from './handler.js';
import { zipFiles } from './zip.mjs';
import { openRegisteredSeeds, registeredSeeds, chooseSeed } from './registered-seeds.mjs';

export const LAYERS = { 'gis-parcels': 'parcelid', cama: 'parcelid', 'gis-sales': 'parcelid', 'gis-master-address': 'num_parent_parcel' };
const REQUIRED = ['gis-parcels', 'cama'];
const ORDER = ['gis-parcels', 'cama', 'gis-sales', 'gis-master-address', 'taxbill', 'registered-seeds'];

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

/** An ArcGIS query URL -> the request object the published group uses: GET, URL without query, query as lists. */
export function arcgisRequest(url, method = 'GET') {
  const u = new URL(url);
  const q = {};
  for (const [k, v] of u.searchParams) (q[k] ||= []).push(v);
  const sorted = Object.fromEntries(Object.keys(q).sort().map((k) => [k, q[k]]));
  return { method, url: `${u.origin}${u.pathname}`, ...(Object.keys(sorted).length ? { multiValueQueryString: sorted } : {}) };
}

async function verify(dir, receipt) {
  const files = {};
  for (const f of receipt.files) {
    const p = path.join(dir, f.name);
    if (!existsSync(p)) throw new Error(`${p}: listed in receipt.json but missing`);
    const sha = await sha256File(p);
    if (sha !== f.sha256) throw new Error(`${p}: sha256 ${sha} is not the receipt's ${f.sha256}`);
    files[f.name] = f.sha256;
  }
  return files;
}

/** Verifies an ArcGIS page capture against its receipt; returns { dir, provenance, pages: [{ page, file, request, time, sha256 }] }. */
export async function openLayer(name, dir0) {
  const dir = captureDir(dir0);
  const receipt = JSON.parse(readFileSync(path.join(dir, 'receipt.json'), 'utf8'));
  if (receipt.source !== name) throw new Error(`${dir}: receipt is for source ${receipt.source}, not ${name}`);
  const files = await verify(dir, receipt);
  if (!files['manifest.ndjson']) throw new Error(`${dir}: the receipt lists no manifest.ndjson`);
  const pages = readFileSync(path.join(dir, 'manifest.ndjson'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).map((m) => {
    const file = `pages/${m.page}.json.gz`;
    if (!files[file]) throw new Error(`${dir}: manifest page ${m.page} is not in the receipt`);
    if (m.status !== undefined && m.status !== 200) throw new Error(`${dir}: page ${m.page} has HTTP status ${m.status}`);
    return { page: m.page, file: path.join(dir, file), request: arcgisRequest(m.url, m.method || 'GET'), time: m.time ?? null, sha256: files[file] };
  });
  const provenance = {
    request: receipt.request ? { method: receipt.request.method, url: receipt.request.url } : null,
    captured_at: receipt.capturedAt, archived_at: receipt.archivedAt,
    prepare_key: `prepare/${receipt.state}/${receipt.county}/${receipt.source}/${receipt.kind}/${receipt.captureId}/`,
    capture_id: receipt.captureId, tool: receipt.tool ?? null,
  };
  return { dir, provenance, pages };
}

/** Tax bill pilot pages: taxbill/properties/<parcel>/<captureId>/ (receipt.json + html files), each verified. */
export async function openTaxbill(dir) {
  const root = existsSync(path.join(dir, 'properties')) ? path.join(dir, 'properties') : dir;
  const byParcel = new Map();
  for (const pid of readdirSync(root).sort()) {
    for (const cap of readdirSync(path.join(root, pid)).sort()) {
      const cdir = path.join(root, pid, cap);
      if (!existsSync(path.join(cdir, 'receipt.json'))) continue;
      const receipt = JSON.parse(readFileSync(path.join(cdir, 'receipt.json'), 'utf8'));
      if (receipt.source !== 'taxbill' || receipt.parcelId !== pid) throw new Error(`${cdir}: receipt is not a taxbill capture of ${pid}`);
      await verify(cdir, receipt);
      const list = byParcel.get(pid) || [];
      list.push({ dir: cdir, receipt });
      byParcel.set(pid, list);
    }
  }
  return byParcel;
}

function parseArgs(argv) {
  const a = { sources: {}, out: null, parcels: null, limit: null, buckets: 256, tmp: null, newSeeds: false };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i], v = argv[i + 1];
    if (k === '--source') { const j = v.indexOf('='); a.sources[v.slice(0, j)] = v.slice(j + 1); i++; }
    else if (k === '--out') { a.out = v; i++; }
    else if (k === '--parcels') { a.parcels = v; i++; }
    else if (k === '--limit') { a.limit = Number(v); i++; }
    else if (k === '--buckets') { a.buckets = Number(v); i++; }
    else if (k === '--tmp') { a.tmp = v; i++; }
    else if (k === '--expect-group-cid') { a.expectGroupCid = v; i++; }
    else if (k === '--max-not-in-raw') { a.maxNotInRaw = Number(v); i++; }
    else if (k === '--new-seeds') a.newSeeds = true;
    else throw new Error(`unknown option ${k}`);
  }
  for (const n of Object.keys(a.sources)) if (!ORDER.includes(n)) throw new Error(`unknown source ${n} (known: ${ORDER.join(', ')})`);
  for (const n of REQUIRED) if (!a.sources[n]) throw new Error(`--source ${n}=<dir> is required`);
  checkSeedSource(a);
  if (!a.out) throw new Error('--out <dir> is required');
  if (a.limit != null && !(a.limit > 0)) throw new Error('--limit must be a positive number');
  return a;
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

/** Without the registered Seeds lookup every parcel would get a new property ID: refused unless --new-seeds. */
export function checkSeedSource(opts) {
  if (!opts.sources['registered-seeds'] && !opts.newSeeds) throw new Error('--source registered-seeds=<dir> is required (it keeps the published property IDs; --new-seeds builds every Seed anew, for tests only)');
  if (opts.sources['registered-seeds'] && opts.newSeeds) throw new Error('--new-seeds and --source registered-seeds exclude each other');
  if (opts.newSeeds && !opts.limit && !opts.parcels) throw new Error('--new-seeds needs --limit or --parcels (it is for tests; a full run must keep the published property IDs)');
  if (opts.sources['registered-seeds'] && !opts.expectGroupCid && needsGroupCid(opts)) throw new Error('a full run (or --limit / --parcels over 1,000) needs --expect-group-cid <cid> (the Atlas County group the lookup must have been built from)');
  if (opts.maxNotInRaw != null && !(Number.isInteger(opts.maxNotInRaw) && opts.maxNotInRaw >= 0)) throw new Error('--max-not-in-raw must be a whole number');
}

const bucketOf = (k, n) => createHash('md5').update(k).digest().readUInt32BE(0) % n;

export async function split(opts) {
  const started = Date.now();
  checkSeedSource(opts);
  const lookup = opts.sources['registered-seeds'] ? openRegisteredSeeds(opts.sources['registered-seeds'], { county: 'mecklenburg-nc', groupCid: opts.expectGroupCid }) : null;
  if (lookup && !lookup.receipt.with_geometry) throw new Error('the registered Seeds lookup was built without --geometry (Mecklenburg carries the published boundaries)');
  const seedProvenance = lookup ? { ...lookup.receipt.source, sha256: lookup.receipt.files.find((f) => f.name === 'registered-seeds.ndjson.gz').sha256 } : null;
  const allow = opts.parcels ? new Set(readFileSync(opts.parcels, 'utf8').split(/\r?\n/).map((s) => s.trim()).filter(Boolean)) : null;
  const layers = {};
  for (const name of Object.keys(LAYERS)) if (opts.sources[name]) layers[name] = await openLayer(name, opts.sources[name]);
  const taxbill = opts.sources.taxbill ? await openTaxbill(opts.sources.taxbill) : new Map();
  mkdirSync(opts.out, { recursive: true });
  const tmp = mkdtempSync(path.join(opts.tmp || os.tmpdir(), 'mecklenburg-split-'));
  const stats = { rows: {}, rows_kept: {}, rows_without_parcel: {}, parcels_selected: 0, parcels_written: 0, bytes_written: 0,
    seed_registered: 0, seed_new: 0, registered_not_in_raw: 0, lookup_entries: 0, lookup_in_raw: 0, geometry_parcels: 0, geometry_objects: 0 };
  const notInRaw = [];
  try {
    // a bucket write error (e.g. ENOSPC) fails the run here, so the finally below still removes the buckets
    let writeError = null;
    const outs = Array.from({ length: opts.buckets }, (_, i) => createWriteStream(path.join(tmp, `b${i}`)).on('error', (e) => { writeError ||= e; }));
    const put = async (k, line) => {
      if (writeError) throw writeError;
      const s = outs[bucketOf(k, opts.buckets)];
      if (!s.write(line)) await once(s, 'drain'); // once() rejects on 'error'
    };
    // 1. anchors (gis-parcels, then cama) decide the selection; 2. the other layers follow it
    const selected = allow || opts.limit ? new Set() : null;
    const anchors = new Set();
    const rawAll = new Set(); // every anchor parcel of the roll, whatever the selection
    for (const name of ['gis-parcels', 'cama', 'gis-sales', 'gis-master-address']) {
      const L = layers[name]; if (!L) continue;
      const key = LAYERS[name]; const isAnchor = REQUIRED.includes(name);
      stats.rows[name] = 0; stats.rows_kept[name] = 0; stats.rows_without_parcel[name] = 0;
      for (const p of L.pages) {
        const doc = JSON.parse(gunzipSync(readFileSync(p.file)).toString('utf8'));
        if (doc.error) throw new Error(`${p.file}: ArcGIS error ${JSON.stringify(doc.error)}`);
        if (!Array.isArray(doc.features)) throw new Error(`${p.file}: no features array`);
        if (doc.exceededTransferLimit) throw new Error(`${p.file}: exceededTransferLimit (page is incomplete)`);
        for (const f of doc.features) {
          stats.rows[name]++;
          const pid = str(f.attributes[key]);
          if (!pid) { stats.rows_without_parcel[name]++; continue; }
          if (isAnchor) {
            if (lookup) rawAll.add(pid);
            if (!anchors.has(pid)) {
              if (allow && !allow.has(pid)) continue;
              if (selected && !selected.has(pid)) { if (opts.limit && selected.size >= opts.limit) continue; selected.add(pid); }
              anchors.add(pid);
            }
          } else if (!anchors.has(pid)) continue;
          stats.rows_kept[name]++;
          await put(pid, `${JSON.stringify([pid, name, p.page, f.attributes])}\n`);
        }
      }
    }
    // registered Seeds follow the selection too; a published parcel the raw read no longer has is listed
    if (lookup) {
      stats.rows['registered-seeds'] = 0; stats.rows_kept['registered-seeds'] = 0;
      for await (const entry of registeredSeeds(lookup.file, lookup.receipt.properties)) {
        stats.rows['registered-seeds']++;
        const pid = entry.parcel_identifier;
        if (typeof pid !== 'string' || str(pid) !== pid) throw new Error(`registered Seeds lookup: parcel_identifier ${JSON.stringify(pid)} is not a Mecklenburg parcel ID as the split keys it`);
        stats.lookup_entries++;
        if (rawAll.has(pid)) stats.lookup_in_raw++;
        if (!anchors.has(pid)) { if (!opts.limit && (!allow || allow.has(pid))) notInRaw.push(pid); continue; }
        stats.rows_kept['registered-seeds']++;
        await put(pid, `${JSON.stringify([pid, 'registered-seeds', null, entry])}\n`);
      }
      // a lookup of another county or a roll of another layout matches almost nothing
      if (stats.lookup_in_raw < (opts.minLookupInRaw ?? 0.95) * stats.lookup_entries) throw new Error(`registered Seeds lookup: only ${stats.lookup_in_raw} of ${stats.lookup_entries} parcels are in gis-parcels or cama (under 95%)`);
      // published parcels gone from the roll keep no zip: more than a handful needs a person (0 on 26 Nov 2026)
      const gone = stats.lookup_entries - stats.lookup_in_raw;
      if (gone > (opts.maxNotInRaw ?? 100)) throw new Error(`registered Seeds lookup: ${gone} published parcels are not in gis-parcels or cama (over --max-not-in-raw ${opts.maxNotInRaw ?? 100})`);
    }
    await Promise.all(outs.map((s) => new Promise((res, rej) => s.end((e) => (e ? rej(e) : res())))));
    if (writeError) throw writeError;
    stats.parcels_selected = anchors.size;
    const pageInfo = Object.fromEntries(Object.entries(layers).map(([n, L]) => [n, new Map(L.pages.map((p) => [p.page, { request: p.request, time: p.time, sha256: p.sha256 }]))]));

    // 3. zips, bucket by bucket
    for (let i = 0; i < opts.buckets; i++) {
      const per = new Map();
      for (const line of readFileSync(path.join(tmp, `b${i}`), 'utf8').split('\n')) {
        if (!line) continue;
        const [pid, name, page, attributes] = JSON.parse(line);
        let g = per.get(pid);
        if (!g) per.set(pid, (g = {}));
        (g[name] ||= []).push({ page, attributes });
      }
      for (const pid of [...per.keys()].sort()) {
        const g = per.get(pid);
        const caps = {};
        for (const name of Object.keys(LAYERS)) {
          if (!g[name]) continue;
          const pages = {};
          for (const r of g[name]) pages[r.page] = pageInfo[name].get(r.page);
          caps[name] = { parcel_identifier: pid, source: { ...layers[name].provenance, pages: Object.fromEntries(Object.keys(pages).sort().map((k) => [k, pages[k]])) }, records: g[name] };
        }
        const bills = taxbill.get(pid);
        if (bills) {
          const records = []; const caps0 = [];
          for (const b of bills) {
            caps0.push({ request: b.receipt.request, captured_at: b.receipt.capturedAt, archived_at: b.receipt.archivedAt, prepare_key: `prepare/${b.receipt.state}/${b.receipt.county}/taxbill/${b.receipt.kind}/${b.receipt.parcelId}/${b.receipt.captureId}/`, capture_id: b.receipt.captureId, notes: b.receipt.notes ?? null });
            for (const f of b.receipt.files) records.push({ capture_id: b.receipt.captureId, file: f.name, sha256: f.sha256, html: readFileSync(path.join(b.dir, f.name), 'utf8') });
          }
          caps.taxbill = { parcel_identifier: pid, source: { captures: caps0 }, records };
        }
        const reg = g['registered-seeds'];
        if (reg && reg.length > 1) throw new Error(`${pid}: ${reg.length} registered Seeds in the lookup`);
        const built = seedFiles(caps, pid);
        const { parcel, address, registered } = chooseSeed(reg ? reg[0].attributes : undefined, { parcel: built.parcel, address: built.address });
        if (registered) {
          stats.seed_registered++;
          const geometry = registered.geometry || [];
          if (geometry.length) { stats.geometry_parcels++; stats.geometry_objects += geometry.length; }
          caps['registered-seeds'] = { parcel_identifier: pid, source: seedProvenance, property_cid: registered.property_cid, geometry };
        } else stats.seed_new++;
        const names = ORDER.filter((n) => caps[n]);
        const provenance = Object.fromEntries(names.map((n) => [n, n === 'taxbill' ? caps.taxbill.source : n === 'registered-seeds' ? seedProvenance : layers[n].provenance]));
        if (seedProvenance) provenance['registered-seeds'] = seedProvenance;
        // lexicon #225: request_identifier and source_http_request are no longer Seed fields (a registered Seed's are
        // dropped, so its property CID is a new one); the Seed's request is source_http_request.json
        const bare = ({ source_http_request, request_identifier, ...fields }) => fields;
        const zip = zipFiles([
          ['parcel.json', JSON.stringify(bare(parcel))],
          ['address.json', JSON.stringify(bare(address))],
          ['source_http_request.json', JSON.stringify(registered ? parcel.source_http_request : built.request)],
          ['captures.json', JSON.stringify({ captures: names.map((n) => ({ name: n, path: `captures/${n}.json` })), provenance })],
          ...names.map((n) => [`captures/${n}.json`, JSON.stringify(caps[n])]),
        ]);
        writeFileSync(path.join(opts.out, `${pid}.zip`), zip);
        stats.parcels_written++; stats.bytes_written += zip.length;
      }
    }
    if (allow) stats.parcels_requested_not_found = [...allow].filter((p) => !anchors.has(p)).sort();
    stats.registered_not_in_raw = notInRaw.length;
    if (lookup) writeFileSync(path.join(opts.out, 'registered-not-in-raw.txt'), notInRaw.sort().map((p) => `${p}\n`).join(''));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  stats.seconds = Math.round((Date.now() - started) / 100) / 10;
  return { county: 'mecklenburg-nc', sources: { ...Object.fromEntries(Object.entries(layers).map(([n, L]) => [n, L.provenance])), ...(seedProvenance ? { 'registered-seeds': seedProvenance } : {}) }, stats };
}

if (process.argv[1] === import.meta.filename) {
  const opts = parseArgs(process.argv.slice(2));
  const summary = await split(opts);
  writeFileSync(path.join(opts.out, 'split-summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
  console.log(JSON.stringify(summary.stats));
}
