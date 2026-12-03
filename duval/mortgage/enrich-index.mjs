#!/usr/bin/env node
/**
 * Step 2 (Store / enrich) of the Duval mortgage flow, metadata half.
 *
 * For each selected mortgage: fetch the clerk detail page (all grantors/grantees,
 * execution date, every legal line) for the mortgage and for every document that shares
 * its clerk TransactionId (deeds; other mortgages in the same transaction are listed too),
 * then write the `clerk` and `transaction` sections of its index.json
 * (transaction-harvest.md §6). No parcel from matching is written here.
 *
 * Output (staged; S3 merge is a separate, authorized step):
 *   <run>/stage/documents/FL/duval/<year>/<instrument>/index.json
 *   <run>/raw/detail/<instrument>.html.gz   (raw detail capture, for the prepare archive)
 * Skips a mortgage whose staged index.json already carries this PARSER_VERSION.
 *
 * Usage: node enrich-index.mjs --run <dir> --sample 100 --seed 20261203
 *        node enrich-index.mjs --run <dir> --instruments 2026126093,2026126105
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, appendFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { createSession, BASE_URL, StopError } from "./acclaim-client.mjs";
import { parseDetail, parseLegal, printedPins } from "./clerk-parse.mjs";

export const PARSER_VERSION = "duval-clerk-v3"; // v3: clerk.legals reads L31/B2/U806 (v2 missed lot and block)
const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, all) => (v.startsWith("--") ? [...a, [v.slice(2), all[i + 1]]] : a), []));
const run = args.run;
if (!run) throw new Error("--run is required");
const runId = run.split("/").filter(Boolean).pop();
const sha = (b) => createHash("sha256").update(b).digest("hex");

function loadKind(kind) {
  const dir = join(run, "windows", kind);
  return readdirSync(dir).filter((f) => f.endsWith(".jsonl")).sort()
    .flatMap((f) => readFileSync(join(dir, f), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)));
}
const mortgages = loadKind("mortgage");
const deeds = loadKind("deed");
const byTx = new Map();
for (const rec of [...mortgages, ...deeds]) {
  const tx = rec.raw.TransactionId;
  if (!byTx.has(tx)) byTx.set(tx, []);
  byTx.get(tx).push(rec);
}

// Deterministic sample: mulberry32 shuffle with a recorded seed.
function sample(list, n, seed) {
  let s = seed >>> 0;
  const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const a = [...list].sort((x, y) => x.raw.TransactionItemId - y.raw.TransactionItemId);
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a.slice(0, n);
}
let selected;
if (args.instruments) { const want = new Set(args.instruments.split(",")); selected = mortgages.filter((m) => want.has(m.raw.InstrumentNumber)); }
else selected = sample(mortgages, Number(args.sample ?? 100), Number(args.seed ?? 20261203));
writeFileSync(join(run, "sample.json"), JSON.stringify({ seed: Number(args.seed ?? 20261203), size: selected.length, population: mortgages.length, instruments: selected.map((m) => m.raw.InstrumentNumber) }, null, 1));

const session = createSession({ delayMs: Number(args["delay-ms"] ?? 1600) });
const detailCache = new Map();
mkdirSync(join(run, "raw", "detail"), { recursive: true });
async function detail(instrument) {
  if (detailCache.has(instrument)) return detailCache.get(instrument);
  const gz = join(run, "raw", "detail", `${instrument}.html.gz`);
  let html;
  if (existsSync(gz)) html = (await import("node:zlib")).gunzipSync(readFileSync(gz)).toString("utf8");
  else { html = await session.detailHtml(instrument); writeFileSync(gz, gzipSync(html)); }
  const facts = parseDetail(html);
  if (facts.instrumentNumber !== instrument) throw new Error(`detail returned ${facts.instrumentNumber} for ${instrument}`);
  const out = { facts, sha256: sha(html), bytes: Buffer.byteLength(html), url: `${BASE_URL}/details/JumpToInstrumentNumber/2/${instrument}` };
  detailCache.set(instrument, out);
  return out;
}
const isoDate = (grid) => String(grid.RecordDate ?? "").slice(0, 10).replace(/\//g, "-") || null;
const docEntry = (rec, d, mortgageInstrument) => ({
  instrument: rec.raw.InstrumentNumber,
  bookPage: rec.raw.BookPage,
  docType: rec.raw.DocTypeDescription,
  docTypeCode: d.facts.docTypeCode,
  kind: rec.kind,
  recordDateTime: isoDate(rec.raw),
  executionDate: d.facts.executionDate,
  grantors: d.facts.grantors,
  grantees: d.facts.grantees,
  consideration: d.facts.consideration,
  legal: d.facts.legalDescriptions.join(" | "),
  printedParcelNumbers: [...new Set([...d.facts.pins, ...printedPins(d.facts.legalDescriptions)])],
  relatedDocLinks: d.facts.relatedDocLinks,
  offset: Number(rec.raw.NumericInstrumentNumber) - Number(mortgageInstrument),
  transactionItemId: rec.raw.TransactionItemId,
  detailSha256: d.sha256,
});

let done = 0, skipped = 0;
for (const m of selected) {
  const inst = m.raw.InstrumentNumber;
  const year = isoDate(m.raw).slice(0, 4);
  const dir = join(run, "stage", "documents", "FL", "duval", year, inst);
  const file = join(dir, "index.json");
  if (existsSync(file) && JSON.parse(readFileSync(file, "utf8")).clerk?.parserVersion === PARSER_VERSION) { skipped++; continue; }
  try {
    const d = await detail(inst);
    const related = (byTx.get(m.raw.TransactionId) ?? []).filter((r) => r.raw.TransactionItemId !== m.raw.TransactionItemId);
    const documents = [];
    for (const r of related) documents.push(docEntry(r, await detail(r.raw.InstrumentNumber), inst));
    documents.sort((a, b) => a.offset - b.offset);
    const index = {
      clerk: {
        source: `${BASE_URL} Acclaim: /search/SearchTypeDocType + /Search/GridResults (grid), /details/JumpToInstrumentNumber/2/<instrument> (detail)`,
        parserVersion: PARSER_VERSION,
        harvestRun: runId,
        recordDateTime: isoDate(m.raw), // Duval publishes the record date only, no time
        instrument: inst,
        bookPage: m.raw.BookPage,
        docType: m.raw.DocTypeDescription,
        docTypeCode: d.facts.docTypeCode,
        executionDate: d.facts.executionDate,
        grantors: d.facts.grantors,
        grantees: d.facts.grantees,
        legalDescriptions: d.facts.legalDescriptions,
        legals: d.facts.legalDescriptions.map(parseLegal),
        propertyAddresses: [],
        parcelNumber: [...new Set([...d.facts.pins, ...printedPins(d.facts.legalDescriptions)])][0] ?? null,
        parcelNumbers: [...new Set([...d.facts.pins, ...printedPins(d.facts.legalDescriptions)])],
        relatedDocLinks: d.facts.relatedDocLinks,
        consideration: d.facts.consideration,
        pageCount: d.facts.pageCount,
        request: m.request,
        detail: { url: d.url, sha256: d.sha256, bytes: d.bytes },
        raw: { grid: m.raw, detail: d.facts.rows },
        capturedAt: m.capturedAt,
      },
      transaction: {
        method: documents.length ? "transactionId" : "none",
        transactionId: m.raw.TransactionId,
        documents,
      },
    };
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, JSON.stringify(index, null, 1));
    done++;
    if (done % 10 === 0) console.log(JSON.stringify({ event: "progress", done, skipped, of: selected.length }));
  } catch (e) {
    if (e instanceof StopError) { console.log(JSON.stringify({ event: "stop", reason: e.message })); process.exit(3); }
    appendFileSync(join(run, "enrich-failures.jsonl"), JSON.stringify({ instrument: inst, error: e.message }) + "\n");
  }
}
console.log(JSON.stringify({ event: "enrich_complete", done, skipped, selected: selected.length, detailPages: detailCache.size }));
