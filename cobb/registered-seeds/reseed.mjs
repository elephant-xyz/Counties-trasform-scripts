#!/usr/bin/env node
// Page-capture counties: rewrite the Seed of each prepared parcel zip (`elephant-cli prepare` output) to the Seed the
// parcel was registered with in the published Atlas County group, so a re-run keeps every published property ID.
//
//   node cobb/registered-seeds/reseed.mjs --source parcels=<dir> --source registered-seeds=<dir> --out <dir>
//                                            [--geometry <page key> | --no-geometry] [--allow-missing <file>]
//                                            [--max-new N] [--parcels <file>] [--limit N] [--new-seeds]
//                                            [--source gis-taxassessorsdaily=<dir>]
//
// --source parcels=<dir>           the prepared zips (<parcel>.zip, a local copy of s3://elephant-oracle-prepare/
//                                  prepare/<st>/<county>/parcels/<date>/)
// --source registered-seeds=<dir>  the lookup (receipt.json + registered-seeds.ndjson.gz, build.py). Required:
//                                  without it the prepared Seeds would mint new property IDs. --new-seeds (tests only)
//                                  copies the prepared Seeds instead.
// --parcels                        only these parcels (first column of each line); --limit: the first N, sorted
// --geometry <key>                 also carry each parcel's published geometry (a lookup built with --geometry): added
//                                  to the JSON page capture (captures[0]) under <key> as {source, geometry: [...]},
//                                  the page's own text kept as it is. The county's data_extractor writes them. A
//                                  lookup with geometry needs --geometry or an explicit --no-geometry.
// --allow-missing <file>           published parcels (one per line) that may have no prepared zip. A full run stops
//                                  when a published parcel has no zip and is not listed (it would vanish from the
//                                  county). A relative path is read from the working folder, else from this folder.
// --max-new N                      at most N prepared parcels without a published Seed (default 0); more stops the run
// --source <layer>=<dir>           an ArcGIS layer capture (layer.mjs LAYERS: gis-taxassessorsdaily, the Tax Assessor's
//                                  daily parcel layer). A parcel the layer has rows for gains them as a capture of its
//                                  own, captures/<layer>.json ({source, features: [{page, attributes}]}, listed in
//                                  captures.json after the page); the page capture is not touched. The county's
//                                  data_extractor reads it.
// --out                            <out>/<parcel>.zip and <out>/split-summary.json, <out>/registered-not-in-prepared.txt
//
// Works as a Transform split (county-pipeline `split.splitter`: dir cobb/registered-seeds, entry reseed.mjs).
// Each zip keeps every member byte for byte except parcel.json and address.json (the registered Seed for a parcel in
// the lookup; the prepared Seed otherwise; either without request_identifier and source_http_request since lexicon
// #225, so the property CID is a new one), source_http_request.json (the Seed's request), captures.json (gains
// `seed`: {registered, property_cid of the Seed written, source}, and the layer captures) and, with --geometry, the page
// capture; a layer's rows are added as new members. The zips
// are read in parcel order alongside the lookup (it is sorted by parcel_identifier), so memory holds one lookup line
// at a time. Same inputs, same bytes.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { openRegisteredSeeds, registeredSeeds, chooseSeed, seedCid } from './seeds.mjs';
import { openLayer, layerCapture } from './layer.mjs';

// ---- zip (small, non-zip64 parcel zips) ----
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
    out.push([name, method === 8 ? inflateRawSync(raw) : Buffer.from(raw)]);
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

/** Adds `key: value` to a JSON object's text without touching the rest of it. */
export function addKey(text, key, value) {
  const page = JSON.parse(text);
  if (!page || typeof page !== 'object' || Array.isArray(page)) throw new Error('page capture is not a JSON object');
  if (key in page) throw new Error(`page capture already has ${key}`);
  const close = text.lastIndexOf('}');
  const body = text.slice(0, close).replace(/\s*$/, '');
  return `${body}${Object.keys(page).length ? ',' : ''}\n  ${JSON.stringify(key)}: ${JSON.stringify(value)}\n}${text.slice(close + 1)}`;
}

const bare = ({ source_http_request, request_identifier, ...fields }) => fields;

