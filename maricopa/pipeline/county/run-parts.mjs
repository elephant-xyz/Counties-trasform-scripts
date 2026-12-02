#!/usr/bin/env node
// Maricopa County, AZ full conversion in parcel-ordered parts (County data group, Seed inside).
// 1.76M parcels written as loose per-property folders take ~66 KB each on this disk (~116 GB), and a
// directory `elephant-cli validate` runs ~0.35 s per property (~170 h). So each part of PART_SIZE
// parcels (FolioKey order) is: transform -> hash -> validate CAR (the full lexicon, graph, root and
// orphan checks on every property) -> export-tables -> check-ids -> delete the loose folders and the
// hashed ZIPs. Parts that already have a passing part-<n>.json are skipped (resumable).
// A free-disk floor (FLOOR_GB, default 60, plus HEADROOM_GB for the part's working files) is
// checked before every part; below it the run stops and says so.
//
// Usage: node counties/maricopa-az/scripts/county/run-parts.mjs [--part-size 100000] [--only N | --parts A-B]
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync, statfsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { DuckDBInstance } from '@duckdb/node-api';

const ROOT = path.resolve(import.meta.dirname, '../..'); // this county folder (maricopa/)
const DIR = path.resolve(process.env.DATA_DIR ?? (() => { throw new Error('set DATA_DIR'); })(), 'artifacts/appraisal/maricopa-az/county');
const WORK = `${DIR}/convert-full`;
// ELEPHANT_CLI: the CLI that hashes/validates/exports (the 2026-11 county build used Elephant CLI 1.x)
const CLI = process.env.ELEPHANT_CLI;
const a = process.argv.slice(2);
const opt = (k, d) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
const PART = Number(opt('--part-size', 100000));
const ONLY = opt('--only', null);
const RANGE = opt('--parts', null); // e.g. 2-9: run only these parts (two runners can split the work)
const FLOOR = Number(process.env.FLOOR_GB ?? 60), HEADROOM = Number(process.env.HEADROOM_GB ?? 12);
const env = { ...process.env, NODE_OPTIONS: `--max-old-space-size=${Number(process.env.HEAP_GB ?? 10) * 1024}` };
const freeGb = () => { const s = statfsSync(ROOT); return (s.bavail * s.bsize) / 2 ** 30; };
const log = (m) => console.error(`${new Date().toISOString()} ${m}`);
const sh = (cmd, args) => {
  const t = Date.now();
  try { return { ok: true, out: execFileSync(cmd, args, { cwd: ROOT, env, encoding: 'utf8', maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'pipe'] }), s: (Date.now() - t) / 1000 }; }
  catch (e) { return { ok: false, out: (e.stdout || '') + (e.stderr || ''), s: (Date.now() - t) / 1000 }; }
};
const tail = (s, re) => s.split('\n').filter((l) => !/unknown format/i.test(l) && (!re || re.test(l))).slice(-8).join('\n');

mkdirSync(WORK, { recursive: true });
// Part boundaries from the prepared Secured Master (FolioKey order).
const db = await DuckDBInstance.create(':memory:'); const c = await db.connect();
const bounds = (await c.runAndReadAll(`select FolioKey from (select FolioKey, row_number() over (order by FolioKey) - 1 i from read_parquet('${DIR}/source/prepared/secured.parquet')) where i % ${PART} = 0 order by FolioKey`)).getRowObjectsJS().map((r) => r.FolioKey);
const total = Number((await c.runAndReadAll(`select count(*) n from read_parquet('${DIR}/source/prepared/secured.parquet')`)).getRowObjectsJS()[0].n);
c.closeSync?.();
if (!RANGE && !ONLY) writeFileSync(`${WORK}/parts-plan.json`, JSON.stringify({ part_size: PART, parcels: total, parts: bounds.length, bounds }, null, 1) + '\n');
log(`${total} parcels, ${bounds.length} parts of ${PART}`);

