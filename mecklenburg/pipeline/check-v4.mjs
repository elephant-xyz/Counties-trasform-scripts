// v4 identity check against the published archive: same property set and IDs; unchanged properties keep their packed
// County block CID; exactly the rebuilt properties have a new one.
import { readFileSync } from 'node:fs'; import { openCars } from '../transform/carlib.mjs';
const [oldCar, oldRoot, newCar, newRoot, changedFile] = process.argv.slice(2); const C = 'bafkreia6tjziby3upxmidymud5iusd32urrztslgrudkwysc7ydmxoekuq';
const idx = (p, r) => { const car = openCars([p], 4_000_000); const J = (c) => JSON.parse(car.get(c)); const m = new Map(); const root = J(r); for (const s of root.shards) for (const e of J(s['/']).properties) m.set(e.property_cid['/'], e.data_groups[C]['/']); return { m, declared: root.properties, blocks: car.blocks }; };
const a = idx(oldCar, oldRoot), b = idx(newCar, newRoot); const changed = new Set(readFileSync(changedFile, 'utf8').split('\n').filter(Boolean).map((l) => l.split(/\s+/)[1]));
let same = 0, diff = 0, missing = 0, unexpected = 0, notChanged = 0; for (const [p, dg] of a.m) { const n = b.m.get(p); if (!n) { missing++; continue; } if (n === dg) { same++; if (changed.has(p)) notChanged++; } else { diff++; if (!changed.has(p)) unexpected++; } }
const out = { published_properties: a.m.size, new_properties: b.m.size, declared: b.declared, property_ids_missing: missing, property_ids_added: [...b.m.keys()].filter((p) => !a.m.has(p)).length, county_block_identical: same, county_block_changed: diff, changed_expected: changed.size, changed_but_not_in_list: unexpected, in_list_but_unchanged: notChanged, blocks: b.blocks };
out.ok = a.m.size === b.m.size && b.declared === b.m.size && !missing && !out.property_ids_added && diff === changed.size && !unexpected && !notChanged; console.log(JSON.stringify(out)); process.exit(out.ok ? 0 : 1);
