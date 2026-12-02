// Read the published Wake property_improvement archive (linked layout, elephant-cli 1.x) and
// reconstruct, per property, the exact input files that hash to the same blocks:
// Seed root + relationship_address_parcel + address + parcel, PI root + property + permits + relationships.
// Links {"/": "<cid>"} are turned back into {"/": "./<file>"}.
import { readCar } from './carlib.mjs';

export const SEED = 'bafkreibhurphpjdq33ysit57jtzmdldgngepsdbsw4vm7esawth2ezgaxu';
export const PI = 'bafkreicyzywzwhmguojpi2otgrwsyi37le3u4lnavljbxu76cnrudxaxfu';

export function loadCar(path) { const m = new Map(); for (const b of readCar(path)) m.set(b.cid, b.data); return m; }
export const J = (m, cid) => { const d = m.get(cid); if (!d) throw new Error(`block ${cid} missing`); return JSON.parse(d.toString('utf8')); };

export function* properties(m, root) {
  const r = J(m, root);
  for (const s of r.shards) for (const p of J(m, s['/']).properties) yield { property_cid: p.property_cid['/'], groups: Object.fromEntries(Object.entries(p.data_groups).map(([k, v]) => [k, v['/']])) };
}

const relink = (obj, names) => JSON.parse(JSON.stringify(obj), (k, v) => (v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 1 && typeof v['/'] === 'string' && names.has(v['/']) ? { '/': `./${names.get(v['/'])}` } : v));

/** Seed files of a linked seed root: { files, names(cid->file), pin, address, parcel } */
export function seedFiles(m, seedRoot) {
  const files = {}; const names = new Map();
  const root = J(m, seedRoot);
  const relCid = root.relationships.address_has_parcel['/'];
  const rel = J(m, relCid);
  names.set(rel.from['/'], 'address.json'); names.set(rel.to['/'], 'parcel.json'); names.set(relCid, 'relationship_address_parcel.json');
  files['address.json'] = J(m, rel.from['/']); files['parcel.json'] = J(m, rel.to['/']);
  files['relationship_address_parcel.json'] = relink(rel, names);
  files[`${SEED}.json`] = relink(root, names);
  return { files, names, pin: files['parcel.json'].parcel_identifier, cids: { root: seedRoot, rel: relCid, address: rel.from['/'], parcel: rel.to['/'] } };
}

/** Published PI group of one property: { propertyCid, permits: [{cid, record}] } in root order */
export function piPermits(m, piRoot) {
  const root = J(m, piRoot); let propertyCid = null; const permits = [];
  for (const l of root.relationships.property_has_property_improvement) {
    const rel = J(m, l['/']);
    if (propertyCid && propertyCid !== rel.from['/']) throw new Error(`PI root ${piRoot} has two property blocks`);
    propertyCid = rel.from['/'];
    permits.push({ cid: rel.to['/'], record: J(m, rel.to['/']) });
  }
  return { propertyCid, property: J(m, propertyCid), permits };
}