/** One prepared zip with its Seed (and geometry) replaced. Returns { files, chosen, preparedCid }. */
export function reseedZip(files, entry, { source, geometryKey, layers = [] } = {}) {
  const get = (name) => files.find(([n]) => n === name)?.[1];
  for (const name of ['parcel.json', 'address.json', 'captures.json']) if (!get(name)) throw new Error(`no ${name}`);
  const prepared = { parcel: JSON.parse(get('parcel.json')), address: JSON.parse(get('address.json')) };
  const preparedCid = seedCid(prepared.parcel, prepared.address);
  const chosen = chooseSeed(entry, prepared);
  const captures = JSON.parse(get('captures.json'));
  // lexicon #225: the Seed's request is source_http_request.json (a prepared zip may already have one)
  const request = chosen.parcel.source_http_request || (get('source_http_request.json') && JSON.parse(get('source_http_request.json')));
  if (!request) throw new Error('no source_http_request for the Seed');
  const parcel = bare(chosen.parcel); const address = bare(chosen.address);
  const added = [];
  for (const layer of layers) {
    const c = layerCapture(layer, String(prepared.parcel.parcel_identifier));
    if (!c) continue;
    if ((captures.captures || []).some((x) => x.name === c.name) || get(c.path)) throw new Error(`the zip already has a ${c.name} capture`);
    added.push(c);
  }
  const listed = [...(captures.captures || []), ...added.map(({ name, path: p }) => ({ name, path: p }))];
  const replace = {
    'parcel.json': JSON.stringify(parcel),
    'address.json': JSON.stringify(address),
    'captures.json': JSON.stringify({ ...captures, ...(added.length ? { captures: listed } : {}), seed: { registered: !!chosen.registered, property_cid: seedCid(parcel, address), ...(source ? { source } : {}) } }),
  };
  const geometry = (geometryKey && entry && entry.geometry) || [];
  if (geometry.length) {
    const page = (captures.captures || [])[0];
    if (!page || !/\.json$/i.test(page.path || '')) throw new Error('--geometry needs a JSON page capture');
    replace[page.path] = addKey(get(page.path).toString('utf8'), geometryKey, { source, geometry });
  }
  const out = files.filter(([n]) => n !== 'source_http_request.json').map(([n, b]) => [n, n in replace ? replace[n] : b]);
  out.splice(out.findIndex(([n]) => n === 'captures.json'), 0, ['source_http_request.json', JSON.stringify(request)]);
  for (const c of added) out.push([c.path, c.body]);
  return { files: out, chosen, preparedCid, geometry: geometry.length, layers: added.map((c) => c.name) };
}

/**
 * Known, harmless request_identifier differences: the only one is Bexar's GIS-layer Seed for a parcel whose GIS row
 * had no situs address, registered as "BCAD<account>-OID<GIS OBJECTID>" (11 parcels, e.g. BCAD1383590-OID699523), where
 * the prepared zip says "<account>". Checked only when the prepared parcel.json still has a request_identifier.
 */
export function sameRequest(stem, prepared, entry) {
  return String(prepared.request_identifier) === stem && new RegExp(`^BCAD${stem}-OID\\d+$`).test(String(entry.request_identifier));
}

function parseArgs(argv) {
  const a = { sources: {}, out: null, parcels: null, limit: Infinity, geometry: null, noGeometry: false, newSeeds: false, allowMissing: null, maxNew: 0 };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const v = () => { const x = argv[++i]; if (x === undefined) throw new Error(`${k} needs a value`); return x; };
    if (k === '--source') { const [n, ...d] = v().split('='); a.sources[n] = d.join('='); }
    else if (k === '--out') a.out = v();
    else if (k === '--parcels') a.parcels = v();
    else if (k === '--limit') a.limit = Number(v());
    else if (k === '--geometry') a.geometry = v();
    else if (k === '--no-geometry') a.noGeometry = true;
    else if (k === '--allow-missing') a.allowMissing = v();
    else if (k === '--max-new') { a.maxNew = Number(v()); if (!Number.isInteger(a.maxNew) || a.maxNew < 0) throw new Error('--max-new needs a whole number'); }
    else if (k === '--new-seeds') a.newSeeds = true;
    else if (k === '--buckets' || k === '--tmp') v(); // split options this tool does not need
    else throw new Error(`unknown argument ${k}`);
  }
  const unknown = Object.keys(a.sources).filter((n) => !['parcels', 'registered-seeds'].includes(n));
  a.layers = unknown; // checked by openLayer
  if (!a.sources.parcels || !a.out) throw new Error('usage: reseed.mjs --source parcels=<dir> --source registered-seeds=<dir> --out <dir> [--parcels f] [--limit N] [--geometry key]');
  if (a.geometry && a.noGeometry) throw new Error('--geometry and --no-geometry together');
  if (!a.sources['registered-seeds'] && !a.newSeeds) throw new Error('--source registered-seeds=<dir> is required (it keeps the published property IDs); --new-seeds only for tests');
  return a;
}

