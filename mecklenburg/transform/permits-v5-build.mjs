#!/usr/bin/env node
// Permits group v5: add the permits listed by the issuer's legacy portal (WebPermit) to the published group.
//   base      work/pi-v5/published.car      published packed property_improvement archive (every block carried over)
//   new       capture/webpermit-listing/joined.ndjson.gz   portal listing rows with the parcel from the county master
//             address table (transform/webpermit_join.py); only rows joined to exactly one parcel of the county group
//   county    work/county-v4/mecklenburg-county.car        published county archive: seed and property blocks of parcels
//             that are new to the permits group, so their property ID is the registered one
// A permit is added when its number is not in the published group. No status (the listing has none), no contractor.
// Only changed or new properties are written (stored ZIP each); the merge copies the rest.
// Usage: node permits-v5-build.mjs <out-dir> [--roundtrip N] [--limit-parcels N]
import { writeFileSync, mkdirSync, rmSync, readFileSync, readdirSync, existsSync } from 'node:fs'; import { crc32, gunzipSync } from 'node:zlib'; import { openCars } from './carlib.mjs';
const W = `${process.env.MECKLENBURG_WORK_DIR ?? (() => { throw new Error('set MECKLENBURG_WORK_DIR'); })()}/`; const [out, ...rest] = process.argv.slice(2); const num = (k, d) => (rest.includes(k) ? Number(rest[rest.indexOf(k) + 1]) : d);
const RT = num('--roundtrip', 0), LIMIT = num('--limit-parcels', Infinity);
const PIROOT = 'baguqeeraajzyiype7g3jysxc7jesbsdg275x6vxyq4afc4os4g77neh4glta', CROOT = 'baguqeeraj2l4joz7sxbbh65b46r6iylrpjo2urv4g7fdpyjn5reyxyyywnga';
const SEED = 'bafkreibhurphpjdq33ysit57jtzmdldgngepsdbsw4vm7esawth2ezgaxu', PI = 'bafkreicyzywzwhmguojpi2otgrwsyi37le3u4lnavljbxu76cnrudxaxfu', COUNTY = 'bafkreia6tjziby3upxmidymud5iusd32urrztslgrudkwysc7ydmxoekuq';
const tally = (o, k, n = 1) => { o[k] = (o[k] ?? 0) + n; }; const link = (f) => ({ '/': `./${f}` });
function storedZip(files) { const parts = [], central = []; let off = 0;
  for (const [name, text] of Object.entries(files)) { const data = Buffer.from(text.endsWith('\n') ? text : `${text}\n`); const n = Buffer.from(name); const crc = crc32(data);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt32LE(0x00210000, 10); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(n.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt32LE(0x00210000, 12); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(n.length, 28); ch.writeUInt32LE(off, 42);
    parts.push(lh, n, data); central.push(ch, n); off += 30 + n.length + data.length; }
  const cd = Buffer.concat(central); const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(central.length / 2, 8); end.writeUInt16LE(central.length / 2, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16); return Buffer.concat([...parts, cd, end]); }
const MONTH = { Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12' };
const isoDate = (s) => { const m = String(s ?? '').match(/^([A-Z][a-z]{2}) (\d{1,2}), (\d{4})$/); return m && MONTH[m[1]] ? `${m[3]}-${MONTH[m[1]]}-${m[2].padStart(2, '0')}` : null; };
const TYPE = { E: 'Electrical', M: 'MechanicalHVAC', P: 'Plumbing', B: 'GeneralBuilding' };
// blocks whose listing failed with a database error were read in ten-number blocks, and exact numbers inside a failing ten-block
const SPLIT = new Set(readdirSync(`${W}capture/webpermit-listing`).filter((f) => f.startsWith('unexpected-')).map((f) => f.slice(11, 17)));
const FAILED7 = new Set(existsSync(`${W}capture/webpermit-listing/failed-prefixes.ndjson`) ? readFileSync(`${W}capture/webpermit-listing/failed-prefixes.ndjson`, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).permit_number.slice(0, 7)) : []);
const queryOf = (r) => (SPLIT.has(r.prefix) ? (FAILED7.has(r.permit.slice(0, 7)) ? r.permit : r.permit.slice(0, 7)) : r.prefix);
export function record(r0) { const r = { ...r0, prefix: queryOf(r0) }; const issued = isoDate(r.issue);
  return { source_http_request: { method: 'POST', url: 'https://webpermit.mecklenburgcountync.gov/Default.aspx', multiValueQueryString: { PossePresentation: ['SearchByPermit'] }, headers: { 'content-type': 'application/x-www-form-urlencoded' },
      // the search form's own fields for this request; the page's per-session state token (also posted) is not reproducible and is left out
      body: `functiondef=5&paneid=467187&datachanges=${encodeURIComponent(`('C','S0',447726,'${r.prefix}')`)}` },
    request_identifier: r.permit, permit_number: r.permit, improvement_type: TYPE[r.permit[0]] ?? null, improvement_status: null, completion_date: null, contractor_type: null, permit_required: true, ...(issued ? { permit_issue_date: issued } : {}) }; }
const nameOf = new Map(), cidOfName = new Map(); for (const l of readFileSync(`${W}work/county-v3/order.tsv`, 'utf8').split('\n')) if (l) { const [p, c] = l.split(/\s+/); nameOf.set(c, p); cidOfName.set(p, c); }
const pic = openCars([`${W}work/pi-v5/published.car`], 3_000_000); const JP = (c) => JSON.parse(pic.get(c));
const cc = openCars([`${W}work/county-v4/mecklenburg-county.car`], 4_000_000); const JC = (c) => JSON.parse(cc.get(c));
const st = { published_properties: 0, published_permit_links: 0, listing_rows: 0, already_published: 0, not_joined: 0, parcel_not_in_county_group: 0, no_lexicon_type: 0, added: 0, added_by_type: {}, added_without_issue_date: 0, properties_changed: 0, properties_new: 0, files: 0 };
// published group: index and permit numbers
const piEntry = new Map(); const published = new Set(); const piRoot = JP(PIROOT);
for (const s of piRoot.shards) for (const e of JP(s['/']).properties) { st.published_properties++; const b = JP(e.data_groups[PI]['/']); piEntry.set(e.property_cid['/'], e); for (const ent of Object.values(b.entities)) if (ent.permit_number) published.add(ent.permit_number); st.published_permit_links += [].concat(b.relationships.property_has_property_improvement ?? []).length; }
const countyEntry = new Map(); for (const s of JC(CROOT).shards) for (const e of JC(s['/']).properties) countyEntry.set(e.property_cid['/'], e);
// new permits per property
const add = new Map(); const seen = new Set();
// optional (PI_EXTRA=<file.ndjson.gz>): legacy county-layer permits whose printed parcel is retired, re-joined through the county
// master address table (address id or exact address text, one parcel); each line {parcel, layer, method, record} with the layer's own record
if (process.env.PI_EXTRA) { st.extra_rows = 0; st.extra_added_by_method = {};
  for (const l of gunzipSync(readFileSync(process.env.PI_EXTRA)).toString().split('\n')) { if (!l) continue; const x = JSON.parse(l); st.extra_rows++; const n = x.record.permit_number;
    if (seen.has(n)) continue; seen.add(n); if (published.has(n)) { st.already_published++; continue; }
    const pcid = cidOfName.get(x.parcel); if (!pcid || !countyEntry.has(pcid)) { st.parcel_not_in_county_group++; continue; }
    tally(st.extra_added_by_method, `${x.layer}:${x.method}`); (add.get(pcid) ?? add.set(pcid, []).get(pcid)).push({ permit: n, issue: null, prebuilt: x.record }); } }
for (const l of gunzipSync(readFileSync(`${W}capture/webpermit-listing/joined.ndjson.gz`)).toString().split('\n')) { if (!l) continue; const r = JSON.parse(l); st.listing_rows++;
  if (seen.has(r.permit)) continue; seen.add(r.permit);
  if (published.has(r.permit)) { st.already_published++; continue; }
  if (!TYPE[r.permit[0]]) { st.no_lexicon_type++; continue; }
  if (!r.parcel) { st.not_joined++; continue; }
  const pcid = cidOfName.get(r.parcel); if (!pcid || !countyEntry.has(pcid)) { st.parcel_not_in_county_group++; continue; }
  (add.get(pcid) ?? add.set(pcid, []).get(pcid)).push(r); }
const seedFiles = (car, pcid, files) => { const J = (c) => JSON.parse(car.get(c)); const rel = J(J(pcid).relationships.address_has_parcel['/']);
  for (const c of [rel.from['/'], rel.to['/']]) files[`${c}.json`] = car.get(c).toString();
  files['relationship_address_parcel.json'] = JSON.stringify({ from: link(`${rel.from['/']}.json`), to: link(`${rel.to['/']}.json`) }); files[`${SEED}.json`] = JSON.stringify({ label: 'Seed', relationships: { address_has_parcel: link('relationship_address_parcel.json') } }); };
function filesOf(pcid, block, car) { const files = {}; seedFiles(car, pcid, files);
  for (const [cid, ent] of Object.entries(block.entities)) files[`${cid}.json`] ??= JSON.stringify(ent);
  const R = {}; let n = 0; for (const [k, v] of Object.entries(block.relationships)) { const mk = (r) => { const f = `relationship_${k}_${++n}.json`; files[f] = JSON.stringify({ from: link(`${r.from.startsWith('./') ? r.from.slice(2) : r.from}.json`), to: link(`${r.to.startsWith('./') ? r.to.slice(2) : r.to}.json`) }); return link(f); }; R[k] = Array.isArray(v) ? v.map(mk) : mk(v); }
  files[`${PI}.json`] = JSON.stringify({ label: block.label, relationships: R }); return files; }
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true }); if (RT) { rmSync(`${out}-roundtrip`, { recursive: true, force: true }); mkdirSync(`${out}-roundtrip`, { recursive: true }); }
const changed = [], rt = []; let k = 0;
if (RT) { const all = [...piEntry.values()].filter((e) => !add.has(e.property_cid['/'])); for (let i = 0; i < RT && i < all.length; i++) { const e = all[Math.floor((i * all.length) / RT)]; const pcid = e.property_cid['/']; writeFileSync(`${out}-roundtrip/${nameOf.get(pcid)}.zip`, storedZip(filesOf(pcid, JP(e.data_groups[PI]['/']), pic))); rt.push(`${nameOf.get(pcid)}\t${pcid}\t${e.data_groups[PI]['/']}`); } }
for (const [pcid, rows] of add) { if (++k > LIMIT) break; rows.sort((a, b) => (a.permit < b.permit ? -1 : 1)); const e = piEntry.get(pcid); let block, car;
  if (e) { block = JP(e.data_groups[PI]['/']); car = pic; st.properties_changed++; }
  else { const ce = countyEntry.get(pcid); const cb = JC(ce.data_groups[COUNTY]['/']); const prop = cb.relationships.property_has_address.from; block = { entities: { [prop]: cb.entities[prop] }, label: 'Property Improvement', relationships: { property_has_property_improvement: [] } }; car = cc; st.properties_new++; }
  const rels = [].concat(block.relationships.property_has_property_improvement ?? []); const propCid = rels[0]?.from ?? Object.keys(block.entities)[0];
  rows.forEach((r, i) => { const f = `property_improvement_add_${i + 1}`; block.entities[`./${f}`] = r.prebuilt ?? record(r); rels.push({ from: propCid, to: `./${f}` }); st.added++; tally(st.added_by_type, r.prebuilt ? (r.prebuilt.improvement_type ?? 'null') : TYPE[r.permit[0]]); if (r.prebuilt ? !r.prebuilt.permit_issue_date : !isoDate(r.issue)) st.added_without_issue_date++; });
  block.relationships.property_has_property_improvement = rels;
  // entities keyed './name' are new files; the rest are published entities named by their CID
  const files = filesOf(pcid, { ...block, entities: Object.fromEntries(Object.entries(block.entities).filter(([c]) => !c.startsWith('./'))) }, car);
  for (const [c, ent] of Object.entries(block.entities)) if (c.startsWith('./')) files[`${c.slice(2)}.json`] = JSON.stringify(ent);
  writeFileSync(`${out}/${nameOf.get(pcid)}.zip`, storedZip(files)); st.files += Object.keys(files).length; changed.push(`${nameOf.get(pcid)} ${pcid} ${e ? 'changed' : 'new'}`); }
writeFileSync(`${out}/../changed.txt`, changed.join('\n') + '\n'); if (RT) writeFileSync(`${out}/../roundtrip-expected.tsv`, rt.join('\n') + '\n');
console.log(JSON.stringify({ ...st, published_permit_numbers: published.size, properties_written: changed.length, roundtrip_written: rt.length }, null, 1));
