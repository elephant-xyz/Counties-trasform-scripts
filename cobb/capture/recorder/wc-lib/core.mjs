/**
 * Shared engine for the Wake (Tyler Self-Service) and Cobb (Landmark Web)
 * recorder harvesters. Each site has its own directory, unit, checkpoint and
 * log; this module only holds the generic pieces:
 *
 *  - one Helium tab per host, found by URL host (or saved targetId) and reused
 *    across restarts, never any other tab;
 *  - a pacer that counts EVERY request the tab makes to the site host (our
 *    in-page fetches and the page's own background calls) and keeps them at
 *    >= gap (20 s start, 15 s floor) + 0..5 s jitter apart;
 *  - backoff (15 min on 403/429/5xx/timeout) and auto-pause after 3 in a row;
 *  - human wait for CAPTCHA gates: bring tab to front + notify-send, then wait
 *    (local checks only, no reload) until a person has passed the gate;
 *  - a control inbox (control/inbox/*.js|*.goto) the operator can drop paced
 *    page evaluations into while the session is live;
 *  - disk-floor check, sha256 receipts, summary writer, JSONL index store.
 *
 * Nothing here clicks, solves or touches a CAPTCHA, and nothing copies cookies
 * or tokens out of the browser: all site traffic happens inside the page.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statfsSync, unlinkSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import path from "node:path";
import { chromium } from "playwright-core";

export const CDP_URL = "http://127.0.0.1:9333";
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const nowIso = () => new Date().toISOString();
export const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

/* ------------------------------------------------------------------ logging */

export function makeLogger(file) {
  mkdirSync(path.dirname(file), { recursive: true });
  return (event, data = {}) => {
    const line = JSON.stringify({ at: nowIso(), event, ...data });
    appendFileSync(file, `${line}\n`);
    if (process.stdout.isTTY) console.log(line);
  };
}

/* --------------------------------------------------------------- checkpoint */

export class Checkpoint {
  constructor(file, defaults = {}) {
    this.file = file;
    try {
      this.state = { ...defaults, ...JSON.parse(readFileSync(file, "utf8")) };
    } catch {
      this.state = { ...defaults };
    }
  }
  save() {
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, `${JSON.stringify(this.state, null, 1)}\n`);
    renameSync(tmp, this.file);
  }
}