for (let i = 0; i < bounds.length; i++) {
  const n = String(i + 1).padStart(2, '0');
  if (ONLY && Number(ONLY) !== i + 1) continue;
  if (RANGE) { const [x, y] = RANGE.split('-').map(Number); if (i + 1 < x || i + 1 > y) continue; }
  const resFile = `${WORK}/part-${n}.json`;
  if (existsSync(resFile) && JSON.parse(readFileSync(resFile, 'utf8')).ok) { log(`part ${n} already passed, skipped`); continue; }
  // Wait (up to MAX_WAIT_H, default 8 h) for disk headroom: other counties are converting on this disk too.
  let free = freeGb(); const waitStart = Date.now();
  while (free < FLOOR + HEADROOM) {
    if (Date.now() - waitStart > Number(process.env.MAX_WAIT_H ?? 8) * 3600e3) { log(`STOP: ${free.toFixed(1)} GB free, below the ${FLOOR} GB floor + ${HEADROOM} GB part headroom for ${process.env.MAX_WAIT_H ?? 8} h; re-run to resume`); process.exit(3); }
    log(`WAIT part ${n}: ${free.toFixed(1)} GB free < ${FLOOR + HEADROOM} GB`); await new Promise((r) => setTimeout(r, 300e3)); free = freeGb();
  }
  const lo = bounds[i], hi = bounds[i + 1] ?? null;
  const pw = `${WORK}/part-${n}`;
  rmSync(pw, { recursive: true, force: true }); mkdirSync(pw, { recursive: true });
  const res = { part: i + 1, lo, hi, started_at: new Date().toISOString(), free_gb_at_start: Number(free.toFixed(1)), stages: {} };
  const save = () => { res.finished_at = new Date().toISOString(); writeFileSync(resFile, JSON.stringify(res, null, 2) + '\n'); };
  const fail = (stage, err) => { res.ok = false; res.stage = stage; res.error = err; save(); log(`part ${n} FAILED at ${stage}: ${err}`); process.exit(1); };

  // pins for this part
  const db2 = await DuckDBInstance.create(':memory:'); const c2 = await db2.connect();
  const ids = (await c2.runAndReadAll(`select FolioKey from read_parquet('${DIR}/source/prepared/secured.parquet') where FolioKey >= '${lo}'${hi ? ` and FolioKey < '${hi}'` : ''} order by FolioKey`)).getRowObjectsJS().map((r) => r.FolioKey);
  c2.closeSync?.();
  const pinsFile = `${pw}/pins.txt`; writeFileSync(pinsFile, ids.join(','));
  log(`part ${n}: ${ids.length} parcels ${lo}..${hi ?? 'end'}`);
  const t = sh('node', [`${ROOT}/transform/maricopa-az/transform.mjs`, `${DIR}/source`, `${pw}/properties`, '--pins-file', pinsFile]);
  if (!t.ok) fail('transform', tail(t.out));
  res.stages.transform = { ...JSON.parse(t.out.trim().split('\n').pop()), seconds: t.s };
  if (res.stages.transform.properties !== ids.length) fail('transform', `wrote ${res.stages.transform.properties} of ${ids.length}`);
  log(`part ${n}: transform ${t.s.toFixed(0)} s`);

  const h = sh(CLI, ['hash', `${pw}/properties`, '-o', `${pw}/hashed.zip`, '-c', `${pw}/hash.csv`, '--output-car', `${pw}/county.car`]);
  if (!h.ok) fail('hash', tail(h.out));
  res.stages.hash = { root: h.out.match(/root (\S+)\)/)?.[1], blocks: Number(h.out.match(/\((\d+) blocks/)?.[1]), seconds: h.s };
  log(`part ${n}: hash ${h.s.toFixed(0)} s root ${res.stages.hash.root}`);
  rmSync(`${pw}/properties`, { recursive: true, force: true }); rmSync(`${pw}/hashed.zip`, { recursive: true, force: true });

  const v = sh(CLI, ['validate', `${pw}/county.car`, '--output-csv', `${pw}/car-errors.csv`]);
  res.stages.validate_car = { ok: v.ok && /passed every check/.test(v.out), summary: tail(v.out, /processed|errors|passed|failed/), seconds: v.s };
  if (!res.stages.validate_car.ok) fail('validate-car', res.stages.validate_car.summary);
  log(`part ${n}: CAR validate ${v.s.toFixed(0)} s`);

  const x = sh(CLI, ['export-tables', `${pw}/county.car`, '--output', `${pw}/tables`]);
  if (!x.ok) fail('export-tables', tail(x.out));
  res.stages.tables = { root: x.out.match(/root (\S+)\)/)?.[1], tables: readdirSync(`${pw}/tables`).filter((f) => f !== 'tables.car'), seconds: x.s };
  const ck = sh('node', [`${ROOT}/pipeline/shared/check-ids.mjs`, `${pw}/tables`]);
  res.stages.property_ids = { ok: ck.ok, summary: ck.out.trim() };
  if (!ck.ok) fail('property-ids', ck.out.trim());
  res.ok = true; save();
  log(`part ${n}: OK (${ids.length} properties)`);
}
log('all parts done');
