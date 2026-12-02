#!/usr/bin/env node
/**
 * Cobb permit-browser harvest: drives the user-visible Cobb permit browser
 * (CDP 127.0.0.1:9333, US egress through cobb-us-socks.service) to harvest
 * portals that block direct HTTP. Runs as the systemd user service
 * `cobb-permit-browser-harvest`; checkpoints per portal under
 * runtime/data/permit-browser/<portal>/ and resumes from there.
 *
 *   node capture/permits/permit-browser-harvest.mjs [--job permits-browser-YYYYMMDD] [--portals accela,marietta] [--snapshot-only 1]
 *
 * Output: runtime/data/artifacts/permits/cobb/<job>/bulk/<jurisdiction>/
 * (manifest.json, linked-permits.jsonl, unlinked.jsonl, summary.json),
 * rewritten every 20 min and when a portal finishes or the service stops.
 * Log: runtime/data/logs/permit-browser-harvest.log
 */
import path from "node:path";
import { chromium } from "playwright-core";

import { makeLogger, notifyUser, PortalGuard, PortalPausedError } from "./permit-challenge.mjs";
import { PortalStore, Pacer, RequestCounter, sleep, PORTAL_HOSTS, pickPortalTab, guardContextDialogs, handleOwnDialogs, ignoreDialogRaces } from "./permit-browser/common.mjs";
import { RUNTIME_DIR, writeBulkSnapshot } from "./permit-browser/snapshot.mjs";
import { ACCELA_ROUTE, ACCELA_TRIM, accelaTrimDecision, installAccelaTrim, runAccela } from "./permit-browser/accela.mjs";
import { MARIETTA_ROUTE, runMarietta } from "./permit-browser/marietta.mjs";

const log = makeLogger(path.join(RUNTIME_DIR, "data/logs/permit-browser-harvest.log"));

function args() {
  const out = {};
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i += 2) out[argv[i].replace(/^--/, "")] = argv[i + 1];
  return out;
}

const PORTALS = {
  accela: {
    route: ACCELA_ROUTE,
    run: runAccela,
    // Floor 40 s + 0-5 s jitter (user decision 2026-11-29): at 14-16 s Cloudflare
    // blocked every ~75-80 min, and even at the 25 s floor five HTTP 429s on
    // 2026-11-28 paused the portal. After a block (Cloudflare page, 403 or 429)
    // it resets to 50 s and may only speed back up to 40 s; a faster
    // checkpointed gap is clamped up to 40 s on load.
    // List pages and detail pages share this ONE pacer (interleaved 1:1 by
    // default, COBB_ACCELA_INTERLEAVE=list:detail); every op logs pace_wait with its kind.
    // A detail op costs 2 slots (GET + inspection POST): the op after it waits >= 80 s (2026-12-01).
    pace: { startMs: 45_000, floorMs: 40_000, stepMs: 1_000, cleanStep: 25, resetMs: 50_000, jitterMs: 5_000, logFirst: 20, logAll: true },
    // Passive count of document + XHR requests to accela.com from the portal tab, logged per clock hour.
    countRequests: /(^|\.)accela\.com$/i,
    // Request trim (2026-12-01): fee / attachment / plan-room / announcement calls
    // answered locally on this tab only. COBB_ACCELA_TRIM=off disables it (see accela.mjs).
    trim: { config: ACCELA_TRIM, decide: (req) => accelaTrimDecision(req, ACCELA_TRIM), install: (page, log) => installAccelaTrim(page, { log, trim: ACCELA_TRIM }) },
  },
  marietta: {
    route: MARIETTA_ROUTE,
    run: runMarietta,
    pace: { startMs: 6_000, floorMs: 3_000, stepMs: 1_000, cleanStep: 20, resetMs: 20_000 },
  },
};

let stopping = false;

/** Persist why a portal paused (state.json is what the watchdog and the user read). */
function recordPause(store, { reason, kind, title = null, url = null }) {
  store.state.paused = true;
  store.state.pausedReason = reason;
  store.state.pausedAt = new Date().toISOString();
  store.state.pausedKind = kind;
  store.state.pausedPageTitle = title;
  store.state.pausedUrl = url;
  store.save();
}
const shouldStop = () => stopping;

async function snapshot(job, key) {
  const portal = PORTALS[key];
  const store = new PortalStore(key);
  try {
    const { dir, summary } = await writeBulkSnapshot({
      jobId: job,
      routeInfo: {
        ...portal.route,
        historyBoundary: store.state.historyBoundary ?? store.state.oldestNonEmpty ?? null,
        harvestState: {
          complete: store.state.phase === "complete" || store.state.complete === true,
          paused: store.state.paused ?? false,
          phase: store.state.phase ?? null,
          detailsDone: store.state.detailsDone ?? null,
        },
      },
      recordsPath: store.recordsPath,
    });
    log("snapshot_written", { portal: key, dir: path.relative(RUNTIME_DIR, dir), sourceRecords: summary.sourceRecordCount, linked: summary.linkedPermitCount, unlinked: summary.unlinkedCount });
  } catch (error) {
    log("snapshot_failed", { portal: key, message: error.message.split("\n")[0] });
  }
}

