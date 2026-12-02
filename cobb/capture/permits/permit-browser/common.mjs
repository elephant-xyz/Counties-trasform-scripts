/** Shared pieces for the Cobb permit-browser harvesters. */
import { appendFileSync, mkdirSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import path from "node:path";

import { STATE_ROOT } from "./snapshot.mjs";

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function text(value) {
  const normalized = String(value ?? "").replace(/\s+/g, " ").trim();
  return normalized || null;
}

/** "11/26/2026" -> "2026-11-26" */
export function usDate(value) {
  const m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(value ?? ""));
  return m ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : null;
}

export function money(value) {
  if (value == null) return null;
  const n = Number(String(value).replace(/[$,\s]/g, ""));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function fmtUs(date) {
  const d = new Date(`${date}T00:00:00Z`);
  return `${String(d.getUTCMonth() + 1).padStart(2, "0")}/${String(d.getUTCDate()).padStart(2, "0")}/${d.getUTCFullYear()}`;
}

export function addDays(date, days) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Dialogs on the shared browser. Every harvester (these and the recorder ones)
 * attaches over CDP to the same Helium browser, and Playwright auto-closes a
 * dialog in EVERY page of the context when this connection has no 'dialog'
 * listener, through a promise nobody catches. One process then answers another
 * tab's dialog, and whichever loses the race dies on "No dialog is showing".
 * Same fix as the recorder harvesters (recorder/wc-lib/core.mjs):
 *  - guardContextDialogs(ctx): a context listener that does nothing, so this
 *    connection never touches a dialog on a tab that is not ours;
 *  - handleOwnDialogs(page, ...): our own portal tab logs its dialog and
 *    dismisses it (what Playwright did by default; beforeunload is accepted, as
 *    Playwright's default did), ignoring a lost race;
 *  - ignoreDialogRaces(log): a lost dialog race that still surfaces as an
 *    uncaught error is logged and ignored; anything else still ends the process.
 */
const guardedContexts = new WeakSet();
export function guardContextDialogs(ctx) {
  if (!ctx || guardedContexts.has(ctx)) return ctx;
  guardedContexts.add(ctx);
  ctx.on("dialog", () => {});
  return ctx;
}

const dialogPages = new WeakSet();
export function handleOwnDialogs(page, { portal, log } = {}) {
  if (!page || dialogPages.has(page)) return page;
  dialogPages.add(page);
  page.on("dialog", (d) => {
    log?.("portal_dialog", { portal, type: d.type(), message: String(d.message() ?? "").slice(0, 300) });
    (d.type() === "beforeunload" ? d.accept() : d.dismiss()).catch(() => {});
  });
  return page;
}

export const DIALOG_RACE_RE = /handleJavaScriptDialog|No dialog is showing|dialog which is already handled/i;
let dialogRacesGuarded = false;
export function ignoreDialogRaces(log) {
  if (dialogRacesGuarded) return;
  dialogRacesGuarded = true;
  for (const ev of ["unhandledRejection", "uncaughtException"]) {
    process.on(ev, (err) => {
      const message = String(err?.message ?? err);
      if (DIALOG_RACE_RE.test(message)) {
        log("dialog_race_ignored", { event: ev, message: message.split("\n")[0].slice(0, 200) });
        return;
      }
      log("fatal", { event: ev, message: message.split("\n")[0].slice(0, 500), stack: err?.stack?.split("\n").slice(0, 4).join(" | ") ?? null });
      process.exit(1);
    });
  }
}

/**
 * One long-lived tab per portal, found by URL host on attach and reused across
 * windows, detail fetches and harvest restarts. Pages on any other host (the
 * Kennesaw watcher's tab, the user's own tabs) are never touched.
 */
export const PORTAL_HOSTS = {
  accela: /^https:\/\/aca-prod\.accela\.com\//i,
  marietta: /^https:\/\/www\.sagesgov\.com\/marietta-ga\//i,
};

/** Split open pages into the portal tab to keep (first on the host) and duplicates to close. */
export function pickPortalTab(pages, host) {
  const matches = pages.filter((p) => host.test(p.url()));
  return { keep: matches[0] ?? null, duplicates: matches.slice(1) };
}

/** Per-portal checkpoint directory: state.json, records.jsonl, raw/. */
export class PortalStore {
  constructor(portal) {
    this.portal = portal;
    this.dir = path.join(STATE_ROOT, portal);
    this.statePath = path.join(this.dir, "state.json");
    this.recordsPath = path.join(this.dir, "records.jsonl");
    this.guardPath = path.join(this.dir, "guard.json");
    mkdirSync(path.join(this.dir, "raw"), { recursive: true });
    try {
      this.state = JSON.parse(readFileSync(this.statePath, "utf8"));
    } catch {
      this.state = {};
    }
  }

  save() {
    const tmp = `${this.statePath}.tmp`;
    writeFileSync(tmp, `${JSON.stringify(this.state, null, 2)}\n`);
    renameSync(tmp, this.statePath);
  }

  appendRecords(records) {
    if (!records.length) return;
    appendFileSync(this.recordsPath, records.map((r) => `${JSON.stringify(r)}\n`).join(""));
  }

  writeRaw(name, value) {
    const file = path.join(this.dir, "raw", name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, typeof value === "string" ? value : `${JSON.stringify(value, null, 1)}\n`);
    return path.relative(this.dir, file);
  }
}

/**
 * Adaptive pacing: start at `startMs` between source operations; after
 * `cleanStep` clean operations shorten the gap by `stepMs` down to `floorMs`.
 * Any anomaly (block, challenge, error) resets to `resetMs` (if slower).
 * `floorMs` is a hard minimum: a gap restored from a checkpoint is clamped up
 * to it, and each wait adds uniform jitter of 0..`jitterMs` on top of the gap.
 * The first `logFirst` waits of a process (then every 100th) log `pace_wait`
 * with the measured gap since the previous operation started; `logAll` logs
 * every wait. `wait(kind)` tags the op (Accela: "list" / "detail") so one
 * shared pacer's interleaving is visible in the log.
 * `wait(kind, { slots })`: an op that costs `slots` pacer slots (2026-12-01:
 * an Accela detail = GET + its inspection POST = 2) makes the NEXT op wait
 * `slots` x the gap (+ jitter), so a detail is followed by >= 2 x 40 s.
 */
export class Pacer {
  constructor({ startMs, floorMs, stepMs, cleanStep, resetMs, jitterMs = 0, logFirst = 0, logAll = false, log, portal, state }) {
    Object.assign(this, { startMs, floorMs, stepMs, cleanStep, resetMs, jitterMs, logFirst, logAll, log, portal });
    this.gapMs = Math.max(floorMs, state?.gapMs ?? startMs);
    this.clean = 0;
    this.last = 0;
    this.waits = 0;
    this.ops = state?.ops ?? 0;
    this.lastKind = null;
    this.lastSlots = 1;
  }

  /** Gap before the next operation: never below `floorMs`, times the previous op's slots, plus jitter. */
  nextGapMs(slots = 1) {
    return Math.max(this.floorMs, this.gapMs) * Math.max(1, slots) + Math.random() * this.jitterMs;
  }

  async wait(kind = null, { slots = 1 } = {}) {
    const gap = this.nextGapMs(this.lastSlots);
    const due = this.last + gap;
    const now = Date.now();
    if (due > now) await sleep(due - now);
    const at = Date.now();
    this.waits += 1;
    if (this.last && (this.logAll || this.waits <= this.logFirst || this.waits % 100 === 0)) {
      this.log("pace_wait", { portal: this.portal, n: this.waits, ...(kind ? { kind } : {}), ...(this.lastKind ? { afterKind: this.lastKind } : {}), afterSlots: this.lastSlots, gapMs: this.gapMs, plannedMs: Math.round(gap), actualMs: at - this.last });
    }
    this.last = at;
    this.lastKind = kind;
    this.lastSlots = Math.max(1, slots);
    this.ops += 1;
  }

  ok() {
    this.clean += 1;
    if (this.clean >= this.cleanStep && this.gapMs > this.floorMs) {
      this.gapMs = Math.max(this.floorMs, this.gapMs - this.stepMs);
      this.clean = 0;
      this.log("pace_faster", { portal: this.portal, gapMs: this.gapMs });
    }
  }

  anomaly(reason) {
    this.clean = 0;
    if (this.gapMs < this.resetMs) {
      this.gapMs = this.resetMs;
      this.log("pace_reset", { portal: this.portal, gapMs: this.gapMs, reason });
    }
  }

  snapshot() {
    return { gapMs: this.gapMs, ops: this.ops };
  }
}

/**
 * Passive request counter (2026-12-01): listens to a page's "request" events
 * (all its frames, incl. the hidden detail iframe) and counts document and
 * XHR/fetch requests whose host matches `hostRe`. No requests of its own.
 * Clock-hour buckets are logged as `<event>` when the hour rolls over (and a
 * partial one on stop); `snapshot()` also gives the rolling last-60-min count.
 * Each bucket also tallies `endpoints` ("METHOD type /path", query dropped,
 * agency prefix kept). With `classify(req)` (2026-12-01, the Accela request
 * trim) a request the trim answers locally is tallied under `blocked` (by
 * rule) and NOT in total/get/post/document/xhr, so `total` stays "requests
 * that reached the portal".
 */
export class RequestCounter {
  constructor({ hostRe, log, portal, event = "request_rate", keepHours = 48, state = null, classify = null }) {
    Object.assign(this, { hostRe, log, portal, event, keepHours, classify });
    this.hours = { ...(state?.hours ?? {}) }; // "YYYY-MM-DDTHH" -> { document, xhr, get, post, total }
    this.recent = []; // timestamps (ms) of the last 60 min
    this.pages = new WeakSet();
    this.currentHour = null;
    this.timer = setInterval(() => this.roll(), 60_000);
    this.timer.unref?.();
  }

  static hourKey(ms) {
    return new Date(ms).toISOString().slice(0, 13);
  }

  attach(page) {
    if (!page || this.pages.has(page)) return page;
    this.pages.add(page);
    page.on("request", (req) => {
      try {
        const type = req.resourceType();
        if (type !== "document" && type !== "xhr" && type !== "fetch") return;
        const u = new URL(req.url());
        if (!this.hostRe.test(u.hostname)) return;
        const blockedBy = this.classify ? this.classify({ url: req.url(), method: req.method(), resourceType: type }) : null;
        this.count(type === "document" ? "document" : "xhr", req.method(), Date.now(), { endpoint: RequestCounter.endpointKey(req.method(), type, u), blockedBy });
      } catch {
        // never let accounting break the harvest
      }
    });
    return page;
  }

  /** "POST xhr /COBBCO/Cap/CapDetail.aspx/GetProcessingData" */
  static endpointKey(method, type, u) {
    return `${String(method).toUpperCase()} ${type} ${u.pathname}`;
  }

  count(kind, method, now, { endpoint = null, blockedBy = null } = {}) {
    this.roll(now);
    const h = (this.hours[RequestCounter.hourKey(now)] ??= { document: 0, xhr: 0, get: 0, post: 0, total: 0 });
    if (blockedBy) {
      h.blocked ??= {};
      h.blocked[blockedBy] = (h.blocked[blockedBy] ?? 0) + 1;
      return;
    }
    if (endpoint) {
      h.endpoints ??= {};
      h.endpoints[endpoint] = (h.endpoints[endpoint] ?? 0) + 1;
    }
    h[kind] += 1;
    h[String(method).toUpperCase() === "POST" ? "post" : "get"] += 1;
    h.total += 1;
    this.recent.push(now);
  }

  /** Log every finished hour once; prune old buckets and the rolling window. */
  roll(now = Date.now()) {
    const key = RequestCounter.hourKey(now);
    if (this.currentHour && this.currentHour !== key) {
      const done = this.hours[this.currentHour] ?? { document: 0, xhr: 0, get: 0, post: 0, total: 0 };
      this.log(this.event, { portal: this.portal, hour: `${this.currentHour}:00Z`, ...done, complete: true });
    }
    this.currentHour = key;
    while (this.recent.length && this.recent[0] < now - 3_600_000) this.recent.shift();
    const keys = Object.keys(this.hours).sort();
    for (const k of keys.slice(0, Math.max(0, keys.length - this.keepHours))) delete this.hours[k];
  }

  snapshot(now = Date.now()) {
    this.roll(now);
    return { hours: this.hours, last60min: this.recent.length, at: new Date(now).toISOString(), counts: "document + xhr/fetch requests to the portal host, all frames of the portal tab (blocked = answered locally by the request trim, not sent)" };
  }

  /** On stop: log the current, partial hour. */
  flush(now = Date.now()) {
    this.roll(now);
    const h = this.hours[this.currentHour];
    if (h) this.log(this.event, { portal: this.portal, hour: `${this.currentHour}:00Z`, ...h, complete: false, last60min: this.recent.length });
    clearInterval(this.timer);
  }
}
