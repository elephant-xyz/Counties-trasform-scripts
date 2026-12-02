#!/usr/bin/env node
/**
 * Build a lexicon `property_improvement` data-group directory from a county's
 * permit pass, holding only the permits the published County group lacks.
 *
 *   node bin/build-permit-group.mjs --county cobb --job full-20261126 \
 *     [--data-dir data] [--profile bin/permit-group-profiles/cobb.mjs] \
 *     [--out data/groups/<county>/<job>/property_improvement] \
 *     [--report data/publish/<county>/<job>/property_improvement/build-report.json] \
 *     [--measure-only 1] [--manifest-check 0]
 *
 * Inputs (all under --data-dir):
 *   artifacts/permits/<county>/<job>/status/<parcel>.json   per-parcel link status
 *   artifacts/permits/<county>/<job>/extracted/<jur>/*.json normalized permit records
 *   artifacts/appraisal/<county>/<job>/<parcel>/transformed.zip  County-group permits
 *   groups/<county>/<job>/county/<parcel>.zip                County-group input (seed + property)
 *
 * Rules:
 *   - only permits with `link: linked` on their parcel;
 *   - a numbered permit (trimmed, uppercased) already on that parcel's County
 *     `property_improvement` records is left out, so no permit is in both groups;
 *     the same number twice on one parcel is kept once;
 *   - an unnumbered permit is kept unless it is plainly a duplicate: a County
 *     record of that parcel has the same issue date (the County number cannot be
 *     compared, and type vocabularies differ: Accela "Commercial: Remodel" is the
 *     assessor's REMODEL), or a numbered permit of that parcel has the same issue
 *     date and source type, or another unnumbered permit already kept has the same
 *     date/type/value;
 *   - each property child carries the County group's seed data-group root and
 *     its files byte for byte (so the property CID is the County group's), the
 *     County `property.json`, and the Property Improvement root with one
 *     `property_has_property_improvement` per permit. No contractor, company,
 *     person, licence or inspection records are written.
 *
 * Exit codes: 0 ok, 1 input failed a check, 2 could not run.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, renameSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import AdmZip from "adm-zip";

export const MANIFEST_URL = "https://lexicon.elephant.xyz/api/manifest";
export const SCHEMAS = {
  seed: "bafkreibhurphpjdq33ysit57jtzmdldgngepsdbsw4vm7esawth2ezgaxu",
  county: "bafkreia6tjziby3upxmidymud5iusd32urrztslgrudkwysc7ydmxoekuq",
  propertyImprovement: "bafkreicyzywzwhmguojpi2otgrwsyi37le3u4lnavljbxu76cnrudxaxfu",
};
const PI_LABEL = "Property Improvement";
// Lexicon property_improvement fields copied from the normalized record when set.
const DATE_FIELDS = ["permit_issue_date", "application_received_date", "final_inspection_date", "permit_close_date"];
// Normalized fields with no lexicon property_improvement field (reported, not written).
const NO_LEXICON_FIELD = ["description", "project_description", "estimated_job_value", "expiration_date", "opened_date", "workAddress", "inspections", "contractors"];

export const normalizePermitNumber = (v) => {
  if (v === null || v === undefined) return null;
  const s = String(v).trim().toUpperCase();
  return s || null;
};

// ---- County group --------------------------------------------------------------------------
/** County-group property_improvement records of one parcel from its transformed.zip bytes. */
export function countyPermits(zipBuffer) {
  const zip = new AdmZip(zipBuffer);
  const out = [];
  for (const e of zip.getEntries()) {
    if (!/(^|\/)property_improvement_\d+\.json$/.test(e.entryName)) continue;
    const r = JSON.parse(e.getData().toString("utf8"));
    out.push({
      number: normalizePermitNumber(r.permit_number),
      date: r.permit_issue_date ?? null,
      type: r.improvement_type ?? null,
    });
  }
  return out;
}

/** Seed root + its files, and property.json, from a County-group property zip (bytes kept). */
export function seedFiles(zipBuffer, seedSchema = SCHEMAS.seed) {
  const zip = new AdmZip(zipBuffer);
  const byName = new Map();
  let prefix = null;
  for (const e of zip.getEntries()) {
    if (e.isDirectory) continue;
    const base = path.posix.basename(e.entryName);
    const dir = path.posix.dirname(e.entryName);
    if (base === `${seedSchema}.json`) prefix = dir === "." ? "" : `${dir}/`;
    byName.set(e.entryName, e.getData());
  }
  if (prefix === null) throw new Error("no seed data-group root in the County-group zip");
  const files = new Map();
  const take = (rel) => {
    const name = `${prefix}${rel.replace(/^\.\//, "")}`;
    const buf = byName.get(name);
    if (!buf) throw new Error(`County-group zip lacks ${name}`);
    files.set(name, buf);
    return JSON.parse(buf.toString("utf8"));
  };
  const root = take(`${seedSchema}.json`);
  if (root.label !== "Seed") throw new Error(`seed root label ${root.label}`);
  const links = Object.values(root.relationships ?? {}).flatMap((v) => (Array.isArray(v) ? v : [v]));
  for (const link of links) {
    const rel = take(link["/"]);
    take(rel.from["/"]);
    take(rel.to["/"]);
  }
  take("./property.json");
  return { prefix, files };
}

