#!/usr/bin/env node
/**
 * Build the Cobb `property_improvement` superset group for permits-20261128:
 * every record of Atlas PR #191 (data/groups/cobb/full-20261126/property_improvement),
 * kept byte for byte, plus the net-new permits of the frozen snapshot sources.
 *
 *   cd "$ORACLE_RUNTIME_DIR" && node "$COBB_CODE_DIR/transform/permits/build-superset-20261128.mjs" [--measure-only 1]
 *
 * Linking: the snapshot rows were linked by the harvest (src/permits/seed-link.mjs rules:
 * exact PARID / single-account land PIN, else one unique exact situs). Smyrna legacy
 * ArcGIS rows are linked here with the same function (capture/permits/permit-browser/snapshot.mjs
 * linkRecord). A permit needs a parcel that is in the published County group (its Seed
 * data group and property.json are reused, so the property CID is the County one), as in
 * #191; others are counted and left out.
 *
 * Dedupe, in order, for each new permit:
 *   1. permit number (trimmed, uppercased) + jurisdiction:
 *      a. a County-group record on the same parcel has that number (the #191 rule);
 *      b. a County-group record on another parcel of the same jurisdiction (tax district) has it;
 *      c. a #191 record of the same jurisdiction has it;
 *      d. a new permit of the same jurisdiction already kept has it.
 *   2. parcel + date + type: a record of another source on the same parcel (County,
 *      #191, or a kept new permit of another source) has the same date (issue or
 *      application) and the same non-null lexicon improvement_type.
 */
