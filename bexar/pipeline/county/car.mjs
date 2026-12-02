// County CAR helpers (Atlas 197 and the Atlas 215 gap fill). Bare imports resolve from node_modules next to this file
// (a symlink to $ATLAS_DIR/node_modules).
// usage: node car.mjs parts body|index ...   (was car-parts.mjs)
//        node car.mjs tables <export-tables dir> <tables root> <out.car> [--consume]   (was tables-car.mjs)
//        node car.mjs gapfill-tables <#197 tables block bytes> <#197 tables root> <plan.json> <out.car>   (was gapfill_tables_car.mjs)
import { createReadStream, writeFileSync, createWriteStream, readFileSync, readdirSync, renameSync, statSync, unlinkSync } from 'fs';
import { createInterface } from 'readline';
import { CarIndexer, CarWriter } from '@ipld/car';
import * as dagJson from '@ipld/dag-json';
import { CID } from 'multiformats/cid';
import { sha256 } from 'multiformats/hashes/sha2';
import { createHash } from 'crypto';
import { join } from 'path';

// ---- parts: was car-parts.mjs
async function cmd_parts() {
  // The county CAR as S3 multipart parts, never whole on disk. The bytes are exactly assemble-car.mjs's output:
  //   header(root) | chunk 0 blocks | chunk 1 blocks | ... | CountyIndex
  // where "chunk k blocks" is chunk k's CAR (`hash --output-car` over a contiguous range of the sorted ZIP names, every
  // chunk but the last a multiple of SHARD) without its header and without its last block (its own CountyIndex).
  //   node car.mjs parts body <chunk.car> <root>
  //       checks the header root is <root> and the last block is <root>; prints {start, end, blocks} (the byte range of
  //       the chunk's blocks without its CountyIndex)
  //   node car.mjs parts index <shard> <header.out> <index.out> <csv0> <root0> [<csv1> <root1> ...]
  //       rebuilds each chunk's CountyIndex from its CSV and checks it is that chunk's root (and each non-last chunk is a
  //       multiple of SHARD); writes the county CAR header (root = CountyIndex over all chunks) and the CountyIndex
  //       section, byte for byte as CarWriter writes them; prints {root, properties, shards}

  const [cmd, ...a] = process.argv.slice(2);

  if (cmd === 'body') {
    const [car, root] = a;
    const ix = await CarIndexer.fromIterable(createReadStream(car));
    const roots = (await ix.getRoots()).map(String);
    if (roots.length !== 1 || roots[0] !== root) throw new Error(`${car}: roots ${roots} != ${root}`);
    let start = null, last = null, blocks = 0;
    for await (const b of ix) {
      if (start === null) start = b.offset;
      last = b; blocks++;
    }
    if (!last || last.cid.toString() !== root) throw new Error(`${car}: its CountyIndex is not its last block`);
    console.log(JSON.stringify({ start, end: last.offset, blocks: blocks - 1 }));
  } else if (cmd === 'index') {
    const [shardText, headerOut, indexOut, ...rest] = a;
    const SHARD = Number(shardText);
    const block = async (value) => {
      const bytes = dagJson.encode(value);
      return { cid: CID.createV1(dagJson.code, await sha256.digest(bytes)), bytes };
    };
    const entriesOf = async (csvPath) => {
      const order = [], by = new Map();
      let header = true;
      for await (const line of createInterface({ input: createReadStream(csvPath) })) {
        if (header) { header = false; continue; }
        if (!line) continue;
        const [p, g, d] = line.split(',');
        if (!by.has(p)) { by.set(p, {}); order.push(p); }
        by.get(p)[g] = CID.parse(d);
      }
      return order.map((p) => ({ data_groups: by.get(p), property_cid: CID.parse(p) }));
    };
    const indexOf = async (entries) => {
      const shards = [];
      for (let i = 0; i < entries.length; i += SHARD) shards.push(await block({ properties: entries.slice(i, i + SHARD) }));
      return { root: await block({ label: 'CountyIndex', properties: entries.length, shards: shards.map((s) => s.cid), version: 1 }), shards };
    };
    const all = [];
    for (let i = 0; i < rest.length; i += 2) {
      const e = await entriesOf(rest[i]);
      if (i + 2 < rest.length && e.length % SHARD) throw new Error(`${rest[i]}: ${e.length} properties, not a multiple of ${SHARD}`);
      const own = await indexOf(e);
      if (own.root.cid.toString() !== rest[i + 1]) throw new Error(`${rest[i]}: rebuilt chunk index ${own.root.cid} != its root ${rest[i + 1]}`);
      all.push(...e);
    }
    const idx = await indexOf(all);
    const { writer, out } = CarWriter.create([idx.root.cid]);
    const parts = [];
    const done = (async () => { for await (const b of out) parts.push(b); })();
    await writer.put(idx.root);
    await writer.close();
    await done;
    const buf = Buffer.concat(parts);
    const ix = await CarIndexer.fromBytes(buf);
    let first = null;
    for await (const b of ix) first ??= b;
    writeFileSync(headerOut, buf.subarray(0, first.offset));
    writeFileSync(indexOut, buf.subarray(first.offset));
    console.log(JSON.stringify({ root: idx.root.cid.toString(), properties: all.length, shards: idx.shards.length }));
  } else {
    throw new Error('usage: car.mjs parts body|index ...');
  }
}

