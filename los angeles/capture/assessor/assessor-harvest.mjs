#!/usr/bin/env node
/**
 * LA County Assessor JSON, one anonymous GET per parcel, raw bodies kept as received.
 *   1. parcel-detail:     parcels the November seed left out (County and Tax gap)
 *   2. ownership-history: every parcel (Sales history)
 * Shards of 2,000 parcels (gzip NDJSON), written whole, so a restart resumes at the first missing shard.
 * One process only: the limit of 4 requests at a time is for the whole host.
 */
import fs from "node:fs"; import path from "node:path"; import readline from "node:readline"; import { gzipSync } from "node:zlib";
const BASE = path.resolve(import.meta.dirname, ".."), SEEDS = path.resolve(BASE, "../../seeds");
const API = "https://portal.assessor.lacounty.gov/api/", SIZE = 2000, WORKERS = 4;
const JOBS = [
  { dir: "parcel-detail", ep: "parceldetail", pick: (s, x) => x, key: "Parcel", ok: (j, a) => j.Parcel !== undefined },
  { dir: "ownership-history", ep: "parcel_ownershiphistory", pick: (s, x) => [...s, ...x], ok: (j, a) => j.AIN === a && Array.isArray(j.Parcel_OwnershipHistory) },
];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = o => console.log(JSON.stringify({ at: new Date().toISOString(), ...o }));
async function ains(f) {
  const out = new Set();
  for await (const l of readline.createInterface({ input: fs.createReadStream(path.join(SEEDS, f)) })) { const a = l.slice(0, 10); if (/^\d{10}$/.test(a) && l[10] === ",") out.add(a); }
  return out;
}
let streak = 0;
async function read(job, a) {
  let last;
  for (let n = 0; n < 7; n++) {
    try {
      const r = await fetch(`${API}${job.ep}?ain=${a}`, { headers: { "user-agent": "Mozilla/5.0 (compatible; oracle-county-ingest/1.0)" }, signal: AbortSignal.timeout(40000) });
      const body = await r.text();
      if (r.status === 403 || r.status === 429) { streak++; if (streak > 40) { log({ stop: `HTTP ${r.status} ${streak} times in a row` }); process.exit(2); } await sleep(60000); last = `HTTP ${r.status}`; continue; }
      let j = null; try { j = JSON.parse(body); } catch {}
      if (r.ok && j && job.ok(j, a)) { streak = 0; return { ain: a, retrieved_at: new Date().toISOString(), body }; }
      if (r.status === 404 && j?.Error === "Parcel not found.") { streak = 0; return { ain: a, retrieved_at: new Date().toISOString(), status: 404, body }; }
      last = `HTTP ${r.status} ${body.slice(0, 120)}`;
    } catch (e) { last = String(e.cause?.code ?? e.name); }
    await sleep(Math.min(60000, 1000 * 2 ** n));
  }
  return { ain: a, error: last };
}
const pid = path.join(BASE, "harvest.pid");
if (fs.existsSync(pid)) { try { process.kill(+fs.readFileSync(pid, "utf8"), 0); log({ stop: "already running" }); process.exit(1); } catch {} }
fs.writeFileSync(pid, String(process.pid));
const seed = await ains("los-angeles.csv"), left = await ains("los-angeles.excluded.csv");
for (const a of seed) left.delete(a);
for (const job of JOBS) {
  const list = job.pick([...seed], [...left]).sort(), dir = path.join(BASE, job.dir);
  log({ job: job.dir, parcels: list.length });
  for (let s = 0; s * SIZE < list.length; s++) {
    const ids = list.slice(s * SIZE, (s + 1) * SIZE), f = path.join(dir, `part-${String(s).padStart(5, "0")}.ndjson.gz`);
    if (fs.existsSync(f)) continue;
    const out = new Array(ids.length); let k = 0; const t = Date.now();
    await Promise.all(Array.from({ length: WORKERS }, async () => { while (k < ids.length) { const i = k++; out[i] = await read(job, ids[i]); } }));
    const bad = out.filter(x => x.error);
    if (bad.length > ids.length / 10) { log({ stop: `${bad.length} failed in shard ${s}`, sample: bad.slice(0, 3) }); process.exit(3); }
    if (bad.length) fs.appendFileSync(path.join(dir, "failed.ndjson"), bad.map(x => JSON.stringify(x)).join("\n") + "\n");
    fs.writeFileSync(f + ".tmp", gzipSync(out.filter(x => !x.error).map(x => JSON.stringify(x)).join("\n") + "\n")); fs.renameSync(f + ".tmp", f);
    log({ job: job.dir, done: Math.min((s + 1) * SIZE, list.length), of: list.length, failed: bad.length, perSec: +(ids.length / ((Date.now() - t) / 1000)).toFixed(1) });
  }
  log({ job: job.dir, complete: true });
}
fs.unlinkSync(pid);
