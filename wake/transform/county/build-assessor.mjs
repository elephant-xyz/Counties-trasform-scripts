#!/usr/bin/env node
// Writes the Wake roll accounts that have no published GIS polygon, with assessor.mjs exactly as
// county-repair-job has it (copied unchanged into ../src, sha256 in ../src/SHA256SUMS).
// transform.mjs is not run on GIS rows here: the GIS properties come byte for byte from the
// published archive (car_unpack.py), so they stay identical to what Atlas serves.
//
// usage: node build-assessor.mjs <extract-dir> <gis-reids.txt> <published-ids.txt> <out-dir> [--sample N] [--zip]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { loadAssessor, transformAssessor } from '../src/transforms/wake-nc/assessor.mjs';

const [dir, reidsFile, idsFile, out, ...rest] = process.argv.slice(2);
const opt = (k) => (rest.includes(k) ? rest[rest.indexOf(k) + 1] : null);
const lines = (f) => readFileSync(f, 'utf8').split('\n').map((s) => s.trim()).filter(Boolean);

// STRUCTURE_NULLS is a module-private constant of transform.mjs: read the literal from its source.
const src = readFileSync(new URL('../src/transforms/wake-nc/transform.mjs', import.meta.url), 'utf8');
const STRUCTURE_NULLS = (0, eval)(src.match(/const STRUCTURE_NULLS = (\[[\s\S]*?\]);/)[1]);

const manifest = await (await fetch('https://lexicon.elephant.xyz/api/manifest')).json();
const groups = { seed: manifest.Seed.ipfsCid, county: manifest.County.ipfsCid };

const gisReids = new Set(lines(reidsFile));
const gisIds = new Set(lines(idsFile));
const loaded = await loadAssessor(dir, gisReids, gisIds);
if (!loaded) throw new Error(`no RealEstData<date>.zip with receipt in ${dir}`);
const { records, req, stats } = loaded;

let pick = records;
if (opt('--sample')) {
  // as transform.mjs samples: one per kind x type-use x multi-card, up to N
  const n = Number(opt('--sample'));
  const seen = new Set(); pick = [];
  const cls = (r) => `${r.kind}|${r.cards[0].slice(653, 656).trim()}|${r.cards.length > 1}`;
  // round-robin over kinds so the rare kinds and the bulk (condo units) are all represented
  const byKind = new Map();
  for (const r of records) if (!seen.has(cls(r))) { seen.add(cls(r)); (byKind.get(r.kind) ?? byKind.set(r.kind, []).get(r.kind)).push(r); }
  const lists = [...byKind.values()];
  for (let i = 0; pick.length < n && lists.some((l) => l.length > i); i++) for (const l of lists) if (l[i] && pick.length < n) pick.push(l[i]);
  for (const r of records) if (pick.length < n && !pick.includes(r)) pick.push(r);
}
Object.assign(stats, { written: 0, addressless: 0, unmapped: {}, transfers: {}, written_by_kind: {} });
mkdirSync(out, { recursive: true });
const zip = rest.includes('--zip');
for (const rec of pick) {
  if (gisIds.has(rec.reid)) throw new Error(`identifier ${rec.reid} produced twice`);
  const { files, unmapped, addressed, transfers: t } = transformAssessor(rec, req, groups, STRUCTURE_NULLS);
  stats.written++;
  stats.written_by_kind[rec.kind] = (stats.written_by_kind[rec.kind] ?? 0) + 1;
  if (!addressed) stats.addressless++;
  stats.transfers[t] = (stats.transfers[t] ?? 0) + 1;
  for (const u of unmapped) stats.unmapped[u] = (stats.unmapped[u] ?? 0) + 1;
  const d = `${out}/${rec.reid}`;
  mkdirSync(d, { recursive: true });
  for (const [f, v] of Object.entries(files)) writeFileSync(`${d}/${f}`, JSON.stringify(v, null, 2) + '\n');
  if (zip) { execFileSync("zip", ["-qjm", `../${rec.reid}.zip`, ...Object.keys(files)], { cwd: d }); execFileSync("rmdir", [d]); }
}
console.log(JSON.stringify({ groups, ...stats, sample: pick.map((r) => `${r.reid}:${r.kind}`).slice(0, 60) }, null, 1));
