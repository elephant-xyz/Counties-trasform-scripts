/**
 * Cobb County Accela Citizen Access (COBBCO), Building module.
 *
 * Route (logged in with the registered account; "Search my buildings only"
 * unchecked): General Search by Start/End Date, 10 rows per page, paged with
 * the grid's "Next >" postback. COBBCO exposes no "Download results" link in
 * any module (checked 2026-11-28: grid header has only "Add to collection" /
 * "Add to cart"), and the page size is fixed at 10, so the list costs one
 * request per 10 records whatever the window size. Counts above 100 show as
 * "100+" until paged (lazy count, no hard cap).
 *
 * Phase 1 (list): windows walk backward from today to FLOOR_DATE. Window
 * length adapts (7-31 days, aiming at ~250 rows = ~25 pages) so sparse years
 * do not pay one search per week. Each window is re-run whole if
 * interrupted (records dedupe by capID). The old "stop after 52 empty weeks"
 * rule is gone (it would have stopped right, but only after a year of empty
 * searches): the oldest Building record is 2005-01-03 and nothing exists
 * 1900-2004 (probes 2026-11-28); the walk ends with one 1995-01-01..2005-01-02
 * search as a check.
 *
 * Details (2026-11-30): interleaved with the list through the SAME pacer,
 * COBB_ACCELA_INTERLEAVE=list:detail ops (default 1:1; "off" = list first).
 * One request per op, >= 40 s + 0-5 s jitter apart whatever its kind; no
 * second tab or stream. While the list pages, a detail loads in a hidden
 * same-origin iframe of the list tab, so the results grid (and its "Next"
 * postback state) stays put; a challenge or lost session in the frame
 * restarts the list window from its search (as any block does). Queue:
 * records without details, newest application date first; records that
 * already have details and temporary ACA drafts (TMP, no CapDetail link) are
 * skipped. v1 re-parsed records missing inspections are refetched after the
 * list phase, when the remaining details run in the main frame.
 *
 * Pacing (2026-12-01): a detail costs DETAIL_PACER_SLOTS = 2 pacer slots
 * (its GET + the page's inspection POST), so the op after a detail waits
 * >= 2 x 40 s (+ jitter); the 1:1 ratio and the 40 s floor are unchanged.
 * That brings the page-request rate back to the list-only level (~84/h)
 * that ran 22 h clean; interleaving at 1 slot made it ~130/h and ended in a
 * maintenance/error streak on 2026-11-30.
 *
 * Soft blocks (2026-12-01): an HTTP 200 page that is an Accela error page
 * (Error.aspx / "An error has occurred"), a maintenance page, a login
 * redirect that a re-login did not fix, or a page without the expected
 * search / grid / detail elements throws SoftBlockError: 15-min back-off,
 * pacer reset, pause + notification (with the page title) after 3 in a row.
 * Such a detail no longer counts as a detail failure of that record.
 *
 * Detail: CapDetail for every record (all years). The detail GET triggers the
 * page's own inspection-list postback; we wait for it (no extra request) and
 * keep upcoming inspections and page 1 of completed ones (the grid pages 5
 * at a time; the count is kept and `inspectionsTruncated` flags the rest).
 * The collapsed "View Additional Licensed Professionals" list is parsed too.
 * Processing status (workflow), fees and related records each need their own
 * PageMethods call and are off by default (DETAIL_EXTRAS).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

import { classifyPage, ensureClear, HardBlockError, OutageError, PortalPausedError, SoftBlockError } from "../permit-challenge.mjs";
import { addDays, fmtUs, money, sleep, text, usDate } from "./common.mjs";
import { readAccelaCredentials } from "../accela-credentials.mjs";

export const ACCELA_ROUTE = {
  portal: "accela",
  jurisdictionKey: "cobb-unincorporated",
  sourceSystem: "cobb_county_accela_permits",
  adapterKey: "accela-browser",
  detailFingerprintVersion: "accela-cobb-browser-v2",
  route: "ACA Building General Search by date range (logged in), list paging + CapDetail (with its inspection-list postback)",
  detailScope: "CapDetail for all records 1995-01-01 onward (2026-11-28; was 2021+ only), newest application date first, interleaved 1:1 with the list through the same pacer since 2026-11-30 (was: after the list phase); inspections from the page's own inspection postback; v1 details (2026-11-27/28) re-parsed offline from saved HTML for owner/applicant/work location",
};

const BASE = "https://aca-prod.accela.com/COBBCO";
const SEARCH_URL = `${BASE}/Cap/CapHome.aspx?module=Building&TabName=Building`;
const GRID = "#ctl00_PlaceHolderMain_dgvPermitList_gdvPermitList";
const F = "ctl00_PlaceHolderMain_generalSearchForm_";
// Adaptive list window: 7..31 days, sized for ~TARGET_ROWS rows (~25 pages) so a
// block mid-window (window restarts from page 1) wastes at most ~25 ops.
export const WINDOW_MIN_DAYS = 7;
export const WINDOW_MAX_DAYS = 31;
const TARGET_ROWS = 250;
// Probes 2026-11-28: 1900-01-01..1994-12-31 and every year 1995-2004 return 0
// Building records; the oldest is 2005-01-03 (2005-000002, 49 records that
// day; legacy records carry capID1 like 06HST). Below OLDEST_KNOWN the walk
// does one search down to the floor instead of ~120 empty windows.
export const FLOOR_DATE = "1995-01-01";
export const OLDEST_KNOWN = "2005-01-03";
// Detail scope (2026-11-28): every record, newest first, after the list phase.
export const DETAIL_FROM = FLOOR_DATE;
const DETAIL_MAX_FAILURES = 3;
// A detail = GET CapDetail + the page's own inspection-list POST: 2 pacer slots,
// so the next op (list or detail) waits >= 2 x the gap (2026-12-01).
export const DETAIL_PACER_SLOTS = 2;
// Session lost again within this long after a re-login = soft block, not another login.
const RELOGIN_SOFT_BLOCK_MS = 30 * 60_000;

// Expected elements per Accela page kind; missing on a 200 page = soft block.
const EXPECT = {
  search: [`#${F}txtGSStartDate`, `#${F}txtGSEndDate`, "#ctl00_PlaceHolderMain_btnNewSearch"],
  grid: [GRID],
  // CapDetail chrome present on every record page (even one we cannot parse).
  detail: ["#ctl00_PlaceHolderMain_lblPermitNumber", "#ctl00_PlaceHolderMain_lblPermitType", "#tab-record_detail"],
};
const EXPECT_ANY = { search: false, grid: false, detail: true }; // detail: any one of them

/**
 * Classify a loaded Accela page (or frame) that classifyPage() called clear.
 * Returns null when it is the expected page, else { reason, title, url }.
 * Pure on its input so it can be unit-tested: probe = { url, title, text, has: [bool] }.
 */
export function accelaSoftBlockReason(probe, expect) {
  const { url = "", title = "", text: body = "", has = [] } = probe ?? {};
  const err = /An error has occurred\.?\s*\n?\s*([^\n]*)/i.exec(body);
  if (/\/Error\.aspx/i.test(url) || err) {
    return { reason: `accela error page${err?.[1]?.trim() ? `: ${err[1].trim().slice(0, 120)}` : ""}${/maintenance/i.test(body) ? " (maintenance notice)" : ""}`, title, url };
  }
  if (/\/Login\.aspx/i.test(url) || /This feature requires registration and\/or login/i.test(body)) {
    return { reason: "login redirect", title, url };
  }
  const ok = EXPECT_ANY[expect] ? has.some(Boolean) : has.every(Boolean);
  if (ok) return null;
  if (/maintenance|temporarily unavailable|scheduled outage|currently unavailable/i.test(body)) {
    return { reason: `maintenance page (no ${expect} elements)`, title, url };
  }
  return { reason: `expected ${expect} elements missing`, title, url };
}

async function probeAccela(target, expect) {
  return target.evaluate((sel) => ({
    url: location.href,
    title: document.title || "",
    text: (document.body?.innerText || "").slice(0, 6000),
    has: sel.map((q) => !!document.querySelector(q)),
  }), EXPECT[expect]);
}
// Optional per-record extras, each one more paced request per record:
//   workflow -> PageMethods.GetProcessingData (processing status / task dates)
// Off by default (doubles the detail phase); enable with
// COBB_ACCELA_DETAIL_EXTRAS=workflow.
export const DETAIL_EXTRAS = new Set(String(process.env.COBB_ACCELA_DETAIL_EXTRAS ?? "").split(",").map((x) => x.trim()).filter(Boolean));

