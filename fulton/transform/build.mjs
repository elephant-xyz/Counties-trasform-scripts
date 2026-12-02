// Build the v5 property_improvement input directory:
//  - v4 properties with no new permit: Seed (linked files) + v4 packed PI root, byte for byte
//  - v4 properties with new permits: Seed + PI unpacked to linked files plus the new records
//  - new properties: Seed and property entity rebuilt from the county group tables,
//    each checked against the CID the county group publishes.
// usage: node build.mjs <W> <outDir> [--unpack-all-sample N]
import fs from 'node:fs';
import path from 'node:path';
import { jsonCid, canon } from './cidlib.mjs';
const [W, OUT] = process.argv.slice(2);
const SAMPLE_UNPACK = Number(process.env.SAMPLE_UNPACK || 0);
const SEED_SCHEMA = 'bafkreidrj3bayv35p4fyn6ccazncqdngomt76dvvq3m3r37j7qz3qmtqpq';
const PI_SCHEMA = 'bafkreicyzlp65yrmpe674iijzzpsyzfbo3rluo5ejxhv7yl36x4socq3uy';
const SRC = { method: 'GET', url: 'https://www.arcgis.com/sharing/rest/content/items/655f985f43cc40b4bf2ab7bc73d2169b/data' };

const linked = JSON.parse(fs.readFileSync(`${W}/work/linked.json`));
const county = JSON.parse(fs.readFileSync(`${W}/work/county_new.json`)); // property_cid -> {address, parcel, property, property_entity_cid}

const STATUS = {
  'ACA Pending': 'Planned', 'Accepted': 'Planned', 'Additional Materials Required': 'Planned', 'Additional Review Reqd': 'Planned',
  'Additional Review Required': 'Planned', 'Additional Reviews Required': 'Planned', 'Approved': 'Planned', 'Approved-Building Only': 'Planned',
  'Denied Plan Revisions Required': 'Planned', 'In Progress': 'Planned', 'Invoiced': 'Planned', 'Open': 'Planned', 'Posted': 'Planned',
  'Ready to Issue': 'Planned', 'Revised Plans Routed': 'Planned', 'Routed for Review': 'Planned', 'Routed for Review-Expedited': 'Planned',
  'Temp CO Issued': 'Planned',
  'Issued': 'Permitted',
  'Closed': 'Completed', 'CO Issued': 'Completed', 'Complete': 'Completed', 'Completed': 'Completed', 'No CO Required': 'Completed',
};
function typeAction(rt) {
  const cat = rt.startsWith('Commercial') ? 'CommercialConstruction' : 'ResidentialConstruction';
  if (/Land Development|Subdivision/.test(rt)) return ['SiteDevelopment', null];
  if (/ New$/.test(rt)) return [cat, 'New'];
  if (/Alteration$|Conversion$/.test(rt)) return [cat, 'Alteration'];
  if (/Addition$/.test(rt)) return ['BuildingAddition', 'Addition'];
  if (/Demolition$/.test(rt)) return ['Demolition', 'Remove'];
  if (/Misc/.test(rt)) return [cat, 'Other'];
  throw new Error('unmapped record type ' + rt);
}
function permitEntity(r, parcelId) {
  const status = STATUS[r.status];
  if (!status) throw new Error('unmapped status ' + r.status);
  const [t, a] = typeAction(r.rtype);
  const e = {
    application_received_date: r.opened, completion_date: null, contractor_type: null,
    improvement_status: status, improvement_type: t, permit_number: r.rid,
    request_identifier: parcelId, source_http_request: SRC,
  };
  if (a) e.improvement_action = a;
  if (status === 'Completed' && r.status_date) e.permit_close_date = r.status_date;
  return e;
}

const byProp = new Map();
for (const r of linked) { if (!byProp.has(r.property_cid)) byProp.set(r.property_cid, []); byProp.get(r.property_cid).push(r); }
const relinked = JSON.parse(fs.readFileSync(`${W}/work/relinked.json`));
for (const r of relinked) { if (!byProp.has(r.property_cid)) byProp.set(r.property_cid, []); byProp.get(r.property_cid).push({ prebuilt: r.entity }); }

