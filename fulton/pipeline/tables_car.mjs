// Build one complete CAR for the tables root: tables.car block(s), the UnixFS DAG of
// every Parquet part (as `ipfs add --cid-version 1 --raw-leaves` builds it, checked
// against the CIDs tables.car records), and every block of the county archive.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { carBlocks, b32 } from '../transform/cidlib.mjs';
const [tablesDir, archiveCar, outCar] = process.argv.slice(2);

const enc = n => { const o = []; while (n >= 0x80) { o.push((n & 0x7f) | 0x80); n = Math.floor(n / 128); } o.push(n); return Buffer.from(o); };
const field = (num, wt) => enc(num * 8 + wt);
const lenDelim = (num, buf) => Buffer.concat([field(num, 2), enc(buf.length), buf]);
const cidBytes = (codec, bytes) => Buffer.concat([enc(1), enc(codec), Buffer.from([0x12, 0x20]), crypto.createHash('sha256').update(bytes).digest()]);
const cidStr = b => 'b' + b32(b);

function unixfsFile(buf) {
  const CH = 262144, MAX = 174;
  let level = [];
  for (let o = 0; o < buf.length || (o === 0 && buf.length === 0); o += CH) {
    const chunk = buf.subarray(o, o + CH);
    level.push({ cid: cidBytes(0x55, chunk), bytes: chunk, size: chunk.length, tsize: chunk.length, raw: true });
    if (buf.length === 0) break;
  }
  const blocks = level.map(l => [l.cid, l.bytes]);
  if (level.length === 1) return { root: level[0].cid, blocks };
  while (level.length > 1) {
    const next = [];
    for (let i = 0; i < level.length; i += MAX) {
      const kids = level.slice(i, i + MAX);
      const filesize = kids.reduce((a, k) => a + k.size, 0);
      let data = Buffer.concat([field(1, 0), enc(2), field(3, 0), enc(filesize), ...kids.map(k => Buffer.concat([field(4, 0), enc(k.size)]))]);
      const links = kids.map(k => lenDelim(2, Buffer.concat([lenDelim(1, k.cid), lenDelim(2, Buffer.alloc(0)), field(3, 0), enc(k.tsize)])));
      const node = Buffer.concat([...links, lenDelim(1, data)]);
      const c = cidBytes(0x70, node);
      blocks.push([c, node]);
      next.push({ cid: c, size: filesize, tsize: node.length + kids.reduce((a, k) => a + k.tsize, 0) });
    }
    level = next;
  }
  return { root: level[0].cid, blocks };
}

const tblocks = [...carBlocks(path.join(tablesDir, 'tables.car'))];
const index = JSON.parse(tblocks.find(([c]) => c.startsWith('baguqeera'))[1].toString());
const headerRootRaw = (() => { const b = fs.readFileSync(path.join(tablesDir, 'tables.car')); return b; })();
const out = fs.openSync(outCar, 'w');
// header: dag-cbor {roots:[cid], version:1}; reuse tables.car's own header bytes
let hl = 0, s = 0, p = 0, x; do { x = headerRootRaw[p++]; hl += (x & 0x7f) * 2 ** s; s += 7; } while (x & 0x80);
fs.writeSync(out, headerRootRaw.subarray(0, p + hl));
const writeBlock = (cidB, bytes) => { fs.writeSync(out, Buffer.concat([enc(cidB.length + bytes.length), cidB, bytes])); };
// tables.car blocks
const rawCar = headerRootRaw.subarray(p + hl); fs.writeSync(out, rawCar);
let parts = 0, ok = 0, nblocks = tblocks.length;
for (const [t, v] of Object.entries(index.tables)) {
  v.parts.forEach((part, i) => {
    const f = path.join(tablesDir, t, `part-${String(i).padStart(5, '0')}.parquet`);
    const { root, blocks } = unixfsFile(fs.readFileSync(f));
    parts++; if (cidStr(root) === part.cid['/']) ok++; else console.error('part CID mismatch', t, i, cidStr(root), part.cid['/']);
    for (const [c, b] of blocks) { writeBlock(c, b); nblocks++; }
  });
}
// archive blocks (raw copy of each block section)
for (const [cid, bytes, codec] of carBlocks(archiveCar)) {
  // re-derive CID bytes from the string form
  writeBlock(cidBytes(codec, bytes), bytes); nblocks++;
}
fs.closeSync(out);
console.log(JSON.stringify({ parts, parts_cid_ok: ok, blocks: nblocks, county_root: index.county_root['/'] }));
if (ok !== parts) process.exit(1);