export async function main(argv) {
  const a = parseArgs(argv);
  const lookup = a.sources['registered-seeds'] ? openRegisteredSeeds(a.sources['registered-seeds']) : null;
  const source = lookup ? { ...lookup.receipt.source, sha256: lookup.receipt.files.find((f) => f.name === 'registered-seeds.ndjson.gz').sha256 } : null;
  if (a.geometry && lookup && !lookup.receipt.with_geometry) throw new Error('--geometry needs a lookup built with --geometry');
  if (lookup && lookup.receipt.with_geometry && !a.geometry && !a.noGeometry) {
    throw new Error('the lookup carries published geometry: pass --geometry <page key> (or --no-geometry to drop it)');
  }
  const layers = a.layers.map((n) => openLayer(n, a.sources[n]));
  const allowed = new Set();
  if (a.allowMissing) {
    const file = path.isAbsolute(a.allowMissing) || existsSync(a.allowMissing) ? a.allowMissing : path.join(import.meta.dirname, a.allowMissing);
    for (const l of readFileSync(file, 'utf8').split('\n')) if (l.trim()) allowed.add(l.split(/[\t, ]/)[0].trim());
  }
  let stems = readdirSync(a.sources.parcels).filter((f) => f.endsWith('.zip')).map((f) => f.slice(0, -4));
  if (a.parcels) {
    const want = new Set(readFileSync(a.parcels, 'utf8').split('\n').map((l) => l.split(/[\t, ]/)[0].trim()).filter(Boolean));
    stems = stems.filter((s) => want.has(s));
  }
  stems.sort();
  stems = stems.slice(0, a.limit);
  mkdirSync(a.out, { recursive: true });

  const it = lookup ? registeredSeeds(lookup.file) : null;
  let next = it ? (await it.next()).value : undefined;
  let last = '';
  const id = (e) => String(e.parcel_identifier);
  const advance = async () => {
    const id = String(next.parcel_identifier);
    if (id < last) throw new Error(`lookup is not sorted by parcel_identifier at ${id}`);
    last = id; next = (await it.next()).value;
  };
  const notInPrepared = [];
  const s = { zips: 0, seed_registered: 0, seed_new: 0, prepared_seed_already_registered: 0, geometry_parcels: 0, geometry_objects: 0 };
  const layerCount = Object.fromEntries(layers.map((l) => [l.name, { features: l.features, parcels_in_layer: l.rows.size, zips_with_rows: 0, source: l.source }]));
  for (const stem of stems) {
    while (next && id(next) < stem) { if (!a.parcels && a.limit === Infinity) notInPrepared.push(id(next)); await advance(); }
    let entry;
    if (next && id(next) === stem) { entry = next; await advance(); }
    if (next && id(next) === stem) throw new Error(`lookup has two Seeds for ${stem}`);
    const files = readZip(readFileSync(path.join(a.sources.parcels, `${stem}.zip`)));
    // The zip must be the parcel its name says, and name the same request as the published Seed.
    const prepared = JSON.parse(files.find(([n]) => n === 'parcel.json')?.[1] ?? 'null');
    if (!prepared || String(prepared.parcel_identifier) !== stem) throw new Error(`${stem}.zip: parcel.json is parcel ${prepared && prepared.parcel_identifier}`);
    if (entry && prepared.request_identifier != null && String(prepared.request_identifier) !== String(entry.request_identifier) && !sameRequest(stem, prepared, entry)) {
      throw new Error(`${stem}.zip: request_identifier ${prepared.request_identifier} is not the published ${entry.request_identifier}`);
    }
    const r = reseedZip(files, entry, { source, geometryKey: a.geometry, layers });
    for (const n of r.layers) layerCount[n].zips_with_rows++;
    writeFileSync(path.join(a.out, `${stem}.zip`), writeZip(r.files));
    s.zips++;
    if (r.chosen.registered) {
      s.seed_registered++;
      if (r.preparedCid === entry.property_cid) s.prepared_seed_already_registered++;
    } else s.seed_new++;
    if (r.geometry) { s.geometry_parcels++; s.geometry_objects += r.geometry; }
  }
  if (!a.parcels && a.limit === Infinity) while (next) { notInPrepared.push(id(next)); await advance(); }
  writeFileSync(path.join(a.out, 'registered-not-in-prepared.txt'), notInPrepared.map((x) => `${x}\n`).join(''));
  const summary = { ...s, registered_not_in_prepared: a.parcels || a.limit !== Infinity ? null : notInPrepared.length, allowed_missing: allowed.size, source,
    ...(layers.length ? { layers: layerCount } : {}) };
  writeFileSync(path.join(a.out, 'split-summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
  console.log(JSON.stringify(summary));
  const unexpected = notInPrepared.filter((x) => !allowed.has(x));
  if (unexpected.length) {
    throw new Error(`${unexpected.length} published parcels have no prepared zip and are not in --allow-missing (first: ${unexpected.slice(0, 5).join(', ')}; all in registered-not-in-prepared.txt)`);
  }
  if (lookup && s.seed_new > a.maxNew) throw new Error(`${s.seed_new} prepared parcels have no published Seed (--max-new ${a.maxNew}): they would get new property IDs`);
  return summary;
}

if (process.argv[1] === import.meta.filename) {
  main(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exit(1); });
}
