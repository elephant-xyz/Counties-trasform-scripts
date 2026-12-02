/**
 * City of Kennesaw, iWorQ portal module 601 (https://kennesaw.portal.iworq.net/KENNESAW/permits/601).
 *
 * What 601 is: the city's Planning & Zoning application register (ZVO zoning
 * verification for occupancy, ZCL confirmation letters, RZ re-zoning, variances,
 * COA certificates of appropriateness, plats, land-use renewals ...). Building
 * permits live in module 600, which needs a contractor access code (out of scope).
 * Application numbers are YYYYNNNN (20250026, 20260235); the register starts in 2025.
 *
 * Route (found 2026-11-27, see runtime/data/permit-browser/kennesaw/probes/):
 *   1. Search by "Permit #" = a 4-digit year. The match is a substring/prefix
 *      match, newest first, 15 rows per page. Every Search runs the page's
 *      invisible reCAPTCHA in the browser (passes in 3-5 s on this IP); the
 *      harvester only clicks the page's own Search button and never touches a
 *      visible challenge (a visible one: tab to front + notify-send, wait).
 *   2. Page with the result pager's own "Next" link (it carries the search's
 *      token; no new reCAPTCHA).
 *   3. Detail page /KENNESAW/permit/601/<id> (not reCAPTCHA-gated) fetched
 *      in the tab: parcel id (11-digit Cobb PARID), dates, applicant, type,
 *      description, status, action, plan reviews.
 * Years run newest first, down to two empty years in a row (floor 2015).
 */
import { classifyPage, ensureClear, HardBlockError } from "../permit-challenge.mjs";
import { sleep, text, usDate } from "./common.mjs";

export const KENNESAW_ROUTE = {
  portal: "kennesaw",
  jurisdictionKey: "kennesaw",
  sourceSystem: "kennesaw_iworq_601_planning_zoning",
  adapterKey: "iworq-browser",
  detailFingerprintVersion: "iworq-kennesaw-601-browser-v1",
  route:
    "iWorQ KENNESAW module 601 (Planning & Zoning applications): Permit # = year search (invisible reCAPTCHA run by the browser), result pager links, then /permit/601/<id> detail pages",
};

export const KENNESAW_HOST = /^https:\/\/kennesaw\.portal\.iworq\.net\//i;
export const BASE = "https://kennesaw.portal.iworq.net/KENNESAW/permits/601";
const FLOOR_YEAR = 2015;
const EMPTY_YEARS_STOP = 2;