fs.mkdirSync(OUT, { recursive: true });
const w = (d, f, o) => fs.writeFileSync(path.join(d, f), JSON.stringify(o));
const L = f => ({ '/': './' + f });
function writeSeed(d, seed) {
  const s = seed.address_has_parcel;
  w(d, 'address.json', s.from); w(d, 'parcel.json', s.to);
  w(d, 'address_has_parcel.json', { from: L('address.json'), to: L('parcel.json') });
  w(d, SEED_SCHEMA + '.json', { label: 'Seed', relationships: { address_has_parcel: L('address_has_parcel.json') } });
}
function writeLinkedPI(d, propertyEntity, entities, extraRels) {
  // entities: map cid -> obj (permits); propertyEntity: obj
  const pcid = jsonCid(propertyEntity);
  w(d, 'property.json', propertyEntity);
  const rels = [];
  let i = 0;
  for (const [cid, e] of entities) {
    const f = `pi_${i}.json`; w(d, f, e);
    const rf = `property_has_property_improvement_${i}.json`;
    w(d, rf, { from: L('property.json'), to: L(f) }); rels.push(L(rf)); i++;
  }
  w(d, PI_SCHEMA + '.json', { label: 'Property Improvement', relationships: { property_has_property_improvement: rels } });
  return pcid;
}

const stats = { v4_passthrough: 0, v4_extended: 0, v4_unpacked_sample: 0, new_props: 0, new_records: 0, dup_entity_in_prop: 0 };
const expect = []; // [dirName, expected property cid, expected PI root or null]
let idx = 0;
const seen = new Set();
const lines = fs.readFileSync(`${W}/work/v4.jsonl`, 'utf8').split('\n').filter(Boolean);
for (const line of lines) {
  const r = JSON.parse(line); const pc = r.property_cid; seen.add(pc);
  const d = path.join(OUT, String(idx++).padStart(6, '0')); fs.mkdirSync(d);
  writeSeed(d, r.seed);
  const adds = byProp.get(pc);
  const unpackSample = !adds && stats.v4_unpacked_sample < SAMPLE_UNPACK;
  if (!adds && !unpackSample) {
    w(d, PI_SCHEMA + '.json', r.pi); stats.v4_passthrough++;
    expect.push([path.basename(d), pc, r.pi_root]);
    continue;
  }
  // unpack
  const rels = r.pi.relationships.property_has_property_improvement;
  const fromCids = new Set(rels.map(x => x.from));
  if (fromCids.size !== 1) throw new Error('multiple from ' + pc);
  const propEnt = r.pi.entities[[...fromCids][0]];
  const ents = new Map(rels.map(x => [x.to, r.pi.entities[x.to]]));
  const pid = propEnt.parcel_identifier;
  for (const a of adds || []) {
    const e = a.prebuilt || permitEntity(a, pid); const c = jsonCid(e);
    if (ents.has(c)) { stats.dup_entity_in_prop++; continue; }
    ents.set(c, e); stats.new_records++;
  }
  writeLinkedPI(d, propEnt, ents);
  if (adds) stats.v4_extended++; else { stats.v4_unpacked_sample++; expect.push([path.basename(d), pc, r.pi_root]); continue; }
  expect.push([path.basename(d), pc, null]);
}
for (const [pc, adds] of byProp) {
  if (seen.has(pc)) continue;
  const c = county[pc]; if (!c) throw new Error('no county rows for ' + pc);
  const d = path.join(OUT, String(idx++).padStart(6, '0')); fs.mkdirSync(d);
  writeSeed(d, { address_has_parcel: { from: c.address, to: c.parcel } });
  const ents = new Map();
  for (const a of adds) {
    const e = a.prebuilt || permitEntity(a, c.parcel.parcel_identifier); const k = jsonCid(e);
    if (ents.has(k)) { stats.dup_entity_in_prop++; continue; }
    ents.set(k, e); stats.new_records++;
  }
  writeLinkedPI(d, c.property, ents);
  stats.new_props++;
  expect.push([path.basename(d), pc, null]);
}
fs.writeFileSync(`${W}/work/expect.json`, JSON.stringify(expect));
console.log(JSON.stringify(stats), 'dirs', idx);
