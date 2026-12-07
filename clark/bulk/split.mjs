#!/usr/bin/env node
// Clark County, NV (clark-nv): raw Oracle prepare captures -> one input zip per parcel (APN).
//
// WIP: this splitter is complete and checked, but there is no handler.js yet. The four raw sources below carry no
// property type, build status, legal description, values, lot size or owners, and the published Seed cites two
// ArcGIS layers that are not archived (see README.md "Blocked"). The Seed written here is therefore provisional.
//
//   node clark/bulk/split.mjs --source gis-cc-parcels-shp=<dir> [--source gis-assessor-parcels=<dir>]
//        [--source gis-political-boundaries=<dir>] [--source recorder-acclaim=<dir>]
//        --out <dir> [--parcels <file>] [--limit N] [--buckets N] [--tmp <dir>]
//
// --source  a local copy of an Oracle prepare capture folder (holding receipt.json), or a folder holding capture
//           folders (s3://elephant-oracle-prepare/prepare/nv/clark/<source>/bulk/):
//             gis-cc-parcels-shp        CC_PARCELS_SHP layer 1 pages (anchor: one row per APN, situs fields)
//             gis-assessor-parcels      Assessor/Layers MapServer/1 envelope tiles (OID, APN, PARCELTYPE, rings)
//             gis-political-boundaries  PoliticalBoundaries Cities polygons (cities.json)
//             recorder-acclaim          AcclaimWeb index rows, <docType>/<YYYY-MM>.jsonl, one capture per snapshot
//           Every file is checked against its receipt.json sha256; every CC page body against its recorded
//           response sha256; every assessor tile against its receipts.ndjson sha256.
// --out     folder for <APN>.zip
// --parcels optional newline-delimited APN allowlist; --limit N keeps the first N anchor APNs (page order) after it
//
// Each zip: parcel.json, address.json (provisional Seed), captures.json (capture list + provenance) and
//   captures/<source>.json  { parcel_identifier, source, records: [...] }  with every row exactly as archived.
// Memory stays bounded: one page / tile / JSONL file is read at a time and streamed into hash buckets on disk.
import { createReadStream, createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import os from 'node:os';
import path from 'node:path';
import { zipFiles } from './zip.mjs';

export const CC = 'gis-cc-parcels-shp';
export const ASSESSOR = 'gis-assessor-parcels';
export const CITIES = 'gis-political-boundaries';
export const RECORDER = 'recorder-acclaim';
const SOURCES = [CC, ASSESSOR, CITIES, RECORDER];

/** Incorporated-city codes of CC_PARCELS_SHP STRCITY whose name is the municipality (checked on the PoliticalBoundaries Cities layer). */
export const CITY_CODES = { LV: 'LAS VEGAS', NLV: 'NORTH LAS VEGAS', HEND: 'HENDERSON', MES: 'MESQUITE', BC: 'BOULDER CITY' };

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
function sha256File(file) {
  return new Promise((resolve, reject) => {
    const h = createHash('sha256');
    createReadStream(file).on('data', (d) => h.update(d)).on('end', () => resolve(h.digest('hex'))).on('error', reject);
  });
}

/** APN as an 11-digit string: CC PARCEL and assessor APN as is, recorder "177-02-614-042" without dashes. */
export function apnOf(v) {
  const s = String(v ?? '').trim().replace(/-/g, '');
  return /^\d{11}$/.test(s) ? s : null;
}

/** ArcGIS GET url -> { method, url, multiValueQueryString } (sorted keys). */
export function requestOf(req) {
  const u = new URL(req.url);
  const mv = {};
  for (const [k, v] of u.searchParams) (mv[k] ||= []).push(v);
  const sorted = Object.fromEntries(Object.keys(mv).sort().map((k) => [k, mv[k]]));
  return { method: req.method || 'GET', url: `${u.origin}${u.pathname}`, ...(Object.keys(sorted).length ? { multiValueQueryString: sorted } : {}) };
}

const blank = (v) => (v === null || v === undefined ? '' : String(v).trim());

/** Situs line from the CC_PARCELS_SHP row, or null when the row has no house number or street name. */
export function situsLine(a) {
  const no = Number(a.STRNO);
  if (!(no > 0) || !blank(a.STRNAME)) return null;
  const street = [String(no), blank(a.STRFRAC), blank(a.STRDIR), blank(a.STRNAME), blank(a.STRTYPE)].filter(Boolean).join(' ');
  const unit = blank(a.STRUNIT);
  return unit ? `${street} ${unit}` : street;
}

/** Provisional Seed from the anchor row (does NOT reproduce the published Seed; see README). */
export function seedFiles(a, request) {
  const apn = apnOf(a.PARCEL);
  const line = situsLine(a);
  const city = CITY_CODES[blank(a.STRCITY)] || null;
  return {
    parcel: { parcel_identifier: apn, request_identifier: apn, source_http_request: request },
    address: {
      request_identifier: apn, source_http_request: request,
      unnormalized_address: line ? [line, city, 'NV'].filter(Boolean).join(', ') : null,
      ...(city ? { city_name: city } : {}),
      state_code: 'NV', country_code: 'US',
    },
  };
}

/** Capture folders (holding receipt.json) at or directly under dir. */
export function captureDirs(dir) {
  if (existsSync(path.join(dir, 'receipt.json'))) return [dir];
  const subs = readdirSync(dir).map((n) => path.join(dir, n)).filter((p) => statSync(p).isDirectory() && existsSync(path.join(p, 'receipt.json'))).sort();
  if (!subs.length) throw new Error(`${dir}: no capture folder with receipt.json`);
  return subs;
}

async function openCapture(dir, source) {
  const receipt = JSON.parse(readFileSync(path.join(dir, 'receipt.json'), 'utf8'));
  if (receipt.source !== source) throw new Error(`${dir}: receipt is for source ${receipt.source}, not ${source}`);
  const files = new Map();
  for (const f of receipt.files) {
    const p = path.join(dir, f.name);
    if (!existsSync(p)) throw new Error(`${p}: listed in the receipt but missing`);
    const s = await sha256File(p);
    if (s !== f.sha256) throw new Error(`${p}: sha256 ${s} is not the receipt's ${f.sha256}`);
    files.set(f.name, f.sha256);
  }
  return {
    dir, receipt, files,
    provenance: {
      capture_id: receipt.captureId, kind: receipt.kind, tool: receipt.tool, captured_at: receipt.capturedAt, archived_at: receipt.archivedAt,
      prepare_key: `prepare/${receipt.state}/${receipt.county}/${receipt.source}/${receipt.kind}/${receipt.captureId}/`,
      ...(receipt.request ? { request: receipt.request } : {}),
    },
  };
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
  if (!a.sources[CC] || !a.out) throw new Error(`usage: split.mjs --source ${CC}=<dir> [--source ${ASSESSOR}|${CITIES}|${RECORDER}=<dir>] --out <dir> [--parcels <file>] [--limit N]`);
  for (const n of Object.keys(a.sources)) if (!SOURCES.includes(n)) throw new Error(`unknown source ${n} (Clark has: ${SOURCES.join(', ')})`);
  if (a.limit != null && !(a.limit > 0)) throw new Error('--limit must be a positive number');
  return a;
}

/** Ray-casting point in polygon over every ring (even-odd), coordinates in the layer's own spatial reference. */
export function pointInRings(x, y, rings) {
  let inside = false;
  for (const r of rings) {
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i], [xj, yj] = r[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

/** Area-weighted centroid of the first ring (shoelace); falls back to the vertex mean for a degenerate ring. */
export function ringCentroid(ring) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x0, y0] = ring[j], [x1, y1] = ring[i];
    const f = x0 * y1 - x1 * y0;
    a += f; cx += (x0 + x1) * f; cy += (y0 + y1) * f;
  }
  if (Math.abs(a) < 1e-9) return [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length];
  return [cx / (3 * a), cy / (3 * a)];
}

