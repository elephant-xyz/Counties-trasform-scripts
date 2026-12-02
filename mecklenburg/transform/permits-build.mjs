#!/usr/bin/env node
// Mecklenburg County, NC: extend the published property_improvement group.
//   base     base/pi.car (published archive, every existing record carried over byte for byte)
//   new      capture/AccelaAllPermits, capture/BuildingPermits_Accela, capture/BuildingPermits
//            (county GIS layers; the Accela Citizen Access portal itself is not used)
// A permit is added when its permit number is not in the published group and its parcel number is
// a parcel of the published county group. Parcel, address, property and Seed of a parcel that is
// new to this group are the published county-group blocks (fetched by fetch-base.mjs), so the
// property ID is the published one. No contractor, person, licence or owner data is written.
// Usage: node permits-build.mjs <capture-root> <out-dir> [--pins a,b,c | --sample N]
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, readdirSync } from 'node:fs';
import { gunzipSync, gzipSync, crc32 } from 'node:zlib';
import { openCars, openPacks, subtree } from './carlib.mjs';
const { sourceRequest } = await import(`${process.env.COUNTY_REPAIR_JOB_DIR}/transforms/mecklenburg-nc/transform.mjs`);
const { usdc, dateNY, permitRecord: legacyRecord } = await import(`${process.env.COUNTY_REPAIR_JOB_DIR}/transforms/mecklenburg-nc-permits/transform.mjs`);

const W = `${process.env.MECKLENBURG_WORK_DIR ?? (() => { throw new Error('set MECKLENBURG_WORK_DIR'); })()}/`;
const [capRoot, out, ...rest] = process.argv.slice(2);
const opt = (k) => (rest.includes(k) ? rest[rest.indexOf(k) + 1] : null);
const SEED = 'bafkreibhurphpjdq33ysit57jtzmdldgngepsdbsw4vm7esawth2ezgaxu', PI = 'bafkreicyzywzwhmguojpi2otgrwsyi37le3u4lnavljbxu76cnrudxaxfu';
const str = (v) => (v == null ? null : String(v).replace(/\s+/g, ' ').trim() || null);
const tally = (o, k) => { o[k] = (o[k] ?? 0) + 1; };

// ---------- Accela layer mapping ----------
const TYPE_BY_WORK = { Electrical: 'Electrical', Mechanical: 'MechanicalHVAC', Plumbing: 'Plumbing', Roofing: 'Roofing', PoolSpa: 'PoolSpaInstallation', SolarPV: 'Solar', Demolition: 'Demolition', 'Site Works': 'SiteDevelopment' };
const ACTION_BY_WORK = { New: 'New', Addition: 'Addition', Alteration: 'Alteration', Upfit: 'Alteration', Demolition: 'Remove', 'Equipment Changeout': 'Replacement' };
const STATUS = {
  'Closed - Complete': 'Completed', Complete: 'Completed', 'All Finaled': 'Completed', 'Building Finaled': 'Completed', 'Closed - COC Issued': 'Completed', 'COC Issued': 'Completed', 'Project Ended - Success': 'Completed',
  'Permits Issued': 'Permitted', 'Permit Issued': 'Permitted', Issued: 'Permitted', 'TCO Issued': 'Permitted',
  'Inspection Phase': 'InProgress', 'Inspection Phase- Fees Pending': 'InProgress', 'In Progress': 'InProgress', 'Pending CO - COC Issued': 'InProgress', 'Pending CO - COC': 'InProgress',
  'All Finaled - Pending OCC Cond': 'InProgress', 'Temp Utility Inspection Failed': 'InProgress', 'Pending Remaining Units': 'InProgress',
  Cancelled: 'Cancelled', 'Closed - Withdrawn': 'Cancelled', Withdrawn: 'Cancelled', Rejected: 'Cancelled', 'Closed - Denied': 'Cancelled', 'Accepted - Permit Cancelled': 'Cancelled',
  Pending: 'Planned', 'Plan Review': 'Planned', 'In Review - Waiting on Agency': 'Planned', 'Additional Info Required': 'Planned', Received: 'Planned', Submitted: 'Planned', 'In Review': 'Planned',
  'Plans Received': 'Planned', Accepted: 'Planned', 'Accepted - Plan Review Req': 'Planned', 'Interactive Review Received': 'Planned', 'Pending - Condition': 'Planned', 'Revisions Required': 'Planned',
  'Pending Permit Issuance': 'Planned', 'Ready to Issue': 'Planned', 'Ready to Issue - Fees Pending': 'Planned', 'Permits Ready': 'Planned',
  'Bond Amount Exceeded': 'OnHold', 'Missing Primary Bond Account': 'OnHold',
  // no lexicon status, left null: Acknowledged, Permit Expired, Expired, Replaced, Resigned, Accepted - Permit Resigned, Closed
};
// Accela record families that are not permits on a property: contractor resignations, engineered
// judgements, fire inspections / hydrant tests. Counted, not written.
export const NON_PERMIT = /^(BLDG-RESIGN|[CR]-EJ|FIRE-(SAFE|INSP|HZMT|HYDRANT))-/;
export function classifyAccela(a) {
  const work = str(a.type_of_work); const code = usdc(a.usdc_code_and_description);
  const prefix = str(a.permit_number)?.match(/^(RES|COM)-/)?.[1];
  const util = /^(UTIL-CON|APP-UTIL)-/.test(str(a.permit_number) ?? '') ? 'UtilitiesConnection' : null;
  const type = util ?? TYPE_BY_WORK[work] ?? code?.[0] ?? (prefix === 'RES' ? 'ResidentialConstruction' : prefix === 'COM' ? 'CommercialConstruction' : null);
  const action = ACTION_BY_WORK[work] ?? code?.[1] ?? null;
  return { type, action, status: STATUS[str(a.permit_status)] ?? null };
}
export function accelaRecord(r) {
  const a = r.attributes; const num = str(a.permit_number); const { type, action, status } = classifyAccela(a);
  const issued = dateNY(a.issue_date), completed = dateNY(a.completion_date);
  return { source_http_request: sourceRequest(r.request_url, 'GET'), request_identifier: num, permit_number: num, improvement_type: type, improvement_status: status,
    ...(action ? { improvement_action: action } : {}), completion_date: completed, contractor_type: null, permit_required: true, ...(issued ? { permit_issue_date: issued } : {}) };
}

