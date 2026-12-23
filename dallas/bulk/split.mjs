#!/usr/bin/env node
// Dallas County, TX (dallas-tx): raw DCAD, Tax Office and GIS files -> one `elephant-cli package` input zip per account.
//
//   node dallas/bulk/split.mjs --source cama=<dir> --source tax-roll=<dir> [--source gis-address-points=<dir>]
//        --out <dir> [--parcels <file>] [--limit N] [--buckets N] [--tmp <dir>]
//
// --source cama=<dir>               local copy of s3://elephant-oracle-prepare/prepare/tx/dallas/cama/bulk/: one folder
//                                   per capture (receipt.json + the DCAD zip it lists). The DCAD 2026 current roll is
//                                   the anchor (one zip per non-BPP account of it); the certified 2022-2026 rolls and
//                                   the 2027 preliminary roll add that account's ACCOUNT_INFO / ACCOUNT_APPRL_YEAR rows.
//                                   Captures holding no DCAD roll zip (DataProducts.html) are skipped.
// --source tax-roll=<dir>           local copy of .../tax-roll/bulk/ (the Tax Office TRW file trwfile.<n>.zip)
// --source gis-address-points=<dir> optional, local copy of .../gis-address-points/bulk/ (City of Dallas parcel
//                                   lookups: DallasTaxParcels features carrying ACCT)
// --out     folder for <ACCOUNT_NUM>.zip (17-character DCAD account, letters occur)
// --parcels optional newline-delimited account allowlist; --limit N keeps the first N anchor accounts (file order)
//
// Every archived file is checked against its receipt's sha256 before it is read. Each zip holds the Seed (parcel.json,
// address.json: handler.js seedFiles on the anchor's ACCOUNT_INFO row; since lexicon #225 without request fields, so
// the property CID is a new one), source_http_request.json (the Seed's request),
// captures.json (provenance of every capture) and one captures/<source>.json per source:
//   { parcel_identifier, source, records } with every row exactly as in the file (CSV header -> field text; TRW
//   fixed-width layout field -> text; GIS feature attributes as returned).
//
// Memory stays bounded: each file is streamed once (zip member inflate + lines) into hash buckets on disk, then the
// zips are written bucket by bucket. No dependencies beyond Node 22.
import { createReadStream, createWriteStream, existsSync, mkdirSync, mkdtempSync, openSync, readSync, closeSync, fstatSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createGunzip, createInflateRaw } from 'node:zlib';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import os from 'node:os';
import path from 'node:path';
import { seedFiles, dcadRequest, plainRequest, ANCHOR_ROLL, rollKey, TRW_FIELDS } from './handler.js';
import { zipFiles } from './zip.mjs';

// DCAD tables kept per roll: the anchor keeps every table; the other rolls the two tables the handler reads.
const ANCHOR_TABLES = ['ACCOUNT_INFO', 'ACCOUNT_APPRL_YEAR', 'LAND', 'RES_DETAIL', 'RES_ADDL', 'COM_DETAIL', 'MULTI_OWNER', 'TAXABLE_OBJECT',
  'ACCOUNT_TIF', 'ACCT_EXEMPT_VALUE', 'APPLIED_STD_EXEMPT', 'ABATEMENT_EXEMPT', 'TOTAL_EXEMPTION', 'FREEPORT_EXEMPTION'];
const OTHER_TABLES = ['ACCOUNT_INFO', 'ACCOUNT_APPRL_YEAR'];

// ------------------------------------------------------------------ captures and receipts
function sha256File(file) {
  return new Promise((resolve, reject) => {
    const h = createHash('sha256');
    createReadStream(file).on('data', (d) => h.update(d)).on('end', () => resolve(h.digest('hex'))).on('error', reject);
  });
}

/** Capture folders (each holding receipt.json) at or directly under dir. */
export function captureDirs(dir) {
  if (existsSync(path.join(dir, 'receipt.json'))) return [dir];
  const subs = readdirSync(dir).sort().map((n) => path.join(dir, n)).filter((p) => statSync(p).isDirectory());
  const out = [];
  for (const s of subs) {
    if (existsSync(path.join(s, 'receipt.json'))) out.push(s);
    else out.push(...captureDirs(s).filter((d) => d !== s));
  }
  return out;
}

