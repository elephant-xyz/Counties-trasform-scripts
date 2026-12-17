// Pilot: plan the full job (immutable plans), then run a few tasks into a pilot job dir.
import { ensurePlan, runTask, jobDir } from "../src/counties/clark/permit-bulk.mjs";
const dataDir = process.env.DATA_DIR; const full = "full-20261128-permits"; const pilot = "pilot-20261128-permits";
const through = "2026-12-31";
const which = process.argv.slice(2);
for (const j of which) {
  const t0 = Date.now();
  const { plan } = await ensurePlan({ dataDir, jobId: full, jurisdiction: j, phase: "list", through });
  console.log(JSON.stringify({ j, planSec: (Date.now()-t0)/1000, tasks: plan.tasks.length, expected: plan.expected ?? plan.expectedAllPermits, withApply: plan.expectedWithApplyDate, plannedSum: plan.plannedSum, layers: plan.layers, planStats: plan.planStats }));
  const sample = [plan.tasks[0], plan.tasks[Math.floor(plan.tasks.length/2)], plan.tasks.at(-1)];
  const t1 = Date.now();
  const cps = await Promise.all(sample.map((task) => runTask({ dataDir, jobId: pilot, jurisdiction: j, phase: "list", task, plan })));
  console.log(JSON.stringify({ j, sampleSec: (Date.now()-t1)/1000, cps: cps.map(c => ({ id: c.taskId, rows: c.rows, reported: c.reported, lic: c.withLicense, apn: c.withApn, req: c.requests, r429: c.http429, ms: c.elapsedMs, min: c.minIssue, max: c.maxIssue, mm: c.countMismatch })) }));
}
