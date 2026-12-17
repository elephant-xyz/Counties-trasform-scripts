#!/usr/bin/env node
// Merge several county CARs written by `elephant-cli hash --output-car` (each rooted at its own
// CountyIndex block) into ONE county CAR in the same format the CLI writes
// (elephant-cli dist/services/car-output.service.js):
//   root = { label: "CountyIndex", version: 1, properties: <sum>, shards: [every part's shard links, in part order] }
// Every block of every part is copied as is, except each part's own CountyIndex root block.
// Shards are kept unchanged (each up to 5,000 properties), so every property keeps its shard entry.
// Written for counties converted in parts (Maricopa AZ, 2026-11-24). Streams; holds only the shard list.
// Usage: node repair/merge-county-cars.mjs <out.car> <part.car>...
import { createReadStream, createWriteStream, promises as fsp } from 'node:fs';
import { once } from 'node:events';
import { CarBlockIterator, CarWriter } from '@ipld/car';
import * as dagJSON from '@ipld/dag-json';
import { CID } from 'multiformats/cid';
import { sha256 } from 'multiformats/hashes/sha2';

const [out, ...parts] = process.argv.slice(2);
if (!out || parts.length < 1) { console.error('usage: merge-county-cars.mjs <out.car> <part.car>...'); process.exit(2); }
const PLACEHOLDER = CID.parse('baguqeeraiqjw7i2vwntyuekgvulpp2det2kpwt6cd7tx5ayqybqpmhfk76fa');

// Header bytes for the placeholder root (patched with the real root at the end), from an empty CarWriter.
const header = await (async () => { const { writer, out } = CarWriter.create([PLACEHOLDER]); const chunks = []; const done = (async () => { for await (const c of out) chunks.push(c); })(); await writer.close(); await done; return Buffer.concat(chunks); })();
// Blocks are written straight to the file with backpressure (CarWriter's channel buffered every block in memory:
// a 1.76M-property merge ran out of heap at part 9, 2026-11-25).
const stream = createWriteStream(out, { highWaterMark: 16 << 20 });
await once(stream, 'open');
const write = async (buf) => { if (!stream.write(buf)) await once(stream, 'drain'); };
const varint = (n) => { const b = []; while (n >= 0x80) { b.push((n & 0x7f) | 0x80); n = Math.floor(n / 128); } b.push(n); return Buffer.from(b); };
await write(header);
const put = async ({ cid, bytes }) => { await write(varint(cid.bytes.length + bytes.length)); await write(Buffer.from(cid.bytes)); await write(Buffer.from(bytes)); };

let properties = 0, blocks = 0; const shards = []; const perPart = [];
for (const file of parts) {
  const it = await CarBlockIterator.fromIterable(createReadStream(file, { highWaterMark: 4 << 20 }));
  const roots = (await it.getRoots()).map(String);
  if (roots.length !== 1) throw new Error(`${file}: ${roots.length} roots`);
  let index = null, n = 0;
  for await (const block of it) {
    if (block.cid.toString() === roots[0]) { index = dagJSON.decode(block.bytes); continue; }
    await put(block); n++;
  }
  if (!index || index.label !== 'CountyIndex' || index.version !== 1 || !Array.isArray(index.shards)) throw new Error(`${file}: root ${roots[0]} is not a CountyIndex v1 block`);
  shards.push(...index.shards); properties += index.properties; blocks += n;
  perPart.push({ file, root: roots[0], properties: index.properties, shards: index.shards.length, blocks: n });
  console.error(`${new Date().toISOString()} ${file}: ${index.properties} properties, ${index.shards.length} shards, ${n} blocks`);
}
const bytes = dagJSON.encode({ label: 'CountyIndex', version: 1, properties, shards });
const root = CID.create(1, dagJSON.code, await sha256.digest(bytes));
await put({ cid: root, bytes }); blocks++;
await new Promise((res, rej) => stream.end((e) => (e ? rej(e) : res())));
const fd = await fsp.open(out, 'r+');
await CarWriter.updateRootsInFile(fd, [root]).finally(() => fd.close());
console.log(JSON.stringify({ out, root: root.toString(), properties, shards: shards.length, blocks, parts: perPart }));
