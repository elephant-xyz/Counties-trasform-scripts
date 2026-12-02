/**
 * Challenge helper for the Cobb permit-browser harvesters.
 *
 * The harvesters drive the user-visible "Cobb permit browser" over CDP
 * (127.0.0.1:9333). When a portal shows a challenge that a human can solve
 * (Cloudflare interstitial/Turnstile, reCAPTCHA, AWS WAF CAPTCHA), the tab is
 * brought to the front, the user gets a desktop notification, and we poll
 * every 3 s until the page clears. No solver service is ever used.
 *
 * A hard block (Cloudflare "Sorry, you have been blocked", a plain 403, an
 * AWS WAF/CloudFront block page) is not solvable: the guard backs off 15 min,
 * and after 3 hard blocks in a row it pauses that portal and reports.
 * No IP rotation, no evasion.
 */
import { execFile, execFileSync } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";

export const POLL_MS = 3_000;
export const HARD_BLOCK_BACKOFF_MS = 15 * 60_000;
export const HARD_BLOCK_PAUSE_AFTER = 3;
export const SOLVE_WAIT_MAX_MS = 6 * 60 * 60_000;
const RENOTIFY_MS = 10 * 60_000;

export class HardBlockError extends Error {
  constructor(portal, detail) {
    super(`${portal}: hard block (${detail})`);
    this.code = "hard_block";
    this.portal = portal;
    this.detail = detail;
  }
}

/**
 * Soft block (2026-12-01): an HTTP 200 page that is not what was asked for:
 * an Accela error page (Error.aspx / "An error has occurred"), a maintenance
 * page, a login redirect that a re-login did not fix, or a page missing the
 * expected search / grid / detail elements. Handled exactly like a hard block
 * (15-min back-off, pacer reset, pause + notify after 3 in a row), and it
 * carries the page title and URL for the pause reason.
 */
export class SoftBlockError extends HardBlockError {
  constructor(portal, { reason, title = null, url = null, where = null } = {}) {
    super(portal, `soft block: ${reason}${title != null ? `; page title "${String(title).slice(0, 120)}"` : ""}${where ? ` (${where})` : ""}`);
    this.code = "soft_block";
    this.reason = reason;
    this.title = title;
    this.url = url;
    this.where = where;
  }
}

/** Origin outage (Cloudflare 502/504, IIS 503): not a block; wait and retry. */
export class OutageError extends Error {
  constructor(portal, detail) {
    super(`${portal}: source outage (${detail})`);
    this.code = "source_outage";
    this.portal = portal;
    this.detail = detail;
  }
}
export const OUTAGE_BACKOFF_MS = 10 * 60_000;

