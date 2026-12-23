#!/usr/bin/env node
// Compare the block CIDs of two CARv1 files and report the largest block of the second (Filebase refuses blocks over 2 MiB).
// Usage: node --max-old-space-size=16384 compare-car-blocks.mjs <old.car> <new.car>
import { openSync, readSync, fstatSync } from 'node:fs';
function* blocks(file) {
  const fd = openSync(file, 'r'); const size = fstatSync(fd).size; const CH = 64 * 1024 * 1024; let buf = Buffer.alloc(0), pos = 0, o = 0;
  const fill = (need) => { while (buf.length - o < need && pos < size) { const b = Buffer.alloc(Math.min(CH, size - pos)); readSync(fd, b, 0, b.length, pos); pos += b.length; buf = Buffer.concat([buf.subarray(o), b]); o = 0; } return buf.length - o >= need; };
  const varint = () => { let x = 0, s = 0; for (;;) { if (!fill(1)) return -1; const b = buf[o++]; x += (b & 0x7f) * 2 ** s; if (!(b & 0x80)) return x; s += 7; } };
  const hl = varint(); fill(hl); o += hl;
  for (;;) { const len = varint(); if (len < 0) break; if (!fill(len)) throw new Error('truncated CAR'); yield [buf.subarray(o, o + 36).toString('latin1'), buf.subarray(o + 36, o + len), len]; o += len; }
}
const kind = (d) => { const h = d.subarray(0, 14).toString(); return h.startsWith('{"entities":') ? 'packed_group' : h.startsWith('{"properties":') ? 'county_index' : 'other'; };
const [a, b] = process.argv.slice(2); const old = new Map(); let nOld = 0;
for (const [c, d] of blocks(a)) { old.set(c, kind(d)); nOld++; }
let nNew = 0, max = 0, over1m = 0, over2m = 0; const added = {}; 
for (const [c, d, len] of blocks(b)) { nNew++; if (len > max) max = len; if (len > 1048576) over1m++; if (len > 2097152) over2m++; if (old.has(c)) old.delete(c); else { const k = kind(d); added[k] = (added[k] ?? 0) + 1; } }
const gone = {}; for (const k of old.values()) gone[k] = (gone[k] ?? 0) + 1;
console.log(JSON.stringify({ old_blocks: nOld, new_blocks: nNew, old_blocks_not_in_new: gone, new_blocks_not_in_old: added, largest_block_bytes_new: max, blocks_over_1MiB: over1m, blocks_over_2MiB: over2m }, null, 1));
