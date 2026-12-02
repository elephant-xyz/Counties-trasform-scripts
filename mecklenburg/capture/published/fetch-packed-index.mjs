// Published packed county archive: index (property_cid -> packed County data-group CID) and, for listed parcels, the packed blocks. Every block is hashed against its CID.
import { createHash } from 'node:crypto'; import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'; import { digestOf } from '../../transform/carlib.mjs';
const W = `${process.env.MECKLENBURG_WORK_DIR ?? (() => { throw new Error('set MECKLENBURG_WORK_DIR'); })()}/`; const ROOT = 'baguqeeraqdcymvgfwy6rbiljjt4wtb6gduw7rwznj534nerqmezy3t663hmq', COUNTY = 'bafkreia6tjziby3upxmidymud5iusd32urrztslgrudkwysc7ydmxoekuq';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const get = async (c) => { for (let a = 1; ; a++) { try { const r = await fetch(`https://ipfs.filebase.io/ipfs/${c}?format=raw`, { signal: AbortSignal.timeout(120000) }); if (r.status === 200) { const b = Buffer.from(await r.arrayBuffer()); if (createHash('sha256').update(b).digest().equals(Buffer.from(digestOf(c)))) return b; } if (r.status === 429) await sleep(10000); } catch {} if (a > 8) throw new Error('cannot fetch ' + c); await sleep(3000); } };
mkdirSync(`${W}base/packed`, { recursive: true });
if (!existsSync(`${W}base/packed/index.tsv`)) { const root = JSON.parse(await get(ROOT)); const out = []; for (const s of root.shards) { for (const p of JSON.parse(await get(s['/'])).properties) out.push(`${p.property_cid['/']}\t${p.data_groups[COUNTY]['/']}`); await sleep(400); } writeFileSync(`${W}base/packed/index.tsv`, out.join('\n') + '\n'); console.log('index entries', out.length, 'declared', root.properties); }
const dg = new Map(readFileSync(`${W}base/packed/index.tsv`, 'utf8').split('\n').filter(Boolean).map((l) => l.split('\t')));
const pc = new Map(readFileSync(`${W}base/parcels.tsv`, 'utf8').split('\n').filter(Boolean).map((l) => { const [p, , c] = l.split(' '); return [p, c]; }));
const want = process.argv.slice(2).length ? readFileSync(process.argv[2], 'utf8').split('\n').filter(Boolean) : []; let n = 0;
for (const parcel of want) { const f = `${W}base/packed/${parcel}.json`; if (existsSync(f)) continue; writeFileSync(f, await get(dg.get(pc.get(parcel)))); n++; await sleep(450); }
console.log('packed blocks fetched', n, 'of', want.length);
