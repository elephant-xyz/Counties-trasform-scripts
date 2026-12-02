// Verify a built property_improvement CAR against the transform manifest and the published archives:
//  - every property CID in the CAR is a property of the published county group (linkage), and its PIN is a county parcel
//  - every published permit record CID (226,751 in the full run) is an entity of the new archive (superset)
//  - per property, the published permit CIDs are present under that same property
//  - counts of permits, properties, contractor-like keys (must be 0)
// Usage: node verify-car.mjs <car> <manifest.ndjson> [--full]
import { readFileSync } from 'node:fs';
import { readCar } from './carlib.mjs';
const [car, manifestPath, ...rest] = process.argv.slice(2); const full = rest.includes('--full');
const HERE = import.meta.dirname, TB = `${HERE}/..`;
const PI_KEYS = ['bafkreicyzywzwhmguojpi2otgrwsyi37le3u4lnavljbxu76cnrudxaxfu', 'bafkreiajy3hvb7xmyxmgfh64ts4drkwqq6dix2qgc5325tkzl652vhvrlq', 'bafkreicyzlp65yrmpe674iijzzpsyzfbo3rluo5ejxhv7yl36x4socq3uy']; // v10 lexicon, latest lexicon (Atlas #223)
const piOf = (dg) => dg[PI_KEYS.find((k) => dg[k])]['/'];
const countyProps = new Set(); for (const l of readFileSync(`${TB}/work/county-index/index.ndjson`, 'utf8').split('\n')) if (l) countyProps.add(JSON.parse(l).property_cid);
const manifest = readFileSync(manifestPath, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const blocks = new Map(); const rels = new Map(); const linkedPermits = new Map(); let root = null;
for (const b of readCar(car)) { const s = b.data.toString('utf8'); if (s.startsWith('{"label":"CountyIndex"')) root = b.cid; if (s.startsWith('{"entities"') || s.startsWith('{"label":"CountyIndex"') || s.startsWith('{"properties":[') || s.startsWith('{"label":"Property Improvement"')) blocks.set(b.cid, s); else if (s.startsWith('{"from"')) rels.set(b.cid, JSON.parse(s)); else if (s.includes('"request_identifier"') && s.includes('"permit_required"')) linkedPermits.set(b.cid, s); }
const J = (c) => JSON.parse(blocks.get(c));
const idx = J(root); const propGroups = new Map();
for (const sh of idx.shards) for (const p of J(sh['/']).properties) propGroups.set(p.property_cid['/'], piOf(p.data_groups));
const r = { car_root: root, properties_in_car: propGroups.size, declared: idx.properties, property_cids_in_county_group: 0, property_cids_not_in_county_group: 0,
  permits_in_car: 0, published_permit_cids_expected: 0, published_permit_cids_present_same_property: 0, published_permit_cids_missing: 0, manifest_properties_missing: 0, contractor_like_keys: 0, packed_groups: 0, linked_groups: 0 };
for (const [pc] of propGroups) countyProps.has(pc) ? r.property_cids_in_county_group++ : r.property_cids_not_in_county_group++;
const missing = [];
for (const m of manifest) {
  const g = propGroups.get(m.property_cid); if (!g) { r.manifest_properties_missing++; continue; }
  const s = blocks.get(g); if (!s) { r.manifest_properties_missing++; continue; }
  let d = JSON.parse(s), ents, permits;
  if (d.entities) { r.packed_groups++; ents = d.entities; permits = d.relationships.property_has_property_improvement.map((x) => x.to); }
  else { r.linked_groups++; permits = d.relationships.property_has_property_improvement.map((l) => rels.get(l['/']).to['/']); ents = Object.fromEntries(permits.map((c) => [c, JSON.parse(linkedPermits.get(c))])); }
  r.permits_in_car += permits.length;
  if (permits.length !== m.published_permit_cids.length + m.new_permits) missing.push({ pin: m.pin, reason: 'permit count' });
  for (const c of permits) for (const k of Object.keys(ents[c])) if (k !== 'contractor_type' && /contractor|licen[sc]e|company|owner|applicant|phone|email/i.test(k)) r.contractor_like_keys++;
  const set = new Set(permits);
  for (const c of m.published_permit_cids) { r.published_permit_cids_expected++; if (set.has(c) && ents[c]) r.published_permit_cids_present_same_property++; else { r.published_permit_cids_missing++; if (missing.length < 20) missing.push({ pin: m.pin, cid: c }); } }
}
r.linkage_pct = Number(((r.property_cids_in_county_group / r.properties_in_car) * 100).toFixed(4));
if (full) r.superset_ok = r.published_permit_cids_expected === 226751 && r.published_permit_cids_missing === 0;
r.problems = missing;
console.log(JSON.stringify(r, null, 1));