/** Verifies every file of a capture against its receipt; returns { dir, receipt, files }. */
export async function openCapture(dir, source) {
  const receipt = JSON.parse(readFileSync(path.join(dir, 'receipt.json'), 'utf8'));
  if (receipt.source !== source) throw new Error(`${dir}: receipt is for source ${receipt.source}, not ${source}`);
  const files = {};
  for (const f of receipt.files) {
    const p = path.join(dir, f.name);
    if (!existsSync(p)) throw new Error(`${p}: listed in the receipt but missing`);
    const sha = await sha256File(p);
    if (sha !== f.sha256) throw new Error(`${p}: sha256 ${sha} is not the receipt's ${f.sha256}`);
    files[f.name] = { bytes: f.bytes, sha256: f.sha256 };
  }
  return { dir, receipt, files };
}

const prepareKey = (r) => `prepare/${r.state}/${r.county}/${r.source}/${r.kind}/${r.captureId}/`;

// ------------------------------------------------------------------ zip members (no dependencies)
/** Central directory of a zip file: [{ name, method, csize, size, offset }]. Zip64 sizes are read when present. */
export function zipEntries(file) {
  const fd = openSync(file, 'r');
  try {
    const size = fstatSync(fd).size;
    const tail = Buffer.alloc(Math.min(size, 65557 + 20));
    readSync(fd, tail, 0, tail.length, size - tail.length);
    let e = -1;
    for (let i = tail.length - 22; i >= 0; i--) if (tail.readUInt32LE(i) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error(`${file}: no end of central directory`);
    let count = tail.readUInt16LE(e + 10), cdSize = tail.readUInt32LE(e + 12), cdOff = tail.readUInt32LE(e + 16);
    if (cdOff === 0xffffffff || count === 0xffff) {
      const loc = e - 20;
      if (tail.readUInt32LE(loc) !== 0x07064b50) throw new Error(`${file}: zip64 locator missing`);
      const z64 = Buffer.alloc(56);
      readSync(fd, z64, 0, 56, Number(tail.readBigUInt64LE(loc + 8)));
      count = Number(z64.readBigUInt64LE(32)); cdSize = Number(z64.readBigUInt64LE(40)); cdOff = Number(z64.readBigUInt64LE(48));
    }
    const cd = Buffer.alloc(cdSize);
    readSync(fd, cd, 0, cdSize, cdOff);
    const out = [];
    for (let p = 0, n = 0; n < count; n++) {
      if (cd.readUInt32LE(p) !== 0x02014b50) throw new Error(`${file}: bad central directory entry`);
      const method = cd.readUInt16LE(p + 10);
      let csize = cd.readUInt32LE(p + 20), usize = cd.readUInt32LE(p + 24);
      const nlen = cd.readUInt16LE(p + 28), xlen = cd.readUInt16LE(p + 30), clen = cd.readUInt16LE(p + 32);
      let offset = cd.readUInt32LE(p + 42);
      const name = cd.toString('latin1', p + 46, p + 46 + nlen);
      // zip64 extra field
      for (let x = p + 46 + nlen; x < p + 46 + nlen + xlen;) {
        const id = cd.readUInt16LE(x), len = cd.readUInt16LE(x + 2);
        if (id === 1) {
          let q = x + 4;
          if (usize === 0xffffffff) { usize = Number(cd.readBigUInt64LE(q)); q += 8; }
          if (csize === 0xffffffff) { csize = Number(cd.readBigUInt64LE(q)); q += 8; }
          if (offset === 0xffffffff) { offset = Number(cd.readBigUInt64LE(q)); q += 8; }
        }
        x += 4 + len;
      }
      out.push({ name, method, csize, size: usize, offset });
      p += 46 + nlen + xlen + clen;
    }
    return out;
  } finally { closeSync(fd); }
}

/** A readable stream of one zip member's bytes. */
export function memberStream(file, entry) {
  const fd = openSync(file, 'r');
  const h = Buffer.alloc(30);
  readSync(fd, h, 0, 30, entry.offset);
  closeSync(fd);
  if (h.readUInt32LE(0) !== 0x04034b50) throw new Error(`${file}: bad local header for ${entry.name}`);
  const start = entry.offset + 30 + h.readUInt16LE(26) + h.readUInt16LE(28);
  const raw = createReadStream(file, { start, end: start + entry.csize - 1 });
  if (entry.method === 0) return raw;
  if (entry.method !== 8) throw new Error(`${file}: ${entry.name} uses compression method ${entry.method}`);
  return raw.pipe(createInflateRaw());
}

async function* lines(stream) {
  stream.setEncoding('latin1');
  const rl = createInterface({ input: stream, crlfDelay: Infinity });
  for await (const l of rl) yield l;
}

/** DCAD CSV: every field double quoted, "" inside a field is a quote. A field may hold a line break: joined back. */
export function parseCsvLine(line) {
  const out = []; let i = 0; const n = line.length;
  while (i <= n) {
    if (line[i] === '"') {
      let s = ''; i++;
      for (;;) {
        const q = line.indexOf('"', i);
        if (q < 0) return null; // open quote: the record continues on the next line
        s += line.slice(i, q);
        if (line[q + 1] === '"') { s += '"'; i = q + 2; continue; }
        i = q + 1; break;
      }
      out.push(s);
      if (i < n && line[i] !== ',') throw new Error(`CSV: text after a closing quote at ${i}`);
      i++;
    } else {
      const c = line.indexOf(',', i);
      if (c < 0) { out.push(line.slice(i)); break; }
      out.push(line.slice(i, c)); i = c + 1;
      if (i === n) { out.push(''); break; }
    }
  }
  return out;
}

async function* csvRows(stream, name) {
  let head = null, buf = null, n = 0;
  for await (const l of lines(stream)) {
    n++;
    const text = buf == null ? l : `${buf}\n${l}`;
    const r = parseCsvLine(text);
    if (r == null) { buf = text; continue; }
    buf = null;
    if (!head) { head = r; continue; }
    if (r.length === 1 && r[0] === '') continue;
    if (r.length !== head.length) throw new Error(`${name} line ${n}: ${r.length} fields, expected ${head.length}`);
    const o = {};
    for (let i = 0; i < head.length; i++) o[head[i]] = r[i];
    yield o;
  }
  if (buf != null) throw new Error(`${name}: unterminated quoted field at the end`);
}

/** TRW fixed-width line -> { field: text } by the TRW layout (trwfile_layout.txt), untrimmed. */
export function trwRow(line) {
  const o = {};
  for (const [name, start, len] of TRW_FIELDS) o[name] = line.slice(start - 1, start - 1 + len);
  return o;
}

// ------------------------------------------------------------------ options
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
  if (!a.sources.cama || !a.sources['tax-roll'] || !a.out) throw new Error('usage: split.mjs --source cama=<dir> --source tax-roll=<dir> [--source gis-address-points=<dir>] --out <dir> [--parcels <file>] [--limit N]');
  for (const n of Object.keys(a.sources)) if (!['cama', 'tax-roll', 'gis-address-points'].includes(n)) throw new Error(`unknown source ${n}`);
  if (a.limit != null && !(a.limit > 0)) throw new Error('--limit must be a positive number');
  return a;
}

