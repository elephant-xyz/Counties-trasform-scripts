// Permits part 8 tables CAR (Atlas 263). Needs ATLAS=<atlas clone> (its node_modules and scripts/unixfs.mjs).
// usage: ATLAS=<atlas clone> node car.mjs part-cars <tables dir> <out dir>   (was part-cars.mjs)
//        ATLAS=<atlas clone> node car.mjs full-tables <tables root> <tables dir> <archive.car> <part-car dir> <out.car>   (was full-tables-car.mjs)
import { createHash } from 'crypto';
import { createWriteStream, mkdirSync, readFileSync, readdirSync, statSync, createReadStream } from 'fs';
import { pipeline } from 'stream/promises';
import { Readable } from 'stream';

// ---- part-cars: was part-cars.mjs
async function cmd_part_cars() {
  // Local CAR of each Parquet part's UnixFS DAG, built exactly as atlas scripts/unixfs.mjs computes the part CID (Kubo add
  // --cid-version=1 --raw-leaves: 262,144-byte raw leaves, balanced dag-pb, 174 links per node). Each CAR is rooted at the part
  // CID and named <cid>.car; the computed root must equal the CID unixfs.mjs gives the file.
  // usage: ATLAS=<atlas clone> node car.mjs part-cars <tables dir> <out dir>   -> prints "table<TAB>file<TAB>cid<TAB>blocks"
  const A = process.env.ATLAS;
  const { CarWriter } = await import(A + '/node_modules/@ipld/car/src/index.js');
  const { CID } = await import(A + '/node_modules/multiformats/dist/src/cid.js');
  const { create: digestOf } = await import(A + '/node_modules/multiformats/dist/src/hashes/digest.js');
  const varint = await import(A + '/node_modules/multiformats/dist/src/varint.js');
  const { unixfsCid, CHUNK_BYTES, LINKS_PER_NODE } = await import(A + '/scripts/unixfs.mjs');
  const [dir, out] = process.argv.slice(2); mkdirSync(out, { recursive: true });
  const cidOf = (code, b) => CID.createV1(code, digestOf(0x12, createHash('sha256').update(b).digest()));
  const uv = (n) => [...varint.encodeTo(n, new Uint8Array(varint.encodingLength(n)))];
  const field = (k, b) => [k, ...uv(b.length), ...b];
  for (const t of readdirSync(dir).filter((t) => statSync(`${dir}/${t}`).isDirectory())) {
    for (const f of readdirSync(`${dir}/${t}`).filter((f) => f.endsWith('.parquet'))) {
      const bytes = readFileSync(`${dir}/${t}/${f}`); const blocks = [];
      let nodes = [];
      for (let at = 0; at < bytes.length || nodes.length === 0; at += CHUNK_BYTES) {
        const c = bytes.subarray(at, at + CHUNK_BYTES); const cid = cidOf(0x55, c);
        blocks.push({ cid, bytes: c }); nodes.push({ cid, fileBytes: c.length, dagBytes: c.length });
        if (bytes.length === 0) break;
      }
      while (nodes.length > 1) {
        const next = [];
        for (let i = 0; i < nodes.length; i += LINKS_PER_NODE) {
          const ch = nodes.slice(i, i + LINKS_PER_NODE); const fileBytes = ch.reduce((s, c) => s + c.fileBytes, 0);
          const data = [0x08, 2, 0x18, ...uv(fileBytes), ...ch.flatMap((c) => [0x20, ...uv(c.fileBytes)])];
          const links = ch.flatMap((c) => field(0x12, [...field(0x0a, c.cid.bytes), ...field(0x12, []), 0x18, ...uv(c.dagBytes)]));
          const b = Uint8Array.from([...links, ...field(0x0a, data)]); const cid = cidOf(0x70, b);
          blocks.push({ cid, bytes: b }); next.push({ cid, fileBytes, dagBytes: b.length + ch.reduce((s, c) => s + c.dagBytes, 0) });
        }
        nodes = next;
      }
      const root = nodes[0].cid;
      if (root.toString() !== unixfsCid(bytes)) throw new Error(`${t}/${f}: ${root} != unixfs.mjs ${unixfsCid(bytes)}`);
      const { writer, out: o } = CarWriter.create([root]);
      const done = pipeline(Readable.from(o), createWriteStream(`${out}/${root}.car`));
      for (const b of blocks) await writer.put(b);
      await writer.close(); await done;
      console.log(`${t}\t${f}\t${root}\t${blocks.length}`);
    }
  }
}

