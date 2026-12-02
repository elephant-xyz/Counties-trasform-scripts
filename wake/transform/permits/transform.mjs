#!/usr/bin/env node
// Wake County, NC property_improvement superset (Track B): every published Raleigh + Cary permit UNCHANGED (rebuilt
// byte for byte from the published archive) plus Wake County, Raleigh trade, Holly Springs, Apex CO and (v4) Garner permits.
//
// Usage:
//   node transform.mjs plan  <out-dir>                 -> plan.json, new-pins.txt (PINs needing a Seed from the county archive)
//   node transform.mjs write <out-dir> [--pilot 25]    -> <out-dir>/properties/<PIN>/*.json, report.json, skipped.ndjson.gz
// Seeds for PINs not in the published permit archive are read from work/seed-cache (fetch-seeds.mjs).
import { createReadStream, readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { createGunzip, gzipSync, gunzipSync } from 'node:zlib';
import { createInterface } from 'node:readline';
import { createHash } from 'node:crypto';
import { loadCar, properties, seedFiles, piPermits, SEED, PI } from './published-pi.mjs';
import { writeProperty } from './writer.mjs';
import { wakeCounty, raleighTrade, hollySprings, hollySpringsSolar, apexCO, caryRow, raleighBuildingRow, str } from './sources.mjs';
import { base32 } from './carlib.mjs';

const HERE = import.meta.dirname, TB = `${HERE}/..`;
const PUB_CAR = `${TB}/work/published/wake-pi-published.car`, PUB_ROOT = 'baguqeerabnot7s7vgbczw6roegjigb72to3u6hr7r3g3b6rhrueumbtsvpqa';
const CT = `${TB}/work/published/county-tables`, SEED_CACHE = `${TB}/work/seed-cache`;
const FETCH_DAY = '2026-11-26';
const [mode, out, ...rest] = process.argv.slice(2);
const pilot = rest.includes('--pilot') ? Number(rest[rest.indexOf('--pilot') + 1]) : null;
const pilotLinked = rest.includes('--pilot-linked');
// v4: Town of Garner permits (scripts/garner-build.py -> garner/permits.ndjson; linked by address, manual PDF export)
const GARNER = rest.includes('--garner') ? rest[rest.indexOf('--garner') + 1] : null;
// v5: older Holly Springs monthly reports (scripts/hs-older-build.py -> holly-springs/candidates.ndjson + parsed/rows.ndjson)
const HS_OLDER = rest.includes('--hs-older') ? rest[rest.indexOf('--hs-older') + 1] : null;
// v5: Town of Cary permit numbers not yet published (scripts/cary-build.py -> cary/candidates.ndjson)
const CARY = rest.includes('--cary') ? rest[rest.indexOf('--cary') + 1] : null;
// v5: Wake County permits whose PIN is not a current parcel, relinked under the strict rule (scripts/wake-repin-build.py)
// v5: City of Raleigh building permits not yet published (scripts/raleigh-build.py -> raleigh-xlsx/candidates.ndjson)
const RALEIGH_B = rest.includes('--raleigh-building') ? rest[rest.indexOf('--raleigh-building') + 1] : null;
// v6: candidate files already mapped and linked (scripts/esuite-build.py, scripts/energov-build.py)
const ESUITE = rest.includes('--esuite') ? rest[rest.indexOf('--esuite') + 1] : null;
const ENERGOV = rest.includes('--energov') ? rest[rest.indexOf('--energov') + 1] : null;
// v9: Holly Springs Dec 2023-Nov 2024 monthly files (scripts/hs-v9-build.py -> holly-springs-v9/); same mapper and rule as --hs-older
const HS_V9 = rest.includes('--hs-v9') ? rest[rest.indexOf('--hs-v9') + 1] : null;
// v9: archived/live-export Cary permit-applications + permit-inspections and Morrisville tom_permit_data (scripts/archive-build.py; decision D21)
const ARCHIVE = rest.includes('--archive') ? rest[rest.indexOf('--archive') + 1].split(',') : [];
// v10: generic premapped candidate files, each "file:source:jurisdiction:authority" (scripts/v10-candidates.py)
// v11 (D34): unit-addressed permits also linked to the named condo/townhouse unit's own county property (scripts/build-units.py)
const UNITS = rest.includes('--units') ? ndjsonSync(rest[rest.indexOf('--units') + 1]) : [];
// v12: approved parcel overrides for rows whose own PIN is retired/missing ({src: {id|number: {pin, method}}}), and county-superset parcels
// missing from the published parcel table (ndjson {pin, property_cid, cache}: cache = unit-cache-format JSON from the superset tables)
const RELINK = rest.includes('--relink') ? JSON.parse(readFileSync(rest[rest.indexOf('--relink') + 1], 'utf8')) : {};
const EXTRA = new Map(rest.includes('--extra-parcels') ? ndjsonSync(rest[rest.indexOf('--extra-parcels') + 1]).map((x) => [x.pin, x]) : []);
const relinkStats = {};
const UNIT_CACHE = rest.includes('--unit-cache') ? rest[rest.indexOf('--unit-cache') + 1] : 'v11/unit-cache';
function ndjsonSync(p) { return readFileSync(p, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); }
const PREMAPPED = rest.includes('--premapped') ? rest[rest.indexOf('--premapped') + 1].split(',').map((x) => x.split(':')) : [];
const REPIN = rest.includes('--wake-repin') ? JSON.parse(readFileSync(rest[rest.indexOf('--wake-repin') + 1], 'utf8')) : {};
const pilotSources = rest.includes('--pilot-sources') ? new Set(rest[rest.indexOf('--pilot-sources') + 1].split(',')) : null;
// v3: parcel links for permits without a PIN (scripts/links-v3.mjs; STRICT rule, approved 2026-11-26)
const LINKS = rest.includes('--links') ? JSON.parse(readFileSync(rest[rest.indexOf('--links') + 1], 'utf8')) : {};
const linkKey = (src, m) => (src === 'raleigh_trade' ? m.id : m.number);
const linkMethods = {}; const linkRows = [];
if (!['plan', 'write'].includes(mode) || !out) { console.error('usage: transform.mjs plan|write <out-dir> [--pilot N]'); process.exit(1); }

export const canon = (v) => (Array.isArray(v) ? '[' + v.map(canon).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}' : JSON.stringify(v));
export const cidOf = (obj) => 'b' + base32(Buffer.concat([Buffer.from([0x01, 0xa9, 0x02, 0x12, 0x20]), createHash('sha256').update(canon(obj)).digest()]));
const ndjson = (p) => readFileSync(p, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
async function* gzRows(p) { for await (const l of createInterface({ input: createReadStream(p).pipe(createGunzip()), crlfDelay: Infinity })) if (l) yield JSON.parse(l); }
const tally = (o, k, n = 1) => { o[k] = (o[k] ?? 0) + n; };

// ---- County group (published): PIN -> property_cid, parcel row ----
const parcelByPin = new Map();
for (const r of ndjson(`${CT}/parcel.ndjson`)) parcelByPin.set(r.parcel_identifier, r);
for (const [pin, x] of EXTRA) { if (parcelByPin.has(pin)) throw new Error(`extra parcel ${pin} already in the parcel table`); const c = JSON.parse(readFileSync(x.cache, 'utf8')); parcelByPin.set(pin, { ...c.parcel, property_cid: x.property_cid, _extra: true }); }
console.error('county parcels', parcelByPin.size, 'extra (superset)', EXTRA.size);

// ---- Published permits ----
const pub = loadCar(PUB_CAR);
const published = new Map(); // pin -> { seed, property, permits:[{cid, record}] }
const pubKeys = new Map(); // permit number -> [{ pin, issued, auth }] (diagnostics: number collisions with the published permits)
let pubCount = 0;
for (const p of properties(pub, PUB_ROOT)) {
  const s = seedFiles(pub, p.groups[SEED]); const pi = piPermits(pub, p.groups[PI]);
  if (published.has(s.pin)) throw new Error(`published PIN ${s.pin} twice`);
  published.set(s.pin, { seedFiles: s.files, property: pi.property, propertyCid: p.property_cid, permits: pi.permits });
  for (const x of pi.permits) { pubCount++; const auth = x.record.source_http_request.url.includes('townofcary') ? 'cary' : 'raleigh_building'; const k = x.record.permit_number; (pubKeys.get(k) ?? pubKeys.set(k, []).get(k)).push({ pin: s.pin, issued: x.record.permit_issue_date ?? null, auth }); }
}
pub.clear();
console.error('published properties', published.size, 'permits', pubCount);

// ---- New sources ----
const stats = {}; const skipped = []; const cand = new Map(); // pin -> [{source, rec, sortKey}]
const seen = new Map(); // authority|number|pin -> first id
const coverage = {}; const unmappedTypes = {}; const diag = {};
const S = (src) => (stats[src] ??= { rows: 0, permits_considered: 0, written: 0, skipped: {} });
const skip = (src, reason, info, n = 1) => { tally(S(src).skipped, reason, n); if (skipped.length < 2e6) skipped.push({ source: src, reason, ...info }); };
const futureNull = (d) => (d && d > FETCH_DAY ? null : d);
let futureDates = 0, placeholderDates = 0; // 1899-12-30 is a zero-date placeholder in the Raleigh trade layer
function accept(src, m, raw) {
  const st = S(src); st.permits_considered++;
  if (m.skip) return skip(src, m.skip, raw);
  if (m.unmappedType) tally(unmappedTypes, `${src}: ${m.unmappedType}`);
  let method = 'pin_in_source';
  if (!m.pin && (src === 'wake_county' || src === 'raleigh_trade')) { const L = LINKS[src]?.[linkKey(src, m)]; if (L) { m.pin = L.pin; m.linked = true; } }
  if (m.linked) method = m.method ?? LINKS[src]?.[linkKey(src, m)]?.method ?? (() => { throw new Error(`no link method for ${src} ${m.number}`); })();
  // v12: keep v11's placement when the PIN is a new superset parcel (superset rule)
  if (src === 'wake_county' && m.pin && (!parcelByPin.has(m.pin) || parcelByPin.get(m.pin)._extra) && REPIN[m.number]) { m.pin = REPIN[m.number].pin; m.linked = true; m.method = REPIN[m.number].method; method = m.method; }
  { const RL = RELINK[src]?.[m.id] ?? RELINK[src]?.[m.number]; if (RL && (!m.pin || !parcelByPin.has(m.pin))) { m.pin = RL.pin; m.linked = true; m.method = RL.method; method = m.method; tally(relinkStats, src); } }
  const pin = m.pin;
  if (!pin) return skip(src, 'no_pin', { permit: m.number, jurisdiction: m.jurisdiction });
  if (!/^\d{10}$/.test(pin)) return skip(src, 'malformed_pin', { permit: m.number, pin });
  if (!parcelByPin.has(pin)) return skip(src, 'pin_not_a_wake_county_parcel', { permit: m.number, pin, jurisdiction: m.jurisdiction });
  // dedupe 1: against the published permits. A permit is the same permit only within one issuing permit series
  // (authority + series): the new series (Wake County, Raleigh trade layer, Holly Springs) are disjoint from the published
  // Raleigh building layer and Cary, so a number collision is counted as a diagnostic, not dropped.
  const coll = pubKeys.get(m.number);
  if (coll) { const d = (diag[src] ??= { number_collisions: 0, same_parcel: 0, same_parcel_same_issue_day: 0 }); d.number_collisions++; const sp = coll.filter((c) => c.pin === pin); if (sp.length) d.same_parcel++; if (sp.some((c) => c.issued && c.issued === m.issued)) d.same_parcel_same_issue_day++; }
  // dedupe 2: within and across new sources: same authority + permit number + parcel
  const key = `${m.authority}|${m.id}|${pin}`;
  if (seen.has(key)) return skip(src, 'duplicate_row_same_permit_same_parcel', { permit: m.number, pin });
  seen.set(key, true);
  const dates = {}; for (const k of ['applied', 'issued', 'finaled']) { let d = futureNull(m[k]); if (m[k] && !d) futureDates++; if (d && d < '1900-01-01') { placeholderDates++; d = null; } dates[k] = d; }
  const record = {
    source_http_request: m.request, request_identifier: m.id, permit_number: m.number, improvement_type: m.type, improvement_status: m.status,
    ...(m.action ? { improvement_action: m.action } : {}), completion_date: m.completed && m.completed <= FETCH_DAY ? m.completed : null, contractor_type: null, permit_required: true,
    ...(dates.applied ? { application_received_date: dates.applied } : {}), ...(dates.issued ? { permit_issue_date: dates.issued } : {}),
    ...(dates.finaled ? { final_inspection_date: dates.finaled } : {}),
    // a source amount such as 227.20000000000002 is a float artefact of 227.20: written rounded to the cent
    ...(Number.isFinite(m.fee) && m.fee > 0 && Math.abs(Math.round(m.fee * 100) - m.fee * 100) < 1e-6 ? { fee: Math.round(m.fee * 100) / 100 } : {}),
  };
  (cand.get(pin) ?? cand.set(pin, []).get(pin)).push({ source: src, method, record, sort: `${record.permit_issue_date ?? record.application_received_date ?? ''}|${record.request_identifier}` });
  st.written++; const c = (coverage[m.jurisdiction] ??= {}); tally(c, src);
  tally((linkMethods[src] ??= {}), method); if (method !== 'pin_in_source') linkRows.push({ source: src, permit: m.id, pin, method });
}

for await (const r of gzRows(`${TB}/src/wake-county/rows.ndjson.gz`)) { S('wake_county').rows++; accept('wake_county', wakeCounty(r.attributes, r.request_url), { oid: r.attributes.OBJECTID }); }
console.error('wake county done');
for await (const r of gzRows(`${TB}/src/raleigh-trade/rows.ndjson.gz`)) {
  S('raleigh_trade').rows++; const a = r.attributes;
  const cl = str(a.countylocation); if (cl && !/^(WAKE|WAK|WC)$/i.test(cl)) { S('raleigh_trade').permits_considered++; skip('raleigh_trade', 'outside_wake_county_per_source', { permit: a.permitnum, countylocation: cl }); continue; }
  accept('raleigh_trade', raleighTrade(a, r.request_url), { oid: a.OBJECTID });
}
console.error('raleigh trade done');
{ // Holly Springs: rows grouped by permit number over all monthly files
  const rec = ndjson(`${TB}/src/holly-springs/receipts.ndjson`); const urlOf = new Map(rec.map((r) => [r.id, r.url]));
  const by = new Map();
  for (const r of ndjson(`${TB}/src/holly-springs/rows.ndjson`)) { S('holly_springs').rows++; const n = str(r.row['Permit Number']); if (!n) { S('holly_springs').permits_considered++; skip('holly_springs', 'no_permit_number', { file: r.file_id, row: r.sheet_row }); continue; } (by.get(n) ?? by.set(n, []).get(n)).push(r); }
  for (const [n, rows] of by) {
    const withPin = rows.filter((r) => /^\d{10}$/.test(str(r.row.Location) ?? '')).map((r) => r.file_id).sort();
    const fileId = withPin[0] ?? rows[0].file_id;
    // v2 (2026-11-26): every field comes from the rows of the file the record cites (the earliest monthly file that
    // carries the PIN), not from the earliest file overall; v1 took Date Issued from an earlier, PIN-less listing.
    const cited = rows.filter((r) => r.file_id === fileId);
    accept('holly_springs', hollySprings(n, cited, urlOf.get(fileId), withPin.length ? null : LINKS.holly_springs?.[n]?.pin ?? null), { permit: n, file: fileId });
  }
  // v3: yearly solar workbooks (address only), deduped against the monthly reports by permit number
  if (LINKS.hs_solar) {
    const sb = new Map();
    for (const r of ndjson(`${TB}/src/holly-springs/solar-rows.ndjson`)) { const n = str(r.row['Permit Number']); if (!n || !/^PR/.test(n)) continue; (sb.get(n) ?? sb.set(n, []).get(n)).push(r); }
    for (const [n, rows] of sb) {
      S('hs_solar').rows += rows.length;
      if (by.has(n)) { S('hs_solar').permits_considered++; skip('hs_solar', 'duplicate_of_monthly_report', { permit: n }); continue; }
      const fileId = Math.min(...rows.map((r) => r.file_id)); const cited = rows.filter((r) => r.file_id === fileId);
      accept('hs_solar', hollySpringsSolar(n, cited, urlOf.get(fileId), LINKS.hs_solar[n]?.pin ?? null), { permit: n, file: fileId });
    }
  }
}
console.error('holly springs done');
if (LINKS.apex_co) { // v3: Apex certificates of occupancy (CO_Layer_FY2122), linked by address + point
  const rec = ndjson(`${TB}/src/apex-co/receipts.ndjson`); const rows = [];
  for (const r of rec) { const body = JSON.parse(gunzipSync(readFileSync(`${TB}/src/apex-co/${String(r.page).padStart(5, '0')}.json.gz`)).toString('utf8')); for (const f of body.features) rows.push({ a: f.attributes, url: r.url }); }
  const cnt = new Map(); for (const { a } of rows) { const n = str(a.PermitNumb); cnt.set(n, (cnt.get(n) ?? 0) + 1); }
  for (const { a, url } of rows) {
    S('apex_co').rows++; const n = str(a.PermitNumb);
    if (n && cnt.get(n) > 1) { S('apex_co').permits_considered++; skip('apex_co', 'permit_number_on_several_rows', { permit: n, fid: a.FID }); continue; }
    accept('apex_co', apexCO(a, url, n ? LINKS.apex_co[n]?.pin ?? null : null), { fid: a.FID });
  }
}
console.error('apex done');
if (GARNER) { // v4: Garner (address-linked in garner-build.py; deduped there against Wake County permits on the same parcel)
  for (const g of ndjson(GARNER)) {
    S('garner').rows++;
    accept('garner', { pin: g.pin, number: g.number, id: g.number, request: g.request, type: g.type, action: g.action, status: g.status, applied: g.applied, issued: g.issued, finaled: null, fee: null, jurisdiction: 'Garner', authority: 'garner', linked: true, method: g.method }, { permit: g.number });
  }
  console.error('garner done');
}
for (const [HSDIR, HSSRC] of [[HS_OLDER, 'hs_older'], [HS_V9, 'hs_v9']]) if (HSDIR) {
  const rowsBy = new Map();
  for (const r of ndjson(`${HSDIR}/parsed/rows.ndjson`)) { const n = str(r.row['Permit Number']); if (!n) continue; const k = `${n}|${r.file_id}`; (rowsBy.get(k) ?? rowsBy.set(k, []).get(k)).push(r); }
  for (const c of ndjson(`${HSDIR}/candidates.ndjson`)) {
    const cited = rowsBy.get(`${c.number}|${c.file_id}`); S(HSSRC).rows += cited.length;
    const m = hollySprings(c.number, cited, c.url, c.pin); if (!m.skip) m.method = c.method;
    accept(HSSRC, m, { permit: c.number, file: c.file_id });
  }
  console.error(`${HSSRC} done`);
}
if (false) { // v5 (now handled by the loop above): permit numbers not in v4, each citing the earliest older monthly file that lists it; existing hollySprings() mapper
  const rowsBy = new Map();
  for (const r of ndjson(`${HS_OLDER}/parsed/rows.ndjson`)) { const n = str(r.row['Permit Number']); if (!n) continue; const k = `${n}|${r.file_id}`; (rowsBy.get(k) ?? rowsBy.set(k, []).get(k)).push(r); }
  for (const c of ndjson(`${HS_OLDER}/candidates.ndjson`)) {
    const cited = rowsBy.get(`${c.number}|${c.file_id}`); S('hs_older').rows += cited.length;
    const m = hollySprings(c.number, cited, c.url, c.pin); if (!m.skip) m.method = c.method;
    accept('hs_older', m, { permit: c.number, file: c.file_id });
  }
  console.error('holly springs older done');
}
if (CARY) {
  for (const c of ndjson(CARY)) { S('cary_new').rows++; const m = caryRow(c); if (m.method === 'pin_in_source') { m.linked = false; delete m.method; } accept('cary_new', m, { permit: c.number }); }
  console.error('cary done');
}
if (RALEIGH_B) {
  for (const c of ndjson(RALEIGH_B)) { S('raleigh_building_new').rows++; const m = raleighBuildingRow(c); if (m.method === 'pin_in_source') { m.linked = false; delete m.method; } accept('raleigh_building_new', m, { permit: c.number }); }
  console.error('raleigh building done');
}
const premapped = (src, c, jurisdiction, authority) => ({ pin: c.pin, number: c.number, id: c.id ?? c.number, completed: c.completed ?? null, request: c.request, type: c.type ?? null, action: c.action ?? null,
  status: c.status ?? null, applied: c.applied ?? null, issued: c.issued ?? null, finaled: c.finaled ?? null, fee: null, jurisdiction, authority,
  ...(c.method === 'pin_in_source' ? {} : { linked: true, method: c.method }) });
if (ESUITE) { for (const c of ndjson(ESUITE)) { const src = `esuite_${c.site}`; S(src).rows++; accept(src, premapped(src, c, c.town, `esuite_${c.site}`), { permit: c.number }); } console.error('esuite done'); }
const ARCH_SRC = { cary_archive: ['Cary', 'cary'], cary_live_export: ['Cary', 'cary'], cary_inspections_archive: ['Cary', 'cary'], cary_inspections_live_export: ['Cary', 'cary'],
  morrisville_archive: ['Morrisville', 'morrisville'], morrisville_live_export: ['Morrisville', 'morrisville'] };
for (const f of ARCHIVE) { for (const c of ndjson(f)) { const [jur, auth] = ARCH_SRC[c.source]; S(c.source).rows++; const m = premapped(c.source, c, jur, auth);
  m.completed = c.completed ?? null; if (!m.finaled && c.final_inspection) m.finaled = c.final_inspection; accept(c.source, m, { permit: c.number }); } console.error(`archive ${f} done`); }
for (const [f, src, jur, auth] of PREMAPPED) { for (const c of ndjson(f)) { S(src).rows++; accept(src, premapped(src, c, jur, auth), { permit: c.number }); } console.error(`premapped ${src} done`); }
if (ENERGOV) { for (const c of ndjson(ENERGOV)) { S('wake_county_portal').rows++; accept('wake_county_portal', premapped('wake_county_portal', c, 'Wake County', 'wake_county_portal'), { permit: c.number }); } console.error('county portal done'); }

// ---- Assemble ----
const allPins = new Set([...published.keys(), ...cand.keys()]);
const newPins = [...cand.keys()].filter((p) => !published.has(p)).sort();
const plan = { published_properties: published.size, published_permits: pubCount, new_permits: [...cand.values()].reduce((s, v) => s + v.length, 0), properties_with_new_permits: cand.size, existing_properties_gaining_permits: cand.size - newPins.length, new_properties: newPins.length, total_properties: allPins.size, stats, coverage, unmapped_types: unmappedTypes, published_number_collisions: diag, link_methods: linkMethods, dates_after_fetch_day_not_written: futureDates, placeholder_dates_before_1900_not_written: placeholderDates };
mkdirSync(out, { recursive: true });
if (mode === 'plan') {
  writeFileSync(`${out}/plan.json`, JSON.stringify(plan, null, 1));
  writeFileSync(`${out}/new-pins.txt`, newPins.map((p) => `${p} ${parcelByPin.get(p).property_cid}`).join('\n') + '\n');
  writeFileSync(`${out}/skipped.ndjson.gz`, gzipSync(skipped.map((x) => JSON.stringify(x)).join('\n') + '\n'));
  console.log(JSON.stringify(plan, null, 1));
  process.exit(0);
}

// County property.json (County group) and Seed for new PINs, each verified by CID
const propByCid = new Map(); for (const r of ndjson(`${CT}/property.ndjson`)) propByCid.set(r.cid, r);
const php = new Map(); for (const r of ndjson(`${CT}/property_has_parcel.ndjson`)) php.set(r.property_cid, r.from_cid);
const DROP = new Set(['cid', 'property_cid', 'data_group_cid']);
const fromTable = (row) => { const o = {}; for (const [k, v] of Object.entries(row)) { if (DROP.has(k) || k.endsWith('_cid') || v === null) continue; o[k] = k === 'source_http_request' ? JSON.parse(v) : v; } return o; };
function newSeed(pin) {
  if (EXTRA.has(pin)) return newSeedUnit({ unit_cid: EXTRA.get(pin).property_cid, reid: pin, cache: EXTRA.get(pin).cache });
  const prow = parcelByPin.get(pin); const propertyCid = prow.property_cid;
  const parcel = fromTable(prow); if (cidOf(parcel) !== prow.cid) throw new Error(`parcel ${pin}: CID mismatch`);
  const f = `${SEED_CACHE}/${pin}.json`; if (!existsSync(f)) throw new Error(`no cached Seed address for ${pin}`);
  const c = JSON.parse(readFileSync(f, 'utf8')); const address = c.address;
  if (cidOf(address) !== c.address_cid) throw new Error(`address ${pin}: CID mismatch`);
  const rel = { from: { '/': c.address_cid }, to: { '/': prow.cid } }; const relCid = cidOf(rel);
  const root = { label: 'Seed', relationships: { address_has_parcel: { '/': relCid } } };
  if (cidOf(root) !== propertyCid) throw new Error(`Seed ${pin}: rebuilt root ${cidOf(root)} is not the property CID ${propertyCid}`);
  const propCid = php.get(propertyCid); const prow2 = propByCid.get(propCid); let property = fromTable(prow2);
  // the county transform writes property_legal_description_text even when PROPDESC is empty (null): try that form too
  if (cidOf(property) !== propCid && prow2.property_legal_description_text === null) property = { ...property, property_legal_description_text: null };
  if (cidOf(property) !== propCid) {
    const pf = `${TB}/work/property-cache/${pin}.json`;
    if (!existsSync(pf)) throw new Error(`property ${pin}: CID mismatch and no cached block`);
    property = JSON.parse(readFileSync(pf, 'utf8')).property; if (cidOf(property) !== propCid) throw new Error(`property ${pin}: cached block CID mismatch`);
  }
  const link = (f2) => ({ '/': `./${f2}` });
  return { propertyCid, property, seedFiles: { 'address.json': address, 'parcel.json': parcel, 'relationship_address_parcel.json': { from: link('address.json'), to: link('parcel.json') }, [`${SEED}.json`]: { label: 'Seed', relationships: { address_has_parcel: link('relationship_address_parcel.json') } } } };
}

function newSeedUnit(u) { // unit property from the county superset tables; every block checked by CID
  const c = JSON.parse(readFileSync(u.cache ?? `${TB}/${UNIT_CACHE}/${u.unit_cid}.json`, 'utf8'));
  const parcel = fromTable(c.parcel); if (cidOf(parcel) !== c.parcel.cid) throw new Error(`unit ${u.reid}: parcel CID mismatch`);
  const address = fromTable(c.address); if (cidOf(address) !== c.address.cid) throw new Error(`unit ${u.reid}: address CID mismatch`);
  const rel = { from: { '/': c.address.cid }, to: { '/': c.parcel.cid } };
  const root = { label: 'Seed', relationships: { address_has_parcel: { '/': cidOf(rel) } } };
  if (cidOf(root) !== u.unit_cid) throw new Error(`unit ${u.reid}: rebuilt root ${cidOf(root)} is not the property CID ${u.unit_cid}`);
  let property = fromTable(c.property); const propCid = c.property.cid;
  if (cidOf(property) !== propCid && c.property.property_legal_description_text === null) property = { ...property, property_legal_description_text: null };
  if (cidOf(property) !== propCid) throw new Error(`unit ${u.reid}: property CID mismatch`);
  const link = (f2) => ({ '/': `./${f2}` });
  return { propertyCid: u.unit_cid, property, seedFiles: { 'address.json': address, 'parcel.json': parcel, 'relationship_address_parcel.json': { from: link('address.json'), to: link('parcel.json') }, [`${SEED}.json`]: { label: 'Seed', relationships: { address_has_parcel: link('relationship_address_parcel.json') } } } };
}
const unitsByPin = new Map(); for (const u of UNITS) (unitsByPin.get(u.pin) ?? unitsByPin.set(u.pin, []).get(u.pin)).push(u);
const unitStats = { units_written: 0, unit_permit_links: 0, ambiguous_numbers_skipped: 0, numbers_not_on_complex: 0, units_without_match: 0 };
let pins = [...allPins].sort();
if (pilot) { // ~N permits per new source, varied by type/status/jurisdiction; whole properties (all published permits kept)
  const pick = new Set(); const per = {};
  for (const src of Object.keys(stats).filter((s) => !pilotSources || pilotSources.has(s))) {
    const seenF = new Set(); const pool = [];
    for (const [pin, ps] of cand) for (const x of ps) if (x.source === src && (!pilotLinked || x.method !== 'pin_in_source')) pool.push([pin, x]);
    pool.sort((a, b) => (a[1].sort < b[1].sort ? -1 : 1));
    let n = 0;
    for (const pass of [0, 1]) for (const [pin, x] of pool) {
      if (n >= pilot) break; const f = `${x.record.improvement_type}|${x.record.improvement_status}|${published.has(pin)}`;
      if (pass === 0 && seenF.has(f)) continue; if (pick.has(pin) && pass === 0) continue;
      seenF.add(f); if (!pick.has(pin)) { pick.add(pin); n += cand.get(pin).filter((y) => y.source === src && (!pilotLinked || y.method !== 'pin_in_source')).length; }
    }
    per[src] = n;
  }
  pick.add(published.keys().next().value); // one published property with no new permit
  { const seenTown = {}; for (const u of UNITS) { const t = u.towns[0]; if ((seenTown[t] = (seenTown[t] ?? 0) + 1) <= 12 && allPins.has(u.pin)) pick.add(u.pin); } } // pilot: complexes with unit links, per town
  pins = [...pick].sort(); console.error('pilot permits per source', per);
}
const missing = pins.filter((p) => !published.has(p) && !EXTRA.has(p) && !existsSync(`${SEED_CACHE}/${p}.json`));
if (missing.length) { writeFileSync(`${out}/missing-seeds.txt`, missing.map((p) => `${p} ${parcelByPin.get(p).property_cid}`).join('\n') + '\n'); console.error(`${missing.length} Seeds not cached: ${out}/missing-seeds.txt`); process.exit(5); }
rmSync(`${out}/properties`, { recursive: true, force: true }); mkdirSync(`${out}/properties`, { recursive: true });
const manifest = []; const res = { properties: 0, permits: 0, published_permits_written: 0, new_permits_written: 0, files: 0, by_source: {} };
for (const pin of pins) {
  const p = published.get(pin); const add = (cand.get(pin) ?? []).sort((a, b) => (a.sort < b.sort ? -1 : a.sort > b.sort ? 1 : 0));
  const base = p ?? newSeed(pin);
  const records = [...(p ? p.permits.map((x) => x.record) : []), ...add.map((x) => x.record)];
  res.files += writeProperty(`${out}/properties`, pin, base.seedFiles, base.property, records);
  res.properties++; res.permits += records.length; res.published_permits_written += p ? p.permits.length : 0; res.new_permits_written += add.length;
  for (const x of add) tally(res.by_source, x.source);
  manifest.push({ pin, property_cid: base.propertyCid, published: !!p, published_permit_cids: p ? p.permits.map((x) => x.cid) : [], new_permits: add.length, linked_permits: add.filter((x) => x.method !== 'pin_in_source').map((x) => ({ source: x.source, id: x.record.request_identifier, method: x.method })) });
}
// ---- Unit properties (D34): records already written on the complex (or, v12, on the PIN where the permit sits: src_pins) ----
const recordsOf = (q) => { const pp = published.get(q); const ad = (cand.get(q) ?? []).sort((a, b) => (a.sort < b.sort ? -1 : a.sort > b.sort ? 1 : 0)); return [...(pp ? pp.permits.map((x) => x.record) : []), ...ad.map((x) => x.record)]; };
const pinSet = new Set(pins);
for (const u of UNITS) {
  if (pilot && !pinSet.has(u.pin)) continue;
  const pool = [...new Set([u.pin, ...(u.src_pins ?? [])])].flatMap((q) => recordsOf(q));
  const ids = u.ids ? new Set(u.ids) : null; const urec = []; const got = new Set();
  for (const n of u.numbers) {
    const m = pool.filter((r) => r.permit_number === n && (!ids || ![...ids].some((x) => x.split('|')[0] === n) || ids.has(r.request_identifier)));
    const uniq = new Map(m.map((r) => [cidOf(r), r]));
    if (uniq.size === 1) { const [c, r] = [...uniq][0]; if (!got.has(c)) { got.add(c); urec.push(r); } } else if (uniq.size > 1) unitStats.ambiguous_numbers_skipped++; else unitStats.numbers_not_on_complex++;
  }
  if (!urec.length) { unitStats.units_without_match++; continue; }
  const ub = newSeedUnit(u); const pin = u.pin;
  res.files += writeProperty(`${out}/properties`, `${pin}_${u.reid}`, ub.seedFiles, ub.property, urec);
  res.properties++; res.permits += urec.length; unitStats.units_written++; unitStats.unit_permit_links += urec.length;
  manifest.push({ pin, unit: true, reid: u.reid, property_cid: u.unit_cid, published: false, published_permit_cids: [], new_permits: urec.length, linked_permits: urec.map((r) => ({ source: 'unit_addressed_D34', id: r.request_identifier, method: `permit address names this unit (${u.rules.join(',')})` })) });
}
writeFileSync(`${out}/manifest.ndjson`, manifest.map((x) => JSON.stringify(x)).join('\n') + '\n');
writeFileSync(`${out}/report.json`, JSON.stringify({ ...plan, written: res, units: unitStats, pilot }, null, 1));
writeFileSync(`${out}/skipped.ndjson.gz`, gzipSync(skipped.map((x) => JSON.stringify(x)).join('\n') + '\n'));
writeFileSync(`${out}/link-methods.ndjson.gz`, gzipSync(linkRows.map((x) => JSON.stringify(x)).join('\n') + '\n'));
res.units = unitStats; res.relinked = relinkStats; console.log(JSON.stringify(res));
