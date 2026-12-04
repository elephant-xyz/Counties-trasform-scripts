#!/usr/bin/env node
// Split a county's bulk sources into one `elephant-cli package` input zip per parcel. Generic: what a source
// looks like is described in bulk/sources/<type>.json, which sources a county uses in bulk/counties/<county>.json.
//
//   node bulk/split.mjs --county bulk/counties/<county>.json --source <name>=<dir> [--source <name>=<dir> ...]
//                       --out <dir> [--parcels <file>] [--buckets 64]
//
// --source  a local copy of the source's Oracle prepare archive folder (receipt.json and the files it lists),
//           for every source the county config names.
// --parcels only these parcel IDs (first column of each line); default every parcel of the anchor source.
// --out     <out>/<parcel>.zip per parcel and <out>/split-summary.json.
//
// A source type says: the container (one member of a zip, an ArcGIS page archive, a plain file), the record format
// (text lines, ArcGIS features, JSON lines), how to read the parcel ID from a record, which records belong to a
// parcel, and what to take from the file name (a file date, a tax year). Records are kept as they are: a text line
// verbatim, a feature as {attributes, geometry, request}. The county's anchor source is the parcel list; a record
// of another source for a parcel the anchor does not have is counted, not written. The anchor's type names the
// step that writes the Seed (parcel.json, address.json); that step is the same code the handler runs.
//
// Each zip: parcel.json, address.json, captures.json, captures/recipe.json (the county's handler steps and each
// source's fields), and captures/<source>.json ({parcel_identifier, source, records}) per source. Every archived
// file is checked against its receipt's sha256 before it is read. Grouping goes through hash buckets on disk, so
// no source has to be sorted and memory holds one bucket at a time. Same inputs, same bytes.
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, mkdirSync, readFileSync, writeFileSync, rmSync, openSync, readSync, closeSync, fstatSync, existsSync } from 'node:fs';
import { once } from 'node:events';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { createGunzip, createInflateRaw, gunzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { zipFiles } from './zip.mjs';
import { MEASURES, SEED_STEPS } from './handler.js';

const HERE = import.meta.dirname;

// ---- containers ----
function zipEntries(file) {
  const fd = openSync(file, 'r');
  try {
    const size = fstatSync(fd).size;
    const tail = Buffer.alloc(Math.min(size, 65557));
    readSync(fd, tail, 0, tail.length, size - tail.length);
    const eocd = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    if (eocd < 0) throw new Error(`${file}: not a zip`);
    let count = tail.readUInt16LE(eocd + 10); let cdSize = tail.readUInt32LE(eocd + 12); let cdOffset = tail.readUInt32LE(eocd + 16);
    if (cdOffset === 0xffffffff || count === 0xffff) {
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
      for (let x = p + 46 + nlen; x < p + 46 + nlen + xlen;) { // zip64 extra field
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
function memberStream(zipPath, member) {
  if (member.csize === 0) return null;
  const raw = createReadStream(zipPath, { start: member.dataStart, end: member.dataStart + member.csize - 1 });
  if (member.method === 8) return raw.pipe(createInflateRaw());
  if (member.method === 0) return raw;
  throw new Error(`${zipPath}: ${member.name} uses compression method ${member.method}`);
}
// text lines; a CRLF file gives one line per record
const lines = (stream) => (stream ? createInterface({ input: stream, crlfDelay: Infinity }) : []);
function sha256File(file) {
  return new Promise((resolve, reject) => {
    const h = createHash('sha256');
    createReadStream(file).on('data', (d) => h.update(d)).on('end', () => resolve(h.digest('hex'))).on('error', reject);
  });
}

// One archive folder: {source (provenance and meta), records (async iterable)}
export async function openSource(dir, type) {
  const receipt = JSON.parse(readFileSync(path.join(dir, 'receipt.json'), 'utf8'));
  for (const f of receipt.files) {
    const sha = await sha256File(path.join(dir, f.name));
    if (sha !== f.sha256) throw new Error(`${path.join(dir, f.name)}: sha256 ${sha} is not the receipt's ${f.sha256}`);
  }
  const source = { type: type.type, request: receipt.request, captured_at: receipt.capturedAt,
    archive: `prepare/${receipt.state}/${receipt.county}/${receipt.source}/${receipt.kind}/${receipt.captureId}/` };
  const c = type.container;
  let name; let records;
  if (c.kind === 'zip-member') {
    const zip = receipt.files.find((f) => /\.zip$/i.test(f.name));
    if (!zip) throw new Error(`${dir}: the receipt lists no zip`);
    const members = zipEntries(path.join(dir, zip.name)).filter((e) => new RegExp(c.member, 'i').test(e.name));
    if (members.length !== 1) throw new Error(`${zip.name}: ${members.length} members match ${c.member}`);
    name = members[0].name;
    Object.assign(source, { file: zip.name, sha256: zip.sha256, member: name });
    records = lines(memberStream(path.join(dir, zip.name), members[0]));
  } else if (c.kind === 'file') {
    const f = receipt.files.find((x) => new RegExp(c.name, 'i').test(x.name));
    if (!f) throw new Error(`${dir}: the receipt lists no file matching ${c.name}`);
    name = f.name; Object.assign(source, { file: f.name, sha256: f.sha256 });
    const s = createReadStream(path.join(dir, f.name));
    const text = lines(/\.gz$/.test(f.name) ? s.pipe(createGunzip()) : s);
    records = type.format.kind === 'ndjson' ? (async function* () { for await (const l of text) if (l.trim()) yield JSON.parse(l); })() : text;
  } else if (c.kind === 'arcgis-pages') {
    // Oracle's ArcGIS page archive: manifest.jsonl (per page: its request and file) and pages/*.json.gz (the answers)
    const manifest = readFileSync(path.join(dir, 'manifest.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
      .sort((a, b) => (a.oid_start ?? 0) - (b.oid_start ?? 0));
    Object.assign(source, { file: 'manifest.jsonl', pages: manifest.length });
    records = (async function* () {
      for (const page of manifest) {
        const body = JSON.parse(gunzipSync(readFileSync(path.join(dir, page.file))).toString('utf8'));
        if (body.error) throw new Error(`${page.file}: the page holds an error`);
        for (const f of body.features || []) yield { attributes: f.attributes, geometry: f.geometry ?? null, request: page.source_http_request };
      }
    })();
  } else throw new Error(`unknown container ${c.kind}`);
  for (const [k, m] of Object.entries(type.meta || {})) {
    const hit = new RegExp(m.pattern, 'i').exec(name || '');
    if (!hit) throw new Error(`${name}: no ${k} in the name (${m.pattern})`);
    source[k] = m.order ? m.order.map((i) => hit[i]).join('-') : Number(hit[1]) + (m.add || 0);
  }
  return { source, records };
}

// ---- records ----
const fill = (template, attrs) => template.replace(/\{(\w+)\}/g, (_, k) => String(attrs[k]));
// The parcel ID of one record, or null for a record that is not a parcel record.
export function keyOf(type, record) {
  const p = type.parcel; const rows = type.rows || {};
  const fmt = type.format.kind;
  if (fmt === 'lines') {
    if (rows.match && !new RegExp(rows.match).test(record)) return null;
    if (p.kind === 'fixed') return record.length >= p.end ? record.slice(p.start, p.end).trim() || null : null;
    if (p.kind === 'delimited') { const f = record.split(p.delimiter); return f.length > p.index ? f[p.index] : null; }
  }
  if (fmt === 'arcgis-features') {
    const a = record.attributes || {};
    if (rows.attribute_truthy && !a[rows.attribute_truthy]) return null;
    const v = a[p.name] == null ? '' : String(a[p.name]).replace(/\s+/g, ' ').trim();
    return v || (p.otherwise ? fill(p.otherwise, a) : null);
  }
  if (fmt === 'ndjson') return record[p.name] ?? null;
  throw new Error(`${type.type}: parcel ${p.kind} does not apply to ${fmt}`);
}
const bucketOf = (key, n) => { let h = 0x811c9dc5; for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h % n; };

export const loadType = (name) => JSON.parse(readFileSync(path.join(HERE, 'sources', `${name}.json`), 'utf8'));

export async function split({ county, sources, out, parcels = null, buckets = 64, types: given = {}, log = () => {} }) {
  const cfg = typeof county === 'string' ? JSON.parse(readFileSync(county, 'utf8')) : county;
  const names = Object.keys(cfg.sources);
  for (const n of names) if (!sources[n]) throw new Error(`no --source given for ${n}`);
  if (!cfg.sources[cfg.anchor]) throw new Error(`anchor ${cfg.anchor} is not one of the sources`);
  const types = Object.fromEntries(names.map((n) => [n, given[cfg.sources[n].type] || loadType(cfg.sources[n].type)]));
  const seedStep = SEED_STEPS[types[cfg.anchor].seed];
  if (!seedStep) throw new Error(`anchor type ${types[cfg.anchor].type} names no seed step the handler has`);
  mkdirSync(out, { recursive: true });
  const tmp = path.join(out, '.buckets'); rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true });
  const started = Date.now();
  const stats = { parcels_written: 0, bytes_written: 0, records: {} };
  const provenance = {};
  const measure = MEASURES[cfg.handler.base.step];
  const evidence = measure ? measure.start() : null; const measured = new Set();
  // pass 1: every source's records into hash buckets by parcel ID, in source order
  for (const n of names) {
    const { source, records } = await openSource(sources[n], types[n]);
    const where = cfg.sources[n].where || {};
    provenance[n] = source;
    const st = stats.records[n] = { read: 0, kept: 0, not_a_parcel_record: 0, not_this_county: 0, other_parcels: 0 };
    const files = Array.from({ length: buckets }, (_, i) => createWriteStream(path.join(tmp, `${n}.${i}`)));
    for await (const record of records) {
      st.read++;
      const key = keyOf(types[n], record);
      if (key === null) { st.not_a_parcel_record++; continue; }
      if (where.attribute_equals && Object.entries(where.attribute_equals).some(([k, v]) => record.attributes?.[k] !== v)) { st.not_this_county++; continue; }
      // county-wide settings are measured over every parcel of the anchor (first record each), not only the ones written
      if (n === cfg.anchor && measure && !measured.has(key)) { measured.add(key); measure.add(evidence, record); }
      if (parcels && !parcels.has(key)) { st.other_parcels++; continue; }
      st.kept++;
      const w = files[bucketOf(key, buckets)];
      if (!w.write(`${JSON.stringify([key, record])}\n`)) await once(w, 'drain');
    }
    await Promise.all(files.map((w) => new Promise((r) => w.end(r))));
    log(`${n}: ${st.kept} of ${st.read} records kept`);
  }
  // pass 2: per bucket, each anchor parcel with every source's records
  const handlerCfg = measure ? { ...cfg.handler, base: measure.apply(cfg.handler.base, evidence) } : cfg.handler;
  const recipe = { county: cfg.county, handler: handlerCfg,
    sources: Object.fromEntries(names.map((n) => [n, { type: types[n].type, fields: types[n].fields || null }])) };
  const found = new Set(); let orphans = 0;
  const readBucket = (n, i) => {
    const m = new Map(); const f = path.join(tmp, `${n}.${i}`);
    if (!existsSync(f)) return m;
    for (const line of readFileSync(f, 'utf8').split('\n')) {
      if (!line) continue;
      const [k, rec] = JSON.parse(line);
      (m.get(k) ?? m.set(k, []).get(k)).push(rec);
    }
    return m;
  };
  for (let i = 0; i < buckets; i++) {
    const per = Object.fromEntries(names.map((n) => [n, readBucket(n, i)]));
    for (const n of names) if (n !== cfg.anchor) for (const k of per[n].keys()) if (!per[cfg.anchor].has(k)) orphans++;
    for (const pid of [...per[cfg.anchor].keys()].sort()) {
      found.add(pid);
      const { parcel, address } = seedStep(per[cfg.anchor].get(pid), pid, handlerCfg.base);
      const captures = [{ name: 'recipe', path: 'captures/recipe.json' }];
      const body = [['captures/recipe.json', JSON.stringify(recipe)]];
      for (const n of names) {
        captures.push({ name: n, path: `captures/${n}.json` });
        body.push([`captures/${n}.json`, JSON.stringify({ parcel_identifier: pid, source: provenance[n], records: per[n].get(pid) || [] })]);
      }
      const zip = zipFiles([['parcel.json', JSON.stringify(parcel)], ['address.json', JSON.stringify(address)],
        ['captures.json', JSON.stringify({ captures })], ...body]);
      writeFileSync(path.join(out, `${pid.replace(/[^A-Za-z0-9._-]/g, '_')}.zip`), zip);
      stats.parcels_written++; stats.bytes_written += zip.length;
    }
  }
  rmSync(tmp, { recursive: true, force: true });
  stats.parcels_of_other_sources_not_in_anchor = orphans;
  if (parcels) stats.parcels_requested_not_in_anchor = [...parcels].filter((p) => !found.has(p)).sort();
  stats.seconds = Math.round((Date.now() - started) / 100) / 10;
  const summary = { county: cfg.county, sources: provenance, handler: handlerCfg, stats };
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
  if (!a.county || !a.out) {
    console.error('usage: node bulk/split.mjs --county <county.json> --source <name>=<dir> ... --out <dir> [--parcels <file>] [--buckets N]');
    process.exit(2);
  }
  const parcels = a.parcels ? new Set(readFileSync(a.parcels, 'utf8').split('\n').map((l) => l.split('\t')[0].trim()).filter(Boolean)) : null;
  const summary = await split({ county: a.county, sources: a.source, out: a.out, parcels, buckets: Number(a.buckets || 64), log: (m) => console.error(m) });
  console.log(JSON.stringify(summary.stats));
}
