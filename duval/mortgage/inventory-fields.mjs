#!/usr/bin/env node
/**
 * Field inventory of a Duval harvest run (transaction-harvest.md §2): how often each clerk
 * field is filled, in the grid (every harvested mortgage and deed row) and on the detail
 * pages of the sampled mortgages, plus the counts quoted in docs/duval-mortgage-findings.md.
 * Reads only the run directory (no network). Prints JSON; no names or legal text.
 *
 * Usage: node inventory-fields.mjs --run <dir>
 */
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { parseDetail, printedPins } from "./clerk-parse.mjs";

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, all) => (v.startsWith("--") ? [...a, [v.slice(2), all[i + 1]]] : a), []));
const run = args.run;
if (!run) throw new Error("--run is required");

const filled = (v) => v !== null && v !== undefined && v !== false && String(v).trim() !== "";
const pct = (n, d) => (d ? Math.round((1000 * n) / d) / 10 : null);
const fillTable = (rows) => {
  const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))].sort();
  return Object.fromEntries(keys.map((k) => { const n = rows.filter((r) => filled(r[k])).length; return [k, { filled: n, of: rows.length, pct: pct(n, rows.length) }]; }));
};
const load = (kind) => readdirSync(join(run, "windows", kind)).filter((f) => f.endsWith(".jsonl")).sort()
  .flatMap((f) => readFileSync(join(run, "windows", kind, f), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)));

// ---- grid ----
const mortgages = load("mortgage"), deeds = load("deed");
const gridRows = [...mortgages, ...deeds].map((r) => r.raw);
const byDocType = (rows) => rows.reduce((a, r) => ((a[r.raw.DocTypeDescription] = (a[r.raw.DocTypeDescription] ?? 0) + 1), a), {});
const grid = {
  rows: gridRows.length, mortgages: mortgages.length, deeds: deeds.length,
  mortgagesByDocType: byDocType(mortgages), deedsByDocType: byDocType(deeds),
  fill: fillTable(gridRows),
  mortgageGridLegalWithPin: mortgages.filter((m) => printedPins([m.raw.DocLegalDescription]).length).length,
};

// ---- detail pages of the sampled mortgages ----
const sample = JSON.parse(readFileSync(join(run, "sample.json"), "utf8"));
const details = sample.instruments.map((i) => parseDetail(gunzipSync(readFileSync(join(run, "raw", "detail", `${i}.html.gz`))).toString("utf8")));
const labelFill = (() => {
  const labels = [...new Set(details.flatMap((d) => Object.keys(d.rows)))].sort();
  return Object.fromEntries(labels.map((l) => { const n = details.filter((d) => (d.rows[l] ?? []).some(filled)).length; return [l, { filled: n, of: details.length, pct: pct(n, details.length) }]; }));
})();
const mers = (names) => names.some((g) => /MORTGAGE ELECTRONIC REGISTRATION|\bMERS\b/i.test(g));
const detail = {
  sampled: details.length,
  labelFill,
  pinField: details.filter((d) => d.pins.length).length,
  twoOrMoreGrantors: details.filter((d) => d.grantors.length >= 2).length,
  mersGrantee: details.filter((d) => mers(d.grantees)).length,
  relatedDocLink: details.filter((d) => d.relatedDocLinks.length).length,
  executionDate: details.filter((d) => d.executionDate).length,
};

// ---- closings of the sampled mortgages (enriched index.json, staged copy) ----
const idxFile = (i) => { const y = readdirSync(join(run, "stage", "documents", "FL", "duval")).find((yy) => existsSync(join(run, "stage", "documents", "FL", "duval", yy, i, "index.json"))); return y && join(run, "stage", "documents", "FL", "duval", y, i, "index.json"); };
const indexes = sample.instruments.map(idxFile).filter(Boolean).map((f) => JSON.parse(readFileSync(f, "utf8")));
const closingDeeds = indexes.flatMap((x) => x.transaction.documents.filter((d) => d.kind === "deed"));
const closing = {
  mortgagesWithTransactionDocs: indexes.filter((x) => x.transaction.documents.length).length,
  mortgagesWithClosingDeed: indexes.filter((x) => x.transaction.documents.some((d) => d.kind === "deed")).length,
  mortgagesWhoseClosingDeedPrintsPin: indexes.filter((x) => x.transaction.documents.some((d) => d.kind === "deed" && d.printedParcelNumbers.length)).length,
  closingDeeds: closingDeeds.length,
  closingDeedsWithPin: closingDeeds.filter((d) => d.printedParcelNumbers.length).length,
  detailPagesFetched: readdirSync(join(run, "raw", "detail")).filter((f) => f.endsWith(".html.gz")).length,
};

console.log(JSON.stringify({ run: run.split("/").filter(Boolean).pop(), grid, detail, closing }, null, 1));
