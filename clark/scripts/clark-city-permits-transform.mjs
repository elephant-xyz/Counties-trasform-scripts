// Mesquite + Boulder City permit transforms (CLI 2 seed mode + Property Improvement group),
// following scripts/clark-lv-transform-full.mjs. Offline: built only from the harvested raw
// pages/files and their receipts; source_http_request is the receipt's recorded request.
// One property dir per distinct APN. Per APN: seed from the request that served its latest
// permit (`elephant-cli --offline transform --input-zip`), that permit as property_improvement_1
// linked by parcel_has_property_improvement (single-valued); the other permits of a
// multi-permit parcel are listed in pending-property-entity.ndjson exactly as LV does.
// Mesquite contractors (issuer's own contractor column) -> company via
// property_improvement_has_contractor. No licenses, persons or contact data.
// Usage: node --env-file=.env scripts/clark-city-permits-transform.mjs --city mesquite|boulder-city [--limit N] [--workers 8] [--validate]
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, writeFile, readFile, rm, readdir, appendFile, stat, link } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import path from "node:path";
import * as MQ from "../src/counties/clark/transforms/mesquite-permits.mjs";
import * as BC from "../src/counties/clark/transforms/boulder-city-permits.mjs";
import { readSheets } from "../src/counties/clark/transforms/xlsx-cells.mjs";

const run = promisify(execFile);
const CLI = process.env.ELEPHANT_CLI;
const DATA = process.env.DATA_DIR;
const JOB = "full-20261128-permits";
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const CITY = arg("--city");
if (!["mesquite", "boulder-city"].includes(CITY)) throw new Error("--city mesquite|boulder-city");
const LIMIT = Number(arg("--limit", 0)) || Infinity;
const WORKERS = Number(arg("--workers", 8));
// Property_Improvement data group, live manifest https://lexicon.elephant.xyz/api/manifest (2026-11-29).
const PI_ROOT_CID = arg("--root-cid", "bafkreiajy3hvb7xmyxmgfh64ts4drkwqq6dix2qgc5325tkzl652vhvrlq");
// --no-contractors: kit invariant — contractors come only from the licensing authority, never copied from the permit.
const NO_CONTRACTORS = process.argv.includes("--no-contractors");
const OUT = path.join(DATA, "transforms/clark", JOB, CITY + (arg("--out-suffix", "") || ""));
const RAWBASE = path.join(DATA, "artifacts/permits/clark", JOB, CITY, "raw");
const CITYNAME = { mesquite: "MESQUITE", "boulder-city": "BOULDER CITY" }[CITY];

