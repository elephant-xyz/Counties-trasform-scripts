/**
 * City of Marietta, SagesGov portal (https://www.sagesgov.com/marietta-ga/portal/search.aspx).
 *
 * Route: Record Type = Permits, Issue Date = "Date range (fixed)" window,
 * then Search. Every Search needs a reCAPTCHA v2 checkbox solved by the user
 * (the challenge helper notifies and waits), so windows are wide (a year,
 * doubling) and results are paged with the grid's pager postbacks.
 * The result grid is parsed by header name; the first page of every window
 * is kept raw for audit.
 */
import { classifyPage, ensureClear, HardBlockError, OutageError } from "../permit-challenge.mjs";
import { money, sleep, text, usDate } from "./common.mjs";

export const MARIETTA_ROUTE = {
  portal: "marietta",
  jurisdictionKey: "marietta",
  sourceSystem: "marietta_sagesgov_permits",
  adapterKey: "sagesgov-browser",
  detailFingerprintVersion: "sagesgov-marietta-browser-v1",
  route: "SagesGov Search: Record Type Permits, Issue Date fixed range, result paging (reCAPTCHA per search, human-solved)",
};

const URL_SEARCH = "https://www.sagesgov.com/marietta-ga/portal/search.aspx";
const P = "cphContent_cphMain_Search1_";
const DF = `${P}SearchOrViewFilters1_rptrDateFilter_tfddlDateFilter_`;
// SagesGov permitting went live in Marietta on 2020-01-02; nothing older is
// searchable, so windows never reach before this date.
export const FLOOR_DATE = "2020-01-01";

/** Read the largest data grid as header-keyed rows. */
async function readResults(page) {
  return page.evaluate(() => {
    const tables = [...document.querySelectorAll("table")].filter((t) => t.rows.length > 1 && t.offsetParent);
    let best = null;
    for (const t of tables) {
      const header = [...(t.tHead?.rows[0] ?? t.rows[0]).cells].map((c) => c.innerText.trim());
      if (header.filter(Boolean).length < 3) continue;
      if (!best || t.rows.length > best.t.rows.length) best = { t, header };
    }
    const body = document.body.innerText;
    const total = (body.match(/(\d[\d,]*)\s+(?:records?|items?|results?)\s+found/i) || body.match(/of\s+(\d[\d,]*)\s+(?:records?|items?)/i) || [])[1] ?? null;
    if (!best) return { rows: [], header: [], total, noResults: /no (?:records|results)|nothing found/i.test(body), pager: [] };
    const rows = [...best.t.rows].slice(1).filter((r) => r.cells.length >= best.header.length - 1 && !r.querySelector("table")).map((r) => {
      const o = {};
      [...r.cells].forEach((c, i) => {
        o[best.header[i] || `col${i}`] = c.innerText.trim().replace(/\s+/g, " ");
      });
      const a = r.querySelector("a[href]:not([href^='javascript'])");
      o.__href = a ? a.href : null;
      const pb = r.querySelector("a[href^='javascript:__doPostBack']");
      o.__postback = pb ? pb.getAttribute("href") : null;
      return o;
    }).filter((o) => Object.values(o).some((v) => v && String(v).trim()));
    const pager = [...document.querySelectorAll("a[href*='__doPostBack']")]
      .filter((a) => /Page\$|pager|Next/i.test(a.getAttribute("href") + a.innerText) && a.offsetParent)
      .map((a) => ({ label: a.innerText.trim(), href: a.getAttribute("href") }));
    return { rows, header: best.header, total, noResults: false, pager };
  });
}

