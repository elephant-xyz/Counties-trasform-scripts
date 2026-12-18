/**
 * Duval Clerk Official Records (Acclaim) client for the mortgage closing harvest.
 * Keeps every grid field raw. Plain HTTPS, one session, paced; stops on 403/429.
 * Endpoints verified on or.duvalclerk.com (team kit src/mortgage/acclaim.mjs).
 */
export const BASE_URL = "https://or.duvalclerk.com";
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";

export const MORTGAGE_DOC_TYPES = { 110: "MTG", 114: "MTGTF", 111: "MTGCU", 93: "EMTG", 112: "MTGG", 155: "MTGND", 113: "MTGNI" };
export const DEED_DOC_TYPES = { 87: "DEED", 88: "DEED DOC STAMP", 83: "CERTDEED", 68: "A/CDEED" };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const us = (d) => `${d.slice(4, 6)}/${d.slice(6, 8)}/${d.slice(0, 4)}`;

export class StopError extends Error {}

export function createSession({ delayMs = 1600, log = () => {} } = {}) {
  const jar = new Map();
  let last = 0;
  let accepted = false;
  let reauths = 0;
  const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
  async function request(path, { method = "GET", body, xhr = false, timeout = 180_000 } = {}) {
    const wait = last + delayMs - Date.now();
    if (wait > 0) await sleep(wait);
    last = Date.now();
    const headers = { "user-agent": UA, cookie: cookie() };
    if (body) headers["content-type"] = "application/x-www-form-urlencoded; charset=UTF-8";
    if (xhr) headers["x-requested-with"] = "XMLHttpRequest";
    const res = await fetch(`${BASE_URL}${path}`, { method, body, headers, redirect: "manual", signal: AbortSignal.timeout(timeout) });
    for (const sc of res.headers.getSetCookie?.() ?? []) {
      const [pair] = sc.split(";");
      const i = pair.indexOf("=");
      if (i > 0) jar.set(pair.slice(0, i).trim(), pair.slice(i + 1));
    }
    log({ method, path: path.split("?")[0], status: res.status });
    if (res.status === 403 || res.status === 429) throw new StopError(`HTTP ${res.status} on ${path.split("?")[0]}: stop`);
    if (res.status >= 400) throw Object.assign(new Error(`HTTP ${res.status} on ${path.split("?")[0]}`), { status: res.status });
    return res;
  }
  async function acceptDisclaimer() {
    // Operator approved accepting the public-records disclaimer (2026-12-03).
    await (await request("/search/Disclaimer?st=/search/SearchTypeDocType")).text();
    await (await request("/search/Disclaimer?st=/search/SearchTypeDocType", { method: "POST", body: "disclaimer=true", xhr: true })).text();
    accepted = true;
  }
  /** Run fn with an accepted disclaimer. The clerk drops every session now and then (HTTP 401 on
   * all sessions at once, 2026-12-04 05:53-06:41 UTC; fresh sessions worked at full speed): start
   * a new session, accept the public disclaimer again and retry once. */
  async function withSession(fn) {
    if (!accepted) await acceptDisclaimer();
    try { return await fn(); } catch (e) {
      if (e.status !== 401) throw e;
      reauths++; jar.clear(); accepted = false;
      log({ event: "reauth", status: 401 });
      await acceptDisclaimer();
      return fn();
    }
  }
  /** Doc-type search for one window; returns raw grid rows, Total and the request made. */
  async function searchDocTypes(docTypeIds, from, to) {
    return withSession(() => searchOnce(docTypeIds, from, to));
  }
  async function searchOnce(docTypeIds, from, to) {
    const params = { DocTypes: docTypeIds.join(","), DocTypesDisplay_input: "", DocTypesDisplay: "", DateRangeList: " ", RecordDateFrom: us(from), RecordDateTo: us(to), "X-Requested-With": "XMLHttpRequest" };
    const search = await request("/search/SearchTypeDocType?Length=6", { method: "POST", body: new URLSearchParams(params).toString(), xhr: true });
    const html = await search.text();
    if (/Disclaimer/i.test(search.headers.get("location") ?? "")) { accepted = false; throw new Error("session lost the disclaimer"); }
    if (/exceeded the maximum limit/i.test(html)) return { rows: [], total: null, truncated: true };
    const gridBody = "page=1&pageSize=5000&sort=&group=&filter=";
    const grid = await request("/Search/GridResults", { method: "POST", body: gridBody, xhr: true });
    const body = await grid.json();
    const rows = Array.isArray(body.Data) ? body.Data : [];
    const lo = `${from.slice(0, 4)}/${from.slice(4, 6)}/${from.slice(6, 8)}`;
    const hi = `${to.slice(0, 4)}/${to.slice(4, 6)}/${to.slice(6, 8)}`;
    const stale = rows.some((r) => String(r.RecordDate).slice(0, 10) < lo || String(r.RecordDate).slice(0, 10) > hi);
    const total = Number(body.Total);
    return {
      rows, total: Number.isFinite(total) ? total : null, truncated: stale || rows.length < total,
      request: [
        { method: "POST", url: `${BASE_URL}/search/SearchTypeDocType`, body: params },
        { method: "POST", url: `${BASE_URL}/Search/GridResults`, body: Object.fromEntries(new URLSearchParams(gridBody)) },
      ],
    };
  }
  /** Detail page of one instrument. One request is enough (verified 2026-12-03); when the
   * page names another instrument, fall back to the two-step route the portal's own links use. */
  async function detailHtml(instrument) {
    return withSession(() => detailOnce(instrument));
  }
  async function detailOnce(instrument) {
    const named = (html) => /id="hdnInstrumentNumber"\s+value="([^"]+)"/.exec(html)?.[1];
    const html = await (await request(`/details/JumpToInstrumentNumber/2/${instrument}`)).text();
    if (named(html) === String(instrument)) return html;
    await (await request(`/Details/GetDocumentByInstrumentNumber/OR/${instrument}`)).text();
    return (await request(`/details/JumpToInstrumentNumber/2/${instrument}`)).text();
  }
  return { request, acceptDisclaimer, searchDocTypes, detailHtml, get reauths() { return reauths; } };
}