function* rows(layer) {
  const dir = `${capRoot}/${layer}`;
  for (const l of readFileSync(`${dir}/manifest.ndjson`, 'utf8').split('\n')) {
    if (!l) continue; const m = JSON.parse(l);
    for (const f of JSON.parse(gunzipSync(readFileSync(`${dir}/pages/${m.page}.json.gz`))).features) yield { request_url: m.url, attributes: f.attributes };
  }
}

// ---------- inputs ----------
const st = { layers: {}, added_by_source: {}, unjoined_by_reason: {}, type: {}, action: {}, status: {}, unmapped_status: {}, unmapped_type: {}, no_issue_date: 0 };
const parcels = new Map(readFileSync(`${W}base/parcels.tsv`, 'utf8').split('\n').filter(Boolean).map((l) => { const [p, croot, pcid] = l.split(' '); return [p, { croot, pcid }]; }));
const base = new Map(); const published = new Set();
for (const l of gunzipSync(readFileSync(`${W}base/pi-index.ndjson.gz`)).toString().split('\n')) if (l) { const r = JSON.parse(l); base.set(r.parcel, r); for (const n of r.permits) published.add(n); }

const add = new Map(); const seen = new Set(); const unjoined = [];
const take = (layer, numOf, parcelOf, recordOf, nonPermit = null) => {
  const s = (st.layers[layer] = { rows: 0, no_permit_number: 0, excluded_nonpermit: 0, already_published: 0, duplicate_row: 0, in_other_layer: 0, distinct_permits: 0, permits_on_several_parcels: 0, joined: 0, unjoined: 0 });
  const mine = new Map();
  for (const r of rows(layer)) {
    s.rows++; const num = numOf(r.attributes);
    if (!num) { s.no_permit_number++; continue; }
    if (nonPermit?.test(num)) { s.excluded_nonpermit++; continue; }
    if (published.has(num)) { s.already_published++; continue; }
    if (seen.has(num)) { s.in_other_layer++; continue; }
    const parcel = parcelOf(r.attributes); const on = mine.get(num) ?? mine.set(num, new Set()).get(num);
    if (on.has(parcel ?? '')) { s.duplicate_row++; continue; }
    on.add(parcel ?? '');
    if (!parcel || !parcels.has(parcel)) {
      const reason = !parcel ? 'blank_parcel_number' : !/^[0-9A-Z]{8}$/.test(parcel) ? 'malformed_parcel_number' : 'parcel_not_in_published_county_group';
      s.unjoined++; tally(st.unjoined_by_reason, reason); unjoined.push({ layer, permit_number: num, parcel_number: parcel, reason, request_url: r.request_url }); continue;
    }
    s.joined++; tally(st.added_by_source, layer);
    (add.get(parcel) ?? add.set(parcel, []).get(parcel)).push({ num, layer, record: recordOf(r), a: r.attributes });
  }
  s.distinct_permits = mine.size; for (const [n, on] of mine) { seen.add(n); if (on.size > 1) s.permits_on_several_parcels++; }
};
const ACC_KEYS = ['permit_status', 'issue_date', 'completion_date', 'cama_parcel_number', 'type_of_work', 'usdc_code_and_description'];
take('AccelaAllPermits', (a) => str(a.permit_number), (a) => str(a.cama_parcel_number), accelaRecord, NON_PERMIT);
if (existsSync(`${capRoot}/BuildingPermits_Accela`)) take('BuildingPermits_Accela', (a) => str(a.permit_number), (a) => str(a.cama_parcel_number), accelaRecord, NON_PERMIT);
if (existsSync(`${capRoot}/BuildingPermits`)) take('BuildingPermits', (a) => str(a.permitnum), (a) => str(a.parcelnum), legacyRecord);

