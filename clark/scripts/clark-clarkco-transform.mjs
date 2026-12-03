// Unincorporated Clark County (Accela CLARKCO) permits -> lexicon Property_Improvement group (CLI 2).
// Input: the newest address-links run (clark-situs-exact-v2) plus the raw window/address captures.
// Makes NO request to Accela: every field is read from already-captured issuer rows.
//
// Per linked parcel (APN): seed from the public CapDetail GET of one permit (altId; reproducible
// without a session, prints permit number, record type, status, work location and parcel number),
// `elephant-cli --offline transform --input-zip` (seed mode), then that permit as
// property_improvement_1 linked by parcel_has_property_improvement (single-valued in the live
// lexicon). Other permits of a multi-permit parcel are listed in pending-property-entity.ndjson
// (they need the County-group property for property_has_property_improvement).
// Fields NOT on the CapDetail page are not emitted (the Export2CSV "Date" is the record file date
// and the detail page does not print it; dates stay null rather than cite a page that lacks them).
//
// Link bases: "issuer-detail-parcel" (parcel printed on the issuer detail page) and
// "candidate:exact-situs-address" (exactly one unincorporated parcel with the same situs address).
// --basis issuer keeps only issuer-printed parcels.
//
// Rerunnable: each APN dir carries an input hash; unchanged APNs are skipped, changed ones rebuilt,
// APNs no longer selected are removed (listed in summary.removed). Then CLI 2 validates group/.
// Usage: node --env-file=.env scripts/clark-clarkco-transform.mjs [--links <runDir>] [--basis all|issuer] [--workers 8]
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, writeFile, readFile, rm, readdir, stat, rename } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { createGunzip } from "node:zlib";
import { createHash } from "node:crypto";
import { createInterface } from "node:readline";
import path from "node:path";
import { parseCsv } from "../src/counties/clark/accela-clarkco.mjs";
import { CLARKCO_ADMIN_TYPE_RE } from "../src/counties/clark/permit-bulk.mjs";
import { ADDRESS_PHASES, applyAddressRow } from "../src/counties/clark/clarkco-address-rows.mjs";

const SCRIPT_VERSION = "clark-clarkco-transform-v1";
const run = promisify(execFile);
const CLI = process.env.ELEPHANT_CLI;
const DATA = process.env.DATA_DIR;
const JOB = "full-20261128-permits";
const B = path.join(DATA, "artifacts/permits/clark", JOB, "clark-unincorporated");
const OUT = path.join(DATA, "transforms/clark", JOB, "clark-unincorporated");
const GROUP = path.join(OUT, "group"); // one dir per APN with the lexicon files: the group dir to hash
const WORK = path.join(OUT, "work"); // per-APN seed + done.json (input hash, lineage)
const SCHEMA_CACHE = process.env.ELEPHANT_SCHEMA_CACHE_DIR ?? path.join(process.env.HOME, ".elephant-cli/schema-cache");
const MANIFEST_URL = "https://lexicon.elephant.xyz/api/manifest";
const DETAIL = "https://aca-prod.accela.com/CLARKCO/Cap/CapDetail.aspx";
const LV_GROUP = path.join(DATA, "transforms/clark", JOB, "las-vegas");
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const BASIS = arg("--basis", "all");
const WORKERS = Number(arg("--workers", 8));
if (!CLI || !DATA) throw new Error("ELEPHANT_CLI and DATA_DIR must be set (node --env-file=.env)");
if (!["all", "issuer"].includes(BASIS)) throw new Error("--basis must be all or issuer");

