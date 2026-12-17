#!/usr/bin/env node
// maricopa-az-permits-v5 local build with Elephant CLI 2 (2.0.0-alpha.0). No upload, no Atlas page, no network except the lexicon manifest /
// schema cache the tools already use.
//   node repair/maricopa-az-permits-v5/scripts/run-cli2.mjs sample   -> repair/maricopa-az-permits-v5/cli2-sample/   (200 properties)
//   node repair/maricopa-az-permits-v5/scripts/run-cli2.mjs full     -> repair/maricopa-az-permits-v5/cli2-packed/
// Stages: transform (flat property directories) -> validate the directory -> hash (packed, no --linked) -> validate the CAR -> export-tables
// -> repair/check-ids.mjs -> repair/permits/check-permits.mjs (against the County group's parcel table). A stage already recorded ok in
// build.json is not redone. Before every stage the free disk must be >= FLOOR_GB (60) + what the stage needs.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync, statfsSync, statSync, readdirSync } from 'node:fs';
import path from 'node:path';
const ROOT = process.env.COUNTY_REPAIR_JOB_DIR; const HERE = import.meta.dirname; const V5 = `${ROOT}/repair/maricopa-az-permits-v5`;
const CLI = process.env.ELEPHANT_CLI;
const mode = process.argv[2]; if (!['sample', 'full'].includes(mode)) { console.error('usage: run-cli2.mjs sample|full'); process.exit(2); }
const W = mode === 'sample' ? `${V5}/cli2-sample` : `${V5}/cli2-packed`; mkdirSync(W, { recursive: true });
const SRC = `${ROOT}/repair/maricopa-az-permits-v4/source-cut`; const COUNTY_TABLES = `${ROOT}/repair/maricopa-az-permits-v4/county-tables`;
const FLOOR = Number(process.env.FLOOR_GB ?? 60); const NEED = mode === 'sample' ? { transform: 1, hash: 1, export: 1 } : { transform: 45, hash: 25, export: 5 };
const freeGb = () => { const s = statfsSync(ROOT); return (s.bavail * s.bsize) / 2 ** 30; };
const log = (m) => console.error(`${new Date().toISOString()} v5 ${mode} ${m}`);
const file = `${W}/build.json`; const R = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { slug: 'maricopa-az-permits-v5', mode, cli: CLI, stages: {} };
const save = () => writeFileSync(file, JSON.stringify(R, null, 2) + '\n');
const fail = (stage, error) => { R.ok = false; R.failed_stage = stage; R.error = String(error).slice(-4000); save(); console.log(`v5 ${mode}: FAILED at ${stage}\n${R.error}`); process.exit(1); };
const run = (cmd, args, env = process.env) => { const t = Date.now(); try { return { ok: true, out: execFileSync(cmd, args, { cwd: ROOT, env, encoding: 'utf8', maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'pipe'] }), s: Math.round((Date.now() - t) / 1000) }; } catch (e) { return { ok: false, code: e.status, out: (e.stdout || '') + '\n' + (e.stderr || ''), stdout: e.stdout || '', s: Math.round((Date.now() - t) / 1000) }; } };
const stage = (name, needGb, fn) => {
  if (R.stages[name]?.ok) { log(`${name}: already done`); return R.stages[name]; }
  const free = freeGb(); if (free < FLOOR + needGb) fail(name, `${Math.round(free)} GB free; ${FLOOR} GB floor + ${needGb} GB for this stage needed`);
  log(`${name}: start (${Math.round(free)} GB free)`); const r = fn(); R.stages[name] = { ...r, free_gb_after: Math.round(freeGb()) }; save();
  if (!r.ok) fail(name, r.error ?? JSON.stringify(r).slice(0, 3000)); log(`${name}: ok in ${r.seconds} s`); return R.stages[name];
};
const csvRows = (f) => (existsSync(f) ? readFileSync(f, 'utf8').trim().split('\n').length - 1 : null);
const j = (s) => { try { return JSON.parse(s); } catch { return null; } };

