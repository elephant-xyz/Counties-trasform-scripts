// City of Las Vegas permit transform v2: v1 parcel output + NSCB contractors (offline).
// For every v1 parcel (data/transforms/clark/<job>/las-vegas/<apn>) this writes a clean,
// validate/hash-ready property dir at las-vegas-v2/<apn>/ with:
//   - the v1 seed + parcel + address + property_improvement_1 files (address.json regains
//     county_name "Clark", now in the live enum, exactly as CLI 2 seed mode writes it);
//   - Seed and Property_Improvement roots named by the LIVE manifest CIDs (resolved at run time);
//   - for the emitted permit, when it prints NSCB license number(s) and the harvested NSCB
//     license-detail record was found, prints that same number, and the license origin date
//     is not after the permit issue date: company (NSCB legal name), license, and the natural
//     persons NSCB names (principals + qualified individuals), linked by
//     property_improvement_has_contractor, contractor_has_license, contractor_has_person.
//     No NSCB match -> no company, license or person (permit fields are search keys only).
// Unchanged and identical-content files are hard links (disk budget); never edit them in place.
// No network except the lexicon manifest read. Ledger + summary in las-vegas-v2-meta/.
// Usage: node --env-file=.env scripts/clark-lv-transform-v2.mjs --shard 0 --shards 8 --workers 16
//        node --env-file=.env scripts/clark-lv-transform-v2.mjs --summary
import { mkdir, writeFile, readFile, readdir, link, rename, stat, appendFile, rm } from "node:fs/promises";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import path from "node:path";
import { permitLicenseKeys, parseNscbRecord, companyRecord, licenseRecord, personRecord, parsePersonName } from "../src/counties/clark/transforms/nscb-license.mjs";

const DATA = process.env.DATA_DIR;
const JOB = "full-20261128-permits";
const BASE = path.join(DATA, "transforms/clark", JOB);
const V1 = path.join(BASE, "las-vegas");
const OUT = path.join(BASE, "las-vegas-v2");
const META = path.join(BASE, "las-vegas-v2-meta");
const BLOBS = path.join(META, "blobs");
const NSCB = path.join(DATA, "artifacts/licenses/clark/nscb");
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const SHARD = Number(arg("--shard", 0)), SHARDS = Number(arg("--shards", 1)), WORKERS = Number(arg("--workers", 16));
const LIMIT = Number(arg("--limit", 0)) || Infinity;
const SFX = `shard${String(SHARD).padStart(2, "0")}of${SHARDS}`;
const OLD_SEED_ROOT = "bafkreibhurphpjdq33ysit57jtzmdldgngepsdbsw4vm7esawth2ezgaxu";
const OLD_PI_ROOT = "bafkreicyzywzwhmguojpi2otgrwsyi37le3u4lnavljbxu76cnrudxaxfu";

await mkdir(BLOBS, { recursive: true });