const bucketOf = (k, n) => createHash('md5').update(k).digest().readUInt32BE(0) % n;

export async function split(opts) {
  const started = Date.now();
  const stats = {
    cc_rows: 0, cc_rows_bad_apn: 0, cc_apns_repeated: 0, parcels_selected: 0,
    assessor_captures_skipped: [], assessor_tiles: 0, assessor_features: 0, assessor_features_kept: 0,
    recorder_captures: 0, recorder_files: 0, recorder_rows: 0, recorder_rows_bad_apn: 0, recorder_rows_kept: 0,
    parcels_written: 0, parcels_with_geometry: 0, parcels_with_city: 0, parcels_with_recorder_rows: 0, bytes_written: 0,
  };
  const ccCaps = [];
  for (const d of captureDirs(opts.sources[CC])) ccCaps.push(await openCapture(d, CC));
  const allow = opts.parcels ? new Set(readFileSync(opts.parcels, 'utf8').split(/\r?\n/).map((s) => s.trim()).filter(Boolean)) : null;
  mkdirSync(opts.out, { recursive: true });
  const tmp = mkdtempSync(path.join(opts.tmp || os.tmpdir(), 'clark-split-'));
  try {
    const outs = Array.from({ length: opts.buckets }, (_, i) => createWriteStream(path.join(tmp, `b${i}`)));
    const put = async (k, kind, rec) => {
      const s = outs[bucketOf(k, opts.buckets)];
      if (!s.write(`${JSON.stringify([k, kind, rec])}\n`)) await once(s, 'drain');
    };

    // 1. anchor: CC_PARCELS_SHP pages. An APN on several rows keeps every row (all written, first one seeds).
    const selected = new Set();
    const seen = new Set();
    for (const cap of ccCaps) {
      for (const name of [...cap.files.keys()].filter((n) => n.endsWith('.json.gz')).sort()) {
        const page = JSON.parse(gunzipSync(readFileSync(path.join(cap.dir, name))).toString('utf8'));
        if (sha256(Buffer.from(page.bodyText, 'utf8')) !== page.response.sha256) throw new Error(`${name}: body sha256 is not the recorded response sha256`);
        const body = JSON.parse(page.bodyText);
        if (body.error) throw new Error(`${name}: ArcGIS error ${JSON.stringify(body.error)}`);
        if (body.exceededTransferLimit) throw new Error(`${name}: page exceeded the transfer limit (rows missing)`);
        const src = { capture_id: cap.provenance.capture_id, file: name, file_sha256: cap.files.get(name), request: requestOf(page.request), response_sha256: page.response.sha256, fetched_at: page.fetchedAt };
        for (const f of body.features || []) {
          stats.cc_rows++;
          const k = apnOf(f.attributes && f.attributes.PARCEL);
          if (!k) { stats.cc_rows_bad_apn++; continue; }
          if (seen.has(k)) stats.cc_apns_repeated++;
          seen.add(k);
          if (!selected.has(k)) {
            if (allow && !allow.has(k)) continue;
            if (opts.limit && selected.size >= opts.limit) continue;
            selected.add(k);
          }
          await put(k, CC, { source: src, attributes: f.attributes });
        }
      }
    }
    stats.parcels_selected = selected.size;
    const provenance = { [CC]: ccCaps.map((c) => c.provenance) };

    // 2. assessor tiles: features keyed by APN; a feature on several tiles is written once (lowest tile tag), with every tag.
    if (opts.sources[ASSESSOR]) {
      provenance[ASSESSOR] = [];
      const byOid = new Map();
      for (const d of captureDirs(opts.sources[ASSESSOR])) {
        const cap = await openCapture(d, ASSESSOR);
        if (/_discarded/.test(cap.receipt.notes || '')) { stats.assessor_captures_skipped.push(cap.provenance.capture_id); continue; }
        provenance[ASSESSOR].push(cap.provenance);
        const recs = readFileSync(path.join(d, 'receipts.ndjson'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
        for (const r of recs.sort((x, y) => (x.tag < y.tag ? -1 : 1))) {
          const name = `raw/${r.tag}.json.gz`;
          if (!cap.files.has(name)) continue; // the receipt notes list tiles whose response was not kept
          const body = gunzipSync(readFileSync(path.join(d, name)));
          if (sha256(body) !== r.sha256) throw new Error(`${name}: body sha256 is not the receipts.ndjson ${r.sha256}`);
          const doc = JSON.parse(body.toString('utf8'));
          if (doc.error) throw new Error(`${name}: ArcGIS error ${JSON.stringify(doc.error)}`);
          stats.assessor_tiles++;
          for (const f of doc.features || []) {
            stats.assessor_features++;
            const k = apnOf(f.attributes && f.attributes.APN);
            if (!k || !selected.has(k)) continue;
            const oid = f.attributes.OID;
            const prev = byOid.get(oid);
            if (prev) { prev.rec.also_on_tiles.push(r.tag); continue; }
            byOid.set(oid, { apn: k, rec: { capture_id: cap.provenance.capture_id, tag: r.tag, also_on_tiles: [], file: name, file_sha256: cap.files.get(name), request: r.request, response_sha256: r.sha256, fetched_at: r.fetchedAt, spatial_reference: doc.spatialReference, feature: f } });
          }
        }
      }
      for (const oid of [...byOid.keys()].sort((a, b) => a - b)) { const v = byOid.get(oid); stats.assessor_features_kept++; await put(v.apn, ASSESSOR, v.rec); }
    }

    // 3. cities: the city polygon holding each kept assessor feature's centroid (both layers are in wkid 3421)
    let cities = null;
    if (opts.sources[CITIES]) {
      const [d] = captureDirs(opts.sources[CITIES]);
      const cap = await openCapture(d, CITIES);
      const doc = JSON.parse(readFileSync(path.join(d, 'cities.json'), 'utf8'));
      cities = { provenance: { ...cap.provenance, file: 'cities.json', file_sha256: cap.files.get('cities.json'), spatial_reference: doc.spatialReference }, features: doc.features };
      provenance[CITIES] = [cities.provenance];
    }

    // 4. recorder: every <docType>/<YYYY-MM>.jsonl of every capture, line by line
    if (opts.sources[RECORDER]) {
      provenance[RECORDER] = [];
      const seenRow = new Set();
      for (const d of captureDirs(opts.sources[RECORDER])) {
        const cap = await openCapture(d, RECORDER);
        if (cap.receipt.kind !== 'bulk') continue;
        stats.recorder_captures++;
        provenance[RECORDER].push(cap.provenance);
        for (const name of [...cap.files.keys()].filter((n) => /^[^_][^/]*\/\d{4}-\d{2}\.jsonl$/.test(n)).sort()) {
          stats.recorder_files++;
          const rl = createInterface({ input: createReadStream(path.join(d, name)), crlfDelay: Infinity });
          let line = 0;
          for await (const text of rl) {
            line++;
            if (!text.trim()) continue;
            stats.recorder_rows++;
            const r = JSON.parse(text);
            const k = apnOf(r.row && r.row.ParcelNumber);
            if (!k) { stats.recorder_rows_bad_apn++; continue; }
            if (!selected.has(k)) continue;
            const id = `${k}|${r.instrument}|${r.row.TransactionItemId}|${r.docType}`;
            if (seenRow.has(id)) continue; // the same index row in two snapshots
            seenRow.add(id);
            stats.recorder_rows_kept++;
            await put(k, RECORDER, { capture_id: cap.provenance.capture_id, file: name, file_sha256: cap.files.get(name), line, record: r });
          }
        }
      }
    }
    await Promise.all(outs.map((s) => new Promise((res, rej) => s.end((e) => (e ? rej(e) : res())))));

    // 5. zips, bucket by bucket
    const written = new Set();
    for (let i = 0; i < opts.buckets; i++) {
      const per = new Map();
      const rl = createInterface({ input: createReadStream(path.join(tmp, `b${i}`)), crlfDelay: Infinity });
      for await (const line of rl) {
        if (!line) continue;
        const [k, kind, rec] = JSON.parse(line);
        let g = per.get(k);
        if (!g) per.set(k, (g = { [CC]: [], [ASSESSOR]: [], [RECORDER]: [] }));
        g[kind].push(rec);
      }
      for (const apn of [...per.keys()].sort()) {
        const g = per.get(apn);
        if (!g[CC].length) continue;
        const first = g[CC][0];
        const { parcel, address } = seedFiles(first.attributes, first.source.request);
        const caps = [{ name: CC, path: `captures/${CC}.json` }];
        const entries = [['parcel.json', JSON.stringify(parcel)], ['address.json', JSON.stringify(address)], null,
          [`captures/${CC}.json`, JSON.stringify({ parcel_identifier: apn, source: provenance[CC], records: g[CC] })]];
        if (opts.sources[ASSESSOR]) {
          caps.push({ name: ASSESSOR, path: `captures/${ASSESSOR}.json` });
          entries.push([`captures/${ASSESSOR}.json`, JSON.stringify({ parcel_identifier: apn, source: provenance[ASSESSOR], records: g[ASSESSOR] })]);
          if (g[ASSESSOR].length) stats.parcels_with_geometry++;
        }
        if (cities) {
          const hits = [];
          for (const a of g[ASSESSOR]) {
            const rings = a.feature.geometry && a.feature.geometry.rings;
            if (!rings || !rings.length) continue;
            const [x, y] = ringCentroid(rings[0]);
            for (const c of cities.features) if (pointInRings(x, y, c.geometry.rings) && !hits.some((h) => h.attributes.PLACE === c.attributes.PLACE)) hits.push({ assessor_oid: a.feature.attributes.OID, method: 'first-ring centroid in city polygon', attributes: c.attributes });
          }
          if (hits.length) stats.parcels_with_city++;
          caps.push({ name: CITIES, path: `captures/${CITIES}.json` });
          entries.push([`captures/${CITIES}.json`, JSON.stringify({ parcel_identifier: apn, source: provenance[CITIES], records: hits })]);
        }
        if (opts.sources[RECORDER]) {
          const recs = g[RECORDER].sort((a, b) => (a.record.recordDate || '').localeCompare(b.record.recordDate || '') || String(a.record.instrument).localeCompare(String(b.record.instrument)) || String(a.record.docType).localeCompare(String(b.record.docType)));
          caps.push({ name: RECORDER, path: `captures/${RECORDER}.json` });
          entries.push([`captures/${RECORDER}.json`, JSON.stringify({ parcel_identifier: apn, source: provenance[RECORDER], records: recs })]);
          if (recs.length) stats.parcels_with_recorder_rows++;
        }
        entries[2] = ['captures.json', JSON.stringify({ captures: caps, provenance })];
        const zip = zipFiles(entries);
        writeFileSync(path.join(opts.out, `${apn}.zip`), zip);
        written.add(apn);
        stats.parcels_written++; stats.bytes_written += zip.length;
      }
    }
    if (allow) stats.parcels_requested_not_in_anchor = [...allow].filter((p) => !written.has(p)).sort();
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  stats.seconds = Math.round((Date.now() - started) / 100) / 10;
  return { county: 'clark-nv', stats };
}

if (process.argv[1] === import.meta.filename) {
  const opts = parseArgs(process.argv.slice(2));
  const summary = await split(opts);
  writeFileSync(path.join(opts.out, 'split-summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
  console.log(JSON.stringify(summary.stats));
}