const bucketOf = (k, n) => createHash('md5').update(k).digest().readUInt32BE(0) % n;

// ------------------------------------------------------------------ split
export async function split(opts) {
  const started = Date.now();
  const allow = opts.parcels ? new Set(readFileSync(opts.parcels, 'utf8').split(/\r?\n/).map((s) => s.trim()).filter(Boolean)) : null;
  const stats = { anchor_accounts: 0, anchor_bpp_skipped: 0, accounts_selected: 0, rows: {}, parcels_written: 0, bytes_written: 0 };
  const bump = (k, n = 1) => { stats.rows[k] = (stats.rows[k] || 0) + n; };

  // DCAD rolls
  const rolls = [];
  for (const d of captureDirs(opts.sources.cama)) {
    const cap = await openCapture(d, 'cama');
    const zipName = Object.keys(cap.files).find((n) => /^DCAD\d{4}_(CURRENT|CERTIFIED_\d{8})\.zip$/i.test(n));
    if (!zipName) continue; // DataProducts.html (the download page) carries no roll
    rolls.push({ key: rollKey(zipName), zip: path.join(d, zipName), cap, provenance: {
      request: dcadRequest(cap.receipt.request.url), captured_at: cap.receipt.capturedAt, archived_at: cap.receipt.archivedAt,
      prepare_key: prepareKey(cap.receipt), file: zipName, sha256: cap.files[zipName].sha256 } });
  }
  rolls.sort((x, y) => (x.key < y.key ? -1 : 1));
  const anchor = rolls.find((r) => r.key === ANCHOR_ROLL);
  if (!anchor) throw new Error(`no ${ANCHOR_ROLL} capture under ${opts.sources.cama}`);
  // Tax Office TRW
  const trwCaps = captureDirs(opts.sources['tax-roll']);
  if (trwCaps.length !== 1) throw new Error(`tax-roll: expected one capture, found ${trwCaps.length}`);
  const trwCap = await openCapture(trwCaps[0], 'tax-roll');
  const trwZip = Object.keys(trwCap.files).find((n) => /^trwfile\.\d+\.zip$/.test(n));
  if (!trwZip) throw new Error('tax-roll: the receipt lists no trwfile.<n>.zip');
  const trwProv = { request: plainRequest(trwCap.receipt.request.url), captured_at: trwCap.receipt.capturedAt, archived_at: trwCap.receipt.archivedAt,
    prepare_key: prepareKey(trwCap.receipt), file: trwZip, sha256: trwCap.files[trwZip].sha256 };
  // GIS (optional)
  const gisCaps = opts.sources['gis-address-points'] ? captureDirs(opts.sources['gis-address-points']) : [];
  const gisOpened = [];
  for (const d of gisCaps) gisOpened.push(await openCapture(d, 'gis-address-points'));

  mkdirSync(opts.out, { recursive: true });
  const tmp = mkdtempSync(path.join(opts.tmp || os.tmpdir(), 'dallas-split-'));
  try {
    const outs = Array.from({ length: opts.buckets }, (_, i) => createWriteStream(path.join(tmp, `b${i}`)));
    const put = async (k, src, part, row) => {
      const s = outs[bucketOf(k, opts.buckets)];
      if (!s.write(`${JSON.stringify([k, src, part, row])}\n`)) await once(s, 'drain');
    };
    const entriesOf = (zip) => zipEntries(zip).filter((e) => /\.csv$/i.test(e.name));
    const tableOf = (e) => path.basename(e.name).replace(/\.csv$/i, '').toUpperCase();

    // 1. the anchor's ACCOUNT_INFO picks the accounts (real property: DIVISION_CD other than BPP)
    const selected = new Set();
    const aEntries = entriesOf(anchor.zip);
    const infoE = aEntries.find((e) => tableOf(e) === 'ACCOUNT_INFO');
    if (!infoE) throw new Error(`${anchor.zip}: no ACCOUNT_INFO.CSV`);
    for await (const o of csvRows(memberStream(anchor.zip, infoE), `${anchor.key}/ACCOUNT_INFO`)) {
      if (o.DIVISION_CD === 'BPP') { stats.anchor_bpp_skipped++; continue; }
      stats.anchor_accounts++;
      const k = o.ACCOUNT_NUM;
      if (allow && !allow.has(k)) continue;
      if (opts.limit && selected.size >= opts.limit) continue;
      if (selected.has(k)) throw new Error(`${anchor.key}: account ${k} has two ACCOUNT_INFO rows`);
      selected.add(k);
      await put(k, 'cama', `${anchor.key}/ACCOUNT_INFO`, o); bump(`${anchor.key}/ACCOUNT_INFO`);
    }
    stats.accounts_selected = selected.size;

    // 2. the other tables of the anchor, then the other rolls
    for (const roll of rolls) {
      const want = roll === anchor ? ANCHOR_TABLES : OTHER_TABLES;
      for (const e of entriesOf(roll.zip)) {
        const t = tableOf(e);
        if (!want.includes(t) || (roll === anchor && t === 'ACCOUNT_INFO')) continue;
        for await (const o of csvRows(memberStream(roll.zip, e), `${roll.key}/${t}`)) {
          const k = o.ACCOUNT_NUM;
          if (k == null) throw new Error(`${roll.key}/${t}: no ACCOUNT_NUM column`);
          if (!selected.has(k)) continue;
          await put(k, 'cama', `${roll.key}/${t}`, o); bump(`${roll.key}/${t}`);
        }
      }
    }

    // 3. TRW: every row (all years) of the selected accounts
    const trwE = zipEntries(path.join(trwCap.dir, trwZip)).find((e) => /\/flat404\./.test(e.name));
    if (!trwE) throw new Error(`${trwZip}: no flat404 member`);
    trwProv.member = trwE.name;
    for await (const l of lines(memberStream(path.join(trwCap.dir, trwZip), trwE))) {
      if (!l) continue;
      const k = l.slice(0, 34).trim();
      if (!selected.has(k)) continue;
      await put(k, 'tax-roll', 'trw', trwRow(l)); bump('trw');
    }

    // 4. GIS parcel lookups (DallasTaxParcels features carrying ACCT)
    const gisProv = [];
    for (const g of gisOpened) {
      gisProv.push({ captured_at: g.receipt.capturedAt, archived_at: g.receipt.archivedAt, prepare_key: prepareKey(g.receipt), tool: g.receipt.tool, notes: g.receipt.notes });
      for (const name of Object.keys(g.files).filter((n) => /^pts_\d+\.jsonl\.gz$/.test(n)).sort()) {
        for await (const l of lines(createReadStream(path.join(g.dir, name)).pipe(createGunzip()))) {
          if (!l) continue;
          const d = JSON.parse(l);
          for (const f of d.features || []) {
            const k = f.attributes && f.attributes.ACCT;
            if (!k || !selected.has(k)) continue;
            await put(k, 'gis-address-points', 'parcel_features', { ...f.attributes, _file: name, _capture: g.receipt.captureId }); bump('gis_parcel_features');
          }
        }
      }
    }
    await Promise.all(outs.map((s) => new Promise((res, rej) => s.end((e) => (e ? rej(e) : res())))));

    // 5. zips, bucket by bucket
    const camaSource = { rolls: Object.fromEntries(rolls.map((r) => [r.key, r.provenance])), anchor: ANCHOR_ROLL };
    const found = new Set();
    for (let i = 0; i < opts.buckets; i++) {
      const per = new Map();
      for (const line of readFileSync(path.join(tmp, `b${i}`), 'utf8').split('\n')) {
        if (!line) continue;
        const [k, src, part, row] = JSON.parse(line);
        let g = per.get(k);
        if (!g) per.set(k, (g = { cama: {}, 'tax-roll': { trw: [] }, 'gis-address-points': { parcel_features: [] } }));
        if (src === 'cama') {
          const [roll, table] = part.split('/');
          ((g.cama[roll] ||= {})[table] ||= []).push(row);
        } else g[src][part].push(row);
      }
      for (const pid of [...per.keys()].sort()) {
        const g = per.get(pid);
        const info = g.cama[ANCHOR_ROLL] && g.cama[ANCHOR_ROLL].ACCOUNT_INFO;
        if (!info || info.length !== 1) throw new Error(`account ${pid}: ${info ? info.length : 0} anchor ACCOUNT_INFO rows`);
        found.add(pid);
        const { parcel, address, request } = seedFiles(info[0], anchor.provenance.request);
        const captures = [{ name: 'cama', path: 'captures/cama.json' }, { name: 'tax-roll', path: 'captures/tax-roll.json' }];
        const files = [
          ['parcel.json', JSON.stringify(parcel)],
          ['address.json', JSON.stringify(address)],
          ['source_http_request.json', JSON.stringify(request)],
          null,
          ['captures/cama.json', JSON.stringify({ parcel_identifier: pid, source: camaSource, records: g.cama })],
          ['captures/tax-roll.json', JSON.stringify({ parcel_identifier: pid, source: trwProv, records: g['tax-roll'] })],
        ];
        if (gisOpened.length) {
          captures.push({ name: 'gis-address-points', path: 'captures/gis-address-points.json' });
          files.push(['captures/gis-address-points.json', JSON.stringify({ parcel_identifier: pid, source: gisProv, records: g['gis-address-points'] })]);
        }
        files[3] = ['captures.json', JSON.stringify({ captures, provenance: { cama: camaSource, 'tax-roll': trwProv, ...(gisOpened.length ? { 'gis-address-points': gisProv } : {}) } })];
        const zip = zipFiles(files);
        writeFileSync(path.join(opts.out, `${pid}.zip`), zip);
        stats.parcels_written++; stats.bytes_written += zip.length;
      }
    }
    if (allow) stats.parcels_requested_not_in_roll = [...allow].filter((p) => !found.has(p)).sort();
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  stats.seconds = Math.round((Date.now() - started) / 100) / 10;
  return { county: 'dallas-tx', rolls: rolls.map((r) => r.key), stats };
}

if (process.argv[1] === import.meta.filename) {
  const opts = parseArgs(process.argv.slice(2));
  const summary = await split(opts);
  writeFileSync(path.join(opts.out, 'split-summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
  console.log(JSON.stringify(summary.stats));
}
