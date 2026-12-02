// Permits v5 identity check: every published property keeps its property ID; unchanged ones keep their packed permits block CID;
// exactly the rebuilt ones get a new block; every added property ID is a county-group property ID.
import { readFileSync } from 'node:fs'; import { openCars } from '../transform/carlib.mjs';
const [oldCar, oldRoot, newCar, newRoot, countyCar, countyRoot, changedFile] = process.argv.slice(2);
const PI = 'bafkreicyzywzwhmguojpi2otgrwsyi37le3u4lnavljbxu76cnrudxaxfu', C = 'bafkreia6tjziby3upxmidymud5iusd32urrztslgrudkwysc7ydmxoekuq';
const idx = (p, r, g) => { const car = openCars([p], 4_000_000); const J = (c) => JSON.parse(car.get(c)); const m = new Map(); const root = J(r); for (const s of root.shards) for (const e of J(s['/']).properties) m.set(e.property_cid['/'], e.data_groups[g]['/']); return { m, declared: root.properties }; };
const a = idx(oldCar, oldRoot, PI), b = idx(newCar, newRoot, PI), c = idx(countyCar, countyRoot, C);
const changed = new Map(readFileSync(changedFile, 'utf8').split('\n').filter(Boolean).map((l) => { const [, p, k] = l.split(/\s+/); return [p, k]; }));
let same = 0, diff = 0, missing = 0, unexpected = 0, notChanged = 0;
for (const [p, dg] of a.m) { const n = b.m.get(p); if (!n) { missing++; continue; } if (n === dg) { same++; if (changed.has(p)) notChanged++; } else { diff++; if (!changed.has(p)) unexpected++; } }
const added = [...b.m.keys()].filter((p) => !a.m.has(p)); const addedNotCounty = added.filter((p) => !c.m.has(p)).length; const addedNotListed = added.filter((p) => changed.get(p) !== 'new').length;
const out = { published_properties: a.m.size, new_properties: b.m.size, declared: b.declared, property_ids_missing: missing, property_ids_added: added.length, added_not_in_county_group: addedNotCounty, added_not_listed_new: addedNotListed,
  permits_block_identical: same, permits_block_changed: diff, changed_listed: [...changed.values()].filter((k) => k === 'changed').length, changed_but_not_listed: unexpected, listed_but_identical: notChanged,
  county_group_properties: c.m.size, coverage_pct: +(100 * b.m.size / c.m.size).toFixed(2) };
out.ok = missing === 0 && unexpected === 0 && notChanged === 0 && addedNotCounty === 0 && addedNotListed === 0 && b.declared === b.m.size && out.changed_listed === diff;
console.log(JSON.stringify(out));
