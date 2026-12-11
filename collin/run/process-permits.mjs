// Chunked permit pipeline over the stored feed pages:
//   plan (group, exclude districts, match to roll) -> per chunk: Property Improvement
//   directories -> CLI 2 validate -> Query DB load -> archive + prune -> ledger.
// Unmatched permits (account not in the parcel roll) have no property identity, so no
// lexicon directory; they are loaded to the Query DB with null links and counted.
//
// Usage: node run/process-permits.mjs --chunks 1 | --all  [--first-size 500] [--size 5000]
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import os from "node:os";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readPage, readJson, writeJsonAtomic, urlFor } from "./lib/http.mjs";
import { groupPermitRows, isExcluded, buildPropertyDirectory, mapImprovement, normalizedForQueryDb } from "../adapter/permits.mjs";
import { writeProperty } from "../adapter/transform.mjs";

const RUN = path.dirname(fileURLToPath(import.meta.url));
const COLLIN = path.resolve(RUN, "..");
const CLI2 = path.join(os.homedir(), ".local", "elephant-cli-2", "elephant-cli");
const TSX = path.join(COLLIN, "elephant-query-db", "node_modules", ".bin", "tsx");
const LEDGER = path.join(RUN, "state", "permits-ledger.json");
const argv = process.argv.slice(2);
const opt = (k, d) => (argv.includes(`--${k}`) ? argv[argv.indexOf(`--${k}`) + 1] : d);
const firstSize = Number(opt("first-size", 500)), size = Number(opt("size", 5000));

