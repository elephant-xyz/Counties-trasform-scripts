// A minimal deterministic zip writer (deflate, fixed 1980-01-01 timestamps): the same files always give the
// same bytes. Enough for parcel input zips; no zip64 (each zip is far below 4 GiB).
import { deflateRawSync } from 'node:zlib';

const CRC = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
export function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

// files: [[name, string | Buffer], ...] in the order they are written
export function zipFiles(files) {
  const locals = []; const central = []; let offset = 0;
  for (const [name, content] of files) {
    const data = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
    const packed = deflateRawSync(data, { level: 6 });
    const nameBuf = Buffer.from(name, 'utf8');
    const crc = crc32(data);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(0x0800, 6); head.writeUInt16LE(8, 8);
    head.writeUInt16LE(0, 10); head.writeUInt16LE(0x21, 12); // 1980-01-01 00:00
    head.writeUInt32LE(crc, 14); head.writeUInt32LE(packed.length, 18); head.writeUInt32LE(data.length, 22);
    head.writeUInt16LE(nameBuf.length, 26); head.writeUInt16LE(0, 28);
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

// ---------------------------------------------------------------------------------------------------------------
// Reading (maricopa split.mjs): the central directory of a zip on disk, and one member as a stream. Deflate and
// stored members only; zip64 sizes and offsets are read from the zip64 extra field when the 32-bit ones are full.
import { closeSync, createReadStream, fstatSync, openSync, readSync } from 'node:fs';
import { createInflateRaw } from 'node:zlib';
import { PassThrough } from 'node:stream';

function readAt(fd, pos, len) {
  const b = Buffer.alloc(len);
  let got = 0;
  while (got < len) { const n = readSync(fd, b, got, len - got, pos + got); if (!n) break; got += n; }
  return b.subarray(0, got);
}

/** [{ name, method, compressedSize, size, offset }] of every member of the zip file at path. */
export function zipEntries(path) {
  const fd = openSync(path, 'r');
  try {
    const size = fstatSync(fd).size;
    const tailLen = Math.min(size, 65557 + 20);
    const tail = readAt(fd, size - tailLen, tailLen);
    let e = -1;
    for (let i = tail.length - 22; i >= 0; i--) if (tail.readUInt32LE(i) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error(`${path}: not a zip (no end of central directory)`);
    let count = tail.readUInt16LE(e + 10), cdSize = tail.readUInt32LE(e + 12), cdOff = tail.readUInt32LE(e + 16);
    if (cdOff === 0xffffffff || count === 0xffff) {
      const loc = e - 20;
      if (loc < 0 || tail.readUInt32LE(loc) !== 0x07064b50) throw new Error(`${path}: zip64 locator missing`);
      const z64 = readAt(fd, Number(tail.readBigUInt64LE(loc + 8)), 56);
      count = Number(z64.readBigUInt64LE(32)); cdSize = Number(z64.readBigUInt64LE(40)); cdOff = Number(z64.readBigUInt64LE(48));
    }
    const cd = readAt(fd, cdOff, cdSize);
    const out = [];
    let p = 0;
    for (let i = 0; i < count; i++) {
      if (cd.readUInt32LE(p) !== 0x02014b50) throw new Error(`${path}: bad central directory entry ${i}`);
      const method = cd.readUInt16LE(p + 10);
      let compressedSize = cd.readUInt32LE(p + 20), size = cd.readUInt32LE(p + 24), offset = cd.readUInt32LE(p + 42);
      const nl = cd.readUInt16LE(p + 28), xl = cd.readUInt16LE(p + 30), cl = cd.readUInt16LE(p + 32);
      const name = cd.subarray(p + 46, p + 46 + nl).toString('utf8');
      let x = p + 46 + nl; const xe = x + xl;
      while (x + 4 <= xe) {
        const id = cd.readUInt16LE(x), len = cd.readUInt16LE(x + 2);
        if (id === 0x0001) {
          let q = x + 4;
          if (size === 0xffffffff) { size = Number(cd.readBigUInt64LE(q)); q += 8; }
          if (compressedSize === 0xffffffff) { compressedSize = Number(cd.readBigUInt64LE(q)); q += 8; }
          if (offset === 0xffffffff) { offset = Number(cd.readBigUInt64LE(q)); q += 8; }
        }
        x += 4 + len;
      }
      out.push({ name, method, compressedSize, size, offset });
      p += 46 + nl + xl + cl;
    }
    return out;
  } finally { closeSync(fd); }
}

/** A readable stream of one member's uncompressed bytes. */
export function zipMemberStream(path, name) {
  const ent = zipEntries(path).find((x) => x.name === name);
  if (!ent) throw new Error(`${path}: no member ${name}`);
  const fd = openSync(path, 'r');
  let head;
  try { head = readAt(fd, ent.offset, 30); } finally { closeSync(fd); }
  if (head.readUInt32LE(0) !== 0x04034b50) throw new Error(`${path}: bad local header for ${name}`);
  const start = ent.offset + 30 + head.readUInt16LE(26) + head.readUInt16LE(28);
  if (!ent.compressedSize) return new PassThrough().end();
  const raw = createReadStream(path, { start, end: start + ent.compressedSize - 1 });
  if (ent.method === 0) return raw;
  if (ent.method !== 8) throw new Error(`${path}: ${name} uses compression method ${ent.method}`);
  const inf = createInflateRaw();
  raw.on('error', (e) => inf.destroy(e));
  return raw.pipe(inf);
}
