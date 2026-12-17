// Full City of Las Vegas permit transform (CLI 2 seed mode + Property Improvement group).
// One property dir per distinct APN across both harvested layers. Per APN: one real GET to the
// layer that holds its latest permit (raw body gzipped + receipt kept), seed from that request
// via `elephant-cli transform --input-zip`, then that permit as property_improvement_1 linked by
// parcel_has_property_improvement (single-valued in the live lexicon). The other permits of a
// multi-permit parcel need property_has_property_improvement, whose `property` entity comes from
// the County group (the County parcel run); they are listed in pending-property-entity.ndjson.
// Resumable: an APN with done.json is skipped.
// Usage: node --env-file=.env scripts/clark-lv-transform-full.mjs [--limit N] [--workers 8]
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, writeFile, readFile, rm, readdir, appendFile, stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";
import path from "node:path";
import { mapPermit } from "../src/counties/clark/transforms/las-vegas-permits.mjs";

const run = promisify(execFile);
const CLI = process.env.ELEPHANT_CLI;
const DATA = process.env.DATA_DIR;
const JOB = "full-20261128-permits";
const RAW = path.join(DATA, "artifacts/permits/clark", JOB, "las-vegas/raw/list");
const OUT = path.join(DATA, "transforms/clark", JOB, "las-vegas");
const CUR = "https://services1.arcgis.com/F1v0ufATbBQScMtY/ArcGIS/rest/services/OpenData_Building_Permits_/FeatureServer/0/query";
const PRE = "https://services1.arcgis.com/F1v0ufATbBQScMtY/ArcGIS/rest/services/Building_Permits_Before_2004/FeatureServer/8/query";
const PI_ROOT_CID = "bafkreicyzywzwhmguojpi2otgrwsyi37le3u4lnavljbxu76cnrudxaxfu";
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const LIMIT = Number(arg("--limit", 0)) || Infinity;
const WORKERS = Number(arg("--workers", 8));
const SHARD = Number(arg("--shard", 0)), SHARDS = Number(arg("--shards", 1));
const SFX = SHARDS > 1 ? `-shard${String(SHARD).padStart(2, "0")}of${SHARDS}` : "";