const tr = stage('transform', NEED.transform, () => {
  const r = run('node', ['--max-old-space-size=16384', `${HERE}/../../transform/maricopa-az-permits-v5/transform.mjs`, SRC, `${W}/properties`, ...(mode === 'sample' ? ['--sample', '200'] : [])]);
  writeFileSync(`${W}/transform.out`, r.out); if (!r.ok) return { ok: false, seconds: r.s, error: r.out.slice(-3000) };
  const t = JSON.parse(r.out.trim().split('\n').pop()); writeFileSync(`${W}/transform.json`, JSON.stringify(t, null, 1));
  return { ok: true, seconds: r.s, properties: t.properties, permits: t.permits, files: t.files, county_transform_wrote_no_property: t.county_transform_wrote_no_property, property_improvement_group: t.property_improvement_group, seed_group: t.seed_group };
});
stage('validate-dir', 0, () => { const r = run(CLI, ['--json', 'validate', `${W}/properties`, '--output-csv', `${W}/errors.csv`]); const d = j(r.ok ? r.out : r.stdout); const rows = csvRows(`${W}/errors.csv`); return { ok: r.ok && rows === 0, seconds: r.s, error_rows: rows, summary: d ?? r.out.slice(-1500) }; });
const h = stage('hash', NEED.hash, () => { const r = run(CLI, ['--json', 'hash', `${W}/properties`, '--output-zip', `${W}/hashed`, '--output-csv', `${W}/hash.csv`, '--output-car', `${W}/county.car`]); const d = j(r.ok ? r.out : r.stdout); return { ok: r.ok && existsSync(`${W}/county.car`), seconds: r.s, summary: d ?? r.out.slice(-1500), car: `${W}/county.car`, car_bytes: existsSync(`${W}/county.car`) ? statSync(`${W}/county.car`).size : null }; });
stage('validate-car', 0, () => { const r = run(CLI, ['--json', 'validate', `${W}/county.car`, '--output-csv', `${W}/car-errors.csv`]); const d = j(r.ok ? r.out : r.stdout); const rows = csvRows(`${W}/car-errors.csv`); return { ok: r.ok && rows === 0, seconds: r.s, error_rows: rows, summary: d ?? r.out.slice(-1500) }; });
const x = stage('export-tables', NEED.export, () => { const r = run(CLI, ['--json', 'export-tables', `${W}/county.car`, '--output', `${W}/tables`, '--output-json', `${W}/tables-export.json`]); const d = j(r.ok ? r.out : r.stdout); const tables = existsSync(`${W}/tables`) ? readdirSync(`${W}/tables`).filter((f) => f !== 'tables.car') : [];
  const missing = ['address', 'address_has_parcel', 'parcel', 'properties', 'property', 'property_has_property_improvement', 'property_improvement'].filter((t) => !tables.includes(t));
  return { ok: r.ok && !missing.length, seconds: r.s, root: d?.root ?? JSON.parse(readFileSync(`${W}/tables-export.json`, 'utf8')).root, county_root: JSON.parse(readFileSync(`${W}/tables-export.json`, 'utf8')).countyRoot ?? null, tables: d?.tables ?? tables, missing, error: r.ok ? undefined : r.out.slice(-1500) }; });
stage('property-ids', 0, () => { const r = run('node', [`${HERE}/../shared/check-ids.mjs`, `${W}/tables`]); return { ok: r.ok, seconds: r.s, summary: r.out.trim() }; });
stage('permits-checks', 0, () => { const r = run('node', [`${HERE}/../shared/check-permits.mjs`, `${W}/tables`, COUNTY_TABLES, String(tr.permits), String(tr.properties)]); const d = j((r.ok ? r.out : r.stdout).trim().split('\n').pop()); return { ok: r.ok && d?.ok === true, seconds: r.s, ...(d ?? { error: r.out.slice(-1500) }) }; });
R.ok = true; R.finished_at = new Date().toISOString(); R.archive_root = h.summary?.car?.root ?? null; R.tables_root = x.root; save();
console.log(`v5 ${mode}: OK  ${tr.properties} properties, ${tr.permits} permits, archive root ${R.archive_root}, tables root ${x.root}`);
