/**
 * Generic main loop shared by the Wake and Cobb harvesters. A site adapter
 * supplies the site-specific parts (see wake/site.mjs, cobb/site.mjs):
 *
 *   name, host (RegExp), entryUrl, dir
 *   gateState(page)            -> "ready" | "captcha" | "plain" | "down" | "offsite"  (local DOM check, no network)
 *   acceptPlain(ctx)           -> click a plain (no CAPTCHA) disclaimer Accept
 *   step(ctx)                  -> one unit of work; returns { idleMs } when nothing to do
 *   summary(ctx)               -> site part of summary.json
 *   entryEveryMs               -> min gap between entry-page loads while down (Cobb: 1 h)
 *
 * The runner owns: the tab, pacing/backoff/pause, human waits, the control
 * inbox, session-lifetime measurement, summary.json every 20 min and on exit.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  Checkpoint,
  PACE,
  Pacer,
  attachSiteTab,
  classifyStatus,
  countsAgainstBudget,
  freeGB,
  humanWait,
  makeLogger,
  notify,
  nowIso,
  runControlInbox,
  sleep,
  writeJsonAtomic,
} from "./core.mjs";

export class SessionExpired extends Error {}
/** The site answered in a shape the code does not know: park, keep the raw response, do not retry blindly. */
export class NeedsDev extends Error {}
export class SiteFailure extends Error {
  constructor(kind, detail) {
    super(`${kind}: ${detail ?? ""}`);
    this.kind = kind;
    this.detail = detail;
  }
}

