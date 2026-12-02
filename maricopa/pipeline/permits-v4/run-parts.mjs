#!/usr/bin/env node
// Full conversion of maricopa-az-permits-v4 in parcel-ordered parts. Same stages and checks as
// repair/permits/run-convert.mjs --full, but the ~545k properties (~6.4M loose files, and as many again in
// hashed.zip/, ~4 KB each on this disk) would need ~55 GB at once, so:
//   per part i of N:  transform (PERMITS_PART=i/N) -> elephant-cli hash -> delete the loose folders and hashed.zip
//   then:             repair/merge-county-cars.mjs (one CountyIndex over every part's shards)
//                     -> elephant-cli validate the merged CAR -> export-tables -> repair/check-ids.mjs
//                     -> repair/permits/check-permits.mjs (counts, contractor-free, county property IDs)
// Writes convert-full/{county.car,tables/,...} and convert-full.json in run-convert's shape (stages.car,
// stages.tables, stages.transform.property_improvement_group), which publish reads. Parts with a passing
// parts/part-<i>.json are not redone (resumable). Free disk must stay >= FLOOR_GB (70) + PART_GB (16) before a part.
//
// Usage: node repair/maricopa-az-permits-v4/scripts/run-parts.mjs [--parts 4]
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, rmSync, mkdirSync, statfsSync, statSync, readdirSync } from 'node:fs';
import path from 'node:path';

const ROOT = process.env.COUNTY_REPAIR_JOB_DIR; const HERE = import.meta.dirname; // ROOT holds repair/<slug>/ (data); the tools are saved next to this file
const SLUG = 'maricopa-az-permits-v4';
const DIR = `${ROOT}/repair/${SLUG}`;
const cfg = JSON.parse(readFileSync(`${DIR}/permits-config.json`, 'utf8'));
const CLI = process.env.ELEPHANT_CLI_V1; // elephant-cli 1.58.1
const a = process.argv.slice(2);
const N = Number(a.includes('--parts') ? a[a.indexOf('--parts') + 1] : 4);
const FLOOR = Number(process.env.FLOOR_GB ?? 70), PART_GB = Number(process.env.PART_GB ?? 16);
const HEAP_GB = Number(cfg.heap_gb ?? 16);
const baseEnv = { ...process.env, UV_THREADPOOL_SIZE: '16', NODE_OPTIONS: `--max-old-space-size=${HEAP_GB * 1024}` };
const freeGb = () => { const s = statfsSync(ROOT); return (s.bavail * s.bsize) / 2 ** 30; };
const log = (m) => console.error(`${new Date().toISOString()} ${SLUG} ${m}`);
const sh = (cmd, args, env = baseEnv) => {
  const t = Date.now();
  try { return { ok: true, out: execFileSync(cmd, args, { cwd: ROOT, env, encoding: 'utf8', maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'pipe'] }) }; }
  catch (e) { return { ok: false, out: (e.stdout || '') + (e.stderr || '') }; }
  finally { log(`${cmd.split('/').pop()} ${String(args[0]).split('/').pop()} done in ${((Date.now() - t) / 1000).toFixed(0)} s`); }
};
const tail = (s, re) => s.split('\n').filter((l) => !/unknown format/i.test(l) && !/^\s*\d+: 0x[0-9a-f]+ /.test(l) && (!re || re.test(l))).slice(-6).join('\n');
const csvRows = (f) => (existsSync(f) ? readFileSync(f, 'utf8').trim().split('\n').length - 1 : null);

const PARTS = `${DIR}/parts`, work = `${DIR}/convert-full`, outFile = `${DIR}/convert-full.json`;
mkdirSync(PARTS, { recursive: true });
const result = { county: SLUG, page: cfg.page, submission: cfg.submission, mode: 'full', format: `parts (${N}), merged`, started_at: new Date().toISOString(), runner: `repair/${SLUG}/scripts/run-parts.mjs`, clis: { hash: CLI, export: CLI }, heap_gb: HEAP_GB, stages: {} };
const save = () => writeFileSync(outFile, JSON.stringify(result, null, 2) + '\n');
const fail = (stage, error) => { Object.assign(result, { ok: false, stage, error }); save(); console.log(`${SLUG} full: FAILED at ${stage}\n${error}`); process.exit(1); };
result.stages.source = { file: `${DIR}/${cfg.source.file}`, url: cfg.source.url, fetch: cfg.source.fetch };

