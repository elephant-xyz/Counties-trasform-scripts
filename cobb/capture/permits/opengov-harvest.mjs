#!/usr/bin/env node
/**
 * Cobb cities on OpenGov (Austell austellga, Smyrna smyrnaga): permit harvest
 * through the user-visible Cobb permit browser (CDP 127.0.0.1:9333, US egress
 * via cobb-us-socks.service). Separate from permit-browser-harvest.mjs (Accela /
 * Marietta), which it never touches: it only uses tabs on the two OpenGov
 * portal hosts (reusing one if open, else opening one) and never closes a tab.
 *
 *   node capture/permits/opengov-harvest.mjs [--job permits-browser-YYYYMMDD] [--portals austell,smyrna]
 *                                [--snapshot-only 1] [--new-pass 1]
 *
 * --new-pass 1: when a portal's previous pass is complete, start an
 * incremental pass (newest first, stops at the highest recordID already seen).
 *
 * Phases per portal: list -> forms (Austell; Smyrna's need a login) -> docs
 * (/docs?recordID=, issued permit documents, every record, one paced call each)
 * -> complete. A portal that finished before the docs phase existed resumes into it.
 *
 * Unit: cobb-opengov-harvest.service. Checkpoints: runtime/data/permit-browser/<portal>/
 * Output: runtime/data/artifacts/permits/cobb/<job>/bulk/<portal>/ (every 20 min and on exit)
 * Log: runtime/data/logs/opengov-harvest.log
 */
import path from "node:path";
import { chromium } from "playwright-core";

import { makeLogger } from "./permit-challenge.mjs";
import { PortalStore, sleep, guardContextDialogs, ignoreDialogRaces } from "./permit-browser/common.mjs";
import { RUNTIME_DIR } from "./permit-browser/snapshot.mjs";
import { OPENGOV_PORTALS, resumeDocsPhase, runOpenGov, startIncrementalPass, writeOpenGovSnapshot } from "./permit-browser/opengov.mjs";

const log = makeLogger(path.join(RUNTIME_DIR, "data/logs/opengov-harvest.log"));

function args() {
  const out = {};
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i += 2) out[argv[i].replace(/^--/, "")] = argv[i + 1];
  return out;
}

let stopping = false;
const shouldStop = () => stopping;

async function snapshot(job, key) {
  try {
    const store = new PortalStore(key);
    const { dir, summary } = await writeOpenGovSnapshot({ jobId: job, key, store });
    log("snapshot_written", { portal: key, dir: path.relative(RUNTIME_DIR, dir), sourceRecords: summary.sourceRecordCount, linked: summary.linkedPermitCount, links: summary.opengov.linkMethodCounts });
  } catch (error) {
    log("snapshot_failed", { portal: key, message: error.message.split("\n")[0] });
  }
}

async function runPortal(browser, job, key, newPass) {
  const store = new PortalStore(key);
  if (store.state.paused) {
    log("portal_skipped_paused", { portal: key, reason: store.state.pausedReason ?? null });
    return;
  }
  if (resumeDocsPhase(store.state)) {
    // List (and forms) done, issued-documents pass not yet: run it (lowest priority phase).
    store.save();
    log("docs_phase_resumed", { portal: key });
  }
  if (store.state.phase === "complete") {
    if (!newPass) {
      log("portal_already_complete", { portal: key, hint: "pass --new-pass 1 for an incremental pass" });
      return;
    }
    startIncrementalPass(store.state);
    store.save();
    log("incremental_pass", { portal: key, pass: store.state.pass });
  }
  const ctx = browser.contexts()[0];
  let errors = 0;
  try {
    for (;;) {
      if (stopping) return;
      try {
        const result = await runOpenGov({ key, ctx, store, log, shouldStop });
        log("portal_result", { portal: key, result });
        return;
      } catch (error) {
        errors += 1;
        log("portal_error", { portal: key, errors, message: error.message.split("\n")[0].slice(0, 300) });
        if (errors >= 5) {
          store.state.paused = true;
          store.state.pausedReason = `5 unexpected errors: ${error.message.split("\n")[0].slice(0, 200)}`;
          store.save();
          log("portal_paused", { portal: key, reason: store.state.pausedReason });
          return;
        }
        const until = Date.now() + 5 * 60_000;
        while (Date.now() < until && !stopping) await sleep(5000);
      }
    }
  } finally {
    store.save();
    await snapshot(job, key);
  }
}

async function main() {
  const a = args();
  const job = a.job ?? "permits-browser-20261127";
  const keys = (a.portals ?? "austell,smyrna").split(",").map((k) => k.trim()).filter(Boolean);
  for (const k of keys) if (!OPENGOV_PORTALS[k]) throw new Error(`unknown portal ${k}`);
  if (a["snapshot-only"]) {
    for (const k of keys) await snapshot(job, k);
    process.exit(0);
  }
  for (const signal of ["SIGTERM", "SIGINT"]) {
    process.on(signal, () => {
      if (stopping) return;
      stopping = true;
      log("harvest_stopping", { signal });
    });
  }
  ignoreDialogRaces(log);
  const browser = await chromium.connectOverCDP(process.env.COBB_CDP_URL ?? "http://127.0.0.1:9333");
  // Never auto-close dialogs on tabs that are not ours; each portal tab gets its own handler (OpenGovClient.ensurePage).
  guardContextDialogs(browser.contexts()[0]);
  browser.on("disconnected", () => {
    log("cdp_disconnected", {});
    process.exit(75);
  });
  log("harvest_start", { job, portals: keys });
  const timer = setInterval(() => keys.forEach((k) => snapshot(job, k)), 20 * 60_000);
  await Promise.all(keys.map((k) => runPortal(browser, job, k, Boolean(a["new-pass"]))));
  clearInterval(timer);
  log("harvest_exit", { job, stopping });
  // Detach without closing anything (connectOverCDP close() only drops the connection).
  process.exit(0);
}

main().catch((error) => {
  log("harvest_failed", { message: error.message.split("\n")[0] });
  process.exit(1);
});
