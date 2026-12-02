#!/usr/bin/env node
// County group correction (v4): one sales_history per transfer.
// Reads every property's packed County block from the published archive (work/county-v3/mecklenburg-county.car).
// A TaxParcelSales sale that has the same ownership_transfer_date and the same purchase_price_amount (absent = absent)
// as the property's parcel-layer sale, and is the only such transfer, is the same transfer written twice.
// Rule: keep the parcel-layer sales_history (unchanged, current owners stay its buyers); remove the TaxParcelSales
// sales_history and its buyer links; the transfer's deed is the TaxParcelSales legal reference: it is attached to the
// kept sale, and the parcel-layer deed is detached when the same book-page is already the deed of another transfer of
// the property (it stays, next to the transfer's own deed, when it is recorded nowhere else).
// Only changed properties are written (one stored ZIP each, files at the root); everything else is copied by the merge.
// Usage: node v4-build.mjs <out-dir> [--roundtrip N]   (--roundtrip also writes N unchanged properties to <out-dir>-roundtrip)
import { writeFileSync, mkdirSync, rmSync, readFileSync } from 'node:fs'; import { crc32 } from 'node:zlib'; import { openCars } from './carlib.mjs';
const W = `${process.env.MECKLENBURG_WORK_DIR ?? (() => { throw new Error('set MECKLENBURG_WORK_DIR'); })()}/`; const [out, ...rest] = process.argv.slice(2); const RT = rest.includes('--roundtrip') ? Number(rest[rest.indexOf('--roundtrip') + 1]) : 0;
const ROOT = 'baguqeeraxy7il4r3pvmvqesyyxprthf73g7ldnuz4l7iqytr4xvabaczzg3q', SEED = 'bafkreibhurphpjdq33ysit57jtzmdldgngepsdbsw4vm7esawth2ezgaxu', COUNTY = 'bafkreia6tjziby3upxmidymud5iusd32urrztslgrudkwysc7ydmxoekuq';
const tally = (o, k, n = 1) => { o[k] = (o[k] ?? 0) + n; }; const noZero = (s) => (s == null ? null : String(s).replace(/^0+(?=.)/, ''));
function storedZip(files) { const parts = [], central = []; let off = 0;
  for (const [name, text] of Object.entries(files)) { const data = Buffer.from(text.endsWith('\n') ? text : `${text}\n`); const n = Buffer.from(name); const crc = crc32(data);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt32LE(0x00210000, 10); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(n.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt32LE(0x00210000, 12); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(n.length, 28); ch.writeUInt32LE(off, 42);
    parts.push(lh, n, data); central.push(ch, n); off += 30 + n.length + data.length; }
  const cd = Buffer.concat(central); const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(central.length / 2, 8); end.writeUInt16LE(central.length / 2, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16); return Buffer.concat([...parts, cd, end]); }
const nameOf = new Map(readFileSync(`${W}work/county-v3/order.tsv`, 'utf8').split('\n').filter(Boolean).map((l) => { const [p, c] = l.split(/\s+/); return [c, p]; }));
const car = openCars([`${W}work/county-v3/mecklenburg-county.car`], 4_000_000); const J = (c) => JSON.parse(car.get(c));
// one property -> files of the per-property output contract, from its seed blocks and packed County block
function filesOf(e, block) { const files = {}; const link = (f) => ({ '/': `./${f}` });
  const seedText = car.get(e.property_cid['/']).toString(); const relCid = JSON.parse(seedText).relationships.address_has_parcel['/']; const rel = J(relCid);
  for (const c of [rel.from['/'], rel.to['/']]) files[`${c}.json`] = car.get(c).toString();
  files['relationship_address_parcel.json'] = JSON.stringify({ from: link(`${rel.from['/']}.json`), to: link(`${rel.to['/']}.json`) });
  files[`${SEED}.json`] = JSON.stringify({ label: 'Seed', relationships: { address_has_parcel: link('relationship_address_parcel.json') } });
  for (const [cid, ent] of Object.entries(block.entities)) files[`${cid}.json`] ??= JSON.stringify(ent);
  const R = {}; let n = 0;
  for (const [k, v] of Object.entries(block.relationships)) { const mk = (r) => { const f = `relationship_${k}_${++n}.json`; files[f] = JSON.stringify({ from: link(`${r.from}.json`), to: link(`${r.to}.json`) }); return link(f); }; R[k] = Array.isArray(v) ? v.map(mk) : mk(v); }
  files[`${COUNTY}.json`] = JSON.stringify({ label: block.label, relationships: R }); return files; }
const st = { properties: 0, with_parcel_layer_sale: 0, duplicate_transfer: 0, ambiguous_several_same_date_same_price: 0, same_date_price_differs_left: 0, sales_before: 0, sales_removed: 0,
  deed: {}, parcel_layer_deed_detached: 0, parcel_layer_deed_kept_beside_transfer_deed: 0, sales_layer_deed_removed_same_reference: 0, buyer_links_removed: 0, buyer_entities_removed: 0, deed_entities_removed: 0, no_price_pairs: 0, files: 0 };
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true }); if (RT) { rmSync(`${out}-roundtrip`, { recursive: true, force: true }); mkdirSync(`${out}-roundtrip`, { recursive: true }); }
const changed = [], ambiguous = [], rt = []; const root = J(ROOT); const total = root.properties; let seen = 0;
for (const s of root.shards) for (const e of J(s['/']).properties) {
  st.properties++; seen++; const pcid = e.property_cid['/']; const name = nameOf.get(pcid); if (!name) throw new Error(`no parcel name for ${pcid}`);
  const dg = e.data_groups[COUNTY]['/']; const block = J(dg); const E = block.entities, R = block.relationships; const arr = (k) => [].concat(R[k] ?? []);
  const sales = arr('property_has_sales_history').map((r) => r.to); st.sales_before += sales.length;
  const isTps = (c) => E[c].source_http_request.url.includes('/TaxParcelSales/'); const pubs = sales.filter((c) => !isTps(c));
  if (RT && rt.length < RT && seen % Math.floor(total / RT) === 7) { writeFileSync(`${out}-roundtrip/${name}.zip`, storedZip(filesOf(e, block))); rt.push(`${name}\t${pcid}\t${dg}`); }
  if (pubs.length !== 1) { if (pubs.length > 1) throw new Error(`${name}: ${pubs.length} parcel-layer sales`); continue; }
  st.with_parcel_layer_sale++; const P = pubs[0], p = E[P]; const key = (x) => `${x.ownership_transfer_date}|${x.purchase_price_amount ?? ''}`;
  const sameDay = sales.filter((c) => c !== P && isTps(c) && E[c].ownership_transfer_date === p.ownership_transfer_date); const cand = sameDay.filter((c) => key(E[c]) === key(p));
  if (cand.length === 0) { if (sameDay.length) st.same_date_price_differs_left++; continue; }
  if (cand.length > 1) { st.ambiguous_several_same_date_same_price++; ambiguous.push(name); continue; }
  const T = cand[0]; st.duplicate_transfer++; if (p.purchase_price_amount == null) st.no_price_pairs++;
  const deedOf = (sale) => arr('sales_history_has_deed').filter((r) => r.from === sale).map((r) => r.to); const ref = (c) => `${noZero(E[c].book)}-${noZero(E[c].page)}`;
  const Dp = deedOf(P)[0] ?? null, Dt = deedOf(T)[0] ?? null;
  // remove the duplicate sale and everything that hangs only on it
  const drop = (k, pred) => { if (R[k] == null) return 0; const a = arr(k); const keep = a.filter((r) => !pred(r)); const n = a.length - keep.length; if (!n) return 0; if (keep.length) R[k] = Array.isArray(R[k]) ? keep : keep[0]; else delete R[k]; return n; };
  drop('property_has_sales_history', (r) => r.to === T); st.sales_removed++;
  st.buyer_links_removed += drop('sales_history_has_person', (r) => r.from === T) + drop('sales_history_has_company', (r) => r.from === T);
  drop('sales_history_has_deed', (r) => r.from === T);
  if (Dt && !Dp) { R.sales_history_has_deed = arr('sales_history_has_deed').concat({ from: P, to: Dt }); tally(st.deed, 'transfer deed attached (parcel layer had none)'); }
  else if (Dt && Dp && ref(Dt) === ref(Dp)) { tally(st.deed, 'same reference in both layers: parcel-layer deed kept'); st.sales_layer_deed_removed_same_reference++; }
  else if (Dt && Dp) { const elsewhere = arr('sales_history_has_deed').some((r) => r.from !== P && r.to !== Dp && E[r.to] && ref(r.to) === ref(Dp)) || arr('sales_history_has_deed').some((r) => r.from !== P && r.to === Dp);
    if (elsewhere) { drop('sales_history_has_deed', (r) => r.from === P && r.to === Dp); st.parcel_layer_deed_detached++; tally(st.deed, 'transfer deed attached; parcel-layer deed detached (it is the deed of another transfer)'); }
    else { st.parcel_layer_deed_kept_beside_transfer_deed++; tally(st.deed, 'transfer deed attached; parcel-layer deed kept (recorded nowhere else)'); }
    R.sales_history_has_deed = arr('sales_history_has_deed').concat({ from: P, to: Dt }); }
  else tally(st.deed, Dp ? 'sales layer has no deed reference: parcel-layer deed kept' : 'no deed in either layer');
  // drop entities no relationship names any more
  const used = new Set(); for (const v of Object.values(R)) for (const r of [].concat(v)) { used.add(r.from); used.add(r.to); }
  for (const c of Object.keys(E)) if (!used.has(c)) { const cls = E[c].ownership_transfer_date !== undefined ? 'sale' : (E[c].book !== undefined || E[c].page !== undefined || E[c].deed_type !== undefined) ? 'deed' : 'buyer'; if (cls === 'deed') st.deed_entities_removed++; else if (cls === 'buyer') st.buyer_entities_removed++; delete E[c]; }
  const files = filesOf(e, block); writeFileSync(`${out}/${name}.zip`, storedZip(files)); st.files += Object.keys(files).length; changed.push(`${name} ${pcid}`);
}
writeFileSync(`${out}/../changed.txt`, changed.join('\n') + '\n'); writeFileSync(`${out}/../ambiguous-left.txt`, ambiguous.join('\n') + (ambiguous.length ? '\n' : '')); if (RT) writeFileSync(`${out}/../roundtrip-expected.tsv`, rt.join('\n') + '\n');
console.log(JSON.stringify({ ...st, sales_after: st.sales_before - st.sales_removed, properties_rebuilt: changed.length, roundtrip_written: rt.length }, null, 1));
