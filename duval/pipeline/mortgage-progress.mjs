#!/usr/bin/env node
/**
 * Write the Console progress file for the Duval mortgage source from a closing-harvest job
 * (pipeline-reporting.md, "Mortgage sources catalog ... and document progress"):
 *   <DATA_DIR>/artifacts/mortgage-sources/duval/duval-acclaim/progress.json
 * index_records = mortgage rows in ready index windows; the note carries the years indexed and
 * the mortgages with clerk detail staged. documents_downloaded only when --documents-stored is
 * given (a count of documents/FL/duval/<year>/<instrument>/ in the team bucket). Read-only on the
 * job; overwrites only this machine's progress.json.
 *
 * Usage: node mortgage-progress.mjs --job <job dir> --data <DATA_DIR> [--status in_progress|indexed]
 *          [--documents-stored N]
 */
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync, renameSync } from "node:fs";
import { join } from "node:path";

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, all) => (v.startsWith("--") ? [...a, [v.slice(2), all[i + 1]]] : a), []));
const { job, data } = args;
if (!job || !data) throw new Error("--job and --data are required");
const read = (f) => { try { return JSON.parse(readFileSync(f, "utf8")); } catch { return null; } };

const windows = join(job, "windows", "mortgage");
let indexRecords = 0, minDay = null, maxDay = null;
for (const name of existsSync(windows) ? readdirSync(windows) : []) {
  const span = /^(\d{8})-(\d{8})\.ready\.json$/.exec(name);
  const meta = span && read(join(windows, name));
  if (!meta || !Number.isInteger(meta.rows) || meta.weekendEmpty) continue;
  indexRecords += meta.rows;
  if (meta.rows > 0) { if (!minDay || span[1] < minDay) minDay = span[1]; if (!maxDay || span[2] > maxDay) maxDay = span[2]; }
}
const years = existsSync(join(job, "years")) ? readdirSync(join(job, "years")).filter((f) => f.endsWith(".ready.json")).map((f) => read(join(job, "years", f))).filter(Boolean) : [];
const gaps = years.reduce((n, y) => n + (y.gaps?.length ?? 0), 0);
const stage = join(job, "stage", "documents", "FL", "duval");
const staged = existsSync(stage) ? readdirSync(stage).reduce((n, y) => n + readdirSync(join(stage, y)).length, 0) : 0;
const iso = (d) => (d ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}` : undefined);
const yearsList = years.map((y) => +y.year).sort((a, b) => a - b);
const span = yearsList.length ? `${yearsList[0]}-${yearsList.at(-1)}` : "none";

const body = {
  source_key: "duval-acclaim",
  state: "FL",
  status: args.status ?? "in_progress",
  index_records: indexRecords,
  ...(args["documents-stored"] ? { documents_downloaded: Number(args["documents-stored"]) } : {}),
  min_date: iso(minDay),
  max_date: iso(maxDay),
  note: `Full-history closing harvest 1988-2026: ${years.length} years indexed (${span})${gaps ? `, ${gaps} gap day(s)` : ""}, ${staged.toLocaleString("en-US")} mortgages with clerk detail. PDFs stored 2020-2026`.slice(0, 200),
  updated_at: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
};
const dir = join(data, "artifacts", "mortgage-sources", "duval", "duval-acclaim");
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, "progress.json.tmp"), JSON.stringify(body, null, 2) + "\n");
renameSync(join(dir, "progress.json.tmp"), join(dir, "progress.json"));
console.log(JSON.stringify(body));
