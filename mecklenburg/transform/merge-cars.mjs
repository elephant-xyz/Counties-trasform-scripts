#!/usr/bin/env node
// Merge shard archives written by `elephant-cli hash --linked` (disjoint, name-ordered property ranges)
// into one county archive: every data block is copied byte for byte; only the county index (root +
// shards of at most 5000 properties, in property order) is rebuilt, in the exact form the CLI writes.
// The index builder is proven separately (--prove) by reproducing the root CID of a CLI-written archive.
// Usage: node merge-cars.mjs --out <car> <shard.car:rootCid> ...      |   node merge-cars.mjs --prove <car> <rootCid>
import { openSync, readSync, writeSync, closeSync, fstatSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { openCars, digestOf } from './carlib.mjs';
const canon = (v) => (v === null || typeof v !== 'object' ? JSON.stringify(v) : Array.isArray(v) ? `[${v.map(canon).join(',')}]` : `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`);
const A32 = 'abcdefghijklmnopqrstuvwxyz234567';
const PREFIX = Buffer.from([0x01, 0xa9, 0x02, 0x12, 0x20]);
const enc32 = (b) => { let out = 'b', bits = 0, v = 0; for (const x of b) { v = (v << 8) | x; bits += 8; while (bits >= 5) { bits -= 5; out += A32[(v >> bits) & 31]; } v &= (1 << bits) - 1; } if (bits) out += A32[(v << (5 - bits)) & 31]; return out; };
const cidOf = (buf) => enc32(Buffer.concat([PREFIX, createHash('sha256').update(buf).digest()]));
const varint = (n) => { const o = []; while (n >= 0x80) { o.push((n % 128) | 0x80); n = Math.floor(n / 128); } o.push(n); return Buffer.from(o); };
const rv = (buf, pos) => { let x = 0, s = 0, b; do { b = buf[pos++]; x += (b & 0x7f) * 2 ** s; s += 7; } while (b & 0x80); return [x, pos]; };
export function buildIndex(entries, label = 'CountyIndex') {
  const shards = []; for (let i = 0; i < entries.length; i += 5000) { const text = canon({ properties: entries.slice(i, i + 5000) }); shards.push({ cid: cidOf(Buffer.from(text)), text }); }
  const text = canon({ label, properties: entries.length, shards: shards.map((s) => ({ '/': s.cid })), version: 1 });
  return { root: { cid: cidOf(Buffer.from(text)), text }, shards };
}
const entriesOf = (car, rootCid) => { const root = JSON.parse(car.get(rootCid)); const e = []; const idx = [rootCid]; for (const s of root.shards) { idx.push(s['/']); for (const p of JSON.parse(car.get(s['/'])).properties) e.push(p); } return { root, entries: e, indexCids: idx }; };
const args = process.argv.slice(2);
if (args[0] === '--prove') {
  const car = openCars([args[1]], Number(args[3] ?? 4_000_000)); const { root, entries } = entriesOf(car, args[2]); const b = buildIndex(entries, root.label);
  console.log(JSON.stringify({ archive_root: args[2], rebuilt_root: b.root.cid, identical: b.root.cid === args[2], properties: entries.length, shards: b.shards.length, root_keys: Object.keys(root) })); process.exit(b.root.cid === args[2] ? 0 : 1);
}
const out = args[args.indexOf('--out') + 1]; const inputs = args.filter((a) => /\.car:b[a-z2-7]+$/.test(a)).map((a) => { const i = a.lastIndexOf(':'); return { path: a.slice(0, i), root: a.slice(i + 1) }; });
const car = openCars(inputs.map((x) => x.path), 48_000_000);
const all = []; const skip = new Set(); let label = 'CountyIndex';
for (const x of inputs) { const { root, entries, indexCids } = entriesOf(car, x.root); label = root.label; for (const e of entries) all.push(e); for (const c of indexCids) skip.add(Buffer.from(digestOf(c)).toString('hex')); }
// --drop <file of property CIDs>: withdraw those properties; their own blocks (everything linked from their
// seed root and data-group roots) are not copied. `validate` on the result proves no orphan and no missing block.
let dropped = 0;
if (args.includes('--drop')) { const { readFileSync } = await import('node:fs'); const drop = new Set(readFileSync(args[args.indexOf('--drop') + 1], 'utf8').split('\n').map((l) => l.trim().split(/\s+/).pop()).filter((x) => x && x.startsWith('b')));
  const LINK = /\{"\/":"(b[a-z2-7]{40,})"\}/g; const kept = [];
  for (const e of all) { if (!drop.has(e.property_cid['/'])) { kept.push(e); continue; } dropped++; const todo = [e.property_cid['/'], ...Object.values(e.data_groups).map((l) => l['/'])]; const seen = new Set();
    while (todo.length) { const c = todo.pop(); if (seen.has(c)) continue; seen.add(c); const b = car.get(c); if (!b) continue; skip.add(Buffer.from(digestOf(c)).toString('hex')); for (const m of b.toString('utf8').matchAll(LINK)) todo.push(m[1]); } }
  if (dropped !== drop.size) throw new Error(`asked to drop ${drop.size} properties, found ${dropped}`); all.length = 0; for (const e of kept) all.push(e); }
// --replace: a property that appears again in a later input replaces its earlier entry. The earlier entry's own
// blocks are not copied, except those the replacing entry still uses (seed root, address, parcel).
let replaced = 0;
if (args.includes('--replace')) { const LINK2 = /\{"\/":"(b[a-z2-7]{40,})"\}/g; const last = new Map(); all.forEach((e, i) => last.set(e.property_cid['/'], i));
  const reach = (e) => { const todo = [e.property_cid['/'], ...Object.values(e.data_groups).map((l) => l['/'])]; const seen = new Set(); while (todo.length) { const c = todo.pop(); if (seen.has(c)) continue; const b = car.get(c); if (!b) continue; seen.add(c); for (const m of b.toString('utf8').matchAll(LINK2)) todo.push(m[1]); } return seen; };
  const kept = []; all.forEach((e, i) => { const j = last.get(e.property_cid['/']); if (j === i) { kept.push(e); return; } replaced++; const now = reach(all[j]); for (const c of reach(e)) if (!now.has(c)) skip.add(Buffer.from(digestOf(c)).toString('hex')); });
  all.length = 0; for (const e of kept) all.push(e); }
const seenP = new Set(all.map((e) => e.property_cid['/'])); if (seenP.size !== all.length) throw new Error('a property appears in more than one shard archive');
// property order of the merged index = the order one hash run gives: by property (parcel) name
if (args.includes('--order')) { const { readFileSync } = await import('node:fs'); const nameOf = new Map(readFileSync(args[args.indexOf('--order') + 1], 'utf8').split('\n').filter(Boolean).map((l) => { const [name, pcid] = l.split(/\s+/); return [pcid, name]; }));
  for (const e of all) if (!nameOf.has(e.property_cid['/'])) throw new Error(`no name for property ${e.property_cid['/']}`);
  const cmp = (a, b) => { const x = Buffer.from(nameOf.get(a.property_cid['/'])), y = Buffer.from(nameOf.get(b.property_cid['/'])); return Buffer.compare(x, y); }; all.sort(cmp); }
const idx = buildIndex(all, label);
const fd = openSync(out, 'w'); const rootBytes = Buffer.concat([PREFIX, Buffer.from(digestOf(idx.root.cid))]);
const header = Buffer.concat([Buffer.from([0xa2, 0x65]), Buffer.from('roots'), Buffer.from([0x81, 0xd8, 0x2a, 0x58, 0x26, 0x00]), rootBytes, Buffer.from([0x67]), Buffer.from('version'), Buffer.from([0x01])]);
const put = (cidStr, text) => { const d = Buffer.from(text); const c = Buffer.concat([PREFIX, Buffer.from(digestOf(cidStr))]); writeSync(fd, Buffer.concat([varint(c.length + d.length), c, d])); };
const partialPath = args.includes('--partial') ? args[args.indexOf('--partial') + 1] : null; const partialFrom = args.includes('--partial-from') ? args[args.indexOf('--partial-from') + 1] : null;
// --partial: a second, small CAR with the same root and index plus only the blocks copied from --partial-from
// (the new properties). Importing it pins the whole DAG when every other block is already held by the node.
const pfd = partialPath ? openSync(partialPath, 'w') : null;
writeSync(fd, Buffer.concat([varint(header.length), header])); put(idx.root.cid, idx.root.text); for (const s of idx.shards) put(s.cid, s.text);
if (pfd != null) { const sec = (cidStr, text) => { const d = Buffer.from(text); const c = Buffer.concat([PREFIX, Buffer.from(digestOf(cidStr))]); return Buffer.concat([varint(c.length + d.length), c, d]); }; writeSync(pfd, Buffer.concat([varint(header.length), header, sec(idx.root.cid, idx.root.text), ...idx.shards.map((s) => sec(s.cid, s.text))])); }
// copy data blocks, each once (exact 128-bit key on the sha-256 digest)
let cap = 1 << 26; const k1 = new BigUint64Array(cap), k2 = new BigUint64Array(cap), used = new Uint8Array(cap); let blocks = 1 + idx.shards.length, dup = 0;
const seen = (buf, off) => { const a = buf.readBigUInt64LE(off), b = buf.readBigUInt64LE(off + 8); let h = Number(a & BigInt(cap - 1)); while (used[h]) { if (k1[h] === a && k2[h] === b) return true; h = (h + 1) & (cap - 1); } used[h] = 1; k1[h] = a; k2[h] = b; return false; };
const CH = 256 << 20;
for (const x of inputs) { const inFd = openSync(x.path, 'r'); const size = fstatSync(inFd).size; let buf = Buffer.alloc(CH), start = 0, len = readSync(inFd, buf, 0, CH, 0), pos = 0;
  const ensure = (n) => { if (pos + n <= len) return true; const abs = start + pos; if (abs + n > size) return false; if (n > buf.length) buf = Buffer.alloc(n * 2); start = abs; pos = 0; len = readSync(inFd, buf, 0, buf.length, abs); return len >= n; };
  ensure(16); let [hl, p0] = rv(buf, pos); pos = p0 + hl; const outParts = []; let outLen = 0; const flush = () => { if (outLen) { const b = Buffer.concat(outParts); writeSync(fd, b); if (pfd != null && x.path === partialFrom) writeSync(pfd, b); outParts.length = 0; outLen = 0; } };
  while (start + pos < size) { ensure(Math.min(10, size - start - pos)); const [sl, p1] = rv(buf, pos); const head = p1 - pos; if (!ensure(head + sl)) throw new Error(`truncated ${x.path}`);
    const dOff = pos + head + 5; // CIDv1 dag-json sha2-256: 01 a9 02 12 20 + digest
    if (buf[pos + head] !== 1 || buf[pos + head + 3] !== 0x12) throw new Error(`unexpected CID form in ${x.path}`);
    if (!skip.has(buf.toString('hex', dOff, dOff + 32))) { if (seen(buf, dOff)) dup++; else { outParts.push(Buffer.from(buf.subarray(pos, pos + head + sl))); outLen += head + sl; blocks++; if (outLen > 64 << 20) flush(); } }
    pos += head + sl; }
  flush(); closeSync(inFd); }
closeSync(fd); if (pfd != null) closeSync(pfd);
console.log(`CAR written: ${out} (${blocks} blocks, root ${idx.root.cid})`); console.log(JSON.stringify({ properties: all.length, shards: idx.shards.length, blocks, duplicate_blocks_across_inputs: dup, inputs: inputs.length, dropped_properties: dropped, replaced_properties: replaced }));
