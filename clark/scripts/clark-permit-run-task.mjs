// Run one planned task of the full job by id (idempotent; writes the same checkpoint the workflow reads).
import path from "node:path";
import { readJsonIf, runTask, jobDir } from "../src/counties/clark/permit-bulk.mjs";
const [j, phase, id, jobId = "full-20261128-permits"] = process.argv.slice(2);
const dataDir = process.env.DATA_DIR;
const plan = await readJsonIf(path.join(jobDir(dataDir, jobId, j), "plan", `${phase}.json`));
const task = plan.tasks.find((t) => t.id === id);
if (!task) throw new Error(`no task ${id}`);
const cp = await runTask({ dataDir, jobId, jurisdiction: j, phase, task, plan });
console.log(JSON.stringify(cp));