export function writeJsonAtomic(file, value) {
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(value, null, 1)}\n`);
  renameSync(tmp, file);
}

/* -------------------------------------------------------------------- pacer */

export const PACE = { startMs: 20_000, floorMs: 15_000, jitterMs: 5_000, backoffMs: 15 * 60_000, pauseAfter: 3 };

/** Request kinds that count against the site budget (static assets do not). */
export function countsAgainstBudget(resourceType, url) {
  if (["stylesheet", "script", "font", "manifest"].includes(resourceType)) return false;
  if (resourceType === "image" && /\/(resources|controller|Content|Scripts|images?)\//i.test(new URL(url).pathname)) return false;
  return true;
}

/**
 * Spacing: the next own request waits gap x N after the previous own request,
 * where N (1..3) is the number of host requests the tab made in between (ours
 * plus the page's own background calls). On the script-free "quiet" page N is
 * 1, so the rate is one request per gap. On an app page with its own ~10 s
 * keepalive pings N saturates at 3, so we stay well under the page's own
 * traffic instead of starving; the harvesters leave app pages quickly.
 */
export class Pacer {
  constructor({ log, state = {}, gapMs = PACE.startMs, floorMs = PACE.floorMs, jitterMs = PACE.jitterMs, rand = Math.random, now = Date.now }) {
    this.log = log;
    this.floorMs = floorMs;
    this.gapMs = Math.max(floorMs, state.gapMs ?? gapMs);
    this.jitterMs = jitterMs;
    this.rand = rand;
    this.now = now;
    this.lastOwnAt = 0;
    this.since = 0;
    this.requests = state.requests ?? 0;
    this.consecutiveFailures = 0;
  }
  gap() {
    return Math.max(this.floorMs, this.gapMs) + this.rand() * this.jitterMs;
  }
  /** Called for every counted host request seen in the tab. */
  observe() {
    this.since += 1;
    this.requests += 1;
  }
  get nextAt() {
    if (!this.lastOwnAt) return 0;
    return this.lastOwnAt + this.plannedGap * Math.min(3, Math.max(1, this.since));
  }
  async wait() {
    const d = this.nextAt - this.now();
    if (d > 0) await sleep(d);
    this.lastOwnAt = this.now();
    this.since = 0;
    this.plannedGap = this.gap();
  }
  /**
   * After `n` own requests were sent together in one paced slot (a concurrent
   * burst), count them as ONE own request: otherwise the n-1 extra ones would
   * look like background traffic and stretch the next gap to gap x min(3, n).
   */
  burst(n) {
    if (n > 1) this.since = Math.max(1, this.since - (n - 1));
  }
  /** Returns "ok" | "backoff" | "pause". */
  outcome(kind, detail) {
    if (kind === "ok") {
      this.consecutiveFailures = 0;
      return "ok";
    }
    this.consecutiveFailures += 1;
    this.log?.("pace_failure", { kind, detail, consecutive: this.consecutiveFailures });
    return this.consecutiveFailures >= PACE.pauseAfter ? "pause" : "backoff";
  }
  snapshot() {
    return { gapMs: this.gapMs, requests: this.requests };
  }
}

/** Classify an HTTP status / error for the backoff policy. */
export function classifyStatus(status, error) {
  if (error) return /timeout/i.test(String(error)) ? "timeout" : "error";
  if (status === 403 || status === 429) return `http_${status}`;
  if (status >= 500) return `http_${status}`;
  return "ok";
}

/* ---------------------------------------------------------------- the tab */

/** Split open pages into the site tab to keep and duplicates (same host) to close. */
export function pickSiteTab(pages, host) {
  const matches = pages.filter((p) => host.test(p.url()));
  return { keep: matches[0] ?? null, duplicates: matches.slice(1) };
}

async function targetIdOf(ctx, page) {
  const s = await ctx.newCDPSession(page);
  try {
    const { targetInfo } = await s.send("Target.getTargetInfo");
    return targetInfo.targetId;
  } finally {
    await s.detach().catch(() => {});
  }
}

/**
 * Attach to the shared Helium and return this site's single tab. Order:
 * a tab already on the host, else the tab whose targetId we saved (it may be
 * on about:blank or an error page), else a new tab. Never touches other tabs.
 */
export async function attachSiteTab({ host, tabFile, log }) {
  const browser = await chromium.connectOverCDP(CDP_URL);
  const ctx = browser.contexts()[0];
  const pages = ctx.pages();
  const { keep, duplicates } = pickSiteTab(pages, host);
  let page = keep;
  let saved = null;
  try {
    saved = JSON.parse(readFileSync(tabFile, "utf8")).targetId;
  } catch {}
  if (!page && saved) {
    for (const p of pages) {
      if ((await targetIdOf(ctx, p).catch(() => null)) === saved) {
        page = p;
        break;
      }
    }
  }
  // Playwright auto-dismisses dialogs in EVERY page of the context when nobody listens. Other
  // harvesters' tabs (and the user's) are not ours to touch: a context listener that does nothing
  // keeps this connection from dismissing their dialogs; our own tab gets its own page listener.
  ctx.on("dialog", () => {});
  for (const d of duplicates) {
    log?.("tab_duplicate_closed", { url: d.url() });
    await d.close().catch(() => {});
  }
  let opened = false;
  if (!page) {
    page = await ctx.newPage();
    opened = true;
  }
  const targetId = await targetIdOf(ctx, page);
  writeJsonAtomic(tabFile, { targetId, at: nowIso() });
  log?.("tab_attached", { opened, url: page.url(), targetId: targetId.slice(0, 8) });
  return { browser, ctx, page };
}

/* ------------------------------------------------------------- human wait */

export function notify(message) {
  return new Promise((resolve) => {
    execFile("notify-send", ["-u", "critical", "-a", "recorder-harvest", message], () => resolve());
  });
}

/**
 * Wait (for hours if needed) until `isGated()` turns false. Only local checks:
 * no reload, no navigation, no interaction with the gate.
 */
export async function humanWait({ page, isGated, message, log, onWaiting, renotifyMs = 60 * 60_000, pollMs = 15_000, shouldStop = () => false, lastNotifyAt = 0, onNotify }) {
  const started = Date.now();
  let lastNotify = lastNotifyAt;
  const ping = async () => {
    await page.bringToFront().catch(() => {});
    await notify(message);
    lastNotify = Date.now();
    await onNotify?.(lastNotify);
  };
  // a restart while already waiting does not re-ping the person before the hourly reminder is due
  if (Date.now() - lastNotify > renotifyMs) await ping();
  log("human_wait_start", { message, url: page.url(), notified: lastNotify >= started });
  await onWaiting?.(started);
  while (!shouldStop()) {
    await sleep(pollMs);
    let gated = true;
    try {
      gated = await isGated();
    } catch (e) {
      // page is mid-navigation (the person just clicked) - check again shortly
      log("human_wait_check_error", { error: String(e.message ?? e).split("\n")[0] });
      continue;
    }
    if (!gated) {
      const waitedMs = Date.now() - started;
      log("human_wait_done", { waitedMin: +(waitedMs / 60_000).toFixed(1), url: page.url() });
      return { waitedMs };
    }
    if (Date.now() - lastNotify > renotifyMs) {
      await ping();
      log("human_wait_renotify", { waitedMin: Math.round((Date.now() - started) / 60_000) });
    }
  }
  return null;
}

/* ---------------------------------------------------------------- disk */

export function freeGB(dir) {
  const s = statfsSync(dir);
  return (s.bavail * s.bsize) / 1e9;
}

/* ------------------------------------------------------- window sizing */

/**
 * Adaptive date windows walking back from today. `days` is the current window
 * length; `count` the result count it returned; `cap` the site's result cap.
 * Returns { action: "split" | "accept", nextDays }.
 *  - count at/over cap -> the window was truncated: split it (halve) and redo;
 *    a 1-day window at the cap cannot be split by date and is accepted with a
 *    `truncated` flag by the caller (it then pages / narrows by type).
 *  - otherwise accept and size the next window so it lands near `target` of
 *    the cap (never more than doubling, within [1, maxDays]).
 */
export function sizeWindow({ days, count, cap, target = 0.6, maxDays = 366 }) {
  if (count >= cap && days > 1) return { action: "split", nextDays: Math.max(1, Math.floor(days / 2)) };
  let next;
  if (count <= 0) next = days * 2;
  else next = Math.floor((days * cap * target) / count);
  next = Math.max(1, Math.min(maxDays, Math.min(days * 2, next)));
  return { action: "accept", nextDays: next, truncated: count >= cap };
}

export const isoDay = (d) => d.toISOString().slice(0, 10);
export function addDays(iso, n) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return isoDay(d);
}
export function usDate(iso) {
  const [y, m, d] = iso.split("-");
  return `${m}/${d}/${y}`;
}
/** "11/26/2026" or "11/26/2026 10:01:00 AM" -> "2026-11-26" */
export function parseUsDate(s) {
  const m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(s ?? ""));
  return m ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : null;
}

/**
 * Bisect the oldest day that returns any result. `probe(isoDay)` resolves to
 * true when a search ending on that day (from `lo`) returns rows. Each call
 * is one single search. Returns the oldest such day within ~`tolDays`.
 */
export async function bisectOldest({ lo, hi, probe, tolDays = 1 }) {
  // invariant: no results on or before `lo`-ish; results exist on/before `hi`
  const toN = (s) => Date.parse(`${s}T00:00:00Z`) / 86_400_000;
  const toS = (n) => isoDay(new Date(n * 86_400_000));
  let a = toN(lo);
  let b = toN(hi);
  while (b - a > tolDays) {
    const mid = Math.floor((a + b) / 2);
    if (await probe(toS(mid))) b = mid;
    else a = mid;
  }
  return toS(b);
}

/* --------------------------------------------------------- index store */

/**
 * index/<type>/<yyyy-mm>.jsonl with dedupe by key. Keys of a month file are
 * loaded on first touch (small LRU), so re-running a window never duplicates.
 */
export class IndexStore {
  constructor(root, { maxOpen = 48 } = {}) {
    this.root = root;
    this.maxOpen = maxOpen;
    this.keys = new Map();
  }
  fileFor(type, month) {
    const safe = String(type || "UNKNOWN").replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 80);
    return path.join(this.root, safe, `${month || "unknown"}.jsonl`);
  }
  keySet(file) {
    let set = this.keys.get(file);
    if (set) {
      this.keys.delete(file);
      this.keys.set(file, set);
      return set;
    }
    set = new Set();
    if (existsSync(file)) {
      for (const line of readFileSync(file, "utf8").split("\n")) {
        if (!line) continue;
        try {
          set.add(JSON.parse(line).key);
        } catch {}
      }
    }
    this.keys.set(file, set);
    while (this.keys.size > this.maxOpen) this.keys.delete(this.keys.keys().next().value);
    return set;
  }
  /** rows: [{ key, type, month, ...raw }]; returns number newly written. */
  add(rows) {
    let added = 0;
    const byFile = new Map();
    for (const r of rows) {
      const file = this.fileFor(r.type, r.month);
      const set = this.keySet(file);
      if (set.has(r.key)) continue;
      set.add(r.key);
      if (!byFile.has(file)) byFile.set(file, []);
      byFile.get(file).push(r);
      added += 1;
    }
    for (const [file, list] of byFile) {
      mkdirSync(path.dirname(file), { recursive: true });
      appendFileSync(file, list.map((r) => `${JSON.stringify(r)}\n`).join(""));
    }
    return added;
  }
}

/* ------------------------------------------------------- control inbox */

/**
 * Operator commands while a session is live: drop `name.js` (an expression or
 * async IIFE evaluated in the page) or `name.goto` (a URL on the site) into
 * control/inbox; the result lands in control/outbox/name.json. Each command is
 * paced like any other request.
 */
export async function runControlInbox({ dir, page, pacer, log, host }) {
  const inbox = path.join(dir, "control", "inbox");
  const outbox = path.join(dir, "control", "outbox");
  mkdirSync(inbox, { recursive: true });
  mkdirSync(outbox, { recursive: true });
  const files = readdirSync(inbox).filter((f) => /\.(js|goto)$/.test(f)).sort();
  let ran = 0;
  for (const f of files) {
    const full = path.join(inbox, f);
    const body = readFileSync(full, "utf8");
    unlinkSync(full);
    const name = f.replace(/\.(js|goto)$/, "");
    let out;
    await pacer.wait();
    const t0 = Date.now();
    try {
      if (f.endsWith(".goto")) {
        const url = body.trim();
        if (!host.test(url)) throw new Error("goto outside site host refused");
        const res = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 90_000 });
        await sleep(3000);
        out = { status: res?.status() ?? null, url: page.url(), title: await page.title(), html: await page.content() };
      } else {
        out = { value: await page.evaluate(body) };
      }
    } catch (e) {
      out = { error: String(e.message ?? e).split("\n")[0] };
    }
    out.ms = Date.now() - t0;
    out.url ??= page.url();
    writeJsonAtomic(path.join(outbox, `${name}.json`), out);
    log("control_ran", { name, ms: out.ms, error: out.error ?? null });
    ran += 1;
  }
  return ran;
}

/* ------------------------------------------------------- in-page fetch */

/**
 * fetch() inside the site page (same origin, the page's own session). Returns
 * { status, url, redirected, ct, text } or, with binary:true, { ..., b64 }.
 * Nothing leaves the page except the response body.
 */
export async function pageFetch(page, url, { method = "GET", body = null, headers = {}, binary = false, timeoutMs = 90_000 } = {}) {
  return page.evaluate(
    async ({ url, method, body, headers, binary, timeoutMs }) => {
      const ac = new AbortController();
      const t = setTimeout(() => ac.abort(), timeoutMs);
      try {
        const r = await fetch(url, { method, body, headers, credentials: "same-origin", signal: ac.signal });
        const out = { status: r.status, url: r.url, redirected: r.redirected, ct: r.headers.get("content-type"), cd: r.headers.get("content-disposition") };
        if (binary) {
          const buf = new Uint8Array(await r.arrayBuffer());
          let s = "";
          for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
          out.b64 = btoa(s);
          out.bytes = buf.length;
        } else out.text = await r.text();
        return out;
      } catch (e) {
        return { status: null, error: String(e && e.name === "AbortError" ? "timeout" : e) };
      } finally {
        clearTimeout(t);
      }
    },
    { url, method, body, headers, binary, timeoutMs },
  );
}
