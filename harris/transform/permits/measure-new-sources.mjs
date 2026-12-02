#!/usr/bin/env node
// Measure (no build, no publish) what the newly harvested Harris city sources would add to the published Harris
// permit group (v5, Atlas PR 242): rows per source, rows kept by the published build's reader rules, rows that join
// to an HCAD account by the published build's join (issuer account -> parcel_tieback -> exact unique address keys),
// and rows that are new versus the published labels (same account not already holding the permit number, and no
// published HCAD-copy row of the city's agency within 30 days on the same account).
// Inputs: data/artifacts/permits/harris/published-v5-inputs (real_acct.txt.gz, parcel_tieback.txt.gz,
// hcad-permits.txt.gz, labels.tsv.gz) and data/artifacts/permits/harris/sources/<source_key>/.
// Usage: node measure-new-sources.mjs [source_key ...]   -> JSON on stdout, and measure.json per source
import { readFileSync, writeFileSync, existsSync, readdirSync, createReadStream } from 'node:fs';
import { createGunzip, gunzipSync } from 'node:zlib';
import { createInterface } from 'node:readline';
import path from 'node:path';
const HERE = import.meta.dirname;
const DATA = process.env.DATA_DIR ?? path.resolve(HERE, '../../../data');
const { addressParts, addressKeys, classifyText } = await import('./harris-published-rules.mjs');
const IN = `${DATA}/artifacts/permits/harris/published-v5-inputs`, SRC = `${DATA}/artifacts/permits/harris/sources`;
const str = (v) => (v == null ? null : String(v).replace(/\s+/g, ' ').trim() || null);
const today = new Date().toISOString().slice(0, 10);
const isoOrNull = (s) => { const m = String(s ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m && m[1] >= '1950' && `${m[1]}-${m[2]}-${m[3]}` <= today ? `${m[1]}-${m[2]}-${m[3]}` : null; };
const tally = (o, k) => { o[k] = (o[k] ?? 0) + 1; };
async function* gzLines(f, enc = 'latin1') { const rl = createInterface({ input: createReadStream(f).pipe(createGunzip()).setEncoding(enc), crlfDelay: Infinity }); for await (const l of rl) yield l; }

// HCAD agency code per source (desc_r_12), and how each source's raw harvest is read into issuer rows
const SOURCES = {
  'harris-league-city-energov': { agency: '067', jurisdiction: 'City of League City', read: readEnergov, straddles: true },
  'harris-jersey-village-vertex': { agency: '070', jurisdiction: 'City of Jersey Village', read: readRows },
  'harris-piney-point-village-reports': { agency: '075', jurisdiction: 'City of Piney Point Village', read: readRows, zip: '77024', enrich: ppvEnrich }, // the whole city is in ZIP 77024, the layer rarely prints it
  'harris-bellaire-smartgov': { agency: '052', jurisdiction: 'City of Bellaire', read: readRows },
  'harris-tomball-smartgov': { agency: '083', jurisdiction: 'City of Tomball', read: readRows },
  'harris-nassau-bay-mygov': { agency: '073', jurisdiction: 'City of Nassau Bay', read: readRows },
  // Spring Valley Village monthly reports print no ZIP: the city lies in 77055 and 77024, tried in that order (as the
  // published v5 reader did), ZIP keys only, and the parcel must be taxed by the city (real_acct.jurs code 080)
  'harris-spring-valley-reports': { agency: '080', jurisdiction: 'City of Spring Valley Village', read: readRows, zips: ['77055', '77024'], jurs: '080' },
  'harris-waller-mygov': { agency: '086', jurisdiction: 'City of Waller', read: readRows, straddles: true },
};
// same rules as the published readEnergov (transform.mjs): first CaseNumber kept, void/withdrawn/denied skipped,
// unissued skipped, classifyText null skipped; MainParcel kept only when it is 13 digits (an HCAD account)
function* readEnergov(dir) {
  const seen = new Set();
  const files = readdirSync(`${dir}/raw`).filter((x) => /^page-\d+\.json$/.test(x)).sort().map((f) => `${dir}/raw/${f}`);
  if (existsSync(`${dir}/raw/kw`)) files.push(...readdirSync(`${dir}/raw/kw`).sort().map((f) => `${dir}/raw/kw/${f}`));
  const tpl = JSON.parse(readFileSync(path.join(HERE, 'energov-search-body.json'), 'utf8')); const kwBody = new Map();
  if (existsSync(`${dir}/raw/kw-receipts.ndjson`)) for (const l of readFileSync(`${dir}/raw/kw-receipts.ndjson`, 'utf8').split('\n')) if (l) { const x = JSON.parse(l); kwBody.set(x.file, [x.url, x.body]); }
  const pageUrl = existsSync(`${dir}/raw/receipts.ndjson`) ? JSON.parse(readFileSync(`${dir}/raw/receipts.ndjson`, 'utf8').split('\n')[0]).url : null;
  for (const f of files) {
    const bn = path.basename(f); const kb = kwBody.get(bn);
    const request = kb ? { method: 'POST', url: kb[0], headers: { 'content-type': 'application/json' }, json: kb[1] }
      : { method: 'POST', url: pageUrl, headers: { 'content-type': 'application/json' }, json: { ...tpl, PageNumber: Number(bn.match(/\d+/)[0]), PageSize: 100, SortBy: 'IssueDate', SortAscending: true } };
    for (const r of JSON.parse(f.endsWith('.gz') ? gunzipSync(readFileSync(f)).toString('utf8') : readFileSync(f, 'utf8')).Result.EntityResults) {
      if (seen.has(r.CaseNumber)) { yield { duplicate: true }; continue; } seen.add(r.CaseNumber);
      const a = r.Address ?? {}; const rawDate = isoOrNull(r.IssueDate) ?? isoOrNull(r.ApplyDate);
      const base = { id: r.CaseNumber, rawDate, city: str(a.City), parcelRaw: str(r.MainParcel) };
      if (/VOID|WITHDRAW|DENIED|CANCEL|REJECT/i.test(r.CaseStatus ?? '')) { yield { ...base, skipped: 'cancelled' }; continue; }
      const issued = isoOrNull(r.IssueDate);
      if (!issued) { yield { ...base, skipped: 'not_issued' }; continue; }
      const cls = classifyText(`${r.CaseType ?? ''} | ${r.CaseWorkclass ?? ''}`);
      if (!cls) { yield { ...base, skipped: 'not_property_work' }; continue; }
      const line = [a.AddressLine1, a.PreDirection, a.AddressLine2, a.StreetTypeName, a.PostDirection, a.UnitOrSuite].map(str).filter(Boolean).join(' ');
      const acct = str(r.MainParcel)?.replace(/[^0-9]/g, '');
      yield { ...base, number: r.CaseNumber, issued, applied: isoOrNull(r.ApplyDate), finaled: isoOrNull(r.FinalDate), action: cls[1], request, type: cls[0], address: line || null, zip: str(a.PostalCode), acct: acct && acct.length === 13 ? acct : null };
    }
  }
}
// rows.ndjson written by the other collectors: {id, number, type, description, status, applied, issued, address, zip, parcel}
function* readRows(dir) {
  if (!existsSync(`${dir}/rows.ndjson`)) return;
  const seen = new Set();
  for (const l of readFileSync(`${dir}/rows.ndjson`, 'utf8').split('\n')) {
    if (!l) continue; const r = JSON.parse(l); const id = str(r.id ?? r.number);
    if (seen.has(id)) { yield { duplicate: true }; continue; } seen.add(id);
    const dated = isoOrNull(r.issued) ?? isoOrNull(r.applied) ?? isoOrNull(r.first_seen) ?? isoOrNull(r.first_inspection);
    const base = { id, rawDate: dated, city: str(r.city), parcelRaw: str(r.parcel) };
    if (/VOID|WITHDRAW|DENIED|CANCEL|REJECT/i.test(r.status ?? '')) { yield { ...base, skipped: 'cancelled' }; continue; }
    // a row may carry its own improvement_type / improvement_action (Spring Valley: the published prefix table)
    const cls = r.improvement_type ? [r.improvement_type, r.improvement_action ?? null] : classifyText(`${r.type ?? ''} | ${r.description ?? ''}`);
    if (!cls) { yield { ...base, skipped: 'not_property_work' }; continue; }
    const acct = str(r.parcel)?.replace(/[^0-9]/g, '');
    yield { ...base, number: str(r.number), issued: isoOrNull(r.issued), applied: isoOrNull(r.applied), finaled: isoOrNull(r.finaled), action: cls[1], dated, type: cls[0], address: str(r.address), zip: str(r.zip), acct: acct && acct.length === 13 ? acct : null, ...(r.request ? { request: r.request } : {}) };
  }
}

// Piney Point Village live inspection layer: the request of the page where a permit number first appears, and the
// day of its latest passed Final inspection (the only date of the source that fits a lexicon field)
function ppvEnrich(dir) {
  const m = new Map(); const day = (ms) => (Number.isFinite(ms) ? isoOrNull(new Date(ms).toISOString()) : null);
  for (const l of readFileSync(`${dir}/raw/receipts.ndjson`, 'utf8').split('\n')) {
    if (!l) continue; const x = JSON.parse(l); if (!/raw\/live\/page-\d+\.json$/.test(x.file)) continue;
    const u = new URL(x.url); const mv = {}; for (const [k, v] of u.searchParams) (mv[k] ??= []).push(v);
    const request = { method: 'GET', url: `${u.origin}${u.pathname}`, multiValueQueryString: mv };
    for (const ft of JSON.parse(readFileSync(`${dir}/${x.file}`, 'utf8')).features) {
      const a = ft.attributes; const id = `PPV-${a.PermitNumber}`; const e = m.get(id) ?? m.set(id, { request, finaled: null }).get(id);
      if (a.passfail === 'pass' && /final/i.test(a.InspectionType_Combined ?? '')) { const d = day(a.inspectDate ?? a.CallTime); if (d && (!e.finaled || d > e.finaled)) e.finaled = d; }
    }
  }
  return m;
}
// ---- published build inputs
const addr = { full: new Map(), base: new Map(), core: new Map(), stem: new Map(), nozip: new Map(), stemnozip: new Map(), squash: new Map(), squashnozip: new Map() };
const put = (m, k, id) => { const cur = m.get(k); m.set(k, cur && cur !== id ? '*' : id); };
const live = new Set(), zips = new Set(), jursOf = new Map(); let head = null;
for await (const l of gzLines(`${IN}/real_acct.txt.gz`)) {
  const c = l.split('\t'); if (!head) { head = Object.fromEntries(c.map((h, i) => [h.trim(), i])); continue; }
  const id = str(c[head.acct]); if (!id) continue; live.add(id); if (head.jurs != null) jursOf.set(id, str(c[head.jurs]) ?? '');
  const z5 = str(c[head.site_addr_3])?.slice(0, 5); if (z5) zips.add(z5);
  const p = addressParts(c[head.site_addr_1], c[head.site_addr_3]); if (!p) continue;
  if (p.zip) { put(addr.full, `${p.num}|${p.full}|${p.zip}`, id); put(addr.base, `${p.num}|${p.base}|${p.zip}`, id); put(addr.core, `${p.num}|${p.core}|${p.zip}`, id); put(addr.stem, `${p.num}|${p.stem}|${p.zip}`, id); }
  put(addr.nozip, `${p.num}|${p.base}`, id); put(addr.stemnozip, `${p.num}|${p.stem}`, id);
  if (p.zip) put(addr.squash, `${p.num}|${p.stem.replace(/ /g, '')}|${p.zip}`, id); put(addr.squashnozip, `${p.num}|${p.stem.replace(/ /g, '')}`, id);
}
const tieRaw = new Map(); let first = true;
for await (const l of gzLines(`${IN}/parcel_tieback.txt.gz`)) {
  if (first) { first = false; continue; }
  const c = l.split('\t'); if (c.length < 4) continue; const a = c[0].trim(), b = c[3].trim(); if (!/^\d{13}$/.test(a) || !/^\d{13}$/.test(b) || a === b) continue;
  (tieRaw.get(a) ?? tieRaw.set(a, new Set()).get(a)).add(b); (tieRaw.get(b) ?? tieRaw.set(b, new Set()).get(b)).add(a);
}
const tieback = (acct) => { const c = [...(tieRaw.get(acct) ?? [])].filter((x) => live.has(x)); return c.length === 1 ? c[0] : null; };
// published labels: acct, file number, request_identifier, source label, rule
const pubAccts = new Set(), pubIds = new Map(), pubHcad = new Map(); let pubRows = 0; const pubBySource = {};
const wantAgency = new Set(Object.values(SOURCES).map((s) => s.agency));
for await (const l of gzLines(`${IN}/labels.tsv.gz`, 'utf8')) {
  const [acct, , rid, source] = l.split('\t'); if (!acct) continue; pubRows++; pubAccts.add(acct);
  const m = source?.match(/^v4:HCAD (\d{3}) /);
  if (m && wantAgency.has(m[1])) { tally(pubBySource, source); (pubHcad.get(acct) ?? pubHcad.set(acct, []).get(acct)).push(rid); }
  else if (!m) (pubIds.get(acct) ?? pubIds.set(acct, new Set()).get(acct)).add(rid);
}
// HCAD permits.txt: issue date and agency of each published HCAD-copy row of the agencies in question
const hcadDate = new Map(); head = null;
for await (const l of gzLines(`${IN}/hcad-permits.txt.gz`)) {
  const c = l.split('\t'); if (!head) { head = Object.fromEntries(c.map((h, i) => [h.trim(), i])); continue; }
  const ag = c[head.agency_id]?.trim(); if (!wantAgency.has(ag)) continue;
  const m = c[head.issue_date]?.trim().match(/^(\d\d)\/(\d\d)\/(\d{4})$/);
  hcadDate.set(`${c[head.acct].trim()}:${c[head.id].trim()}`, { agency: ag, day: m ? `${m[3]}-${m[1]}-${m[2]}` : null });
}
const DAY = 864e5;
const NO_NOZIP = process.env.NO_NOZIP === '1'; const emit = []; const emitCopy = []; // EMIT_HCAD_COPY=<file>: rows held back as a published HCAD-copy duplicate, for review
const out = { no_zip_rule_off_for_all_sources: NO_NOZIP, measured_at: new Date().toISOString(), published: { atlas_pr: 242, label_rows: pubRows, properties: pubAccts.size }, sources: {} };
for (const key of process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SOURCES)) {
  const s = SOURCES[key]; const dir = `${SRC}/${key}`;
  if (!existsSync(dir)) continue;
  const r0 = { jurisdiction: s.jurisdiction, hcad_agency: s.agency, rows_collected: 0, duplicates: 0, earliest_record: null, latest_record: null, skipped: {}, rows_kept: 0, first_issued: null, last_issued: null, joined: {}, joined_total: 0, unjoined: {}, parcel_formats: {}, properties_linked: 0, already_published_same_permit_number: 0, same_as_published_hcad_copy_within_30_days: 0, new_permits: 0, properties_new_to_permit_group: 0, properties_already_in_permit_group: 0, published_hcad_copy_rows_of_agency: 0, published_hcad_copy_rows_on_or_after_first_issuer_day: 0 };
  const linked = new Set(), newProps = new Set(), oldProps = new Set(); const sample = []; const enrich = s.enrich ? s.enrich(dir) : null; const noNoZip = NO_NOZIP || s.straddles;
  for (const r of s.read(dir)) {
    if (r.duplicate) { r0.duplicates++; continue; }
    r0.rows_collected++;
    if (r.rawDate) { if (!r0.earliest_record || r.rawDate < r0.earliest_record) r0.earliest_record = r.rawDate; if (!r0.latest_record || r.rawDate > r0.latest_record) r0.latest_record = r.rawDate; }
    tally(r0.parcel_formats, !r.parcelRaw ? 'none' : /^\d{13}$/.test(r.parcelRaw.replace(/[^0-9]/g, '')) ? 'hcad_13_digits' : 'other');
    if (r.skipped) { tally(r0.skipped, r.skipped); continue; }
    r0.rows_kept++;
    const d = r.issued ?? r.dated; if (d) { if (!r0.first_issued || d < r0.first_issued) r0.first_issued = d; if (!r0.last_issued || d > r0.last_issued) r0.last_issued = d; }
    if (!r.zip && s.zip) r.zip = s.zip;
    let acct = r.acct, how = acct ? 'joined_by_account' : null;
    if (acct && !live.has(acct)) { const t = tieback(acct); if (t) { acct = t; how = 'joined_by_tieback'; } else acct = null; }
    if (!acct) {
      let keys = addressKeys(r.address, r.zip);
      if (!r.zip && s.zips) { // no printed ZIP, city in several ZIPs: ZIP keys of each city ZIP in order, stop at the first hit or ambiguity
        keys = [];
        for (const z of s.zips) { const kz = addressKeys(r.address, z).filter(([ix]) => !ix.endsWith('nozip')); keys.push(...kz); if (kz.some(([ix, k]) => addr[ix].get(k))) { r.zip = z; break; } }
      }
      if (!keys.length) { tally(r0.unjoined, 'address_unparseable'); continue; }
      let hit = null, amb = false;
      for (let i = 0; i < keys.length && !hit; i++) { const [ix, k] = keys[i]; if (noNoZip && ix === 'squashnozip') continue; const v = addr[ix].get(k); if (v === '*') amb = true; else if (v) { hit = v; how = ix === 'full' ? 'joined_by_address' : ix === 'base' ? 'joined_by_address_without_unit' : ix === 'core' || ix === 'stem' ? 'joined_by_address_without_street_suffix' : ix.startsWith('squash') ? 'joined_by_address_squashed_street' : 'joined_by_address_unique_without_zip'; } }
      // a city mostly outside Harris County: a match that ignores the ZIP links another county's address to an
      // unrelated Harris parcel (310 GRAND CREEK DR 77573 -> 310 GRAND VIEW TER 77007), so only ZIP keys count
      if (hit && noNoZip && how === 'joined_by_address_unique_without_zip') { tally(r0.unjoined, s.straddles ? 'no_zip_match_rejected_city_mostly_outside_harris' : 'no_zip_match_rejected'); continue; }
      if (!hit) { const z = str(r.zip)?.slice(0, 5); tally(r0.unjoined, amb ? 'address_ambiguous' : z && !zips.has(z) ? 'zip_outside_harris_roll' : 'address_not_in_real_acct'); continue; }
      if (s.jurs && !(jursOf.get(hit) ?? '').split(/\s+/).includes(s.jurs)) { tally(r0.unjoined, 'parcel_not_taxed_by_city'); continue; }
      acct = hit;
    }
    tally(r0.joined, how); r0.joined_total++; linked.add(acct);
    if (sample.length < 40) sample.push({ id: r.id, address: r.address, zip: r.zip, city: r.city, acct, how, issued: d });
    if (pubIds.get(acct)?.has(r.id)) { r0.already_published_same_permit_number++; continue; }
    const t = d ? Date.parse(d) : null;
    if (t != null && (pubHcad.get(acct) ?? []).some((rid) => { const h = hcadDate.get(rid); return h?.agency === s.agency && h.day && Math.abs(Date.parse(h.day) - t) <= 30 * DAY; })) { r0.same_as_published_hcad_copy_within_30_days++; if (process.env.EMIT_HCAD_COPY && r.request) emitCopy.push({ acct, source_key: key, jurisdiction: s.jurisdiction, rule: how, id: r.id, number: r.number, issued: r.issued, type: r.type, address: r.address, zip: r.zip, held_back: 'published_hcad_copy_row_of_the_city_within_30_days_on_the_same_account' }); continue; }
    if (t != null && (pubHcad.get(acct) ?? []).some((rid) => { const h = hcadDate.get(rid); return h?.agency === s.agency && h.day && Math.abs(Date.parse(h.day) - t) <= 180 * DAY; })) r0.new_permits_with_a_published_hcad_copy_row_within_180_days = (r0.new_permits_with_a_published_hcad_copy_row_within_180_days ?? 0) + 1;
    r0.new_permits++; (pubAccts.has(acct) ? oldProps : newProps).add(acct);
    const en = enrich?.get(r.id); const request = r.request ?? en?.request; const finaled = r.finaled ?? en?.finaled ?? null;
    if (!request) throw new Error(`no source request for ${key} ${r.id}`);
    emit.push({ acct, source_key: key, jurisdiction: s.jurisdiction, rule: how, sort: `${r.issued ?? finaled ?? ''}|${r.id}`,
      record: { source_http_request: request, request_identifier: r.id, permit_number: r.number, improvement_type: r.type, improvement_status: null, ...(r.action ? { improvement_action: r.action } : {}), completion_date: null, contractor_type: null, permit_required: true,
        ...(r.applied ? { application_received_date: r.applied } : {}), ...(r.issued ? { permit_issue_date: r.issued } : {}), ...(finaled ? { final_inspection_date: finaled } : {}) } });
  }
  r0.properties_linked = linked.size; r0.properties_new_to_permit_group = newProps.size; r0.properties_already_in_permit_group = oldProps.size;
  for (const [acct, rids] of pubHcad) for (const rid of rids) { const h = hcadDate.get(rid); if (h?.agency !== s.agency) continue; r0.published_hcad_copy_rows_of_agency++; if (r0.first_issued && h.day && h.day >= r0.first_issued) r0.published_hcad_copy_rows_on_or_after_first_issuer_day++; }
  out.sources[key] = r0;
  writeFileSync(`${dir}/measure.json`, JSON.stringify({ measured_at: out.measured_at, published: out.published, ...r0, joined_sample: sample }, null, 1));
}
if (process.env.EMIT_HCAD_COPY) writeFileSync(process.env.EMIT_HCAD_COPY, emitCopy.map((e) => JSON.stringify(e)).join('\n') + '\n');
if (process.env.EMIT) writeFileSync(process.env.EMIT, emit.map((e) => JSON.stringify(e)).join('\n') + '\n');
console.log(JSON.stringify(out, null, 1));