const ymd = (n) => { const s = String(n ?? ""); return /^(19|20)\d{6}$/.test(s) ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}` : null; };
const preType = { R: "ResidentialConstruction", C: "CommercialConstruction" };
function mapPre(a, request, apn) {
  return {
    source_http_request: request, request_identifier: apn,
    permit_number: a.PERMIT_NUM != null ? String(a.PERMIT_NUM) : null,
    improvement_type: preType[a.COM_RES_AP?.trim()] ?? "GeneralBuilding",
    improvement_status: null, // not published on the pre-2004 layer; never synthesized
    improvement_action: null,
    permit_issue_date: ymd(a.ISSUE_DT),
    completion_date: null,
    contractor_type: Number(a.CONTLICNBR) > 0 ? "Unknown" : null, // license printed; identity unresolved
    permit_required: true,
  };
}
const curTime = (a) => a.ISSDTTM ?? 0;
const preTime = (a) => { const d = ymd(a.ISSUE_DT); return d ? Date.parse(d) : 0; };

async function buildIndex() {
  const idx = new Map(); // apn -> {cur, pre, bestLayer, bestTime}
  for (const f of (await readdir(RAW)).filter((x) => x.endsWith(".ndjson.gz"))) {
    const pre = f.startsWith("before-2004");
    for (const line of gunzipSync(await readFile(path.join(RAW, f))).toString("utf8").split("\n")) {
      if (!line) continue;
      for (const ft of JSON.parse(JSON.parse(line).bodyText).features ?? []) {
        const a = ft.attributes;
        const apn = String((pre ? a.PARCEL : a.PRCLID) ?? "").trim();
        if (!/^\d{11}$/.test(apn)) continue;
        const e = idx.get(apn) ?? { cur: 0, pre: 0, bestLayer: null, bestTime: -1, bestOid: null };
        e[pre ? "pre" : "cur"] += 1;
        const t = pre ? preTime(a) : curTime(a);
        if (t > e.bestTime) { e.bestTime = t; e.bestLayer = pre ? "pre" : "cur"; e.bestOid = pre ? a.OBJECTID : a.ObjectId; }
        idx.set(apn, e);
      }
    }
  }
  return idx;
}

async function fetchRetry(url, stats) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      const res = await fetch(url);
      const text = await res.text();
      if (res.status === 200 && !/"error"\s*:/.test(text.slice(0, 200))) return { res, text };
      stats.retries += 1; if (res.status === 429) stats.http429 += 1;
      if (attempt >= 5) throw new Error(`HTTP ${res.status} ${text.slice(0, 120)}`);
    } catch (e) {
      if (attempt >= 5) throw e;
      stats.retries += 1;
    }
    await new Promise((r) => setTimeout(r, Math.min(300_000, 5_000 * 2 ** attempt)));
  }
}

async function buildOne(apn, e, stats) {
  const dir = path.join(OUT, apn);
  try { await stat(path.join(dir, "done.json")); return "skip"; } catch {}
  const pre = e.bestLayer === "pre";
  const layer = pre ? PRE : CUR;
  // The layer's PRCLID/PARCEL filter is slow (unindexed, 1-17 s); the ObjectId lookup is indexed
  // (~0.3 s). Fetch the parcel's latest permit by its ObjectId: a real GET whose body is kept, and
  // whose record carries the APN as printed. request_identifier is the ObjectId.
  const oid = String(e.bestOid);
  const mvq = { objectIds: [oid], outFields: ["*"], returnGeometry: ["false"], f: ["json"] };
  const url = `${layer}?${new URLSearchParams({ objectIds: oid, outFields: "*", returnGeometry: "false", f: "json" })}`;
  const { res, text } = await fetchRetry(url, stats);
  stats.requests += 1;
  await rm(dir, { recursive: true, force: true });
  await mkdir(path.join(dir, "raw"), { recursive: true });
  await writeFile(path.join(dir, "raw", "permits.json.gz"), gzipSync(text));
  await writeFile(path.join(dir, "raw", "receipt.json"), JSON.stringify({ method: "GET", url, status: res.status, bytes: Buffer.byteLength(text), sha256: createHash("sha256").update(text).digest("hex"), fetchedAt: new Date().toISOString() }));
  const feats = (JSON.parse(text).features ?? []).map((f) => f.attributes);
  if (!feats.length) { await writeFile(path.join(dir, "done.json"), JSON.stringify({ apn, emitted: 0, reason: "layer returned no rows on refetch" })); return "empty"; }
  const a = feats[0];
  const printed = String((pre ? a.PARCEL : a.PRCLID) ?? "").trim();
  if (printed !== apn) throw new Error(`refetched ObjectId ${oid} prints APN ${printed}, expected ${apn}`);
  const address = (pre ? String(a.ADDRESS ?? "").replace(/\s+/g, " ").trim() : [a.STNO, a.PREDIR, a.STNAME, a.SUFFIX, a.POSTDIR].filter(Boolean).join(" ")) + ", LAS VEGAS NV";
  const q = (s) => `"${String(s).replace(/"/g, '""')}"`;
  await writeFile(path.join(dir, "seed.csv"), "parcel_id,source_identifier,method,url,multiValueQueryString,address,city,state,zip,county,county_fips\n" +
    [apn, oid, "GET", layer, q(JSON.stringify(mvq)), q(address), "LAS VEGAS", "NV", "", "Clark", "32003"].join(",") + "\n");
  await run("zip", ["-q", "-j", path.join(dir, "seed.zip"), path.join(dir, "seed.csv")]);
  for (let i = 0; ; i += 1) { // transient CLI failures under concurrency: retry, keep stderr
    try { await run(CLI, ["--offline", "transform", "--input-zip", path.join(dir, "seed.zip"), "--output-zip", path.join(dir, "transformed.zip")]); break; }
    catch (err) { stats.cliRetries += 1; if (i >= 3) throw new Error(`cli transform: ${String(err.stderr || err.message).trim().slice(-300)}`); await new Promise((r) => setTimeout(r, 500 * (i + 1))); }
  }
  await run("unzip", ["-q", "-o", path.join(dir, "transformed.zip"), "-d", path.join(dir, "property")]);
  const data = path.join(dir, "property", "data");
  for (const f of await readdir(data)) { // lexicon gap: county_name enum lacks "Clark" (optional field)
    const j = JSON.parse(await readFile(path.join(data, f), "utf8"));
    if (j?.county_name === "Clark" && "unnormalized_address" in j) { delete j.county_name; await writeFile(path.join(data, f), JSON.stringify(j)); }
  }
  const request = { method: "GET", url: layer, multiValueQueryString: mvq };
  await writeFile(path.join(data, "property_improvement_1.json"), JSON.stringify(pre ? mapPre(a, request, oid) : mapPermit(a, request, oid)));
  await writeFile(path.join(data, "relationship_parcel_property_improvement_1.json"), JSON.stringify({ from: { "/": "./parcel.json" }, to: { "/": "./property_improvement_1.json" } }));
  await writeFile(path.join(data, `${PI_ROOT_CID}.json`), JSON.stringify({ label: "Property Improvement", relationships: { parcel_has_property_improvement: { "/": "./relationship_parcel_property_improvement_1.json" } } }));
  await rm(path.join(dir, "seed.zip")); await rm(path.join(dir, "transformed.zip"));
  const total = e.cur + e.pre;
  if (total > 1) await appendFile(path.join(OUT, `pending-property-entity${SFX}.ndjson`), JSON.stringify({ apn, permitsHarvested: total, currentLayer: e.cur, pre2004Layer: e.pre, emitted: 1, reason: "parcel_has_property_improvement is single-valued; needs County-group property for property_has_property_improvement" }) + "\n");
  await writeFile(path.join(dir, "done.json"), JSON.stringify({ apn, emitted: 1, layer: e.bestLayer, permitNumber: pre ? a.PERMIT_NUM : a.APNO, objectId: oid, provenance: "objectIds", harvested: total }));
  return "ok";
}