for (const ps of add.values()) { ps.sort((x, y) => (x.num < y.num ? -1 : 1)); for (const { record: r, a, layer } of ps) {
  tally(st.type, r.improvement_type ?? 'null'); tally(st.action, r.improvement_action ?? 'null'); tally(st.status, r.improvement_status ?? 'null');
  if (!r.improvement_status) tally(st.unmapped_status, `${layer}: ${str(a.permit_status ?? a.permitstat)}`);
  if (!r.improvement_type) tally(st.unmapped_type, `${layer}: ${str(a.type_of_work)} | ${str(a.usdc_code_and_description)} | ${str(a.permit_number)?.replace(/\d+/g, '#')}`);
  if (!r.permit_issue_date) st.no_issue_date++;
} }
const newParcels = [...add.keys()].filter((p) => !base.has(p)).sort();
writeFileSync(`${W}base/permits-need-county-blocks.txt`, newParcels.map((p) => `${p} ${parcels.get(p).croot}\n`).join(''));

// ---------- which properties to write ----------
let ids = [...new Set([...base.keys(), ...add.keys()])].sort();
if (opt('--pins')) { const s = new Set(opt('--pins').split(',')); ids = ids.filter((p) => s.has(p)); }
else if (opt('--sample')) {
  const n = Number(opt('--sample')); const packsNow = openPacks([`${W}base/county-packs`, `${W}base/county-rebuilt`]);
  const withNew = [...add.keys()].filter((p) => base.has(p)); const fresh = newParcels.filter((p) => packsNow?.has(p)); const untouched = [...base.keys()].filter((p) => !add.has(p));
  const spread = (arr, k) => Array.from({ length: Math.min(k, arr.length) }, (_, i) => arr[Math.floor((i * arr.length) / Math.min(k, arr.length))]);
  ids = [...spread(withNew, Math.ceil(n * 0.5)), ...spread(fresh, Math.ceil(n * 0.3)), ...spread(untouched, n)].slice(0, n).sort();
}