// ---------- issuer vocabulary -> lexicon enums (exact source terms only) ----------
const TYPE_RULES = [
  [/Pool|Spa/i, "PoolSpaInstallation"],
  [/Solar/i, "Solar"],
  [/Electric|Low Voltage/i, "Electrical"],
  [/Mechanical/i, "MechanicalHVAC"],
  [/Plumbing/i, "Plumbing"],
  [/Fence/i, "Fencing"],
  [/Grading/i, "SiteDevelopment"],
  [/Demolition/i, "Demolition"],
  [/Manufactured Building Install/i, "MobileHomeRV"],
  [/Building Addition/i, "BuildingAddition"],
  [/^Residential Building New|^SFR Model Plan$|^Residential Template$|^Standard Condo Apartment Complexes Plan$/i, "ResidentialConstruction"],
  [/^Commercial Building (New|Remodel)/i, "CommercialConstruction"],
  [/^Residential Building Remodel/i, "GeneralBuilding"],
  [/^Commercial Sign$/i, "GeneralBuilding"],
  [/Code Enforcement/i, "CodeViolation"],
];
const mapType = (t) => TYPE_RULES.find(([re]) => re.test(t ?? ""))?.[1] ?? null; // Revision, TCO, etc. -> null
const STATUS = {
  "Permit Issued": "Permitted", Issued: "Permitted", Approved: "Permitted", "Revision Approved": "Permitted", Active: "Permitted",
  "Closed": "Completed", "Closed - Approved": "Completed", "Closed - CO": "Completed",
  "Closed - Void": "Cancelled", "Closed - Withdrawn": "Cancelled", "Closed - Not Renewable": "Cancelled", "Pending Withdrawal": "Cancelled", "Pending Withdraw": "Cancelled", "ePayment Due for Withdrawal": "Cancelled",
  "In Review": "Planned", "Awaiting Plans": "Planned", Pending: "Planned", Submitted: "Planned", "Waiting on Customer": "Planned", "eRevision Ready for Payment": "Planned", "Pending Fee Workup": "Planned", "Ready to Issue": "Planned",
  "BD Finance Hold": "OnHold",
};
const mapStatus = (s) => STATUS[(s ?? "").trim()] ?? null;
const ymdOf = (mdy) => { const m = /^(\d\d)\/(\d\d)\/(\d{4})$/.exec(mdy ?? ""); return m ? `${m[3]}-${m[1]}-${m[2]}` : ""; };

// ---------- inputs ----------
async function newestLinksRun() {
  const base = path.join(B, "address-links", "clark-situs-exact-v2");
  const runs = [];
  for (const d of await readdir(base)) {
    try { const s = JSON.parse(await readFile(path.join(base, d, "summary.json"), "utf8")); runs.push({ dir: path.join(base, d), builtAt: s.builtAt, summary: s }); } catch {}
  }
  runs.sort((a, b) => a.builtAt.localeCompare(b.builtAt));
  if (!runs.length) throw new Error("no address-links runs");
  return runs.at(-1);
}
async function* gzLines(file) {
  const rl = createInterface({ input: createReadStream(file).pipe(createGunzip()), crlfDelay: Infinity });
  for await (const l of rl) if (l) yield l;
}
async function* ndjson(file) {
  const rl = createInterface({ input: createReadStream(file), crlfDelay: Infinity });
  for await (const l of rl) if (l.trim()) yield JSON.parse(l);
}

/** Issuer row fields for the wanted permits: window Export2CSV/grid + address grid rows. */
async function issuerRows(want) {
  const rows = new Map(); // permit -> {date,type,description,project,status,address,src}
  const wdir = path.join(B, "raw", "windows");
  for (const f of (await readdir(wdir)).filter((x) => x.endsWith(".ndjson.gz")).sort()) {
    for await (const l of gzLines(path.join(wdir, f))) {
      const r = JSON.parse(l);
      const recs = r.csv ? parseCsv(r.csv).slice(1).filter((x) => x.length > 2 && x[0]).map((x) => ({ date: x[0], num: x[1], type: x[2], description: x[3], project: x[4], status: x[5] }))
        : (r.gridRows ?? []).map((g) => ({ date: g.cells[1], num: g.cells[2], type: g.cells[3], description: g.cells[4], project: g.cells[5], status: g.cells[6] }));
      for (const x of recs) if (want.has(x.num)) rows.set(x.num, { ...(rows.get(x.num) ?? {}), ...x, src: `raw/windows/${f}` });
    }
  }
  // address rows: `addresses`, then `addresses-v2`; the first row per permit wins (as in the resolve script)
  for (const phase of ADDRESS_PHASES) {
    const adir = path.join(B, "raw", phase);
    const files = (await readdir(adir).catch(() => [])).filter((x) => x.endsWith(".ndjson.gz")).sort();
    for (const f of files) {
      for await (const l of gzLines(path.join(adir, f))) {
        const u = JSON.parse(l);
        for (const g of u.rows ?? []) applyAddressRow(rows, want, g, `raw/${phase}/${f}`);
      }
    }
  }
  return rows;
}