const t0 = Date.now();
await mkdir(OUT, { recursive: true });
const idx = await buildIndex();
const sorted = [...idx.keys()].sort();
const per = Math.ceil(sorted.length / SHARDS);
const apns = sorted.slice(SHARD * per, (SHARD + 1) * per).slice(0, LIMIT); // contiguous APN range per shard
console.log(JSON.stringify({ event: "index", shard: SHARD, shards: SHARDS, first: apns[0], last: apns.at(-1), parcels: idx.size, selected: apns.length, ms: Date.now() - t0 }));
if (process.argv.includes("--validate")) {
  // Validate this shard's completed parcels: copy each data dir to validate/shardNN/<apn>/ and run CLI 2.
  const { cp } = await import("node:fs/promises");
  const V = path.join(OUT, "..", "las-vegas-validate", `shard${String(SHARD).padStart(2, "0")}of${SHARDS}`);
  await rm(V, { recursive: true, force: true }); await mkdir(V, { recursive: true });
  let n = 0, notDone = 0;
  for (const apn of apns) {
    try { await stat(path.join(OUT, apn, "done.json")); } catch { notDone += 1; continue; }
    try { await stat(path.join(OUT, apn, "property", "data")); } catch { continue; } // emitted 0 (empty refetch)
    await cp(path.join(OUT, apn, "property", "data"), path.join(V, apn), { recursive: true }); n += 1;
  }
  const csv = `${V}-errors.csv`;
  let out = "", code = 0;
  try { out = (await run(CLI, ["--offline", "validate", V, "--output-csv", csv], { maxBuffer: 1 << 26 })).stdout; }
  catch (err) { out = String(err.stdout ?? "") + String(err.stderr ?? ""); code = err.code ?? 1; }
  const errRows = Math.max(0, (await readFile(csv, "utf8").catch(() => "")).split("\n").filter(Boolean).length - 1);
  console.log(JSON.stringify({ event: "validate", shard: SHARD, shards: SHARDS, cli: CLI, parcelsInShard: apns.length, validated: n, notYetDone: notDone, exit: code, errorRows: errRows, summary: out.trim().split("\n").slice(-1)[0], errorsCsv: csv }));
  process.exit(0);
}
const stats = { cliRetries: 0, requests: 0, retries: 0, http429: 0, ok: 0, skip: 0, empty: 0, failed: 0 };
let next = 0;
const progress = setInterval(() => console.log(JSON.stringify({ event: "progress", at: new Date().toISOString(), done: stats.ok + stats.skip + stats.empty + stats.failed, of: apns.length, ...stats })), 60_000);
await Promise.all(Array.from({ length: WORKERS }, async () => {
  while (next < apns.length) {
    const apn = apns[next++];
    try { stats[await buildOne(apn, idx.get(apn), stats)] += 1; }
    catch (err) { stats.failed += 1; await appendFile(path.join(OUT, `failures${SFX}.ndjson`), JSON.stringify({ apn, error: String(err.message ?? err).slice(0, 300), at: new Date().toISOString() }) + "\n"); }
  }
}));
clearInterval(progress);
console.log(JSON.stringify({ event: "done", wallMs: Date.now() - t0, parcels: apns.length, ...stats }));
