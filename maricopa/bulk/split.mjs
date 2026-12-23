#!/usr/bin/env node
// Maricopa County, AZ (maricopa-az): raw Assessor files -> one `elephant-cli package` input zip per parcel.
//
//   node maricopa/bulk/split.mjs --source cama=<dir> --source sales-affidavits=<dir> --source gis-parcels=<dir> \
//     --source gis-parcel-values=<dir> --source gis-address-points=<dir> [--source land-components=<dir>] --out <dir>
//     [--parcels <file>] [--limit N]
//     [--buckets N] [--tmp <dir>]
//
// --source  a local copy of s3://elephant-oracle-prepare/prepare/az/maricopa-az/<source>/bulk/ (the capture folders,
//           each with receipt.json and the files it lists) or one capture folder. `cama` is required (the Secured
//           Master is the anchor: one zip per Secured Master parcel); the others are optional but every one of them
//           is needed for a complete County group. Every file is checked against its receipt's sha256 first.
// --out     folder for <APN>.zip
// --parcels optional newline-delimited parcel number allowlist; --limit N keeps the first N parcels (file order)
//
// Each zip: parcel.json and address.json (the Seed, by handler.js seedFiles from the Secured Master row, so the
// property ID is the one the published conversion gave), captures.json (the captures and their provenance) and one
// captures/<source>.json per source: { parcel_identifier, source, records } with the parcel's rows as in the files:
//   cama               records.secured / residential / apartment: header -> field text; records.commercial: the
//                      header-less Commercial Master row as { fields, components } named by its file spec (blank
//                      component slots left out). A record broken by a line break inside a field is rejoined (the
//                      line break kept in the field), as the published prepare step did.
//   sales-affidavits   header -> field text (Data/Sales_Affidavits.txt of the zip inside Sales_Affidavits.zip)
//   gis-parcels        { record_number, attributes (DBF fields, padding trimmed), shape { type, parts, points[, z] } }:
//                      every Parcels_All feature of the APN, coordinates in the file's state plane feet
//   gis-parcel-values  { page, request, attributes }: the parcel's Parcel_Data_View row and the GET of its page
//   gis-address-points { page, request, attributes, geometry }: county address points whose full street address,
//                      city and ZIP equal the parcel's situs (handler.js situsKey / pointKey); no APN in that layer
//   land-components    header -> field text (Data/Land_Components.txt of Land_Components.zip: zoning, utilities)
//
// Memory stays bounded: each file is streamed once into hash buckets on disk, then the zips are written bucket by
// bucket. The address-point join keeps one situs key per selected parcel in memory (about 1.7M keys for the whole
// county). No dependencies beyond Node 22.
import { createReadStream, createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createGunzip } from 'node:zlib';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { pipeline } from 'node:stream/promises';
import os from 'node:os';
import path from 'node:path';
import { seedFiles, situsKey, pointKey, str, SOURCES } from './handler.js';
import { zipFiles, zipEntries, zipMemberStream } from './zip.mjs';

// Commercial Master (no header row): the file spec's 32 columns (the spec's blank first row is not in the data),
// then 120 components of 12 columns.
export const COMMERCIAL_FIELDS = ['County ID', 'Appraiser Number', 'Parcel Book', 'Parcel Map', 'Parcel Item', 'Parcel Split Letter', 'Work Check Digit', 'IPR Indicator',
  'Improvement ID', 'Occupancy Number', 'Occupancy Perimeter', 'Occupancy Rank', 'Structure Class', 'Replacement FCV', 'LOC Replacement FCV', 'Assessed FCV',
  'Number of Stories', 'Story Height', 'Ground Floor Perimeter', 'Ground Floor Area', 'Total Floor Area', 'Construction Year', 'Completion Percent',
  'Obsolete Percent', 'Modernization Percent', 'Physical Condition Percent', 'Process Status Indicator', 'Review Due Code', 'Percent of Ownership',
  'Quality Ranking', 'Effective Construction Year', 'Sub Market Adjustment'];
export const COMPONENT_FIELDS = ['Component Code', 'Occupancy Number', 'Structure Class', 'Model Type', 'Model Rank', 'Component Type Code', 'Unit of Measure',
  'Component Rank', 'Misc Value', 'Percent', 'Number of Units', 'Cost'];
const COMMERCIAL_WIDTH = COMMERCIAL_FIELDS.length + 120 * COMPONENT_FIELDS.length;