// ---- Permit pass ---------------------------------------------------------------------------
/** Linked permits per parcel: [{parcel, jurisdiction, record}] with the extracted record. */
export function* linkedPermits(dataDir, county, job) {
  const jobDir = path.join(dataDir, "artifacts", "permits", county, job);
  const statusDir = path.join(jobDir, "status");
  const names = readdirSync(statusDir).filter((n) => n.endsWith(".json")).sort();
  for (const name of names) {
    const s = JSON.parse(readFileSync(path.join(statusDir, name), "utf8"));
    const linked = (s.permits ?? []).filter((p) => p.link === "linked");
    if (!linked.length) continue;
    const ext = JSON.parse(readFileSync(path.join(dataDir, s.artifacts.extracted), "utf8"));
    const byId = new Map((ext.records ?? []).map((r) => [r.sourceRecordId, r]));
    const raw = s.artifacts.raw ? JSON.parse(readFileSync(path.join(dataDir, s.artifacts.raw), "utf8")) : {};
    const bulkDirs = (raw.bulkSources ?? []).map((b) => ({ ...b, dir: path.resolve(jobDir, b.subdir) }));
    const records = linked.map((p) => {
      const r = byId.get(p.sourceRecordId);
      if (!r) throw new Error(`${s.parcel_id}: linked permit ${p.sourceRecordId} missing from ${s.artifacts.extracted}`);
      if (r.parcel_identifier !== s.parcel_id) throw new Error(`${s.parcel_id}: record ${p.sourceRecordId} is for ${r.parcel_identifier}`);
      return r;
    });
    yield { parcel: s.parcel_id, jurisdiction: s.jurisdictionKey, records, bulkDirs };
  }
}

// ---- Classification ------------------------------------------------------------------------
const recordOrder = (a, b) =>
  String(a.permit_issue_date ?? a.application_received_date ?? "").localeCompare(String(b.permit_issue_date ?? b.application_received_date ?? "")) ||
  String(a.permit_number ?? "").localeCompare(String(b.permit_number ?? "")) ||
  String(a.sourceRecordId).localeCompare(String(b.sourceRecordId));

/**
 * Split one parcel's linked permits against its County records.
 * Returns {keep, inCounty, dupNumber, dupUnnumbered} arrays of records.
 */
export function classifyParcel(records, county, profile) {
  const countyNumbers = new Set(county.map((c) => c.number).filter(Boolean));
  const out = { keep: [], inCounty: [], dupNumber: [], dupUnnumbered: [] };
  const seen = new Set();
  const sorted = [...records].sort(recordOrder);
  const numbered = sorted.filter((r) => normalizePermitNumber(r.permit_number));
  const keptUnnumbered = new Set();
  for (const r of sorted) {
    const n = normalizePermitNumber(r.permit_number);
    if (n) {
      if (countyNumbers.has(n)) out.inCounty.push(r);
      else if (seen.has(n)) out.dupNumber.push(r);
      else { seen.add(n); out.keep.push(r); }
      continue;
    }
    const date = r.permit_issue_date ?? null;
    const key = `${date}|${r.improvement_type}|${r.estimated_job_value ?? ""}`;
    const plainDup =
      date !== null &&
      (county.some((c) => c.date === date) ||
        numbered.some((o) => o.permit_issue_date === date && o.improvement_type === r.improvement_type) ||
        keptUnnumbered.has(key));
    if (plainDup) out.dupUnnumbered.push(r);
    else { keptUnnumbered.add(key); out.keep.push(r); }
  }
  return out;
}

export function sourceFor(profile, r) {
  const src = profile.sources[r.source_system];
  if (!src) throw new Error(`profile has no source ${r.source_system}`);
  return src;
}

// ---- Mapping -------------------------------------------------------------------------------
/** Normalized permit record -> lexicon property_improvement (only fields the source has). */
export function mapRecord(r, profile, ctx = {}) {
  const src = sourceFor(profile, r);
  const { source_http_request, request_identifier } = src.request(r, ctx);
  const { improvement_type, improvement_action } = src.type(r);
  const out = { source_http_request, request_identifier };
  const number = r.permit_number == null ? null : String(r.permit_number).trim() || null;
  if (number) out.permit_number = number;
  out.improvement_type = improvement_type;
  if (improvement_action) out.improvement_action = improvement_action;
  out.improvement_status = src.status(r);
  for (const f of DATE_FIELDS) if (r[f]) out[f] = r[f];
  out.completion_date = r.completion_date ?? null;
  out.contractor_type = null;
  out.permit_required = true;
  return out;
}

