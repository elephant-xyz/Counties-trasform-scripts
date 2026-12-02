// MGO Connect (My Government Online) capture, driven through the portal's own UI in the operator's real Chrome (CDP).
// usage: node mgo_connect.mjs harvest            (env BEXAR_DATA_DIR; reads $BEXAR_DATA_DIR/mgo/harvest-plan.json)
//        node mgo_connect.mjs set-juris "<city>"  (Home > Change Jurisdiction, before searching a city)
// npm i playwright-core next to this file.
import { chromium } from 'playwright-core';
import { createHash } from 'crypto';
import { execFile } from 'child_process';
import { mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync, renameSync } from 'fs';

// ---- was lib.mjs
// npm i playwright-core next to these scripts
export const MGO_HOSTS = ["www.mgoconnect.org", "mgoconnect.org"];
export const START_URL = "https://www.mgoconnect.org/cp/search";
const hostOf = (p) => { try { return new URL(p.url()).host; } catch { return ""; } };
export function tabCensus(context) {
  const c = {}; for (const p of context.pages()) { const h = hostOf(p) || "(blank)"; c[h] = (c[h] ?? 0) + 1; } return c;
}
export async function attach() {
  const browser = await chromium.connectOverCDP("http://127.0.0.1:9333");
  const [context] = browser.contexts();
  if (!context) throw new Error("no context");
  return { browser, context };
}
export async function pickMgoTab(context) {
  const mine = context.pages().filter((p) => MGO_HOSTS.includes(hostOf(p)));
  if (mine.length) return mine[0];
  const page = await context.newPage();
  await page.goto(START_URL, { waitUntil: "domcontentloaded", timeout: 90_000 });
  return page;
}
export async function visibleChallenge(page) {
  return page.evaluate(() => {
    const shown = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden"; };
    const frame = (re) => [...document.querySelectorAll("iframe")].find((f) => re.test(f.src) && shown(f));
    const text = document.body?.innerText ?? "";
    if (/Verify you are human/i.test(text) || frame(/challenges\.cloudflare\.com/)) return "turnstile";
    if (frame(/recaptcha\/api2\/bframe/)) return "recaptcha-images";
    const anchor = frame(/recaptcha\/api2\/anchor/);
    const token = document.querySelector("#g-recaptcha-response, textarea[name='g-recaptcha-response']");
    if (anchor && !(token && token.value)) return "recaptcha-checkbox";
    if (frame(/hcaptcha\.com/)) return "hcaptcha";
    if (/Just a moment|cf-chl/i.test(document.title + document.documentElement.innerHTML.slice(0, 5000))) return "cloudflare-wait";
    return null;
  }).catch(() => null);
}

// ---- was mgo.mjs
// MGO Connect search, driven through the portal's own UI in the operator's real Chrome.
// Captures the page's own POST /api/v3/cp/project/search-projects responses as provenance.
// Never solves a challenge, never types credentials; pauses and notifies instead.

export const SEARCH_RE = /api\.mgoconnect\.org\/api\/v3\/cp\/project\/search-projects(\?|$)/;
export const CITIES = {
  "Live Oak": 418, "Helotes": 159, "Alamo Heights": 415, "Leon Valley": 216, "Shavano Park": 246,
  "Terrell Hills": 280, "Olmos Park": 139, "Hill Country Village": 421, "Windcrest": 154, "Cibolo": 420,
};
export const slug = (c) => c.toLowerCase().replace(/[^a-z0-9]+/g, "-");
export const sha256 = (s) => createHash("sha256").update(s).digest("hex");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const log = (...a) => console.log(`[${new Date().toISOString()}]`, ...a);

export function notifyOperator(title, body) {
  execFile("osascript", ["-e", `display notification ${JSON.stringify(body)} with title ${JSON.stringify(title)}`], () => {});
}

