// Fetch the published county archive's root and shard blocks (raw) from the Filebase gateway, by path from the root.
import { writeFileSync, existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const ROOT = 'baguqeerarvhjtenamfz23wknirj6c2ngojynibomqltvjgv6jxctqzuvo3za', GW = 'https://ipfs.filebase.io/ipfs', OUT = 'work/county-index';
async function raw(path) {
  for (let a = 0; a < 4; a++) {
    try { const r = await fetch(`${GW}/${path}`, { headers: { Accept: 'application/vnd.ipld.raw' }, signal: AbortSignal.timeout(60000) }); if (r.ok) return Buffer.from(await r.arrayBuffer()); console.error(r.status, path); } catch (e) { console.error(String(e), path); }
    await new Promise((r) => setTimeout(r, 3000 * (a + 1)));
  }
  throw new Error('failed ' + path);
}
const root = JSON.parse((await raw(ROOT)).toString()); writeFileSync(`${OUT}/root.json`, JSON.stringify(root));
const idx = [];
for (let i = 0; i < root.shards.length; i++) {
  const f = `${OUT}/shard-${i}.json`; let b;
  if (existsSync(f)) b = readFileSync(f); else { b = await raw(`${ROOT}/shards/${i}`); writeFileSync(f, b); }
  const s = JSON.parse(b.toString()); s.properties.forEach((p, j) => idx.push({ property_cid: p.property_cid['/'], shard: i, pos: j, groups: Object.fromEntries(Object.entries(p.data_groups).map(([k, v]) => [k, v['/']])) }));
}
writeFileSync(`${OUT}/index.ndjson`, idx.map((x) => JSON.stringify(x)).join('\n') + '\n');
console.log('shards', root.shards.length, 'properties', idx.length, 'declared', root.properties);
