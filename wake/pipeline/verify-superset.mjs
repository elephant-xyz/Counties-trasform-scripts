// Superset proof between two property_improvement CARs (old = v3, new = v4):
//  - every (property, permit record CID) of the old CAR is in the new CAR under the same property
//  - every property of the old CAR is in the new CAR; properties without added permits keep the identical group CID
//  - every permit CID added in the new CAR carries the expected source (URL substring) and their count is reported
// Usage: node verify-superset.mjs <old.car> <new.car> [--added-url smartgovcommunity] [--expect-added 30192]
import { readCar } from './carlib.mjs';
const [oldCar, newCar, ...rest] = process.argv.slice(2);
const opt = (k) => (rest.includes(k) ? rest[rest.indexOf(k) + 1] : null);
const addedUrl = opt('--added-url'), expectAdded = opt('--expect-added') ? Number(opt('--expect-added')) : null;
const PI_KEYS = ['bafkreicyzywzwhmguojpi2otgrwsyi37le3u4lnavljbxu76cnrudxaxfu', 'bafkreiajy3hvb7xmyxmgfh64ts4drkwqq6dix2qgc5325tkzl652vhvrlq', 'bafkreicyzlp65yrmpe674iijzzpsyzfbo3rluo5ejxhv7yl36x4socq3uy']; // v10 lexicon, latest lexicon (Atlas #223)
const piOf = (dg) => dg[PI_KEYS.find((k) => dg[k])]['/'];
function load(path, keepUrls) {
  const groups = new Map(), idx = new Map(), linked = new Map(), rels = new Map(), recs = new Map(); let root = null;
  for (const b of readCar(path)) {
    const s = b.data.toString('utf8');
    if (s.startsWith('{"label":"CountyIndex"')) { root = b.cid; idx.set(b.cid, JSON.parse(s)); }
    else if (s.startsWith('{"properties":[')) idx.set(b.cid, JSON.parse(s));
    else if (s.startsWith('{"entities"')) {
      const d = JSON.parse(s); const permits = d.relationships.property_has_property_improvement.map((x) => x.to);
      groups.set(b.cid, { permits, urls: keepUrls ? Object.fromEntries(permits.map((c) => [c, d.entities[c].source_http_request?.url ?? ''])) : null });
    } else if (s.startsWith('{"label":"Property Improvement"')) linked.set(b.cid, JSON.parse(s));
    else if (s.startsWith('{"from"')) rels.set(b.cid, JSON.parse(s));
    else if (keepUrls && s.includes('"request_identifier"') && s.includes('"permit_required"')) recs.set(b.cid, JSON.parse(s).source_http_request?.url ?? '');
  }
  // linked layout (a few large properties): root -> relationship blocks {from, to} -> permit record blocks
  for (const [cid, d] of linked) {
    const permits = d.relationships.property_has_property_improvement.map((l) => rels.get(l['/']).to['/']);
    groups.set(cid, { permits, urls: keepUrls ? Object.fromEntries(permits.map((c) => [c, recs.get(c) ?? ''])) : null });
  }
  const props = new Map();
  for (const sh of idx.get(root).shards) for (const p of idx.get(sh['/']).properties) props.set(p.property_cid['/'], piOf(p.data_groups));
  return { root, props, groups };
}
const A = load(oldCar, false), B = load(newCar, true);
const r = { old_root: A.root, new_root: B.root, old_properties: A.props.size, new_properties: B.props.size, old_permits: 0, new_permits: 0,
  old_pairs_present_in_new: 0, old_pairs_missing: 0, old_properties_missing: 0, unchanged_group_cid: 0, changed_group_cid: 0,
  changed_group_without_added_permit: 0, added_permits: 0, added_permits_not_from_expected_source: 0, new_properties_added: 0, problems: [] };
for (const [pc, g] of A.props) {
  const oldP = A.groups.get(g).permits; r.old_permits += oldP.length;
  const ng = B.props.get(pc); if (!ng) { r.old_properties_missing++; if (r.problems.length < 20) r.problems.push({ property: pc, issue: 'property missing' }); continue; }
  if (ng === g) { r.unchanged_group_cid++; r.old_pairs_present_in_new += oldP.length; continue; }
  r.changed_group_cid++;
  const set = new Set(B.groups.get(ng).permits);
  for (const c of oldP) set.has(c) ? r.old_pairs_present_in_new++ : (r.old_pairs_missing++, r.problems.length < 20 && r.problems.push({ property: pc, missing_permit: c }));
  if (B.groups.get(ng).permits.length <= oldP.length) { r.changed_group_without_added_permit++; if (r.problems.length < 20) r.problems.push({ property: pc, issue: 'group changed without an added permit' }); }
}
for (const [pc, g] of B.props) {
  const nb = B.groups.get(g); r.new_permits += nb.permits.length;
  const og = A.props.get(pc); if (!og) r.new_properties_added++;
  const old = new Set(og ? A.groups.get(og).permits : []);
  for (const c of nb.permits) if (!old.has(c)) { r.added_permits++; if (addedUrl && !new RegExp(addedUrl).test(nb.urls[c])) { r.added_permits_not_from_expected_source++; if (r.problems.length < 20) r.problems.push({ property: pc, added_permit: c, url: nb.urls[c] }); } }
}
r.superset_ok = r.old_pairs_missing === 0 && r.old_properties_missing === 0 && r.changed_group_without_added_permit === 0 && r.added_permits_not_from_expected_source === 0
  && r.new_permits === r.old_permits + r.added_permits && (expectAdded === null || r.added_permits === expectAdded);
console.log(JSON.stringify(r, null, 1));
process.exitCode = r.superset_ok ? 0 : 1;