// ---------- lexicon schema freshness ----------
async function liveCids() {
  const m = await (await fetch(MANIFEST_URL)).json();
  const cids = { Seed: m.Seed?.ipfsCid, Property_Improvement: m.Property_Improvement?.ipfsCid, property_improvement: m.property_improvement?.ipfsCid };
  if (!cids.Seed || !cids.Property_Improvement) throw new Error("manifest lacks Seed/Property_Improvement");
  return cids;
}
const cached = async (cid) => { try { await stat(path.join(SCHEMA_CACHE, `${cid}.json`)); return true; } catch { return false; } };

// ---------- build one parcel ----------
const q = (s) => `"${String(s ?? "").replace(/"/g, '""')}"`;
const sha = (s) => createHash("sha256").update(s).digest("hex");
function improvement(p, request) {
  const type = mapType(p.type);
  return {
    source_http_request: request,
    request_identifier: p.num,
    permit_number: p.num,
    improvement_type: type,
    improvement_status: mapStatus(p.status),
    improvement_action: null,
    completion_date: null,
    contractor_type: null, // licenses/contractors skipped (printed only on detail pages, mostly absent)
    ...(type && type !== "CodeViolation" ? { permit_required: true } : {}),
  };
}

async function buildOne(apn, sel, cids, stats) {
  const p = sel.permit;
  const mvq = { Module: ["Building"], TabName: ["Building"], altId: [p.num], agencyCode: ["CLARKCO"] };
  const request = { method: "GET", url: DETAIL, multiValueQueryString: mvq };
  const pi = improvement(p, request);
  const inputHash = sha(JSON.stringify({ v: SCRIPT_VERSION, cids, apn, address: sel.address, city: sel.city, zip: sel.zip, pi }));
  const work = path.join(WORK, apn), gdir = path.join(GROUP, apn);
  try { const d = JSON.parse(await readFile(path.join(work, "done.json"), "utf8")); if (d.inputHash === inputHash) { await stat(gdir); return "skip"; } } catch {}
  await rm(work, { recursive: true, force: true }); await rm(gdir, { recursive: true, force: true });
  await mkdir(work, { recursive: true });
  await writeFile(path.join(work, "seed.csv"), "parcel_id,source_identifier,method,url,multiValueQueryString,address,city,state,zip,county,county_fips\n" +
    [apn, p.num, "GET", DETAIL, q(JSON.stringify(mvq)), q(sel.address), q(sel.city), "NV", sel.zip, "Clark", "32003"].join(",") + "\n");
  await run("zip", ["-q", "-j", path.join(work, "seed.zip"), path.join(work, "seed.csv")]);
  for (let i = 0; ; i += 1) {
    try { await run(CLI, ["--offline", "transform", "--input-zip", path.join(work, "seed.zip"), "--output-zip", path.join(work, "transformed.zip")]); break; }
    catch (err) { stats.cliRetries += 1; if (i >= 3) throw new Error(`cli transform: ${String(err.stderr || err.message).trim().slice(-300)}`); await new Promise((r) => setTimeout(r, 500 * (i + 1))); }
  }
  await run("unzip", ["-q", "-o", path.join(work, "transformed.zip"), "-d", path.join(work, "out")]);
  await rename(path.join(work, "out", "data"), gdir);
  await rm(path.join(work, "out"), { recursive: true, force: true });
  const files = await readdir(gdir);
  if (!files.includes(`${cids.Seed}.json`)) throw new Error(`CLI seed root is not the live Seed CID ${cids.Seed}: ${files.join(",")}`);
  for (const f of files) { // lexicon gap: address.county_name enum lacks "Clark" (optional field)
    const j = JSON.parse(await readFile(path.join(gdir, f), "utf8"));
    if (j?.county_name === "Clark" && "unnormalized_address" in j) { delete j.county_name; await writeFile(path.join(gdir, f), JSON.stringify(j)); }
  }
  await writeFile(path.join(gdir, "property_improvement_1.json"), JSON.stringify(pi));
  await writeFile(path.join(gdir, "relationship_parcel_property_improvement_1.json"), JSON.stringify({ from: { "/": "./parcel.json" }, to: { "/": "./property_improvement_1.json" } }));
  await writeFile(path.join(gdir, `${cids.Property_Improvement}.json`), JSON.stringify({ label: "Property Improvement", relationships: { parcel_has_property_improvement: { "/": "./relationship_parcel_property_improvement_1.json" } } }));
  await rm(path.join(work, "seed.zip")); await rm(path.join(work, "transformed.zip"));
  await writeFile(path.join(work, "done.json"), JSON.stringify({ apn, inputHash, scriptVersion: SCRIPT_VERSION, permitNumber: p.num, basis: sel.link.basis, method: sel.link.method ?? null, resolverVersion: sel.link.resolverVersion ?? null, matchKey: sel.link.matchKey ?? null, parcelPrinted: sel.link.parcelPrinted ?? null, issuerType: p.type ?? null, issuerStatus: p.status ?? null, fileDate: ymdOf(p.date) || null, lineage: { row: p.src ?? null, address: p.addrSrc ?? null }, builtAt: new Date().toISOString() }));
  return "built";
}

