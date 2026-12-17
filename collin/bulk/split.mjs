#!/usr/bin/env node
// Collin County, TX (collin-tx): raw Collin CAD captures -> one `elephant-cli package` input zip per real-property
// account.
//
//   node collin/bulk/split.mjs --source cama=<dir> --source gis-parcels=<dir> --out <dir>
//                              [--parcels <file>] [--limit N] [--buckets N] [--tmp <dir>]
//
// --source  a local copy of an Oracle prepare capture folder (receipt.json, receipts.jsonl and pages/*.json.gz), or a
//           folder holding exactly one such capture folder:
//             cama         s3://elephant-oracle-prepare/prepare/tx/collin/cama/bulk/<captureId>/  (data.texas.gov 5tkr-3759 roll pages)
//             gis-parcels  s3://elephant-oracle-prepare/prepare/tx/collin/gis-parcels/bulk/<captureId>/ (CCAD ArcGIS layer 4 pages)
//           Every archived file is checked against receipt.json's sha256, and every gunzipped page against the sha256
//           its receipts.jsonl line recorded for the response body. gis-parcels is optional (no geometry without it).
// --out     folder for <propid>.zip
// --parcels optional newline-delimited propid allowlist; --limit N keeps the first N real-property accounts (roll
//           order) after it
//
// Each zip: parcel.json and address.json (the Seed, by handler.js seedFiles from the account's roll row and its page
// request, so the property ID is the published one), captures.json (each capture's name and path, and provenance:
// capture time, prepare key, receipt files) and
//   captures/cama.json         { parcel_identifier, source: {..., page, request, response_sha256}, records: [row] }
//   captures/gis-parcels.json  { parcel_identifier, source, records: [{ page, request, feature }] }
// with every row / feature exactly as in the archived page. Personal (BPP) and Mineral accounts are not written.
//
// Memory stays bounded: one page (at most 5,000 rows / 2,000 features) is parsed at a time and streamed into hash
// buckets on disk; the zips are written bucket by bucket. No dependencies beyond Node 22.
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, mkdtempSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { once } from 'node:events';
import os from 'node:os';
import path from 'node:path';
import { seedFiles, isParcel, requestOf, CAMA, GIS } from './handler.js';
import { zipFiles } from './zip.mjs';

const SOURCES = [CAMA, GIS];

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

/** Verifies a capture against its receipt; returns { dir, pages: [{page, file, request, sha256}], provenance }. */
export async function openCapture(dir0, source) {
  const dir = captureDir(dir0);
  const receipt = JSON.parse(readFileSync(path.join(dir, 'receipt.json'), 'utf8'));
  if (receipt.source !== source) throw new Error(`${dir}: receipt is for source ${receipt.source}, not ${source}`);
  const files = new Map();
  for (const f of receipt.files) {
    const sha = await sha256File(path.join(dir, f.name));
    if (sha !== f.sha256) throw new Error(`${path.join(dir, f.name)}: sha256 ${sha} is not the receipt's ${f.sha256}`);
    files.set(f.name, f.sha256);
  }
  if (!files.has('receipts.jsonl')) throw new Error(`${dir}: the receipt lists no receipts.jsonl`);
  const pages = readFileSync(path.join(dir, 'receipts.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
    .map((r) => ({ page: r.page, file: `pages/${String(r.page).padStart(5, '0')}.json.gz`, request: requestOf(r.request), sha256: r.sha256, fetched_at: r.fetched_at }))
    .sort((a, b) => a.page - b.page);
  for (const p of pages) if (!files.has(p.file)) throw new Error(`${dir}: page ${p.page} (${p.file}) is not in the receipt`);
  const provenance = {
    tool: receipt.tool,
    captured_at: receipt.capturedAt,
    archived_at: receipt.archivedAt,
    prepare_key: `prepare/${receipt.state}/${receipt.county}/${receipt.source}/${receipt.kind}/${receipt.captureId}/`,
    receipts_jsonl_sha256: files.get('receipts.jsonl'),
    pages: pages.length,
  };
  return { dir, pages, files, provenance };
}

/** One archived page, gunzipped and checked against its receipts.jsonl sha256. */
function readPage(cap, p) {
  const body = gunzipSync(readFileSync(path.join(cap.dir, p.file)));
  const sha = createHash('sha256').update(body).digest('hex');
  if (sha !== p.sha256) throw new Error(`${p.file}: response sha256 ${sha} is not the receipts.jsonl ${p.sha256}`);
  return JSON.parse(body.toString('utf8'));
}

function parseArgs(argv) {
  const a = { sources: {}, out: null, parcels: null, limit: null, buckets: 64, tmp: null };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i], v = argv[i + 1];
    if (k === '--source') { const j = v.indexOf('='); a.sources[v.slice(0, j)] = v.slice(j + 1); i++; }
    else if (k === '--out') { a.out = v; i++; }
    else if (k === '--parcels') { a.parcels = v; i++; }
    else if (k === '--limit') { a.limit = Number(v); i++; }
    else if (k === '--buckets') { a.buckets = Number(v); i++; }
    else if (k === '--tmp') { a.tmp = v; i++; }
    else throw new Error(`unknown option ${k}`);
  }
  if (!a.sources[CAMA] || !a.out) throw new Error(`usage: split.mjs --source ${CAMA}=<dir> [--source ${GIS}=<dir>] --out <dir> [--parcels <file>] [--limit N]`);
  for (const n of Object.keys(a.sources)) if (!SOURCES.includes(n)) throw new Error(`unknown source ${n} (Collin has: ${SOURCES.join(', ')})`);
  if (a.limit != null && !(a.limit > 0)) throw new Error('--limit must be a positive number');
  return a;
}

