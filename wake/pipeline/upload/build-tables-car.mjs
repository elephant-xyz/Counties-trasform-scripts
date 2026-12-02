// Build a tables CAR the way Atlas's transferTablesViaS3 does: rooted at the tables block, holding
// the tables block, every Parquet part's UnixFS DAG (Kubo add --cid-version=1 --raw-leaves), and,
// with --full, every block of the group's archive CAR. Every part root is checked against the CID
// the tables block records before anything is written.
// Usage: node build-tables-car.mjs <atlas-dir> <tables-dir> <out.car> [--full <archive.car>]
import { readFileSync, createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
const [atlas, dir, out, flag, archive] = process.argv.slice(2);
const req = (m) => import(join(atlas, 'node_modules', m));
const { CarReader, CarBlockIterator } = await req('@ipld/car/dist/src/index.js').catch(() => req('@ipld/car/src/index.js'));
const dagJson = await req('@ipld/dag-json/src/index.js');
const { CID } = await req('multiformats/dist/src/cid.js').catch(() => req('multiformats/src/cid.js'));
const { varint } = await req('multiformats/dist/src/index.js').catch(() => req('multiformats/src/index.js'));
const { create: digestOf } = await req('multiformats/dist/src/hashes/digest.js').catch(() => req('multiformats/src/hashes/digest.js'));
const { createCarFile } = await import(join(atlas, 'scripts/car-file.mjs'));
const { unixfsCid, CHUNK_BYTES, LINKS_PER_NODE } = await import(join(atlas, 'scripts/unixfs.mjs'));

const RAW = 0x55, DAG_PB = 0x70, SHA256 = 0x12;
const cidOf = (code, bytes) => CID.createV1(code, digestOf(SHA256, createHash('sha256').update(bytes).digest()));
const uvarint = (n) => [...varint.encodeTo(n, new Uint8Array(varint.encodingLength(n)))];
const field = (key, bytes) => [key, ...uvarint(bytes.length), ...bytes];
// Same encoding as atlas/scripts/unixfs.mjs parent(), but returning the block bytes too.
function parent(children) {
  const fileBytes = children.reduce((t, c) => t + c.fileBytes, 0);
  const data = [0x08, 2, 0x18, ...uvarint(fileBytes), ...children.flatMap((c) => [0x20, ...uvarint(c.fileBytes)])];
  const links = children.flatMap((c) => field(0x12, [...field(0x0a, c.cid.bytes), ...field(0x12, []), 0x18, ...uvarint(c.dagBytes)]));
  const block = Uint8Array.from([...links, ...field(0x0a, data)]);
  return { cid: cidOf(DAG_PB, block), block, fileBytes, dagBytes: block.length + children.reduce((t, c) => t + c.dagBytes, 0) };
}
function unixfsBlocks(bytes) {
  const blocks = [];
  let nodes = [];
  for (let at = 0; at < bytes.length || at === 0; at += CHUNK_BYTES) {
    const chunk = bytes.subarray(at, at + CHUNK_BYTES);
    const cid = cidOf(RAW, chunk);
    blocks.push([cid, chunk]);
    nodes.push({ cid, fileBytes: chunk.length, dagBytes: chunk.length });
  }
  while (nodes.length > 1) {
    const next = [];
    for (let i = 0; i < nodes.length; i += LINKS_PER_NODE) {
      const p = parent(nodes.slice(i, i + LINKS_PER_NODE));
      blocks.push([p.cid, p.block]);
      next.push(p);
    }
    nodes = next;
  }
  return { root: nodes[0].cid, blocks };
}

const tc = await CarReader.fromBytes(readFileSync(join(dir, 'tables.car')));
const [root] = await tc.getRoots();
const tb = await tc.get(root);
const t = dagJson.decode(tb.bytes);
if (t.label !== 'CountyTables') throw new Error('not a CountyTables block');
const w = createCarFile(out, root);
const seen = new Set([root.toString()]);
w.put(root, tb.bytes);
let parts = 0, partBlocks = 0;
for (const name of Object.keys(t.tables).sort()) for (const [i, p] of t.tables[name].parts.entries()) {
  const bytes = readFileSync(join(dir, name, `part-${String(i).padStart(5, '0')}.parquet`));
  const want = CID.asCID(p.cid).toString();
  if (unixfsCid(bytes) !== want) throw new Error(`part ${name}/${i}: CID mismatch`);
  const { root: pr, blocks } = unixfsBlocks(bytes);
  if (pr.toString() !== want) throw new Error(`part ${name}/${i}: built DAG root mismatch`);
  for (const [c, b] of blocks) { const k = c.toString(); if (!seen.has(k)) { seen.add(k); w.put(c, b); partBlocks++; } }
  parts++;
}
let archiveBlocks = 0;
if (flag === '--full') {
  const countyRoot = CID.asCID(t.county_root).toString();
  const it = await CarBlockIterator.fromIterable(createReadStream(archive));
  const [ar] = await it.getRoots();
  if (ar.toString() !== countyRoot) throw new Error(`archive root ${ar} is not the tables block's county_root ${countyRoot}`);
  for await (const { cid, bytes } of it) {
    const k = cid.toString();
    if (seen.has(k)) continue;
    if (cid.multihash.code === SHA256 && Buffer.compare(createHash('sha256').update(bytes).digest(), Buffer.from(cid.multihash.digest)) !== 0) throw new Error(`archive block ${k} does not hash to its CID`);
    seen.add(k); w.put(cid, bytes); archiveBlocks++;
  }
}
w.close();
console.log(JSON.stringify({ root: root.toString(), county_root: CID.asCID(t.county_root).toString(), parts, partBlocks, archiveBlocks, totalBlocks: seen.size }));
