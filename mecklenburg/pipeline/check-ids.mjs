// Compare a new archive's index with expected.tsv: property ids equal the published ones, and
// untouched properties keep their published data-group root.
import { readFileSync } from 'node:fs';
import { openCars } from '../transform/carlib.mjs';
const [carPath, expectedPath, groupCid, rootCid] = process.argv.slice(2);
const car = openCars([carPath], Number(process.argv[6] ?? 4_000_000)); const J = (c) => JSON.parse(car.get(c));
const got = new Map(); const root = J(rootCid);
for (const s of root.shards) for (const p of J(s['/']).properties) got.set(p.property_cid['/'], p.data_groups[groupCid]['/']);
let n = 0, idOk = 0, idBad = [], same = 0, sameBad = [];
for (const l of readFileSync(expectedPath, 'utf8').split('\n')) { if (!l) continue; n++; const [parcel, countyPcid, basePcid, unchangedRoot] = l.split('\t');
  const want = countyPcid || basePcid; if (got.has(want) && (!basePcid || !countyPcid || basePcid === countyPcid)) idOk++; else idBad.push(parcel);
  if (unchangedRoot) { if (got.get(want) === unchangedRoot) same++; else sameBad.push(parcel); } }
console.log(JSON.stringify({ archive_properties: got.size, declared: root.properties, expected: n, property_id_equal_published: idOk, property_id_mismatch: idBad.slice(0, 20), untouched_roots_identical: same, untouched_roots_changed: sameBad.slice(0, 20), blocks: car.blocks }));