const parts = [];
for (let i = 1; i <= N; i++) {
  const pdir = `${PARTS}/part-${i}`, pjson = `${PARTS}/part-${i}.json`;
  if (existsSync(pjson)) { const r = JSON.parse(readFileSync(pjson, 'utf8')); if (r.ok && r.n === N && existsSync(r.car)) { log(`part ${i}/${N}: already done`); parts.push(r); continue; } }
  const free = freeGb();
  if (free < FLOOR + PART_GB) fail(`part-${i}`, `${Math.round(free)} GB free, ${FLOOR + PART_GB} GB needed before a part`);
  rmSync(pdir, { recursive: true, force: true }); mkdirSync(pdir, { recursive: true });
  const t = sh('node', [`${HERE}/../../transform/${path.basename(path.dirname(cfg.transform))}/transform.mjs`, `${DIR}/${cfg.source.file}`, `${pdir}/properties`], { ...baseEnv, PERMITS_PART: `${i}/${N}` });
  if (!t.ok) fail(`part-${i} transform`, tail(t.out));
  const tr = JSON.parse(t.out.trim().split('\n').pop());
  const h = sh(CLI, ['hash', `${pdir}/properties`, '-o', `${pdir}/hashed.zip`, '-c', `${pdir}/hash.csv`, '--output-car', `${pdir}/county.car`]);
  if (!h.ok) fail(`part-${i} hash`, tail(h.out));
  const root = h.out.match(/root (\S+)\)/)?.[1];
  rmSync(`${pdir}/properties`, { recursive: true, force: true }); rmSync(`${pdir}/hashed.zip`, { recursive: true, force: true });
  const r = { ok: true, n: N, i, root, car: `${pdir}/county.car`, bytes: statSync(`${pdir}/county.car`).size, transform: tr, finished_at: new Date().toISOString() };
  writeFileSync(pjson, JSON.stringify(r, null, 2) + '\n'); parts.push(r);
  log(`part ${i}/${N}: ${tr.properties} properties, ${tr.permits} permits, root ${root}`);
}

// whole-set statistics from part 1, the part counts summed
const t1 = parts[0].transform;
const properties = parts.reduce((s, p) => s + p.transform.properties, 0), permits = parts.reduce((s, p) => s + p.transform.permits, 0);
const notProduced = parts.reduce((s, p) => s + p.transform.county_transform_wrote_no_property, 0);
const byCity = {};
for (const [city, v] of Object.entries(t1.by_city)) {
  const np = parts.reduce((s, p) => s + (p.transform.part.not_produced_permits_by_city[city] ?? 0), 0);
  const props = parts.reduce((s, p) => s + (p.transform.part.properties_by_city[city] ?? 0), 0);
  const { properties: _p, joined: _j, ...rest } = v;
  const unj = { ...v.unjoined }; delete unj.county_transform_wrote_no_property; if (np) unj.county_transform_wrote_no_property = np;
  const considered = v.rows - v.skipped_not_property_work;
  byCity[city] = { ...rest, unjoined: unj, joined: v.joined_before_county_check - np, join_rate_pct: Number((((v.joined_before_county_check - np) / considered) * 100).toFixed(3)), properties: props };
}
const joined = Object.values(byCity).reduce((s, v) => s + v.joined, 0);
result.stages.transform = {
  source: t1.source, permit_rows: t1.permit_rows, skipped_not_property_work: t1.skipped_not_property_work, permits_joined: joined, permits_unjoined: t1.permit_rows - joined,
  join_rate_pct: Number(((joined / t1.permit_rows) * 100).toFixed(3)), by_city: byCity, county_transform_wrote_no_property: notProduced,
  parcels_with_permits: t1.parcels_with_permits, properties, permits, max_permits_on_a_parcel: Math.max(...parts.map((p) => p.transform.max_permits_on_a_parcel)),
  files: parts.reduce((s, p) => s + p.transform.files, 0), addressless_parcels: parts.reduce((s, p) => s + p.transform.addressless_parcels, 0),
  coverage: t1.coverage, all_candidates: t1.all_candidates, seed_group: t1.seed_group, property_improvement_group: t1.property_improvement_group,
  parts: parts.map((p) => ({ part: p.i, root: p.root, bytes: p.bytes, properties: p.transform.properties, permits: p.transform.permits, first_parcel: p.transform.part.first_parcel, last_parcel: p.transform.part.last_parcel })),
};
if (permits !== joined) fail('transform', `permits written ${permits} != permits joined ${joined}`);
save();

