#!/usr/bin/env node
/**
 * Resumable parallel appraisal runner for Los Angeles County (job-local).
 *
 *   node bin/la-parallel-runner.mjs --seed <csv> --out <abs run dir> [--workers 4] [--delay-ms 100]
 *     [--validate-batch 250] [--limit N]
 *
 * Per parcel: GET Assessor parceldetail -> raw body (input.json) + receipt.json (url, status, bytes,
 * sha256, latency) -> transform (adapter transformParcel) -> transformed.zip. Expanded data/ dirs are
 * NOT kept (disk); batched `elephant-cli validate` extracts zips into a temp batch dir.
 *
 * Resume: a parcel is skipped when its receipt is 200, input.json sha256 matches the receipt, and
 * transformed.zip exists for the current transform version. A version change re-transforms from the
 * saved bytes without refetching. Validation results are kept per batch under validation/.
 *
 * Stop rules (trip -> all workers pause with escalating back-off 60/120/240/480/960 s; 5 consecutive
 * trips without a healthy window in between -> stop): any HTTP 429, any non-JSON/challenge body,
 * 3+ 5xx/network errors within the last 50 requests, rolling p95 (last 200) > max(3x baseline p95, 2000 ms).
 * PAUSE file in the run dir idles all workers; STOP file or SIGTERM drains and exits.
 */
import { createReadStream, existsSync } from "node:fs";
import { mkdir, readFile, writeFile, rm, appendFile, rename } from "node:fs/promises";
import { createInterface } from "node:readline";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import AdmZipCtor from "adm-zip";
import { transformParcel, assertAin, DETAIL_URL, TRANSFORM_VERSION } from "../src/counties/los-angeles/adapter.mjs";

const execFileAsync = promisify(execFile);
const ELEPHANT_CLI = process.env.ELEPHANT_CLI_BIN ?? `${process.env.HOME}/oracle-jobs/tools/elephant-cli-main/node_modules/.bin/elephant-cli`;
const USER_AGENT = "Mozilla/5.0 (compatible; oracle-county-ingest/1.0)";
const MANIFEST_URL = "https://lexicon.elephant.xyz/api/manifest";


function flags(argv) {
  const f = {};
  for (let i = 0; i < argv.length; i += 2) {
    if (!argv[i].startsWith("--")) throw new Error(`Unexpected argument ${argv[i]}`);
    f[argv[i].slice(2)] = argv[i + 1];
  }
  return f;
}
const F = flags(process.argv.slice(2));
const SEED = F.seed; const OUT = F.out;
if (!SEED || !OUT || !path.isAbsolute(OUT)) throw new Error("--seed and absolute --out are required");
const WORKERS = Number(F.workers ?? 4);
const DELAY_MS = Number(F["delay-ms"] ?? 100);
const VALIDATE_BATCH = Number(F["validate-batch"] ?? 250);
const VALIDATE_CONCURRENCY = Number(F["validate-concurrency"] ?? 6);
const LIMIT = F.limit ? Number(F.limit) : Infinity;
const BASELINE_P95 = Number(F["baseline-p95-ms"] ?? 350);
const BACKOFF_S = (F["backoff-s"] ?? "60,120,240,480,960").split(",").map(Number);
// Test-only override; must be loopback so it can never redirect production traffic elsewhere.
const FETCH_BASE = F["test-detail-url"] ?? DETAIL_URL;
if (F["test-detail-url"] && !/^http:\/\/127\.0\.0\.1:\d+\//.test(FETCH_BASE)) throw new Error("--test-detail-url must be http://127.0.0.1:<port>/...");

/** Minimal RFC4180 line parser (seed has no embedded newlines). */
function parseCsvLine(line) {
  const out = []; let cur = ""; let q = false;
  for (let i = 0; i < line.length; i += 1) {
    const c = line[i];
    if (q) { if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i += 1; } else q = false; } else cur += c; }
    else if (c === '"') q = true; else if (c === ",") { out.push(cur); cur = ""; } else cur += c;
  }
  out.push(cur); return out;
}
const sha256 = (b) => createHash("sha256").update(b).digest("hex");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pct = (arr, p) => { if (!arr.length) return null; const s = [...arr].sort((a, b) => a - b); return Math.round(s[Math.min(s.length - 1, Math.floor(s.length * p))]); };
const parcelDir = (ain) => path.join(OUT, "parcels", ain.slice(0, 4), ain);