if (process.argv.includes("--summary")) {
  const s = { parcels: 0, permits: 0, permitsWithContractorPrinted: 0, permitsWithLicenseNumber: 0, permitsWithContractorName: 0, permitsWithNscbCompany: 0, permitsWithLicense: 0, permitsWithPerson: 0, companyRecords: 0, licenseRecords: 0, personRecords: 0, distinctCompanies: new Set(), distinctLicenses: new Set(), licenseKeyOutcomes: {}, personRejects: {}, byLayer: {}, skipped: {} };
  for (const f of (await readdir(META)).filter((x) => /^ledger-shard\d+of\d+\.ndjson$/.test(x)).sort()) {
    for (const line of (await readFile(path.join(META, f), "utf8")).split("\n")) {
      if (!line) continue;
      const r = JSON.parse(line);
      if (r.skipped) { s.skipped[r.skipped] = (s.skipped[r.skipped] ?? 0) + 1; continue; }
      s.parcels += 1; s.permits += 1;
      s.byLayer[r.layer] = (s.byLayer[r.layer] ?? 0) + 1;
      if (r.licenseKeys.length || r.contractorNamePrinted) s.permitsWithContractorPrinted += 1;
      if (r.licenseKeys.length) s.permitsWithLicenseNumber += 1;
      if (r.contractorNamePrinted) s.permitsWithContractorName += 1;
      if (r.companies.length) s.permitsWithNscbCompany += 1;
      if (r.licenses.length) s.permitsWithLicense += 1;
      if (r.persons > 0) s.permitsWithPerson += 1;
      s.companyRecords += r.companies.length; s.licenseRecords += r.licenses.length; s.personRecords += r.persons;
      r.companies.forEach((c) => s.distinctCompanies.add(c)); r.licenses.forEach((l) => s.distinctLicenses.add(l));
      for (const o of r.outcomes) s.licenseKeyOutcomes[o.outcome] = (s.licenseKeyOutcomes[o.outcome] ?? 0) + 1;
      for (const [k, v] of Object.entries(r.personRejects ?? {})) s.personRejects[k] = (s.personRejects[k] ?? 0) + v;
    }
  }
  s.distinctCompanies = s.distinctCompanies.size; s.distinctLicenses = s.distinctLicenses.size;
  const m = JSON.parse(await readFile(path.join(META, "run-context.json"), "utf8"));
  const out = { generatedAt: new Date().toISOString(), output: OUT, ...m, counts: s };
  await writeFile(path.join(META, "summary.json"), JSON.stringify(out, null, 1));
  console.log(JSON.stringify(out, null, 1));
  process.exit(0);
}

// Live manifest: data-group root CIDs resolved at run time (one fetch; cached for the run).
const manifestPath = path.join(META, "manifest.json");
let manifest;
try { manifest = JSON.parse(await readFile(manifestPath, "utf8")); }
catch {
  manifest = await (await fetch("https://lexicon.elephant.xyz/api/manifest")).json();
  await writeFile(manifestPath + `.${process.pid}`, JSON.stringify(manifest)); await rename(manifestPath + `.${process.pid}`, manifestPath);
}
const SEED_ROOT = manifest.Seed.ipfsCid, PI_ROOT = manifest.Property_Improvement.ipfsCid;

// NSCB index from the frozen done.ndjson snapshot (the paused harvest is never contacted).
const SNAP = path.join(META, "nscb-done-snapshot.ndjson");
const nscb = new Map();
for (const line of (await readFile(SNAP, "utf8")).split("\n")) {
  if (!line) continue;
  const d = JSON.parse(line);
  if (d.result !== "found") { nscb.set(d.license_number, { outcome: `nscb_${d.result}` }); continue; }
  let rec;
  try { rec = JSON.parse(gunzipSync(await readFile(path.join(NSCB, d.raw))).toString("utf8")); }
  catch { nscb.set(d.license_number, { outcome: "nscb_raw_unreadable" }); continue; }
  const p = parseNscbRecord(rec, d.receipts?.at(-1));
  nscb.set(d.license_number, p.reject ? { outcome: `nscb_${p.reject}` } : { outcome: "found", rec: p, raw: d.raw });
}

async function linkFile(src, dst) { await link(src, dst); }
async function shared(content, dst) { // identical content across parcels -> one blob, hard links
  const sha = createHash("sha256").update(content).digest("hex");
  const blob = path.join(BLOBS, `${sha}.json`);
  try { await stat(blob); } catch { const tmp = `${blob}.${process.pid}.${Math.random().toString(36).slice(2)}`; await writeFile(tmp, content); await rename(tmp, blob); }
  await link(blob, dst);
}
const permitTime = (a) => a.ISSDTTM ?? (a.ISSUE_DT ? Date.parse(`${String(a.ISSUE_DT).slice(0, 4)}-${String(a.ISSUE_DT).slice(4, 6)}-${String(a.ISSUE_DT).slice(6, 8)}`) || 0 : 0);

