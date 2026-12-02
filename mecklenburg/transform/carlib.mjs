// Read-only index over one or more CARv1 files (linked dag-json county archives).
// Key = sha2-256 digest of the block CID; lookup verifies the digest stored in the file.
import { openSync, readSync, fstatSync, readFileSync, existsSync } from 'node:fs';
const A32 = 'abcdefghijklmnopqrstuvwxyz234567';
const base32 = { decode(s) { // multibase 'b' + rfc4648 lower, no padding
  const out = new Uint8Array(((s.length - 1) * 5) >> 3); let bits = 0, v = 0, o = 0;
  for (let i = 1; i < s.length; i++) { v = (v << 5) | A32.indexOf(s[i]); bits += 5; if (bits >= 8) { bits -= 8; out[o++] = (v >> bits) & 0xff; } }
  return out; } };

const varint = (buf, pos) => { let x = 0, s = 0, b; do { b = buf[pos++]; x += (b & 0x7f) * 2 ** s; s += 7; } while (b & 0x80); return [x, pos]; };
export const digestOf = (cidStr) => { const b = base32.decode(cidStr); return b.subarray(b.length - 32); };

export function openCars(paths, expectBlocks = 1 << 20) {
  let cap = 1 << 16; while (cap < expectBlocks * 2) cap *= 2;
  const keys = new BigUint64Array(cap), offs = new Float64Array(cap), lens = new Uint32Array(cap), used = new Uint8Array(cap);
  const fds = paths.map((p) => openSync(p, 'r'));
  let blocks = 0, dup = 0;
  const CH = 64 << 20;
  fds.forEach((fd, fi) => {
    const size = fstatSync(fd).size;
    let buf = Buffer.alloc(CH), bufStart = 0, bufLen = readSync(fd, buf, 0, CH, 0), pos = 0;
    const ensure = (n) => { // make [pos, pos+n) available
      if (pos + n <= bufLen) return true;
      const abs = bufStart + pos; if (abs + n > size) return false;
      if (n > buf.length) buf = Buffer.alloc(n * 2);
      bufStart = abs; pos = 0; bufLen = readSync(fd, buf, 0, buf.length, abs); return bufLen >= n;
    };
    ensure(16); let [hl, p0] = varint(buf, pos); pos = p0 + hl; // skip header
    while (bufStart + pos < size) {
      if (!ensure(Math.min(10, size - bufStart - pos))) break;
      const [sl, p1] = varint(buf, pos); const head = p1 - pos;
      if (!ensure(head + sl)) throw new Error(`truncated CAR ${paths[fi]} at ${bufStart + pos}`);
      let p = pos + head; const start = p;
      if (buf[p] !== 1) throw new Error(`unexpected CID version at ${bufStart + p} in ${paths[fi]}`);
      p++; [, p] = varint(buf, p); [, p] = varint(buf, p); let dl; [dl, p] = varint(buf, p);
      const dOff = p; p += dl; const dataLen = sl - (p - start);
      const key = buf.readBigUInt64LE(dOff);
      let h = Number(key & BigInt(cap - 1));
      let isDup = false;
      while (used[h]) { if (keys[h] === key) { isDup = true; break; } h = (h + 1) & (cap - 1); }
      if (isDup) dup++; else { used[h] = 1; keys[h] = key; offs[h] = fi * 2 ** 44 + (bufStart + p); lens[h] = dataLen; blocks++; }
      pos = start + sl;
    }
  });
  const tmp = Buffer.alloc(32);
  return {
    blocks, dup,
    get(cidStr) {
      const d = digestOf(cidStr); const key = Buffer.from(d.buffer, d.byteOffset, 32).readBigUInt64LE(0);
      let h = Number(key & BigInt(cap - 1));
      while (used[h]) {
        if (keys[h] === key) {
          const fi = Math.floor(offs[h] / 2 ** 44), off = offs[h] - fi * 2 ** 44;
          readSync(fds[fi], tmp, 0, 32, off - 32);
          if (tmp.equals(Buffer.from(d.buffer, d.byteOffset, 32))) { const out = Buffer.alloc(lens[h]); readSync(fds[fi], out, 0, lens[h], off); return out; }
        }
        h = (h + 1) & (cap - 1);
      }
      return null;
    },
  };
}
const LINK = /\{"\/":"(b[a-z2-7]{40,})"\}/g;
/** Collect the subtree under `rootCid` as { '<cid>.json': text with links rewritten to ./<cid>.json }. */
export function subtree(car, rootCid, files = {}, rootName = null) {
  const stack = [[rootCid, rootName ?? `${rootCid}.json`]];
  while (stack.length) {
    const [cid, name] = stack.pop();
    if (files[name]) continue;
    const b = car.get(cid); if (!b) throw new Error(`block ${cid} not in archive`);
    files[name] = b.toString('utf8').replace(LINK, (_, c) => { stack.push([c, `${c}.json`]); return `{"/":"./${c}.json"}`; });
  }
  return files;
}

/** An in-memory CAR export -> { get(cidStr) -> Buffer|null } */
export function parseCar(buf) {
  let [hl, p] = varint(buf, 0); p += hl; const m = new Map();
  while (p < buf.length) {
    const [sl, q] = varint(buf, p); let c = q + 1; [, c] = varint(buf, c); [, c] = varint(buf, c); let dl; [dl, c] = varint(buf, c);
    m.set(buf.subarray(c, c + dl).toString('hex'), buf.subarray(c + dl, q + sl)); p = q + sl;
  }
  return { blocks: m.size, get: (cid) => m.get(Buffer.from(digestOf(cid)).toString('hex')) ?? null };
}
/** Published county-group blocks per parcel. `dirs`: base/county-packs (read back through the gateway) and/or
 *  base/county-rebuilt (rebuilt from the published tables, each block proven by its CID). First dir wins. */
export function openPacks(dirs) {
  const idx = new Map(); const fds = new Map();
  for (const dir of [].concat(dirs)) { if (!existsSync(`${dir}/index.ndjson`)) continue;
    for (const l of readFileSync(`${dir}/index.ndjson`, 'utf8').split('\n')) if (l) { const r = JSON.parse(l); if (!idx.has(r.parcel)) idx.set(r.parcel, { ...r, dir }); } }
  const extra = new Map(); // single blocks fetched by CID (fetch-missing-blocks.mjs), verified there
  for (const dir of [].concat(dirs)) if (existsSync(`${dir}/extra.ndjson`)) for (const l of readFileSync(`${dir}/extra.ndjson`, 'utf8').split('\n')) if (l) { const r = JSON.parse(l); extra.set(Buffer.from(digestOf(r.cid)).toString('hex'), Buffer.from(r.text)); }
  return { size: idx.size, has: (p) => idx.has(p), missing: (p) => idx.get(p)?.missing ?? [], get(parcel) {
    const r = idx.get(parcel); if (!r) return null; const k = `${r.dir}/${r.pack}`;
    if (!fds.has(k)) fds.set(k, openSync(k, 'r'));
    const b = Buffer.alloc(r.bytes); readSync(fds.get(k), b, 0, r.bytes, r.offset);
    const car = parseCar(b); const get = car.get; car.get = (cid) => get(cid) ?? extra.get(Buffer.from(digestOf(cid)).toString('hex')) ?? null;
    return { root: r.root, car, missing: (r.missing ?? []).filter((c) => !car.get(c)) };
  } };
}
