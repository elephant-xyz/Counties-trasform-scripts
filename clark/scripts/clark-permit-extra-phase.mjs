// Extra Tyler detail phases for Clark NV, run outside the services process (no restart needed).
//   plan <jurisdiction> detail-lo     list-only permits (skipped by detail-bt), minus ones already captured OK in phase "detail"
//   plan <jurisdiction> detail-retry  permits whose permitdetail failed in detail-bt (requires detail-bt complete)
//   run  <jurisdiction> <phase> --max N --start K --ramp-min M
// Uses runTask from permit-bulk.mjs (same fetcher, raw/<phase>/<id>.ndjson.gz, checkpoints/<phase>/<id>.json).
// Never touches detail-bt plans or checkpoints. Plans are immutable once written.
// Auto-stop: every minute, sum throttled202+429+5xx+network errors of tasks this run completed in the last
// 15 minutes; on a meaningful rise drop one lane and hold (no further ramp); at 1 lane with a high rate, pause.
import path from "node:path";
import { readdir, readFile, statfs } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { jobDir, readJsonIf, runTask, ensurePlan } from "../src/counties/clark/permit-bulk.mjs";
import { writeFile, rename, mkdir } from "node:fs/promises";

const dataDir = process.env.DATA_DIR;
const jobId = process.env.JOB_ID ?? "full-20261128-permits";
const [cmd, jurisdiction, phase, ...rest] = process.argv.slice(2);
const arg = (k, d) => { const i = rest.indexOf(`--${k}`); return i >= 0 ? Number(rest[i + 1]) : d; };
if (!["henderson", "north-las-vegas"].includes(jurisdiction)) throw new Error("jurisdiction must be henderson or north-las-vegas");
if (!["detail-lo", "detail-retry"].includes(phase)) throw new Error("phase must be detail-lo or detail-retry");
const base = jobDir(dataDir, jobId, jurisdiction);
const planFile = path.join(base, "plan", `${phase}.json`);
const pt = (t = Date.now()) => new Date(t).toLocaleString("en-US", { timeZone: "America/Los_Angeles", hour12: false }) + " PT";
const log = (...a) => console.log(pt(), ...a);

async function atomicWrite(file, data) {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  await writeFile(tmp, data);
  await rename(tmp, file);
}
const detailOk = (ex) => { try { return JSON.parse(ex.bodyText).Success === true; } catch { return false; } };

async function* rawLines(ph) {
  const dir = path.join(base, "raw", ph);
  let files = [];
  try { files = (await readdir(dir)).filter((f) => f.endsWith(".ndjson.gz")).sort(); } catch {}
  for (const f of files) {
    for (const l of gunzipSync(await readFile(path.join(dir, f))).toString("utf8").split("\n")) if (l) yield [f.replace(/\.ndjson\.gz$/, ""), JSON.parse(l)];
  }
}

async function planDetailLo() {
  const listOnly = (await readFile(path.join(base, "index", "list-only.ndjson"), "utf8")).split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const byId = new Map();
  for (const l of (await readFile(path.join(base, "index", "permits.ndjson"), "utf8")).split("\n")) if (l) { const r = JSON.parse(l); byId.set(r.case_id, r); }
  const ok = new Set();
  for await (const [, r] of rawLines("detail")) { const ex = r.exchanges.find((e) => e.kind === "permitdetail"); if (ex && detailOk(ex)) ok.add(r.case_id); }
  const wanted = listOnly.filter((r) => !ok.has(r.case_id));
  const chunk = 250, tasks = [];
  for (let i = 0; i < wanted.length; i += chunk) tasks.push({ id: `l${String(i / chunk).padStart(5, "0")}`, items: wanted.slice(i, i + chunk).map((r) => ({ case_id: r.case_id, permit_number: r.permit_number, apn_as_printed: byId.get(r.case_id)?.apn_as_printed ?? null, case_type: r.case_type })) });
  return { jurisdiction, phase, source: "index/list-only.ndjson (types skipped by detail-bt)", listOnly: listOnly.length, alreadyCapturedInDetail: listOnly.length - wanted.length, expected: wanted.length, chunkSize: chunk, tasks };
}

async function planDetailRetry() {
  const bt = await readJsonIf(path.join(base, "plan", "detail-bt.json"));
  const done = (await readdir(path.join(base, "checkpoints", "detail-bt"))).filter((f) => f.endsWith(".json")).length;
  if (done !== bt.tasks.length) throw new Error(`detail-bt not complete: ${done}/${bt.tasks.length}`);
  const items = [], why = {};
  for await (const [taskId, r] of rawLines("detail-bt")) {
    const ex = r.exchanges.find((e) => e.kind === "permitdetail");
    if (ex && !detailOk(ex)) {
      let sc = null; try { sc = JSON.parse(ex.bodyText).StatusCode ?? null; } catch {}
      const k = `${ex.response.status}/${sc}`; why[k] = (why[k] ?? 0) + 1;
      items.push({ case_id: r.case_id, permit_number: r.permit_number, apn_as_printed: r.apn_as_printed ?? null, retryOf: { phase: "detail-bt", taskId, httpStatus: ex.response.status, statusCode: sc } });
    }
  }
  const chunk = 25, tasks = [];
  for (let i = 0; i < items.length; i += chunk) tasks.push({ id: `r${String(i / chunk).padStart(5, "0")}`, items: items.slice(i, i + chunk) });
  return { jurisdiction, phase, source: "raw/detail-bt permitdetail exchanges with Success!==true", failuresByHttpAndStatusCode: why, expected: items.length, chunkSize: chunk, tasks };
}