const bucketOf = (k, n) => createHash('md5').update(k).digest().readUInt32BE(0) % n;

export async function split(opts) {
  const started = Date.now();
  const cama = await openCapture(opts.sources[CAMA], CAMA);
  const gis = opts.sources[GIS] ? await openCapture(opts.sources[GIS], GIS) : null;
  const allow = opts.parcels ? new Set(readFileSync(opts.parcels, 'utf8').split(/\r?\n/).map((s) => s.trim()).filter(Boolean)) : null;
  mkdirSync(opts.out, { recursive: true });
  const tmp = mkdtempSync(path.join(opts.tmp || os.tmpdir(), 'collin-split-'));
  const stats = { roll_rows: 0, roll_not_a_parcel: {}, accounts_selected: 0, gis_features: 0, gis_features_without_propid: 0, gis_features_kept: 0, parcels_written: 0, parcels_with_geometry_features: 0, bytes_written: 0, orphan_gis_propids: 0 };
  try {
    const outs = Array.from({ length: opts.buckets }, (_, i) => createWriteStream(path.join(tmp, `b${i}`)));
    const put = async (k, kind, rec) => {
      const s = outs[bucketOf(k, opts.buckets)];
      if (!s.write(`${JSON.stringify([k, kind, rec])}\n`)) await once(s, 'drain');
    };
    // 1. roll (the anchor): one row per account; selection by --parcels / --limit
    const selected = allow || opts.limit ? new Set() : null;
    const seen = new Set();
    for (const p of cama.pages) {
      const rows = readPage(cama, p);
      if (!Array.isArray(rows)) throw new Error(`${p.file}: not an array of rows`);
      for (const row of rows) {
        stats.roll_rows++;
        const k = String(row.propid ?? '').trim();
        if (!k) throw new Error(`${p.file}: row without propid`);
        if (seen.has(k)) throw new Error(`propid ${k} appears twice in the roll`);
        seen.add(k);
        if (!isParcel(row)) { stats.roll_not_a_parcel[row.proptype] = (stats.roll_not_a_parcel[row.proptype] || 0) + 1; continue; }
        if (allow && !allow.has(k)) continue;
        if (opts.limit && selected.size >= opts.limit) continue;
        if (selected) selected.add(k);
        stats.accounts_selected++;
        await put(k, 'cama', { page: p.page, row });
      }
    }
    // 2. GIS features of those accounts
    if (gis) {
      for (const p of gis.pages) {
        const doc = readPage(gis, p);
        if (doc.error) throw new Error(`${p.file}: ArcGIS error ${JSON.stringify(doc.error)}`);
        for (const feature of doc.features || []) {
          stats.gis_features++;
          const pid = feature.attributes && feature.attributes.propID;
          if (pid === null || pid === undefined) { stats.gis_features_without_propid++; continue; }
          const k = String(pid);
          if (selected && !selected.has(k)) continue;
          stats.gis_features_kept++;
          await put(k, 'gis', { page: p.page, request: p.request, feature });
        }
      }
    }
    await Promise.all(outs.map((s) => new Promise((res, rej) => s.end((e) => (e ? rej(e) : res())))));

    // 3. zips, bucket by bucket
    const camaPage = new Map(cama.pages.map((p) => [p.page, p]));
    const found = new Set();
    for (let i = 0; i < opts.buckets; i++) {
      const per = new Map();
      for (const line of readFileSync(path.join(tmp, `b${i}`), 'utf8').split('\n')) {
        if (!line) continue;
        const [k, kind, rec] = JSON.parse(line);
        let g = per.get(k);
        if (!g) per.set(k, (g = { cama: [], gis: [] }));
        g[kind].push(rec);
      }
      for (const pid of [...per.keys()].sort()) {
        const g = per.get(pid);
        if (!g.cama.length) { stats.orphan_gis_propids++; continue; }
        found.add(pid);
        const { page, row } = g.cama[0];
        const p = camaPage.get(page);
        const camaSource = { ...cama.provenance, page, file: p.file, file_sha256: cama.files.get(p.file), request: p.request, response_sha256: p.sha256, fetched_at: p.fetched_at };
        const { parcel, address, request } = seedFiles(row, p.request);
        const captures = [{ name: CAMA, path: `captures/${CAMA}.json` }];
        const entries = [
          ['parcel.json', JSON.stringify(parcel)],
          ['address.json', JSON.stringify(address)],
          ['source_http_request.json', JSON.stringify(request)],
          null,
          [`captures/${CAMA}.json`, JSON.stringify({ parcel_identifier: pid, source: camaSource, records: [row] })],
        ];
        const provenance = { [CAMA]: camaSource };
        if (gis) {
          const recs = g.gis.sort((a, b) => (a.feature.attributes.OBJECTID ?? 0) - (b.feature.attributes.OBJECTID ?? 0));
          const pagesUsed = [...new Set(recs.map((r) => r.page))];
          const gisSource = { ...gis.provenance, pages_used: pagesUsed.map((n) => { const gp = gis.pages.find((x) => x.page === n); return { page: n, file: gp.file, file_sha256: gis.files.get(gp.file), response_sha256: gp.sha256 }; }) };
          captures.push({ name: GIS, path: `captures/${GIS}.json` });
          entries.push([`captures/${GIS}.json`, JSON.stringify({ parcel_identifier: pid, source: gisSource, records: recs })]);
          provenance[GIS] = gisSource;
          if (recs.length) stats.parcels_with_geometry_features++;
        }
        entries[3] = ['captures.json', JSON.stringify({ captures, provenance })];
        const zip = zipFiles(entries);
        writeFileSync(path.join(opts.out, `${pid}.zip`), zip);
        stats.parcels_written++; stats.bytes_written += zip.length;
      }
    }
    if (allow) stats.parcels_requested_not_written = [...allow].filter((p) => !found.has(p)).sort();
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  stats.seconds = Math.round((Date.now() - started) / 100) / 10;
  return { county: 'collin-tx', sources: { [CAMA]: cama.provenance, ...(gis ? { [GIS]: gis.provenance } : {}) }, stats };
}

if (process.argv[1] === import.meta.filename) {
  const opts = parseArgs(process.argv.slice(2));
  const summary = await split(opts);
  writeFileSync(path.join(opts.out, 'split-summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
  console.log(JSON.stringify(summary.stats));
}