const receipts = (f) => fs.readFileSync(path.join(RUN, "data", f, "receipts.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
const freeBytes = () => Number(execFileSync("df", ["-k", COLLIN]).toString().trim().split("\n").at(-1).split(/\s+/)[3]) * 1024;

// ---- plan
const t0 = Date.now();
const permitPages = receipts("permits");
const rows = [];
const requestByRowId = new Map();
for (const r of permitPages) for (const row of readPage(path.join(RUN, r.file))) { rows.push(row); requestByRowId.set(row[":id"], r.request); }
const groups = groupPermitRows(rows);
const wantedPropids = new Set(groups.map((g) => String(g[0].propid ?? "")));
const roll = new Map();
for (const r of receipts("roll")) for (const row of readPage(path.join(RUN, r.file))) if (wantedPropids.has(row.propid)) roll.set(row.propid, { row, request: r.request });

const plan = { feed_rows: rows.length, groups: groups.length, merged_duplicate_rows: rows.length - groups.length, excluded_groups: 0, excluded_rows: 0, matched_groups: 0, unmatched: {} };
const byPropid = new Map(); const unmatched = [];
for (const g of groups) {
  if (isExcluded(g[0])) { plan.excluded_groups++; plan.excluded_rows += g.length; continue; }
  const pid = String(g[0].propid ?? "");
  const r = roll.get(pid);
  const reason = !pid ? "no_propid" : !r ? "account_not_in_roll" : r.row.proptype === "Personal" ? "account_is_business_personal_property" : r.row.proptype === "Mineral" ? "account_is_mineral" : null;
  if (reason) { unmatched.push(g); plan.unmatched[reason] = (plan.unmatched[reason] ?? 0) + 1; continue; }
  plan.matched_groups++;
  if (!byPropid.has(pid)) byPropid.set(pid, []);
  byPropid.get(pid).push(g);
}
const propids = [...byPropid.keys()].sort();
const chunks = [];
let cur = [], n = 0;
for (const pid of propids) {
  cur.push(pid); n += byPropid.get(pid).length;
  if (n >= (chunks.length === 0 ? firstSize : size)) { chunks.push(cur); cur = []; n = 0; }
}
if (cur.length) chunks.push(cur);
plan.matched_propids = propids.length;
plan.chunks = chunks.length + 1; // + unmatched chunk
plan.seconds = (Date.now() - t0) / 1000;
console.log(JSON.stringify({ event: "plan", ...plan }));
const ledger = readJson(LEDGER, { plan: null, chunks: {} });
ledger.plan = plan;
writeJsonAtomic(LEDGER, ledger);

const requestFor = (g) => requestByRowId.get(g[0][":id"]);
const which = argv.includes("--all") ? [...chunks.keys()].map((i) => i + 1).concat(["unmatched"]) : opt("chunks", "1").split(",").map((x) => (x === "unmatched" ? x : Number(x)));

for (const c of which) {
  const name = c === "unmatched" ? "permit-chunk-unmatched" : `permit-chunk-${String(c).padStart(5, "0")}`;
  const members = c === "unmatched" ? null : chunks[c - 1];
  const digest = crypto.createHash("sha256").update(JSON.stringify(c === "unmatched" ? unmatched.map((g) => g.map((r) => r[":id"])) : members.map((p) => byPropid.get(p).map((g) => g.map((r) => r[":id"]))))).digest("hex");
  if (ledger.chunks[name]?.status === "archived" && ledger.chunks[name].plan_sha256 === digest) { console.log(JSON.stringify({ event: "skip_done", chunk: name })); continue; }
  const free = freeBytes();
  const pg = spawnSync("docker", ["inspect", "-f", "{{.State.Running}}", "collin-oracle-postgres-1"], { encoding: "utf8" });
  if (free < 3 * 1024 ** 3 || pg.stdout.trim() !== "true") { console.log(JSON.stringify({ event: "paused", before_chunk: name, free_bytes: free })); process.exit(3); }

  const dir = path.join(RUN, "permit-chunks", name), out = path.join(dir, "out");
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
  const timing = {}; let t = Date.now();
  const counts = { propids: 0, permits: 0, quarantined_dates: 0, unmapped_types: {}, build_skipped: 0 };
  const qdb = [];
  let validation = null;
  if (members) {
    for (const pid of members) {
      const gs = byPropid.get(pid); const r = roll.get(pid);
      const b = buildPropertyDirectory({ propid: pid, groups: gs, rollRow: r.row, rollRequest: r.request, requestFor });
      if (b.status !== "ok") { counts.build_skipped += gs.length; continue; }
      writeProperty(out, pid, b.files);
      counts.propids++; counts.permits += b.stats.improvements; counts.quarantined_dates += b.stats.quarantinedDates;
      for (const [k, v] of Object.entries(b.stats.unmappedTypes)) counts.unmapped_types[k] = (counts.unmapped_types[k] ?? 0) + v;
    }
    timing.build_s = (Date.now() - t) / 1000; t = Date.now();
    const csv = path.join(dir, "cli2-validate.csv");
    const v = spawnSync(CLI2, ["validate", out, "--output-csv", csv], { encoding: "utf8", maxBuffer: 64 << 20 });
    timing.validate_s = (Date.now() - t) / 1000;
    const m = (v.stdout + v.stderr).match(/Properties processed: (\d+), succeeded: (\d+), failed: (\d+)/);
    const errs = fs.existsSync(csv) ? fs.readFileSync(csv, "utf8").trim().split("\n").slice(1) : [];
    const bad = new Set(errs.map((l) => l.match(/\/out\/([^/]+)\//)?.[1]).filter(Boolean));
    validation = { exit: v.status, processed: Number(m?.[1]), succeeded: Number(m?.[2]), failed: Number(m?.[3]), error_rows: errs.length, invalid_propids: bad.size };
    for (const pid of members) {
      if (bad.has(pid)) continue;
      for (const g of byPropid.get(pid)) qdb.push(normalizedForQueryDb(g, mapImprovement(g, requestFor(g)).record, true, urlFor(requestFor(g))));
    }
  } else {
    for (const g of unmatched) qdb.push(normalizedForQueryDb(g, mapImprovement(g, requestFor(g)).record, false, urlFor(requestFor(g))));
    counts.permits = unmatched.length;
  }
  fs.writeFileSync(path.join(dir, "permits.jsonl"), qdb.map((x) => JSON.stringify(x)).join("\n") + "\n");
  t = Date.now();
  const archive = path.join(RUN, "archive", `${name}.tar.gz`);
  const l = spawnSync(TSX, [path.join(RUN, "load-permits.mts"), "--input", path.join(dir, "permits.jsonl"), "--artifact-uri", `file://${archive}`, "--report", path.join(dir, "load-report.json")],
    { encoding: "utf8", cwd: path.join(COLLIN, "elephant-query-db"), maxBuffer: 64 << 20 });
  timing.load_s = (Date.now() - t) / 1000;
  if (l.status !== 0 && l.status !== 2) { console.error(l.stderr.slice(-3000)); throw new Error(`load failed for ${name}`); }
  const load = JSON.parse(fs.readFileSync(path.join(dir, "load-report.json"), "utf8"));
  t = Date.now();
  let archived = null;
  if (load.failed === 0 && !argv.includes("--keep")) {
    fs.mkdirSync(path.dirname(archive), { recursive: true });
    execFileSync("tar", ["-czf", archive, "-C", dir, "."]);
    archived = { file: path.relative(RUN, archive), sha256: crypto.createHash("sha256").update(fs.readFileSync(archive)).digest("hex"), bytes: fs.statSync(archive).size };
    fs.rmSync(dir, { recursive: true, force: true });
  }
  timing.archive_s = (Date.now() - t) / 1000;
  ledger.chunks[name] = { status: archived ? "archived" : load.failed ? "load_failed" : "loaded_kept", plan_sha256: digest, counts, validation,
    load: { ...load, failures: load.failures.length }, archive: archived, timing, merged_at: new Date().toISOString(), free_bytes_after: freeBytes() };
  writeJsonAtomic(LEDGER, ledger);
  console.log(JSON.stringify({ event: "chunk_done", chunk: name, ...ledger.chunks[name] }));
}