import { createHash } from "node:crypto";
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
const PUB = "data/publish/cobb/permits-20261128";
const SNAP = `${PUB}/snapshot`;
const BASE = "data/groups/cobb/full-20261126/property_improvement";
const COUNTY = "data/groups/cobb/full-20261126/county";
const OUT = args.out ?? "data/groups/cobb/permits-20261128/property_improvement";
const PI_LABEL = "Property Improvement";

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
const bump = (o, k, n = 1) => { o[k] = (o[k] ?? 0) + n; };
const readJsonl = (f) => readFileSync(f, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
const sha256 = (b) => createHash("sha256").update(b).digest("hex");

// ---- Inputs ---------------------------------------------------------------------------------
const seedRows = parseCsvRecords(readFileSync("data/seeds/cobb.csv", "utf8"));
const jurOfParcel = new Map(seedRows.map((r) => [r.parcel_id, ROUTE_TO_JUR[cobbPermitRoutingToken(r.tax_dist)] ?? null]));

const countyIndex = JSON.parse(readFileSync(`${PUB}/work/county-permits-index.json`, "utf8"));
const countyByParcel = new Map(Object.entries(countyIndex.idx));
const countyNumberJur = new Set();
for (const [parcel, ps] of countyByParcel) for (const p of ps) if (p.n) countyNumberJur.add(`${jurOfParcel.get(parcel)}|${p.n}`);

// #191 children, kept byte for byte.
const base191Jur = new Map(readFileSync("data/publish/cobb/full-20261126/property_improvement/children.csv", "utf8").trim().split("\n").slice(1).map((l) => l.split(",")).map(([p, j]) => [p, j]));
const base = new Map(); // parcel -> {files: Map, prefix, records: [{name, buf, obj}], jur}
const base191NumberJur = new Set();
let base191Records = 0;
for (const name of readdirSync(BASE).filter((n) => n.endsWith(".zip")).sort()) {
  const parcel = name.slice(0, -4);
  const zip = new AdmZip(path.join(BASE, name));
  const files = new Map();
  for (const e of zip.getEntries()) if (!e.isDirectory) files.set(e.entryName, e.getData());
  const rootName = [...files.keys()].find((k) => k.endsWith(`${SCHEMAS.propertyImprovement}.json`));
  const prefix = rootName.slice(0, rootName.length - `${SCHEMAS.propertyImprovement}.json`.length);
  const root = JSON.parse(files.get(rootName).toString("utf8"));
  const records = root.relationships.property_has_property_improvement.map((l) => {
    const rel = JSON.parse(files.get(prefix + l["/"].replace(/^\.\//, "")).toString("utf8"));
    const recName = prefix + rel.to["/"].replace(/^\.\//, "");
    const buf = files.get(recName);
    const obj = JSON.parse(buf.toString("utf8"));
    if (Buffer.compare(Buffer.from(JSON.stringify(obj)), buf) !== 0) throw new Error(`${parcel}: ${recName} is not canonical JSON`);
    return { name: recName, buf, obj };
  });
  const jur = base191Jur.get(parcel);
  if (!jur) throw new Error(`${parcel} missing from #191 children.csv`);
  for (const r of records) {
    const n = normalizePermitNumber(r.obj.permit_number);
    if (n) base191NumberJur.add(`${jur}|${n}`);
  }
  base191Records += records.length;
  base.set(parcel, { files, prefix, rootName, records, jur });
}

// ---- New candidates (frozen snapshot) -------------------------------------------------------
const SOURCES = [
  { key: "accela-aca", jur: "cobb-unincorporated", dir: "cobb-unincorporated", map: (r) => mapAccelaAca(r) },
  { key: "austell-opengov", jur: "austell", dir: "austell", map: (r) => mapOpenGov(r, "austellga") },
  { key: "smyrna-opengov", jur: "smyrna", dir: "smyrna", map: (r) => mapOpenGov(r, "smyrnaga") },
];
const report = { sources: {}, totals: {} };
const candidates = [];
for (const s of SOURCES) {
  const st = (report.sources[s.key] = { jurisdiction: s.jur, sourceRows: 0, linked: 0, unlinked: 0, unlinkedByReason: {}, dates: {} });
  const linked = readJsonl(`${SNAP}/${s.dir}/linked-permits.jsonl`);
  const unlinked = readJsonl(`${SNAP}/${s.dir}/unlinked.jsonl`);
  st.linked = linked.length;
  st.unlinked = unlinked.length;
  st.sourceRows = linked.length + unlinked.length;
  for (const u of unlinked) bump(st.unlinkedByReason, u.reason);
  for (const r of linked) {
    if (r.jurisdictionKey !== s.jur) throw new Error(`${s.key}: ${r.sourceRecordId} jurisdiction ${r.jurisdictionKey}`);
    // ACA temporary (unsubmitted) records: no CapDetail link, so no reproducible request.
    if (s.key === "accela-aca" && !/\/Cap\/CapDetail\.aspx\?/.test(r.sourceUrl)) {
      if (!/TMP/.test(r.permit_number)) throw new Error(`accela: non-temporary ${r.sourceRecordId} without a detail url`);
      bump(st, "excludedAcaTemporaryRecord");
      continue;
    }
    const record = s.map(r);
    // Quarantine impossible dates (migration placeholders such as 1901-02-01): value left out, permit kept.
    for (const f of ["permit_issue_date", "application_received_date", "final_inspection_date", "permit_close_date", "completion_date"]) {
      if (record[f] && (record[f] < "1990-01-01" || record[f] > "2026-11-28")) {
        bump(st, `quarantinedDate:${f}`);
        if (f === "completion_date") record[f] = null; else delete record[f];
      }
    }
    candidates.push({ source: s.key, jur: s.jur, parcel: r.parcel_identifier, sourceRecordId: r.sourceRecordId, record, raw: r });
  }
}
{
  const s = { key: "smyrna-arcgis-legacy", jur: "smyrna" };
  const st = (report.sources[s.key] = { jurisdiction: s.jur, sourceRows: 0, linked: 0, unlinked: 0, unlinkedByReason: {}, byLayer: {}, dates: {} });
  const rows = readJsonl(`${SNAP}/smyrna-legacy-arcgis-vm/smyrna-arcgis-permits.jsonl`);
  // The raw layer pages must hold every jsonl row (same OBJECTID and attributes).
  const pages = new Map();
  for (const row of rows) {
    if (!pages.has(row.layer)) {
      const pg = JSON.parse(readFileSync(`${SNAP}/smyrna-legacy-arcgis-vm/${row.layer}.p0.json`, "utf8"));
      if (pg.exceededTransferLimit) throw new Error(`${row.layer}: page 0 exceeded the transfer limit`);
      pages.set(row.layer, new Map(pg.features.map((f) => [f.attributes.OBJECTID, JSON.stringify(f.attributes)])));
    }
    if (pages.get(row.layer).get(row.attributes.OBJECTID) !== JSON.stringify(row.attributes)) throw new Error(`${row.layer} ${row.attributes.OBJECTID}: jsonl row differs from the raw page`);
  }
  for (const [layer, m] of pages) if (m.size !== rows.filter((r) => r.layer === layer).length) throw new Error(`${layer}: page has ${m.size} features, jsonl ${rows.filter((r) => r.layer === layer).length}`);
  const { seed } = await loadSeed();
  st.sourceRows = rows.length;
  // Yearly layers first, then the flood layer (it overlaps them).
  const order = (l) => (l === "SpecialHazardFloodPermits" ? 1 : 0);
  for (const row of [...rows].sort((a, b) => order(a.layer) - order(b.layer) || a.layer.localeCompare(b.layer) || a.attributes.OBJECTID - b.attributes.OBJECTID)) {
    bump(st.byLayer, row.layer);
    const f = smyrnaLegacyFields(row.attributes);
    const link = linkRecord({ parcelPrinted: f.parcel, address: f.address }, seed);
    if (!link.parcel) { st.unlinked++; bump(st.unlinkedByReason, link.reason); continue; }
    st.linked++;
    bump(st, `linkedBy:${link.linkResolution?.rule ?? "exact-parid"}`);
    candidates.push({ source: s.key, jur: s.jur, parcel: link.parcel, sourceRecordId: `${row.layer}:${row.attributes.OBJECTID}`, record: mapSmyrnaLegacy(row), raw: row });
  }
}

// ---- Classify -------------------------------------------------------------------------------
const dateOf = (rec) => rec.permit_issue_date ?? rec.application_received_date ?? null;
const keptByParcel = new Map(); // parcel -> [{source, rec}]
const keptNumberJur = new Set();
const outcome = {};
const dateRange = {};
for (const c of candidates) {
  const o = (outcome[c.source] ??= { linked: 0, parcelNotInCountyGroup: 0, sameNumberSameParcelInCounty: 0, sameNumberSameJurisdictionInCounty: 0, sameNumberIn191: 0, sameNumberInNewSources: 0, sameParcelDateType: 0, netNew: 0, netNewProperties: 0, unmappedType: 0, nullStatus: 0 });
  o.linked++;
  if (!existsSync(path.join(COUNTY, `${c.parcel}.zip`))) { o.parcelNotInCountyGroup++; continue; }
  const n = normalizePermitNumber(c.record.permit_number);
  const county = countyByParcel.get(c.parcel) ?? [];
  if (n && county.some((p) => p.n === n)) { o.sameNumberSameParcelInCounty++; continue; }
  if (n && countyNumberJur.has(`${c.jur}|${n}`)) { o.sameNumberSameJurisdictionInCounty++; continue; }
  if (n && base191NumberJur.has(`${c.jur}|${n}`)) { o.sameNumberIn191++; continue; }
  if (n && keptNumberJur.has(`${c.jur}|${n}`)) { o.sameNumberInNewSources++; continue; }
  const d = dateOf(c.record);
  const t = c.record.improvement_type;
  if (d && t) {
    const others = [
      ...county.map((p) => ({ from: "county", n: p.n, dates: [p.d, p.a], t: p.t })),
      ...(base.get(c.parcel)?.records ?? []).map((r) => ({ from: "pr191", n: r.obj.permit_number, dates: [r.obj.permit_issue_date, r.obj.application_received_date], t: r.obj.improvement_type })),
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
for (const [parcel, ks] of keptByParcel) for (const s of new Set(ks.map((k) => k.source))) outcome[s].netNewProperties++;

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
const records = { property_improvement: 0, property_has_property_improvement: 0, property: 0 };
const children = [];
const parcels = [...new Set([...base.keys(), ...keptByParcel.keys()])].sort();
if (!measureOnly) {
  if (existsSync(OUT)) rmSync(OUT, { recursive: true });
  mkdirSync(OUT, { recursive: true });
}
let changed191 = 0;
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
  } else {
    const seed = seedFiles(readFileSync(path.join(COUNTY, `${parcel}.zip`)));
    files = new Map(seed.files);
    prefix = seed.prefix;
    count = 0;
  }
  if (b && add.length) changed191++;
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
  if (b && !add.length && Buffer.compare(rootBuf, b.files.get(b.rootName)) !== 0) throw new Error(`${parcel}: rebuilt #191 root differs`);
  files.set(`${prefix}${SCHEMAS.propertyImprovement}.json`, rootBuf);
  records.property_improvement += rels.length;
  records.property_has_property_improvement += rels.length;
  records.property++;
  children.push({ parcel, from191: b ? b.records.length : 0, added: add.length, sources: [...new Set(add.map((k) => k.source))].join("+") });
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
  base191: { children: base.size, records: base191Records, childrenWithAddedPermits: changed191 },
  outcome,
  netNewDateRange: dateRange,
  children: children.length,
  records: { ...records, address: records.property, parcel: records.property, address_has_parcel: records.property },
});
mkdirSync(`${PUB}/property_improvement`, { recursive: true });
writeFileSync(`${PUB}/property_improvement/build-report.json`, `${JSON.stringify(report, null, 2)}\n`);
const listing = children.map((c) => `${c.parcel},${c.from191},${c.added},${c.sources}`).join("\n");
writeFileSync(`${PUB}/property_improvement/children.csv`, `parcel,from191,added,sources\n${listing}\n`);
console.log(JSON.stringify(report, null, 2));