// The lexicon url pattern allows no query string and no trailing slash: the query goes to
// multiValueQueryString (order kept as sent), the path is kept as recorded minus a trailing "/".
function splitRequest(u) {
  const url = new URL(u);
  const mvq = {};
  for (const [k, v] of url.searchParams) (mvq[k] ??= []).push(v);
  const base = `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
  return { base, mvq, trailingSlashDropped: /\/$/.test(url.pathname) };
}
const apn11 = (s) => { const d = String(s ?? "").replace(/[\s-]/g, ""); return /^\d{11}$/.test(d) ? d : null; };

async function indexMesquite(stats) {
  const W = path.join(RAWBASE, "windows-by-month");
  const receipts = new Map();
  for (const line of (await readFile(path.join(W, "receipts.ndjson"), "utf8")).split("\n").filter(Boolean)) { const r = JSON.parse(line); receipts.set(r.path, r); }
  const idx = new Map();
  for (const f of (await readdir(path.join(W, "windows"))).filter((x) => x.endsWith(".json.gz")).sort()) {
    const rel = `windows/${f}`;
    const doc = JSON.parse(gunzipSync(await readFile(path.join(W, rel))).toString("utf8"));
    const rc = receipts.get(rel);
    doc.pages.forEach((p, pi) => {
      if (!rc || rc.receipts[pi]?.request.url !== p.request.url || rc.receipts[pi]?.response.sha256 !== p.response.sha256) throw new Error(`receipt mismatch ${rel} page ${pi}`);
      for (const r of JSON.parse(p.bodyText.trim()).aaData ?? []) {
        stats.permits += 1;
        const apn = apn11(r[1]);
        if (!apn) { stats.noApnSkipped += 1; continue; }
        if (apn !== String(r[1]).trim()) stats.apnNormalized += 1;
        stats.permitsWithApn += 1;
        const t = Date.parse(MQ.mdy(r[10]) ?? MQ.mdy(r[8]) ?? "1900-01-01");
        const e = idx.get(apn) ?? { n: 0, best: null, bestKey: null, all: [] };
        e.n += 1; e.all.push({ row: r, rel, page: pi, receipt: rc.receipts[pi] });
        const key = [t, Number(r[16])];
        if (!e.best || key[0] > e.bestKey[0] || (key[0] === e.bestKey[0] && key[1] > e.bestKey[1])) { e.best = { row: r, rel, page: pi, receipt: rc.receipts[pi] }; e.bestKey = key; }
        idx.set(apn, e);
      }
    });
  }
  return idx;
}

async function indexBoulder(stats) {
  const A = path.join(RAWBASE, "archive-center");
  const docs = (await readFile(path.join(A, "receipts.ndjson"), "utf8")).split("\n").filter(Boolean).map((l) => JSON.parse(l))
    .filter((d) => d.kind === "document" && d.response.status === 200 && d.path.endsWith(".xlsx"))
    .sort((a, b) => Number(a.adid) - Number(b.adid)); // later publication wins for a permit listed twice
  const permits = new Map();
  for (const d of docs) {
    readSheets(path.join(A, d.path)).forEach((s, si) => {
      for (const { row, cells } of s.rows) {
        const pn = String(cells[0] ?? "").trim();
        if (!pn || pn === "Permit Number" || !String(cells[1] ?? "").trim() || /Issued Permits$/i.test(pn)) continue;
        if (!BC.knownTypes.has(String(cells[1]).trim())) stats.unknownTypes[cells[1]] = (stats.unknownTypes[cells[1]] ?? 0) + 1;
        permits.set(pn, { cells, doc: d, sheet: s.name, sheetIndex: si, row });
      }
    });
  }
  const idx = new Map();
  for (const [pn, p] of permits) {
    stats.permits += 1;
    const apn = apn11(p.cells[4]);
    if (!apn) { stats.noApnSkipped += 1; continue; }
    stats.permitsWithApn += 1;
    const t = Date.parse(BC.excelDate(p.cells[6]) ?? "1900-01-01");
    const e = idx.get(apn) ?? { n: 0, best: null, bestKey: null, all: [] };
    e.n += 1; e.all.push(p);
    if (!e.best || t > e.bestKey[0] || (t === e.bestKey[0] && pn > e.bestKey[1])) { e.best = p; e.bestKey = [t, pn]; }
    idx.set(apn, e);
  }
  stats.sourceFiles = docs.map((d) => ({ adid: d.adid, title: d.title, sha256: d.response.sha256 }));
  return idx;
}

const q = (s) => `"${String(s).replace(/"/g, '""')}"`;
async function buildOne(apn, e, stats) {
  const dir = path.join(OUT, apn);
  try { await stat(path.join(dir, "done.json")); return "skip"; } catch {}
  await rm(dir, { recursive: true, force: true });
  await mkdir(path.join(dir, "raw"), { recursive: true });
  let receipt, address, id, permit, companies = [];
  if (CITY === "mesquite") {
    const { row: r, rel, page, receipt: rc } = e.best;
    receipt = { artifact: path.join("artifacts/permits/clark", JOB, CITY, "raw/windows-by-month", rel), page, ...rc };
    address = String(r[6] || r[0]).replace(/\s*\(\d[\d-]*\)\s*$/, "").replace(/\s+/g, " ").trim();
    id = String(r[16]);
    const { base, mvq } = splitRequest(rc.request.url);
    const request = { method: rc.request.method, url: base, multiValueQueryString: mvq };
    permit = MQ.mapPermit(r, request, id);
    companies = NO_CONTRACTORS ? [] : MQ.contractorNames(r[15]).map((name, i) => ({ source_http_request: request, request_identifier: `${id}:contractor:${i + 1}`, name, sunbiz_document_number: null }));
  } else {
    const { cells: c, doc, sheet, sheetIndex, row } = e.best;
    receipt = { artifact: path.join("artifacts/permits/clark", JOB, CITY, "raw/archive-center", doc.path), sheet, sheetIndex, row, request: doc.request, response: doc.response, fetchedAt: doc.fetchedAt };
    address = String(c[3] ?? "").replace(/\s+/g, " ").trim();
    id = String(c[0]).trim();
    const { base, mvq } = splitRequest(doc.request.url);
    permit = BC.mapPermit(c, { method: doc.request.method, url: base, multiValueQueryString: mvq }, id);
  }
  const { base, mvq } = splitRequest(receipt.request.url);
  await writeFile(path.join(dir, "raw", "receipt.json"), JSON.stringify(receipt)); // body stays in the artifact (it holds contact data)
  await writeFile(path.join(dir, "seed.csv"), "parcel_id,source_identifier,method,url,multiValueQueryString,address,city,state,zip,county,county_fips\n" +
    [apn, id, receipt.request.method, base, q(JSON.stringify(mvq)), q(address || CITYNAME), CITYNAME, "NV", "", "Clark", "32003"].join(",") + "\n");
  await run("zip", ["-q", "-j", path.join(dir, "seed.zip"), path.join(dir, "seed.csv")]);
  for (let i = 0; ; i += 1) {
    try { await run(CLI, ["--offline", "transform", "--input-zip", path.join(dir, "seed.zip"), "--output-zip", path.join(dir, "transformed.zip")]); break; }
    catch (err) { stats.cliRetries += 1; if (i >= 3) throw new Error(`cli transform: ${String(err.stderr || err.message).trim().slice(-300)}`); await new Promise((r) => setTimeout(r, 500 * (i + 1))); }
  }
  await run("unzip", ["-q", "-o", path.join(dir, "transformed.zip"), "-d", path.join(dir, "property")]);
  const data = path.join(dir, "property", "data");
  for (const f of await readdir(data)) { // lexicon gap: county_name enum lacks "Clark" (optional field)
    const j = JSON.parse(await readFile(path.join(data, f), "utf8"));
    if (j?.county_name === "Clark" && "unnormalized_address" in j) { delete j.county_name; await writeFile(path.join(data, f), JSON.stringify(j)); }
  }
  await writeFile(path.join(data, "property_improvement_1.json"), JSON.stringify(permit));
  await writeFile(path.join(data, "relationship_parcel_property_improvement_1.json"), JSON.stringify({ from: { "/": "./parcel.json" }, to: { "/": "./property_improvement_1.json" } }));
  const rels = { parcel_has_property_improvement: { "/": "./relationship_parcel_property_improvement_1.json" } };
  if (companies.length) {
    rels.property_improvement_has_contractor = [];
    for (const [i, co] of companies.entries()) {
      await writeFile(path.join(data, `company_${i + 1}.json`), JSON.stringify(co));
      await writeFile(path.join(data, `relationship_property_improvement_1_company_${i + 1}.json`), JSON.stringify({ from: { "/": "./property_improvement_1.json" }, to: { "/": `./company_${i + 1}.json` } }));
      rels.property_improvement_has_contractor.push({ "/": `./relationship_property_improvement_1_company_${i + 1}.json` });
    }
    stats.companies += companies.length; stats.permitsWithContractor += 1;
  }
  await writeFile(path.join(data, `${PI_ROOT_CID}.json`), JSON.stringify({ label: "Property Improvement", relationships: rels }));
  await rm(path.join(dir, "seed.zip")); await rm(path.join(dir, "transformed.zip"));
  if (e.n > 1) await appendFile(path.join(OUT, "pending-property-entity.ndjson"), JSON.stringify({ apn, permitsHarvested: e.n, emitted: 1, reason: "parcel_has_property_improvement is single-valued; needs County-group property for property_has_property_improvement" }) + "\n");
  await writeFile(path.join(dir, "done.json"), JSON.stringify({ apn, emitted: 1, permitNumber: permit.permit_number, requestIdentifier: id, harvested: e.n, contractors: companies.length }));
  return "ok";
}

