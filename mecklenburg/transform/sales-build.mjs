#!/usr/bin/env node
// Mecklenburg County, NC: extend the published county group with the full transfer chain.
//   base   published county-group blocks per parcel (base/county-packs, read back from the archive):
//          every existing record is carried over byte for byte, including the published latest sale
//   new    capture/TaxParcelSales (county GIS layer TaxParcelSales/FeatureServer/0)
// Every transfer of a parcel that is not the already published sale is added as sales_history
// (+ deed from the book-page reference, + the grantee as the buyer, as the published sale maps
// current owners). The grantor has no lexicon relationship in the County group and is not written.
// Usage: node sales-build.mjs <capture dir> <out-dir> [--pins a,b | --sample N]
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { gunzipSync, crc32 } from 'node:zlib';
import { openPacks } from './carlib.mjs';
const { sourceRequest, owner } = await import(`${process.env.COUNTY_REPAIR_JOB_DIR}/transforms/mecklenburg-nc/transform.mjs`);
const { dateNY } = await import(`${process.env.COUNTY_REPAIR_JOB_DIR}/transforms/mecklenburg-nc-permits/transform.mjs`);
const W = `${process.env.MECKLENBURG_WORK_DIR ?? (() => { throw new Error('set MECKLENBURG_WORK_DIR'); })()}/`;
const [cap, out, ...rest] = process.argv.slice(2);
const opt = (k) => (rest.includes(k) ? rest[rest.indexOf(k) + 1] : null);
const SEED = 'bafkreibhurphpjdq33ysit57jtzmdldgngepsdbsw4vm7esawth2ezgaxu', COUNTY = 'bafkreia6tjziby3upxmidymud5iusd32urrztslgrudkwysc7ydmxoekuq';
const str = (v) => (v == null ? null : String(v).replace(/\s+/g, ' ').trim() || null);
const tally = (o, k) => { o[k] = (o[k] ?? 0) + 1; };
const LINK = /\{"\/":"(b[a-z2-7]{40,})"\}/g;
const link = (f) => ({ '/': `./${f}` });

const DEED = { 'WARRANTY DEED': 'Warranty Deed', 'SPECIAL WARRANTY DEED': 'Special Warranty Deed', 'QUIT CLAIM': 'Quitclaim Deed', 'TRUSTEES DEED': "Trustee's Deed", 'CORRECTION DEED': 'Correction Deed' };
const SALE_TYPE = { PROBATE: 'ProbateSale' };
const noZero = (s) => (s == null ? null : String(s).replace(/^0+(?=.)/, ''));
export function legalRef(v) { const m = str(v)?.match(/^([0-9A-Z]+)-([0-9A-Z]+)$/); return m ? { book: m[1], page: m[2] } : null; }
// "LAST FIRST MIDDLE" or "LAST, FIRST MIDDLE" -> person; an organisation name -> company (as written)
export function grantee(v) {
  const s = str(v); if (!s) return null;
  const whole = owner(s, null); if (whole?.kind === 'company') return whole;
  const comma = s.match(/^([^,]+?)\s*,\s*(.+)$/);
  const [l, f] = comma ? [comma[1], comma[2]] : [s.split(' ')[0], s.split(' ').slice(1).join(' ')];
  if (!f) return null;
  const o = owner(l, f); return o?.kind === 'person' ? o : null;
}

// ---------- capture -> transfers by parcel ----------
const st = { rows: 0, rows_parcel_not_in_published_group: 0, no_parcel: 0, duplicate_rows: 0, parcels_in_layer: 0, parcels_not_in_published_group: 0, transfers_not_in_published_group: 0, no_date: 0,
  matched_published_sale: 0, published_sale_not_in_layer: 0, parcels_without_published_sale: 0, added: 0, deeds: 0, deed_type: {}, unmapped_deed: {}, sale_type: {}, naldesc_of_matched: {},
  buyers: { person: 0, company: 0, none: 0, unparsed: 0 }, with_price: 0 };
