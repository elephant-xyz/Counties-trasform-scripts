#!/usr/bin/env node
/**
 * Step 1 (Index) of the Duval mortgage flow: harvest every mortgage AND every deed that
 * can share its closing, from the Duval Clerk's Acclaim portal, keeping each raw grid row
 * (TransactionId, TransactionItemId, BookPage, ... ; the runtime's normalized index drops
 * the closing key).
 *
 * Windows: --window day (default; the pilot) or month. Years run newest first; inside a year
 * both kinds are harvested before the year is marked ready. A window the portal truncates
 * ("exceeded the maximum limit", rows < Total, or rows outside the window) or answers with an
 * error is split in half (a `.split.json` marker lets a resume go straight to the halves),
 * down to one day; one day that still fails is queried per doc type
 * (mortgage-index-harvest §4: the combined query 500s on some days). A day that still fails is a
 * gap listed in its year marker, never assumed empty (Duval records on weekends).
 *
 * Writes <out>/windows/<kind>/<from>-<to>.jsonl (one raw grid row per line, plus the request
 * that returned it) and a .ready.json beside it ({rows, portalTotal, sha256, docTypeSplit}).
 * A window is ready only when the rows equal the portal's Total and every row's RecordDate is
 * inside it. Ready windows whose file still matches its sha256 are skipped, so a re-run
 * resumes. <out>/years/<year>.ready.json marks a year whose windows (both kinds) are all
 * ready; run-full.sh starts enriching a year only after it.
 *
 * Usage: node harvest-closings.mjs --from 19870101 --to 20261203 --out <dir> [--window month] [--delay-ms 1600]
 */
import { mkdirSync, writeFileSync, readFileSync, existsSync, appendFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { createSession, MORTGAGE_DOC_TYPES, DEED_DOC_TYPES, StopError } from "./acclaim-client.mjs";

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, all) => (v.startsWith("--") ? [...a, [v.slice(2), all[i + 1]]] : a), []));
const { from, to, out } = args;
if (!from || !to || !out) throw new Error("--from, --to and --out are required");
const unit = args.window ?? "day";
if (!["day", "month"].includes(unit)) throw new Error("--window must be day or month");
const delayMs = Number(args["delay-ms"] ?? 1600);
const sha = (s) => createHash("sha256").update(s).digest("hex");
const KINDS = { mortgage: MORTGAGE_DOC_TYPES, deed: DEED_DOC_TYPES };

const toDate = (d) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8)));
const fmt = (date) => date.toISOString().slice(0, 10).replace(/-/g, "");
const addDays = (d, n) => { const x = toDate(d); x.setUTCDate(x.getUTCDate() + n); return fmt(x); };
const dayCount = (a, b) => Math.round((toDate(b) - toDate(a)) / 86400000) + 1;
const isWeekend = (day) => [0, 6].includes(toDate(day).getUTCDay());
const maxDay = (a, b) => (a > b ? a : b);
const minDay = (a, b) => (a < b ? a : b);

/** Calendar windows of one year inside [from, to]. */
function yearWindows(year) {
  const lo = maxDay(from, `${year}0101`), hi = minDay(to, `${year}1231`);
  const list = [];
  for (let d = lo; d <= hi;) {
    const end = unit === "day" ? d : minDay(hi, fmt(new Date(Date.UTC(+d.slice(0, 4), +d.slice(4, 6), 0))));
    list.push([d, end]);
    d = addDays(end, 1);
  }
  return list;
}
const halves = (a, b) => { const n = dayCount(a, b); if (n < 2) return null; const mid = addDays(a, Math.floor(n / 2) - 1); return [[a, mid], [addDays(mid, 1), b]]; };

const log = (o) => { const line = JSON.stringify({ t: new Date().toISOString(), ...o }); console.log(line); appendFileSync(join(out, "harvest.log.jsonl"), line + "\n"); };
mkdirSync(join(out, "years"), { recursive: true });
const session = createSession({ delayMs, log: (e) => e.status >= 400 && log({ event: "http", ...e }) });

/** One window: {rows,...}, {needsSplit} when it must be halved, or null when one day failed. */
async function fetchWindow(kind, a, b) {
  const ids = Object.keys(KINDS[kind]);
  try {
    const r = await session.searchDocTypes(ids, a, b);
    if (!r.truncated) return { rows: r.rows, total: r.total, request: r.request, split: false };
    if (a !== b) return { needsSplit: "truncated" };
    log({ event: "truncated_combined", kind, day: a });
  } catch (e) {
    if (e instanceof StopError) throw e;
    if (a !== b) return { needsSplit: `error: ${e.message}` };
    log({ event: "combined_failed", kind, day: a, error: e.message });
  }
  // One day: the doc-type split recovers the HTTP 500 days.
  const rows = []; let total = 0; const requests = []; let failed = 0;
  for (const id of ids) {
    try {
      const r = await session.searchDocTypes([id], a, a);
      if (r.truncated) throw new Error("truncated");
      rows.push(...r.rows); total += r.total ?? 0; requests.push(...r.request);
    } catch (e) {
      if (e instanceof StopError) throw e;
      failed++;
      log({ event: "doctype_failed", kind, day: a, docTypeId: id, error: e.message });
    }
  }
  // A failing day is never assumed empty, weekend or not: Duval records on weekends
  // (2025: 1,816 mortgages on weekend days; 54 deeds on Saturday 2025-04-26, whose MTG grid 500s).
  if (failed) return null;
  return { rows, total, request: requests, split: true };
}