// merge -> validate -> export tables -> checks
rmSync(work, { recursive: true, force: true }); mkdirSync(work, { recursive: true });
const m = sh('node', [`${HERE}/../shared/merge-county-cars.mjs`, `${work}/county.car`, ...parts.map((p) => p.car)]);
if (!m.ok) fail('merge', tail(m.out));
const merged = JSON.parse(m.out.trim().split('\n').pop());
if (merged.properties !== properties) fail('merge', `merged CAR has ${merged.properties} properties, parts wrote ${properties}`);
const vc = sh(CLI, ['validate', `${work}/county.car`, '--output-csv', `${work}/car-errors.csv`]);
result.stages.car = { ok: vc.ok, root: merged.root, file: `${work}/county.car`, bytes: statSync(`${work}/county.car`).size, merged: { shards: merged.shards, blocks: merged.blocks }, summary: tail(vc.out, /errors|passed|failed|checks?|blocks|root|schema/i), error_rows: csvRows(`${work}/car-errors.csv`) };
if (!vc.ok) fail('validate-car', result.stages.car.summary);
save();
const x = sh(CLI, ['export-tables', `${work}/county.car`, '--output', `${work}/tables`, '--output-json', `${work}/tables-export.json`]);
if (!x.ok) fail('export-tables', tail(x.out));
const tables = readdirSync(`${work}/tables`).filter((f) => f !== 'tables.car');
const want = ['address', 'address_has_parcel', 'parcel', 'properties', 'property', 'property_has_property_improvement', 'property_improvement'];
const missing = want.filter((c) => !tables.includes(c));
result.stages.tables = { root: x.out.match(/root (\S+)\)/)?.[1], tables, missing };
if (missing.length) fail('export-tables', `entity classes with no table: ${missing.join(', ')}`);
const ids = sh('node', [`${HERE}/../shared/check-ids.mjs`, `${work}/tables`]);
result.stages.property_ids = { ok: ids.ok, summary: ids.out.trim() };
if (!ids.ok) fail('property-ids', ids.out.trim());
const pc = sh('node', [`${HERE}/../shared/check-permits.mjs`, `${work}/tables`, cfg.county_tables ? `${ROOT}/${cfg.county_tables}` : '-', String(permits), String(properties)]);
try { result.stages.permits_checks = JSON.parse(pc.out.trim().split('\n').pop()); } catch { result.stages.permits_checks = { ok: false, error: tail(pc.out) }; }
if (!pc.ok || !result.stages.permits_checks.ok) fail('permits-checks', JSON.stringify(result.stages.permits_checks));
result.ok = true; result.finished_at = new Date().toISOString();
for (const p of parts) rmSync(p.car, { force: true });
result.cleaned = ['parts/*/properties', 'parts/*/hashed.zip', 'parts/*/county.car (merged into convert-full/county.car)'];
save();
console.log(`${SLUG} full: OK  ${properties} properties, ${permits} permits, CAR ${merged.root}, ${tables.length} tables`);
