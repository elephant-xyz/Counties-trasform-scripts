/**
 * Unincorporated Clark County (Accela ACA, agency CLARKCO): per-parcel permit list capture
 * by APN over plain HTTP WebForms postbacks. Open/anonymous pages only.
 *
 * Politeness: one session, one request at a time, at least MIN_INTERVAL_MS apart
 * (30 s = 2 requests/min; 429s came at 10.5 s and at 15 s spacing). Any HTTP 429 / Cloudflare 1015 stops all
 * traffic for max(Retry-After, 600 s), then doubles the interval for the next 30 minutes.
 * No CAPTCHA handling, no login, no proxies.
 *
 * Per APN: 1 search request. When the parcel has more than 10 records the grid's own
 * "Download results" is used (async postback + Export2CSV.ashx), 2 more requests, which
 * returns every row of the result (Accela caps a search at 100; capped parcels are flagged).
 * Raw: the permit-grid container HTML (gzip) plus a receipt of the full response
 * (status, bytes, sha256); the CSV body is kept verbatim.
 */
import { createHash } from "node:crypto";

const BASE = "https://aca-prod.accela.com/CLARKCO";
const SEARCH_URL = `${BASE}/Cap/CapHome.aspx?module=Building&TabName=Building`;
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const MIN_INTERVAL_MS = Number(process.env.CLARKCO_MIN_INTERVAL_MS ?? 30_000);
const P = "ctl00$PlaceHolderMain$generalSearchForm$";
const EXPORT_TARGET = "ctl00$PlaceHolderMain$dgvPermitList$gdvPermitList$gdvPermitListtop4btnExport";

const sha256 = (b) => createHash("sha256").update(b).digest("hex");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const unescape = (s) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ");

/* ---------- process-wide limiter (single lane) ---------- */
const limiter = { next: 0, slowUntil: 0, stats: { requests: 0, http429: 0, cooldownMs: 0 } };
async function paced() {
  const interval = Date.now() < limiter.slowUntil ? MIN_INTERVAL_MS * 2 : MIN_INTERVAL_MS;
  const wait = limiter.next - Date.now();
  if (wait > 0) await sleep(wait);
  limiter.next = Date.now() + interval;
}
async function cooldown(retryAfterSec) {
  const ms = Math.max(600_000, (Number(retryAfterSec) || 0) * 1000);
  limiter.stats.http429 += 1;
  limiter.stats.cooldownMs += ms;
  limiter.next = Date.now() + ms;
  limiter.slowUntil = Date.now() + ms + 30 * 60_000;
  await sleep(ms);
}
export function limiterStats() {
  return { ...limiter.stats };
}

/* ---------- tiny cookie jar ---------- */
class Jar {
  constructor() { this.c = new Map(); }
  take(res) {
    for (const line of res.headers.getSetCookie?.() ?? []) {
      const [pair] = line.split(";");
      const i = pair.indexOf("=");
      if (i > 0) this.c.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
    }
  }
  header() { return [...this.c].map(([k, v]) => `${k}=${v}`).join("; "); }
}

export class RateLimited extends Error {}