/** Files of one property child: seed files (verbatim) + PI root, records, relationships. */
export function buildChild(seed, mapped) {
  const files = new Map(seed.files);
  const rels = [];
  mapped.forEach((rec, i) => {
    const n = i + 1;
    files.set(`${seed.prefix}property_improvement_${n}.json`, Buffer.from(JSON.stringify(rec)));
    const relName = `relationship_property_property_improvement_${n}.json`;
    files.set(`${seed.prefix}${relName}`, Buffer.from(JSON.stringify({ from: { "/": "./property.json" }, to: { "/": `./property_improvement_${n}.json` } })));
    rels.push({ "/": `./${relName}` });
  });
  const root = { label: PI_LABEL, relationships: { property_has_property_improvement: rels } };
  files.set(`${seed.prefix}${SCHEMAS.propertyImprovement}.json`, Buffer.from(JSON.stringify(root)));
  return files;
}

function writeZip(file, files) {
  const zip = new AdmZip();
  for (const name of [...files.keys()].sort()) zip.addFile(name, files.get(name));
  const tmp = `${file}.tmp`;
  zip.writeZip(tmp);
  renameSync(tmp, file);
}

// ---- CLI -----------------------------------------------------------------------------------
function parseArgs(argv) {
  const o = { "data-dir": "data", "measure-only": "0" };
  for (let i = 0; i < argv.length; i += 2) {
    if (!argv[i].startsWith("--") || argv[i + 1] === undefined) throw new Error(`bad argument ${argv[i]}`);
    o[argv[i].slice(2)] = argv[i + 1];
  }
  for (const k of ["county", "job"]) if (!o[k]) throw new Error(`--${k} is required`);
  if (!/^[a-z0-9-]+$/.test(o.county) || !/^[A-Za-z0-9_.-]+$/.test(o.job)) throw new Error("bad --county/--job");
  o.profile ??= path.join(path.dirname(new URL(import.meta.url).pathname), "permit-group-profiles", `${o.county}.mjs`);
  o.out ??= path.join(o["data-dir"], "groups", o.county, o.job, "property_improvement");
  o.report ??= path.join(o["data-dir"], "publish", o.county, o.job, "property_improvement", "build-report.json");
  return o;
}

async function checkManifest() {
  const res = await fetch(process.env.ELEPHANT_SCHEMA_MANIFEST_URL || MANIFEST_URL);
  if (!res.ok) throw new Error(`lexicon manifest HTTP ${res.status}`);
  const m = await res.json();
  const want = { Seed: SCHEMAS.seed, County: SCHEMAS.county, Property_Improvement: SCHEMAS.propertyImprovement };
  for (const [k, cid] of Object.entries(want)) {
    if (m[k]?.ipfsCid !== cid) throw new Error(`live lexicon ${k} is ${m[k]?.ipfsCid}, mapper expects ${cid}`);
  }
}

const bump = (o, k, n = 1) => { o[k] = (o[k] ?? 0) + n; };

