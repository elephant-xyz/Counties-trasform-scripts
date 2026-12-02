import { loadCar, properties, seedFiles, piPermits, SEED, PI } from './published-pi.mjs';
import { createHash } from 'node:crypto';
const m = loadCar(process.argv[2]);
const canon = (v) => Array.isArray(v) ? '[' + v.map(canon).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}' : JSON.stringify(v);
const stats = { address: {}, parcel: {}, property: {} }; let bytesOk = 0, bytesBad = 0; const bad = [];
let n = 0;
for (const p of properties(m, 'baguqeerabnot7s7vgbczw6roegjigb72to3u6hr7r3g3b6rhrueumbtsvpqa')) {
  const s = seedFiles(m, p.groups[SEED]); const pi = piPermits(m, p.groups[PI]);
  const objs = { address: [s.cids.address, s.files['address.json']], parcel: [s.cids.parcel, s.files['parcel.json']], property: [pi.propertyCid, pi.property] };
  for (const [cls, [cid, o]] of Object.entries(objs)) {
    const nullKeys = Object.keys(o).filter((k) => o[k] === null).sort().join(',');
    const key = Object.keys(o).sort().join(',') + ' | nulls:' + nullKeys;
    stats[cls][key] = (stats[cls][key] ?? 0) + 1;
    if (m.get(cid).toString() === canon(o)) bytesOk++; else { bytesBad++; if (bad.length < 3) bad.push([m.get(cid).toString(), canon(o)]); }
  }
  n++;
}
console.log('properties', n, 'canonical bytes ok', bytesOk, 'bad', bytesBad); for (const b of bad) console.log(b);
for (const [c, s] of Object.entries(stats)) { const e = Object.entries(s).sort((a, b) => b[1] - a[1]); console.log(c, e.length, 'patterns'); for (const [k, v] of e.slice(0, 6)) console.log('  ', v, k); }