const known0 = new Set(readFileSync(`${W}base/parcels.tsv`, 'utf8').split('\n').filter(Boolean).map((l) => l.split(' ')[0]));
const byParcel = new Map();
let wanted = null; if (opt('--shard')) { const [i, n] = opt('--shard').split('/').map(Number); const a = readFileSync(`${W}base/parcels.tsv`, 'utf8').split('\n').filter(Boolean).map((l) => l.split(' ')[0]).sort(); wanted = new Set(a.slice(Math.floor((i * a.length) / n), Math.floor(((i + 1) * a.length) / n))); }
for (const l of readFileSync(`${cap}/manifest.ndjson`, 'utf8').split('\n')) {
  if (!l) continue; const m = JSON.parse(l);
  for (const f of JSON.parse(gunzipSync(readFileSync(`${cap}/pages/${m.page}.json.gz`))).features) {
    const a = f.attributes; st.rows++; const p = str(a.parcelid); if (!p) { st.no_parcel++; continue; }
    if (wanted && !wanted.has(p)) { if (!known0.has(p)) st.rows_parcel_not_in_published_group++; continue; }
    const g = byParcel.get(p) ?? byParcel.set(p, new Map()).get(p);
    const k = `${a.transferid}|${a.saledate}|${a.legalreference}`;
    if (g.has(k)) { st.duplicate_rows++; continue; }
    g.set(k, { url: m.url, a: { transferid: a.transferid, saleprice: a.saleprice, saledate: a.saledate, deeddescription: a.deeddescription, legalreference: a.legalreference, naldesc: a.naldesc, salesvalidity: a.salesvalidity, grantee: a.grantee } });
  }
}
st.parcels_in_layer = byParcel.size;
const packs = openPacks([`${W}base/county-packs`, `${W}base/county-rebuilt`]);
const all = readFileSync(`${W}base/parcels.tsv`, 'utf8').split('\n').filter(Boolean).map((l) => l.split(' '));
const known = new Map(all.map(([p, , pcid]) => [p, pcid]));
for (const [p, g] of byParcel) if (!known.has(p)) { st.parcels_not_in_published_group++; st.transfers_not_in_published_group += g.size; }

