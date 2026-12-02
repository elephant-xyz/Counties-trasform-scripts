import { loadCar, properties, seedFiles, piPermits, SEED, PI } from './published-pi.mjs';
import { writeProperty } from './writer.mjs';
import { rmSync, writeFileSync } from 'node:fs';
const [car, root, out, n] = process.argv.slice(2);
const m = loadCar(car); rmSync(out, { recursive: true, force: true });
const exp = []; let i = 0;
for (const p of properties(m, root)) {
  if (i++ >= Number(n)) break;
  const s = seedFiles(m, p.groups[SEED]); const pi = piPermits(m, p.groups[PI]);
  writeProperty(out, s.pin, s.files, pi.property, pi.permits.map((x) => x.record));
  exp.push({ pin: s.pin, property_cid: p.property_cid, pi_root: p.groups[PI], permits: pi.permits.map((x) => x.cid), property: pi.propertyCid });
}
writeFileSync(out + '.expected.json', JSON.stringify(exp, null, 1));
