/**
 * Read single blocks of a published Atlas county archive through a public gateway
 * (dag-json), cached on disk by CID. Used to copy a property's seed and its `property`
 * entity byte-for-byte into the mortgage group directory.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { GATEWAY } from "./atlas-tables.mjs";

export function openArchive(countyRootCid, cacheDir) {
  mkdirSync(join(cacheDir, "blocks"), { recursive: true });
  async function block(cid) {
    const file = join(cacheDir, "blocks", `${cid}.json`);
    if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
    for (let attempt = 1; attempt <= 4; attempt++) {
      try {
        const res = await fetch(`${GATEWAY}/ipfs/${cid}`, { headers: { accept: "application/vnd.ipld.dag-json" }, signal: AbortSignal.timeout(180_000) });
        if (res.ok) { const text = await res.text(); JSON.parse(text); writeFileSync(file, text); return JSON.parse(text); }
      } catch (e) { if (attempt === 4) throw e; }
      await new Promise((r) => setTimeout(r, 5_000 * attempt));
    }
    throw new Error(`gateway could not serve block ${cid}`);
  }
  let groupRootsBySeed = null;
  /** property_cid (seed root) -> { [dataGroupSchemaCid]: rootCid } from the CountyIndex shards. */
  async function groupRoots(wanted) {
    if (!groupRootsBySeed) {
      groupRootsBySeed = new Map();
      const root = await block(countyRootCid);
      for (const shard of root.shards) {
        const s = await block(shard["/"]);
        for (const p of s.properties) {
          const seed = p.property_cid["/"];
          if (!wanted || wanted.has(seed)) groupRootsBySeed.set(seed, Object.fromEntries(Object.entries(p.data_groups).map(([k, v]) => [k, v["/"]])));
        }
      }
    }
    return groupRootsBySeed;
  }
  return { block, groupRoots };
}

/** Replace dag-json CID links in a record with relative file links. */
export function relink(value, nameOf) {
  if (Array.isArray(value)) return value.map((v) => relink(v, nameOf));
  if (value && typeof value === "object") {
    const keys = Object.keys(value);
    if (keys.length === 1 && keys[0] === "/" && typeof value["/"] === "string") return { "/": `./${nameOf(value["/"])}` };
    return Object.fromEntries(keys.map((k) => [k, relink(value[k], nameOf)]));
  }
  return value;
}