export class Pacer {
  constructor({ floorMs = 20_000, jitterMs = 5_000, startMs, afterBlockMs, cooldownMs = 15 * 60_000,
                speedUpEvery = 25, speedUpByMs = 1_000, maxHardBlocks = 3, state = {} }) {
    Object.assign(this, { floorMs, jitterMs, afterBlockMs: afterBlockMs ?? floorMs + 15_000, cooldownMs,
      speedUpEvery, speedUpByMs, maxHardBlocks });
    this.gapMs = Math.max(state.gapMs ?? startMs ?? floorMs, floorMs);
    this.clean = state.clean ?? 0; this.hardBlocks = state.hardBlocks ?? 0; this.paused = state.paused ?? false;
    this.lastDoneAt = state.lastDoneAt ?? 0; this.slowMs = 30_000;
  }
  async wait() {
    if (this.paused) throw new Error("pacer paused after repeated blocks: operator must resume");
    const due = this.lastDoneAt + this.gapMs + Math.random() * this.jitterMs;
    if (Date.now() < due) await sleep(due - Date.now());
  }
  async done(status, elapsedMs = 0) {
    this.lastDoneAt = Date.now();
    const hard = status === 0 || status === 403 || status === 429 || status >= 500;
    if (!hard) {
      this.hardBlocks = 0;
      if (elapsedMs > this.slowMs) { this.gapMs = Math.max(this.gapMs, this.afterBlockMs); log(`slow response ${elapsedMs} ms: gap -> ${this.gapMs} ms`); return; }
      if (++this.clean % this.speedUpEvery === 0) this.gapMs = Math.max(this.floorMs, this.gapMs - this.speedUpByMs);
      return;
    }
    this.clean = 0; this.hardBlocks += 1;
    this.gapMs = Math.max(this.gapMs + 10_000, this.afterBlockMs);
    if (this.hardBlocks >= this.maxHardBlocks) { this.paused = true; notifyOperator("MGO harvest paused", `${this.hardBlocks} blocks/errors in a row (last ${status}). Harvest paused.`); return; }
    log(`status ${status}: cooling down ${this.cooldownMs / 60_000} min, gap -> ${this.gapMs} ms`);
    await sleep(this.cooldownMs);
  }
  toState() { return { gapMs: this.gapMs, clean: this.clean, hardBlocks: this.hardBlocks, paused: this.paused, lastDoneAt: this.lastDoneAt }; }
}

/** Stop and wait for the operator on a challenge or a lost login. Never clicks or reloads. */
export async function waitForHuman(page, { timeoutMs = 6 * 3600_000, pollMs = 5_000 } = {}) {
  const problem = async () => {
    if (/\/cp\/login/.test(page.url())) return "login";
    return visibleChallenge(page);
  };
  let kind = await problem();
  if (!kind) return true;
  if (kind === "cloudflare-wait") { await page.waitForTimeout(15_000); kind = await problem(); if (!kind) return true; }
  await page.bringToFront().catch(() => {});
  const msg = kind === "login"
    ? "MGO session logged out. Please log in at https://www.mgoconnect.org/cp/login in the Chrome-harvest window; the harvest is waiting."
    : `${kind} in the MGO tab. Please complete it by hand; the harvest is waiting.`;
  notifyOperator("MGO: action needed", msg);
  log(`waiting for operator (${kind})`);
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await page.waitForTimeout(pollMs);
    if (!(await problem())) { log("operator action done, continuing"); return true; }
  }
  return false;
}

const mdY = (iso) => { const [y, m, d] = iso.split("-"); return `${m}/${d}/${y}`; };

