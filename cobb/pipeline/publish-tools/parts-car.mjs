#!/usr/bin/env node
/**
 * Rebuild the UnixFS DAG of every Parquet part a CountyTables block links to, and prove each
 * rebuilt root equals the part CID in the block.
 *
 *   parts-car.mjs probe <tables-dir>            try importer profiles on the smallest part
 *   parts-car.mjs write <tables-dir> <profile> <out.car>
 *       write a CAR rooted at the tables block: the tables block, every part's DAG
 *       (each root proven equal to its link), then nothing else (append the archive with
 *       car-tool concat). Exit 1 on any mismatch.
 */
import { createReadStream, createWriteStream } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { CarBlockIterator } from "@ipld/car/iterator";
import { CarWriter } from "@ipld/car/writer";
import { importer } from "ipfs-unixfs-importer";
import { fixedSize } from "ipfs-unixfs-importer/chunker";
import { balanced } from "ipfs-unixfs-importer/layout";
import { CID } from "multiformats/cid";

const PROFILES = {
  "kubo-256k-174": { chunker: fixedSize({ chunkSize: 262144 }), layout: balanced({ maxChildrenPerNode: 174 }) },
  "v1-1m-1024": { chunker: fixedSize({ chunkSize: 1048576 }), layout: balanced({ maxChildrenPerNode: 1024 }) },
  "kubo-1m-174": { chunker: fixedSize({ chunkSize: 1048576 }), layout: balanced({ maxChildrenPerNode: 174 }) },
  "kubo-256k-1024": { chunker: fixedSize({ chunkSize: 262144 }), layout: balanced({ maxChildrenPerNode: 1024 }) },
};

async function tablesBlock(dir) {
  const it = await CarBlockIterator.fromIterable(createReadStream(path.join(dir, "tables.car")));
  const [root] = await it.getRoots();
  for await (const { cid, bytes } of it) {
    if (cid.equals(root)) return { root, bytes, json: JSON.parse(Buffer.from(bytes).toString("utf8")) };
  }
  throw new Error("tables block not found in tables.car");
}

/** [{table, file, cid}] for every part, matched to the local part-NNNNN.parquet files in order. */
async function parts(dir, json) {
  const out = [];
  for (const [table, spec] of Object.entries(json.tables)) {
    const files = (await readdir(path.join(dir, table))).filter((f) => f.endsWith(".parquet")).sort();
    if (files.length !== spec.parts.length) throw new Error(`${table}: ${files.length} files vs ${spec.parts.length} parts`);
    spec.parts.forEach((part, index) => {
      out.push({ table, file: path.join(dir, table, files[index]), cid: CID.parse(part.cid["/"]), bytes: part.bytes });
    });
  }
  return out;
}

async function importFile(file, profile, put) {
  const blockstore = {
    put: async (cid, bytes) => { if (put) await put(cid, bytes); return cid; },
    has: async () => false,
    get: async () => { throw new Error("not stored"); },
  };
  let last;
  for await (const entry of importer([{ content: createReadStream(file) }], blockstore, {
    cidVersion: 1, rawLeaves: true, reduceSingleLeafToSelf: true, wrapWithDirectory: false, ...PROFILES[profile],
  })) last = entry;
  return last.cid;
}

const [command, dir, profileArg, outPath] = process.argv.slice(2);
const { root, bytes, json } = await tablesBlock(dir);
const list = await parts(dir, json);
for (const p of list) {
  const size = (await stat(p.file)).size;
  if (size !== p.bytes) throw new Error(`${p.file}: size ${size} != ${p.bytes} in tables block`);
}
if (command === "probe") {
  const smallest = [...list].sort((a, b) => a.bytes - b.bytes).find((p) => p.bytes > 1048576 * 2) ?? list[0];
  for (const name of Object.keys(PROFILES)) {
    const cid = await importFile(smallest.file, name);
    console.log(`${name} ${cid.equals(smallest.cid) ? "MATCH" : "no"} ${cid} (want ${smallest.cid}, ${smallest.table})`);
  }
} else if (command === "write") {
  const { writer, out } = CarWriter.create([root]);
  const sink = createWriteStream(outPath);
  const piping = (async () => { for await (const chunk of out) if (!sink.write(chunk)) await new Promise((r) => sink.once("drain", r)); sink.end(); })();
  await writer.put({ cid: root, bytes });
  let blocks = 1;
  for (const p of list) {
    const cid = await importFile(p.file, profileArg, async (c, b) => { await writer.put({ cid: c, bytes: b }); blocks += 1; });
    if (!cid.equals(p.cid)) { console.error(`MISMATCH ${p.table}: ${cid} != ${p.cid}`); process.exit(1); }
  }
  await writer.close();
  await piping;
  await new Promise((r) => sink.on("close", r));
  console.error(`wrote ${outPath}: ${blocks} blocks, ${list.length} parts proven`);
  console.log(root.toString());
} else {
  console.error("usage: probe <tables-dir> | write <tables-dir> <profile> <out.car>");
  process.exit(2);
}
