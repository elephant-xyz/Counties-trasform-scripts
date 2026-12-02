// Read back a tables root and every part through the gateway; compare with the local export. Retries connection errors.
// usage: node readback-tables.mjs <work dir> <tables root> <archive root>
import { createHash } from 'node:crypto'; import { readFileSync, writeFileSync, readdirSync } from 'node:fs'; import { digestOf } from '../transform/carlib.mjs';
const [dir, T, R] = process.argv.slice(2); const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const get = async (u) => { for (let a = 1; ; a++) { try { const x = await fetch(u, { signal: AbortSignal.timeout(900000) }); if (x.status === 200) return Buffer.from(await x.arrayBuffer()); if (a >= 12) throw new Error(`HTTP ${x.status} ${u}`); } catch (e) { if (a >= 12) throw e; } await sleep(10000); } };
const b = await get(`https://ipfs.filebase.io/ipfs/${T}?format=raw`);
if (!createHash('sha256').update(b).digest().equals(Buffer.from(digestOf(T)))) throw new Error('tables root hash mismatch');
const d = JSON.parse(b); if (d.county_root['/'] !== R) throw new Error('county_root mismatch'); const parts = [];
for (const [n, v] of Object.entries(d.tables)) { const files = readdirSync(`${dir}/tables/${n}`).sort(); for (const [i, p] of v.parts.entries()) { const body = await get(`https://ipfs.filebase.io/ipfs/${p.cid['/']}`); if (!body.equals(readFileSync(`${dir}/tables/${n}/${files[i]}`))) throw new Error(`part differs ${n}/${files[i]}`); parts.push({ table: n, part: files[i], cid: p.cid['/'], bytes: body.length, identical_to_local: true }); } }
writeFileSync(`${dir}/upload-tables-readback.json`, JSON.stringify({ root: T, countyRoot: R, gatewayUrl: `https://ipfs.filebase.io/ipfs/${T}`, parts, read_back_at: new Date().toISOString() }, null, 1));
console.log('tables readback OK', parts.length, 'parts', parts.reduce((s, p) => s + p.bytes, 0), 'bytes');
