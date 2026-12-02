// Published property_improvement archive -> base/pi-index.ndjson.gz: one line per property
// { parcel, property_cid, seed_root, pi_root, permits:[permit_number...] }
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { openCars } from '../../transform/carlib.mjs';
const W = `${process.env.MECKLENBURG_WORK_DIR ?? (() => { throw new Error('set MECKLENBURG_WORK_DIR'); })()}/`;
const SEED = 'bafkreibhurphpjdq33ysit57jtzmdldgngepsdbsw4vm7esawth2ezgaxu', PI = 'bafkreicyzywzwhmguojpi2otgrwsyi37le3u4lnavljbxu76cnrudxaxfu';
const t0 = Date.now(); const car = openCars([`${W}base/pi.car`], 4_000_000);
console.error('indexed', car.blocks, 'dup', car.dup, (Date.now() - t0) / 1000, 's');
const J = (cid) => JSON.parse(car.get(cid));
const root = J('baguqeerawbm4c5p4enxwettb7xzhkrowxbhpeb6dekiercmd2lcqbmh5wafq');
const out = []; let permits = 0;
for (const s of root.shards) for (const p of J(s['/']).properties) {
  const piRoot = J(p.data_groups[PI]['/']);
  const nums = [].concat(piRoot.relationships.property_has_property_improvement).map((l) => { const r = J(l['/']); const rec = J(r.to['/']); return [rec.permit_number, r.from['/']]; });
  const prop = J(nums[0][1]);
  permits += nums.length;
  out.push(JSON.stringify({ parcel: prop.parcel_identifier, property_cid: p.property_cid['/'], seed_root: p.data_groups[SEED]['/'], pi_root: p.data_groups[PI]['/'], property_block: nums[0][1], permits: nums.map((x) => x[0]) }));
}
writeFileSync(`${W}base/pi-index.ndjson.gz`, gzipSync(out.join('\n') + '\n'));
console.log(JSON.stringify({ properties: out.length, declared: root.properties, permits, blocks: car.blocks, seconds: (Date.now() - t0) / 1000 }));
