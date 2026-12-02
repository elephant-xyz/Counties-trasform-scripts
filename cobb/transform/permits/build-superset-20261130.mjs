#!/usr/bin/env node
/**
 * Build the Cobb `property_improvement` superset group for permits-20261130:
 * every record of Atlas PR #219 (data/groups/cobb/permits-20261128/property_improvement,
 * itself #191 + four sources), kept byte for byte, plus the net-new permits of the
 * frozen 2026-11-30 snapshot. A #219 record whose own source row now states a value the
 * #219 record left null or absent is enriched with that value (existing values are never
 * changed); the count is reported.
 *
 *   cd "$ORACLE_RUNTIME_DIR" && node "$COBB_CODE_DIR/transform/permits/build-superset-20261130.mjs" [--measure-only 1]
 *
 * Same rules as permits-20261128 (see its build-superset.mjs):
 *   - linking: the harvest's snapshot rows (src/permits/seed-link.mjs), Smyrna legacy ArcGIS
 *     linked here with capture/permits/permit-browser/snapshot.mjs linkRecord; a parcel must be in the
 *     published County group (#186); unlinked rows stay out;
 *   - ACA temporary (…TMP…) records with no CapDetail page are excluded;
 *   - mapping: ./sources.mjs (a verbatim copy of permits-20261128/bin/sources.mjs);
 *   - dedupe, in order, for each candidate that is not a #219 record itself:
 *       1. permit number (trimmed, uppercased) + jurisdiction:
 *          a. a County-group record on the same parcel has it;
 *          b. a County-group record on another parcel of the same jurisdiction has it;
 *          c. a #191 record of the same jurisdiction has it;
 *          d. a #219-added record of the same jurisdiction has it;
 *          e. a new permit of the same jurisdiction already kept has it;
 *       2. parcel + date + type: a record of another source on the same parcel (County, #191,
 *          a #219-added record of another source, or a kept new permit of another source)
 *          has the same date (issue or application) and the same non-null improvement_type.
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

const require = createRequire(import.meta.url);
const AdmZip = require("adm-zip");

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, all) => (i % 2 ? a : [...a, [v.replace(/^--/, ""), all[i + 1]]]), []));
const measureOnly = args["measure-only"] === "1";
const PUB = "data/publish/cobb/permits-20261130";
const SNAP = `${PUB}/snapshot`;
const BASE = "data/groups/cobb/permits-20261128/property_improvement";
const BASE_CHILDREN = "data/publish/cobb/permits-20261128/property_improvement/children.csv";
const BASE191_CHILDREN = "data/publish/cobb/full-20261126/property_improvement/children.csv";
const COUNTY = "data/groups/cobb/full-20261126/county";
const OUT = args.out ?? "data/groups/cobb/permits-20261130/property_improvement";
const PI_LABEL = "Property Improvement";
const MAX_DATE = "2026-11-30";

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

/** Source of a #219-added record, from its cited request. */
function sourceOf(rec) {
  const u = rec.source_http_request?.url ?? "";
  if (u.startsWith("https://aca-prod.accela.com/COBBCO/")) return "accela-aca";
  if (u.startsWith("https://api-east.viewpointcloud.com/v2/austellga/")) return "austell-opengov";
  if (u.startsWith("https://api-east.viewpointcloud.com/v2/smyrnaga/")) return "smyrna-opengov";
  if (u.startsWith("https://services2.arcgis.com/hE9igMm8RoNeQRbh/")) return "smyrna-arcgis-legacy";
  throw new Error(`unknown source for request ${u}`);
}
const isSet = (v) => v !== null && v !== undefined;

// ---- Inputs ---------------------------------------------------------------------------------
const seedRows = parseCsvRecords(readFileSync("data/seeds/cobb.csv", "utf8"));
const jurOfParcel = new Map(seedRows.map((r) => [r.parcel_id, ROUTE_TO_JUR[cobbPermitRoutingToken(r.tax_dist)] ?? null]));

const countyIndex = JSON.parse(readFileSync(`${PUB}/work/county-permits-index.json`, "utf8"));
const countyByParcel = new Map(Object.entries(countyIndex.idx));
const countyNumberJur = new Set();
for (const [parcel, ps] of countyByParcel) for (const p of ps) if (p.n) countyNumberJur.add(`${jurOfParcel.get(parcel)}|${p.n}`);

