/**
 * OpenGov (ViewPoint Cloud) permit portals for the Cobb cities of Austell
 * (austellga) and Smyrna (smyrnaga).
 *
 * The portal API (api-east.viewpointcloud.com/v2/<tenant>/...) is Turnstile
 * gated: the first protected call mints a token invisibly, the server answers
 * with an X-Turnstile-Clearance (12 h, IP + browser bound, kept in
 * localStorage.cf_turnstile_clearance) and every call carries a fresh
 * X-Turnstile-Proof signed in the page. So every request goes through the
 * portal's own Ember data adapter inside a real tab; nothing here fetches the
 * API directly, reads, prints or stores the clearance/proof, or touches the
 * Turnstile widget. A visible "Verify you are human" box brings the tab to
 * the front, notifies the user and waits; the in-flight request is never
 * retried around it.
 *
 * Route, per permit-like record type (from /record_types): a hint call
 * GET /records?recordTypeID=<id>&sort=-recordID (links.last x 25 = row count
 * before the public filter), then one wide page-1 window
 * ?sort=-recordID&page[number]=1&page[size]=<count x 1.2> (and sort=recordID
 * when the type is larger than MAX_WINDOW). Page 2+ always comes back empty
 * on these tenants (the API filters non-public rows, then reports the
 * filtered page as the total), so paging is not used. Drafts (status 0, no
 * recordNo) are skipped. /records/<id> is never walked (403s on hidden ids
 * drop the clearance). Optional second phase: /form_field_entries?recordID=
 * for records dated 2021-01-01 or later, if a 5-record probe succeeds.
 */
import { appendFileSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { notifyUser } from "../permit-challenge.mjs";
import { guardContextDialogs, handleOwnDialogs, sleep, text } from "./common.mjs";
import { linkRecord, loadSeed, readJsonl, RUNTIME_DIR, writeBulkSnapshot } from "./snapshot.mjs";
import { runtimeModule } from "../oracle-runtime.mjs";
const { atomicWriteJson } = await runtimeModule("src/permits/storage.mjs");

/** The US exit IP the SOCKS tunnel must show; unset = do not check. */
export const EXPECTED_EXIT_IP = process.env.COBB_EXPECTED_EXIT_IP || null;
export const API = "https://api-east.viewpointcloud.com/v2";
export const MAX_WINDOW = 10_000;
export const FORMS_FROM = "2021-01-01";
/** Pre-2021 (imported) records tried in the docs phase before skipping the rest when none has a document. */
export const DOCS_LEGACY_SAMPLE = 25;
export const PACE = { minMs: 20_000, maxMs: 30_000 };
export const PROBLEM_BACKOFF_MS = 15 * 60_000;
export const PROBLEM_PAUSE_AFTER = 3;
const REQUEST_TIMEOUT_MS = 300_000;
const CHALLENGE_MAX_WAIT_MS = 6 * 60 * 60_000;
const RENOTIFY_MS = 10 * 60_000;

export const OPENGOV_PORTALS = {
  austell: {
    portal: "austell",
    tenant: "austellga",
    jurisdictionKey: "austell",
    sourceSystem: "city_of_austell_opengov_permits",
    host: /^https:\/\/austellga\.portal\.opengov\.com\//i,
  },
  smyrna: {
    portal: "smyrna",
    tenant: "smyrnaga",
    jurisdictionKey: "smyrna",
    sourceSystem: "city_of_smyrna_opengov_permits",
    host: /^https:\/\/smyrnaga\.portal\.opengov\.com\//i,
  },
};

export function routeInfoFor(key) {
  const p = OPENGOV_PORTALS[key];
  return {
    portal: `opengov-${key}`,
    jurisdictionKey: p.jurisdictionKey,
    sourceSystem: p.sourceSystem,
    adapterKey: "opengov-browser",
    detailFingerprintVersion: "opengov-cobb-browser-v1",
    route: `OpenGov ${p.tenant}: per permit type GET ${API}/${p.tenant}/records?recordTypeID=<id>&sort=-recordID (hint: links.last x 25 = pre-filter rows), then one page-1 window ?sort=-recordID&page[number]=1&page[size]=<rows x1.2> (plus sort=recordID when > ${MAX_WINDOW}); paging past page 1 returns nothing on these tenants. All calls through the portal's own Ember adapter in a real tab (Turnstile clearance/proof attached by the app)`,
    detailScope: `list rows; /form_field_entries?recordID= for records dated >= ${FORMS_FROM} when the 5-record probe succeeded (raw kept in forms.jsonl); /docs?recordID= (issued permit documents: issue date, contractor, estimated cost, scope) for every record when its probe succeeded (raw kept in docs.jsonl)`,
  };
}

// ---------------------------------------------------------------------------
// Pure helpers (unit tested in opengov.test.mjs)
// ---------------------------------------------------------------------------

const EXCLUDE_TYPE =
  /complaint|enforcement|violation|licen[cs]e|occupation tax|certificate|business|alcohol|pouring|rental|property management|vendor|solicit|sponsor|garden|bricks|special event|film|photograph|yard sale|backdoor|hydrant|meter|variance|rezoning|zoning|overlay|slup|special land use|annexation|plat\b|plat approval|verification letter|parking registration|assessment|knox box|affidavit|signing up|applying for|receiving your|burn permit|fireworks|blasting|tent, membrane|pawn|precious metal|short-term/i;
const INCLUDE_TYPE =
  /build|electric|mechanical|hvac|plumb|solar|fire alarm|sprinkler|suppression|fire\/safety system|fire safety system|land disturb|clearing|grading|right[- ]of[- ]way|driveway|sign permit|demolition|pool|retaining|detention wall|tree removal|roof|gas permit|generator|fence|deck|swimming/i;

/** Is an OpenGov record type a property-improvement permit? Returns { include, reason }. */
export function classifyRecordType(name) {
  const n = String(name ?? "").replace(/\s+/g, " ").trim();
  if (!n) return { include: false, reason: "no name" };
  const ex = EXCLUDE_TYPE.exec(n);
  if (ex) return { include: false, reason: `excluded: ${ex[0].toLowerCase()}` };
  const inc = INCLUDE_TYPE.exec(n);
  if (inc) return { include: true, reason: `permit: ${inc[0].toLowerCase()}` };
  return { include: false, reason: "not a property-improvement permit type" };
}

/** Harvest order: building first, then trades, then everything else; stable by id. */
export function typePriority(name) {
  const n = String(name ?? "").toLowerCase();
  if (/residential build/.test(n)) return 0;
  if (/commercial build/.test(n)) return 1;
  if (/electric|mechanical|hvac|plumb|solar|pool|demolition/.test(n)) return 2;
  if (/fire|sprinkler|suppression/.test(n)) return 3;
  return 4;
}

/** ISO instant -> calendar date in America/New_York ("2020-08-07T04:00:00.000Z" -> "2020-08-07"). */
export function localDate(value) {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

export function isDraft(attrs) {
  return Number(attrs?.status) === 0 && !text(attrs?.recordNo);
}

export function rowAddress(a) {
  const full = text(a.fullAddress);
  if (full) return full;
  const street = text([a.streetNo, a.streetName].filter((v) => v != null && v !== "").join(" "));
  if (!street) return null;
  return text([street, a.unit ? `UNIT ${a.unit}` : null, a.city, a.state, a.postalCode ?? a.zipCode].filter(Boolean).join(", "));
}

/** 11-digit Cobb parcel id from `mbl`, else null. */
export function mblParcel(value) {
  const digits = String(value ?? "").replace(/[\s-]/g, "");
  return /^\d{11}$/.test(digits) ? digits : null;
}

export function statusText(a) {
  if (a.recordCompletionDate) return "Complete";
  if (a.isOpen === true) return "Open";
  if (a.isOpen === false) return "Closed";
  return null;
}

/**
 * One JSON:API resource from /records -> harvested source record (the shape
 * snapshot.mjs links and normalizes), or { skip } for drafts / junk.
 */
export function parseRecordRow(item, { key, url, page, recordTypeID, harvestedAt = new Date().toISOString() }) {
  const a = item?.attributes ?? item ?? {};
  const recordID = Number(item?.id ?? a.recordID);
  if (!Number.isInteger(recordID) || recordID <= 0) return { skip: "no-record-id" };
  if (isDraft(a)) return { skip: "draft", recordID };
  const { tenant } = OPENGOV_PORTALS[key];
  const permitNumber = text(a.recordNo) ?? text(a.historicalPermitNo) ?? String(recordID);
  return {
    sourceRecordId: String(recordID),
    recordID,
    recordTypeID: Number(a.recordTypeID ?? recordTypeID) || null,
    permitNumber,
    permitType: text(a.recordTypeName),
    status: statusText(a),
    address: rowAddress(a),
    parcelPrinted: text(a.mbl),
    description: text(a.description),
    dates: {
      opened: localDate(a.dateCreated),
      applied: localDate(a.dateSubmitted),
      completed: localDate(a.recordCompletionDate),
      expires: localDate(a.expirationDate),
    },
    contractors: [],
    detailUrl: `https://${tenant}.portal.opengov.com/records/${recordID}`,
    harvestedAt,
    provenance: {
      method: "GET",
      url,
      via: "portal Ember adapter in a real tab (Turnstile clearance/proof attached by the app; not stored)",
      page,
      recordTypeID,
      dateLabels: "dateCreated -> opened_date, dateSubmitted -> application_received_date, recordCompletionDate -> completion_date, expirationDate -> expiration_date (America/New_York calendar dates)",
    },
    raw: a,
    detailDone: false,
  };
}

/** Date used for the forms-phase scope (submitted, else created). */
export function recordDate(record) {
  return record.dates?.applied ?? record.dates?.opened ?? null;
}

/** Link method for one source record: "mbl" (parcel id printed by the portal), "address" (unique situs) or "unlinked". */
export function linkMethodOf(link) {
  if (!link?.parcel) return "unlinked";
  const rule = link.linkResolution?.rule ?? "exact-parid";
  if (rule === "unique-situs") return "address";
  return "mbl";
}

/** Highest page number named in a JSON:API links.last (estimate only; the portal mangles it). */
export function lastPageHint(links) {
  const all = [...String(links?.last ?? "").matchAll(/page(?:%5B|\[)number(?:%5D|\])=(\d+)/gi)].map((m) => Number(m[1]));
  return all.length ? Math.max(...all) : null;
}


// ---------------------------------------------------------------------------
// Browser side
// ---------------------------------------------------------------------------

const jitter = () => PACE.minMs + Math.floor(Math.random() * (PACE.maxMs - PACE.minMs));

export class ProblemError extends Error {
  constructor(detail, status = null, kind = "http") {
    super(detail);
    this.status = status;
    this.kind = kind;
  }
}

const LOGIN_HOST = /^https:\/\/accounts\.viewpointcloud\.com\//i;
/** One long-lived tab per portal for the life of the process (kept across retries). */
const PAGES = new Map();
export class PausedError extends Error {}
/** Tabs on the OpenGov login host that no portal client of this process holds. */
const strandedLoginTabs = (ctx) => ctx.pages().filter((p) => LOGIN_HOST.test(p.url()) && ![...PAGES.values()].includes(p));

/** Is a Turnstile/Cloudflare challenge visible to the user in this tab? */
async function visibleChallenge(page) {
  let probe = null;
  try {
    probe = await page.evaluate(() => {
      const txt = document.body?.innerText ?? "";
      const vis = (el) => {
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        return r.width > 20 && r.height > 20 && s.visibility !== "hidden" && s.display !== "none";
      };
      return {
        verifyText: /verify you are human/i.test(txt),
        blocked: /Sorry, you have been blocked/i.test(txt),
        hosts: [...document.querySelectorAll(".cf-turnstile, [id*=turnstile i], [class*=turnstile i], iframe[src*='challenges.cloudflare.com']")].filter(vis).length,
      };
    });
  } catch {
    return null;
  }
  // The widget iframe may sit in a closed shadow root: check frame boxes over CDP.
  let frames = 0;
  for (const f of page.frames()) {
    if (!/challenges\.cloudflare\.com/.test(f.url())) continue;
    try {
      const box = await (await f.frameElement()).boundingBox();
      if (box && box.width > 20 && box.height > 20) frames += 1;
    } catch {
      // detached frame
    }
  }
  const visible = probe.verifyText || probe.hosts > 0 || frames > 0;
  return visible || probe.blocked ? { ...probe, frames, visible } : null;
}

export class OpenGovClient {
  constructor({ key, ctx, log, store }) {
    Object.assign(this, { key, ctx, log, store });
    guardContextDialogs(ctx);
    this.cfg = OPENGOV_PORTALS[key];
    this.page = null;
    this.openedByUs = false;
    this.last = 0;
    this.seq = 0;
    this.calls = 0;
  }

  async ensurePage() {
    if (!this.page || this.page.isClosed()) this.page = PAGES.get(this.key) ?? null;
    if (this.page?.isClosed()) this.page = null;
    if (this.page && this.cfg.host.test(this.page.url())) {
      if (await this.appReady()) return this.page;
    }
    const existing = this.page && !this.cfg.host.test(this.page.url()) ? null : this.ctx.pages().find((p) => this.cfg.host.test(p.url()));
    if (this.page && !this.cfg.host.test(this.page.url())) {
      // Our tab left the portal (e.g. the app redirected to the login page): bring it back in place.
      this.log("opengov_tab_back_to_portal", { portal: this.key, from: this.page.url().split("?")[0] });
    } else if (existing) {
      this.page = existing;
      this.log("opengov_tab", { portal: this.key, reused: true });
    } else if ((!this.page || this.page.isClosed()) && strandedLoginTabs(this.ctx).length === 1) {
      // A portal tab stranded on the login page by an earlier process: take it back rather than open a second tab.
      this.page = strandedLoginTabs(this.ctx)[0];
      this.log("opengov_tab", { portal: this.key, reused: true, from: "login-page" });
    } else if (!this.page || this.page.isClosed()) {
      this.page = await this.ctx.newPage();
      this.openedByUs = true;
      this.log("opengov_tab", { portal: this.key, reused: false });
    }
    PAGES.set(this.key, this.page);
    handleOwnDialogs(this.page, { portal: this.key, log: this.log });
    if (!(await this.appReady())) {
      await this.page.goto(`https://${this.cfg.tenant}.portal.opengov.com/search`, { waitUntil: "domcontentloaded", timeout: 90_000 });
      const until = Date.now() + 60_000;
      while (!(await this.appReady())) {
        if (Date.now() > until) throw new ProblemError("portal app did not load");
        await sleep(2000);
      }
      await sleep(6000);
    }
    return this.page;
  }

  /** Navigate this (same) tab back to the portal search page after a login redirect. */
  async backToPortal(page) {
    try {
      this.log("opengov_tab_back_to_portal", { portal: this.key, from: page.url().split("?")[0] });
      await page.goto(`https://${this.cfg.tenant}.portal.opengov.com/search`, { waitUntil: "domcontentloaded", timeout: 90_000 });
      const until = Date.now() + 60_000;
      while (!(await this.appReady()) && Date.now() < until) await sleep(2000);
    } catch (error) {
      this.log("opengov_back_to_portal_failed", { portal: this.key, message: String(error.message).split("\n")[0].slice(0, 200) });
    }
  }

  async appReady() {
    try {
      return await this.page.evaluate(() => typeof Ember !== "undefined" && Ember.Namespace.NAMESPACES.some((n) => n instanceof Ember.Application && n._applicationInstances?.size > 0));
    } catch {
      return false;
    }
  }

  /** Exit IP as seen from the portal tab (no navigation). */
  async exitIp() {
    const page = await this.ensurePage();
    try {
      return await page.evaluate(async () => {
        const r = await fetch("https://api.ipify.org?format=json", { cache: "no-store", credentials: "omit" });
        return (await r.json()).ip;
      });
    } catch (error) {
      return `unavailable: ${String(error.message).split("\n")[0].slice(0, 80)}`;
    }
  }

  async pace() {
    const due = this.last + jitter();
    if (due > Date.now()) await sleep(due - Date.now());
    this.last = Date.now();
  }

  /** Wait for the user to clear a visible challenge; the in-flight request keeps running. */
  async waitForUser(state, url) {
    const started = Date.now();
    let notifiedAt = 0;
    this.log("challenge_waiting_for_user", { portal: this.key, state, url: url.replace(API, "") });
    for (;;) {
      if (Date.now() - notifiedAt > RENOTIFY_MS) {
        await this.page.bringToFront().catch(() => {});
        await notifyUser(`OpenGov ${this.key}: solve the "Verify you are human" check in the Cobb permit browser (automation will not touch it)`);
        notifiedAt = Date.now();
      }
      await sleep(3000);
      const now = await visibleChallenge(this.page);
      if (!now?.visible) {
        this.log("challenge_cleared", { portal: this.key, waitedMs: Date.now() - started });
        return;
      }
      if (Date.now() - started > CHALLENGE_MAX_WAIT_MS) throw new ProblemError("visible challenge not solved within 6 h");
    }
  }

  /** One paced GET through the portal's adapter. Throws ProblemError on 403/429/5xx/timeouts. */
  async get(url) {
    // Page (re)load first, then the gap, so navigation time never eats into the 20-30 s between API calls.
    await this.ensurePage();
    await this.pace();
    const page = await this.ensurePage();
    const id = `q${Date.now()}_${(this.seq += 1)}`;
    this.calls += 1;
    const started = await page.evaluate(
      ({ id, url }) => {
        window.__ogq ??= {};
        const app = Ember.Namespace.NAMESPACES.find((n) => n instanceof Ember.Application);
        const inst = [...app._applicationInstances][0];
        const adapter = inst.lookup("service:store").adapterFor("record");
        window.__ogq[id] = { state: "pending" };
        adapter.ajax(url, "GET").then(
          (json) => {
            window.__ogq[id] = { state: "done", json };
          },
          (e) => {
            window.__ogq[id] = { state: "error", status: Number(e?.errors?.[0]?.status ?? e?.status) || null, message: String(e?.message ?? e).split("\n")[0].slice(0, 200) };
          },
        );
        return true;
      },
      { id, url },
    );
    if (!started) throw new ProblemError("adapter call did not start");
    const t0 = Date.now();
    let challenged = false;
    for (;;) {
      await sleep(1500);
      let r;
      try {
        r = await page.evaluate((id) => {
          const v = window.__ogq?.[id];
          if (!v || v.state === "pending") return v ? { state: "pending" } : { state: "lost" };
          delete window.__ogq[id];
          return v;
        }, id);
      } catch (error) {
        if (!/Execution context was destroyed|navigat/i.test(error.message)) throw error;
        await sleep(3000);
        r = { state: "lost" };
      }
      if (r.state === "lost" && LOGIN_HOST.test(page.url())) {
        // Bring the same tab straight back to the portal: a tab left on the login host matches no
        // portal, so a later process would not find it and would have to open a second tab.
        await this.backToPortal(page);
        throw new ProblemError("app redirected to the login page (endpoint needs a signed-in user)", 401, "login");
      }
      if (r.state === "done") {
        this.last = Date.now(); // gap counts from completion, so slow wide windows never bunch calls
        if (challenged) this.log("challenge_request_completed", { portal: this.key });
        return r.json;
      }
      if (r.state === "error") this.last = Date.now();
      if (r.state === "error") throw new ProblemError(`http ${r.status ?? "?"}: ${r.message}`, r.status);
      if (r.state === "lost") throw new ProblemError("request state lost (page reloaded?)");
      const ch = await visibleChallenge(page);
      if (ch?.blocked) throw new ProblemError("cloudflare block page", 403);
      if (ch?.visible) {
        challenged = true;
        await this.waitForUser(ch, url);
        continue;
      }
      if (!challenged && Date.now() - t0 > REQUEST_TIMEOUT_MS) throw new ProblemError("request timeout", 0);
    }
  }
}

// ---------------------------------------------------------------------------
// Harvest
// ---------------------------------------------------------------------------

/**
 * Run a request with the problem policy: 403/429/5xx/timeouts back off
 * 15 min and retry; 3 consecutive problems pause the portal (persisted).
 * `retry: false` returns { error } after the back-off instead of retrying.
 */
async function guarded({ client, store, log, shouldStop }, url, { retry = true } = {}) {
  for (;;) {
    if (shouldStop()) return { stopped: true };
    try {
      const json = await client.get(url);
      if (store.state.consecutiveProblems) store.state.consecutiveProblems = 0;
      return { json };
    } catch (error) {
      if (!(error instanceof ProblemError)) throw error;
      if (error.kind === "login" && !retry) {
        // Not a rate/WAF problem: the endpoint is for signed-in users. Report, no back-off.
        log("login_required", { portal: client.key, url: url.replace(API, "") });
        return { error };
      }
      store.state.consecutiveProblems = (store.state.consecutiveProblems ?? 0) + 1;
      store.state.lastProblem = `${new Date().toISOString()} ${error.message}`;
      store.save();
      if (store.state.consecutiveProblems >= PROBLEM_PAUSE_AFTER) {
        store.state.paused = true;
        store.state.pausedReason = `${PROBLEM_PAUSE_AFTER} consecutive problems; last: ${error.message}`;
        store.save();
        log("portal_paused", { portal: client.key, reason: store.state.pausedReason });
        await notifyUser(`OpenGov ${client.key} permit harvest paused: ${error.message}`, { urgency: "normal" });
        throw new PausedError(store.state.pausedReason);
      }
      log("portal_backoff", { portal: client.key, consecutiveProblems: store.state.consecutiveProblems, backoffMs: PROBLEM_BACKOFF_MS, detail: error.message, url: url.replace(API, "") });
      const until = Date.now() + PROBLEM_BACKOFF_MS;
      while (Date.now() < until && !shouldStop()) await sleep(5000);
      if (!retry) return { error };
    }
  }
}

function refreshTypes(store, json, log, key) {
  const rows = (json?.data ?? []).map((d) => ({ id: Number(d.id ?? d.attributes?.recordTypeID), ...(d.attributes ?? {}) }));
  store.writeRaw("record_types.json", json);
  store.state.types ??= {};
  const included = [];
  const excluded = [];
  for (const r of rows) {
    const name = text(r.name);
    const c = classifyRecordType(name);
    (c.include ? included : excluded).push({ id: r.id, name, reason: c.reason, isEnabled: r.isEnabled ?? null });
    if (c.include) {
      store.state.types[r.id] ??= { name, done: false, windowsDone: [], stored: 0, drafts: 0, maxRecordID: null, minRecordID: null };
      store.state.types[r.id].name = name;
    }
  }
  store.state.recordTypes = { at: new Date().toISOString(), included, excluded };
  store.save();
  log("record_types", { portal: key, included: included.map((t) => `${t.id} ${t.name}`), excludedCount: excluded.length });
}

function orderedTypeIds(state) {
  return Object.entries(state.types ?? {})
    .filter(([, t]) => !t.excludedByUser)
    .sort(([ia, a], [ib, b]) => typePriority(a.name) - typePriority(b.name) || Number(ia) - Number(ib))
    .map(([id]) => Number(id));
}

/**
 * Start a new (incremental) pass. Every type costs only 2-3 calls (hint +
 * windows), so a pass re-reads each type whole; records above the previous
 * pass's highest recordID are counted as new (`newSinceLastPass`).
 */
export function startIncrementalPass(state) {
  for (const t of Object.values(state.types ?? {})) {
    t.stopAtRecordID = t.maxRecordID ?? null;
    t.done = false;
    t.windowsDone = [];
    t.newSinceLastPass = 0;
  }
  state.pass = (state.pass ?? 1) + 1;
  state.phase = "list";
}

function formsUrl(tenant, recordID) {
  return `${API}/${tenant}/form_field_entries?${new URLSearchParams({ recordID: String(recordID), "page[number]": "1", "page[size]": "1000" })}`;
}

async function formsProbe(ctx, records) {
  const { client, store, log } = ctx;
  const picks = records
    .filter((r) => (recordDate(r) ?? "") >= FORMS_FROM)
    .sort((a, b) => b.recordID - a.recordID)
    .slice(0, 5);
  if (picks.length < 5) return; // try again once more recent records are in
  const tested = [];
  for (const r of picks) {
    const url = formsUrl(client.cfg.tenant, r.recordID);
    const res = await guarded(ctx, url, { retry: false });
    if (res.stopped) return;
    if (res.error) {
      tested.push({ recordID: r.recordID, ok: false, error: res.error.message });
      break;
    }
    const data = res.json?.data ?? res.json;
    const n = Array.isArray(data) ? data.length : data ? 1 : 0;
    appendFileSync(path.join(store.dir, "forms.jsonl"), `${JSON.stringify({ recordID: r.recordID, recordTypeID: r.recordTypeID, at: new Date().toISOString(), url: url.replace(API, ""), json: res.json })}\n`);
    tested.push({ recordID: r.recordID, ok: true, entries: n, nonEmpty: Array.isArray(data) ? data.filter((e) => text(e.attributes?.value)).length : null });
  }
  const ok = tested.length === picks.length && tested.every((t) => t.ok) && tested.some((t) => t.entries > 0);
  store.state.formsProbe = { at: new Date().toISOString(), ok, tested, url: "form_field_entries?recordID=<id>&page[number]=1&page[size]=1000" };
  store.state.formsDone = { ...(store.state.formsDone ?? {}), ...Object.fromEntries(tested.filter((t) => t.ok).map((t) => [t.recordID, 1])) };
  store.save();
  log("forms_probe", { portal: client.key, ok, tested });
}

function ingestRows(items, { key, url, typeId, t, recordsSeen, window }) {
  const harvestedAt = new Date().toISOString();
  const fresh = [];
  let drafts = 0;
  const ids = [];
  for (const item of items) {
    const rec = parseRecordRow(item, { key, url, page: 1, recordTypeID: typeId, harvestedAt });
    const rid = rec.recordID ?? Number(item?.id);
    if (Number.isInteger(rid)) {
      ids.push(rid);
      if (t.stopAtRecordID != null && rid > t.stopAtRecordID && !recordsSeen.has(String(rid))) t.newSinceLastPass = (t.newSinceLastPass ?? 0) + 1;
    }
    if (rec.skip) {
      if (rec.skip === "draft") drafts += 1;
      continue;
    }
    rec.provenance.window = window;
    const prev = recordsSeen.get(rec.sourceRecordId);
    if (!prev || JSON.stringify(prev.raw) !== JSON.stringify(rec.raw)) {
      fresh.push(prev?.detailDone ? { ...prev, ...rec, valuation: prev.valuation, contractors: prev.contractors, formFields: prev.formFields, detailDone: true, detailProvenance: prev.detailProvenance } : rec);
      recordsSeen.set(rec.sourceRecordId, fresh.at(-1));
    }
  }
  return { fresh, drafts, ids };
}

/**
 * Pull one form's labels: formFieldID -> label. Only when the endpoint is
 * reachable; a failure is remembered and forms keep their raw ids.
 */
async function formLabels(ctx, typeId) {
  const { client, store, log } = ctx;
  store.state.formLabels ??= {};
  const known = store.state.formLabels[typeId];
  if (known) return known.labels ?? null;
  const url = `${API}/${client.cfg.tenant}/form_fields?${new URLSearchParams({ recordTypeID: String(typeId), "page[number]": "1", "page[size]": "2000" })}`;
  const res = await guarded(ctx, url, { retry: false });
  if (res.stopped) return null;
  if (res.error) {
    store.state.formLabels[typeId] = { error: res.error.message, at: new Date().toISOString() };
    store.save();
    log("form_labels_failed", { portal: client.key, type: typeId, error: res.error.message });
    return null;
  }
  store.writeRaw(`form_fields-${typeId}.json`, res.json);
  const labels = {};
  Object.assign(labels, labelsFromFormFields(res.json));
  store.state.formLabels[typeId] = { count: Object.keys(labels).length, at: new Date().toISOString(), labels };
  store.save();
  log("form_labels", { portal: client.key, type: typeId, count: Object.keys(labels).length });
  return labels;
}

/** form_fields JSON:API -> { formFieldID: { label, public } } (public = shown on the portal's record page). */
export function labelsFromFormFields(json) {
  const labels = {};
  for (const d of json?.data ?? []) {
    const a = d.attributes ?? {};
    const id = a.formFieldID ?? d.id;
    if (id == null || a.isSectionType) continue;
    labels[id] = {
      label: text(a.fieldLabel) ?? text(a.helpText) ?? null,
      // The API mixes booleans and 0/1 here (isPublicViewable: true, showToPublic: 1).
      public: (a.isPublicViewable === true || a.isPublicViewable === 1) && (a.showToPublic === true || a.showToPublic === 1) && !a.dataTypeSecure && a.dataType !== 6,
    };
  }
  return labels;
}

const plain = (v) => text(String(v ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&"));
const isContractorName = (l) => /contractor/i.test(l) && /name|company|^\s*(?:general |electrical |plumbing |mechanical |hvac )?contractor(?:'s)?\s*$/i.test(l) && !/phone|e-?mail|address|city|state|zip|licen|card|agree|responsi/i.test(l);
const isCompany = (l) => /company|business name|contractor\/company/i.test(l);

/**
 * Fold form entries into the source record. With labels, only fields the
 * portal shows to the public are kept; values map to valuation ("Project
 * Cost" etc.), contractor (company / name, state license or card #, phone,
 * email) and description ("Description/Scope of Work"). Without labels the
 * entries are kept by field id and nothing is guessed.
 */
export function applyForms(record, entries, labels) {
  const fields = {};
  for (const e of entries ?? []) {
    const a = e.attributes ?? e;
    const value = plain(a.value);
    if (!value) continue;
    const meta = labels?.[a.formFieldID];
    const info = typeof meta === "string" ? { label: meta, public: true } : meta;
    if (labels && info && !info.public) continue;
    const label = text(info?.label) ?? `field ${a.formFieldID}`;
    fields[fields[label] ? `${label} (${a.formFieldID})` : label] = value;
  }
  let valuation = null;
  let description = record.description ?? null;
  let company = null;
  let person = null;
  let role = null;
  let license = null;
  let phone = null;
  let email = null;
  if (labels) {
    for (const [label, value] of Object.entries(fields)) {
      if (valuation == null && /project cost|valuation|job value|project value|value of (?:work|construction|improvement)|construction cost|cost of (?:work|construction|project)|estimated (?:cost|value)|contract (?:amount|price)/i.test(label)) {
        const n = Number(value.replace(/[$,\s]/g, ""));
        if (Number.isFinite(n) && n >= 0) valuation = n;
      } else if (isContractorName(label)) {
        if (isCompany(label)) company ??= value;
        else person ??= value;
        role ??= label;
      } else if (license == null && /(?:state )?licen[cs]e (?:#|no|number)|state card #|contractor licen[cs]e/i.test(label) && !/exp|business licen|architect/i.test(label)) {
        license = value;
      } else if (phone == null && /contractor.*phone/i.test(label)) {
        phone = value;
      } else if (email == null && /contractor.*e-?mail/i.test(label)) {
        email = value;
      } else if (!description && /description of (?:work|project)|scope of work|work description|project description|what (?:will )?(?:work )?need/i.test(label)) {
        description = value;
      }
    }
  }
  const contractors = company || person
    ? [{ businessName: company ?? person, qualifierName: company && person && company !== person ? person : null, licenseNumber: license, phone, email, sourceRole: `form: ${role}` }]
    : [];
  return { ...record, formFields: fields, valuation, contractors, description, detailDone: true };
}

// ---------------------------------------------------------------------------
// Issued documents (/docs?recordID=): the permit the city printed for the
// record (issue date, contractor, license, estimated cost, scope). Anonymous
// on both tenants, including Smyrna where the form entries need a login.
// ---------------------------------------------------------------------------

/** Doc HTML -> plain text, one line per table cell / div / br. */
export function docText(html) {
  return String(html ?? "")
    .replace(/<meta[^>]*>/gi, "")
    .replace(/<(?:br|\/td|\/th|\/tr|\/div|\/p|\/li|\/h\d)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .split("\n")
    .map((l) => l.replace(/[\s\u00a0]+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

const EMPTY_VALUE = /^(?:n\/?a|none|tbd|-+|\$?0(?:\.00)?)$/i;
const LOOKS_LIKE_LABEL = /^[A-Za-z][^:]{0,50}:/;

/**
 * First non-empty value printed after one of the labels: "Label: value" on one
 * line, or "Label:" alone with the value on the next line (certificate layout).
 */
export function labelValue(txt, labels) {
  const lines = String(txt ?? "").split("\n");
  for (const label of labels) {
    const re = new RegExp(`^${label}[ \\t]*:[ \\t]*(.*)$`, "i");
    for (let i = 0; i < lines.length; i += 1) {
      const m = re.exec(lines[i]);
      if (!m) continue;
      let v = text(m[1]);
      if (!v && lines[i + 1] && !LOOKS_LIKE_LABEL.test(lines[i + 1])) v = text(lines[i + 1]);
      if (v && !EMPTY_VALUE.test(v)) return v;
    }
  }
  return null;
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
/** "August 9, 2022" | "08/09/2022" -> "2022-08-09", else null. */
export function printedDate(value) {
  const v = String(value ?? "");
  let m = /([A-Za-z]+)\.? (\d{1,2}),? (\d{4})/.exec(v);
  if (m) {
    const mi = MONTHS.findIndex((n) => n.startsWith(m[1].toLowerCase().slice(0, 3)));
    if (mi >= 0) return `${m[3]}-${String(mi + 1).padStart(2, "0")}-${m[2].padStart(2, "0")}`;
  }
  m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(v);
  return m ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : null;
}

/** The issued permit itself (not a completion / occupancy certificate, notice or placard). */
const isCertificate = (a) => /certificate|letter of completion|occupancy|completion/i.test(a.docTitle ?? "");
const isPermitDoc = (a) => !isCertificate(a) && !/work hours|notice|notification|receipt|invoice|letter/i.test(a.docTitle ?? "") && (a.doc_type === "permit_license" || Number(a.docType) === 1 || /permit/i.test(a.docTitle ?? ""));

/**
 * /docs JSON:API -> { issued, valuation, sqft, contractor, description, finalInspection, certificateIssued, docs }.
 * issued = earliest dateIssued of a permit document (America/New_York date);
 * docs = compact list (title, type, issued, expires, printed fields).
 */
export function parseDocs(json) {
  const rows = (json?.data ?? []).map((d) => d.attributes ?? d).filter((a) => a && a.isEnabled !== false);
  const docs = [];
  let issued = null;
  let valuation = null;
  let sqft = null;
  let contractor = null;
  let description = null;
  let finalInspection = null;
  let certificateIssued = null;
  for (const a of rows.sort((x, y) => String(x.dateIssued ?? "").localeCompare(String(y.dateIssued ?? "")))) {
    const txt = docText(a.html ?? a.docContent);
    const permit = isPermitDoc(a);
    const day = localDate(a.dateIssued);
    if (permit && day && (!issued || day < issued)) issued = day;
    const fields = {
      contractorName: labelValue(txt, ["Business Name", "Contractor Business Name", "Contractor(?: Name| Company)?", "Company Name", "Licensed Contractor"]),
      contractorLicense: labelValue(txt, ["Contractor License (?:Number|No\\.?|#)", "State License (?:Number|No\\.?|#)", "License (?:Number|No\\.?|#)", "State Card (?:Number|No\\.?|#)"]),
      businessLicense: labelValue(txt, ["Business License (?:Number|No\\.?|#)"]),
      contractorPhone: labelValue(txt, ["Contractor Phone", "Business Phone"]),
      valuation: labelValue(txt, ["Estimated Cost of Construction", "Estimated (?:Project )?(?:Cost|Value)", "(?:Project|Job|Construction) (?:Cost|Value|Valuation)", "Valuation", "Cost of (?:Work|Construction|Project)", "Contract (?:Amount|Price)"]),
      sqft: labelValue(txt, ["Project Sq\\.? ?Ft\\.?", "(?:Total |Heated )?Square (?:Feet|Footage)", "Sq\\.? ?Ft\\.?"]),
      scope: labelValue(txt, ["Scope of Work", "Permit Scope of Work", "Description of Work", "Work Description", "Project Description"]),
      finalInspection: printedDate(labelValue(txt, ["Final Inspection(?: Date)?", "Date of Final Inspection"])),
    };
    for (const k of Object.keys(fields)) if (fields[k] == null) delete fields[k];
    if (fields.finalInspection && !finalInspection) finalInspection = fields.finalInspection;
    if (isCertificate(a) && day && (!certificateIssued || day < certificateIssued)) certificateIssued = day;
    docs.push({ docID: a.docID ?? a.id ?? null, title: text(a.docTitle), docType: a.doc_type ?? a.docType ?? null, certificate: isCertificate(a), issued: day, expires: localDate(a.expires), recordStepID: a.record_StepID ?? null, fields });
    if (!permit) continue;
    if (valuation == null && fields.valuation) {
      const n = Number(fields.valuation.replace(/[$,\s]/g, ""));
      if (Number.isFinite(n) && n > 0) valuation = n;
    }
    if (sqft == null && fields.sqft) {
      const n = Number(fields.sqft.replace(/[,\s]/g, ""));
      if (Number.isFinite(n) && n > 0) sqft = n;
    }
    if (!contractor && fields.contractorName && !/^(?:owner|self|homeowner|same)$/i.test(fields.contractorName)) {
      contractor = { businessName: fields.contractorName, qualifierName: null, licenseNumber: fields.contractorLicense ?? null, businessLicense: fields.businessLicense ?? null, phone: fields.contractorPhone ?? null, email: null, sourceRole: `doc: ${text(a.docTitle) ?? "permit"}` };
    }
    description ??= fields.scope ?? null;
  }
  return { issued, valuation, sqft, contractor, description, finalInspection, certificateIssued, docs };
}

/** Fold parsed docs into the source record; form-derived values win, docs fill the gaps. */
export function applyDocs(record, json) {
  const p = parseDocs(json);
  const out = { ...record, dates: { ...(record.dates ?? {}) } };
  if (p.issued && !out.dates.issued) out.dates.issued = p.issued;
  if (p.finalInspection && !out.dates.finalInspection) out.dates.finalInspection = p.finalInspection;
  if (out.valuation == null && p.valuation != null) out.valuation = p.valuation;
  if (!(out.contractors?.length) && p.contractor) out.contractors = [p.contractor];
  if (!text(out.description) && p.description) out.description = p.description;
  out.rawDetail = { ...(record.rawDetail ?? {}), issuedDocs: p.docs, ...(p.sqft != null ? { projectSqFt: p.sqft } : {}), ...(p.certificateIssued ? { certificateIssued: p.certificateIssued } : {}) };
  out.docsDone = true;
  return out;
}

/** Docs-phase order: building first, then trades, then the rest; newest first within a group. */
export function docsOrder(records) {
  return [...records].sort((a, b) => typePriority(a.permitType) - typePriority(b.permitType) || b.recordID - a.recordID);
}

/** Latest docs.jsonl entry per recordID. */
export async function readDocs(dir) {
  const out = new Map();
  for (const f of await readJsonl(path.join(dir, "docs.jsonl"))) out.set(f.recordID, f);
  return out;
}

/**
 * A portal marked complete before the docs / legacy-forms phases existed (or
 * by an older build): put it back into the first phase it has not run.
 * Returns true when it changed the state.
 */
export function resumeDocsPhase(state) {
  if (state.phase !== "complete") return false;
  if (!state.docsCompleteAt && state.docsProbe?.ok !== false) {
    state.phase = "docs";
    return true;
  }
  if (state.formsProbe?.ok && !state.formsLegacyCompleteAt) {
    state.phase = "forms-legacy";
    return true;
  }
  return false;
}

/** Latest forms.jsonl entry per recordID. */
export async function readForms(dir) {
  const out = new Map();
  for (const f of await readJsonl(path.join(dir, "forms.jsonl"))) out.set(f.recordID, f);
  return out;
}

/**
 * Harvest one portal until done, stopped or paused. Returns "complete" |
 * "stopped" | "paused".
 *
 * Paging past page 1 returns nothing on these tenants (the API filters
 * non-public rows and then reports only the filtered page as the total), so
 * each type is read with one hint call (default URL: links.last x 25 =
 * pre-filter row count) and then one or two wide page-1 windows
 * (sort=-recordID and, when the type is larger than MAX_WINDOW, sort=recordID).
 */
export async function runOpenGov({ key, ctx: browserCtx, store, log, shouldStop }) {
  const client = new OpenGovClient({ key, ctx: browserCtx, log, store });
  const ctx = { client, store, log, shouldStop };
  const recordsSeen = new Map();
  for (const r of await readJsonl(store.recordsPath)) recordsSeen.set(r.sourceRecordId, r);
  try {
    const ip = await client.exitIp();
    log("opengov_start", { portal: key, exitIp: ip, phase: store.state.phase ?? null, stored: recordsSeen.size });
    if (EXPECTED_EXIT_IP && ip !== EXPECTED_EXIT_IP && !String(ip).startsWith("unavailable")) {
      store.state.paused = true;
      store.state.pausedReason = `unexpected exit IP ${ip}`;
      store.save();
      log("portal_paused", { portal: key, reason: store.state.pausedReason });
      return "paused";
    }

    // Re-read the type list every run (new types appear; it is an open call).
    const rt = await guarded(ctx, `${API}/${client.cfg.tenant}/record_types`);
    if (rt.stopped) return "stopped";
    refreshTypes(store, rt.json, log, key);
    store.state.phase ??= "list";
    store.state.pass ??= 1;
    if (resumeDocsPhase(store.state)) {
      store.save();
      log("docs_phase_resumed", { portal: key });
    }

    // Phase 1: per type, hint + wide windows.
    if (store.state.phase === "list") {
      for (const typeId of orderedTypeIds(store.state)) {
        const t = store.state.types[typeId];
        if (t.done) continue;
        t.windowsDone ??= [];
        if (t.preFilterRows == null || !t.windowsDone.length) {
          const url = `${API}/${client.cfg.tenant}/records?recordTypeID=${typeId}&sort=-recordID`;
          const res = await guarded(ctx, url);
          if (res.stopped) return "stopped";
          const items = Array.isArray(res.json?.data) ? res.json.data : [];
          const hint = lastPageHint(res.json?.links);
          t.preFilterRows = hint != null ? hint * 25 : items.length;
          const got = ingestRows(items, { key, url, typeId, t, recordsSeen, window: "hint" });
          store.appendRecords(got.fresh);
          t.calls = (t.calls ?? 0) + 1;
          store.state.calls = (store.state.calls ?? 0) + 1;
          store.save();
          log("type_hint", { portal: key, type: typeId, name: t.name, lastPage: hint, preFilterRows: t.preFilterRows, rows: items.length });
        }
        const plan = windowPlan(t.preFilterRows);
        t.gapPossible = plan.gapPossible;
        for (const w of plan.windows) {
          if (t.windowsDone.includes(w.sort)) continue;
          if (shouldStop()) return "stopped";
          const url = `${API}/${client.cfg.tenant}/records?${new URLSearchParams({ recordTypeID: String(typeId), sort: w.sort, "page[number]": "1", "page[size]": String(w.size) })}`;
          const res = await guarded(ctx, url);
          if (res.stopped) return "stopped";
          const items = Array.isArray(res.json?.data) ? res.json.data : [];
          const got = ingestRows(items, { key, url, typeId, t, recordsSeen, window: `${w.sort} x${w.size}` });
          store.appendRecords(got.fresh);
          const ids = got.ids;
          t.maxRecordID = Math.max(t.maxRecordID ?? 0, ...ids);
          t.minRecordID = Math.min(t.minRecordID ?? Infinity, ...ids);
          if (!Number.isFinite(t.minRecordID)) t.minRecordID = null;
          t.rowsReturned = (t.rowsReturned ?? 0) + items.length;
          t.drafts = (t.drafts ?? 0) + got.drafts;
          t.windowsDone.push(w.sort);
          t.calls = (t.calls ?? 0) + 1;
          store.state.calls = (store.state.calls ?? 0) + 1;
          store.save();
          log("window", { portal: key, type: typeId, sort: w.sort, size: w.size, rows: items.length, fresh: got.fresh.length, drafts: got.drafts, minRecordID: ids.length ? Math.min(...ids) : null, maxRecordID: ids.length ? Math.max(...ids) : null, calls: client.calls });
        }
        t.stored = [...recordsSeen.values()].filter((r) => r.recordTypeID === typeId).length;
        t.done = true;
        t.doneAt = new Date().toISOString();
        store.save();
        if (plan.gapPossible) log("type_gap_possible", { portal: key, type: typeId, preFilterRows: t.preFilterRows, maxWindow: MAX_WINDOW });
        if (!store.state.formsProbe && recordsSeen.size >= 25) {
          await formsProbe(ctx, [...recordsSeen.values()]);
          if (shouldStop()) return "stopped";
        }
      }
      if (!store.state.formsProbe) await formsProbe(ctx, [...recordsSeen.values()]);
      if (shouldStop()) return "stopped";
      store.state.phase = store.state.formsProbe?.ok ? "forms" : "docs";
      store.state.listCompleteAt = new Date().toISOString();
      store.save();
      log("list_complete", { portal: key, stored: recordsSeen.size, next: store.state.phase });
    }

    // Phase 2 (lower priority): form field entries for records dated >= 2021-01-01.
    if (store.state.phase === "forms") {
      if ((await formsLoop(ctx, recordsSeen, FORMS_FROM)) === "stopped") return "stopped";
      store.state.phase = "docs";
      store.state.formsCompleteAt = new Date().toISOString();
      store.save();
      log("forms_complete", { portal: key, next: "docs" });
    }

    // Phase 3: issued documents (/docs) for every stored record.
    if (store.state.phase === "docs") {
      const r = await docsPhase(ctx, recordsSeen);
      if (r !== "complete") return r;
    }

    // Phase 4 (lowest priority): form entries for the records dated before 2021
    // (Austell's imported 2012-2020 permits carry "Project Type" and "Construction Cost").
    if (store.state.phase === "forms-legacy") {
      if ((await formsLoop(ctx, recordsSeen, null)) === "stopped") return "stopped";
      store.state.phase = "complete";
      store.state.formsLegacyCompleteAt = new Date().toISOString();
      store.save();
      log("forms_legacy_complete", { portal: key, formsDone: Object.keys(store.state.formsDone ?? {}).length });
    }
    return "complete";
  } catch (error) {
    if (error instanceof PausedError) return "paused";
    throw error;
  }
}

/** Form entries for stored records dated >= `from` (null: all) not done yet, newest first. */
async function formsLoop(ctx, recordsSeen, from) {
  const { client, store, log, shouldStop } = ctx;
  store.state.formsDone ??= {};
  const todo = [...recordsSeen.values()]
    .filter((r) => (from == null || (recordDate(r) ?? "") >= from) && !store.state.formsDone[r.recordID])
    .sort((a, b) => b.recordID - a.recordID);
  log("forms_phase", { portal: client.key, from, todo: todo.length });
  for (const r of todo) {
    if (shouldStop()) return "stopped";
    await formLabels(ctx, r.recordTypeID);
    if (shouldStop()) return "stopped";
    const url = formsUrl(client.cfg.tenant, r.recordID);
    const res = await guarded(ctx, url);
    if (res.stopped) return "stopped";
    appendFileSync(path.join(store.dir, "forms.jsonl"), `${JSON.stringify({ recordID: r.recordID, recordTypeID: r.recordTypeID, at: new Date().toISOString(), url: url.replace(API, ""), json: res.json })}\n`);
    store.state.formsDone[r.recordID] = 1;
    store.state.calls = (store.state.calls ?? 0) + 1;
    store.save();
  }
  return "done";
}

/** After the docs phase: the legacy-forms phase when forms work here and older records remain, else complete. */
export function afterDocsPhase(state, records) {
  const left = state.formsProbe?.ok && !state.formsLegacyCompleteAt && records.some((r) => !state.formsDone?.[r.recordID]);
  return left ? "forms-legacy" : "complete";
}

function docsUrl(tenant, recordID) {
  return `${API}/${tenant}/docs?${new URLSearchParams({ recordID: String(recordID) })}`;
}

function appendDoc(store, r, url, json) {
  appendFileSync(path.join(store.dir, "docs.jsonl"), `${JSON.stringify({ recordID: r.recordID, recordTypeID: r.recordTypeID, at: new Date().toISOString(), url: url.replace(API, ""), json })}\n`);
  store.state.docsDone[r.recordID] = 1;
  store.state.calls = (store.state.calls ?? 0) + 1;
}

/**
 * GET /docs?recordID=<id> for every stored record not done yet (one call per
 * record at the normal pace). The first 5 calls are a probe: any login
 * redirect or error there ends the phase for this portal (docsProbe.ok=false).
 * Returns "complete" | "stopped".
 */
async function docsPhase(ctx, recordsSeen) {
  const { client, store, log, shouldStop } = ctx;
  store.state.docsDone ??= {};
  const pending = [...recordsSeen.values()].filter((r) => !store.state.docsDone[r.recordID]);
  // Records dated before FORMS_FROM are imports from the city's old system; sample them last.
  const recent = docsOrder(pending.filter((r) => (recordDate(r) ?? "") >= FORMS_FROM));
  const legacy = docsOrder(pending.filter((r) => (recordDate(r) ?? "") < FORMS_FROM));
  const todo = [...recent, ...legacy];
  const sample = (store.state.docsLegacySample ??= { tried: 0, withDocs: 0 });
  log("docs_phase", { portal: client.key, todo: todo.length, recent: recent.length, legacy: legacy.length, done: Object.keys(store.state.docsDone).length });
  for (const r of todo) {
    if (shouldStop()) return "stopped";
    const isLegacy = (recordDate(r) ?? "") < FORMS_FROM;
    if (isLegacy && sample.tried >= DOCS_LEGACY_SAMPLE && sample.withDocs === 0) {
      store.state.docsLegacySkipped = legacy.filter((x) => !store.state.docsDone[x.recordID]).length;
      log("docs_legacy_skipped", { portal: client.key, sampled: sample.tried, skipped: store.state.docsLegacySkipped, reason: "no issued documents on any sampled pre-2021 (imported) record" });
      break;
    }
    const url = docsUrl(client.cfg.tenant, r.recordID);
    const probing = !store.state.docsProbe?.ok;
    const res = await guarded(ctx, url, { retry: !probing });
    if (res.stopped) return "stopped";
    if (res.error && res.error.kind !== "login") {
      // Probe-time 403/429/5xx/timeout (already backed off 15 min): not a verdict on the endpoint; the record stays to do.
      log("docs_probe_problem", { portal: client.key, recordID: r.recordID, error: res.error.message });
      continue;
    }
    if (res.error) {
      store.state.docsProbe = { at: new Date().toISOString(), ok: false, recordID: r.recordID, error: res.error.message };
      store.state.phase = afterDocsPhase(store.state, [...recordsSeen.values()]);
      store.save();
      log("docs_probe", { portal: client.key, ok: false, recordID: r.recordID, error: res.error.message });
      return "complete";
    }
    appendDoc(store, r, url, res.json);
    if (isLegacy) {
      sample.tried += 1;
      if ((res.json?.data ?? []).length) sample.withDocs += 1;
    }
    if (probing) {
      store.state.docsProbeTested = [...(store.state.docsProbeTested ?? []), { recordID: r.recordID, docs: (res.json?.data ?? []).length }];
      if (store.state.docsProbeTested.length >= 5) {
        store.state.docsProbe = { at: new Date().toISOString(), ok: true, tested: store.state.docsProbeTested, url: "docs?recordID=<id>" };
        log("docs_probe", { portal: client.key, ok: true, tested: store.state.docsProbeTested });
      }
    }
    store.save();
  }
  store.state.phase = afterDocsPhase(store.state, [...recordsSeen.values()]);
  store.state.docsCompleteAt = new Date().toISOString();
  store.save();
  log("docs_complete", { portal: client.key, done: Object.keys(store.state.docsDone).length, next: store.state.phase });
  return "complete";
}

/**
 * Windows for one type from its pre-filter row count. Up to MAX_WINDOW rows
 * one newest-first window covers it (20 % + 100 headroom, rounded to 500);
 * above that a newest-first and an oldest-first window, and a possible gap
 * in the middle when the type is larger than both together.
 */
export function windowPlan(preFilterRows, maxWindow = MAX_WINDOW) {
  const n = Number(preFilterRows) || 0;
  if (n <= 25) return { windows: [{ sort: "-recordID", size: 500 }], gapPossible: false };
  const want = Math.ceil((n * 1.2 + 100) / 500) * 500;
  if (want <= maxWindow) return { windows: [{ sort: "-recordID", size: want }], gapPossible: false };
  return { windows: [{ sort: "-recordID", size: maxWindow }, { sort: "recordID", size: maxWindow }], gapPossible: n * 1.05 > 2 * maxWindow };
}

// ---------------------------------------------------------------------------
// Snapshot
// ---------------------------------------------------------------------------

/** Rate/ETA estimate from the state (pages done vs. page hints). */
export function progressOf(state) {
  return Object.entries(state.types ?? {}).map(([id, t]) => ({
    id: Number(id),
    name: t.name,
    preFilterRows: t.preFilterRows ?? null,
    windowsDone: t.windowsDone ?? [],
    rowsReturned: t.rowsReturned ?? null,
    stored: t.stored ?? null,
    drafts: t.drafts ?? null,
    minRecordID: t.minRecordID ?? null,
    maxRecordID: t.maxRecordID ?? null,
    gapPossible: t.gapPossible ?? false,
    newSinceLastPass: t.newSinceLastPass ?? null,
    done: t.done ?? false,
  }));
}

/**
 * Standard bulk snapshot (snapshot.mjs) plus records.jsonl (raw API rows with
 * the per-record link method), README.md and OpenGov counts in summary.json.
 */
export async function writeOpenGovSnapshot({ jobId, key, store, extra = {} }) {
  const routeInfo = routeInfoFor(key);
  const st = store.state;
  // Derived input: list rows (records.jsonl, last wins) + form entries folded in (forms.jsonl + form_fields labels).
  const forms = await readForms(store.dir);
  const labelCache = new Map();
  const labelsFor = (typeId) => {
    if (!labelCache.has(typeId)) {
      let labels = null;
      try {
        labels = labelsFromFormFields(JSON.parse(readFileSync(path.join(store.dir, "raw", `form_fields-${typeId}.json`), "utf8")));
      } catch {
        labels = null;
      }
      labelCache.set(typeId, labels);
    }
    return labelCache.get(typeId);
  };
  const merged = new Map();
  for (const r of await readJsonl(store.recordsPath)) merged.set(r.sourceRecordId, r);
  for (const [id, r] of merged) {
    const f = forms.get(r.recordID);
    if (!f) continue;
    const labels = labelsFor(r.recordTypeID);
    const updated = applyForms(r, f.json?.data ?? [], labels);
    updated.detailProvenance = { method: "GET", url: `${API}${f.url}`, via: "portal Ember adapter", labels: labels ? `form_fields?recordTypeID=${r.recordTypeID}` : null, harvestedAt: f.at };
    merged.set(id, updated);
  }
  const docs = await readDocs(store.dir);
  for (const [id, r] of merged) {
    const d = docs.get(r.recordID);
    if (!d) continue;
    const updated = applyDocs(r, d.json);
    updated.detailDone = true;
    updated.detailProvenance = { ...(r.detailProvenance ?? {}), docs: { method: "GET", url: `${API}${d.url}`, via: "portal Ember adapter", harvestedAt: d.at } };
    merged.set(id, updated);
  }
  const inputPath = path.join(store.dir, "snapshot-input.jsonl");
  await writeFile(inputPath, [...merged.values()].map((r) => `${JSON.stringify(r)}\n`).join(""));
  const { dir, summary } = await writeBulkSnapshot({
    jobId,
    routeInfo: {
      ...routeInfo,
      historyBoundary: null,
      harvestState: { complete: st.phase === "complete", paused: st.paused ?? false, phase: st.phase ?? null, pass: st.pass ?? 1, detailsDone: Object.keys(st.formsDone ?? {}).length, docsDone: Object.keys(st.docsDone ?? {}).length },
    },
    recordsPath: inputPath,
  });
  const { seed } = await loadSeed();
  const records = [...merged.values()].sort((a, b) => b.recordID - a.recordID);
  const methods = { mbl: 0, address: 0, unlinked: 0 };
  const byType = {};
  const mblStats = { withMbl: 0, mbl11: 0, mbl11InSeed: 0 };
  const lines = [];
  for (const r of records) {
    const link = linkRecord(r, seed);
    const method = linkMethodOf(link);
    methods[method] += 1;
    const tk = `${r.recordTypeID} ${r.permitType ?? ""}`.trim();
    byType[tk] = byType[tk] ?? { records: 0, mbl: 0, address: 0, unlinked: 0 };
    byType[tk].records += 1;
    byType[tk][method] += 1;
    if (text(r.parcelPrinted)) mblStats.withMbl += 1;
    const m = mblParcel(r.parcelPrinted);
    if (m) {
      mblStats.mbl11 += 1;
      if (seed.parcels.has(m) || seed.pinToParcels.get(m)?.length === 1) mblStats.mbl11InSeed += 1;
    }
    lines.push(JSON.stringify({ recordID: r.recordID, sourceRecordId: r.sourceRecordId, linkMethod: method, parcel: link.parcel ?? null, linkReason: link.parcel ? (link.linkResolution?.rule ?? "exact-parid") : link.reason, row: r.raw, ...(r.formFields ? { formFields: r.formFields } : {}), ...(r.rawDetail?.issuedDocs ? { issuedDocs: r.rawDetail.issuedDocs, issued: r.dates?.issued ?? null } : {}) }));
  }
  await writeFile(path.join(dir, "records.jsonl"), lines.length ? `${lines.join("\n")}\n` : "");
  const types = progressOf(st);
  const opengov = {
    tenant: OPENGOV_PORTALS[key].tenant,
    linkMethodCounts: methods,
    linkRate: records.length ? Number(((methods.mbl + methods.address) / records.length).toFixed(4)) : null,
    mbl: mblStats,
    byRecordType: byType,
    typesIncluded: st.recordTypes?.included ?? [],
    typesExcluded: st.recordTypes?.excluded ?? [],
    progress: types,
    draftsSkipped: types.reduce((s, t) => s + (t.drafts ?? 0), 0),
    apiCalls: st.calls ?? 0,
    formsProbe: st.formsProbe ?? null,
    formsFetched: Object.keys(st.formsDone ?? {}).length,
    formsDerived: { withValuation: records.filter((r) => r.valuation != null).length, withContractor: records.filter((r) => r.contractors?.length).length, withLicense: records.filter((r) => r.contractors?.[0]?.licenseNumber).length },
    docsProbe: st.docsProbe ?? null,
    docsFetched: Object.keys(st.docsDone ?? {}).length,
    docsDerived: { withIssueDate: records.filter((r) => r.dates?.issued).length, withDocs: records.filter((r) => r.docsDone).length },
    paused: st.paused ?? false,
    pausedReason: st.pausedReason ?? null,
    pace: `one call every ${PACE.minMs / 1000}-${PACE.maxMs / 1000} s (jitter); 15 min back-off on 403/429/5xx/timeout; pause after ${PROBLEM_PAUSE_AFTER} in a row`,
    ...extra,
  };
  await atomicWriteJson(path.join(dir, "summary.json"), { ...summary, opengov });
  const manifestPath = path.join(dir, "manifest.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  manifest.files = ["records.jsonl", "linked-permits.jsonl", "unlinked.jsonl", "summary.json", "README.md"];
  manifest.challengePolicy = "Turnstile is never clicked or solved by automation; a visible challenge brings the tab to front + notify-send and waits for the user. 403/429/5xx/timeouts back off 15 min; 3 in a row pause the portal.";
  manifest.linkPolicy = "mbl (portal-printed 11-digit Cobb parcel id, exact PARID or single-account land PIN in the seed) first; else unique exact situs (fullAddress); else unlinked. /locations/<id> is not fetched.";
  await atomicWriteJson(manifestPath, manifest);
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, "README.md"), readme({ key, jobId, summary, opengov, routeInfo }));
  return { dir, summary: { ...summary, opengov } };
}

function readme({ key, jobId, summary, opengov, routeInfo }) {
  const p = OPENGOV_PORTALS[key];
  return `# ${key[0].toUpperCase()}${key.slice(1)} (OpenGov ${p.tenant}) permits — ${jobId}

Harvested through the Cobb permit browser (Helium over CDP, US egress via cobb-us-socks)
by \`capture/permits/opengov-harvest.mjs\` (unit \`cobb-opengov-harvest\`). Checkpoints: \`runtime/data/permit-browser/${key}/\`.

Route: ${routeInfo.route}

Requests go through the portal's own Ember adapter so the app attaches its Turnstile clearance/proof; the
harvester never reads or stores those values and never interacts with the Turnstile widget.

## Files
- \`records.jsonl\` — one line per non-draft record: \`{recordID, sourceRecordId, linkMethod (mbl|address|unlinked), parcel, linkReason, row, formFields?, issuedDocs?, issued?}\` where \`row\` is the raw API attributes, \`formFields\` the public form entries by label and \`issuedDocs\` the city's issued documents (title, issue date, printed contractor / license / cost / scope).
- \`linked-permits.jsonl\` — normalized permit records (elephant.normalized-permit-record.v1) for linked records.
- \`unlinked.jsonl\` — records that did not link, with the reason.
- \`summary.json\` — counts (standard bulk summary + \`opengov\` block: link methods, per-type counts, progress, drafts skipped, forms probe).
- \`manifest.json\`

## Linking
1. \`mbl\` when it is an 11-digit Cobb parcel id present in the seed (exact PARID or single-account land PIN).
2. Else a unique exact situs match of \`fullAddress\` (house number + street + type) in the seed.
3. Else unlinked (\`/locations/<id>\` is not fetched).

## Status at write time
- harvest phase: ${summary.harvestComplete ? "complete" : "in progress"}; records ${summary.sourceRecordCount}; linked ${summary.linkedPermitCount}; unlinked ${summary.unlinkedCount}
- link methods: mbl ${opengov.linkMethodCounts.mbl}, address ${opengov.linkMethodCounts.address}, unlinked ${opengov.linkMethodCounts.unlinked}
- drafts skipped: ${opengov.draftsSkipped}; API calls: ${opengov.apiCalls}
- types included: ${opengov.typesIncluded.map((t) => `${t.id} ${t.name}`).join("; ")}
- types excluded: ${opengov.typesExcluded.map((t) => `${t.id} ${t.name}`).join("; ")}
- form_field_entries probe: ${opengov.formsProbe ? (opengov.formsProbe.ok ? "works" : "failed/empty — skipped") : "not run yet"}
- docs (issued permit documents) probe: ${opengov.docsProbe ? (opengov.docsProbe.ok ? "works" : "failed — skipped") : "not run yet"}; fetched ${opengov.docsFetched}; records with an issue date ${opengov.docsDerived.withIssueDate}

Dates: dateCreated -> opened_date, dateSubmitted -> application_received_date, recordCompletionDate -> completion_date,
expirationDate -> expiration_date (America/New_York calendar dates). No issue date in the list rows; permit_issue_date
comes from the earliest dateIssued of the record's permit document (/docs), when fetched.
Status: derived from recordCompletionDate / isOpen only (numeric status codes kept raw in the row).
`;
}
