// Source-access ladder for Tyler detail calls: N extra concurrent lanes on top of the running workflow.
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import path from "node:path";
import { runTask, jobDir, isBuildingTrade } from "../src/counties/clark/permit-bulk.mjs";
const [j, nStr, perLaneStr = "15"] = process.argv.slice(2);
const n = Number(nStr), perLane = Number(perLaneStr);
const dataDir = process.env.DATA_DIR;
const rows = (await readFile(path.join(jobDir(dataDir, "full-20261128-permits", j), "index", "permits.ndjson"), "utf8")).split("\n").filter(Boolean).map(JSON.parse).filter((r) => isBuildingTrade(r.case_type));
const offset = Math.floor(rows.length * (0.2 + 0.05 * n)); // distinct slice per level, far from the forward cursor
const lanes = [...Array(n).keys()].map((k) => ({ id: `ladder-${n}-${k}`, items: rows.slice(offset + k * perLane, offset + (k + 1) * perLane) }));
const t0 = Date.now();
const cps = await Promise.all(lanes.map((task) => runTask({ dataDir, jobId: "pilot-20261128-permits", jurisdiction: j, phase: `ladder${n}-${Date.now()}`, task })));
const wall = (Date.now() - t0) / 1000;
const lat = [];
for (const c of cps) {
  const raw = gunzipSync(await readFile(path.join(jobDir(dataDir, "pilot-20261128-permits", j), c.raw))).toString().split("\n").filter(Boolean);
  for (const l of raw) for (const ex of JSON.parse(l).exchanges) lat.push(ex.response.elapsedMs);
}
lat.sort((a, b) => a - b);
const s = (k) => cps.reduce((a, c) => a + (c[k] ?? 0), 0);
console.log(JSON.stringify({ j, extraLanes: n, permits: s("permits"), wallSec: wall, permitsPerSec: +(s("permits") / wall).toFixed(2), p50: lat[Math.floor(lat.length / 2)], p95: lat[Math.floor(lat.length * 0.95)], http429: s("http429"), http5xx: s("http5xx"), net: s("networkErrors"), retries: s("retries"), detailFailures: s("detailFailures") }));
