// Detail pilot: 40 permits from the pilot list windows, 4 chunks of 10 run concurrently (4 workers).
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { runTask, jobDir } from "../src/counties/clark/permit-bulk.mjs";
const dataDir = process.env.DATA_DIR; const pilot = "pilot-20261128-permits"; const j = process.argv[2];
const dir = path.join(jobDir(dataDir, pilot, j), "index", "windows");
const rows = [];
for (const f of (await readdir(dir)).sort()) for (const l of (await readFile(path.join(dir, f), "utf8")).split("\n")) if (l) rows.push(JSON.parse(l));
const pick = rows.filter((_, i) => i % Math.floor(rows.length / 40) === 0).slice(0, 40);
const tasks = [0, 1, 2, 3].map((k) => ({ id: `pilot-${k}`, items: pick.slice(k * 10, k * 10 + 10) }));
const t0 = Date.now();
const cps = await Promise.all(tasks.map((task) => runTask({ dataDir, jobId: pilot, jurisdiction: j, phase: "detail", task })));
const sec = (Date.now() - t0) / 1000;
const sum = (k) => cps.reduce((a, c) => a + (c[k] ?? 0), 0);
console.log(JSON.stringify({ j, permits: sum("permits"), wallSec: sec, permitsPerSec: +(sum("permits") / sec).toFixed(2), requests: sum("requests"), http429: sum("http429"), retries: sum("retries"), withLicense: sum("withLicense"), withContractorRole: sum("withContractorRole"), detailFailures: sum("detailFailures") }));
