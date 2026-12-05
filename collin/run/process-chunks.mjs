// Chunked pipeline over stored roll pages: transform -> CLI 2 validate -> Query DB load ->
// archive (tar.gz + sha256) -> prune the property directories. Resumable: a chunk whose
// ledger entry is "archived" with the same input digest is skipped.
//
// Usage: node run/process-chunks.mjs [--pages 1,2,3 | --all] [--keep]
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import os from "node:os";
import { readPage, readJson, writeJsonAtomic } from "./lib/http.mjs";
import { buildGeometryIndex } from "./lib/geometry-index.mjs";
import { transformRow, writeProperty } from "../adapter/transform.mjs";
import { loadEntities } from "../adapter/context.mjs";

const RUN = path.dirname(fileURLToPath(import.meta.url));
const COLLIN = path.resolve(RUN, "..");
const CLI2 = path.join(os.homedir(), ".local", "elephant-cli-2", "elephant-cli");
const TSX = path.join(COLLIN, "elephant-query-db", "node_modules", ".bin", "tsx");
const LEDGER = path.join(RUN, "state", "ledger.json");
const argv = process.argv.slice(2);
const keep = argv.includes("--keep");
const rollReceipts = fs.readFileSync(path.join(RUN, "data", "roll", "receipts.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
const wanted = argv.includes("--all") ? rollReceipts.map((r) => r.page) : (argv[argv.indexOf("--pages") + 1] ?? "1").split(",").map(Number);

const t0 = Date.now();
const geo = buildGeometryIndex(RUN);
console.log(JSON.stringify({ event: "geometry_index", ...geo.stats, seconds: (Date.now() - t0) / 1000 }));
const entities = loadEntities(path.join(COLLIN, "fixtures"));
const ledger = readJson(LEDGER, { chunks: {} });

function freeBytes() {
  const out = execFileSync("df", ["-k", COLLIN]).toString().trim().split("\n").at(-1).split(/\s+/);
  return Number(out[3]) * 1024;
}
function duBytes(p) {
  if (!fs.existsSync(p)) return 0;
  return Number(execFileSync("du", ["-sk", p]).toString().split(/\s+/)[0]) * 1024;
}

for (const page of wanted) {
  const rec = rollReceipts.find((r) => r.page === page);
  if (!rec) throw new Error(`roll page ${page} not fetched`);
  const name = `chunk-${String(page).padStart(5, "0")}`;
  const prior = ledger.chunks[name];
  if (prior?.status === "archived" && prior.input_sha256 === rec.sha256) { console.log(JSON.stringify({ event: "skip_done", chunk: name })); continue; }
  // Chunk-boundary guards: pause (exit 3) when disk is low or the database container is down.
  const free = freeBytes();
  const pg = spawnSync("docker", ["inspect", "-f", "{{.State.Running}}", "collin-oracle-postgres-1"], { encoding: "utf8" });
  if (free < 3 * 1024 ** 3 || pg.status !== 0 || pg.stdout.trim() !== "true") {
    console.log(JSON.stringify({ event: "paused", before_chunk: name, free_bytes: free, postgres_running: pg.stdout.trim() || pg.stderr.trim() }));
    process.exit(3);
  }

  const dir = path.join(RUN, "chunks", name);
  const out = path.join(dir, "out");
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const timing = {};
  let t = Date.now();

  // 1. transform
  const rows = readPage(path.join(RUN, rec.file));
  const counts = { accounts: rows.length, transformed: 0, skipped: {}, by_proptype: {}, geometry_with: 0, geometry_without: 0, address_structured: 0, mailing: 0, exemptions_linked: 0, jurisdictions: 0 };
  const raw = {};
  for (const row of rows) {
    counts.by_proptype[row.proptype] = (counts.by_proptype[row.proptype] ?? 0) + 1;
    const g = geo.lookup(row.propid);
    const res = transformRow(row, { entities, geometry: g.request ? g : { request: null, requests: [], parsed: { rings: [], holes: 0, features: 0 } }, rollRequest: rec.request });
    if (res.status !== "ok") { counts.skipped[res.reason] = (counts.skipped[res.reason] ?? 0) + 1; continue; }
    writeProperty(out, row.propid, res.files);
    raw[row.propid] = row;
    counts.transformed++;
    if (g.parsed.rings.length) counts.geometry_with++; else counts.geometry_without++;
    if (res.stats.address === "structured") counts.address_structured++;
    if (res.stats.mailing) counts.mailing++;
    counts.exemptions_linked += res.stats.exemptions_linked;
    counts.jurisdictions += res.stats.jurisdictions;
  }
  timing.transform_s = (Date.now() - t) / 1000;
  const outBytes = duBytes(out);

  // 2. CLI 2 validate
  t = Date.now();
  const csv = path.join(dir, "cli2-validate.csv");
  const v = spawnSync(CLI2, ["validate", out, "--output-csv", csv], { encoding: "utf8", maxBuffer: 64 << 20 });
  timing.validate_s = (Date.now() - t) / 1000;
  const summary = (v.stdout + v.stderr).match(/Properties processed: (\d+), succeeded: (\d+), failed: (\d+)/);
  const errorLines = fs.existsSync(csv) ? fs.readFileSync(csv, "utf8").trim().split("\n").slice(1) : [];
  const failedDirs = new Set(errorLines.map((l) => { const m = l.match(/\/out\/([^/]+)\//); return m?.[1]; }).filter(Boolean));
  const valid = Object.keys(raw).filter((p) => !failedDirs.has(p));
  const validation = { exit: v.status, processed: Number(summary?.[1] ?? NaN), succeeded: Number(summary?.[2] ?? NaN), failed: Number(summary?.[3] ?? NaN), error_rows: errorLines.length, invalid_propids: failedDirs.size };

  // 3. load
  t = Date.now();
  fs.writeFileSync(path.join(dir, "valid.json"), JSON.stringify(valid));
  fs.writeFileSync(path.join(dir, "raw.json"), JSON.stringify(raw));
  const archive = path.join(RUN, "archive", `${name}.tar.gz`);
  const l = spawnSync(TSX, [path.join(RUN, "load-chunk.mts"), "--chunk-dir", out, "--valid", path.join(dir, "valid.json"), "--raw", path.join(dir, "raw.json"),
    "--artifact-uri", `file://${archive}`, "--report", path.join(dir, "load-report.json")], { encoding: "utf8", cwd: path.join(COLLIN, "elephant-query-db"), maxBuffer: 64 << 20 });
  timing.load_s = (Date.now() - t) / 1000;
  if (l.status !== 0 && l.status !== 2) { console.error(l.stderr.slice(-3000)); throw new Error(`load failed for ${name} (exit ${l.status})`); }
  const load = JSON.parse(fs.readFileSync(path.join(dir, "load-report.json"), "utf8"));

  // 4. archive + prune (only when every valid property loaded)
  t = Date.now();
  let archived = null;
  if (load.failed === 0 && !keep) {
    fs.mkdirSync(path.dirname(archive), { recursive: true });
    execFileSync("tar", ["-czf", archive, "-C", dir, "out", "cli2-validate.csv", "valid.json", "load-report.json"]);
    const sha = crypto.createHash("sha256").update(fs.readFileSync(archive)).digest("hex");
    archived = { file: path.relative(RUN, archive), sha256: sha, bytes: fs.statSync(archive).size };
    fs.rmSync(out, { recursive: true, force: true });
    fs.rmSync(path.join(dir, "raw.json"), { force: true });
  }
  timing.archive_s = (Date.now() - t) / 1000;

  ledger.chunks[name] = {
    status: archived ? "archived" : load.failed ? "load_failed" : "loaded_kept",
    page, input_file: rec.file, input_sha256: rec.sha256, request: rec.request, counts, validation,
    load: { loaded: load.loaded, failed: load.failed, attemptedRows: load.attemptedRows, changedRows: load.changedRows, unchangedRows: load.unchangedRows, skippedFiles: load.skippedFiles },
    out_bytes_before_prune: outBytes, archive: archived, timing, merged_at: new Date().toISOString(), free_bytes_after: freeBytes(),
  };
  writeJsonAtomic(LEDGER, ledger);
  console.log(JSON.stringify({ event: "chunk_done", chunk: name, ...ledger.chunks[name], request: undefined }));
}