// ---------- main ----------
const t0 = Date.now();
const linksRun = arg("--links", null) ? { dir: arg("--links"), summary: JSON.parse(await readFile(path.join(arg("--links"), "summary.json"), "utf8")) } : await newestLinksRun();
const cids = await liveCids();
const missing = [];
for (const c of [cids.Seed, cids.Property_Improvement]) if (!(await cached(c))) missing.push(c);

// links: dedupe by permit; a permit linked to two parcels is a conflict and is dropped
const byPermit = new Map(), conflicts = new Set(), counts = { linkLines: 0, duplicateLines: 0 };
for await (const l of ndjson(path.join(linksRun.dir, "links.ndjson"))) {
  counts.linkLines += 1;
  const prev = byPermit.get(l.permitNumber);
  if (prev) { counts.duplicateLines += 1; if (prev.apn !== l.apn) conflicts.add(l.permitNumber); if (l.basis === "issuer-detail-parcel") byPermit.set(l.permitNumber, l); continue; }
  byPermit.set(l.permitNumber, l);
}
for (const c of conflicts) byPermit.delete(c);
const excluded = { conflicting_parcels: conflicts.size, basis_filtered: 0, administrative_record_type: 0, no_issuer_row: 0, no_printed_address: 0 };
const rows = await issuerRows(new Set(byPermit.keys()));
const byApn = new Map();
for (const [num, link] of byPermit) {
  const basis = link.basis === "issuer-detail-parcel" ? "issuer-detail-parcel" : "candidate:exact-situs-address";
  if (BASIS === "issuer" && basis !== "issuer-detail-parcel") { excluded.basis_filtered += 1; continue; }
  const p = rows.get(num);
  if (!p) { excluded.no_issuer_row += 1; continue; }
  if (CLARKCO_ADMIN_TYPE_RE.test(p.type ?? "")) { excluded.administrative_record_type += 1; continue; }
  if (!byApn.has(link.apn)) byApn.set(link.apn, []);
  byApn.get(link.apn).push({ link: { ...link, basis }, permit: p });
}
if (arg("--multi-out", null)) { // every linked permit per APN, for the property_has_property_improvement merge
  const lines = [];
  for (const [apn, list] of byApn) lines.push(JSON.stringify({ apn, basis: [...new Set(list.map((c) => c.link.basis))], records: list.map((c) => improvement(c.permit, { method: "GET", url: DETAIL, multiValueQueryString: { Module: ["Building"], TabName: ["Building"], altId: [c.permit.num], agencyCode: ["CLARKCO"] } })) }));
  await writeFile(arg("--multi-out"), lines.join("\n") + "\n");
  console.log(JSON.stringify({ event: "multi-out", apns: byApn.size, permits: [...byApn.values()].reduce((n, l) => n + l.length, 0), excluded }));
  process.exit(0);
}
// representative per parcel: has a printed address, mapped type, issuer-printed parcel, newest file date, permit number
const rank = (c) => [c.permit.address ? 1 : 0, mapType(c.permit.type) ? 1 : 0, c.link.basis === "issuer-detail-parcel" ? 1 : 0, ymdOf(c.permit.date), c.permit.num];
const cmp = (a, b) => { const x = rank(a), y = rank(b); for (let i = 0; i < x.length; i += 1) if (x[i] !== y[i]) return x[i] > y[i] ? -1 : 1; return 0; };
const selected = new Map(), pending = [];
for (const [apn, list] of byApn) {
  list.sort(cmp);
  const top = list[0];
  if (!top.permit.address) { excluded.no_printed_address += list.length; continue; }
  const cityFromKey = top.link.matchKey?.split("|")[2] ?? "";
  selected.set(apn, { ...top, address: top.permit.address.replace(/\s+/g, " ").trim(), city: cityFromKey, zip: top.link.permitZip ?? "" });
  if (list.length > 1) pending.push({ apn, permitsLinked: list.length, emitted: 1, emittedPermit: top.permit.num, others: list.slice(1).map((c) => c.permit.num), reason: "parcel_has_property_improvement is single-valued; needs County-group property for property_has_property_improvement" });
}
// overlap with the City of Las Vegas group (same county/data group archive, one parcel link each)
let lvOverlap = [];
try { const lv = new Set(await readdir(LV_GROUP)); lvOverlap = [...selected.keys()].filter((a) => lv.has(a)); } catch {}
// one archive holds both jurisdictions: a parcel already carrying a City of Las Vegas permit keeps it;
// its CLARKCO permits wait for property_has_property_improvement (never two parcel dirs per APN)
for (const apn of lvOverlap) {
  const list = byApn.get(apn);
  const i = pending.findIndex((x) => x.apn === apn); if (i >= 0) pending.splice(i, 1);
  pending.push({ apn, permitsLinked: list.length, emitted: 0, emittedPermit: null, others: list.map((c) => c.permit.num), reason: "parcel already emitted in the las-vegas group (parcel_has_property_improvement is single-valued); needs County-group property" });
  selected.delete(apn);
}