let ready = 0, skipped = 0, failedWindows = 0, splits = 0;
const years = [];
for (let y = +to.slice(0, 4); y >= +from.slice(0, 4); y--) years.push(String(y));
for (const year of years) {
  let yearFailed = 0; const yearRows = { mortgage: 0, deed: 0 }; const yearGaps = [];
  for (const kind of Object.keys(KINDS)) {
    const dir = join(out, "windows", kind);
    mkdirSync(dir, { recursive: true });
    const pending = yearWindows(year);
    while (pending.length) {
      const [a, b] = pending.shift();
      const base = join(dir, `${a}-${b}`);
      if (existsSync(`${base}.ready.json`) && existsSync(`${base}.jsonl`)) {
        const meta = JSON.parse(readFileSync(`${base}.ready.json`, "utf8"));
        // Windows an earlier version marked empty because the day failed are fetched again.
        if (!meta.weekendEmpty && sha(readFileSync(`${base}.jsonl`)) === meta.sha256) { skipped++; yearRows[kind] += meta.rows; continue; }
      }
      if (existsSync(`${base}.split.json`)) { pending.unshift(...halves(a, b)); continue; }
      let res;
      try { res = await fetchWindow(kind, a, b); } catch (e) {
        if (e instanceof StopError) { log({ event: "stop", reason: e.message }); process.exit(3); }
        res = null; log({ event: "window_error", kind, from: a, to: b, error: e.message });
      }
      if (res?.needsSplit) {
        writeFileSync(`${base}.split.json`, JSON.stringify({ kind, from: a, to: b, reason: res.needsSplit, at: new Date().toISOString() }));
        splits++; log({ event: "window_split", kind, from: a, to: b, reason: res.needsSplit });
        pending.unshift(...halves(a, b));
        continue;
      }
      if (!res) {
        writeFileSync(`${base}.failed.json`, JSON.stringify({ kind, from: a, to: b, weekend: a === b && isWeekend(a), at: new Date().toISOString() }));
        failedWindows++; yearFailed++; yearGaps.push({ kind, from: a, to: b }); continue;
      }
      const capturedAt = new Date().toISOString();
      const seen = new Set();
      const lines = [];
      for (const row of res.rows) {
        if (seen.has(row.TransactionItemId)) continue; // dedup across doc-type split
        seen.add(row.TransactionItemId);
        lines.push(JSON.stringify({ kind, capturedAt, request: res.request.slice(0, 2), raw: row }));
      }
      const body = lines.length ? lines.join("\n") + "\n" : "";
      writeFileSync(`${base}.jsonl`, body);
      // The grid can list one document twice (same TransactionItemId, only the row ordinal GUID
      // differs; seen 2026-07): Total counts listed rows, so compare it with those and keep one.
      const meta = { kind, from: a, to: b, rows: lines.length, rowsListed: res.rows.length, duplicateRows: res.rows.length - lines.length, portalTotal: res.total, docTypeSplit: res.split, weekendEmpty: !!res.weekendEmpty, sha256: sha(body), capturedAt };
      if (!res.split && meta.rowsListed !== meta.portalTotal) throw new Error(`count mismatch ${kind} ${a}-${b}`);
      writeFileSync(`${base}.ready.json`, JSON.stringify(meta, null, 1));
      ready++; yearRows[kind] += meta.rows;
      log({ event: "window_ready", kind, from: a, to: b, rows: meta.rows, portalTotal: meta.portalTotal, split: res.split });
    }
  }
  // A year is released to enrichment even with failed windows; they are listed as gaps and
  // retried on every re-run (a recovered window rewrites this marker with complete: true).
  writeFileSync(join(out, "years", `${year}.ready.json`), JSON.stringify({ year, mortgages: yearRows.mortgage, deeds: yearRows.deed, complete: !yearFailed, gaps: yearGaps, at: new Date().toISOString() }, null, 1));
  log({ event: yearFailed ? "year_incomplete" : "year_ready", year, ...yearRows, gaps: yearGaps.length });
}
const manifest = { from, to, window: unit, ready, skipped, splits, failedWindows, complete: failedWindows === 0, finishedAt: new Date().toISOString() };
writeFileSync(join(out, "manifest.json"), JSON.stringify(manifest, null, 1));
log({ event: "harvest_complete", ...manifest });