async function runPortal(browser, job, key) {
  const portal = PORTALS[key];
  const store = new PortalStore(key);
  if (store.state.paused) {
    log("portal_skipped_paused", { portal: key, reason: store.state.pausedReason ?? null });
    return;
  }
  const guard = new PortalGuard(key, { stateFile: store.guardPath, log });
  const pacer = new Pacer({ ...portal.pace, log, portal: key, state: store.state.pacer });
  // Reuse this portal's existing tab (it may hold a pending challenge or a
  // login); open one only if none exists. Extra tabs on the host are
  // duplicates from earlier runs and would split the session / the user's ticks.
  const ctx = browser.contexts()[0];
  const { keep, duplicates } = pickPortalTab(ctx.pages(), PORTAL_HOSTS[key]);
  for (const d of duplicates) await d.close().catch(() => {});
  let page = keep ?? (await ctx.newPage());
  // Dialogs: only this portal's own tab is handled here (see guardContextDialogs).
  handleOwnDialogs(page, { portal: key, log });
  let trimActive = false;
  const counter = portal.countRequests ? new RequestCounter({ hostRe: portal.countRequests, log, portal: key, event: "portal_request_rate", state: store.state.requestRate, classify: portal.trim ? (req) => (trimActive ? portal.trim.decide(req) : null) : null }) : null;
  // Trim only this portal's own tab (its CDP session); other tabs and the context are untouched.
  const trimTab = async (p) => {
    if (!portal.trim) return;
    try {
      trimActive = Boolean(await portal.trim.install(p, (event, data) => log(event, { portal: key, ...data })));
    } catch (error) {
      trimActive = false;
      log("portal_trim_failed", { portal: key, message: error.message.split("\n")[0].slice(0, 200) });
    }
  };
  await trimTab(page);
  counter?.attach(page);
  const counterTimer = counter ? setInterval(() => { store.state.requestRate = counter.snapshot(); }, 60_000) : null;
  log("portal_tab", { portal: key, reused: Boolean(keep), closedDuplicates: duplicates.length });
  let consecutiveErrors = 0;
  log("portal_start", { portal: key, job, state: { phase: store.state.phase ?? null, cursor: store.state.cursor ?? store.state.year ?? null } });
  try {
    for (;;) {
      if (stopping) return;
      if (page.isClosed()) {
        // Tab closed under us (by hand or by the site): reuse another tab on the host or open one.
        const again = pickPortalTab(ctx.pages(), PORTAL_HOSTS[key]).keep;
        page = again ?? (await ctx.newPage());
        handleOwnDialogs(page, { portal: key, log });
        counter?.attach(page);
        await trimTab(page);
        log("portal_tab", { portal: key, reused: Boolean(again), reopened: true });
      }
      try {
        const complete = await portal.run({ page, store, pacer, guard, log, shouldStop });
        if (complete) {
          log("portal_complete", { portal: key });
          return;
        }
        if (stopping) return;
        consecutiveErrors = 0;
      } catch (error) {
        if (error instanceof PortalPausedError) {
          recordPause(store, { reason: error.message, kind: error.block?.code ?? "blocks", title: error.block?.title ?? null, url: error.block?.url ?? null });
          log("portal_paused_report", { portal: key, reason: error.message, kind: store.state.pausedKind, title: store.state.pausedPageTitle });
          return;
        }
        if (/Timeout \d+ms exceeded|net::ERR_|ERR_TIMED_OUT|ERR_CONNECTION|ERR_SOCKS|source outage/i.test(error.message)) {
          // Origin/network outage, not a block: wait and retry without counting.
          pacer.anomaly("outage");
          log("portal_outage_wait", { portal: key, waitMs: 10 * 60_000, message: error.message.split("\n")[0].slice(0, 200) });
          await sleep(10 * 60_000);
          continue;
        }
        consecutiveErrors += 1;
        pacer.anomaly("error");
        log("portal_error", { portal: key, consecutiveErrors, message: error.message.split("\n")[0].slice(0, 300) });
        if (consecutiveErrors >= 10) {
          const title = await page.title().catch(() => null);
          recordPause(store, { reason: `10 consecutive errors: ${error.message.split("\n")[0].slice(0, 200)}`, kind: "errors", title, url: page.url() });
          log("portal_paused_report", { portal: key, reason: store.state.pausedReason, title });
          await notifyUser(`${key} permit portal paused after 10 errors in a row; page title "${String(title ?? "").slice(0, 80)}"`, { urgency: "normal" });
          return;
        }
        await sleep(Math.min(15, consecutiveErrors * 2) * 60_000);
      }
    }
  } finally {
    if (counterTimer) clearInterval(counterTimer);
    if (counter) {
      counter.flush();
      store.state.requestRate = counter.snapshot();
    }
    store.state.pacer = pacer.snapshot();
    store.save();
    // The portal tab is long-lived: leave it open so the next run reuses it.
    await snapshot(job, key);
  }
}

async function main() {
  const a = args();
  const job = a.job ?? `permits-browser-${new Date().toISOString().slice(0, 10).replaceAll("-", "")}`;
  const keys = (a.portals ?? "accela,marietta").split(",").map((k) => k.trim()).filter(Boolean);
  for (const k of keys) if (!PORTALS[k]) throw new Error(`unknown portal ${k}`);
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
  // Never auto-close dialogs on tabs that are not ours (other harvesters', the user's).
  guardContextDialogs(browser.contexts()[0]);
  browser.on("disconnected", () => {
    log("cdp_disconnected", {});
    process.exit(75);
  });
  log("harvest_start", { job, portals: keys });
  const timer = setInterval(() => keys.forEach((k) => snapshot(job, k)), 20 * 60_000);
  await Promise.all(keys.map((k) => runPortal(browser, job, k)));
  clearInterval(timer);
  log("harvest_exit", { job, stopping });
  process.exit(0);
}

main().catch((error) => {
  log("harvest_failed", { message: error.message.split("\n")[0] });
  process.exit(1);
});