const pick = (row, ...names) => {
  for (const n of names) {
    const key = Object.keys(row).find((k) => k.toLowerCase().replace(/[^a-z#]/g, "") === n);
    if (key && text(row[key])) return text(row[key]);
  }
  return null;
};

function sourceRecord(row, { start, end, pageNo, harvestedAt }) {
  const number = pick(row, "permit#", "permitnumber", "permitno", "number", "instance#", "record#");
  const contractorName = pick(row, "contractor", "contractorname", "company");
  return {
    sourceRecordId: number ?? `${pick(row, "address", "location") ?? "x"}|${pick(row, "issuedate", "issued") ?? ""}`,
    permitNumber: number,
    permitType: pick(row, "type", "permittype", "class", "subtype", "worktype"),
    status: pick(row, "status", "currentstatus"),
    address: pick(row, "address", "location", "siteaddress", "projectaddress"),
    parcelPrinted: pick(row, "parcel", "parcelnumber", "parcel#", "pin"),
    description: pick(row, "description", "projectname", "name", "casename", "workdescription"),
    valuation: money(pick(row, "valuation", "value", "jobvalue", "projectvalue")),
    dates: {
      issued: usDate(pick(row, "issuedate", "issued", "issueddate")),
      applied: usDate(pick(row, "addeddate", "submissiondate", "applied", "applicationdate")),
      expires: usDate(pick(row, "expirationdate", "expires")),
    },
    contractors: contractorName ? [{ businessName: contractorName, licenseNumber: pick(row, "license", "license#", "licensenumber"), sourceRole: "contractor" }] : [],
    detailUrl: row.__href ?? null,
    harvestedAt,
    provenance: {
      method: "POST",
      url: URL_SEARCH,
      form: {
        [`ctl00$ctl00$${P.replaceAll("_", "$")}ddlClass`]: "Permits",
        "Issue Date timeframe": "Date range (fixed)",
        [`${DF}3_txtPeriodStart_3`]: start,
        [`${DF}3_txtPeriodEnd_3`]: end,
        __EVENTTARGET: pageNo === 1 ? "ctl00$ctl00$cphContent$cphMain$btnSearch" : `results pager page ${pageNo}`,
        "g-recaptcha-response": "human-solved reCAPTCHA token (not reproducible; one per search)",
      },
      resultPage: pageNo,
    },
    raw: row,
  };
}

async function clearIgnoringRecaptcha(page, status, log) {
  const state = await classifyPage(page, { status });
  if (state.kind !== "clear" && state.vendor !== "recaptcha") {
    await ensureClear(page, { portal: "marietta", status, log });
  }
}

// Every search costs one human reCAPTCHA tick, so windows start at a full year
// and double after each clean search until the portal first answers "Too many
// records matched"; after that the next window is sized from the observed
// permits/day so it lands just under the largest result set seen so far.
const WINDOW_START_DAYS = 365;
const WINDOW_MAX_DAYS = 3660;
const EMPTY_DAYS_STOP = 365;

/** Next window length after a clean search of `days` days that returned `rows` rows. */
export function nextWindowDays({ days, rows, tmrSeen, capLowerBound }) {
  if (!tmrSeen || !rows) return Math.min(WINDOW_MAX_DAYS, days * 2);
  const perDay = rows / days;
  const fit = Math.floor((0.9 * capLowerBound) / perDay);
  return Math.max(1, Math.min(WINDOW_MAX_DAYS, days * 2, Math.max(fit, Math.ceil(days * 0.75))));
}

/**
 * Pager link to page `current + 1`. GridView pagers show 10 numbers per block
 * with "..." links to the neighbouring blocks. The postback argument (Page$N)
 * is authoritative; by label, only a "..." after the last numbered link counts
 * (on the last block the only "..." is the leading one, back to the previous block).
 */
export function nextPagerLink(pager, current) {
  const want = current + 1;
  const isNum = (p) => /^\d+$/.test(p.label);
  const byArg = pager.find((p) => new RegExp(`Page\\$${want}(?!\\d)`).test(p.href ?? ""));
  if (byArg) return byArg;
  const named = pager.find((p) => /^next|^>$|›|»/i.test(p.label));
  if (named) return named;
  const num = pager.find((p) => isNum(p) && Number(p.label) === want);
  if (num) return num;
  const nums = pager.filter(isNum).map((p) => Number(p.label));
  if (!nums.length || Math.max(...nums) >= want) return undefined;
  const lastNum = pager.findLastIndex(isNum);
  return pager.slice(lastNum + 1).find((p) => /^(?:\.\.\.|…)$/.test(p.label));
}

function isoToUs(iso) {
  const [y, m, d] = iso.split("-");
  return `${m}/${d}/${y}`;
}
function shift(iso, days) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Fill the Permits / Issue Date range form on a fresh search page. */
async function prepareSearch(page, start, end, log) {
  const response = await page.goto(URL_SEARCH, { waitUntil: "domcontentloaded", timeout: 90_000 });
  await clearIgnoringRecaptcha(page, response?.status() ?? null, log);
  await page.selectOption(`#${P}ddlClass`, { label: "Permits" });
  await page.waitForLoadState("domcontentloaded");
  await page.waitForTimeout(2500);
  await page.selectOption(`#${DF}3_ddlTimeframe_3`, { label: "Date range (fixed)" });
  await page.waitForTimeout(2000);
  await page.fill(`#${DF}3_txtPeriodStart_3`, start);
  await page.fill(`#${DF}3_txtPeriodEnd_3`, end);
}

async function recaptchaSolved(page) {
  return page.evaluate(() => [...document.querySelectorAll('[name="g-recaptcha-response"], #g-recaptcha-response')].some((e) => e.value));
}

/** Submit a solved search and page through it. Returns { tmr } or { rows, pages, header, total }. */
async function submitAndCollect(page, w, { store, pacer, log, shouldStop }) {
  const harvestedAt = new Date().toISOString();
  await Promise.all([
    page.waitForNavigation({ timeout: 180_000 }).catch(() => null),
    page.click("#cphContent_cphMain_btnSearch"),
  ]);
  await page.waitForLoadState("domcontentloaded").catch(() => {});
  await page.waitForTimeout(2500);
  if (/ErrorCode=TMR/i.test(page.url()) || /Too many records matched/i.test(await page.evaluate(() => document.body.innerText))) {
    return { tmr: true };
  }
  if (/ErrorCode=CRIT/i.test(page.url())) {
    // "Please specify the criteria for your search": the form state was lost
    // (e.g. the page sat too long before the tick). Not an empty window.
    return { criteriaLost: true };
  }
  await clearIgnoringRecaptcha(page, null, log);
  let res = await readResults(page);
  store.writeRaw(`search-${w.startIso}_${w.endIso}-p1.html`, await page.content());
  const collected = res.rows.map((r) => sourceRecord(r, { start: w.start, end: w.end, pageNo: 1, harvestedAt }));
  log("marietta_search_result", { start: w.startIso, end: w.endIso, header: res.header, rows: res.rows.length, total: res.total, pagerLinks: res.pager.length, url: page.url() });
  let pages = 1;
  for (;;) {
    if (shouldStop()) break;
    const next = nextPagerLink(res.pager, pages);
    if (!next) break;
    await pacer.wait();
    await Promise.all([
      page.waitForNavigation({ timeout: 120_000 }).catch(() => null),
      page.evaluate((href) => {
        // eslint-disable-next-line no-eval
        eval(href.replace(/^javascript:/, ""));
      }, next.href),
    ]);
    await page.waitForTimeout(1500);
    const st = await classifyPage(page);
    if (st.kind !== "clear") log("marietta_paging_challenge", { page: pages + 1, kind: st.kind, vendor: st.vendor, url: page.url() });
    await clearIgnoringRecaptcha(page, null, log);
    res = await readResults(page);
    pages += 1;
    if (pages === 2) store.writeRaw(`search-${w.startIso}_${w.endIso}-p2.html`, await page.content());
    collected.push(...res.rows.map((r) => sourceRecord(r, { start: w.start, end: w.end, pageNo: pages, harvestedAt })));
    pacer.ok();
    if (!res.rows.length || pages > 500) break;
  }
  return { rows: collected, pages, header: res.header, total: res.total };
}

/** True when `page` already shows the search form filled for window `w` (no reload needed). */
async function isPrepared(page, w) {
  if (!/\/marietta-ga\/portal\/search\.aspx$/i.test(page.url())) return false;
  return page.evaluate(({ P, DF, start, end }) => {
    const sel = (id) => document.getElementById(id)?.selectedOptions?.[0]?.text.trim();
    return sel(`${P}ddlClass`) === "Permits"
      && sel(`${DF}3_ddlTimeframe_3`) === "Date range (fixed)"
      && document.getElementById(`${DF}3_txtPeriodStart_3`)?.value === start
      && document.getElementById(`${DF}3_txtPeriodEnd_3`)?.value === end;
  }, { P, DF, start: w.start, end: w.end });
}

const daysBetween = (startIso, endIso) => Math.round((Date.parse(`${endIso}T00:00:00Z`) - Date.parse(`${startIso}T00:00:00Z`)) / 86_400_000) + 1;
const mkWindow = (startIso, endIso) => ({ startIso, endIso, start: isoToUs(startIso), end: isoToUs(endIso), days: daysBetween(startIso, endIso) });

/**
 * Adaptive Issue Date windows, newest first, one at a time in the portal's
 * single long-lived tab: fill the search, notify the user once, submit as soon
 * as the reCAPTCHA is ticked (tokens expire in ~2 min). If the tab already
 * shows the next window filled in (e.g. after a harvest restart), it is
 * adopted without reloading so a pending tick is not lost.
 * "Too many records matched" (?ErrorCode=TMR) halves the window and re-queues
 * it; a clean window doubles the next (max 3660 days) until the first "too
 * many", then it is sized from permits/day (nextWindowDays). "Please specify the
 * criteria" (?ErrorCode=CRIT, the form state was lost) re-asks for the same
 * window instead of recording it as empty. Windows in `state.redo` (lost
 * earlier) are re-searched out of cursor order. Stops at FLOOR_DATE
 * (2020-01-01) or after 365 consecutive empty days.
 */
export async function runMarietta({ page, store, pacer, guard, log, shouldStop }) {
  const { notifyUser } = await import("../permit-challenge.mjs");
  const s = store.state;
  s.windows ??= {};
  s.cursorEnd ??= new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  s.windowDays ??= WINDOW_START_DAYS;
  // State from the 30-92-day build: nothing harvested yet and no cap seen, so start at a year.
  if (!s.tmrCount && !s.maxRowsPerSearch && s.windowDays < WINDOW_START_DAYS) s.windowDays = WINDOW_START_DAYS;
  s.emptyDays ??= 0;
  s.solves ??= 0;
  s.redo ??= [];
  const cursorOpen = () => s.emptyDays < EMPTY_DAYS_STOP && s.cursorEnd >= FLOOR_DATE;
  while (!shouldStop() && (s.redo.length || cursorOpen())) {
    const from = shift(s.cursorEnd, -(s.windowDays - 1));
    let w = cursorOpen() ? mkWindow(from < FLOOR_DATE ? FLOOR_DATE : from, s.cursorEnd) : null;
    let adopted = w ? await isPrepared(page, w).catch(() => false) : false;
    if (!adopted && s.redo.length) {
      w = { ...mkWindow(s.redo[0].start, s.redo[0].end), redo: true };
      adopted = await isPrepared(page, w).catch(() => false);
    }
    await guard.run(async () => {
      if (adopted) return;
      await pacer.wait();
      await prepareSearch(page, w.start, w.end, log);
    });
    log("marietta_batch_waiting", { checks: 1, windows: [`${w.startIso}..${w.endIso}`], adoptedTab: adopted, redo: Boolean(w.redo) });
    await page.bringToFront().catch(() => {});
    await notifyUser(`1 Marietta check waiting in the Cobb permit browser (tick "I'm not a robot" in the Marietta tab)`);
    let lastNotify = Date.now();
    let r = null;
    while (!shouldStop()) {
      if (page.isClosed()) throw new Error("marietta tab closed while waiting for the check");
      if (await recaptchaSolved(page).catch(() => false)) {
        s.solves += 1;
        r = await guard.run(() => submitAndCollect(page, w, { store, pacer, log, shouldStop }));
        break;
      }
      if (!(await isPrepared(page, w).catch(() => true))) {
        // The form was reset (tab reloaded or navigated) while waiting; no tick
        // can be pending on it, so fill the same window in again.
        log("marietta_form_reset", { start: w.startIso, end: w.endIso, url: page.url() });
        await guard.run(async () => {
          await pacer.wait();
          await prepareSearch(page, w.start, w.end, log);
        });
        continue;
      }
      if (Date.now() - lastNotify > 30 * 60_000) {
        await notifyUser(`1 Marietta check still waiting in the Cobb permit browser`);
        lastNotify = Date.now();
      }
      await sleep(3000);
    }
    if (shouldStop() || !r) break;
    const key = `${w.startIso}_${w.endIso}`;
    if (r.criteriaLost) {
      s.criteriaLost = (s.criteriaLost ?? 0) + 1;
      store.save();
      log("marietta_criteria_lost", { start: w.startIso, end: w.endIso, redo: Boolean(w.redo), solves: s.solves, criteriaLost: s.criteriaLost });
      continue; // same window again, fresh form
    }
    if (r.tmr) {
      s.tmrCount = (s.tmrCount ?? 0) + 1;
      s.windows[key] = { start: w.startIso, end: w.endIso, status: "too-many-records", at: new Date().toISOString() };
      if (w.redo) {
        const half = Math.floor(w.days / 2);
        if (half < 1) {
          s.windows[key].status = "too-many-records-single-day-skipped";
          s.redo.shift();
        } else {
          const newerStart = shift(w.endIso, -(half - 1));
          s.redo.splice(0, 1, { start: newerStart, end: w.endIso }, { start: w.startIso, end: shift(newerStart, -1) });
        }
        log("marietta_too_many_records", { start: w.startIso, end: w.endIso, redo: true, solves: s.solves });
        store.save();
        continue;
      }
      const before = s.windowDays;
      s.windowDays = Math.max(1, Math.floor(w.days / 2));
      log("marietta_too_many_records", { start: w.startIso, end: w.endIso, windowDaysBefore: before, windowDays: s.windowDays, solves: s.solves });
      if (w.days === 1) {
        s.windows[key].status = "too-many-records-single-day-skipped";
        s.cursorEnd = shift(w.startIso, -1);
      }
      store.save();
      continue;
    }
    store.appendRecords(r.rows);
    s.windows[key] = { start: w.startIso, end: w.endIso, status: "done", rows: r.rows.length, pages: r.pages, total: r.total, header: r.header, at: new Date().toISOString(), ...(w.redo ? { redo: true } : {}) };
    if (r.rows.length && (!s.oldestNonEmpty || w.startIso < s.oldestNonEmpty)) s.oldestNonEmpty = w.startIso;
    s.maxRowsPerSearch = Math.max(s.maxRowsPerSearch ?? 0, r.rows.length);
    if (w.redo) {
      s.redo.shift();
    } else {
      s.emptyDays = r.rows.length ? 0 : s.emptyDays + w.days;
      s.cursorEnd = shift(w.startIso, -1);
      s.calibrated = true;
      // Grow after a clean window: double until the first "too many records", then size from the observed rate.
      s.windowDays = nextWindowDays({ days: w.days, rows: r.rows.length, tmrSeen: Boolean(s.tmrCount), capLowerBound: s.maxRowsPerSearch ?? 0 });
    }
    store.save();
    log("marietta_window_done", { start: w.startIso, end: w.endIso, rows: r.rows.length, pages: r.pages, solves: s.solves, redo: Boolean(w.redo) });
  }
  const complete = !s.redo.length && !cursorOpen();
  if (complete) {
    s.complete = true;
    s.historyBoundary = s.oldestNonEmpty ?? null;
    store.save();
  }
  return complete;
}

export const _unused = { sleep, HardBlockError, OutageError };