async function pickSelect(page, ariaLabel, optionText) {
  const sel = page.locator(`p-select:has(span[aria-label="${ariaLabel}"])`).first();
  const cur = (await sel.locator(`span[aria-label="${ariaLabel}"]`).innerText()).trim();
  if (cur === optionText) return false;
  await sel.click(); await page.waitForTimeout(600);
  await page.locator(".p-select-overlay li[role=option]", { hasText: optionText }).filter({ hasText: new RegExp(`^\\s*${optionText.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`) }).first().click();
  await page.waitForTimeout(3_000);
  const now = (await sel.locator(`span[aria-label="${ariaLabel}"]`).innerText()).trim();
  if (now !== optionText) throw new Error(`${ariaLabel}: wanted ${optionText}, got ${now}`);
  return true;
}

async function selectAllStatuses(page) {
  const ms = page.locator("p-multiselect:not([formcontrolname=selectedColumns])").first();
  await ms.click(); await page.waitForTimeout(800);
  const hdr = page.locator(".p-multiselect-overlay .p-multiselect-header .p-checkbox").first();
  const checked = await hdr.evaluate((e) => e.classList.contains("p-checkbox-checked") || !!e.querySelector("input:checked"));
  if (!checked) await hdr.click();
  const opts = await page.evaluate(() => [...document.querySelectorAll(".p-multiselect-overlay li[role=option]")].map((e) => e.innerText.trim()));
  await page.waitForTimeout(400); await page.keyboard.press("Escape"); await page.waitForTimeout(400);
  return opts;
}

async function fillDate(page, label, iso) {
  const i = page.locator(`input[placeholder="${label}"]`).first();
  await i.click(); await i.fill(""); await i.pressSequentially(mdY(iso), { delay: 50 });
  await page.keyboard.press("Escape");
}

/** Make sure the search page is showing the right state/jurisdiction/project type. */
export async function prepareCity(page, city) {
  if (!/\/cp\/search/.test(page.url())) {
    await page.goto("https://www.mgoconnect.org/cp/search", { waitUntil: "domcontentloaded", timeout: 90_000 });
    await page.waitForTimeout(6_000);
  }
  await pickSelect(page, "State", "Texas");
  await pickSelect(page, "Jurisdiction", city);
  await pickSelect(page, "Project Type", "Permit");
}

async function captureOne(page, trigger, timeoutMs = 120_000) {
  const t0 = Date.now();
  let sent = null, failed = null;
  const onReq = (q) => { if (SEARCH_RE.test(q.url()) && q.method() === "POST") sent = q.postData() ?? ""; };
  const onFail = (q) => { if (SEARCH_RE.test(q.url())) failed = q.failure()?.errorText ?? "failed"; };
  page.on("request", onReq); page.on("requestfailed", onFail);
  const toasts = [];
  const toastPoll = setInterval(() => page.evaluate(() => [...document.querySelectorAll(".p-toast-message")].map((e) => e.innerText.trim())).then((t) => t.forEach((x) => toasts.includes(x) || toasts.push(x))).catch(() => {}), 1_000);
  const respP = page.waitForResponse((r) => SEARCH_RE.test(r.url()) && r.request().method() === "POST", { timeout: timeoutMs });
  await trigger();
  // No request within 15 s means the UI refused to search (validation toast): not a server failure.
  const quick = await Promise.race([respP.then(() => "resp", () => "timeout"), new Promise((r) => setTimeout(() => r(sent === null ? "nosend" : "wait"), 15_000))]);
  const resp = quick === "nosend" && sent === null ? null : await respP.catch(() => null);
  clearInterval(toastPoll); page.off("request", onReq); page.off("requestfailed", onFail);
  if (!resp) {
    if (sent === null) return { status: -1, uiRefused: true, toasts, elapsedMs: Date.now() - t0 };
    return { status: 0, sentBody: sent, failed, toasts, elapsedMs: Date.now() - t0 };
  }
  const req = resp.request();
  const text = await resp.text().catch(() => "");
  let body = null; try { body = JSON.parse(text); } catch {}
  return {
    status: resp.status(), elapsedMs: Date.now() - t0, timeUtc: new Date().toISOString(),
    request: { method: req.method(), url: req.url(), body: req.postData() ?? null },
    text, body,
  };
}

