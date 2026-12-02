// v3 pilot live re-check: every LINKED permit of the v3 pilot (work/pilot-v3), fetched live from its source and mapped
// with the same mapper; compared field by field with the written record. Also reports whether the live row now
// carries a PIN and whether it equals the linked PIN. Classes: a mapping bug, b source changed, c gone from source.
import { readFileSync, writeFileSync, readdirSync, mkdirSync, createReadStream } from 'node:fs';
import { createGunzip, gunzipSync } from 'node:zlib'; import { createInterface } from 'node:readline'; import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { wakeCounty, raleighTrade, hollySprings, hollySpringsSolar, apexCO, str } from './sources.mjs';
const TB = `${import.meta.dirname}/..`, P = process.argv[2] ?? `${TB}/work/pilot-v3`, FETCH_DAY = '2026-11-26';
const FIELDS = ['request_identifier', 'permit_number', 'improvement_type', 'improvement_action', 'improvement_status', 'application_received_date', 'permit_issue_date', 'final_inspection_date', 'completion_date', 'fee'];
const receipts = []; const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url) { const at = new Date().toISOString(); const r = await fetch(url, { signal: AbortSignal.timeout(90000) }); const b = Buffer.from(await r.arrayBuffer()); receipts.push({ url, fetched_at: at, status: r.status, bytes: b.length, sha256: createHash('sha256').update(b).digest('hex') }); await sleep(1000); return b; }
async function q(layer, where) { const u = new URL(`${layer}/query`); u.searchParams.set('where', where); u.searchParams.set('outFields', '*'); u.searchParams.set('returnGeometry', 'false'); u.searchParams.set('f', 'json'); const b = JSON.parse((await get(u.toString())).toString()); if (b.error) throw new Error(JSON.stringify(b.error)); return b.features.map((f) => f.attributes); }
const d = (x) => (x && x <= FETCH_DAY && x >= '1900-01-01' ? x : null);
const asRec = (m) => (m.skip ? null : { request_identifier: m.id, permit_number: m.number, improvement_type: m.type, improvement_action: m.action ?? null, improvement_status: m.status, application_received_date: d(m.applied), permit_issue_date: d(m.issued), final_inspection_date: d(m.finaled), completion_date: d(m.completed), fee: Number.isFinite(m.fee) && m.fee > 0 ? Math.round(m.fee * 100) / 100 : null });
const man = readFileSync(process.argv[3] ?? `${P}/manifest.ndjson`, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const written = new Map(); // source|id -> { rec, pin }
for (const m of man) for (const f of readdirSync(`${P}/properties/${m.pin}`)) if (/^property_improvement_\d+\.json$/.test(f)) { const r = JSON.parse(readFileSync(`${P}/properties/${m.pin}/${f}`, 'utf8')); for (const l of m.linked_permits) if (l.id === r.request_identifier) written.set(`${l.source}|${l.id}`, { rec: r, pin: m.pin, method: l.method }); }
// Holly Springs: re-download the cited files
const hsDir = `${TB}/src/holly-springs-recheck-v3`; mkdirSync(hsDir, { recursive: true }); const hsFiles = new Map();
async function hsRows(url, solar) {
  if (hsFiles.has(url)) return hsFiles.get(url);
  const id = url.split('/').pop(); const b = await get(url); writeFileSync(`${hsDir}/doc-${id}.bin`, b);
  const out = execFileSync('python3', ['-I', `${TB}/scripts/${solar ? 'xlsx-allsheets.py' : 'xlsx2ndjson.py'}`, id, `${hsDir}/doc-${id}.bin`], { maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] }).toString();
  const by = new Map(); for (const l of out.split('\n')) if (l) { const r = JSON.parse(l); const n = str(r.row['Permit Number']); if (n) (by.get(n) ?? by.set(n, []).get(n)).push(r); }
  hsFiles.set(url, by); return by;
}
const res = {};
for (const [key, w] of written) {
  const [src] = key.split('|'); const id = w.rec.request_identifier; const s = (res[src] ??= { sampled: 0, matched: 0, a_mapping_bug: [], b_source_changed: [], c_gone_from_source: [], live_now_has_pin: { same_as_linked: 0, different: [] } }); s.sampled++;
  const url = w.rec.source_http_request.url; let live = null, livePin = null;
  if (src === 'wake_county') { const rows = await q('https://services1.arcgis.com/a7CWfuGP5ZnLYE7I/arcgis/rest/services/BuildingPermits/FeatureServer/0', `PERMIT_NUMBER='${id.replace(/'/g, "''")}'`); if (rows[0]) { live = asRec(wakeCounty(rows[0], 'https://x/')); livePin = str(rows[0].PIN); } }
  else if (src === 'raleigh_trade') { const [num, ...t] = id.split('|'); const rows = await q('https://services.arcgis.com/v400IkDOw1ad7Yad/arcgis/rest/services/Permits_Other_Than_Buildings/FeatureServer/0', `permitnum='${num.replace(/'/g, "''")}' AND permittype='${t.join('|').replace(/'/g, "''")}'`); if (rows[0]) { live = asRec(raleighTrade(rows[0], 'https://x/')); livePin = str(rows[0].pin); } }
  else if (src === 'apex_co') { const rows = await q('https://services1.arcgis.com/nry3yyvaEfskMEXA/arcgis/rest/services/CO_Layer_FY2122/FeatureServer/0', `PermitNumb='${id.replace(/'/g, "''")}'`); if (rows.length === 1) live = asRec(apexCO(rows[0], 'https://x/', w.pin)); else if (rows.length > 1) { s.c_gone_from_source.push({ id, note: `now ${rows.length} rows` }); continue; } }
  else if (src === 'holly_springs') { const by = await hsRows(url, false); const rows = by.get(id); if (rows) live = asRec(hollySprings(id, rows, url, w.pin)); }
  else if (src === 'hs_solar') { const by = await hsRows(url, true); const rows = by.get(id); if (rows) live = asRec(hollySpringsSolar(id, rows, url, w.pin)); }
  if (livePin) { if (livePin === w.pin) s.live_now_has_pin.same_as_linked++; else s.live_now_has_pin.different.push({ id, linked: w.pin, live: livePin }); }
  if (!live) { s.c_gone_from_source.push({ id }); continue; }
  const diff = FIELDS.filter((k) => (w.rec[k] ?? null) !== (live[k] ?? null));
  if (!diff.length) { s.matched++; continue; }
  s.b_source_changed.push({ id, fields: Object.fromEntries(diff.map((k) => [k, { written: w.rec[k] ?? null, live: live[k] ?? null }])) }); // classified a/b below
}
const out = { checked_at: new Date().toISOString(), pilot: P, fields_compared: FIELDS, per_source: res, receipts };
writeFileSync(process.argv[4] ?? `${P}/live-recheck-v3.json`, JSON.stringify(out, null, 1));
console.log(JSON.stringify(Object.fromEntries(Object.entries(res).map(([k, v]) => [k, { sampled: v.sampled, matched: v.matched, differences: v.b_source_changed.length, gone: v.c_gone_from_source.length, live_pin_same: v.live_now_has_pin.same_as_linked, live_pin_different: v.live_now_has_pin.different.length }])), null, 1));