await mkdir(GROUP, { recursive: true }); await mkdir(WORK, { recursive: true });
if (missing.length) { // refresh the schema cache for the live group CIDs (fetch from the lexicon), once
  const probe = path.join(OUT, "schema-probe"); await rm(probe, { recursive: true, force: true }); await mkdir(path.join(probe, "p"), { recursive: true });
  for (const c of missing) await writeFile(path.join(probe, "p", `${c}.json`), JSON.stringify({ label: c === cids.Seed ? "Seed" : "Property Improvement", relationships: {} }));
  await run(CLI, ["validate", probe]).catch(() => {}); await rm(probe, { recursive: true, force: true });
  for (const c of missing) if (!(await cached(c))) throw new Error(`schema ${c} still missing from ${SCHEMA_CACHE}`);
}
// tombstones: APN dirs no longer selected
const removed = [];
for (const d of await readdir(GROUP)) if (!selected.has(d)) { await rm(path.join(GROUP, d), { recursive: true, force: true }); await rm(path.join(WORK, d), { recursive: true, force: true }); removed.push(d); }

const stats = { built: 0, skip: 0, failed: 0, cliRetries: 0 };
const failures = [];
const apns = [...selected.keys()].sort();
let next = 0;
await Promise.all(Array.from({ length: WORKERS }, async () => {
  while (next < apns.length) {
    const apn = apns[next++];
    try { stats[await buildOne(apn, selected.get(apn), cids, stats)] += 1; }
    catch (err) { stats.failed += 1; failures.push({ apn, error: String(err.message ?? err).slice(0, 300) }); await rm(path.join(GROUP, apn), { recursive: true, force: true }); await rm(path.join(WORK, apn), { recursive: true, force: true }); }
  }
}));