/**
 * One date window for the currently selected city: fill, search, page through.
 * Returns { outcome: "ok"|"redo", pages: [...], rows, totalRows }.
 */
export async function searchWindow(page, pacer, city, start, end, { maxPages = Infinity } = {}) {
  if (!(await waitForHuman(page))) return { outcome: "redo", reason: "operator timeout", pages: [] };
  await prepareCity(page, city);
  const statuses = await selectAllStatuses(page);
  await fillDate(page, "Created After", start);
  await fillDate(page, "Created Before", end);
  await page.waitForTimeout(500);
  const btn = page.locator("button.mgo-primary-btn", { hasText: "Search" }).first();
  if (await btn.isDisabled()) {
    const text = await page.evaluate(() => document.body.innerText);
    const m = text.match(/Please associate[^\n]*|[^\n]*(license|not authorized|permission)[^\n]*to search[^\n]*/i);
    return { outcome: "gated", reason: m ? m[0].trim() : "Search button disabled", pages: [], statuses };
  }
  const pages = [];
  let rows = [];
  let total = null;
  for (let pageNo = 0; ; pageNo++) {
    if (!(await waitForHuman(page))) return { outcome: "redo", reason: "operator timeout", pages, statuses };
    await pacer.wait();
    const trigger = pageNo === 0
      ? () => page.locator("button.mgo-primary-btn", { hasText: "Search" }).first().click()
      : () => page.locator("button.p-paginator-next").first().click();
    const hit = await captureOne(page, trigger);
    if (hit.status !== -1) await pacer.done(hit.status, hit.elapsedMs);
    if (hit.status !== 200 || !hit.body || hit.body.status !== "success" || !Array.isArray(hit.body.data)) {
      const challenge = await visibleChallenge(page);
      const why = hit.uiRefused ? "UI sent no request" : hit.status === 0 ? `no response in ${Math.round(hit.elapsedMs / 1000)} s (sent ${hit.sentBody}; ${hit.failed ?? "not failed"})` : `status ${hit.status}`;
      return { outcome: "redo", reason: `${why} ${hit.body?.message ?? ""} ${challenge ?? ""} toasts=${JSON.stringify(hit.toasts ?? [])}`.trim(), pages, statuses };
    }
    const data = hit.body.data;
    pages.push({ ...hit, rowCount: data.length });
    rows = rows.concat(data);
    total = data[0]?.totalRows ?? (pageNo === 0 ? 0 : total);
    const reqBody = JSON.parse(hit.request.body || "{}");
    if (reqBody.filters?.CREATEDATEAFTER !== start || reqBody.filters?.CREATEDBEFORE !== end || reqBody.filters?.JURISDICTIONID !== CITIES[city]
        || reqBody.filters?.PROJECTTYPEID !== 3 || reqBody.OffSet !== pageNo * (reqBody.Rows ?? 100)) {
      return { outcome: "redo", reason: `request filters do not match window: ${hit.request.body}`, pages, statuses };
    }
    if (rows.length >= (total ?? 0) || data.length === 0 || pageNo + 1 >= maxPages) break;
    const nextDisabled = await page.locator("button.p-paginator-next").first().evaluate((e) => e.classList.contains("p-disabled") || e.disabled);
    if (nextDisabled) break;
  }
  return { outcome: "ok", pages, rows, totalRows: total ?? 0, statuses };
}

