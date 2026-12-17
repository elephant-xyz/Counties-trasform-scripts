import fs from 'node:fs'; import crypto from 'node:crypto';
import { cidOf } from '../transform/cidlib.mjs';
const [W, G, OUT = 'out3'] = process.argv.slice(2);  // usage: node readback.mjs <W> <ipfs gateway> [out dir name]
const exp = JSON.parse(fs.readFileSync(`${W}/${OUT}/export.json`));
const root = exp.county_root, troot = exp.root;
const raw = async c => { for (let i = 0; i < 4; i++) { const r = await fetch(`${G}/ipfs/${c}?format=raw`); if (r.ok) return Buffer.from(await r.arrayBuffer()); await new Promise(z => setTimeout(z, 2000)); } throw new Error('fetch ' + c); };
const check = async (c, codec) => { const b = await raw(c); const ok = cidOf(b, codec) === c; return [b, ok]; };
const res = {};
const [rb, rok] = await check(root, 0x0129); const ri = JSON.parse(rb); res.archive_root = rok; res.archive_properties = ri.properties; res.shards = ri.shards.length;
const [sb, sok] = await check(ri.shards[0]['/'], 0x0129); res.shard0 = sok;
const sh = JSON.parse(sb).properties;
let ok = 0; const picks = [];
for (let i = 0; i < 20; i++) { const e = sh[Math.floor(Math.random() * sh.length)]; const dg = Object.values(e.data_groups); picks.push(dg[Math.floor(Math.random() * dg.length)]['/']); }
for (const c of picks) { const [, k] = await check(c, 0x0129); if (k) ok++; }
res.random_data_blocks = `${ok}/20`;
const [tb, tok] = await check(troot, 0x0129); res.tables_root = tok; const ti = JSON.parse(tb); res.tables_county_root_matches = ti.county_root['/'] === root;
let pok = 0, pn = 0;
for (const [t, v] of Object.entries(ti.tables)) for (const [i, p] of v.parts.entries()) {
  pn++; const r = await fetch(`${G}/ipfs/${p.cid['/']}`); const b = Buffer.from(await r.arrayBuffer());
  const local = fs.readFileSync(`${W}/${OUT}/tables/${t}/part-${String(i).padStart(5, '0')}.parquet`);
  if (r.ok && Buffer.compare(b, local) === 0) pok++;
}
res.parts_byte_identical = `${pok}/${pn}`;
console.log(JSON.stringify(res));