export class PortalPausedError extends Error {
  /** `block`: the HardBlockError / SoftBlockError that tipped it (title/url for the pause reason). */
  constructor(portal, detail, block = null) {
    super(`${portal}: paused after ${HARD_BLOCK_PAUSE_AFTER} blocks in a row (${detail})`);
    this.code = "portal_paused";
    this.portal = portal;
    this.detail = detail;
    this.block = block;
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Default logger: JSON lines on stdout (the service redirects to the log file). */
export function makeLogger(file) {
  return (event, fields = {}) => {
    const line = JSON.stringify({ ts: new Date().toISOString(), event, ...fields });
    if (file) {
      mkdirSync(path.dirname(file), { recursive: true });
      appendFileSync(file, `${line}\n`);
    }
    console.log(line);
  };
}

let sessionEnv = null;
/** DISPLAY / WAYLAND_DISPLAY / XDG_RUNTIME_DIR / DBUS_SESSION_BUS_ADDRESS of the graphical session. */
export function graphicalSessionEnv() {
  if (sessionEnv) return sessionEnv;
  const wanted = ["DISPLAY", "WAYLAND_DISPLAY", "XDG_RUNTIME_DIR", "DBUS_SESSION_BUS_ADDRESS"];
  const env = { ...process.env };
  try {
    const out = execFileSync("systemctl", ["--user", "show-environment"], { encoding: "utf8" });
    for (const line of out.split("\n")) {
      const at = line.indexOf("=");
      if (at > 0 && wanted.includes(line.slice(0, at))) env[line.slice(0, at)] = line.slice(at + 1);
    }
  } catch {
    // fall back to the inherited environment
  }
  sessionEnv = env;
  return env;
}

export function notifyUser(body, { urgency = "critical", title = "Cobb permits" } = {}) {
  return new Promise((resolve) => {
    execFile("notify-send", ["-u", urgency, title, body], { env: graphicalSessionEnv() }, (error) =>
      resolve(!error),
    );
  });
}

/**
 * Inspect a page and classify it. `status` is the HTTP status of the last
 * main-frame navigation when the caller has it.
 * Returns { kind: "clear" | "solvable" | "hard-block", vendor, detail }.
 */
export async function classifyPage(page, { status = null } = {}) {
  let probe;
  try {
    probe = await page.evaluate(() => {
      const visible = (el) => {
        if (!el) return false;
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        return r.width > 20 && r.height > 20 && s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0.05;
      };
      const frames = [...document.querySelectorAll("iframe")].map((f) => ({
        src: f.src || "",
        title: f.title || "",
        visible: visible(f),
      }));
      const field = (sel) => [...document.querySelectorAll(sel)].map((e) => e.value || "");
      return {
        title: document.title || "",
        text: (document.body?.innerText || "").slice(0, 4000),
        html: document.documentElement.outerHTML.slice(0, 20000),
        frames,
        turnstileResponses: field('[name="cf-turnstile-response"]'),
        recaptchaResponses: field('[name="g-recaptcha-response"], #g-recaptcha-response'),
        // The Turnstile iframe sits in a closed shadow root; its host is visible.
        turnstileHostVisible: [...document.querySelectorAll("#cf-turnstile-host, .cf-turnstile, [data-sitekey][class*=turnstile]")].some(visible),
        hasCfChallengeForm: !!document.querySelector("#challenge-form, #challenge-stage, #cf-challenge-running"),
        hasAwsCaptcha: !!document.querySelector("awswaf-captcha, #captcha-container[data-awswaf], #amzn-captcha-verify-button"),
        url: location.href,
      };
    });
  } catch (error) {
    // navigation in progress / context destroyed: let the caller re-check
    return { kind: "solvable", vendor: "unknown", detail: `page busy: ${error.message.split("\n")[0]}`, transient: true };
  }
  const { title, text, html, frames } = probe;
  const t = `${title}\n${text}`;

  // --- hard blocks (not solvable) ---
  if (/Sorry, you have been blocked/i.test(t) || /Error 10(?:0[56]|20)\b/.test(t) || /Access denied \| .* used Cloudflare/i.test(t)) {
    return { kind: "hard-block", vendor: "cloudflare", detail: "cloudflare block page" };
  }
  if (/The request could not be satisfied/i.test(t) && /403/.test(t)) {
    return { kind: "hard-block", vendor: "cloudfront", detail: "cloudfront 403" };
  }
  if (/Request blocked\.|This request was blocked by the security rules|Your request has been blocked/i.test(t)) {
    return { kind: "hard-block", vendor: "waf", detail: "waf block page" };
  }

  // --- origin outages (not blocks) ---
  if ((status && status >= 500) || /^(?:[\w.-]+ \| )?50[234]: (?:Bad gateway|Gateway time-?out)|^Service Unavailable$/i.test(title.trim())) {
    return { kind: "outage", vendor: "origin", detail: status ? `http ${status}` : title.slice(0, 80) };
  }

  // --- solvable challenges ---
  const cfFrame = frames.find((f) => /challenges\.cloudflare\.com/.test(f.src));
  if (/^Just a moment/i.test(title) || probe.hasCfChallengeForm || /Checking (?:if the site connection is secure|your browser)|Verify you are human by completing/i.test(t)) {
    return { kind: "solvable", vendor: "cloudflare", detail: "cloudflare interstitial" };
  }
  // A visible widget with no token yet (the response field may be absent while it re-renders).
  if ((cfFrame?.visible || probe.turnstileHostVisible) && probe.turnstileResponses.every((v) => !v)) {
    return { kind: "solvable", vendor: "turnstile", detail: "turnstile widget not completed" };
  }
  const bframe = frames.find((f) => /recaptcha\/(?:api2|enterprise)\/bframe/.test(f.src) && f.visible);
  if (bframe) return { kind: "solvable", vendor: "recaptcha", detail: "recaptcha image challenge open" };
  const anchor = frames.find((f) => /recaptcha\/(?:api2|enterprise)\/anchor/.test(f.src) && !/size=invisible/.test(f.src) && f.visible);
  if (anchor && probe.recaptchaResponses.length && probe.recaptchaResponses.every((v) => !v)) {
    return { kind: "solvable", vendor: "recaptcha", detail: "recaptcha checkbox not completed" };
  }
  if (probe.hasAwsCaptcha || (/gokuProps|AwsWafIntegration|awswaf/i.test(html) && /Human Verification|Let's confirm you are human|verify that you're not a robot/i.test(t))) {
    return { kind: "solvable", vendor: "aws-waf", detail: "aws waf challenge" };
  }
  if (status === 202 && /gokuProps|challenge\.js/i.test(html)) {
    return { kind: "solvable", vendor: "aws-waf", detail: "aws waf 202 challenge" };
  }

  // --- plain 403 / 429 ---
  if (status === 403) return { kind: "hard-block", vendor: "http", detail: "http 403" };
  if (status === 429) return { kind: "hard-block", vendor: "http", detail: "http 429" };
  if (/^\s*(?:403 Forbidden|Forbidden|Access Denied)\s*$/im.test(title) || (/^\s*403\b/.test(title))) {
    return { kind: "hard-block", vendor: "http", detail: `403 page: ${title.slice(0, 80)}` };
  }
  return { kind: "clear", vendor: null, detail: null };
}

/**
 * Make sure `page` is clear. Solvable challenges wait for the user; hard
 * blocks throw HardBlockError (the PortalGuard backs off).
 */
export async function ensureClear(page, { portal, status = null, log = makeLogger(), maxWaitMs = SOLVE_WAIT_MAX_MS } = {}) {
  let state = await classifyPage(page, { status });
  if (state.transient) {
    await sleep(POLL_MS);
    state = await classifyPage(page, { status });
  }
  if (state.kind === "clear") return state;
  if (state.kind === "outage") {
    log("source_outage", { portal, detail: state.detail, url: page.url() });
    throw new OutageError(portal, state.detail);
  }
  if (state.kind === "hard-block") {
    log("challenge_hard_block", { portal, vendor: state.vendor, detail: state.detail, url: page.url() });
    throw new HardBlockError(portal, state.detail);
  }
  // Give auto-passing challenges (Cloudflare JS, AWS WAF token) a moment first.
  const graceUntil = Date.now() + 12_000;
  while (Date.now() < graceUntil) {
    await sleep(POLL_MS);
    state = await classifyPage(page);
    if (state.kind !== "solvable" || state.transient) break;
  }
  if (state.kind === "clear") {
    log("challenge_auto_cleared", { portal, url: page.url() });
    return state;
  }
  if (state.kind === "outage") {
    log("source_outage", { portal, detail: state.detail, url: page.url() });
    throw new OutageError(portal, state.detail);
  }
  if (state.kind === "hard-block") {
    log("challenge_hard_block", { portal, vendor: state.vendor, detail: state.detail, url: page.url() });
    throw new HardBlockError(portal, state.detail);
  }
  const started = Date.now();
  let notifiedAt = 0;
  log("challenge_waiting_for_user", { portal, vendor: state.vendor, detail: state.detail, url: page.url() });
  for (;;) {
    if (Date.now() - notifiedAt > RENOTIFY_MS) {
      await page.bringToFront().catch(() => {});
      await notifyUser(`Solve the ${portal} check in the Cobb permit browser`);
      notifiedAt = Date.now();
    }
    await sleep(POLL_MS);
    state = await classifyPage(page);
    if (state.kind === "clear") {
      log("challenge_solved", { portal, waitedMs: Date.now() - started, url: page.url() });
      return state;
    }
    if (state.kind === "hard-block") {
      log("challenge_hard_block", { portal, vendor: state.vendor, detail: state.detail, url: page.url() });
      throw new HardBlockError(portal, state.detail);
    }
    if (Date.now() - started > maxWaitMs) {
      throw new Error(`${portal}: challenge not solved within ${Math.round(maxWaitMs / 60000)} min`);
    }
  }
}

/**
 * Per-portal hard-block accounting. `run(fn)` retries fn after a 15-min
 * back-off on HardBlockError; three in a row pause the portal (persisted in
 * `stateFile`, so a restart does not hammer a paused portal).
 */
export class PortalGuard {
  constructor(portal, { stateFile, log = makeLogger(), backoffMs = HARD_BLOCK_BACKOFF_MS } = {}) {
    this.portal = portal;
    this.stateFile = stateFile;
    this.log = log;
    this.backoffMs = backoffMs;
    this.state = { consecutiveHardBlocks: 0, paused: false, pausedAt: null, lastBlock: null };
    if (stateFile && existsSync(stateFile)) {
      try {
        this.state = { ...this.state, ...JSON.parse(readFileSync(stateFile, "utf8")) };
      } catch {
        // ignore a corrupt guard file
      }
    }
  }

  save() {
    if (!this.stateFile) return;
    mkdirSync(path.dirname(this.stateFile), { recursive: true });
    writeFileSync(this.stateFile, `${JSON.stringify(this.state, null, 2)}\n`);
  }

  assertNotPaused() {
    if (this.state.paused) throw new PortalPausedError(this.portal, this.state.pausedReason ?? this.state.lastBlock ?? "paused");
  }

  ok() {
    if (this.state.consecutiveHardBlocks) {
      this.state.consecutiveHardBlocks = 0;
      this.save();
    }
  }

  async run(fn) {
    for (;;) {
      this.assertNotPaused();
      try {
        const result = await fn();
        this.ok();
        return result;
      } catch (error) {
        if (error instanceof OutageError) {
          this.log("portal_outage_backoff", { portal: this.portal, backoffMs: OUTAGE_BACKOFF_MS, detail: error.detail });
          await sleep(OUTAGE_BACKOFF_MS);
          continue;
        }
        if (!(error instanceof HardBlockError)) throw error;
        this.state.consecutiveHardBlocks += 1;
        this.state.lastBlock = `${new Date().toISOString()} ${error.detail}`;
        this.state.lastBlockKind = error.code;
        if (error.title != null) this.state.lastBlockTitle = error.title;
        if (this.state.consecutiveHardBlocks >= HARD_BLOCK_PAUSE_AFTER) {
          this.state.paused = true;
          this.state.pausedAt = new Date().toISOString();
          this.state.pausedReason = `${HARD_BLOCK_PAUSE_AFTER} blocks in a row, last: ${error.detail}`;
          this.save();
          this.log("portal_paused", { portal: this.portal, kind: error.code, detail: error.detail, title: error.title ?? null, url: error.url ?? null });
          const what = error.title != null ? `${error.reason}, page title "${String(error.title).slice(0, 80)}"` : error.detail;
          await notifyUser(`${this.portal} permit portal paused after ${HARD_BLOCK_PAUSE_AFTER} blocks in a row: ${what}`, { urgency: "normal" });
          throw new PortalPausedError(this.portal, error.detail, error);
        }
        this.save();
        this.log("portal_backoff", {
          portal: this.portal,
          kind: error.code,
          consecutiveHardBlocks: this.state.consecutiveHardBlocks,
          backoffMs: this.backoffMs,
          detail: error.detail,
          ...(error.title != null ? { title: error.title, url: error.url } : {}),
        });
        await sleep(this.backoffMs);
      }
    }
  }
}

/** Navigate and ensure the result is clear. Returns the main-frame Response. */
export async function gotoClear(page, url, { portal, log, timeout = 60_000, waitUntil = "domcontentloaded" } = {}) {
  const response = await page.goto(url, { timeout, waitUntil });
  await ensureClear(page, { portal, status: response?.status() ?? null, log });
  return response;
}
