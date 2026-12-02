#!/usr/bin/env node
/**
 * City of Kennesaw iWorQ module 601 (Planning & Zoning applications) harvest
 * through the user-visible Cobb permit browser (CDP 127.0.0.1:9333, US egress
 * via cobb-us-socks.service). Separate from permit-browser-harvest.mjs (Accela /
 * Marietta) and opengov-harvest.mjs (Austell / Smyrna): it only uses the tab
 * on kennesaw.portal.iworq.net (reuses it, opens one if none) and never closes tabs.
 *
 *   node capture/permits/kennesaw-harvest.mjs [--job permits-browser-20261127] [--snapshot-only 1]
 *
 * Unit: cobb-kennesaw-harvest.service. Checkpoints: runtime/data/permit-browser/kennesaw/
 * Output: runtime/data/artifacts/permits/cobb/<job>/bulk/kennesaw/ (every 20 min and on exit)
 * Log: runtime/data/logs/kennesaw-harvest.log
 * Kennesaw building permits (module 600 is contractor-code gated) come from the
 * captured qPublic pages instead: capture/permits/permit-browser/kennesaw-qpublic.mjs.
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

import { makeLogger, PortalGuard, PortalPausedError } from "./permit-challenge.mjs";
import { PortalStore, sleep, guardContextDialogs, handleOwnDialogs, ignoreDialogRaces } from "./permit-browser/common.mjs";
import { RUNTIME_DIR, writeBulkSnapshot } from "./permit-browser/snapshot.mjs";
import { JitterPacer, KENNESAW_HOST, KENNESAW_ROUTE, BASE, runKennesaw } from "./permit-browser/kennesaw.mjs";

const log = makeLogger(path.join(RUNTIME_DIR, "data/logs/kennesaw-harvest.log"));
const ERROR_BACKOFF_MS = 15 * 60_000;

function args() {
  const out = {};
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i += 2) out[argv[i].replace(/^--/, "")] = argv[i + 1];
  return out;
}

let stopping = false;
const shouldStop = () => stopping;

async function snapshot(job) {
  const store = new PortalStore("kennesaw");
  try {
    const { dir, summary } = await writeBulkSnapshot({
      jobId: job,
      routeInfo: {
        ...KENNESAW_ROUTE,
        historyBoundary: store.state.historyBoundary ?? store.state.oldestNonEmpty ?? null,
        harvestState: {
          complete: store.state.phase === "complete",
          paused: store.state.paused ?? false,
          phase: store.state.phase ?? null,
          listYears: store.state.years ?? null,
          pendingDetails: Object.keys(store.state.rows ?? {}).length,
          detailsDone: store.state.detailsDone ?? 0,
        },
      },
      recordsPath: store.recordsPath,
    });
    writeFileSync(
      path.join(dir, "README.md"),
      `# Kennesaw iWorQ 601 (Planning & Zoning applications) — ${job}

Harvested through the Cobb permit browser (Helium over CDP, US egress via cobb-us-socks)
by \`capture/permits/kennesaw-harvest.mjs\` (unit \`cobb-kennesaw-harvest\`). Checkpoints: \`runtime/data/permit-browser/kennesaw/\`.

Source: ${BASE} — the city's Planning & Zoning register (ZVO zoning verification for occupancy,
ZCL, RZ re-zoning, variances, COA, plats, land-use renewals). Not building permits: those are in module 600,
which needs a contractor access code. Building permits for Kennesaw parcels: \`../kennesaw-qpublic/\`.

Route: ${KENNESAW_ROUTE.route}. One search per year (the page's own Search button; the browser runs the invisible
reCAPTCHA; visible challenges are left to the user), the result pager's own links, then each detail page fetched in the tab.
Pace 20-30 s per request with jitter; errors back off 15 min.

Mapping: Permit Date -> opened_date, Date Application Received -> application_received_date, Approval Date ->
permit_issue_date, Completion Date -> completion_date, Application Type -> improvement_type, Action Taken ->
improvement_action, Status -> improvement_status, Description of Request (+ Project Name, Notes) -> description.
Applicant, case #, acres, reviewer, assignee, plan reviews and letters are kept in sourcePayload.sourceItem.
Linking: printed Parcel ID Number (11-digit PARID) exact, else unique situs.

Files: linked-permits.jsonl, unlinked.jsonl, summary.json, manifest.json (raw source records:
\`runtime/data/permit-browser/kennesaw/records.jsonl\`; first result page per year in \`raw/list/\`).

Status at write time: phase ${store.state.phase ?? "list"}; source records ${summary.sourceRecordCount}; linked ${summary.linkedPermitCount}; unlinked ${summary.unlinkedCount}; pending details ${Object.keys(store.state.rows ?? {}).length}.
`,
    );
    log("snapshot_written", { dir: path.relative(RUNTIME_DIR, dir), sourceRecords: summary.sourceRecordCount, linked: summary.linkedPermitCount, unlinked: summary.unlinkedCount, rules: summary.linkedByRule });
  } catch (error) {
    log("snapshot_failed", { message: error.message.split("\n")[0] });
  }
}

async function getTab(ctx) {
  const pages = ctx.pages().filter((p) => KENNESAW_HOST.test(p.url()));
  // Prefer the 601 tab; never close any tab.
  return pages.find((p) => /\/KENNESAW\/permits?\/601/.test(p.url())) ?? pages[0] ?? null;
}

async function main() {
  const a = args();
  const job = a.job ?? "permits-browser-20261127";
  if (a["snapshot-only"]) {
    await snapshot(job);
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
  browser.on("disconnected", () => {
    log("cdp_disconnected", {});
    process.exit(75);
  });
  const ctx = browser.contexts()[0];
  // Never auto-close dialogs on tabs that are not ours; the Kennesaw tab gets its own handler.
  guardContextDialogs(ctx);
  const store = new PortalStore("kennesaw");
  if (store.state.paused) {
    log("portal_skipped_paused", { reason: store.state.pausedReason ?? null });
    process.exit(0);
  }
  if (store.state.phase === "complete") {
    log("portal_already_complete", {});
    await snapshot(job);
    process.exit(0);
  }
  const guard = new PortalGuard("kennesaw", { stateFile: store.guardPath, log });
  const pacer = new JitterPacer({ state: store.state.pacer });
  let page = await getTab(ctx);
  log("harvest_start", { job, reusedTab: Boolean(page), state: { phase: store.state.phase ?? null, year: store.state.year ?? null, page: store.state.page ?? null } });
  if (!page) page = await ctx.newPage();
  handleOwnDialogs(page, { portal: "kennesaw", log });
  const timer = setInterval(() => snapshot(job), 20 * 60_000);
  let errors = 0;
  try {
    for (;;) {
      if (stopping) break;
      if (page.isClosed()) {
        page = (await getTab(ctx)) ?? (await ctx.newPage());
        handleOwnDialogs(page, { portal: "kennesaw", log });
        log("portal_tab", { reopened: true });
      }
      try {
        const complete = await runKennesaw({ page, store, pacer, guard, log, shouldStop });
        if (complete || stopping) break;
        errors = 0;
      } catch (error) {
        if (error instanceof PortalPausedError) {
          store.state.paused = true;
          store.state.pausedReason = error.message;
          store.save();
          log("portal_paused_report", { reason: error.message });
          break;
        }
        errors += 1;
        pacer.anomaly();
        log("portal_error", { errors, backoffMs: ERROR_BACKOFF_MS, message: error.message.split("\n")[0].slice(0, 300) });
        if (errors >= 6) {
          store.state.paused = true;
          store.state.pausedReason = `6 consecutive errors: ${error.message.split("\n")[0].slice(0, 200)}`;
          store.save();
          log("portal_paused_report", { reason: store.state.pausedReason });
          break;
        }
        const until = Date.now() + ERROR_BACKOFF_MS;
        while (Date.now() < until && !stopping) await sleep(5000);
      }
    }
  } finally {
    clearInterval(timer);
    store.state.pacer = pacer.snapshot();
    store.save();
    await snapshot(job);
  }
  log("harvest_exit", { job, stopping, phase: store.state.phase });
  process.exit(0);
}

main().catch((error) => {
  log("harvest_failed", { message: error.message.split("\n")[0] });
  process.exit(1);
});