async function request(session, { method = "GET", url, body = null, headers = {}, stats }) {
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    await paced();
    limiter.stats.requests += 1;
    stats.requests += 1;
    const started = Date.now();
    let res;
    try {
      res = await fetch(url, {
        method,
        redirect: "manual",
        headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml,*/*", cookie: session.jar.header(), ...headers },
        body,
        signal: AbortSignal.timeout(90_000),
      });
    } catch (error) {
      stats.networkErrors += 1;
      if (attempt === 4) throw error;
      await sleep(15_000 * attempt);
      continue;
    }
    session.jar.take(res);
    const buf = Buffer.from(await res.arrayBuffer());
    if (res.status === 429 || /error code: 1015/.test(buf.subarray(0, 200).toString())) {
      stats.http429 += 1;
      await cooldown(res.headers.get("retry-after"));
      continue;
    }
    if (res.status >= 500) {
      stats.http5xx += 1;
      if (attempt === 4) throw new Error(`HTTP ${res.status} ${url}`);
      await sleep(30_000 * attempt);
      continue;
    }
    return { status: res.status, location: res.headers.get("location"), buf, text: buf.toString("utf8"), elapsedMs: Date.now() - started, fetchedAt: new Date(started).toISOString(), contentType: res.headers.get("content-type") };
  }
  throw new RateLimited(`still rate limited after cooldowns: ${url}`);
}

function formFields(html) {
  const f = {};
  for (const m of html.matchAll(/<input[^>]*>/g)) {
    const t = m[0];
    const n = t.match(/name="([^"]+)"/);
    if (!n) continue;
    const ty = (t.match(/type="([^"]+)"/)?.[1] ?? "text").toLowerCase();
    if (["submit", "button", "image"].includes(ty)) continue;
    if (["checkbox", "radio"].includes(ty) && !/checked/.test(t)) continue;
    f[unescape(n[1])] = unescape(t.match(/value="([^"]*)"/)?.[1] ?? "");
  }
  for (const m of html.matchAll(/<select[^>]*name="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)) {
    const s = m[2].match(/<option[^>]*selected[^>]*value="([^"]*)"/) ?? m[2].match(/<option[^>]*value="([^"]*)"/);
    f[unescape(m[1])] = s ? unescape(s[1]) : "";
  }
  delete f.txtSearchCondition;
  return f;
}

export function newSession() {
  return { jar: new Jar(), formHtml: null, searches: 0 };
}

async function ensureForm(session, stats) {
  if (session.formHtml && session.searches < 300) return;
  session.jar = new Jar();
  const r = await request(session, { url: SEARCH_URL, stats });
  if (r.status !== 200) throw new Error(`ACA home HTTP ${r.status}`);
  session.formHtml = r.text;
  session.searches = 0;
}

const postHeaders = { "content-type": "application/x-www-form-urlencoded", origin: "https://aca-prod.accela.com", referer: SEARCH_URL };

/** Parse the permit grid rows on a result page (Date, number, type, description, project, status, notes). */
export function parseGrid(html) {
  const start = html.indexOf('id="ctl00_PlaceHolderMain_dgvPermitList_updatePanel"');
  let grid = "";
  if (start >= 0) {
    // The permit grid container runs until the next main-placeholder control outside it.
    const re = /id="ctl00_PlaceHolderMain_(?!dgvPermitList)[A-Za-z0-9_]+"/g;
    re.lastIndex = start + 60;
    const next = re.exec(html);
    grid = html.slice(start, next ? next.index : start + 200_000);
  }
  const showing = html.match(/Showing\s+(\d+)-(\d+)\s+of\s+(\d+\+?)/);
  const rows = [];
  for (const m of grid.matchAll(/<tr[^>]*class="[^"]*ACA_TabRow_(?:Odd|Even)[^"]*"[^>]*>([\s\S]*?)<\/tr>/g)) {
    const cells = [...m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => unescape(c[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()));
    const href = m[1].match(/href="([^"]*CapDetail\.aspx[^"]*)"/)?.[1];
    rows.push({ cells, detailHref: href ? unescape(href) : null });
  }
  const noResults = /No records found|returned no results/i.test(html);
  return { gridHtml: grid, total: showing ? showing[3] : noResults ? "0" : null, rows };
}

export function parseCsv(text) {
  const out = [];
  let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i += 1; } else if (ch === '"') q = false; else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n") { row.push(cell); out.push(row); row = []; cell = ""; }
    else if (ch !== "\r") cell += ch;
  }
  if (cell || row.length) { row.push(cell); out.push(row); }
  return out;
}

/** List the general-search dropdowns (name -> option values/labels) from the cached form. */
export async function searchFormOptions(session, stats) {
  await ensureForm(session, stats);
  const out = {};
  for (const m of session.formHtml.matchAll(/<select[^>]*name="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)) {
    out[unescape(m[1])] = [...m[2].matchAll(/<option[^>]*value="([^"]*)"[^>]*>([^<]*)</g)].map((o) => ({ value: unescape(o[1]), label: unescape(o[2]).trim() }));
  }
  return out;
}

/** Date-window search (MM/DD/YYYY, inclusive), optionally one permit type; same capture as harvestParcel. */
export async function harvestWindow(session, { start, end, permitTypeField = null, permitType = "" }, stats) {
  return harvestParcel(session, "", stats, { start, end, permitTypeField, permitType });
}

/** Search one APN; returns raw receipts, grid rows and (when >10) the export CSV. */
export async function harvestParcel(session, apn, stats, win = null) {
  await ensureForm(session, stats);
  const f = formFields(session.formHtml);
  if (win?.permitTypeField) f[win.permitTypeField] = win.permitType ?? "";
  Object.assign(f, {
    [`${P}txtGSStartDate`]: win?.start ?? "", [`${P}txtGSEndDate`]: win?.end ?? "", [`${P}txtGSPermitNumber`]: "", [`${P}txtGSParcelNo`]: apn,
    Submit: "Submit", "ctl00$PlaceHolderMain$addForMyPermits$txtDesc": "", __EVENTTARGET: "ctl00$PlaceHolderMain$btnNewSearch", __EVENTARGUMENT: "",
  });
  const searchBody = new URLSearchParams(f).toString();
  const r = await request(session, { method: "POST", url: SEARCH_URL, body: searchBody, headers: postHeaders, stats });
  session.searches += 1;
  if (r.status === 302 && /CapDetail\.aspx/i.test(r.location ?? "")) {
    // Exactly one permit on this parcel: ACA redirects straight to its detail page.
    session.searches += 1;
    session.formHtml = null; // the search form must be re-fetched after leaving it
    const detailUrl = new URL(r.location, SEARCH_URL).toString();
    const d = await request(session, { url: detailUrl, headers: { referer: SEARCH_URL }, stats });
    const q = new URL(detailUrl).searchParams;
    const capId = [q.get("capID1"), q.get("capID2"), q.get("capID3")].join("-");
    const recordNo = d.text.match(/id="ctl00_PlaceHolderMain_lblPermitNumber"[^>]*>([^<]+)</)?.[1]?.trim() ?? null;
    return {
      apn, total: "1", capped: false, singleRedirect: true, gridRows: [], gridHtml: null, csv: null,
      detail: { url: detailUrl, capId, recordNumber: recordNo, status: d.status, html: d.status === 200 ? d.text : null },
      receipts: [
        { request: { method: "POST", url: SEARCH_URL, form: { [`${P}txtGSParcelNo`]: apn, __EVENTTARGET: "ctl00$PlaceHolderMain$btnNewSearch" } }, response: { status: r.status, location: r.location, bytes: r.buf.length, sha256: sha256(r.buf) }, fetchedAt: r.fetchedAt },
        { request: { method: "GET", url: detailUrl }, response: { status: d.status, bytes: d.buf.length, sha256: sha256(d.buf), contentType: d.contentType, elapsedMs: d.elapsedMs }, fetchedAt: d.fetchedAt },
      ],
      permits: 1,
    };
  }
  if (r.status !== 200) {
    session.formHtml = null; // session expired or form rejected: rebuild next time
    throw new Error(`ACA search HTTP ${r.status} ${r.location ?? ""}`.trim());
  }
  session.formHtml = r.text;
  const grid = parseGrid(r.text);
  const receipt = {
    request: { method: "POST", url: SEARCH_URL, form: { [`${P}txtGSParcelNo`]: apn, ...(win ? { [`${P}txtGSStartDate`]: win.start, [`${P}txtGSEndDate`]: win.end, ...(win.permitTypeField ? { [win.permitTypeField]: win.permitType } : {}) } : {}), __EVENTTARGET: "ctl00$PlaceHolderMain$btnNewSearch" } },
    response: { status: r.status, bytes: r.buf.length, sha256: sha256(r.buf), contentType: r.contentType, elapsedMs: r.elapsedMs },
    fetchedAt: r.fetchedAt,
  };
  const result = { apn, total: grid.total, capped: grid.total === "100+", gridRows: grid.rows, gridHtml: grid.gridHtml, receipts: [receipt], csv: null };
  const n = grid.total === "100+" ? 101 : Number(grid.total ?? 0);
  if (n > 10) {
    const ef = formFields(r.text);
    delete ef.Submit;
    Object.assign(ef, { "ctl00$ScriptManager1": `ctl00$PlaceHolderMain$dgvPermitList$updatePanel|${EXPORT_TARGET}`, __EVENTTARGET: EXPORT_TARGET, __EVENTARGUMENT: "", __ASYNCPOST: "true" });
    const ex = await request(session, { method: "POST", url: SEARCH_URL, body: new URLSearchParams(ef).toString(), headers: { ...postHeaders, "content-type": "application/x-www-form-urlencoded; charset=UTF-8", "x-microsoftajax": "Delta=true", "x-requested-with": "XMLHttpRequest" }, stats });
    result.receipts.push({ request: { method: "POST", url: SEARCH_URL, form: { __EVENTTARGET: EXPORT_TARGET, __ASYNCPOST: "true" } }, response: { status: ex.status, bytes: ex.buf.length, sha256: sha256(ex.buf) }, fetchedAt: ex.fetchedAt });
    const d = new Date();
    const csvUrl = `${BASE}/Export2CSV.ashx?flag=${d.getSeconds()}${d.getMinutes()}`;
    const csv = await request(session, { url: csvUrl, headers: { referer: SEARCH_URL }, stats });
    result.receipts.push({ request: { method: "GET", url: `${BASE}/Export2CSV.ashx` }, response: { status: csv.status, bytes: csv.buf.length, sha256: sha256(csv.buf), contentType: csv.contentType }, fetchedAt: csv.fetchedAt });
    if (csv.status === 200 && /text\/csv/.test(csv.contentType ?? "")) {
      result.csv = csv.text;
      const rows = parseCsv(csv.text).filter((x) => x.length > 1);
      result.csvRows = Math.max(0, rows.length - 1);
    } else {
      result.csvError = `export HTTP ${csv.status} ${csv.contentType}`;
    }
  }
  result.permits = result.csv ? result.csvRows : grid.rows.length;
  return result;
}

/* ---------- address collection (grid pages; detail page on a single-result redirect) ---------- */
const textOf = (h) => unescape(String(h ?? "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
function gridRowsToAddressRows(rows) {
  return rows.map((g) => {
    const c = g.cells;
    const permitNumber = c.find((x) => /^[A-Z0-9]{2,}-?[A-Z0-9-]*\d/.test(x) && !/\//.test(x) && x.length <= 24) ?? null;
    const address = c.find((x) => /,\s*NV\s+\d{5}/.test(x)) ?? null;
    return { permitNumber, date: c.find((x) => /^\d\d\/\d\d\/\d{4}$/.test(x)) ?? null, permitType: c[3] ?? null, address, cells: c, detailHref: g.detailHref, source: "grid" };
  });
}
export function parseDetailAddress(html) {
  const permitNumber = html.match(/id="ctl00_PlaceHolderMain_lblPermitNumber"[^>]*>([^<]+)</)?.[1]?.trim() ?? null;
  const parcelPrinted = html.match(/Parcel Number:\s*([0-9-]{11,16})/)?.[1] ?? null;
  const i = html.indexOf('id="divWorkLocationInfo"');
  const loc = i >= 0 ? textOf(html.slice(i, i + 1500).split(/<script/i)[0]).replace(/^id="divWorkLocationInfo">\s*/, "").replace(/\s*\*\s*$/, "") : null;
  return { permitNumber, parcelPrinted, workLocation: loc || null };
}
/** "Showing a-b of N[+]" on a grid page -> { from, to, total, more } (null when absent). */
export function parseShowing(html) {
  const m = html.match(/Showing\s+(\d+)-(\d+)\s+of\s+(\d+)(\+?)/);
  return m ? { from: Number(m[1]), to: Number(m[2]), total: Number(m[3]), more: m[4] === "+" } : null;
}

/**
 * Forward pager targets on a grid page: `next` ("Next >") and `more` (the "..." link after the
 * selected page, which loads the next block of 100 results; tested 2026-11-30 on 11/20/2026:
 * page 10 "Showing 91-100 of 100+" -> "..." -> "Showing 101-110 of 158", page 11).
 */
export function pagerTargets(html) {
  const i = html.indexOf('class="aca_pagination"');
  const pager = i >= 0 ? html.slice(i, i + 8000).split("</table>")[0] : "";
  const sel = pager.indexOf("SelectedPageButton");
  let more = null;
  for (const m of pager.matchAll(/<a[^>]*title="Click here to show more pages\."[^>]*href="javascript:__doPostBack\(&#39;([^&]+)&#39;/g)) {
    if (sel >= 0 && m.index > sel) more = m[1];
  }
  const next = pager.match(/__doPostBack\(&#39;([^&]+)&#39;,&#39;&#39;\)"[^>]*>Next &gt;/)?.[1] ?? null;
  const selected = Number(pager.match(/SelectedPageButton[^>]*>(\d+)</)?.[1] ?? NaN);
  return { next, more, selected: Number.isFinite(selected) ? selected : null };
}

/**
 * One search unit (date window, optionally one permit type) with up to `pages` grid pages.
 * The grid shows 10 rows per page; "Next" pages through the first 100 results only.
 * With `beyondCap` (addresses-v2 whole-day units) the pager continues past result 100 through
 * the "..." link at every 10th page and keeps paging while a forward link exists (up to
 * `pages + 5` pages). Every page must advance: the "Showing" range continues exactly where the
 * previous page ended, the selected page number increases by one, and no permit repeats in the
 * unit. Any anomaly stops the unit and is recorded in `pagerFailed`; `incomplete` flags a unit
 * whose collected rows fall short of the final total.
 */
export async function harvestGridUnit(session, { start, end, permitTypeField = null, permitType = "", pages = 10, beyondCap = false }, stats) {
  await ensureForm(session, stats);
  const f = formFields(session.formHtml);
  if (permitTypeField) f[permitTypeField] = permitType;
  Object.assign(f, { [`${P}txtGSStartDate`]: start, [`${P}txtGSEndDate`]: end, [`${P}txtGSPermitNumber`]: "", [`${P}txtGSParcelNo`]: "", Submit: "Submit", "ctl00$PlaceHolderMain$addForMyPermits$txtDesc": "", __EVENTTARGET: "ctl00$PlaceHolderMain$btnNewSearch", __EVENTARGUMENT: "" });
  const reqForm = { [`${P}txtGSStartDate`]: start, [`${P}txtGSEndDate`]: end, ...(permitTypeField ? { [permitTypeField]: permitType } : {}) };
  const r = await request(session, { method: "POST", url: SEARCH_URL, body: new URLSearchParams(f).toString(), headers: postHeaders, stats });
  session.searches += 1;
  const receipts = [{ request: { method: "POST", url: SEARCH_URL, form: reqForm }, response: { status: r.status, location: r.location ?? null, bytes: r.buf.length, sha256: sha256(r.buf) }, fetchedAt: r.fetchedAt }];
  if (r.status === 302 && /CapDetail\.aspx/i.test(r.location ?? "")) {
    session.formHtml = null;
    const url = new URL(r.location, SEARCH_URL).toString();
    const d = await request(session, { url, headers: { referer: SEARCH_URL }, stats });
    receipts.push({ request: { method: "GET", url }, response: { status: d.status, bytes: d.buf.length, sha256: sha256(d.buf) }, fetchedAt: d.fetchedAt });
    const p = d.status === 200 ? parseDetailAddress(d.text) : {};
    return { unit: { start, end, permitType }, total: "1", rows: [{ ...p, address: p.workLocation ?? null, source: "detail", detailUrl: url }], pagesHtml: [], detailHtml: d.status === 200 ? d.text : null, receipts };
  }
  if (r.status !== 200) { session.formHtml = null; throw new Error(`ACA search HTTP ${r.status} ${r.location ?? ""}`.trim()); }
  let html = r.text;
  const first = parseGrid(html);
  const rows = gridRowsToAddressRows(first.rows);
  const pagesHtml = [first.gridHtml];
  if (beyondCap) return pageBeyondCap(session, { html, first, rows, pagesHtml, receipts, reqForm, start, end, permitType, pages }, stats);
  let pagerFailed = false;
  let prevFirst = rows[0]?.permitNumber ?? null;
  for (let page = 2; page <= pages; page += 1) {
    const next = html.match(/__doPostBack\(&#39;([^&]+)&#39;,&#39;&#39;\)"[^>]*>Next &gt;/)?.[1];
    if (!next) break;
    const pf = formFields(html);
    delete pf.Submit;
    Object.assign(pf, { __EVENTTARGET: next, __EVENTARGUMENT: "" });
    const pr = await request(session, { method: "POST", url: SEARCH_URL, body: new URLSearchParams(pf).toString(), headers: postHeaders, stats });
    receipts.push({ request: { method: "POST", url: SEARCH_URL, form: { ...reqForm, __EVENTTARGET: next, page } }, response: { status: pr.status, bytes: pr.buf.length, sha256: sha256(pr.buf) }, fetchedAt: pr.fetchedAt });
    if (pr.status !== 200) { pagerFailed = `HTTP ${pr.status}`; break; }
    const g = parseGrid(pr.text);
    const got = gridRowsToAddressRows(g.rows);
    if (!got.length || got[0].permitNumber === prevFirst) { pagerFailed = "page did not advance"; break; }
    prevFirst = got[0].permitNumber;
    rows.push(...got); pagesHtml.push(g.gridHtml); html = pr.text;
  }
  session.formHtml = html;
  return { unit: { start, end, permitType }, total: first.total, rows, pagesHtml, pagerFailed, receipts };
}

const rowKey = (r) => r.permitNumber ?? r.detailHref ?? r.cells.join("|");

/** addresses-v2 paging: Next within a block of 10 pages, "..." to the next block, strict advance checks. */
async function pageBeyondCap(session, { html, first, rows, pagesHtml, receipts, reqForm, start, end, permitType, pages }, stats) {
  const maxPages = pages + 5;
  const seen = new Set();
  let pagerFailed = false;
  let show = parseShowing(html);
  let selected = pagerTargets(html).selected ?? 1;
  const dupes = rows.filter((r) => { const k = rowKey(r); if (seen.has(k)) return true; seen.add(k); return false; });
  if (dupes.length) pagerFailed = `repeated permit on page 1: ${rowKey(dupes[0])}`;
  else if (show && (show.from !== 1 || show.to - show.from + 1 !== rows.length)) pagerFailed = `page 1 range ${show.from}-${show.to} with ${rows.length} rows`;
  let page = 1;
  while (!pagerFailed) {
    const t = pagerTargets(html);
    const target = selected % 10 === 0 && t.more ? t.more : t.next;
    if (!target) break;
    if (page >= maxPages) { pagerFailed = `page budget ${maxPages} exhausted with more pages left`; break; }
    page += 1;
    const pf = formFields(html);
    delete pf.Submit;
    Object.assign(pf, { __EVENTTARGET: target, __EVENTARGUMENT: "" });
    const pr = await request(session, { method: "POST", url: SEARCH_URL, body: new URLSearchParams(pf).toString(), headers: postHeaders, stats });
    receipts.push({ request: { method: "POST", url: SEARCH_URL, form: { ...reqForm, __EVENTTARGET: target, page, via: target === t.more ? "more" : "next" } }, response: { status: pr.status, bytes: pr.buf.length, sha256: sha256(pr.buf) }, fetchedAt: pr.fetchedAt });
    if (pr.status !== 200) { pagerFailed = `HTTP ${pr.status} on page ${page}`; break; }
    const g = parseGrid(pr.text);
    const got = gridRowsToAddressRows(g.rows);
    const s2 = parseShowing(pr.text);
    const sel2 = pagerTargets(pr.text).selected;
    if (!got.length) { pagerFailed = `page ${page} returned no rows`; break; }
    if (sel2 !== selected + 1) { pagerFailed = `page ${page}: selected page ${sel2} after ${selected}`; break; }
    if (show && s2 && (s2.from !== show.to + 1 || s2.to - s2.from + 1 !== got.length)) { pagerFailed = `page ${page}: range ${s2.from}-${s2.to} after ${show.from}-${show.to} with ${got.length} rows`; break; }
    if (!s2) { pagerFailed = `page ${page}: no Showing range`; break; }
    const rep = got.find((r) => seen.has(rowKey(r)));
    if (rep) { pagerFailed = `page ${page}: repeated permit ${rowKey(rep)}`; break; }
    for (const r of got) seen.add(rowKey(r));
    rows.push(...got); pagesHtml.push(g.gridHtml); html = pr.text; show = s2; selected = sel2;
  }
  session.formHtml = html;
  const total = show ? `${show.total}${show.more ? "+" : ""}` : first.total;
  const incomplete = !!show && (show.more || rows.length < show.total);
  return { unit: { start, end, permitType }, total, rows, pagesHtml, pagerFailed, incomplete, receipts };
}

/** GET one permit detail page (paced, same limiter); returns status, text and sha256. */
export async function fetchDetail(session, url, stats) {
  const d = await request(session, { url, headers: { referer: SEARCH_URL }, stats });
  return { status: d.status, text: d.text, sha256: sha256(d.buf), bytes: d.buf.length, fetchedAt: d.fetchedAt };
}
