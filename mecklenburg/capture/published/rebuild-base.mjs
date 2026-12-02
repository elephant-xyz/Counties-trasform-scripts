#!/usr/bin/env node
// Recover the published county-group blocks from the published Atlas tables, proving each one:
// a record is rebuilt from its table row, encoded canonically, hashed, and kept only when the hash
// equals the CID the table records for it; a property is kept only when every record, relationship
// and its County root reproduce their published CIDs. Anything else is listed for a gateway fetch.
// Null handling (key written as null vs key absent) is learned from real published blocks already
// read back from the archive (base/county-packs), never assumed.
// Usage: node rebuild-base.mjs [--limit N]
import { openSync, readSync, closeSync, writeSync, mkdirSync, readFileSync, writeFileSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
const str = (v) => (v == null ? null : String(v).replace(/\s+/g, ' ').trim() || null);
import { openPacks, digestOf } from '../../transform/carlib.mjs';
const W = `${process.env.MECKLENBURG_WORK_DIR ?? (() => { throw new Error('set MECKLENBURG_WORK_DIR'); })()}/`; const ND = `${W}base/county-tables/ndjson`; const OUT = `${W}base/county-rebuilt`;
const LIMIT = process.argv.includes('--limit') ? Number(process.argv[process.argv.indexOf('--limit') + 1]) : Infinity;
const COUNTY = 'bafkreia6tjziby3upxmidymud5iusd32urrztslgrudkwysc7ydmxoekuq', SEED = 'bafkreibhurphpjdq33ysit57jtzmdldgngepsdbsw4vm7esawth2ezgaxu';
const META = new Set(['cid', 'property_cid', 'data_group_cid']);
const canon = (v) => (v === null || typeof v !== 'object' ? JSON.stringify(v) : Array.isArray(v) ? `[${v.map(canon).join(',')}]` : `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`);
const A32 = 'abcdefghijklmnopqrstuvwxyz234567';
const cidOf = (buf) => { const b = Buffer.concat([Buffer.from([0x01, 0xa9, 0x02, 0x12, 0x20]), createHash('sha256').update(buf).digest()]); let out = 'b', bits = 0, v = 0; for (const x of b) { v = (v << 8) | x; bits += 8; while (bits >= 5) { bits -= 5; out += A32[(v >> bits) & 31]; } v &= (1 << bits) - 1; } if (bits) out += A32[(v << (5 - bits)) & 31]; return out; };
class Lines { constructor(p) { this.fd = openSync(p, 'r'); this.buf = Buffer.alloc(8 << 20); this.len = 0; this.pos = 0; this.off = 0; this.eof = false; this.cur = null; this.next(); }
  next() { for (;;) { const i = this.buf.indexOf(10, this.pos); if (i !== -1 && i < this.len) { this.cur = JSON.parse(this.buf.toString('utf8', this.pos, i)); this.pos = i + 1; return; }
      if (this.eof) { this.cur = null; return; }
      const rest = this.len - this.pos; if (rest > this.buf.length / 2) { const nb = Buffer.alloc(this.buf.length * 2); this.buf.copy(nb, 0, this.pos, this.len); this.buf = nb; } else this.buf.copy(this.buf, 0, this.pos, this.len);
      this.pos = 0; this.len = rest; const n = readSync(this.fd, this.buf, this.len, this.buf.length - this.len, this.off); this.off += n; this.len += n; if (n === 0) { this.eof = true; if (this.len > 0 && this.buf[this.len - 1] !== 10) { this.buf[this.len++] = 10; } } } }
  take(pcid) { const out = []; while (this.cur && this.cur.property_cid === pcid) { out.push(this.cur); this.next(); } return out; } }
const tables = readdirSync(ND).filter((f) => f.endsWith('.ndjson')).map((f) => f.replace('.ndjson', '')).filter((t) => t !== 'properties');
const relT = tables.filter((t) => t.includes('_has_')), clsT = tables.filter((t) => !t.includes('_has_') && t !== 'address');
// The published address table carries no data columns (it was exported before elephant-cli #259), so an
// address block is regenerated from the live parcel layer exactly as the published transform formed it and
// kept only when it hashes to the published CID. The live layer is a candidate source for this proof only.
const live = new Map();
{ const dir = `${W}capture/verify-TaxParcel_camadata`; const KEEP = ['objectid_1', 'parcelid', 'address', 'streetname', 'streetnumber', 'loccity', 'taxmundist', 'xcoord', 'ycoord', 'mailaddr1', 'mailaddr2', 'city', 'state', 'zipcode'];
  for (const l of readFileSync(`${dir}/manifest.ndjson`, 'utf8').split('\n')) { if (!l) continue; const m = JSON.parse(l);
    for (const f of JSON.parse(gunzipSync(readFileSync(`${dir}/pages/${m.page}.json.gz`))).features) { const a = Object.fromEntries(KEEP.map((k) => [k, f.attributes[k]])); const id = str(a.parcelid); if (!id) continue; (live.get(id) ?? live.set(id, []).get(id)).push(a); } }
  for (const g of live.values()) g.sort((x, y) => x.objectid_1 - y.objectid_1); }
const num = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
function* situsCandidates(base, rows) {
  const a = rows[0]; const mun = str(a.taxmundist); const lat = num(a.xcoord), lon = num(a.ycoord); const coordsOk = lat != null && lon != null && lat > 34.9 && lat < 35.6 && lon > -81.2 && lon < -80.5;
  const firsts = [rows.find((r) => str(r.address)) ?? rows.find((r) => str(r.streetname)) ?? a, ...rows];
  for (const s of firsts) { const city = str(s.loccity); const street = str(s.address) ?? (str(s.streetname) ? [str(s.streetnumber), str(s.streetname), city, 'NC'].filter(Boolean).join(' ') : null);
    for (const co of [coordsOk, false]) yield { ...base, unnormalized_address: street, ...(street && city && city !== 'UNINC' && /^[A-Z\s\-']+$/.test(city) ? { city_name: city } : {}), ...(street ? { state_code: 'NC', country_code: 'US' } : {}),
      ...(street && mun && mun !== 'na' && !/UNINCORPORATED/.test(mun) ? { municipality_name: mun } : {}), ...(co ? { latitude: lat, longitude: lon } : {}) }; }
  yield { ...base, unnormalized_address: null };
}
function* mailCandidates(base, rows) { for (const a of rows) { const mail = [str(a.mailaddr1), str(a.mailaddr2), str(a.city), [str(a.state), str(a.zipcode)].filter(Boolean).join(' ')].filter(Boolean).join(', '); if (mail) yield { ...base, unnormalized_address: mail }; } }

const parcelOf = new Map(); const rootOf = new Map();
for (const l of readFileSync(`${W}base/parcels.tsv`, 'utf8').split('\n')) if (l) { const [p, r, pc] = l.split(' '); parcelOf.set(pc, p); rootOf.set(pc, r); }
const packs = openPacks(`${W}base/county-packs`);

function build(row, cls, rule, flip = null) {
  const o = {};
  for (const k of Object.keys(row)) { if (META.has(k)) continue; let v = row[k];
    if (v === null) { const always = rule.always[cls]?.has(k); if (flip?.has(k) ? !always : always) o[k] = null; continue; }
    if (typeof v === 'string' && rule.json[cls]?.has(k)) v = JSON.parse(v);
    o[k] = v; }
  return o;
}
function property(readers, pcid, rule, learn = null) {
  const blocks = new Map(); let bad = null; const rels = {}; const need = { situs: new Set(), mail: new Set() }; let base = null;
  for (const t of clsT) for (const row of readers[t].take(pcid)) {
    if (blocks.has(row.cid)) continue;
    if (learn) { const real = learn.car.get(row.cid); if (!real) continue; const R = JSON.parse(real);
      for (const k of Object.keys(row)) { if (META.has(k)) continue; const st = ((learn.stat[t] ??= {})[k] ??= { nullPresent: 0, nullAbsent: 0, json: 0, plain: 0 });
        if (row[k] === null) { if (k in R) st.nullPresent++; else st.nullAbsent++; } else if (typeof row[k] === 'string' && R[k] !== null && typeof R[k] === 'object') st.json++; else st.plain++; }
      continue; }
    let text = canon(build(row, t, rule));
    if (cidOf(Buffer.from(text)) !== row.cid) { // try the columns seen both ways
      const amb = [...(rule.ambiguous[t] ?? [])].filter((k) => row[k] === null); let ok = false;
      for (let m = 1; m < 1 << Math.min(amb.length, 10) && !ok; m++) { const flip = new Set(amb.filter((_, i) => m & (1 << i))); text = canon(build(row, t, rule, flip)); ok = cidOf(Buffer.from(text)) === row.cid; }
      if (!ok) { bad ??= `${t}:${row.cid}`; continue; } }
    blocks.set(row.cid, text);
    if (t === 'parcel' && !base) base = { source_http_request: JSON.parse(row.source_http_request), request_identifier: row.request_identifier };
  }
  for (const t of relT) for (const row of readers[t].take(pcid)) {
    if (!learn) { const text = canon({ from: { '/': row.from_cid }, to: { '/': row.to_cid } }); if (cidOf(Buffer.from(text)) !== row.relationship_cid) { bad ??= `${t}:${row.relationship_cid}`; continue; } blocks.set(row.relationship_cid, text); }
    if (row.data_group_cid === COUNTY) (rels[t] ??= []).push({ '/': row.relationship_cid });
    if (t === 'property_has_address') need.situs.add(row.to_cid); else if (t.endsWith('_has_mailing_address')) need.mail.add(row.to_cid);
  }
  const missing = [];
  if (!learn) { const rows = live.get(parcelOf.get(pcid)) ?? null;
    for (const [kind, gen] of [['situs', situsCandidates], ['mail', mailCandidates]]) for (const cid of need[kind]) {
      if (blocks.has(cid)) continue; let hit = null;
      if (rows && base) for (const c of gen(base, rows)) { const text = canon(c); if (cidOf(Buffer.from(text)) === cid) { hit = text; break; } }
      if (hit) blocks.set(cid, hit); else missing.push(cid); } }
  return { blocks, bad, rels, missing };
}
const openAll = () => Object.fromEntries(tables.map((t) => [t, new Lines(`${ND}/${t}.ndjson`)]));

// ---------- pass 1: learn null handling, JSON columns and root link cardinality from real blocks ----------
const rule = { always: {}, json: {}, ambiguous: {}, arrayKeys: new Set(), singleKeys: new Set() };
{ const stat = {}; const readers = openAll(); const props = new Lines(`${ND}/properties.ndjson`); let learned = 0;
  for (; props.cur; props.next()) { const pcid = props.cur.property_cid; const parcel = parcelOf.get(pcid); const pk = parcel && packs.get(parcel);
    if (!pk) { for (const t of tables) readers[t].take(pcid); continue; }
    property(readers, pcid, rule, { car: pk.car, stat });
    const R = JSON.parse(pk.car.get(pk.root)).relationships; for (const [k, v] of Object.entries(R)) (Array.isArray(v) ? rule.arrayKeys : rule.singleKeys).add(k); learned++; }
  for (const [t, cols] of Object.entries(stat)) for (const [k, s] of Object.entries(cols)) {
    if (s.nullPresent && !s.nullAbsent) (rule.always[t] ??= new Set()).add(k);
    if (s.nullPresent && s.nullAbsent) { (rule.ambiguous[t] ??= new Set()).add(k); if (s.nullPresent >= s.nullAbsent) (rule.always[t] ??= new Set()).add(k); }
    if (s.json) (rule.json[t] ??= new Set()).add(k); }
  const both = [...rule.arrayKeys].filter((k) => rule.singleKeys.has(k));
  console.error(JSON.stringify({ learned_properties: learned, ambiguous: Object.fromEntries(Object.entries(rule.ambiguous).map(([t, s]) => [t, [...s]])), json: Object.fromEntries(Object.entries(rule.json).map(([t, s]) => [t, [...s]])), array_keys: [...rule.arrayKeys], single_keys: [...rule.singleKeys], keys_seen_both_ways: both })); }

// ---------- pass 2: rebuild and verify ----------
rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true });
const varint = (n) => { const o = []; while (n >= 0x80) { o.push((n & 0x7f) | 0x80); n = Math.floor(n / 128); } o.push(n); return Buffer.from(o); };
const section = (cid, text) => { const d = Buffer.from(text); const c = Buffer.concat([Buffer.from([0x01, 0xa9, 0x02, 0x12, 0x20]), Buffer.from(digestOf(cid))]); return Buffer.concat([varint(c.length + d.length), c, d]); };
let packNo = 0, fd = openSync(`${OUT}/pack-0000.bin`, 'w'), off = 0; const idx = []; const unverified = []; const missingAll = new Set(); const st = { properties: 0, verified: 0, unverified: 0, blocks: 0, properties_missing_address: 0, address_blocks_missing: 0, reasons: {} };
const readers = openAll(); const props = new Lines(`${ND}/properties.ndjson`); const t0 = Date.now();
for (; props.cur && st.properties < LIMIT; props.next()) {
  const pcid = props.cur.property_cid, croot = props.cur[COUNTY]; const parcel = parcelOf.get(pcid); st.properties++;
  const { blocks, bad, rels, missing } = property(readers, pcid, rule); let why = bad;
  if (!why) { const R = {}; for (const [k, links] of Object.entries(rels)) R[k] = rule.arrayKeys.has(k) || links.length > 1 ? links : links[0];
    let text = canon({ label: 'County', relationships: R });
    if (cidOf(Buffer.from(text)) !== croot) { // single-vs-array for keys seen both ways
      const amb = Object.keys(R).filter((k) => rule.arrayKeys.has(k) && rule.singleKeys.has(k) && rels[k].length === 1); let ok = false;
      for (let m = 1; m < 1 << Math.min(amb.length, 10) && !ok; m++) { const R2 = { ...R }; amb.forEach((k, i) => { if (m & (1 << i)) R2[k] = rels[k][0]; }); text = canon({ label: 'County', relationships: R2 }); ok = cidOf(Buffer.from(text)) === croot; }
      if (!ok) why = 'root'; }
    if (!why) blocks.set(croot, text); }
  if (why || !parcel) { st.unverified++; const r = (why ?? 'no-parcel').split(':')[0]; st.reasons[r] = (st.reasons[r] ?? 0) + 1; if (parcel) unverified.push(`${parcel} ${croot}`); continue; }
  const buf = Buffer.concat([Buffer.from([0x00]), ...[...blocks].map(([c, t]) => section(c, t))]);
  if (off + buf.length > 1 << 30) { closeSync(fd); packNo++; fd = openSync(`${OUT}/pack-${String(packNo).padStart(4, '0')}.bin`, 'w'); off = 0; }
  writeSync(fd, buf); idx.push(JSON.stringify({ parcel, root: croot, pack: `pack-${String(packNo).padStart(4, '0')}.bin`, offset: off, bytes: buf.length, blocks: blocks.size, ...(missing.length ? { missing } : {}) }));
  if (missing.length) { st.properties_missing_address++; st.address_blocks_missing += missing.length; for (const c of missing) missingAll.add(c); } off += buf.length;
  st.verified++; st.blocks += blocks.size;
  if (st.properties % 50000 === 0) console.error(JSON.stringify({ ...st, s: Math.round((Date.now() - t0) / 1000) }));
}
closeSync(fd); writeFileSync(`${OUT}/index.ndjson`, idx.join('\n') + '\n'); writeFileSync(`${OUT}/missing-blocks.txt`, [...missingAll].join('\n') + (missingAll.size ? '\n' : ''));
writeFileSync(`${OUT}/unverified.txt`, unverified.join('\n') + (unverified.length ? '\n' : ''));
console.log(JSON.stringify({ ...st, seconds: Math.round((Date.now() - t0) / 1000) }));