const t0 = Date.now();
await mkdir(OUT, { recursive: true });
const stats = { permits: 0, permitsWithApn: 0, noApnSkipped: 0, apnNormalized: 0, unknownTypes: {}, companies: 0, permitsWithContractor: 0, cliRetries: 0, ok: 0, skip: 0, failed: 0 };
const idx = CITY === "mesquite" ? await indexMesquite(stats) : await indexBoulder(stats);
const apns = [...idx.keys()].sort().slice(0, LIMIT);
console.log(JSON.stringify({ event: "index", city: CITY, parcels: idx.size, selected: apns.length, ms: Date.now() - t0 }));

if (process.argv.includes("--multi")) {
  // Every permit per APN, anchored on the County-group property (the Clark County group, copied
  // unchanged minus null optional fields) via property_has_property_improvement. Seed files are hard
  // links from the single-permit output; address without county_name. No contractors (kit invariant).
  const SEED = "bafkreibhurphpjdq33ysit57jtzmdldgngepsdbsw4vm7esawth2ezgaxu", PI = "bafkreicyzywzwhmguojpi2otgrwsyi37le3u4lnavljbxu76cnrudxaxfu";
  const REQ = new Set(["source_http_request", "request_identifier", "parcel_identifier", "property_legal_description_text", "property_type"]);
  const want = new Set(apns); const props = new Map();
  const { createReadStream } = await import("node:fs"); const { createInterface } = await import("node:readline");
  for await (const line of createInterface({ input: createReadStream(path.join(DATA, "transforms/clark", JOB, "som-county-property/property.ndjson")) })) {
    const i = line.indexOf('"parcel_identifier":"') + 21; const apn = line.slice(i, i + 11); if (want.has(apn)) props.set(apn, line);
  }
  const M = `${OUT}-multi`; await rm(M, { recursive: true, force: true }); await mkdir(M, { recursive: true });
  const st = { parcels: 0, permits: 0, noProperty: 0, noSeed: 0 };
  for (const apn of apns) {
    const data = path.join(OUT, apn, "property", "data");
    let files; try { files = await readdir(data); } catch { st.noSeed += 1; continue; }
    if (!props.has(apn)) { st.noProperty += 1; continue; }
    const d = path.join(M, apn); await mkdir(d);
    for (const f of ["parcel.json", "address_has_parcel.json", "property_seed.json", "unnormalized_address.json"]) if (files.includes(f)) await link(path.join(data, f), path.join(d, f));
    for (const f of files.filter((x) => x.startsWith("bafkrei"))) if (JSON.parse(await readFile(path.join(data, f), "utf8")).label === "Seed") await link(path.join(data, f), path.join(d, `${SEED}.json`));
    const ad = JSON.parse(await readFile(path.join(data, "address.json"), "utf8")); delete ad.county_name; await writeFile(path.join(d, "address.json"), JSON.stringify(ad));
    const pr = JSON.parse(props.get(apn)); for (const k of Object.keys(pr)) if (pr[k] === null && !REQ.has(k)) delete pr[k];
    await writeFile(path.join(d, "property.json"), JSON.stringify(pr));
    const seen = new Set(), has = []; let n = 0;
    for (const p of idx.get(apn).all) {
      let rec;
      if (CITY === "mesquite") { const { base, mvq } = splitRequest(p.receipt.request.url); rec = MQ.mapPermit(p.row, { method: p.receipt.request.method, url: base, multiValueQueryString: mvq }, String(p.row[16])); }
      else { const { base, mvq } = splitRequest(p.doc.request.url); rec = BC.mapPermit(p.cells, { method: p.doc.request.method, url: base, multiValueQueryString: mvq }, String(p.cells[0]).trim()); }
      const body = JSON.stringify(rec); if (seen.has(body)) continue; seen.add(body); n += 1;
      await writeFile(path.join(d, `property_improvement_${n}.json`), body);
      await writeFile(path.join(d, `relationship_property_property_improvement_${n}.json`), JSON.stringify({ from: { "/": "./property.json" }, to: { "/": `./property_improvement_${n}.json` } }));
      has.push({ "/": `./relationship_property_property_improvement_${n}.json` });
    }
    await writeFile(path.join(d, `${PI}.json`), JSON.stringify({ label: "Property Improvement", relationships: { property_has_property_improvement: has } }));
    st.parcels += 1; st.permits += n;
  }
  await writeFile(`${M}.summary.json`, JSON.stringify({ city: CITY, ...st, builtAt: new Date().toISOString() }));
  console.log(JSON.stringify({ event: "multi-done", city: CITY, ...st }));
  process.exit(0);
}
if (process.argv.includes("--validate")) {
  const V = path.join(OUT, "..", `${path.basename(OUT)}-validate`);
  await rm(V, { recursive: true, force: true }); await mkdir(V, { recursive: true });
  let n = 0, notDone = 0;
  for (const apn of apns) {
    try { await stat(path.join(OUT, apn, "done.json")); } catch { notDone += 1; continue; }
    await mkdir(path.join(V, apn)); for (const f of await readdir(path.join(OUT, apn, "property", "data"))) await link(path.join(OUT, apn, "property", "data", f), path.join(V, apn, f)); n += 1; // hard links, not copies: disk is tight (the CLI does not follow symlinks)
  }
  const csv = `${V}-errors.csv`;
  let out = "", code = 0;
  try { out = (await run(CLI, ["--offline", "validate", V, "--output-csv", csv], { maxBuffer: 1 << 26 })).stdout; }
  catch (err) { out = String(err.stdout ?? "") + String(err.stderr ?? ""); code = err.code ?? 1; }
  const errRows = Math.max(0, (await readFile(csv, "utf8").catch(() => "")).split("\n").filter(Boolean).length - 1);
  const res = { event: "validate", city: CITY, cli: CLI, cliCommit: process.env.ELEPHANT_CLI_COMMIT ?? null, rootCid: PI_ROOT_CID, parcels: apns.length, validated: n, notYetDone: notDone, exit: code, errorRows: errRows, summary: out.trim().split("\n").slice(-1)[0], errorsCsv: csv, at: new Date().toISOString() };
  console.log(JSON.stringify(res));
  await writeFile(path.join(OUT, "validate.json"), JSON.stringify(res, null, 1));
  process.exit(0);
}

