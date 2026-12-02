#!/usr/bin/env node
// Resumable fetch of published county-group property subtrees (one CAR export per property)
// from the public Filebase gateway, kept under its rate limit. Nothing is re-mined: these are the
// already published blocks, read back so unchanged records can be carried into the new archive.
// Usage: node fetch-base.mjs <list: "parcel countyRootCid" per line> [--rate 3]
// Output: base/county-packs/pack-XXXX.bin (concatenated CAR exports) + index.ndjson
import { digestOf } from '../../transform/carlib.mjs';
import { mkdirSync, existsSync, readFileSync, appendFileSync, openSync, writeSync, fstatSync, closeSync, readdirSync, rmdirSync } from 'node:fs';
const W = `${process.env.MECKLENBURG_WORK_DIR ?? (() => { throw new Error('set MECKLENBURG_WORK_DIR'); })()}/`; const DIR = `${W}base/county-packs`;
const [list, ...rest] = process.argv.slice(2);
const opt = (k, d) => (rest.includes(k) ? rest[rest.indexOf(k) + 1] : d);
let rate = Number(opt('--rate', 3)); const MAXRATE = Number(opt('--max-rate', 3.3));
mkdirSync(DIR, { recursive: true });
// one writer only: two processes appending to the same pack corrupt each other's offsets
try { mkdirSync(`${DIR}/.lock`); } catch { console.error('another fetch-base is running (base/county-packs/.lock)'); process.exit(3); }
const unlock = () => { try { rmdirSync(`${DIR}/.lock`); } catch {} }; process.on('exit', unlock); for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { unlock(); process.exit(1); });
const done = new Set(existsSync(`${DIR}/index.ndjson`) ? readFileSync(`${DIR}/index.ndjson`, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).parcel) : []);
const todo = readFileSync(list, 'utf8').split('\n').filter(Boolean).map((l) => l.split(' ')).filter(([p]) => !done.has(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (o) => console.log(JSON.stringify({ t: new Date().toISOString(), ...o }));
const varint = (b, p) => { let x = 0, s = 0, c; do { c = b[p++]; x += (c & 0x7f) * 2 ** s; s += 7; } while (c & 0x80); return [x, p]; };
const LINK = /\{"\/":"(baguqeera[a-z2-7]+)"\}/g;
// complete = the root and every dag-json link target inside the export is a block of the export
function complete(buf, rootCid) {
  try {
    let [hl, p] = varint(buf, 0); p += hl; const have = new Set(); const texts = [];
    while (p < buf.length) {
      const [sl, q] = varint(buf, p); if (q + sl > buf.length) return 0;
      let c = q + 1; [, c] = varint(buf, c); [, c] = varint(buf, c); let dl; [dl, c] = varint(buf, c);
      have.add(buf.subarray(c, c + dl).toString('hex')); texts.push(buf.subarray(c + dl, q + sl).toString('utf8')); p = q + sl;
    }
    const need = (cid) => have.has(Buffer.from(digestOf(cid)).toString('hex'));
    if (!need(rootCid)) return 0;
    for (const t of texts) for (const m of t.matchAll(LINK)) if (!need(m[1])) return 0;
    return have.size;
  } catch { return 0; }
}
const PACK_MAX = 512 << 20;
let packNo = readdirSync(DIR).filter((f) => f.startsWith('pack-')).length; let fd = null, off = 0;
const openPack = () => { if (fd != null) closeSync(fd); const name = `pack-${String(Math.max(packNo - 1, 0)).padStart(4, '0')}.bin`; fd = openSync(`${DIR}/${name}`, 'a'); off = fstatSync(fd).size; if (off >= PACK_MAX) { closeSync(fd); packNo++; fd = openSync(`${DIR}/pack-${String(packNo - 1).padStart(4, '0')}.bin`, 'a'); off = 0; } if (packNo === 0) packNo = 1; };
openPack();
let ok = 0, r429 = 0, fail = 0, cooling = 0, since = 0; const t0 = Date.now();
async function one([parcel, cid]) {
  for (let a = 1; a <= 8; a++) {
    while (Date.now() < cooling) await sleep(500);
    let res, buf;
    try { res = await fetch(`https://ipfs.filebase.io/ipfs/${cid}?format=car`, { headers: { accept: 'application/vnd.ipld.car' }, signal: AbortSignal.timeout(90000) }); buf = Buffer.from(await res.arrayBuffer()); }
    catch { await sleep(3000 * a); continue; }
    if (res.status === 429) { r429++; since = 0; rate = Math.max(1, rate * 0.85); cooling = Date.now() + (Number(res.headers.get('retry-after')) || 15) * 1000; continue; }
    const blocks = res.status === 200 ? complete(buf, cid) : 0;
    if (!blocks) { await sleep(3000 * a); continue; }
    if (off >= PACK_MAX) { packNo++; openPack(); }
    const pack = `pack-${String(packNo - 1).padStart(4, '0')}.bin`;
    writeSync(fd, buf); appendFileSync(`${DIR}/index.ndjson`, JSON.stringify({ parcel, root: cid, pack, offset: off, bytes: buf.length, blocks }) + '\n'); off += buf.length;
    ok++; if (++since % 300 === 0) rate = Math.min(MAXRATE, rate + 0.1);
    return;
  }
  fail++; appendFileSync(`${DIR}/failed.ndjson`, JSON.stringify({ parcel, cid, t: new Date().toISOString() }) + '\n');
}
log({ start: true, todo: todo.length, already: done.size, rate });
const tick = setInterval(() => log({ ok, fail, r429, rate: Number(rate.toFixed(2)), per_s: Number((ok / ((Date.now() - t0) / 1000)).toFixed(2)), left: todo.length - ok - fail, eta_h: Number(((todo.length - ok - fail) / Math.max(ok, 1) * (Date.now() - t0) / 3.6e6).toFixed(1)) }), 60000);
const inflight = new Set();
for (const item of todo) {
  while (inflight.size >= 6) await Promise.race(inflight);
  const p = one(item).finally(() => inflight.delete(p)); inflight.add(p);
  await sleep(1000 / rate);
}
await Promise.all(inflight); clearInterval(tick);
log({ DONE: true, ok, fail, r429, seconds: Math.round((Date.now() - t0) / 1000) });