// ---- full-tables: was full-tables-car.mjs
async function cmd_full_tables() {
  // Complete tables CAR for an Atlas group (what Filebase's import=car needs, as transfer-roots.mjs builds it in CI): rooted at
  // the tables block; holds tables.car's blocks, each Parquet part's DAG (CAR exports fetched by CID) and every archive block.
  // Checks: every block hashes to its CID; every link of every block is in the CAR; each part's DAG re-assembles to the local
  // Parquet file byte for byte. usage:
  //   ATLAS=<atlas clone> node car.mjs full-tables <tables root> <tables dir> <archive.car> <part-car dir> <out.car>
  const A = process.env.ATLAS + '/node_modules';
  const { CarBlockIterator, CarWriter } = await import(A + '/@ipld/car/src/index.js');
  const { CID } = await import(A + '/multiformats/dist/src/cid.js');
  const { sha256 } = await import(A + '/multiformats/dist/src/hashes/sha2.js');
  const dagJson = await import(A + '/@ipld/dag-json/src/index.js');
  const [rootS, tablesDir, archiveCar, partDir, outFile] = process.argv.slice(2);
  const root = CID.parse(rootS);
  const RAW = 0x55, PB = 0x70, DJ = 0x0129;

  function varint(b, i) { let x = 0, s = 0, c; do { c = b[i++]; x += (c & 0x7f) * 2 ** s; s += 7; } while (c & 0x80); return [x, i]; }
  /** dag-pb links in order: PBNode field 2 = PBLink, PBLink field 1 = Hash. */
  function pbLinks(bytes) {
    const out = []; let i = 0;
    while (i < bytes.length) {
      let k; [k, i] = varint(bytes, i); const f = k >> 3, w = k & 7;
      if (w !== 2) throw new Error('unexpected dag-pb wire type ' + w);
      let n; [n, i] = varint(bytes, i); const sub = bytes.subarray(i, i + n); i += n;
      if (f === 2) {
        let j = 0;
        while (j < sub.length) { let k2; [k2, j] = varint(sub, j); const w2 = k2 & 7;
          if (w2 === 2) { let m; [m, j] = varint(sub, j); if ((k2 >> 3) === 1) out.push(CID.decode(sub.subarray(j, j + m))); j += m; }
          else if (w2 === 0) { [, j] = varint(sub, j); } else throw new Error('dag-pb link wire ' + w2); }
      }
    }
    return out;
  }
  function jsonLinks(v, out = []) {
    const c = CID.asCID(v); if (c) { out.push(c); return out; }
    if (Array.isArray(v)) v.forEach((x) => jsonLinks(x, out)); else if (v && typeof v === 'object') Object.values(v).forEach((x) => jsonLinks(x, out));
    return out;
  }
  const linksOf = (cid, bytes) => cid.code === RAW ? [] : cid.code === PB ? pbLinks(bytes) : cid.code === DJ ? jsonLinks(dagJson.decode(bytes)) : (() => { throw new Error('codec ' + cid.code); })();

  const present = new Set(), wanted = new Set(); let written = 0, bytesOut = 0;
  const { writer, out } = CarWriter.create([root]);
  const done = pipeline(Readable.from(out), createWriteStream(outFile));
  async function add(file, label) {
    let n = 0;
    for await (const { cid, bytes } of await CarBlockIterator.fromIterable(createReadStream(file))) {
      const d = await sha256.digest(bytes);
      if (Buffer.compare(Buffer.from(d.digest), Buffer.from(cid.multihash.digest)) !== 0) throw new Error(`${label}: block ${cid} does not hash to its CID`);
      const k = cid.toString(); if (present.has(k)) continue;
      present.add(k); for (const l of linksOf(cid, bytes)) wanted.add(l.toString());
      await writer.put({ cid, bytes }); n++; written++; bytesOut += bytes.length;
    }
    console.log(`${label}: ${n} new blocks`);
  }
  await add(`${tablesDir}/tables.car`, 'tables.car');
  for (const f of readdirSync(partDir).filter((f) => f.endsWith('.car'))) await add(`${partDir}/${f}`, `part ${f}`);
  await add(archiveCar, 'archive');
  await writer.close(); await done;
  const missing = [...wanted].filter((k) => !present.has(k));
  console.log(`written ${written} blocks, ${bytesOut} block bytes; root present ${present.has(root.toString())}; missing links ${missing.length}`);
  if (missing.length || !present.has(root.toString())) { console.error('INCOMPLETE', missing.slice(0, 10)); process.exit(1); }

  // each part: re-assemble the file from its own CAR and compare with the local Parquet file
  const tablesBlocks = new Map();
  for await (const { cid, bytes } of await CarBlockIterator.fromIterable(createReadStream(`${tablesDir}/tables.car`))) tablesBlocks.set(cid.toString(), bytes);
  const tnode = dagJson.decode(tablesBlocks.get(root.toString()));
  let ok = 0;
  for (const [name, t] of Object.entries(tnode.tables)) {
    for (const [i, p] of (t.parts ?? []).entries()) {
      const blocks = new Map();
      for await (const { cid, bytes } of await CarBlockIterator.fromIterable(createReadStream(`${partDir}/${p.cid}.car`))) blocks.set(cid.toString(), [cid, bytes]);
      const h = createHash('sha256');
      const walk = (c) => { const [cid, bytes] = blocks.get(c.toString()); if (cid.code === RAW) h.update(bytes); else for (const l of pbLinks(bytes)) walk(l); };
      walk(p.cid);
      const local = createHash('sha256').update(readFileSync(`${tablesDir}/${name}/part-${String(i).padStart(5, '0')}.parquet`)).digest('hex');
      const got = h.digest('hex');
      console.log(`part ${name}/${i} ${p.cid}: ${got === local ? 'byte-equal' : 'DIFFERENT'} to the local file`);
      if (got === local) ok++; else process.exitCode = 1;
    }
  }
  console.log(`COMPLETE tables CAR ${outFile}: ${ok} parts byte-equal`);
}

const COMMANDS = {
  'part-cars': [cmd_part_cars, "<tables dir> <out dir>: one CAR per Parquet part's UnixFS DAG"],
  'full-tables': [cmd_full_tables, '<tables root> <tables dir> <archive.car> <part-car dir> <out.car>: complete tables CAR'],
};
const SUB = process.argv[2];
if (!COMMANDS[SUB]) {
  console.error(`usage: node ${process.argv[1]} <subcommand> <args>\nsubcommands:\n` +
    Object.entries(COMMANDS).map(([n, [, h]]) => `  ${n.padEnd(18)} ${h}`).join('\n'));
  process.exit(SUB === '--help' || SUB === '-h' ? 0 : 2);
}
process.argv.splice(2, 1);  // the subcommand's body sees the argv its script saw
await COMMANDS[SUB][0]();
