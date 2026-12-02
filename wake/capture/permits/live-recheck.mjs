// Live re-check of 25 seeded random WRITTEN permits per new source (samples: work/recheck/sample-<src>.json, drawn
// with DuckDB reservoir sampling REPEATABLE(20261126)). Each permit is fetched live (ArcGIS: one query per permit by
// permit number; Holly Springs: re-downloaded monthly files in src/holly-springs-recheck), mapped with the same
// mapper the transform used, and compared field by field with the written record and the written property's PIN.
// Class of each difference: a = mapping bug (raw row unchanged but mapping differs from the written record),
// b = source changed since the fetch, c = permit no longer in the source.
import { readFileSync, writeFileSync, appendFileSync, createReadStream } from 'node:fs';
import { createGunzip } from 'node:zlib'; import { createInterface } from 'node:readline'; import { createHash } from 'node:crypto';
import { wakeCounty, raleighTrade, hollySprings, str } from './sources.mjs';
const TB = `${import.meta.dirname}/..`, RC = `${TB}/work/recheck`, FETCH_DAY = '2026-11-26';
const pinOf = new Map(readFileSync(`${TB}/work/full/manifest.ndjson`, 'utf8').split('\n').filter(Boolean).map((l) => { const m = JSON.parse(l); return [m.property_cid, m.pin]; }));
const FIELDS = ['request_identifier', 'permit_number', 'improvement_type', 'improvement_action', 'improvement_status', 'application_received_date', 'permit_issue_date', 'final_inspection_date', 'fee'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const receipts = [];
async function q(layer, where) {
  const u = new URL(`${layer}/query`); u.searchParams.set('where', where); u.searchParams.set('outFields', '*'); u.searchParams.set('returnGeometry', 'false'); u.searchParams.set('f', 'json');
  const at = new Date().toISOString(); const r = await fetch(u, { signal: AbortSignal.timeout(60000) }); const buf = Buffer.from(await r.arrayBuffer());
  receipts.push({ url: u.toString(), fetched_at: at, status: r.status, bytes: buf.length, sha256: createHash('sha256').update(buf).digest('hex') });
  await sleep(1000); const b = JSON.parse(buf.toString()); if (b.error) throw new Error(JSON.stringify(b.error)); return b.features.map((f) => f.attributes);
}
// written-record view of a mapper result (same rules as transform.mjs accept())
function asRecord(m) {
  const d = (x) => (x && x <= FETCH_DAY && x >= '1900-01-01' ? x : null);
  return { request_identifier: m.id, permit_number: m.number, improvement_type: m.type, improvement_action: m.action ?? null, improvement_status: m.status,
    application_received_date: d(m.applied), permit_issue_date: d(m.issued), final_inspection_date: d(m.finaled),
    fee: Number.isFinite(m.fee) && m.fee > 0 && Math.abs(Math.round(m.fee * 100) - m.fee * 100) < 1e-6 ? Math.round(m.fee * 100) / 100 : null, pin: m.pin };
}
const norm = (v) => (v === undefined ? null : v);
async function* gz(p) { for await (const l of createInterface({ input: createReadStream(p).pipe(createGunzip()) })) if (l) yield JSON.parse(l); }
async function fetchedRows(src, ids) { // raw rows as fetched on 2026-11-26 for the sampled ids
  const out = new Map(); const file = src === 'wake_county' ? 'wake-county' : 'raleigh-trade';
  for await (const r of gz(`${TB}/src/${file}/rows.ndjson.gz`)) { const a = r.attributes; const id = src === 'wake_county' ? a.PERMIT_NUMBER : `${a.permitnum}|${a.permittype}`; if (ids.has(id)) (out.get(id) ?? out.set(id, []).get(id)).push(r); }
  return out;
}
const result = {};
for (const src of (process.argv[2] ? process.argv[2].split(',') : ['wake_county', 'raleigh_trade', 'holly_springs'])) {
  const sample = JSON.parse(readFileSync(`${RC}/sample-${src}.json`, 'utf8'));
  const res = (result[src] = { sampled: sample.length, matched: 0, differences: { a_mapping_bug: [], b_source_changed: [], c_gone_from_source: [] } });
  let fetched = new Map(), liveHS = null, fetchedHS = null;
  if (src !== 'holly_springs') fetched = await fetchedRows(src, new Set(sample.map((s) => s.request_identifier)));
  else {
    const load = (p) => { const by = new Map(); for (const l of readFileSync(p, 'utf8').split('\n')) if (l) { const r = JSON.parse(l); const n = str(r.row['Permit Number']); if ([55470, 55581].includes(r.file_id) && n) (by.get(n) ?? by.set(n, []).get(n)).push(r); } return by; };
    liveHS = load(`${TB}/src/holly-springs-recheck/rows.ndjson`); fetchedHS = load(`${TB}/src/holly-springs/rows.ndjson`);
  }
  for (const w of sample) {
    const pin = pinOf.get(w.property_cid); const written = Object.fromEntries(FIELDS.map((k) => [k, norm(w[k])])); written.pin = pin;
    let live = [], before = [];
    if (src === 'wake_county') {
      live = (await q('https://services1.arcgis.com/a7CWfuGP5ZnLYE7I/arcgis/rest/services/BuildingPermits/FeatureServer/0', `PERMIT_NUMBER='${w.permit_number.replace(/'/g, "''")}'`)).map((a) => asRecord(wakeCounty(a, w.source_http_request ? JSON.parse(w.source_http_request).url : 'https://x/')));
      before = (fetched.get(w.request_identifier) ?? []).map((r) => asRecord(wakeCounty(r.attributes, r.request_url)));
    } else if (src === 'raleigh_trade') {
      const [num, type] = [w.permit_number, w.request_identifier.slice(w.permit_number.length + 1)];
      live = (await q('https://services.arcgis.com/v400IkDOw1ad7Yad/arcgis/rest/services/Permits_Other_Than_Buildings/FeatureServer/0', `permitnum='${num.replace(/'/g, "''")}' AND permittype='${type.replace(/'/g, "''")}'`)).map((a) => asRecord(raleighTrade(a, 'https://x/')));
      before = (fetched.get(w.request_identifier) ?? []).map((r) => asRecord(raleighTrade(r.attributes, r.request_url)));
    } else {
      const url = JSON.parse(w.source_http_request).url;
      const lr = liveHS.get(w.permit_number); if (lr) live = [asRecord(hollySprings(w.permit_number, lr, url))];
      const fr = fetchedHS.get(w.permit_number); if (fr) before = [asRecord(hollySprings(w.permit_number, fr, url))];
    }
    const cmp = (x) => FIELDS.concat('pin').filter((k) => norm(x[k]) !== norm(written[k]));
    // the row on this parcel (a permit number can sit on several parcels)
    const pick = (arr) => arr.find((x) => x.pin === pin) ?? arr[0];
    const b0 = pick(before), l0 = pick(live);
    const ex = { permit: w.request_identifier, pin };
    if (!b0 || cmp(b0).length) { res.differences.a_mapping_bug.push({ ...ex, fields: b0 ? cmp(b0) : ['fetched row not found'], written, remapped_fetched_row: b0 ?? null }); continue; }
    if (!l0) { res.differences.c_gone_from_source.push(ex); continue; }
    const diff = cmp(l0);
    if (!diff.length) { res.matched++; continue; }
    res.differences.b_source_changed.push({ ...ex, fields: Object.fromEntries(diff.map((k) => [k, { written: written[k], live: l0[k] }])) });
  }
  res.counts = Object.fromEntries(Object.entries(res.differences).map(([k, v]) => [k, v.length]));
}
const hsRec = readFileSync(`${TB}/src/holly-springs-recheck/receipts.ndjson`, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const out = { seed: 20261126, sampling: 'DuckDB reservoir(25 rows) REPEATABLE(20261126) over written property_improvement rows of each source (work/full/tables)', checked_at: new Date().toISOString(),
  egress: 'US VPN (user-enabled); ArcGIS Online and Holly Springs need no US egress', fields_compared: FIELDS.concat('pin (property)'),
  note: 'Descriptions, valuation, square feet and contractor/owner fields are not mapped (no lexicon field / decision) and are not compared.',
  per_source: result, receipts: { arcgis_queries: receipts, holly_springs_files: hsRec } };
writeFileSync(process.argv[3] ?? `${RC}/live-recheck.json`, JSON.stringify(out, null, 1));
console.log(JSON.stringify(Object.fromEntries(Object.entries(result).map(([k, v]) => [k, { sampled: v.sampled, matched: v.matched, ...v.counts }]))));