// ---- shared state ----
const st = {
  startedAt: new Date().toISOString(), total: 0, queued: 0, done: 0, skipped: 0, retransformed: 0, failed: 0,
  fetched: 0, errors: { http429: 0, challenge: 0, http5xx: 0, network: 0, http4xx: 0, transform: 0 },
  trips: [], consecutiveTrips: 0, pausedUntil: 0, stopReason: null, validation: { queued: 0, batches: 0, properties: 0, errorRows: 0, failedBatches: 0 },
};
const lat = []; const recent = []; let latBaselineDone = false; let sinceTripOk = 0;
let stopping = false; const pendingValidate = []; const validateQueue = []; let validateActive = 0; let batchSeq = 0; const inflight = new Set();
const ledger = path.join(OUT, "ledger.jsonl");

async function trip(reason) {
  if (stopping || Date.now() < st.pausedUntil) return; // response that was in flight when the pause began
  st.consecutiveTrips = sinceTripOk === 0 ? st.consecutiveTrips + 1 : 1;
  sinceTripOk = 0;
  const wait = BACKOFF_S[Math.min(st.consecutiveTrips - 1, BACKOFF_S.length - 1)];
  st.trips.push({ at: new Date().toISOString(), reason, consecutive: st.consecutiveTrips, backoffS: wait });
  if (st.consecutiveTrips >= 5) { st.stopReason = `5 consecutive trips; last: ${reason}`; stopping = true; return; }
  st.pausedUntil = Date.now() + wait * 1000;
  recent.length = 0; lat.length = 0;
}
function record(kind, ms) {
  recent.push(kind); if (recent.length > 50) recent.shift();
  if (ms !== undefined) { lat.push(ms); if (lat.length > 200) lat.shift(); }
  if (kind === "ok") sinceTripOk += 1;
}
function checkHealth() {
  if (recent.filter((k) => k === "5xx" || k === "net").length >= 3) return "3+ 5xx/network errors in last 50 requests";
  if (lat.length >= 100) { const p95 = pct(lat, 0.95); if (p95 > Math.max(3 * BASELINE_P95, 2000)) return `rolling p95 ${p95} ms above threshold`; }
  return null;
}

async function waitIfPaused() {
  for (;;) {
    if (stopping) return false;
    if (existsSync(path.join(OUT, "STOP"))) { st.stopReason = st.stopReason ?? "STOP file"; stopping = true; return false; }
    if (existsSync(path.join(OUT, "PAUSE")) || Date.now() < st.pausedUntil) { await sleep(2000); continue; }
    return true;
  }
}

let manifest;
async function transformAndZip(dir, row, body) {
  const { files, warnings } = transformParcel({ parsed: JSON.parse(body.toString("utf8")), seedRow: row, manifest });
  const zip = new AdmZipCtor();
  for (const name of Object.keys(files).sort()) zip.addFile(`data/${name}`, Buffer.from(`${JSON.stringify(files[name], null, 2)}\n`));
  const tmp = path.join(dir, "transformed.zip.tmp");
  zip.writeZip(tmp); await rename(tmp, path.join(dir, "transformed.zip"));
  return warnings;
}

