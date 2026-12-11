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
 * Selection: --sample N --seed S (pilot), --instruments a,b, or --year YYYY (every mortgage
 * recorded that year; the full run). Only the windows that overlap the selection are loaded.
 * --workers N runs N clerk sessions, each paced by --delay-ms, over one shared queue.
 *
 * A detail page is used only when it names the requested instrument and its Book / Page
 * equals the grid row's (older records can share an instrument number); otherwise the
 * mortgage is written to enrich-failures.jsonl with the reason and nothing is staged.
 *
 * Output (staged; S3 merge is a separate, authorized step):
 *   <run>/stage/documents/FL/duval/<year>/<instrument>/index.json
 *   <run>/raw/detail/<year>/<instrument>.html.gz   (raw detail capture, for the prepare archive;
 *     the pilot wrote raw/detail/<instrument>.html.gz, which is still read)
 *   <run>/enrich/<selection>.summary.json
 * Skips a mortgage whose staged index.json already carries this PARSER_VERSION.
 *
 * Usage: node enrich-index.mjs --run <dir> --sample 100 --seed 20261203
 *        node enrich-index.mjs --run <dir> --instruments 2026126093,2026126105
 *        node enrich-index.mjs --run <dir> --year 2026 --workers 4
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, appendFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { gzipSync, gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { createSession, BASE_URL, StopError } from "./acclaim-client.mjs";
import { parseDetail, parseLegal, printedPins } from "./clerk-parse.mjs";

export const PARSER_VERSION = "duval-clerk-v3"; // v3: clerk.legals reads L31/B2/U806 (v2 missed lot and block)
const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, all) => (v.startsWith("--") ? [...a, [v.slice(2), all[i + 1]]] : a), []));
const run = args.run;
if (!run) throw new Error("--run is required");
const runId = run.split("/").filter(Boolean).pop();
const sha = (b) => createHash("sha256").update(b).digest("hex");
const year = args.year;
if (year && !/^\d{4}$/.test(year)) throw new Error("--year must be YYYY");
const workers = Math.max(1, Number(args.workers ?? 1));

