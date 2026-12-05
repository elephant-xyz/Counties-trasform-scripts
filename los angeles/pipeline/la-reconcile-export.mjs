#!/usr/bin/env node
/**
 * LA reconcile-export driver. Same as `elephant-county reconcile-export --county los-angeles`, but streams the
 * seed CSV line by line: the full LA seed is larger than the longest string Node can hold, so the generic
 * CLI's whole-file read fails with "Invalid string length".
 *
 *   node --max-old-space-size=12288 bin/la-reconcile-export.mjs --seed <csv> --run <run-dir> --output <working-dir>
 */
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { buildLosAngelesReconciliationArtifacts } from "../src/counties/los-angeles/query-table.mjs";

const F = {}; const a = process.argv.slice(2);
for (let i = 0; i < a.length; i += 2) F[a[i].replace(/^--/, "")] = a[i + 1];
if (!F.seed || !F.run || !F.output) throw new Error("--seed, --run and --output are required");

/** RFC4180 line parser (the LA seed has no embedded newlines; verified 2026-11-18). */
function parseCsvLine(line) {
  const out = []; let cur = ""; let q = false;
  for (let i = 0; i < line.length; i += 1) {
    const c = line[i];
    if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i += 1; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true; else if (c === ",") { out.push(cur); cur = ""; } else cur += c;
  }
  out.push(cur); return out;
}

// Stream seed rows (keeping only the columns the table uses) so 2.2M rows never sit in memory at once.
const KEEP = ["parcel_id", "situs_address", "situs_city", "situs_zip", "latitude", "longitude"];
async function* seedRows() {
  let header = null;
  for await (const line of createInterface({ input: createReadStream(F.seed), crlfDelay: Infinity })) {
    if (!line) continue;
    if (!header) { header = parseCsvLine(line); continue; }
    const v = parseCsvLine(line); const row = {};
    for (const k of KEEP) { const i = header.indexOf(k); row[k] = i >= 0 ? (v[i] ?? "") : ""; }
    yield row;
  }
}
const artifacts = await buildLosAngelesReconciliationArtifacts({ outputDir: F.run, seedRows: seedRows(), workingDir: F.output, allowEmpty: false });
console.log(JSON.stringify({ event: "reconciliation_export_complete", artifacts }, null, 2));
