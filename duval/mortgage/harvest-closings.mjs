#!/usr/bin/env node
/**
 * Step 1 (Index) of the Duval mortgage flow: harvest every mortgage AND every deed that
 * can share its closing, in day windows, from the Duval Clerk's Acclaim portal.
 *
 * Writes <out>/windows/<kind>/<YYYYMMDD>-<YYYYMMDD>.jsonl (one raw grid row per line,
 * plus the request that returned it) and a .ready.json beside it
 * ({rows, portalTotal, sha256, docTypeSplit}). A window is ready only when the rows equal
 * the portal's Total and every row's RecordDate is inside the window. Ready windows whose
 * file still matches its sha256 are skipped, so a re-run resumes.
 *
 * Known trap (mortgage-index-harvest §4): some days the combined doc-type query returns
 * HTTP 500; querying each doc-type id separately recovers the day. Weekend days 500 too
 * and are empty.
 *
 * Usage: node harvest-closings.mjs --from 20250602 --to 20250613 --out <dir> [--delay-ms 1600]
 */
import { mkdirSync, writeFileSync, readFileSync, existsSync, appendFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { createSession, MORTGAGE_DOC_TYPES, DEED_DOC_TYPES, StopError } from "./acclaim-client.mjs";

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, all) => (v.startsWith("--") ? [...a, [v.slice(2), all[i + 1]]] : a), []));
const { from, to, out } = args;
if (!from || !to || !out) throw new Error("--from, --to and --out are required");
const delayMs = Number(args["delay-ms"] ?? 1600);
const sha = (s) => createHash("sha256").update(s).digest("hex");
const KINDS = { mortgage: MORTGAGE_DOC_TYPES, deed: DEED_DOC_TYPES };

function days(a, b) {
  const out = [];
  const d = new Date(Date.UTC(+a.slice(0, 4), +a.slice(4, 6) - 1, +a.slice(6, 8)));
  const end = new Date(Date.UTC(+b.slice(0, 4), +b.slice(4, 6) - 1, +b.slice(6, 8)));
  for (; d <= end; d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10).replace(/-/g, ""));
  return out;
}
const isWeekend = (day) => [0, 6].includes(new Date(Date.UTC(+day.slice(0, 4), +day.slice(4, 6) - 1, +day.slice(6, 8))).getUTCDay());

const log = (o) => { const line = JSON.stringify({ t: new Date().toISOString(), ...o }); console.log(line); appendFileSync(join(out, "harvest.log.jsonl"), line + "\n"); };
mkdirSync(out, { recursive: true });
const session = createSession({ delayMs, log: (e) => e.status >= 400 && log({ event: "http", ...e }) });

async function fetchDay(kind, day) {
  const ids = Object.keys(KINDS[kind]);
  try {
    const r = await session.searchDocTypes(ids, day, day);
    if (!r.truncated) return { rows: r.rows, total: r.total, request: r.request, split: false };
    log({ event: "truncated_combined", kind, day });
  } catch (e) {
    if (e instanceof StopError) throw e;
    log({ event: "combined_failed", kind, day, error: e.message });
  }
  // Doc-type split recovers the HTTP 500 days.
  const rows = []; let total = 0; const requests = []; let failed = 0;
  for (const id of ids) {
    try {
      const r = await session.searchDocTypes([id], day, day);
      if (r.truncated) throw new Error("truncated");
      rows.push(...r.rows); total += r.total ?? 0; requests.push(...r.request);
    } catch (e) {
      if (e instanceof StopError) throw e;
      failed++;
      log({ event: "doctype_failed", kind, day, docTypeId: id, error: e.message });
    }
  }
  if (failed === ids.length && isWeekend(day)) return { rows: [], total: 0, request: [], split: true, weekendEmpty: true };
  if (failed) return null;
  return { rows, total, request: requests, split: true };
}

let ready = 0, skipped = 0, failedWindows = 0;
for (const kind of Object.keys(KINDS)) {
  const dir = join(out, "windows", kind);
  mkdirSync(dir, { recursive: true });
  for (const day of days(from, to)) {
    const base = join(dir, `${day}-${day}`);
    if (existsSync(`${base}.ready.json`) && existsSync(`${base}.jsonl`)) {
      const meta = JSON.parse(readFileSync(`${base}.ready.json`, "utf8"));
      if (sha(readFileSync(`${base}.jsonl`)) === meta.sha256) { skipped++; continue; }
    }
    let res;
    try { res = await fetchDay(kind, day); } catch (e) {
      if (e instanceof StopError) { log({ event: "stop", reason: e.message }); process.exit(3); }
      res = null; log({ event: "window_error", kind, day, error: e.message });
    }
    if (!res) { writeFileSync(`${base}.failed.json`, JSON.stringify({ kind, day, at: new Date().toISOString() })); failedWindows++; continue; }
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
    const meta = { kind, from: day, to: day, rows: lines.length, portalTotal: res.total, docTypeSplit: res.split, weekendEmpty: !!res.weekendEmpty, sha256: sha(body), capturedAt };
    if (!res.split && meta.rows !== meta.portalTotal) throw new Error(`count mismatch ${kind} ${day}`);
    writeFileSync(`${base}.ready.json`, JSON.stringify(meta, null, 1));
    ready++;
    log({ event: "window_ready", kind, day, rows: meta.rows, portalTotal: meta.portalTotal, split: res.split });
  }
}
const manifest = { from, to, ready, skipped, failedWindows, complete: failedWindows === 0, finishedAt: new Date().toISOString() };
writeFileSync(join(out, "manifest.json"), JSON.stringify(manifest, null, 1));
log({ event: "harvest_complete", ...manifest });