export async function run(site) {
  const dir = site.dir;
  const log = makeLogger(path.join(dir, "harvest.log"));
  const cp = new Checkpoint(path.join(dir, "state.json"), { sessions: [], blocks: [] });
  const st = cp.state;
  const pausePath = path.join(dir, "PAUSED");
  let stopping = false;
  let ctx;

  const pacer = new Pacer({ log, state: st.pacer ?? {} });

  const writeSummary = async (reason) => {
    try {
      const s = {
        site: site.name,
        writtenAt: nowIso(),
        reason,
        status: st.status ?? null,
        paused: existsSync(pausePath) ? readFileSync(pausePath, "utf8").trim() : null,
        requests: pacer.requests,
        pace: { gapMs: pacer.gapMs, floorMs: pacer.floorMs, jitterMs: pacer.jitterMs },
        freeGB: +freeGB(dir).toFixed(1),
        sessions: st.sessions.slice(-20),
        currentSession: st.sessionStart ? { start: st.sessionStart, minutesSoFar: +((Date.now() - Date.parse(st.sessionStart)) / 60_000).toFixed(1) } : null,
        blocks: st.blocks.slice(-50),
        ...(ctx ? await site.summary(ctx) : {}),
      };
      writeJsonAtomic(path.join(dir, "summary.json"), s);
    } catch (e) {
      log("summary_error", { error: String(e.message ?? e) });
    }
  };

  const save = () => {
    st.pacer = pacer.snapshot();
    cp.save();
  };

  const shutdown = async (sig) => {
    if (stopping) return;
    stopping = true;
    log("stopping", { sig });
    save();
    await writeSummary(`exit:${sig}`);
    process.exit(0);
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));

  const { browser, page } = await attachSiteTab({ host: site.host, tabFile: path.join(dir, "tab.json"), log });
  // Helium restarted or CDP dropped: checkpoint and exit non-zero so systemd restarts us (Restart=on-failure)
  // and attachSiteTab finds this site's tab again by host / saved targetId instead of hanging on a dead page.
  browser.on("disconnected", () => {
    if (stopping) return;
    log("cdp_disconnected", {});
    try {
      save();
    } catch {}
    process.exit(1);
  });
  page.setDefaultTimeout(90_000);
  // An app dialog (alert/confirm, e.g. the session-timeout prompt) must not block the page or
  // crash the process: log it and press OK. (Playwright's own auto-dismiss raced and threw once.)
  page.on("dialog", (d) => {
    log("dialog", { type: d.type(), message: d.message().slice(0, 200) });
    d.accept().catch(() => {});
  });
  process.on("uncaughtException", (e) => {
    if (/handleJavaScriptDialog|Target closed|Session closed/i.test(String(e?.message ?? e))) {
      log("cdp_error_ignored", { error: String(e.message ?? e).slice(0, 200) });
      return;
    }
    log("fatal", { error: String(e?.stack ?? e).slice(0, 500) });
    process.exit(1);
  });
  page.on("request", (req) => {
    try {
      if (site.host.test(req.url()) && countsAgainstBudget(req.resourceType(), req.url())) pacer.observe();
    } catch {}
  });
  page.on("response", (res) => {
    const req = res.request();
    if (!site.host.test(req.url()) || !countsAgainstBudget(req.resourceType(), req.url())) return;
    if (res.status() >= 300 || !/pingSession|keepalive|KeepAlive/i.test(req.url())) log("net", { m: req.method(), t: req.resourceType(), s: res.status(), u: req.url().slice(0, 200) });
    // while a site is in discovery, keep the app's own responses (bodies) for building the parsers
    if (site.captureBodies?.(st) && ["xhr", "fetch", "document"].includes(req.resourceType())) {
      res
        .text()
        .then((body) => {
          mkdirSync(path.join(dir, "discovery"), { recursive: true });
          appendFileSync(
            path.join(dir, "discovery", "net.jsonl"),
            `${JSON.stringify({ at: nowIso(), m: req.method(), t: req.resourceType(), s: res.status(), u: req.url(), post: (req.postData() ?? "").slice(0, 5000), ct: res.headers()["content-type"] ?? null, body: body.slice(0, 300_000) })}\n`,
          );
        })
        .catch(() => {});
    }
  });

  ctx = { page, log, pacer, st, save, dir, site, notify };
  ctx.assertOk = (status, error, what) => {
    const kind = classifyStatus(status, error);
    if (kind !== "ok") throw new SiteFailure(kind, `${what} status=${status} ${error ?? ""}`.trim());
  };

  log("start", { site: site.name, pid: process.pid, requests: pacer.requests, freeGB: +freeGB(dir).toFixed(1) });
  setInterval(() => writeSummary("periodic"), 20 * 60_000).unref();
  await writeSummary("start");

  const setStatus = (s) => {
    if (st.status !== s) log("status", { from: st.status ?? null, to: s });
    st.status = s;
  };

  const endSession = (reason) => {
    if (!st.sessionStart) return;
    const minutes = +((Date.now() - Date.parse(st.sessionStart)) / 60_000).toFixed(1);
    const lastOk = st.lastSessionOkAt ?? null;
    st.sessions.push({ start: st.sessionStart, end: nowIso(), minutes, lastOkAt: lastOk, reason });
    log("session_end", { minutes, reason, lastOkAt: lastOk });
    st.sessionStart = null;
    save();
  };

  /**
   * Sit out the 15-min backoff (persisted, so a restart does not cut it short).
   * After a timeout (our own slow query, not a refusal) one light keepalive at
   * ~7 min keeps a CAPTCHA-gated session from lapsing; after 403/429/5xx: none.
   */
  async function backoffSleep() {
    let kept = false;
    while (!stopping && st.backoff && Date.now() < Date.parse(st.backoff.until)) {
      const left = Date.parse(st.backoff.until) - Date.now();
      await sleep(Math.min(30_000, left));
      if (!kept && st.backoff?.kind === "timeout" && site.keepalive && Date.parse(st.backoff.until) - Date.now() < 8 * 60_000) {
        kept = true;
        try {
          await site.keepalive(ctx);
        } catch (e) {
          log("keepalive_error", { error: String(e.message ?? e).slice(0, 200) });
        }
      }
    }
    st.backoff = null;
    save();
  }

  if (st.backoff && Date.now() < Date.parse(st.backoff.until)) {
    log("backoff_resume", { until: st.backoff.until, kind: st.backoff.kind });
    await backoffSleep();
  }

  while (!stopping) {
    try {
      if (existsSync(pausePath)) {
        setStatus("paused");
        await sleep(60_000);
        continue;
      }
      let g = await site.gateState(page).catch(() => "unknown");
      if (st.forceEntry) g = "offsite";
      if (g === "unknown") {
        await sleep(5000);
        continue;
      }
      if (g === "captcha") {
        endSession("gate_reappeared");
        setStatus("waiting_for_human");
        save();
        await writeSummary("waiting_for_human");
        const r = await humanWait({
          page,
          log,
          message: site.humanMessage,
          isGated: async () => (await site.gateState(page)) === "captcha",
          shouldStop: () => stopping,
          lastNotifyAt: st.lastNotifyAt ? Date.parse(st.lastNotifyAt) : 0,
          onNotify: (t) => {
            st.lastNotifyAt = new Date(t).toISOString();
            save();
          },
        });
        if (r) {
          st.humanWaits = [...(st.humanWaits ?? []), { doneAt: nowIso(), waitedMin: +(r.waitedMs / 60_000).toFixed(1) }].slice(-50);
          save();
        }
        continue;
      }
      if (g === "plain") {
        await pacer.wait();
        await site.acceptPlain(ctx);
        log("accepted_plain_disclaimer", { url: page.url() });
        st.plainAccepts = (st.plainAccepts ?? 0) + 1;
        save();
        await sleep(5000);
        continue;
      }
      if (g === "down" || g === "offsite") {
        endSession(g);
        const every = site.entryEveryMs ?? 0;
        const since = Date.now() - (st.lastEntryAt ? Date.parse(st.lastEntryAt) : 0);
        // while the site is down, at most one entry load per `every` - also when our tab was lost/closed
        if ((g === "down" || st.status === "site_down") && since < every) {
          setStatus("site_down");
          await sleep(Math.min(every - since, 5 * 60_000));
          continue;
        }
        await pacer.wait();
        st.forceEntry = false;
        st.lastEntryAt = nowIso();
        save();
        log("entry_load", { url: site.entryUrl, from: page.url().slice(0, 120) });
        const res = await page.goto(site.entryUrl, { waitUntil: "domcontentloaded", timeout: 90_000 }).catch((e) => ({ error: e }));
        const status = res?.error ? null : res?.status?.() ?? null;
        log("entry_result", { status, url: page.url().slice(0, 160), error: res?.error ? String(res.error.message).split("\n")[0] : null });
        await sleep(6000);
        const after = await site.gateState(page).catch(() => "offsite");
        if (after === "down") {
          st.downChecks = [...(st.downChecks ?? []), { at: nowIso(), status }].slice(-200);
          setStatus("site_down");
          save();
        }
        continue;
      }
      // ready
      if (!st.sessionStart) {
        st.sessionStart = nowIso();
        log("session_start", {});
      }
      setStatus("harvesting");
      const ran = await runControlInbox({ dir, page, pacer, log, host: site.host });
      const r = ran ? {} : await site.step(ctx);
      pacer.outcome("ok");
      st.lastSessionOkAt = nowIso();
      save();
      if (r?.idleMs) await sleep(r.idleMs);
    } catch (e) {
      if (e instanceof NeedsDev) {
        const msg = String(e.message).slice(0, 300);
        if (st.needsDev?.message !== msg) {
          log("needs_dev", { message: msg });
          await notify(`${site.name} harvester: needs a code update - ${msg}`);
        }
        st.needsDev = { message: msg, at: nowIso() };
        setStatus("needs_dev");
        save();
        await writeSummary("needs_dev");
        // keep the session observed / serve the control inbox, but no harvesting
        // park: serve the control inbox and keep the session observed; leave when the code is updated
        // (unit restart) or after 30 min to retry once
        for (let i = 0; i < 60 && !stopping; i++) {
          await sleep(30_000);
          await runControlInbox({ dir, page, pacer, log, host: site.host }).catch(() => 0);
          try {
            await site.keepalive?.(ctx);
          } catch (ke) {
            if (ke instanceof SessionExpired) {
              endSession(`expired:${ke.message}`);
              st.forceEntry = true;
              save();
              break;
            }
            log("keepalive_error", { error: String(ke.message ?? ke).slice(0, 200) });
          }
        }
        continue;
      }
      if (e instanceof SessionExpired) {
        endSession(`expired:${e.message}`);
        st.forceEntry = true;
        save();
        continue;
      }
      // a bug in our code is not a site block: log it, wait a minute, do not count it toward the pause
      if (!(e instanceof SiteFailure) && !/timeout|net::|ERR_|Navigation|Target closed|fetch/i.test(String(e?.name) + String(e?.message))) {
        log("code_error", { error: String(e?.stack ?? e).slice(0, 600) });
        await writeSummary("code_error");
        await sleep(60_000);
        continue;
      }
      const kind = e instanceof SiteFailure ? e.kind : classifyStatus(null, e.message ?? String(e));
      const detail = String(e.message ?? e).split("\n")[0].slice(0, 300);
      const verdict = pacer.outcome(kind, detail);
      st.blocks.push({ at: nowIso(), kind, detail, verdict });
      save();
      if (verdict === "pause") {
        writeFileSync(pausePath, `${nowIso()} auto-pause after ${PACE.pauseAfter} consecutive failures: ${kind} ${detail}\nrm this file to resume\n`);
        log("auto_pause", { kind, detail });
        await notify(`${site.name}: harvester auto-paused (${kind})`);
        await writeSummary("auto_pause");
        continue;
      }
      st.backoff = { until: new Date(Date.now() + PACE.backoffMs).toISOString(), kind };
      save();
      log("backoff", { kind, detail, minutes: PACE.backoffMs / 60_000 });
      await writeSummary("backoff");
      await backoffSleep();
    }
  }
}