// #219 children, kept byte for byte (records 1..from191 are #191's, the rest #219-added).
const jur191 = new Map(csvRows(BASE191_CHILDREN).map(([p, j]) => [p, j]));
const from191Of = new Map(csvRows(BASE_CHILDREN).map(([p, f191]) => [p, Number(f191)]));
const base = new Map(); // parcel -> {files, prefix, rootName, records: [{name, obj, origin, source, jur}]}
const base191NumberJur = new Set();
const base219NumberJur = new Set();
const base219ByKey = new Map(); // `${source}|${request_identifier}` -> {parcel, rec}
const baseCounts = { pr191: 0, pr219: 0, bySource: {} };
for (const name of readdirSync(BASE).filter((n) => n.endsWith(".zip")).sort()) {
  const parcel = name.slice(0, -4);
  const zip = new AdmZip(path.join(BASE, name));
  const files = new Map();
  for (const e of zip.getEntries()) if (!e.isDirectory) files.set(e.entryName, e.getData());
  const rootName = [...files.keys()].find((k) => k.endsWith(`${SCHEMAS.propertyImprovement}.json`));
  const prefix = rootName.slice(0, rootName.length - `${SCHEMAS.propertyImprovement}.json`.length);
  const root = JSON.parse(files.get(rootName).toString("utf8"));
  const f191 = from191Of.get(parcel);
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
    return { name: recName, obj, origin: "pr219", source, jur: SOURCE_JUR[source] };
  });
  for (const r of records) {
    const n = normalizePermitNumber(r.obj.permit_number);
    if (r.origin === "pr191") { baseCounts.pr191++; if (n) base191NumberJur.add(`${r.jur}|${n}`); continue; }
    baseCounts.pr219++;
    bump(baseCounts.bySource, r.source);
    if (n) base219NumberJur.add(`${r.jur}|${n}`);
    const key = `${r.source}|${r.obj.request_identifier}`;
    if (!base219ByKey.has(key)) base219ByKey.set(key, { parcel, rec: r });
  }
  base.set(parcel, { files, prefix, rootName, records });
}

// ---- New candidates (frozen snapshot) -------------------------------------------------------
const SOURCES = [
  { key: "accela-aca", jur: "cobb-unincorporated", dir: "cobb-unincorporated", map: (r) => mapAccelaAca(r) },
  { key: "austell-opengov", jur: "austell", dir: "austell", map: (r) => mapOpenGov(r, "austellga") },
  { key: "smyrna-opengov", jur: "smyrna", dir: "smyrna", map: (r) => mapOpenGov(r, "smyrnaga") },
];
const report = { sources: {}, totals: {} };
const candidates = [];
const quarantine = (st, record) => {
  for (const f of ["permit_issue_date", "application_received_date", "final_inspection_date", "permit_close_date", "completion_date"]) {
    if (record[f] && (record[f] < "1990-01-01" || record[f] > MAX_DATE)) {
      bump(st, `quarantinedDate:${f}`);
      if (f === "completion_date") record[f] = null; else delete record[f];
    }
  }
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
  for (const r of linked) {
    if (r.jurisdictionKey !== s.jur) throw new Error(`${s.key}: ${r.sourceRecordId} jurisdiction ${r.jurisdictionKey}`);
    if (s.key === "accela-aca" && !/\/Cap\/CapDetail\.aspx\?/.test(r.sourceUrl)) {
      if (!/TMP/.test(r.permit_number)) throw new Error(`accela: non-temporary ${r.sourceRecordId} without a detail url`);
      bump(st, "excludedAcaTemporaryRecord");
      continue;
    }
    const record = s.map(r);
    quarantine(st, record);
    candidates.push({ source: s.key, jur: s.jur, parcel: r.parcel_identifier, sourceRecordId: r.sourceRecordId, record });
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
    candidates.push({ source: s.key, jur: s.jur, parcel: link.parcel, sourceRecordId: `${row.layer}:${row.attributes.OBJECTID}`, record: mapSmyrnaLegacy(row) });
  }
}