async function processRow(row) {
  const ain = row.parcel_id; assertAin(ain);
  const dir = parcelDir(ain); const rcptPath = path.join(dir, "receipt.json");
  // resume
  if (existsSync(rcptPath) && existsSync(path.join(dir, "input.json"))) {
    const rc = JSON.parse(await readFile(rcptPath, "utf8"));
    const body = await readFile(path.join(dir, "input.json"));
    if (rc.status === 200 && rc.sha256 === sha256(body)) {
      if (rc.transformVersion === TRANSFORM_VERSION && rc.transform === "ok" && existsSync(path.join(dir, "transformed.zip"))) {
        st.skipped += 1;
        if (rc.validation?.transformVersion !== TRANSFORM_VERSION) pendingValidate.push(ain);
        return "skip";
      }
      try { rc.warnings = await transformAndZip(dir, row, body); rc.transform = "ok"; rc.error = null; st.retransformed += 1; }
      catch (e) { rc.transform = "failed"; rc.error = String(e.message ?? e); st.failed += 1; st.errors.transform += 1; }
      rc.transformVersion = TRANSFORM_VERSION; await writeFile(rcptPath, JSON.stringify(rc, null, 2));
      if (rc.transform === "ok") { st.done += 1; pendingValidate.push(ain); }
      return "retransform";
    }
  }
  if (!(await waitIfPaused())) return "stopped";
  const url = `${FETCH_BASE}?ain=${ain}`; const t0 = performance.now(); const fetchedAt = new Date().toISOString();
  let res; let body;
  try {
    res = await fetch(url, { headers: { "User-Agent": USER_AGENT, Accept: "application/json" }, signal: AbortSignal.timeout(30000) });
    body = Buffer.from(await res.arrayBuffer());
  } catch (e) {
    st.errors.network += 1; record("net"); const h = checkHealth(); if (h) await trip(h);
    await appendFile(ledger, JSON.stringify({ ain, at: fetchedAt, outcome: "network_error", error: String(e.message ?? e) }) + "\n");
    return "neterr";
  }
  const latencyMs = Math.round(performance.now() - t0); st.fetched += 1;
  const contentType = res.headers.get("content-type") ?? "";
  const receipt = { ain, url, method: "GET", status: res.status, contentType, bytes: body.length, sha256: sha256(body), latencyMs, fetchedAt, transformVersion: TRANSFORM_VERSION };
  if (res.status === 429) { st.errors.http429 += 1; record("429", latencyMs); await trip(`HTTP 429 on ${ain}`); return "429"; }
  if (res.status >= 500) { st.errors.http5xx += 1; record("5xx", latencyMs); const h = checkHealth(); if (h) await trip(h); await appendFile(ledger, JSON.stringify({ ain, at: fetchedAt, outcome: `http_${res.status}` }) + "\n"); return "5xx"; }
  const looksJson = contentType.includes("json") && /^\s*[{[]/.test(body.subarray(0, 64).toString("utf8"));
  if (res.status === 200 && !looksJson) {
    st.errors.challenge += 1; record("challenge", latencyMs);
    await mkdir(path.join(OUT, "challenges"), { recursive: true });
    await writeFile(path.join(OUT, "challenges", `${ain}-${Date.now()}.body`), body);
    await trip(`non-JSON/challenge body on ${ain} (${contentType})`); return "challenge";
  }
  record("ok", latencyMs);
  if (!latBaselineDone && lat.length >= 200) latBaselineDone = true;
  const h = checkHealth(); if (h) await trip(h);
  await mkdir(dir, { recursive: true });
  if (res.status !== 200) {
    st.errors.http4xx += 1; st.failed += 1; receipt.transform = "not_attempted"; receipt.error = `HTTP ${res.status}`;
    await writeFile(path.join(dir, "rejected-input.body"), body); await writeFile(rcptPath, JSON.stringify(receipt, null, 2));
    return "4xx";
  }
  let parsedAin = null; try { parsedAin = JSON.parse(body.toString("utf8"))?.Parcel?.AIN ?? null; } catch {}
  if (parsedAin !== ain) {
    st.failed += 1; receipt.transform = "rejected"; receipt.error = `AIN mismatch/empty: seed ${ain} vs source ${parsedAin}`;
    await writeFile(path.join(dir, "rejected-input.json"), body); await writeFile(rcptPath, JSON.stringify(receipt, null, 2));
    return "mismatch";
  }
  await writeFile(path.join(dir, "input.json"), body);
  try { receipt.warnings = await transformAndZip(dir, row, body); receipt.transform = "ok"; receipt.error = null; st.done += 1; pendingValidate.push(ain); }
  catch (e) { receipt.transform = "failed"; receipt.error = String(e.message ?? e); st.failed += 1; st.errors.transform += 1; }
  await writeFile(rcptPath, JSON.stringify(receipt, null, 2));
  return "ok";
}

async function validateBatch(ains) {
  batchSeq += 1; const id = `b${process.pid}-${String(batchSeq).padStart(6, "0")}`;
  const bdir = path.join(OUT, "validate-tmp", id);
  await mkdir(bdir, { recursive: true });
  for (const ain of ains) new AdmZipCtor(path.join(parcelDir(ain), "transformed.zip")).extractAllTo(path.join(bdir, ain), true);
  const csv = path.join(OUT, "validation", `${id}-errors.csv`);
  await mkdir(path.dirname(csv), { recursive: true });
  let exit = 0;
  try { await execFileAsync(ELEPHANT_CLI, ["validate", bdir, "--output-csv", csv], { maxBuffer: 64 << 20 }); } catch (e) { exit = e.code ?? 1; }
  let rows = [];
  try { rows = (await readFile(csv, "utf8")).trim().split("\n").slice(1).filter(Boolean); } catch {}
  const bad = [...new Set(rows.map((r) => (r.match(/validate-tmp\/b\d+\/(\d{10})\//) ?? [])[1]).filter(Boolean))];
  st.validation.batches += 1; st.validation.properties += ains.length; st.validation.errorRows += rows.length;
  if (exit !== 0 || rows.length) st.validation.failedBatches += 1;
  st.validation.failedProperties = (st.validation.failedProperties ?? 0) + bad.length;
  if (exit !== 0 && rows.length === 0) throw new Error(`validate exited ${exit} with no error rows (batch ${id})`);
  for (const ain of ains) {
    const rp = path.join(parcelDir(ain), "receipt.json"); const rc = JSON.parse(await readFile(rp, "utf8"));
    rc.validation = { batch: id, ok: !bad.includes(ain), transformVersion: TRANSFORM_VERSION };
    await writeFile(rp, JSON.stringify(rc, null, 2));
  }
  await writeFile(path.join(OUT, "validation", `${id}.json`), JSON.stringify({ id, at: new Date().toISOString(), transformVersion: TRANSFORM_VERSION, properties: ains.length, exit, errorRows: rows.length, failedAins: bad, ains }, null, 2));
  await rm(bdir, { recursive: true, force: true });
}
function pumpValidate() {
  while (validateActive < VALIDATE_CONCURRENCY && validateQueue.length) {
    const batch = validateQueue.shift(); validateActive += 1;
    const pr = validateBatch(batch).catch(async (e) => { st.validation.failedBatches += 1; await appendFile(ledger, JSON.stringify({ outcome: "validate_error", ains: batch, error: String(e.message ?? e) }) + "\n"); })
      .finally(() => { validateActive -= 1; inflight.delete(pr); pumpValidate(); });
    inflight.add(pr);
  }
}
function maybeValidate(force = false) {
  while (pendingValidate.length >= VALIDATE_BATCH || (force && pendingValidate.length)) validateQueue.push(pendingValidate.splice(0, VALIDATE_BATCH));
  pumpValidate();
}
async function drainValidate() { maybeValidate(true); while (inflight.size || validateQueue.length) { await Promise.race([...inflight, sleep(1000)]); pumpValidate(); } }

async function writeProgress(final = false) {
  const elapsedS = (Date.now() - Date.parse(st.startedAt)) / 1000;
  const processed = st.done + st.failed;
  const rate = st.fetched / Math.max(elapsedS, 1);
  const remaining = Math.max(st.total - processed - st.skipped, 0);
  const p = { ...st, workers: WORKERS, delayMs: DELAY_MS, transformVersion: TRANSFORM_VERSION, elapsedS: Math.round(elapsedS), processed, remaining,
    fetchRatePerS: +rate.toFixed(2), parcelsPerHour: Math.round(rate * 3600), p50Ms: pct(lat, 0.5), p95Ms: pct(lat, 0.95),
    etaAt: rate > 0 ? new Date(Date.now() + (remaining / rate) * 1000).toISOString() : null, paused: existsSync(path.join(OUT, "PAUSE")) || Date.now() < st.pausedUntil,
    pausedUntil: st.pausedUntil ? new Date(st.pausedUntil).toISOString() : null, final, updatedAt: new Date().toISOString(), trips: st.trips.slice(-10) };
  await writeFile(path.join(OUT, "progress.json.tmp"), JSON.stringify(p, null, 2)); await rename(path.join(OUT, "progress.json.tmp"), path.join(OUT, "progress.json"));
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const lock = path.join(OUT, "runner.lock");
  if (existsSync(lock)) { const pid = Number(await readFile(lock, "utf8")); try { process.kill(pid, 0); throw new Error(`runner already running (pid ${pid})`); } catch (e) { if (e.code !== "ESRCH") throw e; } }
  await writeFile(lock, String(process.pid));
  process.on("SIGTERM", () => { st.stopReason = st.stopReason ?? "SIGTERM"; stopping = true; });
  process.on("SIGINT", () => { st.stopReason = st.stopReason ?? "SIGINT"; stopping = true; });
  const r = await fetch(MANIFEST_URL); if (!r.ok || !(r.headers.get("content-type") ?? "").includes("json")) throw new Error("lexicon manifest unavailable");
  manifest = await r.json();
  // count rows
  await new Promise((res) => { let n = -1; createInterface({ input: createReadStream(SEED) }).on("line", () => { n += 1; }).on("close", () => { st.total = Math.min(n, LIMIT); res(); }); });
  const rl = createInterface({ input: createReadStream(SEED) });
  let header = null; const queue = []; let ended = false; let read = 0;
  rl.on("line", (line) => {
    if (!header) { header = parseCsvLine(line); return; }
    if (read >= LIMIT) return; read += 1;
    const v = parseCsvLine(line); const row = {}; header.forEach((h, i) => { row[h] = v[i] ?? ""; });
    queue.push(row); if (queue.length > 2000) rl.pause();
  });
  rl.on("close", () => { ended = true; });
  const progressTimer = setInterval(() => { writeProgress().catch(() => {}); maybeValidate(); }, 10000);
  const serverFailures = new Map();
  // --skip-file: AINs deferred in this pass (no fetch, no receipt) so a later pass retries them.
  const skipSet = new Set(F["skip-file"] ? (await readFile(F["skip-file"], "utf8")).split(/\s+/).filter(Boolean) : []);
  const worker = async () => {
    for (;;) {
      if (stopping) return;
      maybeValidate();
      while (validateQueue.length > 2 * VALIDATE_CONCURRENCY && !stopping) await sleep(500);
      const row = queue.shift();
      if (!row) { if (ended) return; rl.resume(); await sleep(50); continue; }
      if (queue.length < 500) rl.resume();
      if (skipSet.has(row.parcel_id) || !row.parcel_id) { st.deferred = (st.deferred ?? 0) + 1; continue; }
      let outcome;
      try { outcome = await processRow(row); } catch (e) { st.failed += 1; outcome = "error"; await appendFile(ledger, JSON.stringify({ ain: row.parcel_id, outcome: "runner_error", error: String(e.message ?? e) }) + "\n"); }
      if (outcome === "5xx" || outcome === "neterr") {
        // Per-parcel retry cap: a parcel the server always fails on goes to the back of the line, and after 3 tries is set aside (no receipt, so a later resume retries it).
        const n = (serverFailures.get(row.parcel_id) ?? 0) + 1; serverFailures.set(row.parcel_id, n);
        if (n >= 3) { st.failed += 1; serverFailures.delete(row.parcel_id); await appendFile(ledger, JSON.stringify({ ain: row.parcel_id, at: new Date().toISOString(), outcome: "gave_up_after_3_server_errors" }) + "\n"); }
        else queue.push(row);
      } else if (outcome === "429" || outcome === "challenge") queue.unshift(row); // retry later
      if (outcome !== "skip" && outcome !== "retransform") await sleep(DELAY_MS);
    }
  };
  await Promise.all(Array.from({ length: WORKERS }, worker));
  clearInterval(progressTimer);
  await drainValidate();
  await writeProgress(true);
  await rm(lock, { force: true });
  console.log(JSON.stringify({ event: "runner_exit", stopReason: st.stopReason, done: st.done, failed: st.failed, skipped: st.skipped, validation: st.validation }));
  process.exit(st.stopReason && st.stopReason !== "SIGTERM" && st.stopReason !== "SIGINT" && st.stopReason !== "STOP file" ? 2 : 0);
}
main().catch(async (e) => { console.error(e); try { await writeProgress(true); } catch {} process.exit(1); });
