#!/usr/bin/env node
// Writes the copy of seeds.mjs each raw-source split reads (<county>/bulk/registered-seeds.mjs): a split runs from
// its own folder, so it cannot import _shared. `--check` exits 1 when a copy differs from the master.
//   node _shared/registered-seeds/sync.mjs [--check]
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
export const COUNTIES = ['mecklenburg', 'wake']; // Tarrant joins in its own change
const HEADER = '// GENERATED from _shared/registered-seeds/seeds.mjs by _shared/registered-seeds/sync.mjs: do not edit.\n';

export const copyText = () => HEADER + readFileSync(path.join(import.meta.dirname, 'seeds.mjs'), 'utf8');

if (process.argv[1] === import.meta.filename) {
  const check = process.argv.includes('--check');
  let bad = 0;
  for (const c of COUNTIES) {
    const file = path.join(ROOT, c, 'bulk', 'registered-seeds.mjs');
    if (check) {
      if (!existsSync(file) || readFileSync(file, 'utf8') !== copyText()) { console.error(`${path.relative(ROOT, file)} differs from _shared/registered-seeds/seeds.mjs`); bad++; }
    } else writeFileSync(file, copyText());
  }
  if (bad) process.exit(1);
}