/** Windows are named <from>-<to>; load only those overlapping the selected year. */
function loadKind(kind) {
  const dir = join(run, "windows", kind);
  return readdirSync(dir).filter((f) => f.endsWith(".jsonl")).sort()
    .filter((f) => { if (!year) return true; const [a, b] = f.replace(".jsonl", "").split("-"); return a <= `${year}1231` && b >= `${year}0101`; })
    .flatMap((f) => readFileSync(join(dir, f), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)));
}
const isoDate = (grid) => String(grid.RecordDate ?? "").slice(0, 10).replace(/\//g, "-") || null;
const mortgages = loadKind("mortgage").filter((m) => !year || isoDate(m.raw)?.startsWith(year));
const deeds = loadKind("deed");
const byTx = new Map();
for (const rec of [...mortgages, ...deeds]) {
  const tx = rec.raw.TransactionId;
  if (!tx) continue; // no closing key (before 1999): no same-transaction documents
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
let selected, selection;
if (args.instruments) { const want = new Set(args.instruments.split(",")); selected = mortgages.filter((m) => want.has(m.raw.InstrumentNumber)); selection = "instruments"; }
else if (year) { selected = [...mortgages].sort((x, y) => x.raw.TransactionItemId - y.raw.TransactionItemId); selection = `year-${year}`; }
else {
  selected = sample(mortgages, Number(args.sample ?? 100), Number(args.seed ?? 20261203)); selection = "sample";
  writeFileSync(join(run, "sample.json"), JSON.stringify({ seed: Number(args.seed ?? 20261203), size: selected.length, population: mortgages.length, instruments: selected.map((m) => m.raw.InstrumentNumber) }, null, 1));
}

// Every HTTP error and reauth goes to stdout with a timestamp (throughput ladder: errors per step).
const httpLog = (worker) => (e) => { if (e.event === "reauth" || e.status >= 400) console.log(JSON.stringify({ t: new Date().toISOString(), event: e.event ?? "http", worker, ...e })); };
const sessions = Array.from({ length: workers }, (_, i) => createSession({ delayMs: Number(args["delay-ms"] ?? 1600), log: httpLog(i) }));
const detailCache = new Map(); // instrument -> Promise<detail>
const bookPageOf = (v) => String(v ?? "").replace(/\s+/g, "");
function detail(session, rec) {
  const instrument = rec.raw.InstrumentNumber;
  const key = `${instrument}|${bookPageOf(rec.raw.BookPage)}`;
  if (!detailCache.has(key)) detailCache.set(key, (async () => {
    const recYear = isoDate(rec.raw)?.slice(0, 4) ?? "unknown";
    const flat = join(run, "raw", "detail", `${instrument}.html.gz`);
    const gz = join(run, "raw", "detail", recYear, `${instrument}.html.gz`);
    let html;
    if (existsSync(gz)) html = gunzipSync(readFileSync(gz)).toString("utf8");
    else if (existsSync(flat)) html = gunzipSync(readFileSync(flat)).toString("utf8");
    else { html = await session.detailHtml(instrument); pagesFetched++; }
    const facts = parseDetail(html);
    if (facts.instrumentNumber !== instrument) throw Object.assign(new Error(`detail returned ${facts.instrumentNumber} for ${instrument}`), { reason: "detail_other_instrument" });
    if (bookPageOf(facts.bookPage) !== bookPageOf(rec.raw.BookPage)) throw Object.assign(new Error(`detail book/page ${facts.bookPage} != grid ${rec.raw.BookPage}`), { reason: "detail_record_mismatch" });
    if (!existsSync(gz) && !existsSync(flat)) { mkdirSync(join(run, "raw", "detail", recYear), { recursive: true }); writeFileSync(`${gz}.tmp`, gzipSync(html)); renameSync(`${gz}.tmp`, gz); }
    return { facts, sha256: sha(html), bytes: Buffer.byteLength(html), url: `${BASE_URL}/details/JumpToInstrumentNumber/2/${instrument}` };
  })());
  return detailCache.get(key);
}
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

let done = 0, skipped = 0, failed = 0, stopped = null, pagesFetched = 0;
const started = Date.now();
async function enrichOne(session, m) {
  const inst = m.raw.InstrumentNumber;
  const recYear = isoDate(m.raw).slice(0, 4);
  const dir = join(run, "stage", "documents", "FL", "duval", recYear, inst);
  const file = join(dir, "index.json");
  // A file cut short by a stopped process does not parse: fetch that mortgage again.
  const staged = (() => { try { return JSON.parse(readFileSync(file, "utf8")); } catch { return null; } })();
  if (staged?.clerk?.parserVersion === PARSER_VERSION) { skipped++; return; }
  try {
    const d = await detail(session, m);
    const related = (m.raw.TransactionId ? byTx.get(m.raw.TransactionId) ?? [] : []).filter((r) => r.raw.TransactionItemId !== m.raw.TransactionItemId);
    const documents = [];
    for (const r of related) documents.push(docEntry(r, await detail(session, r), inst));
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
    writeFileSync(`${file}.tmp`, JSON.stringify(index, null, 1));
    renameSync(`${file}.tmp`, file); // atomic: a stopped run never leaves half a file
    done++;
    if (done % 200 === 0) console.log(JSON.stringify({ t: new Date().toISOString(), event: "progress", selection, done, skipped, failed, of: selected.length, secondsPerMortgage: Math.round(((Date.now() - started) / 1000 / done) * 100) / 100 }));
  } catch (e) {
    if (e instanceof StopError) { stopped = e.message; return; }
    failed++;
    appendFileSync(join(run, "enrich-failures.jsonl"), JSON.stringify({ t: new Date().toISOString(), selection, instrument: inst, transactionItemId: m.raw.TransactionItemId, recordDate: isoDate(m.raw), reason: e.reason ?? "error", error: e.message }) + "\n");
  } finally {
    // Captures stay on disk; drop parsed pages from memory (a year is ~100k pages).
    for (const r of [m, ...(m.raw.TransactionId ? byTx.get(m.raw.TransactionId) ?? [] : [])]) detailCache.delete(`${r.raw.InstrumentNumber}|${bookPageOf(r.raw.BookPage)}`);
  }
}
let next = 0;
await Promise.all(sessions.map(async (session) => {
  while (!stopped && next < selected.length) await enrichOne(session, selected[next++]);
}));
const summary = { selection, selected: selected.length, done, skipped, failed, workers, detailPages: pagesFetched, reauths: sessions.reduce((n, s) => n + s.reauths, 0), seconds: Math.round((Date.now() - started) / 1000), stopped, finishedAt: new Date().toISOString() };
mkdirSync(join(run, "enrich"), { recursive: true });
writeFileSync(join(run, "enrich", `${selection}.summary.json`), JSON.stringify(summary, null, 1));
console.log(JSON.stringify({ event: stopped ? "stop" : "enrich_complete", ...summary }));
if (stopped) process.exit(3);