// ---- tables: was tables-car.mjs
async function cmd_tables() {
  // Build the full tables CAR for an import=car upload: the CountyTables root block from export-tables' tables.car
  // plus every Parquet part as the UnixFS DAG Kubo builds under `add --cid-version=1 --raw-leaves` (Atlas
  // scripts/unixfs.mjs rules: 262,144-byte raw leaves, balanced dag-pb tree, at most 174 links per node).
  // Stops when tables.car's root is not the expected root, a part's size differs, or a computed part CID differs.
  // usage: node car.mjs tables <export-tables dir> <tables root> <out.car>

  const imp = (m) => import(m); // node_modules -> $ATLAS_DIR/node_modules (symlink next to this script)
  const { CarReader, CarWriter } = await imp('@ipld/car');
  const { varint } = await imp('multiformats');
  const { CID } = await imp('multiformats/cid');
  const { create: digestOf } = await imp('multiformats/hashes/digest');
  const dagJson = await imp('@ipld/dag-json');

  const consume = process.argv.includes('--consume'); // delete each Parquet part once its blocks are written (disk)
  const [dir, rootText, out] = process.argv.slice(2).filter((a) => a !== '--consume');
  const CHUNK = 262_144, LINKS = 174, RAW = 0x55, DAG_PB = 0x70, SHA256 = 0x12;
  const cidOf = (code, bytes) => CID.createV1(code, digestOf(SHA256, createHash('sha256').update(bytes).digest()));
  const uv = (n) => [...varint.encodeTo(n, new Uint8Array(varint.encodingLength(n)))];
  const field = (key, bytes) => [key, ...uv(bytes.length), ...bytes];

  const reader = await CarReader.fromBytes(readFileSync(join(dir, 'tables.car')));
  const roots = (await reader.getRoots()).map(String);
  if (roots.length !== 1 || roots[0] !== rootText) throw new Error(`tables.car roots ${roots} != ${rootText}`);
  const root = CID.parse(rootText);
  const { writer, out: stream } = CarWriter.create([root]);
  const tmp = out + '.tmp';
  const done = new Promise((res, rej) => { const w = createWriteStream(tmp); w.on('finish', res); w.on('error', rej); (async () => { for await (const c of stream) if (!w.write(c)) await new Promise((r) => w.once('drain', r)); w.end(); })().catch(rej); });
  let blocks = 0;
  const put = async (cid, bytes) => { await writer.put({ cid, bytes }); blocks++; };
  for await (const b of reader.blocks()) await put(b.cid, b.bytes);
  const index = dagJson.decode((await reader.get(root)).bytes);

  let parts = 0, partBytes = 0;
  for (const [name, t] of Object.entries(index.tables)) {
    const files = readdirSync(join(dir, name)).filter((f) => f.endsWith('.parquet')).sort();
    if (files.length !== t.parts.length) throw new Error(`${name}: ${files.length} files, index lists ${t.parts.length} parts`);
    for (const [k, p] of t.parts.entries()) {
      const file = join(dir, name, files[k]);
      const bytes = readFileSync(file);
      if (bytes.length !== p.bytes) throw new Error(`${file}: ${bytes.length} bytes, index says ${p.bytes}`);
      let nodes = [];
      for (let at = 0; at < bytes.length || at === 0; at += CHUNK) {
        const chunk = bytes.subarray(at, at + CHUNK);
        const cid = cidOf(RAW, chunk);
        await put(cid, chunk);
        nodes.push({ cid, fileBytes: chunk.length, dagBytes: chunk.length });
      }
      while (nodes.length > 1) {
        const next = [];
        for (let i = 0; i < nodes.length; i += LINKS) {
          const ch = nodes.slice(i, i + LINKS);
          const fileBytes = ch.reduce((s, c) => s + c.fileBytes, 0);
          const data = [0x08, 2, 0x18, ...uv(fileBytes), ...ch.flatMap((c) => [0x20, ...uv(c.fileBytes)])];
          const links = ch.flatMap((c) => field(0x12, [...field(0x0a, c.cid.bytes), ...field(0x12, []), 0x18, ...uv(c.dagBytes)]));
          const block = Uint8Array.from([...links, ...field(0x0a, data)]);
          const cid = cidOf(DAG_PB, block);
          await put(cid, block);
          next.push({ cid, fileBytes, dagBytes: block.length + ch.reduce((s, c) => s + c.dagBytes, 0) });
        }
        nodes = next;
      }
      const want = (CID.asCID(p.cid) ?? CID.parse(p.cid['/'])).toString();
      if (nodes[0].cid.toString() !== want) throw new Error(`${file}: built ${nodes[0].cid}, index says ${want}`);
      parts++; partBytes += bytes.length;
      if (consume) unlinkSync(file);
    }
  }
  await writer.close();
  await done;
  renameSync(tmp, out);
  console.log(JSON.stringify({ tables: Object.keys(index.tables).length, parts, part_bytes: partBytes, blocks, car_bytes: statSync(out).size }));
}

