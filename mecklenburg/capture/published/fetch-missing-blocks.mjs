#!/usr/bin/env node
// Fetch single published blocks by CID from the Filebase gateway (raw), keep only bytes that hash to the CID.
// Usage: node fetch-missing-blocks.mjs <cid list file> [--rate 2]   -> base/county-rebuilt/extra.ndjson (resumable)
import { readFileSync, appendFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { digestOf } from '../../transform/carlib.mjs';
const W = `${process.env.MECKLENBURG_WORK_DIR ?? (() => { throw new Error('set MECKLENBURG_WORK_DIR'); })()}/`; const OUT = `${W}base/county-rebuilt/extra.ndjson`;
const [list, ...rest] = process.argv.slice(2); let rate = Number(rest.includes('--rate') ? rest[rest.indexOf('--rate') + 1] : 2);
const have = new Set(existsSync(OUT) ? readFileSync(OUT, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).cid) : []);
const todo = [...new Set(readFileSync(list, 'utf8').split('\n').filter(Boolean))].filter((c) => !have.has(c));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let ok = 0, fail = 0, r429 = 0; const t0 = Date.now();
const GATEWAYS = ['https://ipfs.filebase.io', 'https://gateway.pinata.cloud'];
async function one(cid, i) {
  for (let a = 0; a < 10; a++) { const g = GATEWAYS[(i + a) % GATEWAYS.length];
    try { const res = await fetch(`${g}/ipfs/${cid}?format=raw`, { headers: { accept: 'application/vnd.ipld.raw' }, signal: AbortSignal.timeout(60000) });
      if (res.status === 429) { r429++; await sleep(8000); continue; }
      const b = Buffer.from(await res.arrayBuffer());
      if (res.status === 200 && createHash('sha256').update(b).digest().equals(Buffer.from(digestOf(cid)))) { appendFileSync(OUT, JSON.stringify({ cid, text: b.toString('utf8') }) + '\n'); ok++; return; }
    } catch {} await sleep(2000); }
  fail++;
}
const inflight = new Set(); let i = 0;
for (const cid of todo) { while (inflight.size >= 6) await Promise.race(inflight); const p = one(cid, i++).finally(() => inflight.delete(p)); inflight.add(p); await sleep(1000 / rate);
  if (i % 200 === 0) console.log(JSON.stringify({ ok, fail, r429, left: todo.length - ok - fail, per_s: Number((ok / ((Date.now() - t0) / 1000)).toFixed(2)) })); }
await Promise.all(inflight); console.log(JSON.stringify({ DONE: true, ok, fail, r429, seconds: Math.round((Date.now() - t0) / 1000) }));
