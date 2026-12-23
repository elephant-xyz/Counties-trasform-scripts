#!/usr/bin/env node
// Harris County TX permits v6, local build input (no upload, no Atlas): the published v5 group (Atlas PR 242), every
// property and record unchanged and in the same order, plus the new issuer records of additions.ndjson
// (measure-new-sources.mjs with NO_NOZIP=1 EMIT=...: League City EnerGov, Piney Point Village inspection layer),
// appended after the property's published records. The v5 build inputs no longer exist, so the published properties
// are read back from the published archive itself (dag-json CAR, one packed block per property's Property Improvement
// group, Seed blocks beside it). A property that is new to the group gets its Seed and property from the County
// transform's transformAccount (transforms/harris-tx, as v1-v5 did), checked against the archive on a sample.
// Output: <out>/<acct>.zip, the files and layout the v5 transform wrote for Elephant CLI 2 (flat zip per property).
// Usage: node --max-old-space-size=16384 build-permits-v6.mjs <published.car> <additions.ndjson> <real_acct.txt.gz> <out-dir> <stats.json>
import { openSync, readSync, closeSync, readFileSync, writeFileSync, mkdirSync, createReadStream, fstatSync, existsSync } from 'node:fs';
import { createGunzip, gzipSync, deflateRawSync, crc32 } from 'node:zlib';
import { createInterface } from 'node:readline';
import { isDeepStrictEqual } from 'node:util';
import { transformAccount, sourceRequest } from '../harris-tx/transform.mjs';
const [carPath, addPath, acctPath, out, statsPath] = process.argv.slice(2);
const SEED = 'bafkreibhurphpjdq33ysit57jtzmdldgngepsdbsw4vm7esawth2ezgaxu', PI = 'bafkreicyzywzwhmguojpi2otgrwsyi37le3u4lnavljbxu76cnrudxaxfu'; // data group schema CIDs of the v5 build (its transform.json)
const REQ = sourceRequest('https://download.hcad.org/data/CAMA/2026/Real_acct_owner.zip'); // receipt of the roll used since v1
const link = (f) => ({ '/': `./${f}` });
const log = (...a) => console.error(new Date().toISOString(), ...a);
// flat ZIP exactly as the v5 transform wrote it (deflate, fixed 1980-01-01 timestamp, entries in the order given)
const flatZip = (entries) => {
  const loc = [], cen = []; let off = 0;
  for (const [name, buf] of entries) {
    const n = Buffer.from(name), z = deflateRawSync(buf), h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(8, 8); h.writeUInt16LE(0, 10); h.writeUInt16LE(0x21, 12);
    h.writeUInt32LE(crc32(buf), 14); h.writeUInt32LE(z.length, 18); h.writeUInt32LE(buf.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); h.copy(c, 6, 4, 30); c.writeUInt32LE(off, 42);
    loc.push(h, n, z); cen.push(c, n); off += 30 + n.length + z.length;
  }
  const cd = Buffer.concat(cen), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(entries.length, 8); e.writeUInt16LE(entries.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...loc, cd, e]);
};
const B32 = 'abcdefghijklmnopqrstuvwxyz234567';
const cidStr = (b) => { let bits = 0, v = 0, s = 'b'; for (const x of b) { v = (v << 8) | x; bits += 8; while (bits >= 5) { s += B32[(v >>> (bits - 5)) & 31]; bits -= 5; } } if (bits) s += B32[(v << (5 - bits)) & 31]; return s; };
// CARv1 block reader: yields [cid bytes, data buffer]
function* blocks(file) {
  const fd = openSync(file, 'r'); const size = fstatSync(fd).size; const CH = 64 * 1024 * 1024; let buf = Buffer.alloc(0), pos = 0, o = 0;
  const fill = (need) => { while (buf.length - o < need && pos < size) { const b = Buffer.alloc(Math.min(CH, size - pos)); readSync(fd, b, 0, b.length, pos); pos += b.length; buf = Buffer.concat([buf.subarray(o), b]); o = 0; } return buf.length - o >= need; };
  const varint = () => { let x = 0, s = 0; for (;;) { if (!fill(1)) return -1; const b = buf[o++]; x += (b & 0x7f) * 2 ** s; if (!(b & 0x80)) return x; s += 7; } };
  const hl = varint(); fill(hl); o += hl;
  for (;;) {
    const len = varint(); if (len < 0) break; if (!fill(len)) throw new Error('truncated CAR');
    if (buf[o] !== 1) throw new Error('unexpected CID version');
    let p = o + 1; const rd = () => { let x = 0, s = 0; for (;;) { const b = buf[p++]; x += (b & 0x7f) * 2 ** s; if (!(b & 0x80)) return x; s += 7; } };
    rd(); rd(); const dl = rd(); const cl = p - o + dl;
    yield [buf.subarray(o, o + cl), buf.subarray(o + cl, o + len)]; o += len;
  }
  closeSync(fd);
}
// additions by account
const adds = new Map(); let addRows = 0;
for (const l of readFileSync(addPath, 'utf8').split('\n')) if (l) { const e = JSON.parse(l); (adds.get(e.acct) ?? adds.set(e.acct, []).get(e.acct)).push(e); addRows++; }
for (const v of adds.values()) v.sort((a, b) => (a.sort < b.sort ? -1 : a.sort > b.sort ? 1 : 0));
// optional drops (env DROP: acct<TAB>request_identifier per line): published records left out of this version, for example
// the Katy permits the no-ZIP rule linked to a parcel in another city. A property left with no record leaves the group.
const drops = new Map(); let dropRows = 0;
// Default from v7 on: the reviewed drop list of harris-link-rules-v7.mjs (Katy v6b drops + v7 no-ZIP rule drops), so a
// rebuild from the published v5 archive never brings the rejected links back. DROP=none builds without it.
const DROP_DEFAULT = new URL('../../../data/runs/harris/permits-v7b/all-drops.tsv', import.meta.url).pathname;
const DROP = process.env.DROP === 'none' ? null : (process.env.DROP ?? (existsSync(DROP_DEFAULT) ? DROP_DEFAULT : null));
if (DROP) for (const l of readFileSync(DROP, 'utf8').split('\n')) if (l) { const [a, id] = l.split('\t'); (drops.get(a) ?? drops.set(a, new Set()).get(a)).add(id); dropRows++; }
// pass 1: Seed blocks
const parcelByPid = new Map(), text = new Map(), addrOfParcel = new Map(), relByCid = new Map(), linkedRoots = []; const kinds = {}; const tally = (k) => { kinds[k] = (kinds[k] ?? 0) + 1; }; const others = [];
let n1 = 0;
for (const [cid, data] of blocks(carPath)) {
  n1++; if (data.subarray(0, 12).toString() === '{"entities":') { tally('packed_property_improvement'); continue; }
  const s = data.toString('utf8'); const j = JSON.parse(s);
  if (j.label === 'Seed') { tally('seed_root'); if (!isDeepStrictEqual(Object.keys(j.relationships), ['address_has_parcel'])) throw new Error(`unexpected Seed shape ${s}`); continue; }
  if (j.from?.['/'] && j.to?.['/'] && Object.keys(j).length === 2) { tally('relationship'); addrOfParcel.set(j.to['/'], j.from['/']); relByCid.set(cidStr(cid), [j.from['/'], j.to['/']]); continue; }
  if (j.label === 'Property Improvement') { tally('linked_property_improvement_root'); linkedRoots.push(j); continue; } // a group too large for one packed block is stored linked
  if (Array.isArray(j.properties)) { tally('county_index'); continue; }
  if (j.parcel_identifier && !('property_type' in j) && Object.keys(j).length <= 4) { tally('parcel'); const c = cidStr(cid); parcelByPid.set(j.parcel_identifier, c); text.set(c, s); continue; }
  if ('unnormalized_address' in j || 'city_name' in j || 'country_code' in j || 'county_name' in j) { tally('address'); text.set(cidStr(cid), s); continue; }
  tally('linked_entity'); text.set(cidStr(cid), s);
}
log('pass 1 blocks', n1, JSON.stringify(kinds)); if (others.length) log('other blocks', JSON.stringify(others));
// pass 2: properties
mkdirSync(out, { recursive: true });
const st = { published_blocks: n1, block_kinds: kinds, properties_published: 0, permits_published: 0, properties_with_additions: 0, properties_new: 0, permits_added: 0, permits_added_by_source: {}, properties_written: 0, permits_written: 0, files: 0, max_permits_on_a_property: 0, county_transform_check: { sampled: 0, parcel_equal: 0, address_equal: 0, property_equal: 0, differences: [] } };
const seen = new Set(); const sample = new Map(); // acct -> {parcel,address,property} of the archive, for the County transform check
const writeProperty = (acct, parcel, address, property, recs) => {
  const files = { 'parcel.json': parcel, 'address.json': address, 'relationship_address_parcel.json': { from: link('address.json'), to: link('parcel.json') }, 'property.json': property, [`${SEED}.json`]: { label: 'Seed', relationships: { address_has_parcel: link('relationship_address_parcel.json') } } };
  const rels = [];
  recs.forEach((rec, i) => { const n = i + 1; files[`property_improvement_${n}.json`] = rec; files[`relationship_property_property_improvement_${n}.json`] = { from: link('property.json'), to: link(`property_improvement_${n}.json`) }; rels.push(link(`relationship_property_property_improvement_${n}.json`)); });
  files[`${PI}.json`] = { label: 'Property Improvement', relationships: { property_has_property_improvement: rels } };
  writeFileSync(`${out}/${acct}.zip`, flatZip(Object.entries(files).map(([f, v]) => [f, Buffer.from(JSON.stringify(v) + '\n')])));
  st.properties_written++; st.permits_written += recs.length; st.files += Object.keys(files).length; if (recs.length > st.max_permits_on_a_property) st.max_permits_on_a_property = recs.length;
};
const labels = [];
for (const [, data] of blocks(carPath)) {
  if (data.subarray(0, 12).toString() !== '{"entities":') continue;
  const j = JSON.parse(data.toString('utf8'));
  if (j.label !== 'Property Improvement' || !isDeepStrictEqual(Object.keys(j.relationships), ['property_has_property_improvement'])) throw new Error('unexpected packed block shape');
  const rl = j.relationships.property_has_property_improvement; const pc = rl[0].from;
  if (rl.some((r) => r.from !== pc)) throw new Error('packed block with more than one property');
  const recs0 = rl.map((r) => { const e = j.entities[r.to]; if (!e) throw new Error('missing entity'); return e; });
  if (new Set(rl.map((r) => r.to)).size + 1 !== Object.keys(j.entities).length) throw new Error('entity count mismatch');
  emitProperty(j.entities[pc], recs0);
}
for (const j of linkedRoots) {
  if (!isDeepStrictEqual(Object.keys(j.relationships), ['property_has_property_improvement'])) throw new Error('unexpected linked root shape');
  const rl = j.relationships.property_has_property_improvement.map((l) => { const r = relByCid.get(l['/']); if (!r) throw new Error('missing relationship block'); return r; });
  if (rl.some((r) => r[0] !== rl[0][0])) throw new Error('linked group with more than one property');
  const get = (c) => { const t = text.get(c); if (!t) throw new Error(`missing linked block ${c}`); return JSON.parse(t); };
  st.properties_published_linked = (st.properties_published_linked ?? 0) + 1;
  emitProperty(get(rl[0][0]), rl.map((r) => get(r[1])));
}
function emitProperty(property, recs) {
  const acct = property.parcel_identifier;
  if (seen.has(acct)) throw new Error(`account twice in the archive: ${acct}`); seen.add(acct);
  const pcid = parcelByPid.get(acct); const acid = addrOfParcel.get(pcid); if (!pcid || !acid || !text.has(acid)) throw new Error(`no Seed blocks for ${acct}`);
  const parcel = JSON.parse(text.get(pcid)), address = JSON.parse(text.get(acid));
  st.properties_published++; st.permits_published += recs.length;
  const dr = drops.get(acct);
  if (dr) { const before = recs.length; recs = recs.filter((r) => !dr.has(r.request_identifier)); if (before - recs.length !== dr.size) throw new Error(`drop list and archive disagree for ${acct}`); st.permits_dropped = (st.permits_dropped ?? 0) + dr.size; st.properties_with_drops = (st.properties_with_drops ?? 0) + 1; drops.delete(acct);
    if (!recs.length && !adds.has(acct)) { st.properties_removed = (st.properties_removed ?? 0) + 1; return; } }
  if (st.properties_published % 440 === 1 && sample.size < 2000) sample.set(acct, { parcel, address, property });
  const a = adds.get(acct);
  if (a) { const have = new Set(recs.map((r) => r.request_identifier)); st.properties_with_additions++; for (const e of a) { if (have.has(e.record.request_identifier)) throw new Error(`already on the property: ${acct} ${e.record.request_identifier}`); recs.push(e.record); st.permits_added++; st.permits_added_by_source[e.source_key] = (st.permits_added_by_source[e.source_key] ?? 0) + 1; labels.push([acct, recs.length, e.record.request_identifier, `v6:${e.jurisdiction}`, e.rule].join('\t')); } adds.delete(acct); }
  writeProperty(acct, parcel, address, property, recs);
  if (st.properties_published % 100000 === 0) log('properties', st.properties_published);
}
log('published properties', st.properties_published, 'permits', st.permits_published, 'accounts new to the group', adds.size);
// accounts new to the group, and the County transform check, from real_acct.txt
const rlines = createInterface({ input: createReadStream(acctPath).pipe(createGunzip()).setEncoding('latin1'), crlfDelay: Infinity }); let head = null;
const canon = (o) => JSON.parse(JSON.stringify(o));
for await (const l of rlines) {
  if (!head) { head = l.split('\t').map((s) => s.trim()); continue; } if (!l) continue;
  let r = l.split('\t'); if (r.length === head.length + 1) r = [r[0], r[1], `${r[2]} ${r[3]}`, ...r.slice(4)];
  const acct = r[0].trim(); const a = adds.get(acct), smp = sample.get(acct); if (!a && !smp) continue;
  if (r.length !== head.length) throw new Error(`real_acct.txt: ${r.length} fields for ${acct}`);
  const row = Object.fromEntries(head.map((h, i) => [h, r[i]]));
  const c = transformAccount(row, [], { acct: REQ, parcels: REQ }, { seed: SEED, county: 'county-group-not-written' }).files;
  for (const f of ['parcel.json', 'address.json', 'relationship_address_parcel.json', 'property.json', `${SEED}.json`]) if (!c[f]) throw new Error(`county transform wrote no ${f} for account ${acct}`);
  if (smp) { const k = st.county_transform_check; k.sampled++; for (const [f, key] of [['parcel.json', 'parcel'], ['address.json', 'address'], ['property.json', 'property']]) { if (isDeepStrictEqual(canon(c[f]), smp[key])) k[`${key}_equal`]++; else if (k.differences.length < 5) k.differences.push({ acct, file: f, transform: c[f], archive: smp[key] }); } }
  if (a) {
    if (!isDeepStrictEqual(canon(c['relationship_address_parcel.json']), { from: link('address.json'), to: link('parcel.json') })) throw new Error('unexpected Seed relationship from the County transform');
    const recs = a.map((e) => e.record); st.properties_new++; st.permits_added += recs.length;
    a.forEach((e, i) => { st.permits_added_by_source[e.source_key] = (st.permits_added_by_source[e.source_key] ?? 0) + 1; labels.push([acct, i + 1, e.record.request_identifier, `v6:${e.jurisdiction}`, e.rule].join('\t')); });
    writeProperty(acct, canon(c['parcel.json']), canon(c['address.json']), canon(c['property.json']), recs); adds.delete(acct);
  }
}
if (drops.size || (st.permits_dropped ?? 0) !== dropRows) throw new Error(`drops not applied: ${drops.size} accounts left, ${st.permits_dropped ?? 0} of ${dropRows}`);
if (adds.size) throw new Error(`accounts of additions not in real_acct.txt: ${[...adds.keys()].slice(0, 5)}`);
if (st.permits_added !== addRows) throw new Error(`added ${st.permits_added} of ${addRows}`);
writeFileSync(statsPath.replace(/\.json$/, '') + '-labels-v6.tsv.gz', gzipSync(labels.join('\n') + '\n'));
writeFileSync(statsPath, JSON.stringify(st, null, 1));
console.log(JSON.stringify({ ...st, county_transform_check: { ...st.county_transform_check, differences: st.county_transform_check.differences.length } }));