// The files each source's captures must hold (cama: one capture per master file).
const CAMA_FILES = { secured: 'Secured_Master.zip', residential: 'Residential_Master.zip', commercial: 'Commercial_Master.zip', apartment: 'Apartment_Master.zip' };

function sha256File(file) {
  return new Promise((resolve, reject) => {
    const h = createHash('sha256');
    createReadStream(file).on('data', (d) => h.update(d)).on('end', () => resolve(h.digest('hex'))).on('error', reject);
  });
}

/** The capture folders (holding receipt.json) at or directly under dir. */
export function captureDirs(dir) {
  if (existsSync(path.join(dir, 'receipt.json'))) return [dir];
  const subs = readdirSync(dir).sort().map((n) => path.join(dir, n)).filter((p) => statSync(p).isDirectory() && existsSync(path.join(p, 'receipt.json')));
  if (!subs.length) throw new Error(`${dir}: no capture folder with receipt.json`);
  return subs;
}

/** Verifies a capture folder against its receipt; returns { dir, receipt, provenance }. */
export async function openCapture(dir, source) {
  const receipt = JSON.parse(readFileSync(path.join(dir, 'receipt.json'), 'utf8'));
  if (receipt.source !== source) throw new Error(`${dir}: receipt is for source ${receipt.source}, not ${source}`);
  const files = {};
  for (const f of receipt.files) {
    const sha = await sha256File(path.join(dir, f.name));
    if (sha !== f.sha256) throw new Error(`${path.join(dir, f.name)}: sha256 ${sha} is not the receipt's ${f.sha256}`);
    files[f.name] = f.sha256;
  }
  const main = receipt.files.find((f) => /\.zip$/.test(f.name));
  let download = null;
  if (main && files[`${main.name}.receipt.json`]) {
    const d = JSON.parse(readFileSync(path.join(dir, `${main.name}.receipt.json`), 'utf8'));
    download = { file: d.file, sha256: d.sha256, bytes: d.bytes, fetched_at: d.fetched_at };
  }
  const provenance = {
    request: { method: receipt.request.method, url: receipt.request.url },
    captured_at: receipt.capturedAt,
    archived_at: receipt.archivedAt,
    prepare_key: `prepare/${receipt.state}/${receipt.county}/${receipt.source}/${receipt.kind}/${receipt.captureId}/`,
    ...(main ? { file: main.name, sha256: main.sha256 } : { files: receipt.files.length, receipt_sha256: await sha256File(path.join(dir, 'receipt.json')) }),
    ...(download ? { download } : {}),
  };
  return { dir, receipt, files, provenance };
}

/** Lines (latin1) of a readable stream. */
async function* lines(stream) {
  stream.setEncoding('latin1');
  for await (const l of createInterface({ input: stream, crlfDelay: Infinity })) yield l;
}

/**
 * Pipe-delimited rows with a header line (or `header` given for header-less files). A record broken by a line break
 * inside a field arrives as two physical lines: lines are joined while the field count is short of the header's.
 * A record still of the wrong width is an error.
 */
export async function* pipeRows(stream, name, { header = null, expectHeader = null, skipLine = null, fixRow = null } = {}) {
  let head = header; let pend = null; let n = 0;
  for await (const l of lines(stream)) {
    n++;
    if (skipLine && skipLine(l, n)) continue;
    if (!head) {
      head = l.split('|');
      if (expectHeader && head.join('|') !== expectHeader.join('|')) throw new Error(`${name}: header differs from the first file's`);
      continue;
    }
    if (!l && !pend) continue;
    const v = l.split('|');
    let rec;
    if (pend) {
      const merged = [...pend.slice(0, -1), `${pend[pend.length - 1]}\n${v[0]}`, ...v.slice(1)];
      if (merged.length < head.length) { pend = merged; continue; }
      pend = null; rec = merged;
    } else if (v.length < head.length) { pend = v; continue; } else rec = v;
    if (rec.length !== head.length && fixRow) rec = fixRow(rec, head) ?? rec;
    if (rec.length !== head.length) throw new Error(`${name} line ${n}: ${rec.length} fields, expected ${head.length}`);
    yield { head, rec };
  }
  if (pend) throw new Error(`${name}: last record has ${pend.length} fields, expected ${head.length}`);
}
const toObj = (head, r) => Object.fromEntries(head.map((h, i) => [h, r[i]]));

