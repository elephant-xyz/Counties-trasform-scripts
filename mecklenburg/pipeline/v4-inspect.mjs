import { openCars } from '../transform/carlib.mjs'; import { readFileSync } from 'node:fs';
const W = `${process.env.MECKLENBURG_WORK_DIR ?? (() => { throw new Error('set MECKLENBURG_WORK_DIR'); })()}/`; const ROOT = 'baguqeeraxy7il4r3pvmvqesyyxprthf73g7ldnuz4l7iqytr4xvabaczzg3q';
const t0 = Date.now(); const car = openCars([`${W}work/county-v3/mecklenburg-county.car`], 4_000_000); console.error('indexed', car.blocks, (Date.now() - t0) / 1000);
const J = (c) => JSON.parse(car.get(c)); const root = J(ROOT); const e = J(root.shards[0]['/']).properties[0];
console.log(JSON.stringify(e)); const seed = car.get(e.property_cid['/']).toString(); console.log(seed);
const rel = JSON.parse(seed).relationships.address_has_parcel['/']; console.log(car.get(rel).toString());
const b = J(Object.entries(e.data_groups).find(([k]) => k.startsWith('bafkreia6'))[1]['/']);
console.log(Object.keys(b), Object.keys(b.entities).length); console.log(JSON.stringify(b.relationships).slice(0, 1500));
console.log(JSON.stringify(Object.entries(b.entities).slice(0, 2)).slice(0, 700));