async function buildOne(apn) {
  const src = path.join(V1, apn), data = path.join(src, "property", "data");
  let done; try { done = JSON.parse(await readFile(path.join(src, "done.json"), "utf8")); } catch { return { apn, skipped: "v1_not_done" }; }
  if (done.emitted !== 1) return { apn, skipped: "v1_emitted_0" };
  const files = await readdir(data);
  const pi = JSON.parse(await readFile(path.join(data, "property_improvement_1.json"), "utf8"));
  let body; try { body = gunzipSync(await readFile(path.join(src, "raw", "permits.json.gz"))).toString("utf8"); } catch { body = await readFile(path.join(src, "raw", "permits.json"), "utf8"); }
  const feats = (JSON.parse(body).features ?? []).map((f) => f.attributes);
  const pn = (a) => (a.APNO != null ? String(a.APNO) : a.PERMIT_NUM != null ? String(a.PERMIT_NUM) : null);
  const a = feats.filter((x) => pn(x) === pi.permit_number).sort((x, y) => permitTime(y) - permitTime(x))[0];
  if (!a) throw new Error(`emitted permit ${pi.permit_number} not in kept raw body`);
  const dir = path.join(OUT, apn);
  await mkdir(dir, { recursive: true });
  for (const f of files) {
    if (f === `${OLD_PI_ROOT}.json` || f === "address.json") continue;
    if (f === `${OLD_SEED_ROOT}.json` || f === `${SEED_ROOT}.json`) { await linkFile(path.join(data, f), path.join(dir, `${SEED_ROOT}.json`)); continue; }
    if (f.startsWith("bafkrei")) throw new Error(`unexpected root file ${f}`);
    await linkFile(path.join(data, f), path.join(dir, f));
  }
  // address.json as CLI 2 seed mode now writes it (county_name restored, same key order).
  const ad = JSON.parse(await readFile(path.join(data, "address.json"), "utf8"));
  const { source_http_request, request_identifier, ...restAd } = ad;
  await writeFile(path.join(dir, "address.json"), JSON.stringify({ source_http_request, request_identifier, county_name: "Clark", ...restAd }));

  const keys = permitLicenseKeys(a);
  const contractorNamePrinted = Boolean(String(("NSCB" in a ? a.APPLICANT : a.CONT_NAME) ?? "").trim()); // search key only
  const outcomes = [];
  const byEnt = new Map(); // entId -> {recs: [...]}
  for (const k of keys) {
    const n = nscb.get(k);
    if (!n) { outcomes.push({ license: k, outcome: "not_looked_up" }); continue; }
    if (n.outcome !== "found") { outcomes.push({ license: k, outcome: n.outcome }); continue; }
    const r = n.rec;
    if (r.originDate && pi.permit_issue_date && r.originDate > pi.permit_issue_date) { outcomes.push({ license: k, outcome: "license_origin_after_permit", originDate: r.originDate, permitIssueDate: pi.permit_issue_date }); continue; }
    outcomes.push({ license: k, outcome: "matched", entId: r.entId, nscbRaw: n.raw, bodySha256: r.bodySha256 });
    if (!byEnt.has(r.entId)) byEnt.set(r.entId, []);
    byEnt.get(r.entId).push(r);
  }
  const rel = { parcel_has_property_improvement: { "/": "./relationship_parcel_property_improvement_1.json" } };
  const hasC = [], hasL = [], hasP = [];
  const companies = [], licenses = []; let persons = 0; const personRejects = {};
  let ci = 0, li = 0, pi2 = 0;
  for (const [entId, recs] of byEnt) {
    ci += 1;
    const head = recs[0];
    await shared(JSON.stringify(companyRecord(head)), path.join(dir, `company_${ci}.json`));
    await shared(JSON.stringify({ from: { "/": "./property_improvement_1.json" }, to: { "/": `./company_${ci}.json` } }), path.join(dir, `relationship_property_improvement_company_${ci}.json`));
    hasC.push({ "/": `./relationship_property_improvement_company_${ci}.json` });
    companies.push(entId);
    for (const r of recs) {
      li += 1;
      await shared(JSON.stringify(licenseRecord(r)), path.join(dir, `license_${li}.json`));
      await shared(JSON.stringify({ from: { "/": `./company_${ci}.json` }, to: { "/": `./license_${li}.json` } }), path.join(dir, `relationship_company_license_${li}.json`));
      hasL.push({ "/": `./relationship_company_license_${li}.json` });
      licenses.push(r.license);
    }
    const seen = new Set();
    for (const r of recs) for (const p of r.people) { // natural persons NSCB names for this company
      const nm = parsePersonName(p.raw);
      if (nm.reject) { personRejects[nm.reject] = (personRejects[nm.reject] ?? 0) + 1; continue; }
      const key = `${nm.last_name}|${nm.first_name}|${nm.middle_name ?? ""}|${nm.suffix_name ?? ""}`;
      if (seen.has(key)) continue; seen.add(key);
      pi2 += 1; persons += 1;
      await shared(JSON.stringify(personRecord(r, p, nm)), path.join(dir, `person_${pi2}.json`));
      await shared(JSON.stringify({ from: { "/": `./company_${ci}.json` }, to: { "/": `./person_${pi2}.json` } }), path.join(dir, `relationship_company_person_${pi2}.json`));
      hasP.push({ "/": `./relationship_company_person_${pi2}.json` });
    }
  }
  if (hasC.length) rel.property_improvement_has_contractor = hasC;
  if (hasL.length) rel.contractor_has_license = hasL;
  if (hasP.length) rel.contractor_has_person = hasP;
  await shared(JSON.stringify({ label: "Property Improvement", relationships: rel }), path.join(dir, `${PI_ROOT}.json`));
  return { apn, layer: done.layer ?? ("NSCB" in a ? "cur" : "pre"), permit: pi.permit_number, licenseKeys: keys, contractorNamePrinted, outcomes, companies, licenses, persons, personRejects };
}