// ---- gapfill-tables: was gapfill_tables_car.mjs
async function cmd_gapfill_tables() {
  // Gap fill step 5: the new CountyTables block and an incremental tables CAR (new block + UnixFS DAGs of the new
  // parts only; #197's unchanged parts are reused by CID and are already pinned). UnixFS rules as `tables`
  // (262,144-byte raw leaves, balanced dag-pb, 174 links per node).
  // usage: node car.mjs gapfill-tables <#197 tables block bytes> <#197 tables root> <plan.json> <out.car>

  const imp = (m) => import(m);
  const { CarWriter } = await imp('@ipld/car');
  const { varint } = await imp('multiformats');
  const { CID } = await imp('multiformats/cid');
  const { create: digestOf } = await imp('multiformats/hashes/digest');
  const dagJson = await imp('@ipld/dag-json');

  const [blkPath, oldRoot, planPath, out] = process.argv.slice(2);
  const CHUNK = 262_144, LINKS = 174, RAW = 0x55, DAG_PB = 0x70, DAG_JSON = 0x0129, SHA256 = 0x12;
  const cidOf = (code, bytes) => CID.createV1(code, digestOf(SHA256, createHash('sha256').update(bytes).digest()));
  const uv = (n) => [...varint.encodeTo(n, new Uint8Array(varint.encodingLength(n)))];
  const field = (key, bytes) => [key, ...uv(bytes.length), ...bytes];

  const oldBytes = readFileSync(blkPath);
  if (cidOf(DAG_JSON, oldBytes).toString() !== oldRoot) throw new Error('old tables block does not hash to its root');
  const block = dagJson.decode(oldBytes);
  const plan = JSON.parse(readFileSync(planPath, 'utf8'));

  const blocks = [];
  function unixfs(bytes) {
    let nodes = [];
    for (let at = 0; at < bytes.length || at === 0; at += CHUNK) {
      const chunk = bytes.subarray(at, at + CHUNK);
      const cid = cidOf(RAW, chunk);
      blocks.push({ cid, bytes: chunk });
      nodes.push({ cid, fileBytes: chunk.length, dagBytes: chunk.length });
    }
    while (nodes.length > 1) {
      const next = [];
      for (let i = 0; i < nodes.length; i += LINKS) {
        const ch = nodes.slice(i, i + LINKS);
        const fileBytes = ch.reduce((s, c) => s + c.fileBytes, 0);
        const data = [0x08, 2, 0x18, ...uv(fileBytes), ...ch.flatMap((c) => [0x20, ...uv(c.fileBytes)])];
        const links = ch.flatMap((c) => field(0x12, [...field(0x0a, c.cid.bytes), ...field(0x12, []), 0x18, ...uv(c.dagBytes)]));
        const b = Uint8Array.from([...links, ...field(0x0a, data)]);
        const cid = cidOf(DAG_PB, b);
        blocks.push({ cid, bytes: b });
        next.push({ cid, fileBytes, dagBytes: b.length + ch.reduce((s, c) => s + c.dagBytes, 0) });
      }
      nodes = next;
    }
    return nodes[0].cid;
  }

  const pq = async (f) => { // row count from the Parquet footer is in plan; bytes and CID here
    const bytes = readFileSync(f);
    return { bytes: bytes.length, cid: unixfs(bytes) };
  };
  let newParts = 0;
  for (const [name, t] of Object.entries(block.tables)) {
    const p = plan.tables[name];
    if (!p) throw new Error(`plan lacks ${name}`);
    if (p.replace.length) {
      if (t.parts.length !== 1 || p.replace.length !== 1) throw new Error(`${name}: replace expects one part`);
      const x = await pq(p.replace[0]);
      t.parts = [{ bytes: x.bytes, cid: x.cid, rows: p.rows }]; newParts++;
    }
    for (const f of p.append) {
      const x = await pq(f);
      t.parts.push({ bytes: x.bytes, cid: x.cid, rows: p.new_rows }); newParts++;
    }
    t.rows = p.rows;
    if (t.parts.reduce((s, q) => s + q.rows, 0) !== t.rows) throw new Error(`${name}: part rows != table rows`);
  }
  block.county_root = CID.parse(plan.county_root);
  const nb = dagJson.encode(block);
  const root = cidOf(DAG_JSON, nb);
  const { writer, out: stream } = CarWriter.create([root]);
  const w = createWriteStream(out);
  const done = (async () => { for await (const c of stream) if (!w.write(c)) await new Promise((r) => w.once('drain', r)); w.end(); await new Promise((r) => w.on('finish', r)); })();
  await writer.put({ cid: root, bytes: nb });
  for (const b of blocks) await writer.put(b);
  await writer.close();
  await done;
  console.log(JSON.stringify({ tables_root: root.toString(), county_root: plan.county_root, new_parts: newParts,
    blocks: blocks.length + 1, car_bytes: statSync(out).size,
    parts_total: Object.values(block.tables).reduce((s, t) => s + t.parts.length, 0) }));
}

const COMMANDS = {
  'parts': [cmd_parts, 'body|index ...: the county CAR as S3 multipart parts'],
  'tables': [cmd_tables, '<export-tables dir> <tables root> <out.car> [--consume]: full tables CAR'],
  'gapfill-tables': [cmd_gapfill_tables, '<block bytes> <tables root> <plan.json> <out.car>: gap-fill tables CAR'],
};
const SUB = process.argv[2];
if (!COMMANDS[SUB]) {
  console.error(`usage: node ${process.argv[1]} <subcommand> <args>\nsubcommands:\n` +
    Object.entries(COMMANDS).map(([n, [, h]]) => `  ${n.padEnd(18)} ${h}`).join('\n'));
  process.exit(SUB === '--help' || SUB === '-h' ? 0 : 2);
}
process.argv.splice(2, 1);  // the subcommand's body sees the argv its script saw
await COMMANDS[SUB][0]();