const decode = (s) =>
  String(s ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
const clean = (s) => {
  const v = text(decode(s));
  return v === "—" ? null : v;
};

/** Drop reCAPTCHA tokens and CSRF tokens from anything we persist. */
export function redact(value) {
  return String(value ?? "")
    .replace(/(\?|&amp;|&)g-recaptcha-response=[^&"'\s}]*(&amp;|&)?/g, (_, pre, post) => (post ? pre : ""))
    .replace(/0[3c]AF[A-Za-z0-9_-]{100,}/g, "<token>")
    .replace(/(name="_token"\s+value=")[^"]*/g, "$1");
}

/** Result page HTML -> { heading, rows, page, lastPage, hasNext }. */
export function parseListHtml(html) {
  const heading = clean((/<main[\s\S]*?<h3[^>]*>([\s\S]*?)<\/h3>/.exec(html) ?? [])[1]);
  const table = (/<div class="record-table table-responsive[^"]*">\s*<table[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/.exec(html) ?? [])[1] ?? "";
  const rows = [];
  for (const tr of table.match(/<tr>[\s\S]*?<\/tr>/g) ?? []) {
    const cells = [...tr.matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].map((m) => m[1]);
    const href = (/href="(https:\/\/kennesaw\.portal\.iworq\.net\/KENNESAW\/permit\/601\/(\d+))"/.exec(tr) ?? []);
    if (!href[1] || cells.length < 4) continue;
    rows.push({
      permitNumber: clean(cells[0]),
      address: clean(cells[1]),
      applicationType: clean(cells[2]),
      status: clean(cells[3]),
      detailUrl: href[1],
      detailId: href[2],
    });
  }
  const pager = (/<div id="cc-paginate"[^>]*>([\s\S]*?)<\/div>/.exec(html) ?? [])[1] ?? "";
  const pages = [...pager.matchAll(/aria-label="Page (\d+)"/g)].map((m) => Number(m[1]));
  const current = Number((/aria-current="page"[^>]*>\s*<span[^>]*>(\d+)</.exec(pager) ?? [])[1] ?? 1);
  return {
    heading,
    rows,
    page: current,
    lastPage: pages.length ? Math.max(...pages) : 1,
    hasNext: /<a [^>]*rel="next"/.test(pager),
    noResults: rows.length === 0,
  };
}

/** Detail page HTML -> { fields: {label: value}, propertyParcel, planReviews, letters }. */
export function parseDetailHtml(html) {
  const info = (/<h2>Permit Information<\/h2>([\s\S]*?)<h2>/.exec(html) ?? [])[1] ?? "";
  const fields = {};
  for (const m of info.matchAll(/<div class="row">\s*<div class="col">\s*([^<]+?):\s*<\/div>\s*<div class="col"[^>]*>([\s\S]*?)<\/div>/g)) {
    fields[text(decode(m[1]))] = clean(m[2]);
  }
  const property = (/<h2>Property Information<\/h2>([\s\S]*?)(?:<h2>|$)/.exec(html) ?? [])[1] ?? "";
  const propertyParcel = (/Parcel #:\s*([0-9A-Za-z-]+)/.exec(decode(property)) ?? [])[1] ?? null;
  const reviewsBlock = (/<h2>Plan Reviews<\/h2>([\s\S]*?)(?:<h2>|<div id="templates")/.exec(html) ?? [])[1] ?? "";
  const planReviews = reviewsBlock
    ? reviewsBlock
        .replace(/<form[\s\S]*?<\/form>/g, " ")
        .split(/(?=<div class="row">\s*<div class="col">\s*\d{2}\/\d{2}\/\d{4} - )/)
        .map((chunk) => text(decode(chunk)))
        .filter((s) => s && /^\d{2}\/\d{2}\/\d{4} - /.test(s))
    : [];
  const lettersBlock = (/<h2>Letters<\/h2>([\s\S]*?)(?:<h2>|<div id="templates")/.exec(html) ?? [])[1] ?? "";
  const letters = [...lettersBlock.matchAll(/(\d{2}\/\d{2}\/\d{4}) - ([^<]+)/g)].map((m) => `${m[1]} - ${text(decode(m[2]))}`);
  return { fields, propertyParcel, planReviews, letters, ok: Object.keys(fields).length > 0 };
}

/** List row + parsed detail -> source record for snapshot.mjs. */
export function toSourceRecord(row, detail, { listProvenance, harvestedAt }) {
  const f = detail?.fields ?? {};
  const parcel = text(f["Parcel ID Number"]) ?? text(detail?.propertyParcel);
  const description = [f["Description of Request"], f["Project Name"] ? `Project: ${f["Project Name"]}` : null, f.Notes]
    .filter(Boolean)
    .join(" | ");
  return {
    sourceRecordId: row.detailId,
    permitNumber: text(f["Permit Number"]) ?? row.permitNumber,
    address: text(f["Primary Site Address"]) ?? row.address,
    parcelPrinted: parcel,
    permitType: text(f["Application Type"]) ?? row.applicationType,
    status: text(f.Status) ?? row.status,
    workClass: text(f["Action Taken"]),
    description: description || null,
    dates: {
      opened: usDate(f["Permit Date"]),
      applied: usDate(f["Date Application Received"]),
      issued: usDate(f["Approval Date"]),
      completed: usDate(f["Completion Date"]),
    },
    valuation: null,
    fee: null,
    contractors: [],
    inspections: [],
    detailUrl: row.detailUrl,
    detailDone: Boolean(detail?.ok),
    provenance: listProvenance,
    detailProvenance: detail ? { url: row.detailUrl, method: "GET" } : null,
    raw: {
      listRow: { permitNumber: row.permitNumber, address: row.address, applicationType: row.applicationType, status: row.status },
      fields: f,
      additionalParcels: text(f["Additional Parcel Numbers"]),
      applicant: text(f["Applicant Name"]),
      caseNumber: text(f["Case #"]),
      acres: text(f.Acres),
      reviewedBy: text(f["Reviewed By"]),
      assignedTo: text(f["Assigned To"]),
      statusDetail: text(f["Status - 1"]),
      planReviews: detail?.planReviews ?? [],
      letters: detail?.letters ?? [],
    },
    harvestedAt,
  };
}

/**
 * Fixed 20-30 s gap (uniform jitter) between source operations; after an
 * anomaly the next gap is at least 60 s. No speed-up: the reCAPTCHA score is
 * the thing being protected.
 */
export class JitterPacer {
  constructor({ minMs = 20_000, maxMs = 30_000, state } = {}) {
    Object.assign(this, { minMs, maxMs });
    this.last = 0;
    this.ops = state?.ops ?? 0;
    this.extraMs = 0;
  }

  async wait() {
    const gap = this.minMs + Math.random() * (this.maxMs - this.minMs) + this.extraMs;
    const due = this.last + gap;
    if (due > Date.now()) await sleep(due - Date.now());
    this.last = Date.now();
    this.ops += 1;
    this.extraMs = 0;
  }

  ok() {}

  anomaly() {
    this.extraMs = 40_000;
  }

  snapshot() {
    return { ops: this.ops };
  }
}

/** Wait for a click-triggered navigation; a visible challenge (no navigation) waits for the user. */
async function clickAndSettle(page, selector, { log }) {
  const nav = page.waitForNavigation({ timeout: 60_000, waitUntil: "domcontentloaded" }).catch(() => null);
  await page.click(selector, { timeout: 30_000 });
  const res = await nav;
  if (!res) {
    // No navigation: the invisible reCAPTCHA escalated to a visible challenge, or nothing happened.
    const st = await classifyPage(page);
    log("kennesaw_no_navigation", { kind: st.kind, vendor: st.vendor, detail: st.detail });
    await ensureClear(page, { portal: "kennesaw", log, maxWaitMs: 6 * 60 * 60_000 });
    await page.waitForLoadState("domcontentloaded").catch(() => {});
    if (!/\/permits\/601\?/.test(page.url())) throw new Error("search did not navigate after the challenge");
  } else {
    await ensureClear(page, { portal: "kennesaw", status: res.status(), log });
  }
  await sleep(800);
  return parseListHtml(await page.content());
}

async function search(page, q, { log }) {
  if (!/\/KENNESAW\/permits\/601(?:\?|$)/.test(page.url())) {
    const res = await page.goto(BASE, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await ensureClear(page, { portal: "kennesaw", status: res?.status() ?? null, log });
  }
  await page.selectOption("#searchField", "permitnum_id");
  await page.fill("#search", q);
  log("kennesaw_search", { field: "permitnum_id", q });
  return clickAndSettle(page, "#search-form-captcha button.g-recaptcha", { log });
}

/** Fetch a detail page inside the tab (same-origin GET, session cookies). */
async function fetchDetail(page, url, { log }) {
  const r = await page.evaluate(async (u) => {
    const res = await fetch(u, { credentials: "include", redirect: "follow" });
    return { status: res.status, url: res.url, body: await res.text() };
  }, url);
  if (r.status === 200 && /<h2>Permit Information<\/h2>/.test(r.body)) return parseDetailHtml(r.body);
  // Anything else: open it in the tab so a challenge (if any) is visible and classified.
  log("kennesaw_detail_unexpected", { url, status: r.status });
  const res = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await ensureClear(page, { portal: "kennesaw", status: res?.status() ?? null, log });
  const html = await page.content();
  if (!/<h2>Permit Information<\/h2>/.test(html)) throw new HardBlockError("kennesaw", `detail page without Permit Information (http ${r.status})`);
  return parseDetailHtml(html);
}

/**
 * One harvest pass step loop. State (store.state):
 *   phase: "list" | "details" | "complete"
 *   year, page, emptyStreak, oldestNonEmpty, years: {YYYY: {pages, rows, done}}
 *   rows: {detailId: listRow} (pending list rows), detailsDone
 * Returns true when complete.
 */
export async function runKennesaw({ page, store, pacer, guard, log, shouldStop }) {
  const s = store.state;
  s.phase ??= "list";
  s.year ??= new Date().getUTCFullYear();
  s.page ??= 0;
  s.emptyStreak ??= 0;
  s.years ??= {};
  s.rows ??= {};
  s.detailsDone ??= 0;
  const step = async (fn) => {
    await pacer.wait();
    const out = await guard.run(fn);
    pacer.ok();
    return out;
  };

  while (s.phase === "list") {
    if (shouldStop()) return false;
    if (s.year < FLOOR_YEAR || s.emptyStreak >= EMPTY_YEARS_STOP) {
      s.phase = "details";
      s.historyBoundary = s.oldestNonEmpty ?? null;
      store.save();
      log("kennesaw_list_done", { years: s.years, rows: Object.keys(s.rows).length });
      break;
    }
    const year = String(s.year);
    const targetPage = s.page + 1;
    // Fresh search for page 1, and on resume to get a live token for the pager links.
    let result = await step(() => search(page, year, { log }));
    let guardHops = 0;
    while (result.page < targetPage) {
      if (shouldStop()) return false;
      // Jump through the pager toward the target page (links visible in the window).
      const sel = await page.evaluate((t) => {
        const links = [...document.querySelectorAll("#cc-paginate a[aria-label^='Page ']")].map((a) => Number(a.getAttribute("aria-label").slice(5)));
        const best = links.filter((n) => n <= t).sort((a, b) => b - a)[0];
        return best ? `#cc-paginate a[aria-label='Page ${best}']` : null;
      }, targetPage);
      if (!sel || ++guardHops > 40) throw new Error(`kennesaw: cannot reach page ${targetPage} of ${year}`);
      result = await step(() => clickAndSettle(page, sel, { log }));
    }
    for (;;) {
      if (shouldStop()) return false;
      const listProvenance = {
        url: `${BASE}?searchField=permitnum_id&search=${encodeURIComponent(year)}&page=${result.page}`,
        method: "GET",
        note: "result page of a Permit # search; the live request also carries the browser's g-recaptcha-response token (not stored)",
      };
      let added = 0;
      for (const row of result.rows) {
        if (!s.rows[row.detailId] && !s.done?.[row.detailId]) added += 1;
        s.rows[row.detailId] ??= { ...row, listProvenance, year };
      }
      const y = (s.years[year] ??= { pages: 0, rows: 0, lastPage: null });
      y.pages = Math.max(y.pages, result.page);
      y.rows += result.rows.length;
      y.lastPage = result.lastPage;
      s.page = result.page;
      if (result.page === 1) store.writeRaw(`list/${year}-p1.html`, redact(await page.content()));
      log("kennesaw_list_page", { year, page: result.page, lastPage: result.lastPage, rows: result.rows.length, added, pending: Object.keys(s.rows).length });
      store.save();
      if (result.rows.length === 0 && result.page === 1) {
        s.emptyStreak += 1;
        break;
      }
      if (result.rows.length > 0) {
        s.emptyStreak = 0;
        s.oldestNonEmpty = Math.min(s.oldestNonEmpty ?? 9999, Number(year));
      }
      if (!result.hasNext) break;
      const before = result.page;
      result = await step(() => clickAndSettle(page, "#cc-paginate a[rel='next']", { log }));
      if (result.page === before || (result.rows.length === 0 && before < (y.lastPage ?? 0))) {
        // The pager link stopped working (stale token): re-search and resume at this page.
        log("kennesaw_pager_stale", { year, page: before });
        result = null;
        break;
      }
    }
    if (result === null) continue; // re-search same year, resume after s.page
    s.years[year].done = true;
    s.year -= 1;
    s.page = 0;
    store.save();
  }

  if (s.phase === "details") {
    s.done ??= {};
    const ids = Object.keys(s.rows).sort((a, b) => String(s.rows[b].permitNumber).localeCompare(String(s.rows[a].permitNumber)));
    for (const id of ids) {
      if (shouldStop()) return false;
      const row = s.rows[id];
      const detail = await step(() => fetchDetail(page, row.detailUrl, { log }));
      const record = toSourceRecord(row, detail, { listProvenance: row.listProvenance, harvestedAt: new Date().toISOString() });
      store.appendRecords([record]);
      s.done[id] = row.permitNumber ?? true;
      delete s.rows[id];
      s.detailsDone += 1;
      if (s.detailsDone % 25 === 0 || s.detailsDone <= 3) log("kennesaw_detail", { done: s.detailsDone, pending: Object.keys(s.rows).length, permit: record.permitNumber, parcel: record.parcelPrinted });
      store.save();
    }
    s.phase = "complete";
    s.completedAt = new Date().toISOString();
    store.save();
    log("kennesaw_complete", { records: s.detailsDone });
  }
  return s.phase === "complete";
}

