#!/usr/bin/env node
// County group follow-up: properties for parcels that are in the county parcel layer today but not in the
// published group. Each property is produced by the published transform (county-repair-job
// transforms/mecklenburg-nc/transform.mjs, imported, not copied) from its own layer rows
// (capture/TaxParcel_camadata-new-4326, GET requests in the published request form), then its transfer
// chain is added from capture/TaxParcelSales exactly as transform/sales-build.mjs does for existing properties.
// Usage: node new-parcels-build.mjs <out-dir>   -> one stored ZIP per property + ../new-parcels.tsv
import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync } from 'node:fs'; import { gunzipSync, crc32 } from 'node:zlib';
const { transformParcel, sourceRequest, owner } = await import(`${process.env.COUNTY_REPAIR_JOB_DIR}/transforms/mecklenburg-nc/transform.mjs`);
const { dateNY } = await import(`${process.env.COUNTY_REPAIR_JOB_DIR}/transforms/mecklenburg-nc-permits/transform.mjs`);
const W = `${process.env.MECKLENBURG_WORK_DIR ?? (() => { throw new Error('set MECKLENBURG_WORK_DIR'); })()}/`; const [out] = process.argv.slice(2);
const SEED = 'bafkreibhurphpjdq33ysit57jtzmdldgngepsdbsw4vm7esawth2ezgaxu', COUNTY = 'bafkreia6tjziby3upxmidymud5iusd32urrztslgrudkwysc7ydmxoekuq';
const str = (v) => (v == null ? null : String(v).replace(/\s+/g, ' ').trim() || null); const tally = (o, k) => { o[k] = (o[k] ?? 0) + 1; }; const link = (f) => ({ '/': `./${f}` });
const DEED = { 'WARRANTY DEED': 'Warranty Deed', 'SPECIAL WARRANTY DEED': 'Special Warranty Deed', 'QUIT CLAIM': 'Quitclaim Deed', 'TRUSTEES DEED': "Trustee's Deed", 'CORRECTION DEED': 'Correction Deed' };
const SALE_TYPE = { PROBATE: 'ProbateSale' }; const noZero = (s) => (s == null ? null : String(s).replace(/^0+(?=.)/, ''));
const legalRef = (v) => { const m = str(v)?.match(/^([0-9A-Z]+)-([0-9A-Z]+)$/); return m ? { book: m[1], page: m[2] } : null; };
function grantee(v) { const s = str(v); if (!s) return null; const whole = owner(s, null); if (whole?.kind === 'company') return whole; const comma = s.match(/^([^,]+?)\s*,\s*(.+)$/); const [l, f] = comma ? [comma[1], comma[2]] : [s.split(' ')[0], s.split(' ').slice(1).join(' ')]; if (!f) return null; const o = owner(l, f); return o?.kind === 'person' ? o : null; }
function storedZip(files) { const parts = [], central = []; let off = 0;
  for (const [name, text] of Object.entries(files)) { const data = Buffer.from(text.endsWith('\n') ? text : `${text}\n`); const n = Buffer.from(name); const crc = crc32(data);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt32LE(0x00210000, 10); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(n.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt32LE(0x00210000, 12); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(n.length, 28); ch.writeUInt32LE(off, 42);
    parts.push(lh, n, data); central.push(ch, n); off += 30 + n.length + data.length; }
  const cd = Buffer.concat(central); const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(central.length / 2, 8); end.writeUInt16LE(central.length / 2, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16); return Buffer.concat([...parts, cd, end]); }
// layer rows of the new parcels
const rows = new Map();
for (const cap of [`${W}capture/TaxParcel_camadata-new-4326`, `${W}capture/TaxParcel_camadata-new-4326b`]) for (const l of readFileSync(`${cap}/manifest.ndjson`, 'utf8').split('\n')) { if (!l) continue; const m = JSON.parse(l);
  for (const f of JSON.parse(gunzipSync(readFileSync(`${cap}/pages/${m.page}.json.gz`))).features) { const id = str(f.attributes.parcelid); (rows.get(id) ?? rows.set(id, []).get(id)).push({ request_url: m.url, request_method: 'GET', attributes: f.attributes, geometry: f.geometry }); } }
const published = new Set(readFileSync(`${W}base/parcels.tsv`, 'utf8').split('\n').filter(Boolean).map((l) => l.split(' ')[0]));
for (const id of rows.keys()) if (published.has(id)) throw new Error(`${id} is already published`);
// transfers of those parcels
const st = { parcels: rows.size, layer_rows: [...rows.values()].reduce((s, r) => s + r.length, 0), transfer_rows: 0, duplicate_transfer_rows: 0, with_layer_sale: 0, matched_layer_sale: 0, layer_sale_not_in_transfers: 0, added_transfers: 0, deeds: 0, sale_type: {}, buyers: { person: 0, company: 0, none: 0, unparsed: 0 }, classes: {}, with_tax: 0, with_geometry: 0, files: 0 };
const tr = new Map(); const sc = `${W}capture/TaxParcelSales`;
for (const l of readFileSync(`${sc}/manifest.ndjson`, 'utf8').split('\n')) { if (!l) continue; const m = JSON.parse(l);
  for (const f of JSON.parse(gunzipSync(readFileSync(`${sc}/pages/${m.page}.json.gz`))).features) { const a = f.attributes; const p = str(a.parcelid); if (!rows.has(p)) continue; st.transfer_rows++; const g = tr.get(p) ?? tr.set(p, new Map()).get(p); const k = `${a.transferid}|${a.saledate}|${a.legalreference}`; if (g.has(k)) { st.duplicate_transfer_rows++; continue; } g.set(k, { url: m.url, a }); } }
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true }); const list = [];
for (const id of [...rows.keys()].sort()) {
  const rs = rows.get(id).sort((x, y) => x.attributes.objectid_1 - y.attributes.objectid_1);
  const files = transformParcel(rs, id, { seed: SEED, county: COUNTY }).files; const R = files[`${COUNTY}.json`].relationships;
  for (const name of Object.keys(files)) if (!name.startsWith('relationship_') && !name.startsWith('baf')) tally(st.classes, name.replace(/(_\d+)?\.json$/, ''));
  if (files['tax_1.json']) st.with_tax++; if (files['geometry_1.json']) st.with_geometry++;
  const sale = files['sales_history_1.json'] ?? null; const deed = files['deed_1.json'] ?? null;
  const pub = sale ? { date: sale.ownership_transfer_date, price: sale.purchase_price_amount ?? null, book: noZero(deed?.book), page: noZero(deed?.page) } : null; if (pub) st.with_layer_sale++;
  const trs = [...(tr.get(id)?.values() ?? [])].map((t) => ({ ...t, date: dateNY(t.a.saledate), ref: legalRef(t.a.legalreference) })).sort((x, y) => ((x.date ?? '') < (y.date ?? '') ? -1 : (x.date ?? '') > (y.date ?? '') ? 1 : x.a.transferid - y.a.transferid));
  let matched = null;
  if (pub) { const same = trs.filter((t) => t.date === pub.date); matched = same.find((t) => pub.book && t.ref && noZero(t.ref.book) === pub.book && noZero(t.ref.page) === pub.page) ?? (pub.book ? null : same.find((t) => (t.a.saleprice > 0 ? t.a.saleprice : null) === pub.price)) ?? null; if (matched) st.matched_layer_sale++; else if (trs.length) st.layer_sale_not_in_transfers++; }
  let n = 0;
  for (const t of trs) { if (t === matched || !t.date) continue; n++; const base = { source_http_request: sourceRequest(t.url, 'GET'), request_identifier: id };
    const stype = SALE_TYPE[str(t.a.naldesc)] ?? (!str(t.a.naldesc) && !str(t.a.salesvalidity) ? 'TypicallyMotivated' : null); const price = t.a.saleprice > 0 ? t.a.saleprice : null; const sf = `sales_history_add_${n}.json`;
    files[sf] = { ...base, ownership_transfer_date: t.date, ...(price ? { purchase_price_amount: price } : {}), ...(stype ? { sale_type: stype } : {}) };
    files[`relationship_property_sales_history_add_${n}.json`] = { from: link('property.json'), to: link(sf) }; R.property_has_sales_history = [].concat(R.property_has_sales_history ?? [], link(`relationship_property_sales_history_add_${n}.json`)); st.added_transfers++; tally(st.sale_type, stype ?? 'null');
    if (t.ref) { const dt = DEED[str(t.a.deeddescription)] ?? null; files[`deed_add_${n}.json`] = { ...base, book: t.ref.book, page: t.ref.page, ...(dt ? { deed_type: dt } : {}) }; files[`relationship_sales_history_deed_add_${n}.json`] = { from: link(sf), to: link(`deed_add_${n}.json`) }; R.sales_history_has_deed = [].concat(R.sales_history_has_deed ?? [], link(`relationship_sales_history_deed_add_${n}.json`)); st.deeds++; }
    const g = grantee(t.a.grantee); if (!g) tally(st.buyers, str(t.a.grantee) ? 'unparsed' : 'none'); else { const bf = `${g.kind}_add_${n}.json`; st.buyers[g.kind]++;
      files[bf] = g.kind === 'company' ? { ...base, name: g.name, sunbiz_document_number: null } : { ...base, first_name: g.first_name, last_name: g.last_name, middle_name: g.middle_name, prefix_name: null, suffix_name: g.suffix_name, birth_date: null, us_citizenship_status: null, veteran_status: null };
      files[`relationship_sales_history_${g.kind}_add_${n}.json`] = { from: link(sf), to: link(bf) }; const key = `sales_history_has_${g.kind}`; R[key] = [].concat(R[key] ?? [], link(`relationship_sales_history_${g.kind}_add_${n}.json`)); } }
  writeFileSync(`${out}/${id}.zip`, storedZip(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, JSON.stringify(v)])))); st.files += Object.keys(files).length; list.push(id);
}
writeFileSync(`${out}/../new-parcels.txt`, list.join('\n') + '\n'); console.log(JSON.stringify(st, null, 1));