let next = 0;
await rm(path.join(OUT, "pending-property-entity.ndjson"), { force: true }).catch(() => {});
// pending list is rebuilt from scratch on each full run: re-list skipped (already done) parcels too
const progress = setInterval(() => console.log(JSON.stringify({ event: "progress", at: new Date().toISOString(), done: stats.ok + stats.skip + stats.failed, of: apns.length })), 60_000);
await Promise.all(Array.from({ length: WORKERS }, async () => {
  while (next < apns.length) {
    const apn = apns[next++];
    try {
      const r = await buildOne(apn, idx.get(apn), stats); stats[r] += 1;
      if (r === "skip" && idx.get(apn).n > 1) await appendFile(path.join(OUT, "pending-property-entity.ndjson"), JSON.stringify({ apn, permitsHarvested: idx.get(apn).n, emitted: 1, reason: "parcel_has_property_improvement is single-valued; needs County-group property for property_has_property_improvement" }) + "\n");
      if (r === "skip") { const d = JSON.parse(await readFile(path.join(OUT, apn, "done.json"), "utf8")); if (d.contractors) { stats.companies += d.contractors; stats.permitsWithContractor += 1; } }
    } catch (err) { stats.failed += 1; await appendFile(path.join(OUT, "failures.ndjson"), JSON.stringify({ apn, error: String(err.message ?? err).slice(0, 300), at: new Date().toISOString() }) + "\n"); }
  }
}));
clearInterval(progress);
const pending = idx.size === apns.length ? [...idx.values()].filter((e) => e.n > 1) : null;
const summary = {
  city: CITY, county: "Clark", state: "NV", fips: "32003", job: JOB, dataGroup: "Property_Improvement", rootCid: PI_ROOT_CID,
  cli: CLI, cliVersion: (await run(CLI, ["--version"])).stdout.trim(), cliCommit: process.env.ELEPHANT_CLI_COMMIT ?? null,
  permits: stats.permits, permitsWithApn: stats.permitsWithApn, noApnSkipped: stats.noApnSkipped, apnNormalized: stats.apnNormalized,
  parcels: idx.size, parcelsEmitted: stats.ok + stats.skip, failed: stats.failed, permitsEmitted: stats.ok + stats.skip,
  pendingMultiPermitParcels: pending ? pending.length : null, pendingPermitsNotEmitted: pending ? pending.reduce((s, e) => s + e.n - 1, 0) : null,
  companies: stats.companies, permitsWithContractor: stats.permitsWithContractor, licenses: 0, persons: 0,
  unknownTypes: stats.unknownTypes, sourceFiles: stats.sourceFiles, wallMs: Date.now() - t0, builtAt: new Date().toISOString(),
};
if (LIMIT === Infinity) await writeFile(path.join(OUT, "summary.json"), JSON.stringify(summary, null, 1));
console.log(JSON.stringify({ event: "done", ...summary, sourceFiles: undefined }));