export async function main(argv) {
  const o = parseArgs(argv);
  const measureOnly = o["measure-only"] === "1";
  const profile = (await import(pathToFileURL(path.resolve(o.profile)).href)).default;
  if (!measureOnly && o["manifest-check"] !== "0") await checkManifest();
  const dataDir = o["data-dir"];
  const countyGroupDir = path.join(dataDir, "groups", o.county, o.job, "county");
  const appraisalDir = path.join(dataDir, "artifacts", "appraisal", o.county, o.job);

  const pagesCache = new Map();
  const ctxFor = (bulkDirs) => ({
    cloudpermitPages: (r) => {
      const b = bulkDirs.find((x) => x.snapshotSha256 === r.sourcePayload?.snapshotSha256) ?? bulkDirs.find((x) => x.jurisdictionKey === r.jurisdictionKey);
      if (!b) throw new Error(`no bulk snapshot for ${r.sourceRecordId}`);
      if (!pagesCache.has(b.dir)) {
        const snap = JSON.parse(readFileSync(path.join(b.dir, "snapshot.json"), "utf8"));
        if (snap.sha256 !== b.snapshotSha256) throw new Error(`snapshot ${b.dir} sha256 ${snap.sha256} != ${b.snapshotSha256}`);
        pagesCache.set(b.dir, profile.loadCloudpermitPages ? profile.loadCloudpermitPages(b.dir) : loadPagesDefault(b.dir));
      }
      return pagesCache.get(b.dir);
    },
  });

  const byJur = {};
  const totals = {};
  const unmappedTypes = {};
  const nullStatus = {};
  const droppedFields = {};
  const records = { property_improvement: 0, property_has_property_improvement: 0, property: 0, address: 0, parcel: 0, address_has_parcel: 0 };
  const missingFromCounty = [];
  const children = [];
  if (!measureOnly) {
    if (existsSync(o.out)) rmSync(o.out, { recursive: true });
    mkdirSync(o.out, { recursive: true });
  }
  for (const p of linkedPermits(dataDir, o.county, o.job)) {
    const j = (byJur[p.jurisdiction] ??= {});
    bump(j, "linked", p.records.length);
    bump(j, "unnumbered", p.records.filter((r) => !normalizePermitNumber(r.permit_number)).length);
    const tz = path.join(appraisalDir, p.parcel, "transformed.zip");
    const gz = path.join(countyGroupDir, `${p.parcel}.zip`);
    if (!existsSync(tz) || !existsSync(gz)) {
      missingFromCounty.push(p.parcel);
      bump(j, "parcelNotInCountyGroup");
      bump(j, "permitsOnParcelsNotInCountyGroup", p.records.length);
      continue;
    }
    const county = countyPermits(readFileSync(tz));
    const c = classifyParcel(p.records, county, profile);
    bump(j, "inCountyGroup", c.inCounty.length);
    bump(j, "duplicateNumberOnParcel", c.dupNumber.length);
    bump(j, "unnumberedPlainDuplicate", c.dupUnnumbered.length);
    const keptNumbered = c.keep.filter((r) => normalizePermitNumber(r.permit_number)).length;
    bump(j, "netNewNumbered", keptNumbered);
    bump(j, "netNewUnnumbered", c.keep.length - keptNumbered);
    bump(j, "netNew", c.keep.length);
    bump(j, "parcels", 1);
    if (c.keep.length) bump(j, "propertiesWithNetNew");
    if (measureOnly || !c.keep.length) continue;

    const ctx = ctxFor(p.bulkDirs);
    const mapped = c.keep.map((r) => {
      const m = mapRecord(r, profile, ctx);
      if (m.improvement_type === null) bump(unmappedTypes, `${p.jurisdiction}: ${r.improvement_type}`);
      if (m.improvement_status === null) bump(nullStatus, `${p.jurisdiction}: ${r.improvement_status}`);
      for (const f of NO_LEXICON_FIELD) {
        const v = r[f];
        if (v !== null && v !== undefined && !(Array.isArray(v) && !v.length) && v !== "") bump(droppedFields, `${p.jurisdiction}: ${f}`);
      }
      return m;
    });
    const seed = seedFiles(readFileSync(gz));
    writeZip(path.join(o.out, `${p.parcel}.zip`), buildChild(seed, mapped));
    children.push({ parcel: p.parcel, jurisdiction: p.jurisdiction, permits: mapped.length });
    records.property_improvement += mapped.length;
    records.property_has_property_improvement += mapped.length;
    for (const k of ["property", "address", "parcel", "address_has_parcel"]) records[k] += 1;
  }
  for (const j of Object.values(byJur)) for (const [k, v] of Object.entries(j)) bump(totals, k, v);
  const report = {
    county: o.county,
    job: o.job,
    generatedAt: new Date().toISOString(),
    mode: measureOnly ? "measure-only" : "build",
    schemas: SCHEMAS,
    out: measureOnly ? null : o.out,
    totals,
    byJurisdiction: byJur,
    parcelsNotInCountyGroup: missingFromCounty,
    ...(measureOnly ? {} : { children: children.length, records, unmappedTypes, nullStatus, sourceFieldsWithoutLexiconField: droppedFields }),
  };
  mkdirSync(path.dirname(o.report), { recursive: true });
  writeFileSync(o.report, `${JSON.stringify(report, null, 2)}\n`);
  if (!measureOnly) {
    const listing = children.map((c) => `${c.parcel},${c.jurisdiction},${c.permits}`).join("\n");
    writeFileSync(path.join(path.dirname(o.report), "children.csv"), `parcel,jurisdiction,permits\n${listing}\n`);
    report.childrenSha256 = createHash("sha256").update(listing).digest("hex");
  }
  const { children: _c, ...summary } = report;
  console.log(JSON.stringify({ ...summary, parcelsNotInCountyGroup: missingFromCounty.length }, null, 2));
  return report;
}

function loadPagesDefault() {
  throw new Error("profile does not define loadCloudpermitPages");
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(e?.stack ?? String(e));
    process.exit(/required|bad argument|bad --/.test(String(e?.message)) ? 2 : 1);
  });
}