// validate the exact group dir with CLI 2
const errCsv = path.join(OUT, "validate-errors.csv");
await rm(errCsv, { force: true });
let vout = "", vcode = 0;
try { vout = (await run(CLI, ["--offline", "validate", GROUP, "--output-csv", errCsv], { maxBuffer: 1 << 26 })).stdout; }
catch (err) { vout = String(err.stdout ?? "") + String(err.stderr ?? ""); vcode = err.code ?? 1; }
const errorRows = Math.max(0, (await readFile(errCsv, "utf8").catch(() => "")).split("\n").filter(Boolean).length - 1);

const byBasis = {}, byType = {}, byStatus = {};
for (const s of selected.values()) { byBasis[s.link.basis] = (byBasis[s.link.basis] ?? 0) + 1; const t = mapType(s.permit.type) ?? "null"; byType[t] = (byType[t] ?? 0) + 1; const st = mapStatus(s.permit.status) ?? "null"; byStatus[st] = (byStatus[st] ?? 0) + 1; }
await writeFile(path.join(OUT, "pending-property-entity.ndjson"), pending.map((x) => JSON.stringify(x)).join("\n") + (pending.length ? "\n" : ""));
await writeFile(path.join(OUT, "failures.ndjson"), failures.map((x) => JSON.stringify(x)).join("\n") + (failures.length ? "\n" : ""));
const version = (await run(CLI, ["--version"])).stdout.trim();
const summary = {
  scriptVersion: SCRIPT_VERSION, builtAt: new Date().toISOString(), wallMs: Date.now() - t0,
  county: "Clark", state: "NV", fips: "32003", jurisdiction: "clark-unincorporated", source: "Accela ACA CLARKCO (Building)", dataGroup: "Property_Improvement",
  cli: { path: CLI, version }, lexicon: { manifest: MANIFEST_URL, ...cids, schemaCacheRefreshed: missing },
  linksRun: { dir: linksRun.dir, runId: linksRun.summary.runId, builtAt: linksRun.summary.builtAt, permits: linksRun.summary.permits, addressesCollected: linksRun.summary.addressesCollected, linked: linksRun.summary.linked, linkedByBasis: linksRun.summary.linkedByBasis },
  basisFilter: BASIS, linkLines: counts.linkLines, duplicateLinkLines: counts.duplicateLines, distinctLinkedPermits: byPermit.size + conflicts.size, excluded,
  parcelsEmitted: apns.length - stats.failed, emittedByBasis: byBasis, emittedByType: byType, emittedByStatus: byStatus,
  multiPermitParcels: pending.length, permitsPending: pending.reduce((n, x) => n + x.others.length, 0), lasVegasGroupOverlap: lvOverlap,
  build: stats, removed, failures: failures.length,
  validate: { dir: GROUP, exit: vcode, errorRows, summary: vout.trim().split("\n").slice(-3).join(" | "), errorsCsv: errCsv },
  provenance: "source_http_request = public GET CapDetail.aspx?Module=Building&TabName=Building&altId=<permit>&agencyCode=CLARKCO (no headers, no session). Emitted fields are printed on that page; file date is not, so dates are null.",
  outputs: { group: GROUP, work: WORK, pending: path.join(OUT, "pending-property-entity.ndjson") },
};
await writeFile(path.join(OUT, "summary.json"), JSON.stringify(summary, null, 1));
console.log(JSON.stringify(summary));
process.exit(vcode === 0 && errorRows === 0 && stats.failed === 0 ? 0 : 1);
