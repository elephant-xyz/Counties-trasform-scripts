#!/usr/bin/env node
/**
 * Transport-only repair for `elephant-cli upload <tables-dir>` against Filebase.
 *
 * Filebase's Kubo RPC `dag/import` now rejects a CAR that does not itself hold every block its
 * DAG links to ("the CAR is missing blocks its DAG requires"), even when those blocks are
 * already pinned in the same bucket. `export-tables` writes `tables.car` as one CountyTables
 * index block that links each Parquet part and the county archive root, so the CLI's import of
 * it always fails there after the parts were added.
 *
 * This writes one self-contained CAR for that import, copying bytes only:
 *   header + index block  verbatim from <tables-dir>/tables.car (root = the tables root)
 *   each Parquet part     as one raw block; its sha256 must give the CID the index records
 *   the county archive    every block section verbatim from the archive CAR (header dropped)
 * Every block's sha256 is checked against its CID before writing. No CID changes; nothing is
 * re-encoded. A part up to 256 KiB is one raw block; a larger part is written as the UnixFS DAG
 * `ipfs add --cid-version=1 --raw-leaves --chunker=size-262144` builds (raw leaves, balanced dag-pb
 * file nodes, at most 174 links each), and its root must equal the CID the index records.
 *
 * Usage: node bundle-tables-car.mjs --tables <tables-dir> --archive <county-group.car> --out <file.car>
 * Prints one JSON summary line.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, all) => (v.startsWith("--") ? [...a, [v.slice(2), all[i + 1]]] : a), []));
for (const k of ["tables", "archive", "out"]) if (!args[k]) throw new Error(`--${k} is required`);

const B32 = "abcdefghijklmnopqrstuvwxyz234567";
const base32 = (bytes) => { let bits = 0, value = 0, out = "b"; for (const byte of bytes) { value = (value << 8) | byte; bits += 8; while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; } } if (bits > 0) out += B32[(value << (5 - bits)) & 31]; return out; };
const varint = (n) => { const out = []; do { let b = n & 0x7f; n = Math.floor(n / 128); if (n) b |= 0x80; out.push(b); } while (n); return Buffer.from(out); };
const sha256 = (b) => createHash("sha256").update(b).digest();

/** UnixFS file DAG as Kubo's add --cid-version=1 --raw-leaves --chunker=size-262144 builds it. */
const CHUNK = 262144, LINKS = 174;
const cidOf = (codec, data) => Buffer.concat([Buffer.from([0x01, codec, 0x12, 0x20]), sha256(data)]);
const field = (key, payload) => Buffer.concat([Buffer.from([key]), varint(payload.length), payload]);
function unixfsBlocks(bytes) {
  const blocks = [];
  let nodes = [];
  for (let at = 0; at < bytes.length || (at === 0 && !nodes.length); at += CHUNK) {
    const data = bytes.subarray(at, Math.min(at + CHUNK, bytes.length));
    const cidBytes = cidOf(0x55, data);
    blocks.push({ cid: base32(cidBytes), cidBytes, data });
    nodes.push({ cidBytes, fileBytes: data.length, dagBytes: data.length });
    if (!bytes.length) break;
  }
  while (nodes.length > 1) {
    const next = [];
    for (let i = 0; i < nodes.length; i += LINKS) {
      const kids = nodes.slice(i, i + LINKS);
      const fileBytes = kids.reduce((t, c) => t + c.fileBytes, 0);
      const unixfs = Buffer.concat([Buffer.from([0x08, 0x02, 0x18]), varint(fileBytes), ...kids.map((c) => Buffer.concat([Buffer.from([0x20]), varint(c.fileBytes)]))]);
      const links = kids.map((c) => field(0x12, Buffer.concat([field(0x0a, c.cidBytes), field(0x12, Buffer.alloc(0)), Buffer.from([0x18]), varint(c.dagBytes)])));
      const data = Buffer.concat([...links, field(0x0a, unixfs)]);
      const cidBytes = cidOf(0x70, data);
      blocks.push({ cid: base32(cidBytes), cidBytes, data });
      next.push({ cidBytes, fileBytes, dagBytes: data.length + kids.reduce((t, c) => t + c.dagBytes, 0) });
    }
    nodes = next;
  }
  return { root: base32(nodes[0].cidBytes), blocks };
}