const t0 = Date.now();
const all = (await readdir(V1)).filter((x) => /^\d{11}$/.test(x)).sort();
const per = Math.ceil(all.length / SHARDS);
const apns = all.slice(SHARD * per, (SHARD + 1) * per).slice(0, LIMIT);
if (SHARD === 0) await writeFile(path.join(META, "run-context.json"), JSON.stringify({ script: "scripts/clark-lv-transform-v2.mjs", v1: V1, seedRootCid: SEED_ROOT, propertyImprovementRootCid: PI_ROOT, manifestUrl: "https://lexicon.elephant.xyz/api/manifest", nscbSnapshot: SNAP, nscbSnapshotSha256: createHash("sha256").update(await readFile(SNAP)).digest("hex"), nscbIndexed: nscb.size, shards: SHARDS, startedAt: new Date().toISOString() }));
const ledger = path.join(META, `ledger-${SFX}.ndjson`);
const fails = path.join(META, `failures-${SFX}.ndjson`);
const stats = { ok: 0, skipped: 0, exists: 0, failed: 0 };
console.log(JSON.stringify({ event: "start", shard: SHARD, shards: SHARDS, selected: apns.length, first: apns[0], last: apns.at(-1), seedRoot: SEED_ROOT, piRoot: PI_ROOT, nscb: nscb.size }));
let next = 0, buf = [];
const flush = async () => { if (buf.length) { const b = buf.join(""); buf = []; await appendFile(ledger, b); } };
const tick = setInterval(() => console.log(JSON.stringify({ event: "progress", shard: SHARD, at: new Date().toISOString(), ...stats, of: apns.length })), 30_000);
await Promise.all(Array.from({ length: WORKERS }, async () => {
  while (next < apns.length) {
    const apn = apns[next++];
    try { await stat(path.join(OUT, apn)); stats.exists += 1; continue; } catch {}
    try { const r = await buildOne(apn); buf.push(JSON.stringify(r) + "\n"); stats[r.skipped ? "skipped" : "ok"] += 1; if (buf.length > 500) await flush(); }
    catch (err) { stats.failed += 1; await rm(path.join(OUT, apn), { recursive: true, force: true }); await appendFile(fails, JSON.stringify({ apn, error: String(err.message ?? err).slice(0, 300) }) + "\n"); }
  }
}));
await flush(); clearInterval(tick);
console.log(JSON.stringify({ event: "done", shard: SHARD, wallMs: Date.now() - t0, ...stats }));
