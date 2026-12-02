import { createReadStream } from "node:fs";
import { CarBlockIterator } from "@ipld/car/iterator";
import * as dagCbor from "@ipld/dag-cbor";
const it = await CarBlockIterator.fromIterable(createReadStream(process.argv[2]));
console.log("roots", (await it.getRoots()).map(String));
for await (const { cid, bytes } of it) {
  let d = ""; try { d = JSON.stringify(dagCbor.decode(bytes), (k, v) => (v && v.asCID ? v.toString() : v)).slice(0, 600); } catch { d = `(raw ${bytes.length}B)`; }
  console.log(cid.toString(), cid.code.toString(16), d);
}