/**
 * List:detail op ratio from COBB_ACCELA_INTERLEAVE ("1:1" default, "2:1",
 * "1:3", "off"/"0" = details only after the list phase).
 */
export function parseInterleave(value) {
  const v = String(value ?? "1:1").trim().toLowerCase();
  if (!v || v === "off" || v === "0" || v === "none") return null;
  const m = /^(\d+)\s*:\s*(\d+)$/.exec(v);
  if (!m || Number(m[1]) < 1 || Number(m[2]) < 1) throw new Error(`COBB_ACCELA_INTERLEAVE must be list:detail like 1:1, got "${value}"`);
  return { list: Number(m[1]), detail: Number(m[2]) };
}
export const INTERLEAVE = parseInterleave(process.env.COBB_ACCELA_INTERLEAVE ?? "1:1");

/**
 * Interleave counter: after every `list` list ops, `detail` detail ops are
 * due (when the queue has any). Only the order is decided here; the shared
 * pacer spaces every op.
 */
export class Interleaver {
  constructor(ratio) {
    this.ratio = ratio;
    this.listSince = ratio ? ratio.list : 0; // a (re)start may lead with details
  }

  /** Detail ops to run before the next list op. */
  due() {
    if (!this.ratio || this.listSince < this.ratio.list) return 0;
    this.listSince = 0;
    return this.ratio.detail;
  }

  listDone() {
    this.listSince += 1;
  }
}

/**
 * Request trim (2026-12-01). A CapDetail load fires ~11 accela.com document /
 * XHR requests (measured over CDP on the live tab); only the GET, the
 * inspection-list postback and GetProcessingData feed what we keep. The rules
 * below are answered locally (Fetch.fulfillRequest with an empty response of
 * the right shape, so page JS takes its success path) and never reach Accela:
 *   fees          POST CapDetail.aspx/DisplayFeePaid, /DisplayFeeNoPaid (fee tab)
 *   attachments   GET FileUpload/AttachmentsList.aspx (attachments iframe)
 *   planroom      GET Customization/COBBCO/Dpr/dpr.js (Digital Plan Room add-on:
 *                 an "Upload Plans" button; nothing in the page calls it)
 *   planroom-api  GET Customization/COBBCO/Dpr/Handlers/Api.ashx/.../planroom
 *                 (dpr.js's call; Cobb answers it 404)
 *   announcements GET AnnouncementService.asmx/GetAnnouncementOfSession (each
 *                 page load) and /GetAnnouncementByTimer (2-min poll on the tab)
 * Never answered locally (ACCELA_TRIM_KEEP wins over any rule): the CapDetail /
 * CapHome pages and their postbacks (list grid, paging, inspections),
 * GetProcessingData, login, the session-timeout handler and
 * api/PublicUser/AccountStatus (session), and every static script/style/image.
 * Config: COBB_ACCELA_TRIM = "off" (disable), unset/"default", or a
 * comma list of rule names (the default: all five). Interception is the Accela tab's own CDP session
 * (Fetch domain with URL patterns for these endpoints only): nothing else in
 * the tab is paused and the browser cache stays on. page.route was not used:
 * it intercepts every request of the tab and turns the HTTP cache off for it,
 * so the ~50 cached ACA scripts/styles/images would be re-fetched on every
 * detail load.
 */