// ---- harvest: was harvest.mjs
async function cmd_harvest() {
  // MGO Connect permit harvest: one city at a time, oldest 35-day window to newest, one worker,
  // driving the portal's own search UI in the operator's real Chrome (CDP, contexts()[0], one MGO tab).
  // Every search-projects response is saved byte-for-byte with a receipt. Resumable via state.json.

  const DIR = `${process.env.BEXAR_DATA_DIR}/mgo`;
  const STATE = `${DIR}/state.json`;
  const RECEIPTS = `${DIR}/receipts.jsonl`;
  const PLAN = JSON.parse(readFileSync(`${DIR}/harvest-plan.json`, "utf8")); // [{city, start}] in order
  const WINDOW_DAYS = 35;

  const addDays = (iso, n) => { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const save = (s) => { writeFileSync(`${STATE}.tmp`, JSON.stringify(s, null, 1)); renameSync(`${STATE}.tmp`, STATE); };

  // Windows are [start, start+34] (35 calendar days, both ends inclusive: verified that rows created
  // on the "Created Before" date are returned), so the next window starts the day after.
  function windowsFor(start) {
    const out = []; let s = start;
    while (s <= END) { const e = addDays(s, WINDOW_DAYS - 1); out.push([s, e > END ? END : e]); if (e >= END) break; s = addDays(e, 1); }
    return out;
  }

  let stopping = false;
  for (const sig of ["SIGTERM", "SIGINT"]) process.on(sig, () => { stopping = true; log(`${sig}: stopping after the current window`); });

  const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : { cities: {}, startedAt: new Date().toISOString() };
  // The end date is fixed at first start so window boundaries (and the cursor) stay stable across resumes.
  state.end ??= process.env.HARVEST_END ?? new Date().toISOString().slice(0, 10);
  const END = state.end;
  const pacer = new Pacer({ floorMs: 20_000, jitterMs: 5_000, state: state.pacer });
  const totalWindows = PLAN.reduce((n, p) => n + windowsFor(p.start).length, 0);
  const doneWindows = () => Object.values(state.cities).reduce((n, c) => n + (c.windowsDone ?? 0), 0);
  const runStart = Date.now(); const runStartDone = doneWindows();

  const { context } = await attach();
  log("tabs before", JSON.stringify(tabCensus(context)), "plan", PLAN.map((p) => `${p.city}@${p.start}`).join(", "), "end", END, "windows", totalWindows);
  const page = await pickMgoTab(context);

  outer: for (const { city, start } of PLAN) {
    const cs = (state.cities[city] ??= { cursor: 0, windowsDone: 0, rows: 0, redo: [], gated: null, done: false });
    if (cs.done) continue;
    const wins = windowsFor(start);
    const dir = `${DIR}/raw/${slug(city)}`; mkdirSync(dir, { recursive: true });
    const queue = [...wins.slice(cs.cursor).map((w, i) => ({ w, idx: cs.cursor + i })), ...cs.redo.map((w) => ({ w, idx: null, redo: true }))];
    cs.redo = [];
    for (const { w: [s, e], idx, redo } of queue) {
      if (stopping || pacer.paused) break outer;
      const r = await searchWindow(page, pacer, city, s, e);
      state.pacer = pacer.toState();
      if (r.outcome === "gated") { cs.gated = r.reason; cs.done = true; log(city, "gated:", r.reason); save(state); continue outer; }
      if (r.outcome !== "ok") {
        log(city, s, e, "REDO", r.reason);
        if (!redo) cs.redo.push([s, e]); else (cs.failed ??= []).push([s, e]);
      } else {
        r.pages.forEach((p, i) => {
          const f = `${dir}/${s}_${e}${i ? `.p${i + 1}` : ""}.json`;
          writeFileSync(f, p.text);
          appendFileSync(RECEIPTS, JSON.stringify({
            city, jurisdiction_id: CITIES[city], window_start: s, window_end: e, page: i + 1, file: f,
            request: p.request, time_utc: p.timeUtc, status: p.status, sha256: sha256(p.text), bytes: Buffer.byteLength(p.text),
            row_count: p.rowCount, total_rows: p.body.data[0]?.totalRows ?? 0,
          }) + "\n");
        });
        const short = r.rows.length < r.totalRows;
        cs.rows += r.rows.length;
        if (short) (cs.short ??= []).push([s, e, r.rows.length, r.totalRows]);
        const doneNow = doneWindows() + 1 - runStartDone;
        const secPerWin = (Date.now() - runStart) / 1000 / doneNow;
        const remaining = totalWindows - (doneWindows() + 1);
        log(`${city} ${s}..${e} rows ${r.rows.length}/${r.totalRows} pages ${r.pages.length}${short ? " SHORT" : ""} | city rows ${cs.rows} | gap ${Math.round(pacer.gapMs / 1000)}s | ${secPerWin.toFixed(1)} s/window | windows ${doneWindows() + 1}/${totalWindows} | ETA ${new Date(Date.now() + remaining * secPerWin * 1000).toISOString()}`);
      }
      if (!redo) cs.cursor = idx + 1;
      cs.windowsDone = (cs.windowsDone ?? 0) + (r.outcome === "ok" ? 1 : 0);
      save(state);
    }
    if (!stopping && !pacer.paused) {
      if (cs.redo.length) continue; // left for the next run's redo pass
      cs.done = true; log(city, "done, rows", cs.rows); save(state);
    }
  }
  state.pacer = pacer.toState();
  save(state);
  if (pacer.paused) { notifyOperator("MGO harvest paused", "Repeated blocks/errors; check harvest.log"); log("paused after repeated blocks: operator must review, then clear state.pacer.paused and restart"); }
  log(stopping ? "stopped cleanly" : pacer.paused ? "paused" : "harvest finished", "tabs", JSON.stringify(tabCensus(context)));
  process.exit(0);
}

// ---- set-juris: was set-juris.mjs
async function cmd_set_juris() {
  // Set the MGO session's Current Jurisdiction (Home > State/Jurisdiction > Continue). Usage: node mgo_connect.mjs set-juris "<city>"
  const city = process.argv[2];
  const { context } = await attach();
  const p = context.pages().find((x) => /mgoconnect\.org\/cp\//.test(x.url()));
  await p.goto("https://www.mgoconnect.org/cp/home", { waitUntil: "domcontentloaded" }); await p.waitForTimeout(6000);
  const pick = async (ph, txt) => {
    await p.locator(`p-select:has-text("${ph}"), p-dropdown:has-text("${ph}")`).first().click(); await p.waitForTimeout(1000);
    const f = p.locator(".p-select-overlay input, .p-dropdown-filter").first(); if (await f.count()) { await f.fill(txt); await p.waitForTimeout(800); }
    await p.locator("li[role=option]").filter({ hasText: new RegExp(`^\\s*${txt}\\s*$`) }).first().click(); await p.waitForTimeout(1500);
  };
  await pick("Select a State", "Texas");
  await pick("Select a Jurisdiction", city);
  await p.getByRole("button", { name: /Continue/ }).first().click(); await p.waitForTimeout(6000);
  await p.goto("https://www.mgoconnect.org/cp/search", { waitUntil: "domcontentloaded" }); await p.waitForTimeout(7000);
  console.log("current", await p.evaluate(() => (document.body.innerText.match(/Current Jurisdiction:\s*\n?\s*([^\n]+)/) || [])[1]));
  process.exit(0);
}

const COMMANDS = {
  'harvest': [cmd_harvest, 'one city at a time, 35-day windows, resumable (state.json)'],
  'set-juris': [cmd_set_juris, "<city>: set the session's Current Jurisdiction"],
};
const SUB = process.argv[2];
if (!COMMANDS[SUB]) {
  console.error(`usage: node ${process.argv[1]} <subcommand> <args>\nsubcommands:\n` +
    Object.entries(COMMANDS).map(([n, [, h]]) => `  ${n.padEnd(18)} ${h}`).join('\n'));
  process.exit(SUB === '--help' || SUB === '-h' ? 0 : 2);
}
process.argv.splice(2, 1);  // the subcommand's body sees the argv its script saw
await COMMANDS[SUB][0]();
