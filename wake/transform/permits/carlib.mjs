// Minimal CARv1 reader (no dependencies): streams sections, returns CID strings (base32 'b' for v1,
// base58btc for v0) and block bytes. Enough for dag-json archives written by elephant-cli.
import { openSync, readSync, fstatSync, closeSync } from 'node:fs';

const B32 = 'abcdefghijklmnopqrstuvwxyz234567';
export function base32(bytes) {
  let out = '', bits = 0, val = 0;
  for (const b of bytes) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
}
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function base58(bytes) {
  let n = 0n; for (const b of bytes) n = n * 256n + BigInt(b);
  let s = ''; while (n > 0n) { s = B58[Number(n % 58n)] + s; n /= 58n; }
  for (const b of bytes) { if (b === 0) s = '1' + s; else break; }
  return s;
}
function varint(buf, pos) { let x = 0, s = 0, b; do { b = buf[pos++]; x += (b & 0x7f) * 2 ** s; s += 7; } while (b & 0x80); return [x, pos]; }
export function cidString(bytes) { return bytes[0] === 0x12 && bytes[1] === 0x20 && bytes.length === 34 ? base58(bytes) : 'b' + base32(bytes); }
/** Length of the CID at buf[pos..]. */
function cidLen(buf, pos) {
  if (buf[pos] === 0x12 && buf[pos + 1] === 0x20) return 34;
  let p = pos; let v; [v, p] = varint(buf, p); [v, p] = varint(buf, p); [v, p] = varint(buf, p); let len; [len, p] = varint(buf, p); return p + len - pos;
}
/** Multihash digest bytes (hex) of a CID string's bytes, for codec-independent comparison. */
export function digestHex(cidBytes) {
  if (cidBytes[0] === 0x12 && cidBytes[1] === 0x20) return Buffer.from(cidBytes.subarray(2)).toString('hex');
  let p = 0, v; [v, p] = varint(cidBytes, p); [v, p] = varint(cidBytes, p); [v, p] = varint(cidBytes, p); let len; [len, p] = varint(cidBytes, p);
  return Buffer.from(cidBytes.subarray(p, p + len)).toString('hex');
}

/** Iterate blocks: yields { cid, cidBytes, data } (data is a Buffer copy). */
export function* readCar(path, chunk = 1 << 24) {
  const fd = openSync(path, 'r'); const size = fstatSync(fd).size;
  let buf = Buffer.alloc(0), filePos = 0;
  const need = (n) => { while (buf.length < n && filePos < size) { const b = Buffer.alloc(Math.min(chunk, size - filePos)); const r = readSync(fd, b, 0, b.length, filePos); filePos += r; buf = Buffer.concat([buf, b.subarray(0, r)]); } return buf.length >= n; };
  need(16); let [hl, p] = varint(buf, 0); need(p + hl); buf = buf.subarray(p + hl);
  for (;;) {
    if (!need(10) && buf.length === 0) break;
    if (buf.length === 0) break;
    let [len, q] = varint(buf, 0);
    if (!need(q + len)) throw new Error('truncated CAR');
    const cl = cidLen(buf, q);
    const cidBytes = Buffer.from(buf.subarray(q, q + cl)); const data = Buffer.from(buf.subarray(q + cl, q + len));
    buf = buf.subarray(q + len);
    yield { cid: cidString(cidBytes), cidBytes, data };
  }
  closeSync(fd);
}
