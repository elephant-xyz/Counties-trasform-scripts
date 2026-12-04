#!/usr/bin/env node
/**
 * Build the Cobb `property_improvement` superset group for permits-20261204:
 * every record of Atlas PR #265 (data/groups/cobb/permits-20261202/property_improvement,
 * itself #234 + Accela net-new + 316 enriched records), kept byte for byte unless enriched,
 * plus the net-new permits of the frozen snapshot.
 *
 *   cd "$ORACLE_RUNTIME_DIR" && node "$COBB_CODE_DIR/transform/permits/build-superset-20261204.mjs" [--measure-only 1]
 *
 * permits-20261204 changes from permits-20261202 (same rules, base moved to #265):
 *   - origin of a base record: #191/#219/#231/#234 as before, then #265-added (children.csv of #265);
 *   - a base Accela record is "CapDetail-mapped" when it was mapped from a page in an earlier PR:
 *     #231 snapshot details, #265 enriched records (rebuilt or application date restored, i.e.
 *     #234's 69 CapDetail records), and #265-added records whose row had a page in the #265
 *     snapshot. Every other base Accela record is list-mapped;
 *   - a page whose parcel contradicts the base placement never changes the base record (both
 *     enrichment paths);
 *   - a list-mapped record whose list row changed without a page is left as is (counted).
 *
 * Earlier notes (permits-20261202):
 *
 * Same rules as permits-20261130-b (see its build-superset.mjs), with the base moved to #234:
 *   - linking: the harvest's snapshot rows (src/permits/seed-link.mjs), Smyrna legacy ArcGIS
 *     linked here with capture/permits/permit-browser/snapshot.mjs linkRecord; a parcel must be in the
 *     published County group (#186); unlinked rows stay out;
 *   - ACA temporary (…TMP…) records with no CapDetail page are excluded;
 *   - mapping: ./sources.mjs (verbatim copy) for list rows, OpenGov and legacy rows;
 *     ./accela-detail-20261202.mjs for an Accela row with a held CapDetail page;
 *   - dedupe: unchanged (permit number + jurisdiction against County, #191, #219/#231/#234-added
 *     and kept new permits; then parcel + date + type against other sources).
 * Changes approved by the user on 2026-12-02:
 *   - a CapDetail-mapped Accela record keeps the application date of its list row (as the
 *     #219/#231 CapDetail-mapped records already do). #234 dropped it on 61 enriched and 8 new
 *     records; it is restored on those, and every newly enriched record keeps it;
 *   - the page's processing status (its own GetProcessingData response) fills
 *     permit_issue_date and completion_date (see ./accela-detail-20261202.mjs).
 * Enrichment of #234 Accela records (never adds a record, never touches #191 records):
 *   - list-mapped (no CapDetail when built) and now with a held page: rebuilt from the page
 *     when it adds a value (as #234); the list application date stays;
 *   - CapDetail-mapped (#231 snapshot details, #234's 61 enriched and 8 new): a null/absent
 *     field is filled from the new mapping; existing values are never changed.
 * Other sources: a null/absent field is filled from the record's own source row.
 * The Accela list rows' `typeHint` is never read (not approved for publication).
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, renameSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

import { runtimeModule } from "../../capture/permits/oracle-runtime.mjs";
const { SCHEMAS, normalizePermitNumber, seedFiles } = await runtimeModule("bin/build-permit-group.mjs");
const { cobbPermitRoutingToken } = await runtimeModule("src/counties/cobb/permit-inputs.mjs");
const { parseCsvRecords } = await runtimeModule("src/core/csv.mjs");
import { loadSeed, linkRecord } from "../../capture/permits/permit-browser/snapshot.mjs";
import { mapAccelaAca, mapOpenGov, mapSmyrnaLegacy, smyrnaLegacyFields } from "./sources.mjs";
import { mapAccelaAcaDetail, processingDates, savedDetail } from "./accela-detail-20261202.mjs";

const require = createRequire(import.meta.url);
const AdmZip = require("adm-zip");

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, all) => (i % 2 ? a : [...a, [v.replace(/^--/, ""), all[i + 1]]]), []));
const measureOnly = args["measure-only"] === "1";
const PUB = "data/publish/cobb/permits-20261204";
const SNAP = `${PUB}/snapshot`;
const DETAIL_HTML = `${SNAP}/accela-detail-html`;
const WORKFLOW_HTML = `${SNAP}/accela-workflow-html`;
const BASE = "data/groups/cobb/permits-20261202/property_improvement";
const PUB265 = "data/publish/cobb/permits-20261202";
const BASE265_CHILDREN = `${PUB265}/property_improvement/children.csv`;
const SNAP231_ACCELA = "data/publish/cobb/permits-20261130/snapshot/cobb-unincorporated";
const BASE234_CHILDREN = "data/publish/cobb/permits-20261130-b/property_improvement/children.csv";
const BASE231_CHILDREN = "data/publish/cobb/permits-20261130/property_improvement/children.csv";
const BASE219_CHILDREN = "data/publish/cobb/permits-20261128/property_improvement/children.csv";
const BASE191_CHILDREN = "data/publish/cobb/full-20261126/property_improvement/children.csv";
const COUNTY = "data/groups/cobb/full-20261126/county";
const OUT = args.out ?? "data/groups/cobb/permits-20261204/property_improvement";
const PI_LABEL = "Property Improvement";
const MAX_DATE = "2026-12-04";

const ROUTE_TO_JUR = {
  "UNINCORPORATED COBB": "cobb-unincorporated",
  MABLETON: "mableton",
  "POWDER SPRINGS": "powder-springs",
  MARIETTA: "marietta",
  SMYRNA: "smyrna",
  KENNESAW: "kennesaw",
  ACWORTH: "acworth",
  AUSTELL: "austell",
};
const SOURCE_JUR = { "accela-aca": "cobb-unincorporated", "austell-opengov": "austell", "smyrna-opengov": "smyrna", "smyrna-arcgis-legacy": "smyrna" };
const bump = (o, k, n = 1) => { o[k] = (o[k] ?? 0) + n; };
const readJsonl = (f) => readFileSync(f, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
const csvRows = (f) => readFileSync(f, "utf8").trim().split("\n").slice(1).map((l) => l.split(","));

/** Source of a #219/#231/#234-added record, from its cited request. */
function sourceOf(rec) {
  const u = rec.source_http_request?.url ?? "";
  if (u.startsWith("https://aca-prod.accela.com/COBBCO/")) return "accela-aca";
  if (u.startsWith("https://api-east.viewpointcloud.com/v2/austellga/")) return "austell-opengov";
  if (u.startsWith("https://api-east.viewpointcloud.com/v2/smyrnaga/")) return "smyrna-opengov";
  if (u.startsWith("https://services2.arcgis.com/hE9igMm8RoNeQRbh/")) return "smyrna-arcgis-legacy";
  throw new Error(`unknown source for request ${u}`);
}
const isSet = (v) => v !== null && v !== undefined;
const hasDetail = (r) => Boolean(r.sourcePayload?.detailProvenance?.url);

