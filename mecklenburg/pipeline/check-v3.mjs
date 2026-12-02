// County follow-up identity check: kept property IDs equal the published ones, withdrawn absent, new present.
import { readFileSync } from 'node:fs'; import { openCars } from '../transform/carlib.mjs';
const [carPath, root, dir] = process.argv.slice(2); const car = openCars([carPath], 8_000_000); const J = (c) => JSON.parse(car.get(c));
const got = new Set(); const r = J(root); for (const s of r.shards) for (const p of J(s['/']).properties) got.add(p.property_cid['/']);
const col = (f, i) => readFileSync(`${dir}/${f}`, 'utf8').split('\n').filter(Boolean).map((l) => l.split(/\s+/)[i]);
const kept = col('expected.tsv', 1), dropped = col('drop.txt', 1), added = col('new-order.tsv', 1);
const out = { archive_properties: got.size, declared: r.properties, kept_expected: kept.length, kept_present_with_published_id: kept.filter((c) => got.has(c)).length, withdrawn: dropped.length, withdrawn_still_present: dropped.filter((c) => got.has(c)).length, new_expected: added.length, new_present: added.filter((c) => got.has(c)).length, blocks: car.blocks };
out.ok = out.archive_properties === out.declared && out.declared === kept.length + added.length && out.kept_present_with_published_id === kept.length && out.withdrawn_still_present === 0 && out.new_present === added.length;
console.log(JSON.stringify(out)); process.exit(out.ok ? 0 : 1);