const ACCELA_HOST_RE = /^aca-prod\.accela\.com$/i;
const PAGEMETHOD_EMPTY = { contentType: "application/json; charset=utf-8", body: '{"d":""}' };
export const ACCELA_TRIM_RULES = {
  fees: { methods: ["POST"], types: ["xhr", "fetch"], path: /^\/COBBCO\/Cap\/CapDetail\.aspx\/DisplayFee(?:Paid|NoPaid)$/i, globs: ["*://aca-prod.accela.com/COBBCO/Cap/CapDetail.aspx/DisplayFee*"], reply: PAGEMETHOD_EMPTY },
  attachments: { methods: ["GET"], types: ["document"], path: /^\/COBBCO\/FileUpload\/AttachmentsList\.aspx$/i, globs: ["*://aca-prod.accela.com/COBBCO/FileUpload/AttachmentsList.aspx*"], reply: { contentType: "text/html; charset=utf-8", body: "<!DOCTYPE html><html><head><title></title></head><body></body></html>" } },
  planroom: { methods: ["GET"], types: ["xhr", "fetch", "script"], path: /^\/COBBCO\/Customization\/COBBCO\/Dpr\/dpr\.js$/i, globs: ["*://aca-prod.accela.com/COBBCO/Customization/COBBCO/Dpr/dpr.js*"], reply: { contentType: "application/javascript", body: "" } },
  // Called by dpr.js (so normally gone with it); answered 404 by Cobb anyway (measured 2026-12-01).
  "planroom-api": { methods: ["GET"], types: ["xhr", "fetch"], path: /^\/COBBCO\/Customization\/COBBCO\/Dpr\/Handlers\/Api\.ashx\//i, globs: ["*://aca-prod.accela.com/COBBCO/Customization/COBBCO/Dpr/Handlers/Api.ashx/*"], reply: { contentType: "application/json; charset=utf-8", body: "[]" } },
  announcements: { methods: ["GET", "POST"], types: ["xhr", "fetch"], path: /^\/COBBCO\/WebService\/AnnouncementService\.asmx\/GetAnnouncement(?:OfSession|ByTimer)$/i, globs: ["*://aca-prod.accela.com/COBBCO/WebService/AnnouncementService.asmx/GetAnnouncement*"], reply: { contentType: "application/json; charset=utf-8", body: '{"d":null}' } },
};
export const ACCELA_TRIM_DEFAULT = ["fees", "attachments", "planroom", "planroom-api", "announcements"];
// Checked first: a request matching any of these is always sent, whatever the rules say.
export const ACCELA_TRIM_KEEP = [
  /^\/COBBCO\/Cap\/Cap(?:Detail|Home)\.aspx$/i, // record page, search page, list grid / paging / inspection postbacks
  /\/GetProcessingData$/i, // processing status (captured from the page's own response)
  /\/Login\.aspx$/i,
  /\/SessionTimeOutHandler\.ashx$/i,
  /^\/COBBCO\/api\/PublicUser\//i,
  /\.(?:js|css|axd|png|gif|jpe?g|svg|otf|woff2?|ttf)$/i, // statics (dpr.js is matched by name below the keep list on purpose: see planroom)
];

/** COBB_ACCELA_TRIM -> { enabled, rules: [name] }. */
export function parseTrimConfig(value) {
  const v = String(value ?? "default").trim().toLowerCase();
  if (["off", "0", "none", "false", "no"].includes(v)) return { enabled: false, rules: [] };
  const names = [...new Set(v.split(",").map((x) => x.trim()).filter(Boolean).flatMap((x) => (x === "default" ? ACCELA_TRIM_DEFAULT : [x])))];
  for (const n of names) if (!ACCELA_TRIM_RULES[n]) throw new Error(`COBB_ACCELA_TRIM: unknown rule "${n}" (known: ${Object.keys(ACCELA_TRIM_RULES).join(", ")}; "off" disables)`);
  return { enabled: names.length > 0, rules: names };
}
export const ACCELA_TRIM = parseTrimConfig(process.env.COBB_ACCELA_TRIM);

/**
 * Pure allow/deny for one request: the rule name to answer it locally, or
 * null to send it. req = { url, method, resourceType } (resourceType as
 * Playwright or CDP name it, any case).
 */
export function accelaTrimDecision(req, trim = ACCELA_TRIM) {
  if (!trim?.enabled) return null;
  let u;
  try {
    u = new URL(req.url);
  } catch {
    return null;
  }
  if (!ACCELA_HOST_RE.test(u.hostname)) return null;
  const method = String(req.method ?? "GET").toUpperCase();
  const type = String(req.resourceType ?? "").toLowerCase();
  for (const name of trim.rules) {
    const r = ACCELA_TRIM_RULES[name];
    if (!r.path.test(u.pathname) || !r.methods.includes(method) || !r.types.includes(type)) continue;
    // The keep list wins, except dpr.js which the planroom rule names exactly.
    if (name !== "planroom" && ACCELA_TRIM_KEEP.some((k) => k.test(u.pathname))) return null;
    return name;
  }
  return null;
}

/**
 * Answer the trim's endpoints locally on THIS tab only: a CDP session on the
 * page target with Fetch patterns for those endpoints (same-origin frames,
 * incl. the hidden detail iframe, are in the same target). Requests that only
 * match a pattern loosely are re-checked with accelaTrimDecision and continued.
 * The interception ends with the session (process exit / CDP loss).
 */
export async function installAccelaTrim(page, { log, trim = ACCELA_TRIM, stats = {} } = {}) {
  if (!trim.enabled) {
    log?.("accela_trim", { enabled: false });
    return null;
  }
  const session = await page.context().newCDPSession(page);
  session.on("Fetch.requestPaused", async (ev) => {
    const rule = accelaTrimDecision({ url: ev.request.url, method: ev.request.method, resourceType: ev.resourceType }, trim);
    try {
      if (!rule) {
        await session.send("Fetch.continueRequest", { requestId: ev.requestId });
        return;
      }
      const { contentType, body } = ACCELA_TRIM_RULES[rule].reply;
      await session.send("Fetch.fulfillRequest", {
        requestId: ev.requestId,
        responseCode: 200,
        responseHeaders: [{ name: "Content-Type", value: contentType }, { name: "Cache-Control", value: "no-store" }, { name: "X-Cobb-Harvest-Trim", value: rule }],
        body: Buffer.from(body).toString("base64"),
      });
      stats[rule] = (stats[rule] ?? 0) + 1;
    } catch {
      // Request gone (detail frame removed) or session closed: nothing to answer.
    }
  });
  await session.send("Fetch.enable", { patterns: trim.rules.flatMap((n) => ACCELA_TRIM_RULES[n].globs.map((urlPattern) => ({ urlPattern, requestStage: "Request" }))) });
  log?.("accela_trim", { enabled: true, rules: trim.rules, how: "Fetch.fulfillRequest on the Accela tab's own CDP session" });
  return session;
}

/** Temporary ACA drafts ("26TMP-062948", capID1 1TMP24 ...): no CapDetail page. */
export function isTempRecord(r) {
  return /TMP/i.test(String(r?.sourceRecordId ?? "")) || /TMP/i.test(String(r?.permitNumber ?? "")) || !r?.detailUrl;
}

// capID1 alias (after the 2-digit year) -> record group, from 1.6k fetched details.
const CAP_GROUPS = { BHM: "Residential", BLD: "Commercial", CAP: "Commercial Application", BMU: "Multi-Unit", MFI: "Multi-Family Inspections" };
// "Project Name" on Cobb ACA is usually the work label the applicant typed (HVAC,
// PLUMBING, NEW TENANT ...), sometimes a person's name. First match wins.
const WORK_RULES = [
  [/REVISION/i, "Plan Revision"],
  [/NEW TENANT/i, "New Tenant"],
  [/VACANT TENANT|WHITE BOX|SHELL/i, "Vacant Tenant"],
  [/RETAINING WALL/i, "Retaining Wall"],
  [/\bDEMO/i, "Demolition"],
  [/POOL/i, "Pool"],
  [/BASEMENT/i, "Basement Finish"],
  [/ADDITION|\bDECK|PORCH|SUNROOM|SCREEN(?:ED)? ROOM/i, "Addition"],
  [/TOWN ?HOME|TOWN ?HOUSE/i, "Townhome"],
  [/APARTMENT/i, "Apartment"],
  [/NEW HOME|SINGLE FAMILY|STICK BUILT|\bSFD\b|\bSFR\b|MODULAR|NEW RESIDEN/i, "New Home"],
  [/FREE ?STANDING/i, "Free Standing Building"],
  [/ACCESSORY|GARAGE|CARPORT|\bSHED\b|\bBARN\b|PAVILION|GAZEBO/i, "Accessory Structure"],
  [/HVAC|\bMECH|\bA\/C\b|FURNACE|HEAT PUMP|MINI ?SPLIT|\bAC (?:UNIT|REPLACE|CHANGE)/i, "HVAC"],
  [/PLUMB|REPIPE|WATER HEATER|GAS LINE|\bGAS\b|SEWER|\bWH\b/i, "Plumbing"],
  [/ELEC|GENERATOR|SOLAR|SERVICE UPGRADE|\bEV CHARG|\bAMP\b|PANEL/i, "Electrical"],
  [/RENOVAT|REMODEL|ALTERATION|INTERIOR|UPFIT|BUILD ?OUT|REPAIR|FIRE DAMAGE/i, "Renovation"],
  [/CELL TOWER|ANTENNA|TELECOM|COLLOCATION|CO-LOCATION/i, "Cell Tower"],
  [/BUSINESS LICENSE/i, "Business License"],
];

/**
 * Provisional type from the list row alone (no request): record group from the
 * capID1 alias + work label from "Project Name". permitType stays null until
 * the detail page gives the real Record Type.
 */
export function listTypeHint(row, sourceRecordId) {
  const code = (/^\d{2}([A-Z]{3})-/.exec(String(sourceRecordId ?? "")) || [])[1] ?? null;
  const group = code ? CAP_GROUPS[code] ?? null : null;
  const project = text(row?.project);
  const work = project ? WORK_RULES.find(([re]) => re.test(project))?.[1] ?? null : null;
  if (!group && !work) return null;
  return {
    group,
    work,
    label: [group, work].filter(Boolean).join(" - "),
    capCode: code,
    projectName: project,
    source: "list row: capID1 alias + 'Project Name' work label (provisional; detail Record Type supersedes)",
  };
}

/** Next list window length from the last one's size (rows over days). */
export function nextWindowDays(days, rows) {
  const want = rows > 0 ? Math.round((days * TARGET_ROWS) / rows) : WINDOW_MAX_DAYS;
  // Grow at most 2x per window so a sparse stretch running into a dense one overshoots little.
  return Math.min(WINDOW_MAX_DAYS, days * 2, Math.max(WINDOW_MIN_DAYS, want));
}

function capId(href) {
  const u = new URL(href);
  const parts = ["capID1", "capID2", "capID3"].map((k) => u.searchParams.get(k));
  return parts.every(Boolean) ? parts.join("-") : null;
}

async function isLoggedIn(page) {
  return page.evaluate(() => /\bLogout\b/.test(document.body?.innerText ?? ""));
}

async function login(page, log) {
  const { sec, acct } = readAccelaCredentials();
  const response = await page.goto(`${BASE}/Login.aspx`, { waitUntil: "domcontentloaded", timeout: 90_000 });
  await ensureClear(page, { portal: "accela", status: response?.status() ?? null, log });
  await page.waitForTimeout(4000);
  if (await isLoggedIn(page)) return;
  const frame = page.frames().find((f) => /login-panel/i.test(f.url())) ?? page.mainFrame();
  await frame.locator('input[name="username"]').first().fill(acct.username ?? sec.email);
  await frame.locator('input[type="password"]').first().fill(acct.password ?? sec.password);
  await frame.getByRole("button", { name: /SIGN IN/i }).click();
  await page.waitForTimeout(10_000);
  await ensureClear(page, { portal: "accela", log });
  if (!(await isLoggedIn(page))) throw new Error("accela login failed");
  lastReloginAt = Date.now();
  log("accela_relogin_ok", {});
}
let lastReloginAt = 0;

async function readGrid(page) {
  return page.evaluate((grid) => {
    const tb = document.querySelector(grid);
    if (!tb) return { present: false, rows: [], showing: null, hasNext: false };
    const rows = [...tb.rows]
      .filter((r) => r.querySelector('a[href*="CapDetail"]') || /^\s*\d{1,2}\/\d{1,2}\/\d{4}/.test(r.cells[1]?.innerText ?? ""))
      .map((r) => {
        const c = [...r.cells].map((x) => x.innerText.trim().replace(/\s+/g, " "));
        const a = r.querySelector('a[href*="CapDetail"]');
        return { date: c[1], number: c[2], project: c[3], address: c[4], status: c[5], action: c[6], notes: c[7], href: a ? a.href : null };
      });
    const next = [...tb.querySelectorAll("a")].find((a) => /^Next\s*>?$/.test(a.innerText.trim()));
    return { present: true, rows, showing: (tb.innerText.match(/Showing[^\n|]*/) || [""])[0].trim(), hasNext: !!next };
  }, GRID);
}

async function postbackSettled(page, action) {
  const posted = page
    .waitForResponse((r) => r.request().method() === "POST" && /CapHome\.aspx/i.test(r.url()), { timeout: 150_000 })
    .then((r) => r.status())
    .catch(() => null);
  await action();
  const status = await posted;
  await page.waitForTimeout(1200);
  await page.waitForFunction(() => !document.querySelector(".ACA_Global_Loading, #divGlobalLoading")?.offsetParent, null, { timeout: 60_000 }).catch(() => {});
  return status;
}

function sourceRecord(row, { start, end, pageIndex, harvestedAt }) {
  const id = row.href ? capId(row.href) : null;
  const sourceRecordId = id ?? `number:${row.number}`;
  return {
    sourceRecordId,
    permitNumber: text(row.number),
    permitType: null,
    typeHint: listTypeHint(row, sourceRecordId),
    status: text(row.status),
    address: text(row.address),
    parcelPrinted: null,
    description: null, // "Project Name" on Cobb ACA is the applicant/owner name; kept only in raw
    dates: { applied: usDate(row.date) },
    contractors: [],
    detailUrl: row.href,
    harvestedAt,
    provenance: {
      method: "POST",
      url: SEARCH_URL,
      form: {
        "ctl00$PlaceHolderMain$chkSearch": "off (Search my buildings only unchecked)",
        [`${F}txtGSStartDate`]: fmtUs(start),
        [`${F}txtGSEndDate`]: fmtUs(end),
        __EVENTTARGET: pageIndex === 0 ? "ctl00$PlaceHolderMain$btnNewSearch" : `${GRID.slice(1).replaceAll("_", "$")} Next > (page ${pageIndex + 1})`,
      },
      session: "logged-in ACA public user",
      listPage: pageIndex + 1,
      dateLabel: "list column 'Date' (ACA file/application date) -> application_received_date",
    },
    raw: row,
    detailDone: false,
  };
}

const decode = (v) =>
  String(v ?? "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));

/** innerText-like text of an HTML fragment: block ends become newlines. */
export function htmlText(fragment) {
  return decode(
    String(fragment ?? "")
      .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<br\s*\/?>|<\/(?:div|tr|h\d|li|p|table)>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t\r\f\v]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

const spanById = (html, id) => {
  const m = new RegExp(`<span[^>]*id="${id}"[^>]*>([\\s\\S]*?)</span>`).exec(html);
  return m ? text(htmlText(m[1])) : null;
};

/** Slice from the tag holding `startRe` up to (not into) the tag holding `endRe`. */
const between = (html, startRe, endRe) => {
  const hit = html.search(startRe);
  if (hit < 0) return "";
  const a = Math.max(0, html.lastIndexOf("<", hit));
  const rest = html.slice(a);
  const b = rest.slice(1).search(endRe);
  const cut = b < 0 ? rest : rest.slice(0, b + 1);
  // Drop the opening tag itself and any partial tag the end match left behind.
  return cut.replace(/^<[^>]*>/, "").replace(/<[^>]*$/, "");
};

/**
 * One inspection grid row's HTML: a bold result span (PASS, FAIL, ...), then
 * "Type (id)", then "Result by: NAME on DATE at TIME". Falls back to text.
 */
export function parseInspectionRowHtml(rowHtml) {
  const spans = [...String(rowHtml).matchAll(/<span([^>]*)>([\s\S]*?)<\/span>/g)].map((m) => ({ bold: /font-weight:\s*bold/i.test(m[1]), t: text(htmlText(m[2])) })).filter((x) => x.t);
  const all = text(htmlText(rowHtml));
  if (spans.length >= 2 && spans[0].bold) {
    const m = /^(.*?)\s*\((\d+)\)\s*$/.exec(spans[1].t);
    const base = parseInspectionRow(all);
    return { ...base, result: spans[0].t, inspectionType: text(m ? m[1] : spans[1].t), inspectionId: m?.[2] ?? base?.inspectionId ?? null };
  }
  return parseInspectionRow(all);
}

/** "PASS Plumbing Rough (3483107) Result by: Anthony Hancock on 10/27/2026 at 10:29 AM" */
export function parseInspectionRow(rowText) {
  const t = text(rowText);
  if (!t) return null;
  const m = /^(.*?)\s*\((\d+)\)/.exec(t);
  const head = m ? m[1] : t;
  const words = head.split(" ");
  // The result is the leading upper-case run (PASS, FAIL, PARTIAL PASS, CANCELLED ...).
  let k = 0;
  while (k < words.length - 1 && /^[A-Z][A-Z/&-]*$/.test(words[k])) k += 1;
  const result = k ? words.slice(0, k).join(" ") : null;
  const type = text(words.slice(k).join(" ")) ?? head;
  const by = /(?:Result by|Inspector|Scheduled by|Requested by):?\s*(.*?)\s+on\s+(\d{1,2}\/\d{1,2}\/\d{4})/i.exec(t);
  const date = usDate(by?.[2] ?? (/(\d{1,2}\/\d{1,2}\/\d{4})/.exec(t) || [])[1]);
  return { inspectionType: type, inspectionId: m?.[2] ?? null, result, inspector: text(by?.[1]), inspectionDate: date, raw: t };
}

/**
 * Parse a saved CapDetail page (page.content() after the inspection
 * postback, or a raw/detail/*.html file). Record Details: header (number,
 * type, status), Work Location, Licensed Professional, Applicant, Project
 * Description (first line is the project name, then the description),
 * Owner. The collapsed "More Details" block holds Application Information
 * (ASI: construction value, sq ft ...) and Parcel Information.
 */
export function parseDetailHtml(html) {
  const detailRegion = between(html, /id="tab-record_detail"/, /id="tab-(?:processing_status|attachments|inspections|fee)"/);
  const vis = htmlText(detailRegion || html);
  const moreRegion = between(detailRegion, /id="TRMoreDetail"/, /Print\/View Permit|id="tab-/);
  const more = text(htmlText(moreRegion)) ?? "";
  const block = (name, stops) => {
    const re = new RegExp(`(?:^|\\n)${name}:?\\s*\\n([\\s\\S]*?)(?=\\n\\s*(?:${stops.join("|")})|$)`, "i");
    return (vis.match(re) || [])[1]?.replace(/\t/g, "").trim() || null;
  };
  const inspRegion = between(html, /id="tab-inspections"/, /<!--Attachment-->|id="tab-attachments"/);
  const rowsOf = (gridId) => {
    const grid = between(inspRegion, new RegExp(`id="${gridId}"`), /<\/table>\s*<\/div>\s*<\/div>|id="ctl00_PlaceHolderMain_InspectionList_(?!gvList)/);
    return [...grid.matchAll(/<tr class="InspectionListRow">([\s\S]*?)View Details/g)].map((m) => parseInspectionRowHtml(m[1].replace(/<a\b[^>]*$/, ""))).filter(Boolean);
  };
  const completedHeading = spanById(html, "ctl00_PlaceHolderMain_InspectionList_lblInspectionCompleted");
  return {
    module: spanById(html, "ctl00_PlaceHolderMain_per_permitDetail_label_permit"),
    number: spanById(html, "ctl00_PlaceHolderMain_lblPermitNumber"),
    type: spanById(html, "ctl00_PlaceHolderMain_lblPermitType"),
    status: spanById(html, "ctl00_PlaceHolderMain_lblRecordStatus"),
    workLocation: block("Work Location", ["Building Details", "Record Details", "Licensed Professional", "Applicant", "Project Description", "Owner:", "More Details"]),
    licensedProfessional: block("Licensed Professional", ["Project Description:", "Owner:", "Applicant:", "More Details"]),
    applicant: block("Applicant", ["Licensed Professional:", "Project Description:", "Owner:", "More Details"]),
    projectDescription: block("Project Description", ["Owner:", "More Details", "Applicant:"]),
    owner: block("Owner", ["More Details", "Print/View"]),
    parcel: (more.match(/Parcel Number:\s*([0-9A-Z][0-9A-Z -]{7,24}?)\s*(?:\*|Block:|Lot:|Subdivision:|$)/i) || [])[1]?.trim() ?? null,
    jobValue: (more.match(/(?:Construction ?(?:Cost|Value)|Job Value|Valuation|Value of Work)[^:]{0,20}:\s*\$?([\d,]+(?:\.\d+)?)/i) || [])[1] ?? null,
    moreDetails: more.slice(0, 8000), // ASI text: median 275, max seen 7.8k chars
    inspectionsCompletedCount: Number((/\((\d+)\)/.exec(completedHeading ?? "") || [])[1] ?? 0),
    inspectionsCompleted: rowsOf("ctl00_PlaceHolderMain_InspectionList_gvListCompleted"),
    inspectionsUpcoming: rowsOf("ctl00_PlaceHolderMain_InspectionList_gvListUpcoming"),
    loginGate: /<form[^>]+action="[^"]*Login\.aspx/i.test(html),
  };
}

/** Live page -> parsed detail (the page's HTML after its inspection postback). */
export async function parseDetail(page) {
  const d = parseDetailHtml(await page.content());
  d.loginGate = d.loginGate || /Login\.aspx/i.test(page.url());
  return d;
}

/**
 * Licensed Professional block, as printed:
 *   <QUALIFIER NAME> <EMAIL>
 *   <COMPANY>
 *   <county business license no.>
 *   <street> / <city, ST, zip>
 *   Company Phone: / <phone>
 *   <LICENSE TYPE> <STATE LICENSE NO.>
 */
export function parseLicensedProfessional(lp) {
  if (!lp) return null;
  const lines = lp.split("\n").map((l) => l.trim()).filter(Boolean);
  const email = (lp.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/) || [])[0] ?? null;
  const qualifier = text(lines[0]?.replace(email ?? "\u0000", ""));
  const company = lines[1] && !/^\d/.test(lines[1]) ? lines[1] : qualifier;
  const phoneIdx = lines.findIndex((l) => /^Company Phone:/i.test(l));
  const phone = phoneIdx >= 0 ? (lines[phoneIdx].replace(/^Company Phone:\s*/i, "") || lines[phoneIdx + 1] || null) : null;
  const licLine = [...lines].reverse().find((l) => /^[A-Z][A-Z &/-]*\s+(?:[A-Z0-9][\w-]*\d[\w-]*|[A-Z]{2,4}-[A-Z0-9][\w-]*)$/.test(l) && !/^\d/.test(l) && !/Company Phone/i.test(l) && !/^(?:P\.?\s?O\.?\s*BOX|SUITE|STE|UNIT|APT|BLDG|BUILDING)\b/i.test(l));
  const licenseNumber = licLine ? licLine.split(/\s+/).at(-1) : null;
  const licenseType = licLine ? licLine.split(/\s+/).slice(0, -1).join(" ") : null;
  return {
    businessName: company,
    qualifierName: qualifier && qualifier !== company ? qualifier : null,
    licenseNumber,
    sourceRole: licenseType ? `licensed professional (${licenseType})` : "licensed professional",
    phone: phone && /\d{7,}/.test(phone.replace(/\D/g, "")) ? phone.replace(/\D/g, "") : null,
    email,
  };
}

/**
 * All licensed professionals on the record: the primary one, then the
 * collapsed "View Additional Licensed Professionals>>" list ("1) ...", "2) ...").
 */
export function parseLicensedProfessionals(lp) {
  if (!lp) return [];
  const [primary, extra = ""] = lp.split(/\n?\s*View Additional Licensed Professionals\s*>>\s*/i);
  const blocks = [primary, ...extra.split(/(?:^|\n)\s*\d{1,2}\)\s+/).map((b) => b.trim())].filter((b) => text(b));
  return blocks.map((b, i) => ({ ...parseLicensedProfessional(b), ...(i ? { additional: true } : {}) })).filter((c) => c.businessName);
}

/** Owner / applicant block -> { name, address } (first line is the name, "*" marks primary). */
export function parsePartyBlock(block) {
  if (!block) return null;
  const lines = block.split("\n").map((l) => text(l.replace(/\s*\*\s*$/, ""))).filter(Boolean);
  return lines.length ? { name: lines[0], address: text(lines.slice(1).join(", ")) } : null;
}

export function applyDetail(record, d, detailUrl, { inspectionsLoaded = null, workflow = null, processing = null, fetchedAt = new Date().toISOString() } = {}) {
  const lps = parseLicensedProfessionals(d.licensedProfessional);
  const descLines = (d.projectDescription ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
  // First line repeats the list's "Project Name" (applicant/owner name); the rest is the work description.
  const description = text(descLines.slice(descLines[0] === text(record.raw?.project) ? 1 : 0).join(" "));
  const inspections = [...(d.inspectionsCompleted ?? []).map((i) => ({ ...i, status: "completed" })), ...(d.inspectionsUpcoming ?? []).map((i) => ({ ...i, status: "upcoming" }))];
  return {
    ...record,
    permitNumber: text(d.number) ?? record.permitNumber,
    permitType: text(d.type) ?? record.permitType,
    status: text(d.status) ?? record.status,
    parcelPrinted: d.parcel ? d.parcel.replace(/[\s-]/g, "") : null,
    description,
    valuation: money(d.jobValue),
    contractors: lps,
    owner: parsePartyBlock(d.owner),
    applicant: parsePartyBlock(d.applicant),
    workLocation: text(d.workLocation?.replace(/\s+\*\s*$/, "")),
    // Completed inspections only feed the normalized record; upcoming stay in raw.
    inspections: inspections.filter((i) => i.status === "completed"),
    inspectionsUpcoming: inspections.filter((i) => i.status === "upcoming"),
    inspectionsLoaded,
    inspectionsCompletedCount: d.inspectionsCompletedCount ?? null,
    // The completed grid pages 5 at a time; only page 1 (free with the GET) is kept.
    inspectionsTruncated: (d.inspectionsCompletedCount ?? 0) > (d.inspectionsCompleted?.length ?? 0),
    ...(workflow ? { workflow } : {}),
    // Processing status from the page's own GetProcessingData response (2026-12-01; no extra request).
    ...(processing ? { processing } : {}),
    detailProvenance: {
      method: "GET",
      url: detailUrl,
      inspections: inspectionsLoaded ? "page's own POST CapDetail.aspx __EVENTTARGET=ctl00$PlaceHolderMain$InspectionList$btnRefreshGridView" : null,
      ...(processing ? { processing: processing.captured ? `page's own POST ${BASE}/Cap/CapDetail.aspx/GetProcessingData {agencyCode:COBBCO, moduleName:Building}` : null } : {}),
    },
    rawDetail: {
      module: d.module,
      workLocation: d.workLocation,
      licensedProfessional: d.licensedProfessional,
      applicant: d.applicant,
      owner: d.owner,
      projectDescription: d.projectDescription,
      moreDetails: d.moreDetails,
    },
    detailDone: true,
    detailVersion: 2,
    // A live fetch supersedes an offline re-parse (accela-reparse.mjs sets it after this).
    reparsedFrom: undefined,
    reparsedAt: undefined,
    detailAt: fetchedAt,
  };
}

/** GetProcessingData body ({"d": "<table ...>"}) -> the HTML, or null. */
export function processingHtml(body) {
  try {
    const d = JSON.parse(String(body ?? ""))?.d;
    return typeof d === "string" ? d : null;
  } catch {
    return null;
  }
}

/**
 * Processing status (workflow) HTML from GetProcessingData -> tasks as
 * printed: each task row is a 770px name cell, optionally with a status icon
 * (img title: complete, in progress ...), then "Assigned to X" and "Marked as
 * STATUS on DATE by PERSON" (or "Due on DATE") in the rows up to the next task.
 */
export function parseProcessingHtml(html) {
  const src = String(html ?? "");
  const cells = [...src.matchAll(/<td class='ACA_ALeft' width='770px'\s*>([\s\S]*?)<\/td>/g)];
  const tasks = cells.map((m, i) => {
    const before = src.slice(Math.max(0, m.index - 1200), m.index);
    const rowStart = before.lastIndexOf("<tr");
    const icon = (/<img title='([^']*)'/.exec(rowStart >= 0 ? before.slice(rowStart) : "") || [])[1] ?? null;
    const after = htmlText(src.slice(m.index + m[0].length, cells[i + 1]?.index ?? src.length));
    const marked = /Marked as\s+(.+?)\s+on\s+(\d{1,2}\/\d{1,2}\/\d{4})(?:\s+by\s+([^\n]+))?/i.exec(after);
    const due = /Due on\s+(\d{1,2}\/\d{1,2}\/\d{4})/i.exec(after);
    return {
      task: text(htmlText(m[1])),
      icon,
      assignedTo: text((/Assigned to\s+([^\n]+)/i.exec(after) || [])[1]),
      status: text(marked?.[1]),
      statusDate: usDate(marked?.[2]),
      by: text(marked?.[3]),
      due: usDate(due?.[1]),
    };
  }).filter((t) => t.task);
  return { tasks, text: htmlText(src).slice(0, 20000) };
}

/** A detail-frame problem that the list window cannot ride over: restart the window from its search. */
export class WindowRestartError extends Error {
  constructor(message) {
    super(message);
    this.code = "window_restart";
  }
}

const DETAIL_FRAME_ID = "cobb-harvest-detail-frame";

/**
 * Run the Accela harvest. `ctx` = { page, store, pacer, guard, log, stop() }.
 */
export async function runAccela({ page, store, pacer, guard, log, shouldStop }) {
  const s = store.state;
  s.windows ??= {};
  s.cursor ??= addDays(new Date().toISOString().slice(0, 10), 0);
  s.phase ??= "list";
  s.windowDays ??= WINDOW_MIN_DAYS;
  const ratio = INTERLEAVE;
  s.interleave = {
    ratio: ratio ? `${ratio.list}:${ratio.detail}` : "off",
    how: "one shared pacer; during the list a detail loads in a hidden same-origin iframe of the list tab",
    listOps: s.interleave?.listOps ?? 0,
    detailOps: s.interleave?.detailOps ?? 0,
    since: s.interleave?.since ?? new Date().toISOString(),
  };
  const mix = new Interleaver(ratio);

  /** Soft-block check of the tab / detail frame against what this step expects. */
  const expectAccela = async (target, expect, where) => {
    const probe = await probeAccela(target, expect).catch((e) => ({ url: target.url?.() ?? "", title: "", text: `probe failed: ${e.message.split("\n")[0]}`, has: [] }));
    const hit = accelaSoftBlockReason(probe, expect);
    if (!hit) return;
    let file = null;
    try {
      file = store.writeRaw(`softblock/${new Date().toISOString().replace(/[:.]/g, "")}-${where.replace(/\W+/g, "_")}.html`, await target.content());
    } catch {
      // diagnostics only
    }
    log("accela_soft_block", { where, reason: hit.reason, title: hit.title, url: hit.url, raw: file });
    throw new SoftBlockError("accela", { reason: hit.reason, title: hit.title, url: hit.url, where });
  };
  /** Throw a soft block for the tab with an explicit reason (page title + URL attached). */
  const softBlock = async (reason, where) => {
    const title = await page.title().catch(() => "");
    log("accela_soft_block", { where, reason, title, url: page.url() });
    throw new SoftBlockError("accela", { reason, title, url: page.url(), where });
  };
  /** Session gone: one re-login, unless one already happened in the last 30 min (then it is a soft block). */
  const reloginOrSoftBlock = async (where) => {
    if (lastReloginAt && Date.now() - lastReloginAt < RELOGIN_SOFT_BLOCK_MS) await softBlock("login redirect again within 30 min of a re-login", where);
    await login(page, log);
  };

  const op = async (kind, fn, slots = 1) =>
    guard.run(async () => {
      await pacer.wait(kind, { slots });
      try {
        const out = await fn();
        pacer.ok();
        return out;
      } catch (error) {
        if (error instanceof HardBlockError || error instanceof OutageError) pacer.anomaly(error.code);
        throw error;
      }
    });

  // ---- detail queues, rebuilt from the checkpoint (records.jsonl, last write wins) ----
  const { readLatestJsonl } = await import("./snapshot.mjs");
  s.detailScope = { from: DETAIL_FROM, order: "application date, newest first", when: ratio ? `interleaved with the list ${s.interleave.ratio} (list:detail)` : "after the list phase", extras: [...DETAIL_EXTRAS] };
  s.detailFailures ??= {};
  s.detailsDone ??= 0;
  const dq = []; // records with no details yet, newest first
  const refetch = []; // v1 details re-parsed offline but saved before the inspection postback: after the list phase
  const queued = new Set();
  const refetchIds = new Set(Array.isArray(s.refetchIds) ? s.refetchIds : []);
  const detailed = new Set(); // ids whose latest record has details: a re-listed row must not overwrite them
  const okFailures = (r) => (s.detailFailures[r.sourceRecordId] ?? 0) < DETAIL_MAX_FAILURES;
  const missingDetail = (r) => !r.detailDone && !isTempRecord(r) && (r.dates?.applied ?? "") >= DETAIL_FROM && okFailures(r);
  const needsRefetch = (r) => r.detailDone && r.reparsedFrom && r.inspectionsLoaded === false && r.detailUrl && okFailures(r);
  const enqueue = (r) => {
    if (queued.has(r.sourceRecordId)) return;
    if (missingDetail(r)) dq.push(r);
    else if (needsRefetch(r)) refetch.push(r);
    else return;
    queued.add(r.sourceRecordId);
  };
  const byAppliedDesc = (x, y) => String(y.dates?.applied).localeCompare(String(x.dates?.applied));
  const sortQueue = () => dq.sort(byAppliedDesc);
  const countPendingByYear = () => {
    const by = {};
    for (const r of dq) {
      const y = String(r.dates?.applied ?? "").slice(0, 4) || "?";
      by[y] = (by[y] ?? 0) + 1;
    }
    s.detailPendingByYear = by;
  };
  {
    const latest = await readLatestJsonl(store.recordsPath);
    for (const r of latest.values()) {
      if (r.detailDone) detailed.add(r.sourceRecordId);
      enqueue(r);
    }
    sortQueue();
    refetch.sort(byAppliedDesc);
    // One-off re-fetch of already-detailed records (state.json refetchIds, set by hand while
    // stopped): they go first, as normal paced detail ops, and leave the list once done.
    for (const id of [...refetchIds].reverse()) {
      const r = latest.get(id);
      if (!r?.detailUrl || queued.has(id)) {
        refetchIds.delete(id);
        continue;
      }
      dq.unshift(r);
      queued.add(id);
    }
    s.refetchIds = [...refetchIds];
    countPendingByYear();
    s.detailNewestPending = dq[0]?.dates?.applied ?? null;
    log("accela_detail_queue", { pending: dq.length, refetchLater: refetch.length, refetchNow: [...refetchIds], newestPending: s.detailNewestPending, from: DETAIL_FROM, interleave: s.interleave.ratio, extras: [...DETAIL_EXTRAS] });
  }

  /**
   * GET CapDetail. The page itself posts back once for its inspection list
   * (btnRefreshGridView); wait for that response so the saved HTML carries
   * the inspections. It is the page's own request, not an extra one.
   */
  async function loadDetail(target, url) {
    const inspection = page
      .waitForResponse((r) => r.request().method() === "POST" && /CapDetail\.aspx/i.test(r.url()) && /btnRefreshGridView/.test(r.request().postData() ?? ""), { timeout: 45_000 })
      .then((r) => r.status())
      .catch(() => null);
    // The page's own GetProcessingData call (processing status / workflow
    // history): read its response, no request of ours (2026-12-01).
    const frame = typeof target.mainFrame === "function" ? target.mainFrame() : target;
    const processing = page
      .waitForResponse((r) => r.request().method() === "POST" && /\/CapDetail\.aspx\/GetProcessingData$/i.test(new URL(r.url()).pathname) && r.frame() === frame, { timeout: 45_000 })
      .then(async (r) => ({ status: r.status(), body: await r.text() }))
      .catch((e) => ({ error: e.message.split("\n")[0].slice(0, 160) }));
    const response = await target.goto(url, { waitUntil: "domcontentloaded", timeout: 90_000 });
    const status = response?.status() ?? null;
    const inspStatus = await inspection;
    if (inspStatus === 200) await page.waitForTimeout(800);
    // Fired together with the inspection postback; give it a few seconds more at most.
    const proc = await Promise.race([processing, sleep(6000).then(() => ({ error: "no GetProcessingData response within 6 s of the inspections" }))]);
    return { status, inspectionsLoaded: inspStatus === 200, processing: proc };
  }

  /** GetProcessingData response -> record field (raw HTML saved beside the detail page). */
  function keepProcessing(record, proc) {
    if (!proc || proc.error || proc.status !== 200) return { captured: false, error: proc?.error ?? `HTTP ${proc?.status ?? "?"}` };
    const html = processingHtml(proc.body);
    if (html == null) return { captured: false, error: "GetProcessingData body is not {d: html}" };
    const raw = store.writeRaw(`workflow/${record.sourceRecordId}.html`, html);
    return { captured: true, ...parseProcessingHtml(html), raw };
  }

  /** Main-frame detail (after the list phase): navigates the tab. */
  async function fetchDetail(record) {
    let loaded = await loadDetail(page, record.detailUrl);
    await ensureClear(page, { portal: "accela", status: loaded.status, log });
    let parsed = await parseDetail(page);
    if (parsed.loginGate || !(await isLoggedIn(page))) {
      await reloginOrSoftBlock(`detail ${record.sourceRecordId}`);
      loaded = await loadDetail(page, record.detailUrl);
      await ensureClear(page, { portal: "accela", status: loaded.status, log });
      parsed = await parseDetail(page);
    }
    await expectAccela(page, "detail", `detail ${record.sourceRecordId}`);
    if (!parsed.number && !parsed.type) throw new Error(`accela detail unparsed for ${record.sourceRecordId}`);
    store.writeRaw(`detail/${record.sourceRecordId}.html`, await page.content());
    return { parsed, inspectionsLoaded: loaded.inspectionsLoaded, processing: keepProcessing(record, loaded.processing) };
  }

  const removeDetailFrame = () => page.evaluate((id) => document.getElementById(id)?.remove(), DETAIL_FRAME_ID).catch(() => {});

  /**
   * Detail while the list pages: CapDetail in a hidden same-origin iframe of
   * the list tab (ACA's CSP allows frame-src 'self'), so the results grid and
   * its postback state stay untouched. Same requests as a main-frame detail
   * (GET + the page's own inspection postback). Anything needing the user or a
   * fresh login restarts the list window instead (WindowRestartError).
   */
  async function fetchDetailInFrame(record) {
    const handle = await page.evaluateHandle((id) => {
      document.getElementById(id)?.remove();
      const f = document.createElement("iframe");
      f.id = id;
      f.name = id;
      f.setAttribute("aria-hidden", "true");
      f.setAttribute("tabindex", "-1");
      f.style.cssText = "position:fixed;left:-20000px;top:0;width:1280px;height:1000px;border:0;";
      document.body.appendChild(f);
      return f;
    }, DETAIL_FRAME_ID);
    try {
      const frame = await handle.asElement()?.contentFrame();
      if (!frame) throw new WindowRestartError("accela detail frame not attached");
      const loaded = await loadDetail(frame, record.detailUrl);
      let state = await classifyPage(frame, { status: loaded.status });
      if (state.transient) {
        await sleep(3000);
        state = await classifyPage(frame, { status: loaded.status });
      }
      if (state.kind === "hard-block") {
        log("challenge_hard_block", { portal: "accela", vendor: state.vendor, detail: state.detail, url: frame.url(), where: "detail-frame" });
        throw new HardBlockError("accela", state.detail);
      }
      if (state.kind === "outage") {
        log("source_outage", { portal: "accela", detail: state.detail, url: frame.url(), where: "detail-frame" });
        throw new OutageError("accela", state.detail);
      }
      if (state.kind !== "clear") {
        log("accela_detail_frame_challenge", { vendor: state.vendor, detail: state.detail, id: record.sourceRecordId });
        throw new WindowRestartError(`accela detail frame shows a ${state.vendor} challenge; restarting the window in the main frame`);
      }
      const html = await frame.content();
      const parsed = parseDetailHtml(html);
      parsed.loginGate = parsed.loginGate || /Login\.aspx/i.test(frame.url());
      if (parsed.loginGate || !(await isLoggedIn(frame))) {
        // Lost again right after a re-login: soft block; else the window restart logs in once.
        if (lastReloginAt && Date.now() - lastReloginAt < RELOGIN_SOFT_BLOCK_MS) await expectAccela(frame, "detail", `detail-frame ${record.sourceRecordId} (session lost)`);
        throw new WindowRestartError("accela session lost (detail frame); restarting the window to log in");
      }
      await expectAccela(frame, "detail", `detail-frame ${record.sourceRecordId}`);
      if (!parsed.number && !parsed.type) throw new Error(`accela detail unparsed for ${record.sourceRecordId} (frame)`);
      store.writeRaw(`detail/${record.sourceRecordId}.html`, html);
      return { parsed, inspectionsLoaded: loaded.inspectionsLoaded, processing: keepProcessing(record, loaded.processing) };
    } finally {
      await handle.dispose().catch(() => {});
      await removeDetailFrame();
    }
  }

  /** Optional extra (own paced op): processing status via the page's PageMethods.GetProcessingData. */
  async function fetchWorkflow(record) {
    const html = await page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          // eslint-disable-next-line no-undef
          PageMethods.GetProcessingData("COBBCO", "Building", (r) => resolve(String(r ?? "")), (e) => reject(new Error(`GetProcessingData: ${e?.get_message?.() ?? e}`)));
        }),
    );
    store.writeRaw(`workflow/${record.sourceRecordId}.html`, html);
    return { text: htmlText(html).slice(0, 20000), provenance: { method: "POST", url: `${BASE}/Cap/CapDetail.aspx/GetProcessingData`, body: { agencyCode: "COBBCO", moduleName: "Building" } } };
  }

  const saveDetailState = () => {
    s.detailNewestPending = dq[0]?.dates?.applied ?? null;
    s.pacer = pacer.snapshot();
    store.save();
  };

  /** Up to `budget` detail fetches (Infinity drains the queue). `inFrame`: interleaved with the list. */
  async function drainDetails(budget, { inFrame = false } = {}) {
    let spent = 0;
    while (dq.length && spent < budget && !shouldStop()) {
      const record = dq[0];
      spent += 1;
      try {
        const { parsed, inspectionsLoaded, processing } = await op("detail", () => (inFrame ? fetchDetailInFrame(record) : fetchDetail(record)), DETAIL_PACER_SLOTS);
        s.interleave.detailOps += 1;
        if (!inspectionsLoaded) s.detailsInspectionsMissing = (s.detailsInspectionsMissing ?? 0) + 1;
        let workflow = null;
        // The workflow extra calls the main page's PageMethods: main-frame details only.
        if (DETAIL_EXTRAS.has("workflow") && !inFrame) {
          try {
            workflow = await op("detail-extra", () => fetchWorkflow(record));
          } catch (error) {
            if (error instanceof PortalPausedError || error instanceof HardBlockError || error instanceof OutageError) throw error;
            if (/Timeout \d+ms exceeded|net::ERR_|source outage/i.test(error.message)) throw error;
            workflow = { error: error.message.split("\n")[0].slice(0, 200) };
          }
        }
        const next = applyDetail(record, parsed, record.detailUrl, { inspectionsLoaded, workflow, processing });
        store.appendRecords([next]);
        detailed.add(record.sourceRecordId);
        s.detailsDone += 1;
        if (!processing?.captured) s.detailsProcessingMissing = (s.detailsProcessingMissing ?? 0) + 1;
        log("accela_detail_done", { id: record.sourceRecordId, applied: record.dates?.applied ?? null, permitType: next.permitType, inspectionsLoaded, processing: processing?.captured ? (processing.tasks?.length ?? 0) : `missing: ${processing?.error ?? "?"}`, inFrame, ...(refetchIds.has(record.sourceRecordId) ? { refetch: true } : {}) });
        if (refetchIds.delete(record.sourceRecordId)) s.refetchIds = [...refetchIds];
      } catch (error) {
        if (error instanceof PortalPausedError || error instanceof WindowRestartError) throw error;
        if (/Timeout \d+ms exceeded|net::ERR_|source outage/i.test(error.message)) throw error;
        s.detailFailures[record.sourceRecordId] = (s.detailFailures[record.sourceRecordId] ?? 0) + 1;
        log("accela_detail_failed", { id: record.sourceRecordId, failures: s.detailFailures[record.sourceRecordId], inFrame, message: error.message.split("\n")[0].slice(0, 200) });
        if (s.detailFailures[record.sourceRecordId] < DETAIL_MAX_FAILURES) continue;
      }
      dq.shift();
      queued.delete(record.sourceRecordId);
      if (s.detailsDone % 25 === 0) {
        countPendingByYear();
        saveDetailState();
        log("accela_detail_progress", { done: s.detailsDone, pending: dq.length, gapMs: pacer.gapMs, newestPending: dq[0]?.dates?.applied ?? null, listCursor: s.cursor, interleave: s.interleave.ratio });
      }
    }
    saveDetailState();
  }

  // ---- phase 1: list windows (details interleaved) ----
  while (s.phase === "list" && !shouldStop()) {
    // Windows queued for a redo (e.g. found incomplete) run before the cursor moves on.
    const redo = s.redo?.[0] ?? null;
    const end = redo ? redo.end : s.cursor;
    const proposed = addDays(end, -(s.windowDays - 1));
    const start = redo ? redo.start : end < OLDEST_KNOWN || proposed < FLOOR_DATE ? FLOOR_DATE : proposed;
    const key = start;
    const harvestedAt = new Date().toISOString();
    let collected = [];
    let pageIndex = 0;
    let showing = null;
    // One list op (search or Next). Due details run first, each its own paced
    // op on the same pacer, in the iframe, so list and detail ops alternate.
    const step = async (fn, { needsGrid = true } = {}) => {
      let ran = 0;
      for (let n = mix.due(); n > 0 && dq.length && !shouldStop(); n -= 1, ran += 1) await drainDetails(1, { inFrame: true });
      if (shouldStop()) throw new WindowRestartError("stopping");
      if (ran && needsGrid && !(await page.evaluate((g) => !!document.querySelector(g), GRID).catch(() => false))) {
        // Should not happen (the frame never navigates the tab); if it does, start the window over.
        log("accela_list_grid_lost_after_detail", { url: page.url(), window: start, pageIndex });
        throw new WindowRestartError("accela list grid gone after an interleaved detail");
      }
      await pacer.wait("list");
      try {
        const out = await fn();
        pacer.ok();
        mix.listDone();
        s.interleave.listOps += 1;
        return out;
      } catch (error) {
        if (error instanceof HardBlockError || error instanceof OutageError) pacer.anomaly(error.code);
        throw error;
      }
    };
    // One window is one unit: any block/outage restarts it from the search.
    try {
      await guard.run(async () => {
        collected = [];
        pageIndex = 0;
        await removeDetailFrame();
        let grid = await step(async () => {
          const response = await page.goto(SEARCH_URL, { waitUntil: "domcontentloaded", timeout: 90_000 });
          await ensureClear(page, { portal: "accela", status: response?.status() ?? null, log });
          if (!(await isLoggedIn(page))) {
            await reloginOrSoftBlock(`search ${start}`);
            const again = await page.goto(SEARCH_URL, { waitUntil: "domcontentloaded", timeout: 90_000 });
            await ensureClear(page, { portal: "accela", status: again?.status() ?? null, log });
          }
          // Error / maintenance / login page served as 200, or no date fields: soft block.
          await expectAccela(page, "search", `search ${start}`);
          const chk = "#ctl00_PlaceHolderMain_chkSearch";
          if (await page.locator(chk).isChecked().catch(() => false)) {
            await postbackSettled(page, () => page.click(chk)).catch(() => {});
          }
          await page.evaluate(([f, sd, ed]) => {
            for (const [id, v] of [["txtGSStartDate", sd], ["txtGSEndDate", ed]]) {
              const el = document.getElementById(f + id);
              el.focus();
              el.value = v;
              el.dispatchEvent(new Event("input", { bubbles: true }));
              el.dispatchEvent(new Event("change", { bubbles: true }));
              el.blur();
            }
          }, [F, fmtUs(start), fmtUs(end)]);
          const status = await postbackSettled(page, () => page.click("#ctl00_PlaceHolderMain_btnNewSearch"));
          await ensureClear(page, { portal: "accela", status, log });
          const g = await readGrid(page);
          // Results grid (or an empty-window page): error/login/maintenance pages are soft blocks.
          if (!g.present) await expectAccela(page, "search", `search result ${start}`);
          if (!(await isLoggedIn(page))) {
            await expectAccela(page, "grid", `search result ${start}`);
            await softBlock("session lost during search", `search result ${start}`);
          }
          return g;
        }, { needsGrid: false });
        if (!grid.present) {
          // Empty windows render no result grid; the "my permits" list above always says "No records found".
          const noResults = await page.evaluate(() => (document.body.innerText.match(/No records found|returned no results|no record was found/gi) || []).length);
          if (noResults < 1) throw new Error("accela result grid missing after search");
          grid = { present: false, rows: [], showing: "Showing 0-0 of 0", hasNext: false };
        }
        showing = grid.showing;
        collected.push(...grid.rows.map((r) => sourceRecord(r, { start, end, pageIndex, harvestedAt })));
        while (grid.hasNext && !shouldStop()) {
          pageIndex += 1;
          grid = await step(async () => {
            // The detail frame is removed after each detail; the grid must still be the list's.
            const next = page.locator(`${GRID} a`, { hasText: /^Next/ }).first();
            const status = await postbackSettled(page, () => next.click());
            await ensureClear(page, { portal: "accela", status, log });
            let g = await readGrid(page);
            for (let i = 0; i < 10 && (!g.present || !g.rows.length); i++) {
              await page.waitForTimeout(2000);
              g = await readGrid(page);
            }
            if (!g.present || !g.rows.length) {
              await expectAccela(page, "grid", `page ${pageIndex + 1} after Next (window ${start})`);
              // Grid element there but no rows: not what a Next postback returns either.
              await softBlock("grid without rows after Next", `page ${pageIndex + 1} after Next (window ${start})`);
            }
            return g;
          });
          showing = grid.showing;
          collected.push(...grid.rows.map((r) => sourceRecord(r, { start, end, pageIndex, harvestedAt })));
          s.windows[key] = { start, end, status: "paging", pages: pageIndex + 1, rows: collected.length, showing };
        }
        if (!shouldStop()) {
          // A page read twice (stale grid after a postback) adds duplicates: count unique records.
          const uniq = new Map(collected.map((r) => [r.sourceRecordId, r]));
          if (uniq.size !== collected.length) log("accela_window_duplicates", { start, collected: collected.length, unique: uniq.size });
          collected = [...uniq.values()];
          // Completeness: the last page must read "Showing a-N of N" and N rows must be in hand.
          const m = /of\s+(\d+)\s*$/.exec(showing ?? "");
          const total = m ? Number(m[1]) : (collected.length === 0 ? 0 : null);
          if (total === null || total !== collected.length) {
            throw new Error(`accela window ${start} incomplete: collected ${collected.length}, grid says "${showing}"`);
          }
        }
      });
    } catch (error) {
      if (error instanceof WindowRestartError && shouldStop()) break;
      throw error;
    }
    if (shouldStop()) break;
    // A row re-listed after its detail was fetched must not replace the detailed record.
    store.appendRecords(collected.filter((r) => !detailed.has(r.sourceRecordId)));
    s.windows[key] = { start, end, status: "done", pages: pageIndex + 1, rows: collected.length, showing, at: new Date().toISOString() };
    if (redo) {
      s.redo.shift();
    } else {
      if (collected.length) s.oldestNonEmpty = start;
      s.cursor = addDays(start, -1);
      const days = Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000) + 1;
      s.windowDays = nextWindowDays(days, collected.length);
    }
    for (const r of collected) enqueue(r);
    sortQueue();
    countPendingByYear();
    saveDetailState();
    log("accela_window_done", { start, end, rows: collected.length, pages: pageIndex + 1, showing, gapMs: pacer.gapMs, nextWindowDays: s.windowDays, detailQueue: dq.length, detailsDone: s.detailsDone ?? 0, newestPending: s.detailNewestPending, interleave: s.interleave.ratio });
    if (s.cursor < FLOOR_DATE) {
      s.phase = "detail";
      s.historyBoundary = s.oldestNonEmpty ?? null;
      store.save();
      log("accela_list_complete", { oldestNonEmpty: s.oldestNonEmpty ?? null });
    }
  }

  // ---- after the list phase: the remaining details (then v1 refetches), newest first, main frame ----
  if (s.phase === "detail" && !shouldStop()) {
    await removeDetailFrame();
    for (const r of refetch.splice(0)) dq.push(r);
    sortQueue();
    await drainDetails(Infinity);
    if (!shouldStop() && dq.length === 0) {
      s.phase = "complete";
      store.save();
    }
  }
  return s.phase === "complete";
}

export const _test = { capId, sourceRecord, createHash, EXPECT };
