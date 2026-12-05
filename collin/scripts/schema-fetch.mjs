// Fetch lexicon schemas by CID into a local cache (Filebase gateway, ipfs.io fallback).
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const HERE = fileURLToPath(import.meta.url);
const CACHE = path.resolve(path.dirname(HERE), "../lexicon/cache");
fs.mkdirSync(CACHE, { recursive: true });
export async function getSchema(cid) {
  const p = path.join(CACHE, `${cid}.json`);
  if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, "utf8"));
  for (const gw of ["https://ipfs.filebase.io/ipfs/", "https://ipfs.io/ipfs/"]) {
    try { const r = await fetch(gw + cid, { signal: AbortSignal.timeout(30000) });
      if (r.ok) { const t = await r.text(); JSON.parse(t); fs.writeFileSync(p, t); return JSON.parse(t); } } catch {}
  }
  throw new Error(`schema ${cid} unreachable`);
}
if (process.argv[1] && path.resolve(process.argv[1]) === HERE) {
  const group = JSON.parse(fs.readFileSync(path.join(CACHE, "..", "County.schema.json"), "utf8"));
  const want = process.argv.slice(2);
  for (const rel of want) {
    const def = group.properties.relationships.properties[rel];
    const relCid = def.cid ?? def.items?.cid;
    const rs = await getSchema(relCid);
    const out = { rel, relCid, array: !!def.items };
    for (const side of ["from", "to"]) {
      const s = rs.properties[side]; const cid = s.cid ?? s.items?.cid;
      const cs = await getSchema(cid);
      out[side] = { title: cs.title, cid, required: cs.required, props: Object.keys(cs.properties || {}) };
    }
    console.log(JSON.stringify(out));
  }
}