/** The Commercial Master row as { fields, components } (blank component slots left out). */
export function commercialRecord(rec) {
  const fields = toObj(COMMERCIAL_FIELDS, rec);
  const components = [];
  for (let c = 0; c < 120; c++) {
    const vals = rec.slice(COMMERCIAL_FIELDS.length + c * 12, COMMERCIAL_FIELDS.length + (c + 1) * 12);
    if (vals.every((x) => !x.trim())) continue;
    components.push({ slot: c + 1, ...toObj(COMPONENT_FIELDS, vals) });
  }
  return { fields, components };
}
export const commercialApn = (f) => [f['Parcel Book'], f['Parcel Map'], f['Parcel Item'], f['Parcel Split Letter']].map((x) => (x || '').trim()).join('');

/** Pull-reader of exact byte counts from a stream. */
class Bytes {
  constructor(stream) { this.it = stream[Symbol.asyncIterator](); this.buf = Buffer.alloc(0); this.pos = 0; }
  async read(n) {
    while (this.buf.length - this.pos < n) {
      const { value, done } = await this.it.next();
      if (done) break;
      this.buf = Buffer.concat([this.buf.subarray(this.pos), value]); this.pos = 0;
    }
    if (this.buf.length - this.pos < n) return null;
    const out = this.buf.subarray(this.pos, this.pos + n); this.pos += n; return out;
  }
}

/** Parcels_All.dbf + .shp in step: yields { record_number, attributes, shape } per feature. */
export async function* parcelFeatures(zip) {
  const names = zipEntries(zip).map((e) => e.name);
  const cpg = names.includes('Parcels_All.cpg') ? (await streamText(zipMemberStream(zip, 'Parcels_All.cpg'))).trim() : '';
  const enc = /utf-?8/i.test(cpg) ? 'utf8' : 'latin1';
  const dbf = new Bytes(zipMemberStream(zip, 'Parcels_All.dbf'));
  const shp = new Bytes(zipMemberStream(zip, 'Parcels_All.shp'));
  const h = await dbf.read(32);
  const count = h.readUInt32LE(4), headLen = h.readUInt16LE(8), recLen = h.readUInt16LE(10);
  const desc = await dbf.read(headLen - 32);
  const fields = [];
  for (let p = 0; desc[p] !== 0x0d; p += 32) fields.push({ name: desc.subarray(p, p + 11).toString('latin1').replace(/\0.*$/s, ''), type: String.fromCharCode(desc[p + 11]), len: desc[p + 16] });
  await shp.read(100);
  for (let i = 1; i <= count; i++) {
    const r = await dbf.read(recLen);
    if (!r) throw new Error(`Parcels_All.dbf: ended at record ${i} of ${count}`);
    const rh = await shp.read(8);
    if (!rh) throw new Error(`Parcels_All.shp: ended at record ${i} of ${count}`);
    const recNo = rh.readUInt32BE(0), words = rh.readUInt32BE(4);
    if (recNo !== i) throw new Error(`Parcels_All.shp: record ${recNo} where ${i} was expected`);
    const body = await shp.read(words * 2);
    const attributes = {}; let p = 1;
    for (const f of fields) {
      const raw = r.subarray(p, p + f.len).toString(enc); p += f.len;
      attributes[f.name] = f.type === 'C' ? raw.replace(/ +$/, '') : raw.trim();
    }
    const type = body.readInt32LE(0);
    let shape = { type };
    if (type === 5 || type === 15 || type === 25) { // Polygon, PolygonZ, PolygonM: the same parts and x/y points first
      const np = body.readInt32LE(36), nq = body.readInt32LE(40);
      const parts = []; for (let k = 0; k < np; k++) parts.push(body.readInt32LE(44 + 4 * k));
      const points = []; const o = 44 + 4 * np;
      for (let k = 0; k < nq; k++) points.push([body.readDoubleLE(o + 16 * k), body.readDoubleLE(o + 16 * k + 8)]);
      shape = { type, parts, points };
      if (type === 15) { // Z range and values follow the points; kept when not all 0
        const zo = o + 16 * nq; const zr = [body.readDoubleLE(zo), body.readDoubleLE(zo + 8)];
        if (zr[0] !== 0 || zr[1] !== 0) shape.z = Array.from({ length: nq }, (_, k) => body.readDoubleLE(zo + 16 + 8 * k));
      }
    }
    yield { record_number: i, deleted: r[0] === 0x2a, attributes, shape };
  }
}
async function streamText(s) { let t = ''; for await (const c of s) t += c; return t; }