// ---- Inputs ---------------------------------------------------------------------------------
const seedRows = parseCsvRecords(readFileSync("data/seeds/cobb.csv", "utf8"));
const jurOfParcel = new Map(seedRows.map((r) => [r.parcel_id, ROUTE_TO_JUR[cobbPermitRoutingToken(r.tax_dist)] ?? null]));

const countyIndex = JSON.parse(readFileSync(`${PUB}/work/county-permits-index.json`, "utf8"));
const countyByParcel = new Map(Object.entries(countyIndex.idx));
const countyNumberJur = new Set();
for (const [parcel, ps] of countyByParcel) for (const p of ps) if (p.n) countyNumberJur.add(`${jurOfParcel.get(parcel)}|${p.n}`);

// Accela rows that already had a CapDetail page in the #231 snapshot: their #219/#231 record is
// CapDetail-mapped (page values + list application date). #234's CapDetail-mapped records without
// an application date are found while loading the base (detailNoDate).
const detail231Ids = new Set();
for (const r of readJsonl(`${SNAP231_ACCELA}/linked-permits.jsonl`)) if (hasDetail(r)) detail231Ids.add(r.sourceRecordId);
// #265 enriched records (parcel|file); their capIDs are resolved while loading the base.
const enriched265 = new Map(readJsonl(`${PUB265}/property_improvement/enriched.jsonl`).map((e) => [`${e.parcel}|${e.file}`, e.mode]));
// Accela rows with a held page in the #265 snapshot: a #265-added record of such a row is CapDetail-mapped.
const detail265Ids = new Set();
for (const r of readJsonl(`${PUB265}/snapshot/cobb-unincorporated/linked-permits.jsonl`)) if (hasDetail(r)) detail265Ids.add(r.sourceRecordId);
const detailMappedIds = new Set(detail231Ids); // filled while loading the base
// Processing status per capID from the harvest checkpoint (copied with the snapshot).
const processingOf = new Map();
for (const r of readJsonl(`${SNAP}/checkpoints/accela/records.jsonl`)) if (r.processing?.captured) processingOf.set(r.sourceRecordId, r.processing);

