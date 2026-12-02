// Minimal CARv1 reader and dag-json CID helpers (no dependencies).
import fs from 'node:fs';
import crypto from 'node:crypto';

const B32 = 'abcdefghijklmnopqrstuvwxyz234567';
export function b32(bytes) {
  let bits = 0, val = 0, out = '';
  for (const b of bytes) {
    val = (val << 8) | b; bits += 8;
    while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
}
function varint(buf, pos) {
  let x = 0, s = 0, b;
  do { b = buf[pos++]; x += (b & 0x7f) * 2 ** s; s += 7; } while (b & 0x80);
  return [x, pos];
}
function encVarint(n) {
  const o = [];
  while (n >= 0x80) { o.push((n & 0x7f) | 0x80); n = Math.floor(n / 128); }
  o.push(n); return o;
}
export function cidOf(bytes, codec = 0x0129) {
  const d = crypto.createHash('sha256').update(bytes).digest();
  const pre = Buffer.from([...encVarint(1), ...encVarint(codec), 0x12, 0x20]);
  return 'b' + b32(Buffer.concat([pre, d]));
}
// canonical JSON (sorted keys, no whitespace) as the CLI writes it
export function canon(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  const ks = Object.keys(v).sort((a, b) => (Buffer.compare(Buffer.from(a), Buffer.from(b))));
  return '{' + ks.filter(k => v[k] !== undefined).map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
}
export function jsonCid(obj) { return cidOf(Buffer.from(canon(obj))); }

// Iterate blocks of a CARv1 file: yields [cidString, Buffer]
export function* carBlocks(path) {
  const buf = fs.readFileSync(path);
  let [hl, p] = varint(buf, 0);
  p += hl;
  while (p < buf.length) {
    let len; [len, p] = varint(buf, p);
    const start = p, end = p + len;
    // CID v1
    let q = p, ver, codec, mh, ml;
    [ver, q] = varint(buf, q);
    [codec, q] = varint(buf, q);
    [mh, q] = varint(buf, q);
    [ml, q] = varint(buf, q);
    q += ml;
    const cid = 'b' + b32(buf.subarray(start, q));
    yield [cid, buf.subarray(q, end), codec];
    p = end;
  }
}
