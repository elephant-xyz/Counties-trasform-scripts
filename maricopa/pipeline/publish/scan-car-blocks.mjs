#!/usr/bin/env node
// Block sizes of one or more CAR files, without loading them: a walk over the section lengths
// (varint length, CID, block bytes), reading only each section's first bytes.
//
// Why: Filebase refuses to import an archive that holds a block above 2 MiB (2,097,152 bytes).
// A block's size here is its own bytes (the section less its CID), the size its CID commits to.
//
// Usage: node repair/scan-car-blocks.mjs <car>... [--json] [--dump <dir>]
//   prints per file: blocks, blocks over 1 MiB, blocks over 2 MiB, the largest block (bytes, CID
//   and offset). Exit 1 when any file holds a block over 2 MiB, 2 on a malformed file.
//   --dump <dir> also writes every block over 2 MiB to <dir>/<cid>.bin (for looking at one).
// As a module: scanCar(file, { limit, onOver }) -> { blocks, over_1mib, over_limit, largest, ... }.
import { openSync, readSync, closeSync, fstatSync, writeFileSync, mkdirSync } from 'node:fs';

export const MIB = 1 << 20;
export const BLOCK_LIMIT = 2 * MIB; // 2,097,152

const B32 = 'abcdefghijklmnopqrstuvwxyz234567';
const base32 = (bytes) => { let out = 'b', bits = 0, v = 0; for (const x of bytes) { v = (v << 8) | x; bits += 8; while (bits >= 5) { out += B32[(v >>> (bits - 5)) & 31]; bits -= 5; } } if (bits) out += B32[(v << (5 - bits)) & 31]; return out; };

export function scanCar(file, { limit = BLOCK_LIMIT, onOver = null, keep = 20 } = {}) {
  const fd = openSync(file, 'r');
  try {
    const size = fstatSync(fd).size;
    const WIN = 4 * MIB; const buf = Buffer.allocUnsafe(WIN); let bufAt = 0, bufLen = 0;
    // at least `n` bytes at `pos` (or all that remain), as [buffer, index]
    const at = (pos, n) => {
      if (pos < bufAt || pos + n > bufAt + bufLen) { bufAt = pos; bufLen = readSync(fd, buf, 0, WIN, pos); }
      return pos - bufAt;
    };
    const varint = (pos) => { // -> [value, bytes]
      const i = at(pos, 10); let v = 0, mul = 1;
      for (let k = 0; k < 10; k++) { if (i + k >= bufLen) throw new Error(`${file}: truncated at ${pos}`); const b = buf[i + k]; v += (b & 0x7f) * mul; if (b < 0x80) return [v, k + 1]; mul *= 128; }
      throw new Error(`${file}: bad varint at ${pos}`);
    };
    const cidLen = (pos) => {
      const i = at(pos, 2);
      if (buf[i] === 0x12 && buf[i + 1] === 0x20) return 34; // CIDv0
      let n = 0; const [, a] = varint(pos); n += a; const [, b] = varint(pos + n); n += b; // version, codec
      const [, c] = varint(pos + n); n += c; const [dl, d] = varint(pos + n); return n + d + dl; // hash code, digest length, digest
    };
    let pos = 0, end = size, version = 1;
    // CARv2: an 11-byte pragma, then a 40-byte header giving where the CARv1 payload sits
    const p = at(0, 51);
    if (buf.subarray(p, p + 11).equals(Buffer.from('0aa16776657273696f6e02', 'hex'))) {
      version = 2; pos = Number(buf.readBigUInt64LE(p + 27)); end = pos + Number(buf.readBigUInt64LE(p + 35));
    }
    const [hl, hb] = varint(pos); pos += hb + hl;
    const r = { file, car_version: version, file_bytes: size, limit, blocks: 0, over_1mib: 0, over_limit: 0, largest: null, over: [] };
    while (pos < end) {
      const [len, lb] = varint(pos); const cl = cidLen(pos + lb); const bytes = len - cl;
      if (len === 0 || bytes < 0 || pos + lb + len > end) throw new Error(`${file}: malformed section at ${pos}`);
      r.blocks++;
      if (bytes > MIB) r.over_1mib++;
      if (bytes > limit || !r.largest || bytes > r.largest.bytes) {
        const i = at(pos + lb, cl); const info = { bytes, cid: base32(buf.subarray(i, i + cl)), offset: pos + lb + cl };
        if (!r.largest || bytes > r.largest.bytes) r.largest = info;
        if (bytes > limit) {
          r.over_limit++; if (r.over.length < keep) r.over.push(info);
          if (onOver) { const b = Buffer.allocUnsafe(bytes); readSync(fd, b, 0, bytes, info.offset); onOver(info, b); }
        }
      }
      pos += lb + len;
    }
    return r;
  } finally { closeSync(fd); }
}

if (import.meta.filename === process.argv[1] || process.argv[1]?.endsWith('/scan-car-blocks.mjs')) {
  const a = process.argv.slice(2);
  const json = a.includes('--json');
  const dump = a.includes('--dump') ? a[a.indexOf('--dump') + 1] : null;
  const files = a.filter((x, i) => !x.startsWith('--') && a[i - 1] !== '--dump');
  if (!files.length) { console.error('usage: node repair/scan-car-blocks.mjs <car>... [--json] [--dump <dir>]'); process.exit(2); }
  if (dump) mkdirSync(dump, { recursive: true });
  let bad = 0;
  for (const f of files) {
    let r;
    try { r = scanCar(f, { onOver: dump ? (info, b) => writeFileSync(`${dump}/${info.cid}.bin`, b) : null }); }
    catch (e) { console.error(e.message); process.exit(2); }
    if (r.over_limit) bad++;
    if (json) console.log(JSON.stringify(r));
    else console.log(`${f}: ${r.blocks} blocks, ${r.over_1mib} over 1 MiB, ${r.over_limit} over 2 MiB, largest ${r.largest?.bytes ?? 0} bytes (${r.largest?.cid ?? '-'})${r.over_limit ? '  OVER THE 2 MiB BLOCK LIMIT' : ''}`);
  }
  process.exit(bad ? 1 : 0);
}