let ids = all.map(([p]) => p);
if (opt('--pins')) { const s = new Set(opt('--pins').split(',')); ids = ids.filter((p) => s.has(p)); }
else if (opt('--shard')) { const [i, n] = opt('--shard').split('/').map(Number); ids.sort(); const lo = Math.floor((i * ids.length) / n), hi = Math.floor(((i + 1) * ids.length) / n); ids = ids.slice(lo, hi); }
else if (opt('--sample')) { const c = ids.filter((p) => packs.has(p) && byParcel.has(p)); const n = Number(opt('--sample')); ids = Array.from({ length: Math.min(n, c.length) }, (_, i) => c[Math.floor((i * c.length) / Math.min(n, c.length))]); }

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
const res = { properties: 0, skipped_no_base_blocks: 0, unchanged_properties: 0, files: 0 }; const expected = [];
for (const id of ids) {
  const pk = packs.get(id); if (!pk) { res.skipped_no_base_blocks++; continue; }
  // base files: every block under the published County root, links rewritten to file names
  const files = {}; const stack = [[pk.root, `${COUNTY}.json`]];
  while (stack.length) { const [cid, name] = stack.pop(); if (files[name]) continue; const b = pk.car.get(cid); if (!b) throw new Error(`${id}: block ${cid} missing in base`);
    files[name] = b.toString('utf8').replace(LINK, (_, c) => { stack.push([c, `${c}.json`]); return `{"/":"./${c}.json"}`; }); }
  const root = JSON.parse(files[`${COUNTY}.json`]); const R = root.relationships; const J = (l) => JSON.parse(files[l['/'].slice(2)]);
  const ra = J(R.property_has_address), rp = J([].concat(R.property_has_parcel)[0]);
  files['relationship_address_parcel.json'] = JSON.stringify({ from: ra.to, to: rp.to });
  files[`${SEED}.json`] = JSON.stringify({ label: 'Seed', relationships: { address_has_parcel: link('relationship_address_parcel.json') } });
  const propFile = ra.from['/'].slice(2);
  // the published sale (one at most) and its deed
  const pubRel = [].concat(R.property_has_sales_history ?? [])[0]; let pub = null;
  if (pubRel) { const saleLink = J(pubRel).to; const sale = J(saleLink); const dRel = [].concat(R.sales_history_has_deed ?? []).map(J).find((r) => r.from['/'] === saleLink['/']); const deed = dRel ? J(dRel.to) : null;
    pub = { date: sale.ownership_transfer_date, price: sale.purchase_price_amount ?? null, book: noZero(deed?.book), page: noZero(deed?.page), type: sale.sale_type ?? null }; } else st.parcels_without_published_sale++;
  const trs = [...(byParcel.get(id)?.values() ?? [])].map((t) => ({ ...t, date: dateNY(t.a.saledate), ref: legalRef(t.a.legalreference) }))
    .sort((x, y) => (x.date ?? '') < (y.date ?? '') ? -1 : (x.date ?? '') > (y.date ?? '') ? 1 : x.a.transferid - y.a.transferid);
  let matched = null;
  if (pub) {
    const sameDay = trs.filter((t) => t.date === pub.date);
    matched = sameDay.find((t) => pub.book && t.ref && noZero(t.ref.book) === pub.book && noZero(t.ref.page) === pub.page)
      ?? (pub.book ? null : sameDay.find((t) => (t.a.saleprice > 0 ? t.a.saleprice : null) === pub.price)) ?? null;
    if (matched) { st.matched_published_sale++; tally(st.naldesc_of_matched, `${pub.type} <- ${str(matched.a.naldesc) ?? '(blank)'}`); } else if (trs.length) st.published_sale_not_in_layer++;
  }
  let n = 0;
  for (const t of trs) {
    if (t === matched) continue;
    if (!t.date) { st.no_date++; continue; }
    n++; const base = { source_http_request: sourceRequest(t.url, 'GET'), request_identifier: id };
    // a blank disqualification reason is the layer's qualified sale: the published sale maps the same state ("Qualified") to TypicallyMotivated
    const stype = SALE_TYPE[str(t.a.naldesc)] ?? (!str(t.a.naldesc) && !str(t.a.salesvalidity) ? 'TypicallyMotivated' : null); const price = t.a.saleprice > 0 ? t.a.saleprice : null;
    const sf = `sales_history_add_${n}.json`;
    files[sf] = JSON.stringify({ ...base, ownership_transfer_date: t.date, ...(price ? { purchase_price_amount: price } : {}), ...(stype ? { sale_type: stype } : {}) });
    files[`relationship_property_sales_history_add_${n}.json`] = JSON.stringify({ from: link(propFile), to: link(sf) });
    R.property_has_sales_history = [].concat(R.property_has_sales_history ?? [], link(`relationship_property_sales_history_add_${n}.json`));
    st.added++; if (price) st.with_price++; tally(st.sale_type, stype ?? 'null');
    if (t.ref) {
      const dd = str(t.a.deeddescription); const dt = DEED[dd] ?? null; if (!dt) tally(st.unmapped_deed, dd ?? '(blank)'); tally(st.deed_type, dt ?? 'null');
      files[`deed_add_${n}.json`] = JSON.stringify({ ...base, book: t.ref.book, page: t.ref.page, ...(dt ? { deed_type: dt } : {}) });
      files[`relationship_sales_history_deed_add_${n}.json`] = JSON.stringify({ from: link(sf), to: link(`deed_add_${n}.json`) });
      R.sales_history_has_deed = [].concat(R.sales_history_has_deed ?? [], link(`relationship_sales_history_deed_add_${n}.json`)); st.deeds++;
    }
    const g = grantee(t.a.grantee);
    if (!g) tally(st.buyers, str(t.a.grantee) ? 'unparsed' : 'none');
    else {
      const bf = `${g.kind}_add_${n}.json`; st.buyers[g.kind]++;
      files[bf] = JSON.stringify(g.kind === 'company' ? { ...base, name: g.name, sunbiz_document_number: null }
        : { ...base, first_name: g.first_name, last_name: g.last_name, middle_name: g.middle_name, prefix_name: null, suffix_name: g.suffix_name, birth_date: null, us_citizenship_status: null, veteran_status: null });
      files[`relationship_sales_history_${g.kind}_add_${n}.json`] = JSON.stringify({ from: link(sf), to: link(bf) });
      const key = `sales_history_has_${g.kind}`; R[key] = [].concat(R[key] ?? [], link(`relationship_sales_history_${g.kind}_add_${n}.json`));
    }
  }
  if (n) files[`${COUNTY}.json`] = JSON.stringify(root); else res.unchanged_properties++;
  if (ZIP) { writeFileSync(`${out}/${id}.zip`, storedZip(files)); res.files += Object.keys(files).length; }
  else { const dir = `${out}/${id}/data`; mkdirSync(dir, { recursive: true });
    for (const [f, v] of Object.entries(files)) { writeFileSync(`${dir}/${f}`, v.endsWith('\n') ? v : `${v}\n`); res.files++; } }
  res.properties++; expected.push(`${id}\t${known.get(id)}\t\t${n ? '' : pk.root}`);
}
writeFileSync(ZIP ? `${out}.expected.tsv` : `${out}/../expected.tsv`, expected.join('\n') + '\n');
console.log(JSON.stringify({ ...st, ...res }, null, 1));