// ---------- write ----------
const ZIP = rest.includes('--zip');
// one stored (uncompressed) ZIP per property, files at the archive root: the input form `elephant-cli hash` reads
function storedZip(files) {
  const parts = [], central = []; let off = 0;
  for (const [name, text] of Object.entries(files)) { const data = Buffer.from(text.endsWith('\n') ? text : `${text}\n`); const n = Buffer.from(name); const crc = crc32(data);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(0, 8); lh.writeUInt32LE(0x00210000, 10); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(n.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt32LE(0x00210000, 12); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(n.length, 28); ch.writeUInt32LE(off, 42);
    parts.push(lh, n, data); central.push(ch, n); off += 30 + n.length + data.length; }
  const cd = Buffer.concat(central); const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(central.length / 2, 8); end.writeUInt16LE(central.length / 2, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, end]);
}
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
const car = openCars([`${W}base/pi.car`], 4_000_000);
const packs = openPacks([`${W}base/county-packs`, `${W}base/county-rebuilt`]); const noBase = [];
const link = (f) => ({ '/': `./${f}` });
const res = { properties: 0, existing_properties: 0, new_properties: 0, permits_carried: 0, permits_added: 0, skipped_no_county_blocks: 0, files: 0 };
const expected = [];
for (const id of ids) {
  const b = base.get(id); const extra = add.get(id) ?? []; const files = {}; let propFile, rels = [];
  if (b) {
    subtree(car, b.seed_root, files, `${SEED}.json`); subtree(car, b.pi_root, files, `${PI}.json`);
    rels = [].concat(JSON.parse(files[`${PI}.json`]).relationships.property_has_property_improvement);
    propFile = `${b.property_block}.json`; res.existing_properties++; res.permits_carried += b.permits.length;
  } else {
    const pk = packs.get(id); if (!pk) { res.skipped_no_county_blocks++; noBase.push(id); continue; }
    const J = (cid) => JSON.parse(pk.car.get(cid)); const root = J(pk.root).relationships;
    const ra = J(root.property_has_address['/']), rp = J([].concat(root.property_has_parcel)[0]['/']);
    const [propCid, addrCid, parcelCid] = [ra.from['/'], ra.to['/'], rp.to['/']];
    if ([propCid, addrCid, parcelCid].some((c) => !pk.car.get(c))) { res.skipped_no_county_blocks++; noBase.push(id); continue; }
    for (const c of [propCid, addrCid, parcelCid]) files[`${c}.json`] = pk.car.get(c).toString('utf8');
    files['relationship_address_parcel.json'] = JSON.stringify({ from: link(`${addrCid}.json`), to: link(`${parcelCid}.json`) });
    files[`${SEED}.json`] = JSON.stringify({ label: 'Seed', relationships: { address_has_parcel: link('relationship_address_parcel.json') } });
    propFile = `${propCid}.json`; res.new_properties++;
  }
  extra.forEach(({ record }, k) => {
    const n = k + 1;
    files[`property_improvement_add_${n}.json`] = JSON.stringify(record);
    files[`relationship_property_property_improvement_add_${n}.json`] = JSON.stringify({ from: link(propFile), to: link(`property_improvement_add_${n}.json`) });
    rels.push(link(`relationship_property_property_improvement_add_${n}.json`));
  });
  if (extra.length || !b) files[`${PI}.json`] = JSON.stringify({ label: 'Property Improvement', relationships: { property_has_property_improvement: rels } });
  if (ZIP) { writeFileSync(`${out}/${id}.zip`, storedZip(files)); res.files += Object.keys(files).length; }
  else { const dir = `${out}/${id}/data`; mkdirSync(dir, { recursive: true });
    for (const [f, v] of Object.entries(files)) { writeFileSync(`${dir}/${f}`, v.endsWith('\n') ? v : `${v}\n`); res.files++; } }
  res.properties++; res.permits_added += extra.length;
  expected.push(`${id}\t${parcels.get(id)?.pcid ?? ''}\t${b?.property_cid ?? ''}\t${b && !extra.length ? b.pi_root : ''}`);
}
writeFileSync(`${out}/../parcels-without-base.txt`, noBase.map((p) => `${p} ${parcels.get(p).croot}\n`).join(''));
writeFileSync(`${out}/../expected.tsv`, expected.join('\n') + '\n');
writeFileSync(`${out}/../permits.ndjson.gz`, gzipSync([...add].flatMap(([parcel, ps]) => ps.map(({ layer, record }) => JSON.stringify({ parcel, layer, record }))).join('\n') + '\n'));
writeFileSync(`${out}/../unjoined.ndjson.gz`, gzipSync(unjoined.map((r) => JSON.stringify(r)).join('\n') + (unjoined.length ? '\n' : '')));
console.log(JSON.stringify({ ...st, parcels_in_published_county_group: parcels.size, published_properties: base.size, published_permits: published.size,
  parcels_with_new_permits: add.size, new_permits_joined: [...add.values()].reduce((s, p) => s + p.length, 0), new_permits_unjoined: unjoined.length,
  parcels_new_to_group: newParcels.length, ...res }, null, 1));
