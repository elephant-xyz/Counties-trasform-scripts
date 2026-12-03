// Write a resolved links snapshot each time another year of CLARKCO address collection completes.
// Units run newest first; year Y is complete when every addresses task holding a unit dated in
// year >= Y has a checkpoint. Snapshots: address-links/<resolver>/<runId>-years-<Y>-<newest>/.
// Loops every 10 min until the plan is done. State: address-links/snapshot-state.json.
import { readFile, readdir, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import path from "node:path";
const B = path.join(process.env.DATA_DIR, "artifacts/permits/clark/full-20261128-permits/clark-unincorporated");
// With addresses-v2 (whole-day units planned over the days `addresses` had not finished), the
// unfinished `addresses` tasks are superseded: only finished `addresses` tasks plus every
// `addresses-v2` task count. Task ids differ by prefix (a… / d…), so one done-set serves both.
const plan = JSON.parse(await readFile(path.join(B, "plan", "addresses.json"), "utf8"));
const v2 = JSON.parse(await readFile(path.join(B, "plan", "addresses-v2.json"), "utf8").catch(() => "null"));
const STATE = path.join(B, "address-links", "snapshot-state.json");
const yr = (d) => Number(d.slice(-4));
const doneIn = async (phase) => new Set((await readdir(path.join(B, "checkpoints", phase)).catch(() => [])).filter((f) => f.endsWith(".json")).map((f) => f.replace(/\.json$/, "")));
const v1Done = v2 ? await doneIn("addresses") : null;
const tasksOf = (p) => p.tasks.map((t) => ({ id: t.id, years: new Set(t.units.map((u) => yr(u.start))) }));
const taskYears = v2 ? [...tasksOf(plan).filter((t) => v1Done.has(t.id)), ...tasksOf(v2)] : tasksOf(plan);
const newest = Math.max(...taskYears.flatMap((t) => [...t.years]));
const oldest = Math.min(...taskYears.flatMap((t) => [...t.years]));
let state = { lastCompleteYear: null };
try { state = JSON.parse(await readFile(STATE, "utf8")); } catch {}
for (;;) {
  const done = new Set([...await doneIn("addresses"), ...(v2 ? await doneIn("addresses-v2") : [])]);
  let complete = null;
  for (let y = newest; y >= oldest; y -= 1) {
    if (taskYears.every((t) => ![...t.years].some((x) => x >= y) || done.has(t.id))) complete = y; else break;
  }
  if (complete != null && complete !== state.lastCompleteYear) {
    const label = `years-${complete}-${newest}`;
    const out = execFileSync(process.execPath, ["--env-file=.env", "scripts/clark-clarkco-resolve.mjs", label], { cwd: path.join(process.env.HOME, "oracle-runtime") }).toString().trim();
    state = { lastCompleteYear: complete, at: new Date().toISOString(), summary: JSON.parse(out) };
    await writeFile(STATE, JSON.stringify(state, null, 1));
    console.log(JSON.stringify({ event: "snapshot", label, linked: state.summary.linked, unlinked: state.summary.unlinked }));
  }
  if (taskYears.every((t) => done.has(t.id))) break;
  await new Promise((r) => setTimeout(r, 600_000));
}