/** Parse a CARv1: header bytes and each block section (bytes verbatim) with its CID and data. */
function readCar(file) {
  const buf = readFileSync(file);
  if (buf[0] === 0x0a && buf.subarray(1, 11).toString("latin1").includes("version")) throw new Error(`${file} is CARv2; expected CARv1`);
  let o = 0;
  const vi = () => { let x = 0, s = 0, c; do { c = buf[o++]; x += (c & 0x7f) * 2 ** s; s += 7; } while (c & 0x80); return x; };
  const headerLen = vi(); o += headerLen; const header = buf.subarray(0, o);
  const blocks = [];
  while (o < buf.length) {
    const sectionStart = o; const len = vi(); const end = o + len; const cidStart = o;
    const version = vi(); if (version !== 1) throw new Error(`${file}: CIDv${version} block`);
    vi(); const mhCode = vi(); const mhLen = vi(); const digest = buf.subarray(o, o + mhLen); o += mhLen;
    const cidBytes = buf.subarray(cidStart, o); const data = buf.subarray(o, end);
    if (mhCode !== 0x12 || mhLen !== 32) throw new Error(`${file}: block hash 0x${mhCode.toString(16)} is not sha2-256`);
    if (!sha256(data).equals(digest)) throw new Error(`${file}: block ${base32(cidBytes)} does not hash to its CID`);
    blocks.push({ cid: base32(cidBytes), section: buf.subarray(sectionStart, end), data });
    o = end;
  }
  return { header, blocks };
}

const tablesCar = readCar(join(args.tables, "tables.car"));
if (tablesCar.blocks.length !== 1) throw new Error("tables.car must hold exactly the CountyTables block");
const indexBlock = tablesCar.blocks[0];
const index = JSON.parse(indexBlock.data.toString("utf8"));
if (index.label !== "CountyTables") throw new Error("tables.car root is not a CountyTables block");

const sections = [tablesCar.header, indexBlock.section];
const seen = new Set([indexBlock.cid]);
let partCount = 0, partBlocks = 0;
for (const [table, entry] of Object.entries(index.tables)) {
  for (const [at, part] of entry.parts.entries()) {
    const bytes = readFileSync(join(args.tables, table, `part-${String(at).padStart(5, "0")}.parquet`));
    if (bytes.length !== part.bytes) throw new Error(`${table} part ${at}: ${bytes.length} bytes, index records ${part.bytes}`);
    const { root, blocks } = unixfsBlocks(bytes);
    if (root !== part.cid["/"]) throw new Error(`${table} part ${at}: UnixFS gives ${root}, index records ${part.cid["/"]}`);
    if (seen.has(root)) continue;
    partCount++;
    for (const b of blocks) {
      if (seen.has(b.cid)) continue;
      seen.add(b.cid); partBlocks++;
      sections.push(varint(b.cidBytes.length + b.data.length), b.cidBytes, b.data);
    }
  }
}

const archive = readCar(args.archive);
let archiveBlocks = 0;
for (const b of archive.blocks) { if (seen.has(b.cid)) continue; seen.add(b.cid); archiveBlocks++; sections.push(b.section); }
if (!seen.has(index.county_root["/"])) throw new Error(`the archive does not hold the county root ${index.county_root["/"]}`);

const out = Buffer.concat(sections);
writeFileSync(args.out, out);
console.log(JSON.stringify({ out: args.out, tablesRoot: indexBlock.cid, countyRoot: index.county_root["/"], parts: partCount, partBlocks, archiveBlocks, blocks: seen.size, bytes: out.length }));
