#!/usr/bin/env node
// Conversion stage of the repair job (build-county-transform steps 4 and 7), generic over
// counties. The county-specific part is only its transform (config/transforms.json).
//   1. fetch the submission source once into repair/<county>/source/
//   2. pick samples by variability (or --full: every row)
//   3. transform -> per-property lexicon directories
//   4. elephant-cli validate (live lexicon manifest)
//   5. elephant-cli hash -> county CAR, then validate the CAR
//   6. elephant-cli export-tables, and check every expected table is present
// Writes repair/<county>/convert-sample.json or convert-full.json. Nothing is uploaded or published here.
//
// Usage: node convert.mjs <county> [--full] [--sample N]
import { execFileSync } from 'node:child_process';
import { pushCoverageInputs } from './coverage-push.mjs';
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, rmSync } from 'node:fs';

const HERE = import.meta.dirname;
const CLI = process.env.ELEPHANT_CLI ?? 'elephant-cli';
// Full counties (400k+ properties) crash elephant-cli hash at the final CAR write under Node's
// default ~2 GB heap (Duval 2026-11-08); give child processes a larger heap.
const childEnv = { ...process.env, NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --max-old-space-size=6144`.trim() };
const sh = (cmd, args, cwd) => {
  try { return { ok: true, out: execFileSync(cmd, args, { cwd, env: childEnv, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] }) }; }
  catch (e) { return { ok: false, out: (e.stdout || '') + (e.stderr || '') }; }
};
// last 6 relevant lines, skipping native stack frames so a crash keeps its message
const tail = (s, re) => s.split('\n').filter((l) => !/unknown format/i.test(l) && !/^\s*\d+: 0x[0-9a-f]+ /.test(l) && (!re || re.test(l))).slice(-6).join('\n');
const csvRows = (f) => (existsSync(f) ? readFileSync(f, 'utf8').trim().split('\n').length - 1 : null);

export function hasTransform(slug) { return !!JSON.parse(readFileSync(`${HERE}/config/transforms.json`, 'utf8'))[slug]; }

export function convert(slug, { full = false, sample = 20, reuse = false } = {}) {
  const cfg = JSON.parse(readFileSync(`${HERE}/config/transforms.json`, 'utf8'))[slug];
  if (!cfg) return { county: slug, ok: false, stage: 'transform', error: 'no transform in config/transforms.json' };
  const dir = `${HERE}/repair/${slug}`;
  const mode = full ? 'full' : 'sample';
  const work = `${dir}/convert-${mode}`;
  const result = { county: slug, submission: cfg.submission, mode, started_at: new Date().toISOString(), stages: {} };
  const fail = (stage, error) => { Object.assign(result, { ok: false, stage, error }); return save(); };
  const save = () => { result.finished_at = new Date().toISOString(); writeFileSync(`${dir}/convert-${mode}.json`, JSON.stringify(result, null, 2) + '\n'); return result; };

  // 1. source
  const src = `${dir}/source/${cfg.source.file}`;
  if (!existsSync(src)) {
    mkdirSync(`${dir}/source`, { recursive: true });
    const r = sh('curl', ['-sSf', '-m', '1800', '-o', src, cfg.source.url]);
    if (!r.ok) return fail('fetch-source', tail(r.out));
  }
  result.stages.source = { file: src, url: cfg.source.url };

  // 2 + 3. samples and transform. --reuse keeps properties/ from a run that failed after the
  // transform (deleting and rewriting 400k folders takes ~30 min on this disk).
  const prev = reuse && existsSync(`${work}/properties`) && existsSync(`${dir}/convert-${mode}.json`)
    ? JSON.parse(readFileSync(`${dir}/convert-${mode}.json`, 'utf8')).stages?.transform : null;
  if (prev) {
    for (const f of ['hashed.zip', 'hash.csv', 'county.car', 'car-errors.csv', 'tables']) rmSync(`${work}/${f}`, { recursive: true, force: true });
    result.stages.transform = { ...prev, reused: true };
  } else {
  rmSync(work, { recursive: true, force: true }); mkdirSync(work, { recursive: true });
  const args = [`${HERE}/${cfg.transform}`, src, `${work}/properties`];
  if (!full && cfg.sampler === 'transform') {
    // the transform picks its own varied sample (sources whose columns pick-sample.mjs doesn't know)
    args.push('--sample', String(sample));
  } else if (!full) {
    const pins = sh('node', [`${HERE}/pick-sample.mjs`, src, String(sample)]);
    if (!pins.ok) return fail('sample', tail(pins.out));
    args.push('--pins', pins.out.trim());
  }
  const t = sh('node', args);
  if (!t.ok) return fail('transform', tail(t.out));
  result.stages.transform = JSON.parse(t.out.trim().split('\n').pop());
  }

  // 4. validate the per-property folders: samples only. On a directory it runs ~2.4 s per
  // property (measured, 200 Rock Island parcels: 484 s), against ~0.03 s for the same lexicon
  // checks on the CAR in step 5, so full runs rely on the CAR validate.
  if (!full) {
    const v = sh(CLI, ['validate', `${work}/properties`, '--output-csv', `${work}/errors.csv`]);
    result.stages.validate = { ok: v.ok, summary: tail(v.out, /processed|failed/), error_rows: csvRows(`${work}/errors.csv`), errors_csv: `${work}/errors.csv` };
    if (!v.ok) return fail('validate', result.stages.validate.summary);
  }

  // 5. hash -> CAR, validate CAR
  const h = sh(CLI, ['hash', `${work}/properties`, '-o', `${work}/hashed.zip`, '-c', `${work}/hash.csv`, '--output-car', `${work}/county.car`]);
  if (!h.ok) return fail('hash', tail(h.out));
  const root = h.out.match(/root (\S+)\)/)?.[1];
  const vc = sh(CLI, ['validate', `${work}/county.car`, '--output-csv', `${work}/car-errors.csv`]);
  result.stages.car = { ok: vc.ok, root, file: `${work}/county.car`, summary: tail(vc.out, /errors|passed|failed/) };
  if (!vc.ok) return fail('validate-car', result.stages.car.summary);

  // 6. export tables; every entity class and relationship written must appear
  const x = sh(CLI, ['export-tables', `${work}/county.car`, '--output', `${work}/tables`]);
  if (!x.ok) return fail('export-tables', tail(x.out));
  const tables = readdirSync(`${work}/tables`).filter((f) => f !== 'tables.car');
  const written = new Set();
  // classes written, from up to 2,000 properties (enough to see every class; reading all is slow)
  for (const p of readdirSync(`${work}/properties`).slice(0, 2000)) for (const f of readdirSync(`${work}/properties/${p}/data`)) {
    if (f.startsWith('baf')) continue;
    const j = JSON.parse(readFileSync(`${work}/properties/${p}/data/${f}`, 'utf8'));
    if (!j.from) written.add(f.replace(/(_\d+)?\.json$/, ''));
  }
  const missing = [...written].filter((c) => !tables.includes(c));
  result.stages.tables = { root: x.out.match(/root (\S+)\)/)?.[1], tables, missing };
  if (missing.length) return fail('export-tables', `entity classes with no table: ${missing.join(', ')}`);

  result.ok = true;
  // Full runs: the CAR and tables are the artifact; the loose per-property folders and the
  // hashed ZIP are tens of GB for a large county, so they go once the CAR has passed.
  if (full) {
    rmSync(`${work}/properties`, { recursive: true, force: true });
    rmSync(`${work}/hashed.zip`, { recursive: true, force: true }); // a directory of per-property zips on big counties
    result.cleaned = ['properties/', 'hashed.zip'];
  }
  return save();
}

if (process.argv[1] === import.meta.filename) {
  const slug = process.argv[2];
  const a = process.argv;
  const r = convert(slug, { full: a.includes('--full'), reuse: a.includes('--reuse'), sample: a.includes('--sample') ? Number(a[a.indexOf('--sample') + 1]) : 20 });
  console.log(r.ok ? `${slug} ${r.mode}: OK  ${r.stages.transform.properties} properties, CAR ${r.stages.car.root}, ${r.stages.tables.tables.length} tables`
    : `${slug} ${r.mode}: FAILED at ${r.stage}\n${r.error}`);
  if (r.mode === 'full') pushCoverageInputs(`${slug} full conversion`);
  process.exit(r.ok ? 0 : 1);
}
