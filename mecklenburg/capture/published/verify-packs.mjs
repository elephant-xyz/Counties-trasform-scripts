// Re-check every pack entry (root + every link target present); rewrite index.ndjson without bad entries.
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { openPacks } from '../../transform/carlib.mjs';
const W = `${process.env.MECKLENBURG_WORK_DIR ?? (() => { throw new Error('set MECKLENBURG_WORK_DIR'); })()}/`; const DIR = `${W}base/county-packs`;
const packs = openPacks(DIR); const LINK = /\{"\/":"(baguqeera[a-z2-7]+)"\}/g;
const good = []; let bad = 0;
for (const l of readFileSync(`${DIR}/index.ndjson`, 'utf8').split('\n')) { if (!l) continue; const r = JSON.parse(l); let ok = true;
  try { const { car, root } = packs.get(r.parcel); const todo = [root]; const seen = new Set();
    while (todo.length && ok) { const c = todo.pop(); if (seen.has(c)) continue; seen.add(c); const b = car.get(c); if (!b) { ok = false; break; } for (const m of b.toString('utf8').matchAll(LINK)) todo.push(m[1]); }
  } catch { ok = false; }
  if (ok) good.push(l); else bad++; }
if (bad) { renameSync(`${DIR}/index.ndjson`, `${DIR}/index.before-repair-${Date.now()}.ndjson`); writeFileSync(`${DIR}/index.ndjson`, good.join('\n') + '\n'); }
console.log(JSON.stringify({ good: good.length, bad }));
