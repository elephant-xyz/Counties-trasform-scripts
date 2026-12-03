// Clark permit bulk-harvest status: checkpoints on disk + Restate workflow state.
import { summarize } from "../src/counties/clark/permit-bulk.mjs";
const dataDir = process.env.DATA_DIR; const jobId = process.argv[2] ?? "full-20261128-permits";
const ingress = process.env.RESTATE_INGRESS_URL ?? "http://localhost:18080";
const pt = (iso) => iso ? new Date(iso).toLocaleString("en-US", { timeZone: "America/Los_Angeles", hour12: false }) + " PT" : null;
const out = [];
for (const [j, phases] of [["las-vegas", ["list"]], ["henderson", ["list", "detail", "detail-bt", "detail-retry", "detail-lo"]], ["north-las-vegas", ["list", "detail", "detail-bt", "detail-lo", "detail-retry"]], ["clark-unincorporated", ["list", "windows", "addresses", "addresses-v2"]]]) {
  for (const phase of phases) {
    const s = await summarize({ dataDir, jobId, jurisdiction: j, phase });
    let wf = null;
    try { wf = await (await fetch(`${ingress}/PermitBulkHarvest/clark-${jobId}-${j}-${phase}/status`, { method: "POST" })).json(); } catch {}
    const done = phase.startsWith("detail") || j === "clark-unincorporated" ? s.permits : s.rows;
    const elapsedH = s.firstCompletedAt ? (Date.parse(s.lastCompletedAt) - Date.parse(s.firstCompletedAt)) / 3.6e6 : 0;
    const remainingTasks = s.tasksPlanned == null ? null : s.tasksPlanned - s.tasksDone;
    const etaH = s.tasksDone && remainingTasks ? +(elapsedH / s.tasksDone * remainingTasks).toFixed(2) : remainingTasks === 0 ? 0 : null;
    out.push({ jurisdiction: j, phase, workflow: wf?.phase ?? null, tasks: `${s.tasksDone}/${s.tasksPlanned ?? "?"}`, rowsOrPermits: done, expected: s.expected,
      withApnPct: done ? +(100 * s.withApn / done).toFixed(1) : null, withLicensePct: done ? +(100 * s.withLicense / done).toFixed(1) : null,
      issueRange: [s.minIssue, s.maxIssue], requests: s.requests, retries: s.retries, http429: s.http429, http5xx: s.http5xx, networkErrors: s.networkErrors,
      countMismatches: s.countMismatches, detailFailures: s.detailFailures, throttled202: s.throttled202, parcels: s.parcels || undefined, parcelsWithPermits: s.withPermits || undefined, capped: s.capped || undefined, exportErrors: s.exportErrors || undefined, permitsPerRequest: s.requests ? +(done / s.requests).toFixed(2) : null, rawMB: +(s.bytes / 1e6).toFixed(1), started: pt(s.firstCompletedAt), last: pt(s.lastCompletedAt), etaHours: etaH });
  }
}
console.log(JSON.stringify(out, null, 1));