// #265 children, kept byte for byte (per parcel: #191 records, then #219-, #231-, #234-, #265-added).
const from234Of = new Map(csvRows(BASE265_CHILDREN).map(([p, f234]) => [p, Number(f234)]));
const from231Of = new Map(csvRows(BASE234_CHILDREN).map(([p, f231]) => [p, Number(f231)]));
const jur191 = new Map(csvRows(BASE191_CHILDREN).map(([p, j]) => [p, j]));
const from191Of = new Map(csvRows(BASE219_CHILDREN).map(([p, f191]) => [p, Number(f191)]));
const from219Of = new Map(csvRows(BASE231_CHILDREN).map(([p, f219]) => [p, Number(f219)]));
const base = new Map(); // parcel -> {files, prefix, rootName, records: [{name, obj, origin, source, jur}]}
const base191NumberJur = new Set();
const baseAddedNumberJur = new Set();
const baseByKey = new Map(); // `${source}|${request_identifier}` -> {parcel, rec}
const baseCounts = { pr191: 0, pr219: 0, pr231: 0, pr234: 0, pr265: 0, bySource: {}, byOriginSource: {} };
const detailNoDate = new Set(); // `${source}|${request_identifier}` of base Accela CapDetail records with no application date
const detailMappedHow = {};
for (const name of readdirSync(BASE).filter((n) => n.endsWith(".zip")).sort()) {
  const parcel = name.slice(0, -4);
  const zip = new AdmZip(path.join(BASE, name));
  const files = new Map();
  for (const e of zip.getEntries()) if (!e.isDirectory) files.set(e.entryName, e.getData());
  const rootName = [...files.keys()].find((k) => k.endsWith(`${SCHEMAS.propertyImprovement}.json`));
  const prefix = rootName.slice(0, rootName.length - `${SCHEMAS.propertyImprovement}.json`.length);
  const root = JSON.parse(files.get(rootName).toString("utf8"));
  const f234 = from234Of.get(parcel);
  if (f234 === undefined) throw new Error(`${parcel} missing from #265 children.csv`);
  const f231 = f234 ? from231Of.get(parcel) : 0;
  if (f231 === undefined) throw new Error(`${parcel} missing from #234 children.csv`);
  const f219 = f231 ? from219Of.get(parcel) : 0;
  if (f219 === undefined) throw new Error(`${parcel} missing from #231 children.csv`);
  const f191 = f219 ? from191Of.get(parcel) : 0;
  if (f191 === undefined) throw new Error(`${parcel} missing from #219 children.csv`);
  const records = root.relationships.property_has_property_improvement.map((l, i) => {
    const rel = JSON.parse(files.get(prefix + l["/"].replace(/^\.\//, "")).toString("utf8"));
    const recName = prefix + rel.to["/"].replace(/^\.\//, "");
    const buf = files.get(recName);
    const obj = JSON.parse(buf.toString("utf8"));
    if (Buffer.compare(Buffer.from(JSON.stringify(obj)), buf) !== 0) throw new Error(`${parcel}: ${recName} is not canonical JSON`);
    if (i < f191) {
      const jur = jur191.get(parcel);
      if (!jur) throw new Error(`${parcel} missing from #191 children.csv`);
      return { name: recName, obj, origin: "pr191", source: "pr191", jur };
    }
    const source = sourceOf(obj);
    return { name: recName, obj, origin: i < f219 ? "pr219" : i < f231 ? "pr231" : i < f234 ? "pr234" : "pr265", source, jur: SOURCE_JUR[source] };
  });
  for (const r of records) {
    const n = normalizePermitNumber(r.obj.permit_number);
    if (r.origin === "pr191") { baseCounts.pr191++; if (n) base191NumberJur.add(`${r.jur}|${n}`); continue; }
    baseCounts[r.origin]++;
    bump(baseCounts.bySource, r.source);
    bump(baseCounts.byOriginSource, `${r.origin}:${r.source}`);
    if (n) baseAddedNumberJur.add(`${r.jur}|${n}`);
    const key = `${r.source}|${r.obj.request_identifier}`;
    if (!baseByKey.has(key)) baseByKey.set(key, { parcel, rec: r });
    if (r.source === "accela-aca") {
      const id = r.obj.request_identifier;
      const how = detail231Ids.has(id) ? "pr231-snapshot-detail" : enriched265.has(`${parcel}|${r.name}`) ? `pr265-${enriched265.get(`${parcel}|${r.name}`)}` : r.origin === "pr265" && detail265Ids.has(id) ? "pr265-added-from-detail" : null;
      if (how) { detailMappedIds.add(id); bump(detailMappedHow, how); }
      if (!r.obj.application_received_date) {
        if (!how) throw new Error(`${parcel} ${r.name}: list-mapped Accela record without application date`);
        detailNoDate.add(key);
      }
    }
  }
  base.set(parcel, { files, prefix, rootName, records });
}

// ---- New candidates (frozen snapshot) -------------------------------------------------------
const SOURCES = [
  { key: "accela-aca", jur: "cobb-unincorporated", dir: "cobb-unincorporated" },
  { key: "austell-opengov", jur: "austell", dir: "austell", map: (r) => mapOpenGov(r, "austellga") },
  { key: "smyrna-opengov", jur: "smyrna", dir: "smyrna", map: (r) => mapOpenGov(r, "smyrnaga") },
];
const report = { sources: {}, totals: {} };
const candidates = [];
const detailCheck = { mapped: 0, checkedAgainstSavedHtml: 0, savedHtmlMissing: 0, savedHtmlMissingExamples: [], processingCaptured: 0, processingCheckedAgainstSavedHtml: 0, processingHtmlMissing: 0, processingPermitIssueDate: 0, processingCompletionDate: 0 };
const quarantine = (st, record) => {
  for (const f of ["permit_issue_date", "application_received_date", "final_inspection_date", "permit_close_date", "completion_date"]) {
    if (record[f] && (record[f] < "1990-01-01" || record[f] > MAX_DATE)) {
      bump(st, `quarantinedDate:${f}`);
      if (f === "completion_date") record[f] = null; else delete record[f];
    }
  }
};
const mapAccela = (r) => {
  if (!hasDetail(r)) return { record: mapAccelaAca(r), mappedFrom: "list" };
  const saved = savedDetail(DETAIL_HTML, r.sourceRecordId);
  detailCheck.mapped++;
  if (saved) detailCheck.checkedAgainstSavedHtml++;
  else { detailCheck.savedHtmlMissing++; if (detailCheck.savedHtmlMissingExamples.length < 5) detailCheck.savedHtmlMissingExamples.push(r.sourceRecordId); }
  const p = processingOf.get(r.sourceRecordId);
  const proc = processingDates(p, WORKFLOW_HTML, r.sourceRecordId);
  if (p) { detailCheck.processingCaptured++; if (proc) detailCheck.processingCheckedAgainstSavedHtml++; else detailCheck.processingHtmlMissing++; }
  if (proc?.permit_issue_date) detailCheck.processingPermitIssueDate++;
  if (proc?.completion_date) detailCheck.processingCompletionDate++;
  return { record: mapAccelaAcaDetail(r, saved, proc), mappedFrom: "detail" };
};
for (const s of SOURCES) {
  const st = (report.sources[s.key] = { jurisdiction: s.jur, sourceRows: 0, linked: 0, unlinked: 0, unlinkedByReason: {}, sourceDates: {} });
  const linked = readJsonl(`${SNAP}/${s.dir}/linked-permits.jsonl`);
  const unlinked = readJsonl(`${SNAP}/${s.dir}/unlinked.jsonl`);
  st.linked = linked.length;
  st.unlinked = unlinked.length;
  st.sourceRows = linked.length + unlinked.length;
  for (const u of unlinked) bump(st.unlinkedByReason, u.reason);
  for (const r of [...linked, ...unlinked]) {
    const v = r.application_received_date ?? r.record?.application_received_date;
    if (!v) continue;
    const d = (st.sourceDates.application_received_date ??= { min: v, max: v });
    if (v < d.min) d.min = v; if (v > d.max) d.max = v;
  }
  if (s.key === "accela-aca") {
    st.linkedWithCapDetail = linked.filter(hasDetail).length;
    const dd = linked.filter(hasDetail).map((r) => r.application_received_date).filter(Boolean).sort();
    st.capDetailApplicationDates = dd.length ? { min: dd[0], max: dd.at(-1) } : null;
  }
  for (const r of linked) {
    if (r.jurisdictionKey !== s.jur) throw new Error(`${s.key}: ${r.sourceRecordId} jurisdiction ${r.jurisdictionKey}`);
    if ("typeHint" in r || "typeHint" in (r.sourcePayload ?? {})) throw new Error(`${s.key}: ${r.sourceRecordId} carries typeHint`);
    if (s.key === "accela-aca" && !/\/Cap\/CapDetail\.aspx\?/.test(r.sourceUrl)) {
      if (!/TMP/.test(r.permit_number)) throw new Error(`accela: non-temporary ${r.sourceRecordId} without a detail url`);
      bump(st, "excludedAcaTemporaryRecord");
      continue;
    }
    const { record, mappedFrom } = s.key === "accela-aca" ? mapAccela(r) : { record: s.map(r), mappedFrom: "list" };
    quarantine(st, record);
    candidates.push({ source: s.key, jur: s.jur, parcel: r.parcel_identifier, sourceRecordId: r.sourceRecordId, record, mappedFrom });
  }
}
{
  const s = { key: "smyrna-arcgis-legacy", jur: "smyrna" };
  const st = (report.sources[s.key] = { jurisdiction: s.jur, sourceRows: 0, linked: 0, unlinked: 0, unlinkedByReason: {}, byLayer: {} });
  const rows = readJsonl(`${SNAP}/smyrna-legacy-arcgis-vm/smyrna-arcgis-permits.jsonl`);
  const pages = new Map();
  for (const row of rows) {
    if (!pages.has(row.layer)) {
      const pg = JSON.parse(readFileSync(`${SNAP}/smyrna-legacy-arcgis-vm/${row.layer}.p0.json`, "utf8"));
      if (pg.exceededTransferLimit) throw new Error(`${row.layer}: page 0 exceeded the transfer limit`);
      pages.set(row.layer, new Map(pg.features.map((f) => [f.attributes.OBJECTID, JSON.stringify(f.attributes)])));
    }
    if (pages.get(row.layer).get(row.attributes.OBJECTID) !== JSON.stringify(row.attributes)) throw new Error(`${row.layer} ${row.attributes.OBJECTID}: jsonl row differs from the raw page`);
  }
  const { seed } = await loadSeed();
  st.sourceRows = rows.length;
  const order = (l) => (l === "SpecialHazardFloodPermits" ? 1 : 0);
  for (const row of [...rows].sort((a, b) => order(a.layer) - order(b.layer) || a.layer.localeCompare(b.layer) || a.attributes.OBJECTID - b.attributes.OBJECTID)) {
    bump(st.byLayer, row.layer);
    const f = smyrnaLegacyFields(row.attributes);
    const link = linkRecord({ parcelPrinted: f.parcel, address: f.address }, seed);
    if (!link.parcel) { st.unlinked++; bump(st.unlinkedByReason, link.reason); continue; }
    st.linked++;
    candidates.push({ source: s.key, jur: s.jur, parcel: link.parcel, sourceRecordId: `${row.layer}:${row.attributes.OBJECTID}`, record: mapSmyrnaLegacy(row), mappedFrom: "list" });
  }
}

// ---- Classify -------------------------------------------------------------------------------
const dateOf = (rec) => rec.permit_issue_date ?? rec.application_received_date ?? null;
const keptByParcel = new Map();
const keptNumberJur = new Set();
const outcome = {};
const dateRange = {};
const enriched = new Map(); // `${parcel}|${file}` -> {parcel, name, obj, source, fields}
const enrichment = {};
const seenBase = new Set();
const typeLabels = {};
for (const c of candidates) {
  const o = (outcome[c.source] ??= { linked: 0, inBase: 0, inBaseEnriched: 0, inBaseDetailNoGain: 0, inBaseValueChangedKept: 0, parcelNotInCountyGroup: 0, sameNumberSameParcelInCounty: 0, sameNumberSameJurisdictionInCounty: 0, sameNumberIn191: 0, sameNumberInBaseAdded: 0, sameNumberInNewSources: 0, sameParcelDateType: 0, netNew: 0, netNewFromCapDetail: 0, netNewProperties: 0, unmappedType: 0, nullStatus: 0 });
  o.linked++;
  const key = `${c.source}|${c.record.request_identifier}`;
  const b = baseByKey.get(key);
  if (b && !seenBase.has(key)) {
    seenBase.add(key);
    o.inBase++;
    const old = b.rec.obj;
    const e = () => (enrichment[c.source] ??= { fieldsAdded: {}, valueChangedKept: {}, valueReplacedFromDetail: {}, fieldsDropped: {}, byOrigin: {} });
    const baseDetailMapped = c.source === "accela-aca" && detailMappedIds.has(c.sourceRecordId);
    if (c.source === "accela-aca" && c.mappedFrom === "detail" && !baseDetailMapped) {
      // #234 record mapped from the list row; its CapDetail page is now held.
      const nw = c.record;
      const add = Object.keys(nw).filter((k) => isSet(nw[k]) && !isSet(old[k]));
      if (!add.length) { o.inBaseDetailNoGain++; continue; }
      // The page prints a parcel that contradicts the #234 placement: keep the #234 record as is.
      if (c.parcel !== b.parcel) {
        o.inBaseDetailParcelContradicts = (o.inBaseDetailParcelContradicts ?? 0) + 1;
        (report.detailParcelContradictsBase ??= []).push({ capId: c.sourceRecordId, baseParcel: b.parcel, detailParcel: c.parcel });
        continue;
      }
      o.inBaseEnriched++;
      const en = e();
      bump(en.byOrigin, b.rec.origin);
      for (const k of add) bump(en.fieldsAdded, k);
      for (const k of Object.keys(nw)) if (isSet(nw[k]) && isSet(old[k]) && JSON.stringify(nw[k]) !== JSON.stringify(old[k])) bump(en.valueReplacedFromDetail, k);
      for (const k of Object.keys(old)) if (!(k in nw)) bump(en.fieldsDropped, k);
      if (old.improvement_status && !nw.improvement_status) bump(en.valueReplacedFromDetail, "improvement_status->null");
      if (old.application_received_date && nw.application_received_date !== old.application_received_date) throw new Error(`accela ${c.sourceRecordId}: list application date ${old.application_received_date} -> ${nw.application_received_date}`);
      enriched.set(`${b.parcel}|${b.rec.name}`, { parcel: b.parcel, name: b.rec.name, obj: nw, source: c.source, fields: add, origin: b.rec.origin, mode: "rebuilt-from-capdetail", oldStatus: old.improvement_status ?? null, oldApplicationDate: old.application_received_date ?? null, newApplicationDate: nw.application_received_date ?? null });
      continue;
    }
    // Same mapping as before (or a CapDetail-mapped Accela record): fill null/absent fields only, never change a value.
    if (c.source === "accela-aca" && c.parcel !== b.parcel) {
      o.inBaseDetailParcelContradicts = (o.inBaseDetailParcelContradicts ?? 0) + 1;
      (report.detailParcelContradictsBase ??= []).push({ capId: c.sourceRecordId, baseParcel: b.parcel, detailParcel: c.parcel, path: "null-fill" });
      continue;
    }
    const add = Object.keys(c.record).filter((k) => isSet(c.record[k]) && !isSet(old[k]));
    const changed = Object.keys(c.record).filter((k) => isSet(c.record[k]) && isSet(old[k]) && JSON.stringify(c.record[k]) !== JSON.stringify(old[k]));
    if (changed.length) { o.inBaseValueChangedKept++; for (const k of changed) bump(e().valueChangedKept, k); }
    if (add.length) {
      if (c.source === "accela-aca" && !baseDetailMapped) { o.listMappedListRowGainKept = (o.listMappedListRowGainKept ?? 0) + 1; continue; }
      o.inBaseEnriched++;
      const en = e();
      bump(en.byOrigin, b.rec.origin);
      for (const k of add) bump(en.fieldsAdded, k);
      const out = {};
      for (const k of [...Object.keys(c.record), ...Object.keys(old)]) if (!(k in out)) out[k] = isSet(old[k]) ? old[k] : (k in c.record ? c.record[k] : old[k]);
      const restored = add.includes("application_received_date");
      if (restored && !detailNoDate.has(key)) throw new Error(`accela ${c.sourceRecordId}: application date added outside the base CapDetail records`);
      enriched.set(`${b.parcel}|${b.rec.name}`, { parcel: b.parcel, name: b.rec.name, obj: out, source: c.source, fields: add, origin: b.rec.origin, mode: restored ? "application-date-restored" : "null-fill", oldStatus: old.improvement_status ?? null, oldApplicationDate: old.application_received_date ?? null, newApplicationDate: out.application_received_date ?? null });
    }
    continue;
  }
  if (b) { o.inBase++; continue; } // a second row with the same request identifier (legacy flood layer)
  if (!existsSync(path.join(COUNTY, `${c.parcel}.zip`))) { o.parcelNotInCountyGroup++; continue; }
  const n = normalizePermitNumber(c.record.permit_number);
  const county = countyByParcel.get(c.parcel) ?? [];
  if (n && county.some((p) => p.n === n)) { o.sameNumberSameParcelInCounty++; continue; }
  if (n && countyNumberJur.has(`${c.jur}|${n}`)) { o.sameNumberSameJurisdictionInCounty++; continue; }
  if (n && base191NumberJur.has(`${c.jur}|${n}`)) { o.sameNumberIn191++; continue; }
  if (n && baseAddedNumberJur.has(`${c.jur}|${n}`)) { o.sameNumberInBaseAdded++; continue; }
  if (n && keptNumberJur.has(`${c.jur}|${n}`)) { o.sameNumberInNewSources++; continue; }
  const d = dateOf(c.record);
  const t = c.record.improvement_type;
  if (d && t) {
    const others = [
      ...county.map((p) => ({ from: "county", n: p.n, dates: [p.d, p.a], t: p.t })),
      ...(base.get(c.parcel)?.records ?? []).filter((r) => r.source !== c.source).map((r) => ({ from: r.origin === "pr191" ? "pr191" : `${r.origin}:${r.source}`, n: r.obj.permit_number, dates: [r.obj.permit_issue_date, r.obj.application_received_date], t: r.obj.improvement_type })),
      ...(keptByParcel.get(c.parcel) ?? []).filter((k) => k.source !== c.source).map((k) => ({ from: k.source, n: k.rec.permit_number, dates: [k.rec.permit_issue_date, k.rec.application_received_date], t: k.rec.improvement_type })),
    ];
    const hit = others.find((x) => x.t === t && x.dates.includes(d));
    if (hit) {
      o.sameParcelDateType++;
      ((report.sameParcelDateTypeExamples ??= {})[c.source] ??= []).length < 4 && report.sameParcelDateTypeExamples[c.source].push({ parcel: c.parcel, permit: c.record.permit_number, date: d, type: t, matched: hit });
      continue;
    }
  }
  if (n) keptNumberJur.add(`${c.jur}|${n}`);
  if (!keptByParcel.has(c.parcel)) keptByParcel.set(c.parcel, []);
  keptByParcel.get(c.parcel).push({ source: c.source, rec: c.record, sourceRecordId: c.sourceRecordId });
  o.netNew++;
  if (c.mappedFrom === "detail") o.netNewFromCapDetail++;
  if (!t) o.unmappedType++;
  if (!c.record.improvement_status) o.nullStatus++;
  const dr = (dateRange[c.source] ??= {});
  for (const f of ["permit_issue_date", "application_received_date", "completion_date"]) {
    const v = c.record[f];
    if (!v) continue;
    const r = (dr[f] ??= { count: 0, min: v, max: v });
    r.count++; if (v < r.min) r.min = v; if (v > r.max) r.max = v;
  }
}
for (const [, ks] of keptByParcel) for (const s of new Set(ks.map((k) => k.source))) outcome[s].netNewProperties++;
const baseMissing = [...baseByKey.keys()].filter((k) => !seenBase.has(k));

// ---- Write children -------------------------------------------------------------------------
const recordOrder = (a, b) =>
  String(dateOf(a.rec) ?? "").localeCompare(String(dateOf(b.rec) ?? "")) ||
  String(a.rec.permit_number ?? "").localeCompare(String(b.rec.permit_number ?? "")) ||
  String(a.sourceRecordId).localeCompare(String(b.sourceRecordId));
function writeZip(file, files) {
  const zip = new AdmZip();
  for (const name of [...files.keys()].sort()) zip.addFile(name, files.get(name));
  zip.writeZip(`${file}.tmp`);
  renameSync(`${file}.tmp`, file);
}
const enrichedByParcel = new Map();
for (const e of enriched.values()) { if (!enrichedByParcel.has(e.parcel)) enrichedByParcel.set(e.parcel, []); enrichedByParcel.get(e.parcel).push(e); }
const records = { property_improvement: 0, property_has_property_improvement: 0, property: 0 };
const children = [];
const parcels = [...new Set([...base.keys(), ...keptByParcel.keys()])].sort();
if (!measureOnly) {
  if (existsSync(OUT)) rmSync(OUT, { recursive: true });
  mkdirSync(OUT, { recursive: true });
}
let changedBase = 0;
for (const parcel of parcels) {
  const b = base.get(parcel);
  const add = [...(keptByParcel.get(parcel) ?? [])].sort(recordOrder);
  let files, prefix, rels = [], count;
  if (b) {
    files = new Map(b.files);
    prefix = b.prefix;
    const root = JSON.parse(files.get(b.rootName).toString("utf8"));
    rels = [...root.relationships.property_has_property_improvement];
    count = b.records.length;
    for (const e of enrichedByParcel.get(parcel) ?? []) files.set(e.name, Buffer.from(JSON.stringify(e.obj)));
  } else {
    const seed = seedFiles(readFileSync(path.join(COUNTY, `${parcel}.zip`)));
    files = new Map(seed.files);
    prefix = seed.prefix;
    count = 0;
  }
  if (b && add.length) changedBase++;
  for (const k of add) {
    count++;
    const recFile = `property_improvement_${count}.json`;
    const relFile = `relationship_property_property_improvement_${count}.json`;
    if (files.has(prefix + recFile) || files.has(prefix + relFile)) throw new Error(`${parcel}: ${recFile} already present`);
    files.set(prefix + recFile, Buffer.from(JSON.stringify(k.rec)));
    files.set(prefix + relFile, Buffer.from(JSON.stringify({ from: { "/": "./property.json" }, to: { "/": `./${recFile}` } })));
    rels.push({ "/": `./${relFile}` });
  }
  const root = { label: PI_LABEL, relationships: { property_has_property_improvement: rels } };
  const rootBuf = Buffer.from(JSON.stringify(root));
  if (b && !add.length && Buffer.compare(rootBuf, b.files.get(b.rootName)) !== 0) throw new Error(`${parcel}: rebuilt #265 root differs`);
  files.set(`${prefix}${SCHEMAS.propertyImprovement}.json`, rootBuf);
  records.property_improvement += rels.length;
  records.property_has_property_improvement += rels.length;
  records.property++;
  children.push({ parcel, from265: b ? b.records.length : 0, added: add.length, enriched: (enrichedByParcel.get(parcel) ?? []).length, sources: [...new Set(add.map((k) => k.source))].join("+") });
  if (!measureOnly) writeZip(path.join(OUT, `${parcel}.zip`), files);
}

for (const o of Object.values(outcome)) for (const [k, v] of Object.entries(o)) bump(report.totals, k, v);
const enrichedList = [...enriched.values()];
Object.assign(report, {
  generatedAt: new Date().toISOString(),
  mode: measureOnly ? "measure-only" : "build",
  schemas: SCHEMAS,
  out: measureOnly ? null : OUT,
  snapshotFrozenAt: readFileSync(`${SNAP}/FROZEN_AT`, "utf8").trim(),
  countyIndex: { zips: countyIndex.zips, parcelsWithPermits: countyIndex.parcelsWithPermits, records: countyIndex.records },
  base265: { children: base.size, records: baseCounts.pr191 + baseCounts.pr219 + baseCounts.pr231 + baseCounts.pr234 + baseCounts.pr265, from191: baseCounts.pr191, added219: baseCounts.pr219, added231: baseCounts.pr231, added234: baseCounts.pr234, added265: baseCounts.pr265, addedBySource: baseCounts.bySource, addedByOriginSource: baseCounts.byOriginSource, accelaRowsWithCapDetailIn231Snapshot: detail231Ids.size, accelaRowsWithCapDetailIn265Snapshot: detail265Ids.size, accelaCapDetailMappedInBase: detailMappedHow, accelaCapDetailRecordsWithoutApplicationDate: detailNoDate.size, childrenWithAddedPermits: changedBase, childrenWithEnrichedRecords: enrichedByParcel.size, recordsEnriched: enriched.size, notSeenInSnapshot: baseMissing.length, notSeenExamples: baseMissing.slice(0, 5) },
  accelaCapDetailCheck: detailCheck,
  enrichment,
  enrichedAccelaStatusTransitions: enrichedList.filter((e) => e.mode === "rebuilt-from-capdetail").reduce((a, e) => (bump(a, `${e.oldStatus ?? "null"} -> ${e.obj.improvement_status ?? "null"}`), a), {}),
  enrichedAccelaTypes: enrichedList.filter((e) => e.mode === "rebuilt-from-capdetail").reduce((a, e) => (bump(a, `${e.obj.improvement_type ?? "null"}${e.obj.improvement_action ? `/${e.obj.improvement_action}` : ""}`), a), {}),
  enrichedByMode: enrichedList.reduce((a, e) => (bump(a, `${e.source}:${e.mode}`), a), {}),
  enrichedByModeOrigin: enrichedList.reduce((a, e) => (bump(a, `${e.source}:${e.mode}:${e.origin}`), a), {}),
  enrichedAccelaApplicationDates: (() => { const d = enrichedList.filter((e) => e.source === "accela-aca").map((e) => e.newApplicationDate).filter(Boolean).sort(); return d.length ? { min: d[0], max: d.at(-1), count: d.length } : null; })(),
  applicationDatesRestored: (() => { const r = enrichedList.filter((e) => e.mode === "application-date-restored"); const d = r.map((e) => e.newApplicationDate).sort(); return { count: r.length, byOrigin: r.reduce((a, e) => (bump(a, e.origin), a), {}), min: d[0] ?? null, max: d.at(-1) ?? null }; })(),
  accelaDetailMappedNotRestored: [...detailNoDate].filter((k) => ![...enriched.values()].some((e) => e.mode === "application-date-restored" && `${e.source}|${e.obj.request_identifier}` === k)),
  outcome,
  netNewDateRange: dateRange,
  children: children.length,
  newChildren: children.filter((c) => !c.from265).length,
  records: { ...records, address: records.property, parcel: records.property, address_has_parcel: records.property },
});
mkdirSync(`${PUB}/property_improvement`, { recursive: true });
writeFileSync(`${PUB}/property_improvement/build-report.json`, `${JSON.stringify(report, null, 2)}\n`);
writeFileSync(`${PUB}/property_improvement/children.csv`, `parcel,from265,added,enriched,sources\n${children.map((c) => `${c.parcel},${c.from265},${c.added},${c.enriched},${c.sources}`).join("\n")}\n`);
writeFileSync(`${PUB}/property_improvement/enriched.jsonl`, enrichedList.map((e) => JSON.stringify({ parcel: e.parcel, file: e.name, source: e.source, origin: e.origin, mode: e.mode, fieldsAdded: e.fields, oldStatus: e.oldStatus, oldApplicationDate: e.oldApplicationDate, newApplicationDate: e.newApplicationDate ?? null })).join("\n") + (enriched.size ? "\n" : ""));
console.log(JSON.stringify({ ...report, sameParcelDateTypeExamples: undefined }, null, 2));
