// For each PIN, fetch the Seed address block of the published county archive from the Filebase gateway by path from
// the archive root, check that its CID is the address CID in the county address_has_parcel table, and cache it.
// Usage: node fetch-seeds.mjs <pins file: "PIN property_cid" lines> [--concurrency 16]
import { readFileSync, writeFileSync, existsSync, mkdirSync, appendFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { base32 } from './carlib.mjs';
const HERE = import.meta.dirname, TB = `${HERE}/..`, CACHE = `${TB}/work/seed-cache`; mkdirSync(CACHE, { recursive: true });
const ROOT = 'baguqeerarvhjtenamfz23wknirj6c2ngojynibomqltvjgv6jxctqzuvo3za', SEED = 'bafkreibhurphpjdq33ysit57jtzmdldgngepsdbsw4vm7esawth2ezgaxu', GW = 'https://ipfs.filebase.io/ipfs';
const [file, ...rest] = process.argv.slice(2); const conc = rest.includes('--concurrency') ? Number(rest[rest.indexOf('--concurrency') + 1]) : 16;
const pos = new Map(); for (const l of readFileSync(`${TB}/work/county-index/index.ndjson`, 'utf8').split('\n')) if (l) { const x = JSON.parse(l); pos.set(x.property_cid, x); }
const ahp = new Map(); for (const l of readFileSync(`${TB}/work/published/county-tables/address_has_parcel.ndjson`, 'utf8').split('\n')) if (l) { const x = JSON.parse(l); ahp.set(x.property_cid, x.from_cid); }
const todo = readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => l.split(' ')).filter(([pin]) => !existsSync(`${CACHE}/${pin}.json`));
console.error('to fetch', todo.length);
const cidRaw = (buf) => 'b' + base32(Buffer.concat([Buffer.from([0x01, 0xa9, 0x02, 0x12, 0x20]), createHash('sha256').update(buf).digest()]));
let done = 0, failed = 0; const t0 = Date.now();
async function one([pin, pcid]) {
  const p = pos.get(pcid); const want = ahp.get(pcid); if (!p || !want) throw new Error(`no index for ${pin}`);
  const url = `${GW}/${ROOT}/shards/${p.shard}/properties/${p.pos}/data_groups/${SEED}/relationships/address_has_parcel/from`;
  for (let a = 0; a < 5; a++) {
    try {
      const r = await fetch(url, { headers: { Accept: 'application/vnd.ipld.raw' }, signal: AbortSignal.timeout(90000) });
      if (r.ok) { const b = Buffer.from(await r.arrayBuffer()); const got = cidRaw(b); if (got !== want) throw new Error(`CID ${got} != ${want}`); writeFileSync(`${CACHE}/${pin}.json`, JSON.stringify({ pin, property_cid: pcid, address_cid: got, address: JSON.parse(b.toString()), url, fetched_at: new Date().toISOString() })); return; }
      if (r.status === 403 || r.status === 401) { console.error('STOP', r.status, url); process.exit(4); }
    } catch (e) { if (String(e.message).startsWith('CID')) throw e; }
    await new Promise((res) => setTimeout(res, 5000 * (a + 1)));
  }
  failed++; appendFileSync(`${TB}/logs/seed-fetch-failed.txt`, `${pin} ${pcid}\n`);
}
let i = 0;
await Promise.all(Array.from({ length: conc }, async () => { while (i < todo.length) { const x = todo[i++]; await one(x); if (++done % 1000 === 0) console.error(done, 'fetched,', failed, 'failed,', ((done / (Date.now() - t0)) * 1000).toFixed(1), '/s'); } }));
console.log(JSON.stringify({ fetched: done - failed, failed, seconds: Math.round((Date.now() - t0) / 1000) }));