// ---- Classify -------------------------------------------------------------------------------
const dateOf = (rec) => rec.permit_issue_date ?? rec.application_received_date ?? null;
const keptByParcel = new Map();
const keptNumberJur = new Set();
const outcome = {};
const dateRange = {};
const enriched = new Map(); // record file name (in its parcel) -> {parcel, obj}
const enrichment = {};
const seen219 = new Set();
for (const c of candidates) {
  const o = (outcome[c.source] ??= { linked: 0, in219: 0, in219Enriched: 0, in219ValueChangedKept: 0, parcelNotInCountyGroup: 0, sameNumberSameParcelInCounty: 0, sameNumberSameJurisdictionInCounty: 0, sameNumberIn191: 0, sameNumberIn219: 0, sameNumberInNewSources: 0, sameParcelDateType: 0, netNew: 0, netNewProperties: 0, unmappedType: 0, nullStatus: 0 });
  o.linked++;
  // The #219 record of this very source row: enrich null/absent fields, never change a value.
  const key = `${c.source}|${c.record.request_identifier}`;
  const b = base219ByKey.get(key);
  if (b && !seen219.has(key)) {
    seen219.add(key);
    o.in219++;
    const old = b.rec.obj;
    const add = Object.keys(c.record).filter((k) => isSet(c.record[k]) && !isSet(old[k]));
    const changed = Object.keys(c.record).filter((k) => isSet(c.record[k]) && isSet(old[k]) && JSON.stringify(c.record[k]) !== JSON.stringify(old[k]));
    if (changed.length) { o.in219ValueChangedKept++; for (const k of changed) bump((enrichment[c.source] ??= { fieldsAdded: {}, valueChangedKept: {} }).valueChangedKept, k); }
    if (add.length) {
      o.in219Enriched++;
      const e = (enrichment[c.source] ??= { fieldsAdded: {}, valueChangedKept: {} });
      for (const k of add) bump(e.fieldsAdded, k);
      // Key order of the source mapper (the #219 shape), old values kept.
      const out = {};
      for (const k of [...Object.keys(c.record), ...Object.keys(old)]) if (!(k in out)) out[k] = isSet(old[k]) ? old[k] : (k in c.record ? c.record[k] : old[k]);
      enriched.set(`${b.parcel}|${b.rec.name}`, { parcel: b.parcel, name: b.rec.name, obj: out, source: c.source, fields: add });
    }
    continue;
  }
  if (b) { o.in219++; continue; } // a second row with the same request identifier (legacy flood layer)
  if (!existsSync(path.join(COUNTY, `${c.parcel}.zip`))) { o.parcelNotInCountyGroup++; continue; }
  const n = normalizePermitNumber(c.record.permit_number);
  const county = countyByParcel.get(c.parcel) ?? [];
  if (n && county.some((p) => p.n === n)) { o.sameNumberSameParcelInCounty++; continue; }
  if (n && countyNumberJur.has(`${c.jur}|${n}`)) { o.sameNumberSameJurisdictionInCounty++; continue; }
  if (n && base191NumberJur.has(`${c.jur}|${n}`)) { o.sameNumberIn191++; continue; }
  if (n && base219NumberJur.has(`${c.jur}|${n}`)) { o.sameNumberIn219++; continue; }
  if (n && keptNumberJur.has(`${c.jur}|${n}`)) { o.sameNumberInNewSources++; continue; }
  const d = dateOf(c.record);
  const t = c.record.improvement_type;
  if (d && t) {
    const others = [
      ...county.map((p) => ({ from: "county", n: p.n, dates: [p.d, p.a], t: p.t })),
      ...(base.get(c.parcel)?.records ?? []).filter((r) => r.source !== c.source).map((r) => ({ from: r.origin === "pr191" ? "pr191" : `pr219:${r.source}`, n: r.obj.permit_number, dates: [r.obj.permit_issue_date, r.obj.application_received_date], t: r.obj.improvement_type })),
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
const in219Missing = [...base219ByKey.keys()].filter((k) => !seen219.has(k));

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
let changed219 = 0;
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
  if (b && add.length) changed219++;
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
  if (b && !add.length && Buffer.compare(rootBuf, b.files.get(b.rootName)) !== 0) throw new Error(`${parcel}: rebuilt #219 root differs`);
  files.set(`${prefix}${SCHEMAS.propertyImprovement}.json`, rootBuf);
  records.property_improvement += rels.length;
  records.property_has_property_improvement += rels.length;
  records.property++;
  children.push({ parcel, from219: b ? b.records.length : 0, added: add.length, enriched: (enrichedByParcel.get(parcel) ?? []).length, sources: [...new Set(add.map((k) => k.source))].join("+") });
  if (!measureOnly) writeZip(path.join(OUT, `${parcel}.zip`), files);
}

for (const o of Object.values(outcome)) for (const [k, v] of Object.entries(o)) bump(report.totals, k, v);
Object.assign(report, {
  generatedAt: new Date().toISOString(),
  mode: measureOnly ? "measure-only" : "build",
  schemas: SCHEMAS,
  out: measureOnly ? null : OUT,
  snapshotFrozenAt: readFileSync(`${SNAP}/FROZEN_AT`, "utf8").trim(),
  countyIndex: { zips: countyIndex.zips, parcelsWithPermits: countyIndex.parcelsWithPermits, records: countyIndex.records },
  base219: { children: base.size, records: baseCounts.pr191 + baseCounts.pr219, from191: baseCounts.pr191, added219: baseCounts.pr219, added219BySource: baseCounts.bySource, childrenWithAddedPermits: changed219, childrenWithEnrichedRecords: enrichedByParcel.size, recordsEnriched: enriched.size, in219NotSeenInSnapshot: in219Missing.length, in219NotSeenExamples: in219Missing.slice(0, 5) },
  enrichment,
  outcome,
  netNewDateRange: dateRange,
  children: children.length,
  newChildren: children.filter((c) => !c.from219).length,
  records: { ...records, address: records.property, parcel: records.property, address_has_parcel: records.property },
});
mkdirSync(`${PUB}/property_improvement`, { recursive: true });
writeFileSync(`${PUB}/property_improvement/build-report.json`, `${JSON.stringify(report, null, 2)}\n`);
writeFileSync(`${PUB}/property_improvement/children.csv`, `parcel,from219,added,enriched,sources\n${children.map((c) => `${c.parcel},${c.from219},${c.added},${c.enriched},${c.sources}`).join("\n")}\n`);
writeFileSync(`${PUB}/property_improvement/enriched.jsonl`, [...enriched.values()].map((e) => JSON.stringify({ parcel: e.parcel, file: e.name, source: e.source, fieldsAdded: e.fields })).join("\n") + (enriched.size ? "\n" : ""));
console.log(JSON.stringify({ ...report, sameParcelDateTypeExamples: undefined }, null, 2));
