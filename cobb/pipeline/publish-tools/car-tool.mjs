#!/usr/bin/env node
/**
 * Small CAR helpers for publish-when-ready.sh. Never touches credentials.
 *
 *   car-tool.mjs root <file.car>                 print the CARv1 header's single root
 *   car-tool.mjs same <cidA> <cidB>               exit 0 when both name the same multihash
 *   car-tool.mjs concat <out.car> <primary.car> <extra.car>...
 *       write primary as-is (its header and root), then every block section of each
 *       extra (their headers skipped); prints the root of <out.car>
 *   car-tool.mjs block-ok <cid> <file>            exit 0 when the file's bytes hash to <cid>
 */
import { createReadStream, createWriteStream } from "node:fs";
import { open, readFile } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { CarCIDIterator } from "@ipld/car/iterator";
import { CID } from "multiformats/cid";
import { sha256 } from "multiformats/hashes/sha2";

const die = (message, code = 2) => {
  process.stderr.write(`car-tool: ${message}\n`);
  process.exit(code);
};

async function carRoot(file) {
  const iterator = await CarCIDIterator.fromIterable(createReadStream(file));
  const roots = await iterator.getRoots();
  if (roots.length !== 1) die(`${file}: expected exactly one root, found ${roots.length}`);
  return roots[0].toV1().toString();
}

function sameMultihash(a, b) {
  const left = CID.parse(a);
  const right = CID.parse(b);
  return Buffer.compare(Buffer.from(left.multihash.bytes), Buffer.from(right.multihash.bytes)) === 0;
}

/** Byte length of the CARv1 header section (varint length prefix + header). */
async function headerLength(file) {
  const handle = await open(file, "r");
  try {
    const buffer = Buffer.alloc(16);
    await handle.read(buffer, 0, 16, 0);
    let value = 0;
    let shift = 0;
    let index = 0;
    for (;;) {
      const byte = buffer[index];
      value += (byte & 0x7f) * 2 ** shift;
      index += 1;
      if ((byte & 0x80) === 0) break;
      shift += 7;
      if (index >= 10) die(`${file}: bad header varint`);
    }
    return index + value;
  } finally {
    await handle.close();
  }
}

const [command, ...args] = process.argv.slice(2);
if (command === "root") {
  if (args.length !== 1) die("usage: root <file.car>");
  process.stdout.write(`${await carRoot(args[0])}\n`);
} else if (command === "same") {
  if (args.length !== 2) die("usage: same <cidA> <cidB>");
  process.exit(sameMultihash(args[0], args[1]) ? 0 : 1);
} else if (command === "concat") {
  if (args.length < 3) die("usage: concat <out.car> <primary.car> <extra.car>...");
  const [out, primary, ...extras] = args;
  const out$ = createWriteStream(out);
  await pipeline(createReadStream(primary), out$, { end: false });
  for (const extra of extras) {
    const start = await headerLength(extra);
    await pipeline(createReadStream(extra, { start }), out$, { end: false });
  }
  await new Promise((resolve, reject) => out$.end((error) => (error ? reject(error) : resolve())));
  // Prove the result is readable end to end and keeps the primary root.
  const iterator = await CarCIDIterator.fromIterable(createReadStream(out));
  let blocks = 0;
  for await (const _ of iterator) blocks += 1;
  const root = await carRoot(out);
  if (!sameMultihash(root, await carRoot(primary))) die("concatenated CAR root differs from primary root", 1);
  process.stderr.write(`car-tool: wrote ${out}: ${blocks} block sections\n`);
  process.stdout.write(`${root}\n`);
} else if (command === "block-ok") {
  if (args.length !== 2) die("usage: block-ok <cid> <file>");
  const cid = CID.parse(args[0]);
  const bytes = await readFile(args[1]);
  if (cid.multihash.code === 0x00) {
    process.exit(Buffer.compare(Buffer.from(cid.multihash.digest), bytes) === 0 ? 0 : 1);
  }
  if (cid.multihash.code !== sha256.code) die(`unsupported multihash 0x${cid.multihash.code.toString(16)}`);
  const digest = await sha256.digest(bytes);
  process.exit(Buffer.compare(Buffer.from(digest.digest), Buffer.from(cid.multihash.digest)) === 0 ? 0 : 1);
} else {
  die("usage: root | same | concat | block-ok");
}