function parseArgs(argv) {
  const a = { sources: {}, out: null, parcels: null, limit: null, buckets: 256, tmp: null };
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
  if (!a.sources.cama || !a.out) throw new Error('usage: split.mjs --source cama=<dir> [--source <name>=<dir> ...] --out <dir> [--parcels <file>] [--limit N]');
  for (const n of Object.keys(a.sources)) if (!SOURCES.includes(n)) throw new Error(`unknown source ${n} (Maricopa has: ${SOURCES.join(', ')})`);
  if (a.limit != null && !(a.limit > 0)) throw new Error('--limit must be a positive number');
  return a;
}

const bucketOf = (k, n) => createHash('md5').update(k).digest().readUInt32BE(0) % n;

export async function split(opts) {
  const started = Date.now();
  const allow = opts.parcels ? new Set(readFileSync(opts.parcels, 'utf8').split(/\r?\n/).map((s) => s.trim()).filter(Boolean)) : null;
  mkdirSync(opts.out, { recursive: true });
  const tmp = mkdtempSync(path.join(opts.tmp || os.tmpdir(), 'maricopa-split-'));
  const stats = { secured_rows: 0, parcels_selected: 0, parcels_written: 0, bytes_written: 0 };
  const bump = (k, n = 1) => { stats[k] = (stats[k] || 0) + n; };

  // ---- open and verify every capture
  const prov = {};
  const cama = {};
  for (const d of captureDirs(opts.sources.cama)) {
    const c = await openCapture(d, 'cama');
    const kind = Object.keys(CAMA_FILES).find((k) => c.files[CAMA_FILES[k]]);
    if (!kind) throw new Error(`${d}: a cama capture without a known master file`);
    if (cama[kind]) throw new Error(`two cama captures hold ${CAMA_FILES[kind]}`);
    cama[kind] = c;
  }
  if (!cama.secured) throw new Error('cama: no capture holds Secured_Master.zip');
  prov.cama = Object.fromEntries(Object.entries(cama).map(([k, c]) => [k, c.provenance]));
  const single = async (name) => {
    if (!opts.sources[name]) return null;
    const ds = captureDirs(opts.sources[name]);
    if (ds.length !== 1) throw new Error(`${name}: expected one capture folder, found ${ds.length}`);
    const c = await openCapture(ds[0], name);
    prov[name] = c.provenance;
    return c;
  };
  const sales = await single('sales-affidavits');
  const gis = await single('gis-parcels');
  const values = await single('gis-parcel-values');
  const points = await single('gis-address-points');
  const landc = await single('land-components');

  try {
    const outs = Array.from({ length: opts.buckets }, (_, i) => createWriteStream(path.join(tmp, `b${i}`)));
    const put = async (k, kind, row) => {
      const s = outs[bucketOf(k, opts.buckets)];
      if (!s.write(`${JSON.stringify([k, kind, row])}\n`)) await once(s, 'drain');
    };

    // 1. Secured Master (the anchor): selection by --parcels / --limit
    const selected = new Set();
    const situs = new Map(); // situs key -> [APN]
    const securedZip = path.join(cama.secured.dir, CAMA_FILES.secured);
    const members = zipEntries(securedZip).map((e) => e.name).filter((n) => /^Data\/Secured_Master_BK\d+\.txt$/.test(n)).sort();
    if (!members.length) throw new Error('Secured_Master.zip: no Data/Secured_Master_BK*.txt');
    let firstHead = null;
    for (const m of members) {
      for await (const { head, rec } of pipeRows(zipMemberStream(securedZip, m), m, { expectHeader: firstHead })) {
        firstHead ??= head;
        stats.secured_rows++;
        const o = toObj(head, rec);
        const k = str(o.FolioKey);
        if (!k) throw new Error(`${m}: row without FolioKey`);
        if (!selected.has(k)) {
          if (allow && !allow.has(k)) continue;
          if (opts.limit && selected.size >= opts.limit) continue;
          selected.add(k);
          const sk = situsKey(o);
          if (sk) { const l = situs.get(sk); if (l) l.push(k); else situs.set(sk, [k]); }
        } else bump('secured_rows_repeated_key');
        await put(k, 'secured', o);
      }
    }
    stats.parcels_selected = selected.size;

    // 2. the other CAMA masters
    if (cama.residential) {
      const z = path.join(cama.residential.dir, CAMA_FILES.residential);
      for await (const { head, rec } of pipeRows(zipMemberStream(z, 'Data/Residential_Master.txt'), 'Residential_Master.txt')) {
        bump('residential_rows');
        const o = toObj(head, rec); const k = str(o.ParcelNumber);
        if (!selected.has(k)) continue;
        bump('residential_rows_kept'); await put(k, 'residential', o);
      }
    }
    if (cama.commercial) {
      const z = path.join(cama.commercial.dir, CAMA_FILES.commercial);
      const head = COMMERCIAL_FIELDS.concat(Array.from({ length: COMMERCIAL_WIDTH - COMMERCIAL_FIELDS.length }, (_, i) => `c${i}`));
      // The file spec says "no header row"; this copy starts with a "Column 0|Column 1|..." placeholder line.
      const skipLine = (l, n) => { if (n === 1 && l.startsWith('Column 0|')) { bump('commercial_placeholder_header_lines'); return true; } return false; };
      for await (const { rec } of pipeRows(zipMemberStream(z, 'Data/Commercial_Master.txt'), 'Commercial_Master.txt', { header: head, skipLine })) {
        bump('commercial_rows');
        const o = commercialRecord(rec); const k = commercialApn(o.fields);
        if (!selected.has(k)) continue;
        bump('commercial_rows_kept'); await put(k, 'commercial', o);
      }
    }
    if (cama.apartment) {
      const z = path.join(cama.apartment.dir, CAMA_FILES.apartment);
      // One complex name holds a literal "|" ("NAME |" then the PUC): rejoined into the name when exactly that shape.
      const fixRow = (r, head) => (r.length === head.length + 1 && /^\d{4}$/.test(r[4]) && !/^\d{4}$/.test(r[3]) ? (bump('apartment_rows_pipe_in_name'), [...r.slice(0, 2), `${r[2]}|${r[3]}`, ...r.slice(4)]) : null);
      for await (const { head, rec } of pipeRows(zipMemberStream(z, 'Data/Apartment_Master.txt'), 'Apartment_Master.txt', { fixRow })) {
        bump('apartment_rows');
        const o = toObj(head, rec); const k = str(o.LeadParcel);
        if (!selected.has(k)) continue;
        bump('apartment_rows_kept'); await put(k, 'apartment', o);
      }
    }

    // 3. sales affidavits (a zip inside the zip)
    if (sales) {
      const inner = path.join(tmp, 'Sales_Affidavits.inner.zip');
      await pipeline(zipMemberStream(path.join(sales.dir, 'Sales_Affidavits.zip'), 'Sales_Affidavits.zip'), createWriteStream(inner));
      for await (const { head, rec } of pipeRows(zipMemberStream(inner, 'Data/Sales_Affidavits.txt'), 'Sales_Affidavits.txt')) {
        bump('affidavit_rows');
        const o = toObj(head, rec); const k = str(o.PARCELNUMBER);
        if (!selected.has(k)) continue;
        bump('affidavit_rows_kept'); await put(k, 'sales', o);
      }
      rmSync(inner, { force: true });
    }

    // 4. parcel polygons
    if (gis) {
      for await (const f of parcelFeatures(path.join(gis.dir, 'Parcels.zip'))) {
        bump('parcel_features');
        if (f.deleted) { bump('parcel_features_deleted'); continue; }
        const k = str(f.attributes.APN);
        if (!k || !selected.has(k)) continue;
        bump('parcel_features_kept'); await put(k, 'gis', f);
      }
    }

    // 5. 2026 values (Parcel_Data_View pages, one receipt per page)
    if (values) {
      const pages = values.receipt.files.map((f) => f.name).filter((n) => /^pages\/p-\d+\.json\.gz$/.test(n)).sort();
      for (const page of pages) {
        const pr = JSON.parse(readFileSync(path.join(values.dir, page.replace(/\.json\.gz$/, '.receipt.json')), 'utf8'));
        const doc = JSON.parse(await streamText(createReadStream(path.join(values.dir, page)).pipe(createGunzip()).setEncoding('utf8')));
        for (const feat of doc.features || []) {
          bump('parcel_value_rows');
          const k = str(feat.attributes && feat.attributes.APN);
          if (!k || !selected.has(k)) continue;
          bump('parcel_value_rows_kept');
          await put(k, 'values', { page, request: { method: pr.method || 'GET', url: pr.url }, attributes: feat.attributes });
        }
      }
    }

    // 6. county address points (joined on the situs address)
    if (points) {
      const urls = new Map(readFileSync(path.join(points.dir, 'receipts.ndjson'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).map((r) => [r.file, r.url]));
      const pages = points.receipt.files.map((f) => f.name).filter((n) => /^pages\/\d+\.json$/.test(n)).sort();
      for (const page of pages) {
        const url = urls.get(page);
        if (!url) throw new Error(`gis-address-points: no receipt line for ${page}`);
        const doc = JSON.parse(readFileSync(path.join(points.dir, page), 'utf8'));
        for (const feat of doc.features || []) {
          bump('address_points');
          const pk = pointKey(feat.attributes || {});
          const apns = pk && situs.get(pk);
          if (!apns) continue;
          for (const k of apns) { bump('address_point_matches'); await put(k, 'points', { page, request: { method: 'GET', url }, attributes: feat.attributes, geometry: feat.geometry ?? null }); }
        }
      }
    }
    // 7. land components (zoning, utilities)
    if (landc) {
      const z = path.join(landc.dir, 'Land_Components.zip');
      for await (const { head, rec } of pipeRows(zipMemberStream(z, 'Data/Land_Components.txt'), 'Land_Components.txt')) {
        bump('land_component_rows');
        const o = toObj(head, rec); const k = str(o.PARCELNUMBER);
        if (!selected.has(k)) continue;
        bump('land_component_rows_kept'); await put(k, 'land', o);
      }
    }
    await Promise.all(outs.map((s) => new Promise((res, rej) => s.end((e) => (e ? rej(e) : res())))));

    // 8. zips, bucket by bucket
    const capList = SOURCES.filter((n) => prov[n]).map((name) => ({ name, path: `captures/${name}.json` }));
    const securedReq = { method: 'GET', url: prov.cama.secured.request.url };
    const found = new Set();
    for (let i = 0; i < opts.buckets; i++) {
      const per = new Map();
      for (const line of readFileSync(path.join(tmp, `b${i}`), 'utf8').split('\n')) {
        if (!line) continue;
        const [k, kind, row] = JSON.parse(line);
        let g = per.get(k);
        if (!g) per.set(k, (g = { secured: [], residential: [], commercial: [], apartment: [], sales: [], gis: [], values: [], points: [], land: [] }));
        g[kind].push(row);
      }
      for (const pid of [...per.keys()].sort()) {
        const g = per.get(pid);
        if (!g.secured.length) throw new Error(`${pid}: rows without a Secured Master row`);
        found.add(pid);
        const { parcel, address, request } = seedFiles(g.secured[0], securedReq);
        const caps = {
          cama: { parcel_identifier: pid, source: prov.cama, records: { secured: g.secured, residential: g.residential, commercial: g.commercial, apartment: g.apartment } },
          'sales-affidavits': { parcel_identifier: pid, source: prov['sales-affidavits'], records: g.sales },
          'gis-parcels': { parcel_identifier: pid, source: prov['gis-parcels'], records: g.gis },
          'gis-parcel-values': { parcel_identifier: pid, source: prov['gis-parcel-values'], records: g.values },
          'gis-address-points': { parcel_identifier: pid, source: prov['gis-address-points'], match_key: situsKey(g.secured[0]), records: g.points },
          'land-components': { parcel_identifier: pid, source: prov['land-components'], records: g.land },
        };
        const zip = zipFiles([
          ['parcel.json', JSON.stringify(parcel)],
          ['address.json', JSON.stringify(address)],
          ['source_http_request.json', JSON.stringify(request)],
          ['captures.json', JSON.stringify({ captures: capList, provenance: Object.fromEntries(capList.map((c) => [c.name, prov[c.name]])) })],
          ...capList.map((c) => [c.path, JSON.stringify(caps[c.name])]),
        ]);
        writeFileSync(path.join(opts.out, `${pid}.zip`), zip);
        stats.parcels_written++; stats.bytes_written += zip.length;
      }
    }
    if (allow) stats.parcels_requested_not_in_secured_master = [...allow].filter((p) => !found.has(p)).sort();
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  stats.seconds = Math.round((Date.now() - started) / 100) / 10;
  return { county: 'maricopa-az', sources: prov, stats };
}

if (process.argv[1] === import.meta.filename) {
  const opts = parseArgs(process.argv.slice(2));
  const summary = await split(opts);
  writeFileSync(path.join(opts.out, 'split-summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
  console.log(JSON.stringify(summary.stats));
}
