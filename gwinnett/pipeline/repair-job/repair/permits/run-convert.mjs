#!/usr/bin/env node
// Conversion of a county PERMITS source to a Property_Improvement archive: convert.mjs steps 2-7
// (same commands, order, checks and result file), for a permits job whose configuration lives in
// its own folder (repair/<slug>/permits-config.json) so that no shared file (config/transforms.json,
// config/counties.json, convert.mjs) is edited. Differences from convert.mjs:
//  - the CAR is validated locally on full runs too (convert.mjs skips it and relies on the Atlas PR
//    validate; this job stops before any PR, so the local CAR validate is the check);
//  - acceptance checks specific to a permits group (stage `permits_checks`):
//      * property_improvement rows = property_has_property_improvement rows = permits written;
//      * every property of the permits archive has the SAME property ID (Seed CID) as the property
//        with that parcel id in the county's own exported tables (config.county_tables), i.e. the
//        permits hang off the property that the County group already publishes;
//  - a free-disk floor (default 60 GB) before a full run, and a lock so one conversion of the
//    county runs at a time.
// Writes repair/<slug>/convert-<mode>.json. Nothing is uploaded, pinned or published.
//
// Usage: node repair/permits/run-convert.mjs <slug> [--full | --sample N] [--reuse]
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, readdirSync, rmSync, mkdirSync, statfsSync, statSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../..');
const a = process.argv.slice(2);
const SLUG = a[0];
const REPAIR = process.env.GWINNETT_REPAIR_DIR ?? `${ROOT}/repair`; // run folders: <REPAIR>/<slug>/{permits-config.json,source,convert-*}
const CODE = path.resolve(ROOT, '../..'); // the county folder; permits-config.json names its transform relative to it
const DIR = `${REPAIR}/${SLUG}`;
const cfg = JSON.parse(readFileSync(`${DIR}/permits-config.json`, 'utf8'));
const CLI = process.env.ELEPHANT_CLI; // elephant-cli 1.58.1 was used
const EXPORT_CLI = process.env.EXPORT_CLI || (cfg.large_car ? process.env.ELEPHANT_CLI_LARGE_CAR : CLI);
const HEAP_GB = Number(process.env.PERMITS_HEAP_GB ?? cfg.heap_gb ?? 8);
const env = { ...process.env, UV_THREADPOOL_SIZE: '16', NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --max-old-space-size=${HEAP_GB * 1024}`.trim() };
const sh = (cmd, args) => {
  const t = Date.now();
  try { return { ok: true, out: execFileSync(cmd, args, { cwd: ROOT, env, encoding: 'utf8', maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'pipe'] }) }; }
  catch (e) { return { ok: false, out: (e.stdout || '') + (e.stderr || '') }; }
  finally { console.error(`${new Date().toISOString()} ${SLUG} ${cmd.split('/').pop()} ${String(args[0]).split('/').pop()} done in ${((Date.now() - t) / 1000).toFixed(0)} s`); }
};
const tail = (s, re) => s.split('\n').filter((l) => !/unknown format/i.test(l) && !/^\s*\d+: 0x[0-9a-f]+ /.test(l) && (!re || re.test(l))).slice(-6).join('\n');
const csvRows = (f) => (existsSync(f) ? readFileSync(f, 'utf8').trim().split('\n').length - 1 : null);
const freeGb = () => { const s = statfsSync(REPAIR); return (s.bavail * s.bsize) / 2 ** 30; };

const full = a.includes('--full');
const reuse = a.includes('--reuse');
const sample = a.includes('--sample') ? a[a.indexOf('--sample') + 1] : '25';
const mode = full ? 'full' : 'sample';
const work = `${DIR}/convert-${mode}`;
const src = `${DIR}/${cfg.source.file}`;
const result = { county: SLUG, page: cfg.page, submission: cfg.submission, mode, started_at: new Date().toISOString(), runner: 'repair/permits/run-convert.mjs', clis: { hash: CLI, export: EXPORT_CLI }, heap_gb: HEAP_GB, stages: {} };
const save = () => { result.finished_at = new Date().toISOString(); writeFileSync(`${DIR}/convert-${mode}.json`, JSON.stringify(result, null, 2) + '\n'); return result; };
const fail = (stage, error) => { Object.assign(result, { ok: false, stage, error }); save(); console.log(`${SLUG} ${mode}: FAILED at ${stage}\n${error}`); process.exit(1); };

if (full) {
  const lock = `${DIR}/convert-full.lock`;
  if (existsSync(lock)) {
    const pid = Number(readFileSync(lock, 'utf8'));
    let alive = false; try { process.kill(pid, 0); alive = true; } catch { /* owner gone */ }
    if (alive) { console.log(`${SLUG} full: already being converted by pid ${pid}; not started`); process.exit(5); }
  }
  writeFileSync(lock, String(process.pid));
  process.on('exit', () => { try { if (readFileSync(lock, 'utf8') === String(process.pid)) rmSync(lock); } catch { /* gone */ } });
  const need = Number(process.env.PERMITS_MIN_FREE_GB ?? 60) + (cfg.work_gb ?? 15);
  const free = freeGb();
  result.disk = { free_gb_at_start: Math.round(free), required_gb: need };
  if (free < need) fail('disk', `${Math.round(free)} GB free, ${need} GB required (60 GB floor + working space)`);
}
if (!existsSync(src)) fail('source', `${src} missing`);
result.stages.source = { file: src, url: cfg.source.url, fetch: cfg.source.fetch };

// 2 + 3. transform (the transform picks its own varied sample)
const prev = reuse && existsSync(`${work}/properties`) && existsSync(`${DIR}/convert-${mode}.json`)
  ? JSON.parse(readFileSync(`${DIR}/convert-${mode}.json`, 'utf8')).stages?.transform : null;
if (prev) {
  for (const f of ['hashed.zip', 'hash.csv', 'county.car', 'car-errors.csv', 'tables']) rmSync(`${work}/${f}`, { recursive: true, force: true });
  result.stages.transform = { ...prev, reused: true };
} else {
  rmSync(work, { recursive: true, force: true }); mkdirSync(work, { recursive: true });
  const t = sh('node', [`${CODE}/${cfg.transform}`, src, `${work}/properties`, ...(full ? [] : ['--sample', sample])]);
  if (!t.ok) fail('transform', tail(t.out));
  result.stages.transform = JSON.parse(t.out.trim().split('\n').pop());
  save();
}
const tr = result.stages.transform;

// 4. validate the per-property folders (samples only: ~2.4 s per property on a directory)
if (!full) {
  const v = sh(CLI, ['validate', `${work}/properties`, '--output-csv', `${work}/errors.csv`]);
  result.stages.validate = { ok: v.ok, summary: tail(v.out, /processed|failed/), error_rows: csvRows(`${work}/errors.csv`), errors_csv: `${work}/errors.csv` };
  if (!v.ok) fail('validate', result.stages.validate.summary);
}

// 5. hash -> CAR, validate the CAR (also on full runs)
const h = sh(CLI, ['hash', `${work}/properties`, '-o', `${work}/hashed.zip`, '-c', `${work}/hash.csv`, '--output-car', `${work}/county.car`]);
if (!h.ok) fail('hash', tail(h.out));
const root = h.out.match(/root (\S+)\)/)?.[1];
const vc = sh(CLI, ['validate', `${work}/county.car`, '--output-csv', `${work}/car-errors.csv`]);
result.stages.car = { ok: vc.ok, root, file: `${work}/county.car`, bytes: existsSync(`${work}/county.car`) ? statSync(`${work}/county.car`).size : null,
  summary: tail(vc.out, /errors|passed|failed|checks?|blocks|root|schema/i), error_rows: csvRows(`${work}/car-errors.csv`) };
if (!vc.ok) fail('validate-car', result.stages.car.summary);
save();

// 6. export tables; every entity class written must have a table
const x = sh(EXPORT_CLI, ['export-tables', `${work}/county.car`, '--output', `${work}/tables`, '--output-json', `${work}/tables-export.json`]);
if (!x.ok) fail('export-tables', tail(x.out));
const tables = readdirSync(`${work}/tables`).filter((f) => f !== 'tables.car');
const written = new Set();
for (const p of readdirSync(`${work}/properties`).slice(0, 2000)) for (const f of readdirSync(`${work}/properties/${p}/data`)) {
  if (f.startsWith('baf')) continue;
  const j = JSON.parse(readFileSync(`${work}/properties/${p}/data/${f}`, 'utf8'));
  if (!j.from) written.add(f.replace(/(_\d+)?\.json$/, ''));
}
const missing = [...written].filter((c) => !tables.includes(c));
result.stages.tables = { root: x.out.match(/root (\S+)\)/)?.[1], tables, missing };
if (missing.length) fail('export-tables', `entity classes with no table: ${missing.join(', ')}`);

// 7. one property ID per property row
const ids = sh('node', [`${ROOT}/repair/check-ids.mjs`, `${work}/tables`]);
result.stages.property_ids = { ok: ids.ok, summary: ids.out.trim() };
if (!ids.ok) fail('property-ids', ids.out.trim());

// 8. permits group checks: row counts, and the same property IDs as the county's own tables
const pc = sh('node', [`${ROOT}/repair/permits/check-permits.mjs`, `${work}/tables`, cfg.county_tables ? `${path.dirname(REPAIR)}/${cfg.county_tables}` : '-', String(tr.permits), String(tr.properties)]);
try { result.stages.permits_checks = JSON.parse(pc.out.trim().split('\n').pop()); } catch { result.stages.permits_checks = { ok: false, error: tail(pc.out) }; }
if (!pc.ok || !result.stages.permits_checks.ok) fail('permits-checks', JSON.stringify(result.stages.permits_checks));

result.ok = true;
if (full) {
  rmSync(`${work}/properties`, { recursive: true, force: true });
  rmSync(`${work}/hashed.zip`, { recursive: true, force: true });
  result.cleaned = ['properties/', 'hashed.zip'];
}
save();
console.log(`${SLUG} ${mode}: OK  ${tr.properties} properties, ${tr.permits} permits, CAR ${root}, ${tables.length} tables`);