if (cmd === "plan") {
  if (await readJsonIf(planFile)) { log(`plan exists (immutable): ${planFile}`); process.exit(0); }
  const plan = phase === "detail-lo" ? await planDetailLo() : await planDetailRetry();
  Object.assign(plan, { county: "clark", jobId, createdAt: new Date().toISOString() });
  await atomicWrite(planFile, JSON.stringify(plan));
  log(`wrote ${planFile}: tasks=${plan.tasks.length} expected=${plan.expected}`, JSON.stringify(plan.failuresByHttpAndStatusCode ?? { alreadyCapturedInDetail: plan.alreadyCapturedInDetail }));
  process.exit(0);
}
if (cmd !== "run") throw new Error("cmd must be plan or run");

const plan = await readJsonIf(planFile);
if (!plan) throw new Error(`no plan ${planFile}`);
const MAX = arg("max", 3), RAMP_MS = arg("ramp-min", 15) * 60_000, WINDOW_MS = 15 * 60_000;
let target = Math.min(arg("start", 1), MAX), active = 0, held = false, pausedUntil = 0;
const queue = [];
const attempts = new Map();
for (const t of plan.tasks) if (!(await readJsonIf(path.join(base, "checkpoints", phase, `${t.id}.json`)))) queue.push(t);
log(`${jurisdiction} ${phase}: ${queue.length}/${plan.tasks.length} tasks pending; start=${target} max=${MAX} ramp=${RAMP_MS / 60000}m`);
const recent = []; // {t, err, perm, fail}
const windowErr = () => { const cut = Date.now() - WINDOW_MS; while (recent.length && recent[0].t < cut) recent.shift(); return recent.reduce((a, r) => ({ err: a.err + r.err, perm: a.perm + r.perm, fail: a.fail + r.fail, tasks: a.tasks + 1 }), { err: 0, perm: 0, fail: 0, tasks: 0 }); };
let baseline = null, lastRamp = Date.now(), stopped = false;

async function worker(n) {
  active += 1;
  while (!stopped && queue.length) {
    if (n > target) break;
    if (Date.now() < pausedUntil) { await new Promise((r) => setTimeout(r, 30_000)); continue; }
    const task = queue.shift();
    try {
      const cp = await runTask({ dataDir, jobId, jurisdiction, phase, task, plan });
      if (!cp.resumed) recent.push({ t: Date.now(), err: (cp.throttled202 ?? 0) + (cp.http429 ?? 0) + (cp.http5xx ?? 0) + (cp.networkErrors ?? 0), perm: cp.permits ?? 0, fail: cp.detailFailures ?? 0 });
      log(`w${n} ${task.id} permits=${cp.permits} req=${cp.requests} t202=${cp.throttled202} 429=${cp.http429} 5xx=${cp.http5xx} net=${cp.networkErrors} fail=${cp.detailFailures} ${(cp.elapsedMs / 1000).toFixed(0)}s`);
    } catch (e) {
      const a = (attempts.get(task.id) ?? 0) + 1; attempts.set(task.id, a);
      recent.push({ t: Date.now(), err: 6, perm: 0, fail: 0 });
      log(`w${n} ${task.id} ERROR attempt ${a}: ${e.message}`);
      if (a < 3) queue.push(task); else log(`w${n} ${task.id} GAVE UP after 3 attempts (no checkpoint; rerun resumes it)`);
      await new Promise((r) => setTimeout(r, 60_000));
    }
  }
  active -= 1;
  log(`w${n} exits (target=${target}, queue=${queue.length})`);
}

const workers = [];
const spawnUpTo = () => { for (let n = workers.length + 1; n <= target; n += 1) workers.push(worker(n)); };
spawnUpTo();
const monitor = setInterval(async () => {
  const w = windowErr();
  const free = (await statfs(dataDir)).bavail * (await statfs(dataDir)).bsize / 1e9;
  if (free < 15) { log(`STOP: disk free ${free.toFixed(1)} GB < 15 GB`); stopped = true; }
  const failRate = w.perm ? w.fail / w.perm : 0;
  if (baseline === null && w.tasks >= 3) baseline = w.err;
  const limit = Math.max(10, 2 * (baseline ?? 0) + 5);
  if (w.err > limit || failRate > 0.2) {
    if (target > 1) { target -= 1; held = true; recent.length = 0; log(`AUTO-STOP lane: 15m errors=${w.err} (limit ${limit}) failRate=${failRate.toFixed(2)} -> lanes ${target}, holding`); }
    else if (w.err > 3 * limit) { pausedUntil = Date.now() + WINDOW_MS; recent.length = 0; log(`PAUSE 15m at 1 lane: errors=${w.err}`); }
  } else if (!held && target < MAX && Date.now() - lastRamp >= RAMP_MS) {
    target += 1; lastRamp = Date.now(); log(`ramp -> ${target} lanes (15m errors=${w.err}, limit ${limit})`); spawnUpTo();
  }
  if (Date.now() % (5 * 60_000) < 60_000) log(`status lanes=${target} active=${active} queue=${queue.length} 15m: tasks=${w.tasks} permits=${w.perm} errors=${w.err} fails=${w.fail} disk=${free.toFixed(1)}GB`);
}, 60_000);
// workers may be added later by the monitor; wait for all of them
while (true) { const n = workers.length; await Promise.all(workers); if (workers.length === n) break; }
clearInterval(monitor);
const left = [];
for (const t of plan.tasks) if (!(await readJsonIf(path.join(base, "checkpoints", phase, `${t.id}.json`)))) left.push(t.id);
log(`${jurisdiction} ${phase} finished: ${plan.tasks.length - left.length}/${plan.tasks.length} tasks checkpointed${left.length ? `; missing ${left.slice(0, 10).join(",")}` : ""}`);
process.exit(left.length ? 1 : 0);
