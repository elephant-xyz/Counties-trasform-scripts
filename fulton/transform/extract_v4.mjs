// Read the v4 archive (root block + 14 shard CARs), verify every block, and write
// one JSON line per property: property_cid, seed tree, packed PI block.
import fs from 'node:fs';
import { carBlocks, cidOf } from './cidlib.mjs';
const [rootJson, shardDir, outPath] = process.argv.slice(2);
const blocks = new Map();
let bad = 0;
for (const f of fs.readdirSync(shardDir).filter(f => f.endsWith('.car')).sort()) {
  for (const [cid, bytes, codec] of carBlocks(`${shardDir}/${f}`)) {
    if (cidOf(bytes, codec) !== cid) bad++;
    blocks.set(cid, bytes);
  }
}
console.error('blocks', blocks.size, 'integrity failures', bad);
const get = c => { const b = blocks.get(c); if (!b) throw new Error('missing ' + c); return JSON.parse(b.toString()); };
const root = JSON.parse(fs.readFileSync(rootJson));
const out = fs.createWriteStream(outPath);
const relTypes = {}, schemas = {};
let n = 0, notPacked = 0;
for (const s of root.shards) {
  const shard = get(s['/']);
  for (const e of shard.properties) {
    const pc = e.property_cid['/'];
    const rec = { property_cid: pc, groups: {} };
    for (const [schema, link] of Object.entries(e.data_groups)) {
      schemas[schema] = (schemas[schema] || 0) + 1;
      const r = get(link['/']);
      if (r.label === 'Seed') {
        if (link['/'] !== pc) throw new Error('seed root != property cid ' + pc);
        const rels = {};
        for (const [t, v] of Object.entries(r.relationships)) {
          if (v === null) continue;
          const one = l => { const rb = get(l['/']); return { from: get(rb.from['/']), to: get(rb.to['/']) }; };
          rels[t] = Array.isArray(v) ? v.map(one) : one(v);
        }
        rec.seed = rels;
      } else {
        if (!r.entities) { notPacked++; throw new Error('linked PI root not handled ' + pc); }
        for (const t of Object.keys(r.relationships)) relTypes[t] = (relTypes[t] || 0) + 1;
        rec.pi = r; rec.pi_root = link['/'];
      }
    }
    out.write(JSON.stringify(rec) + '\n'); n++;
  }
}
out.end();
console.error('properties', n, 'declared', root.properties, 'notPacked', notPacked, 'relTypes', relTypes, 'schemas', schemas);
